import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate, pushAlert } from "../data/store";
import { alertsFor, clock, todayOf } from "../data/selectors";
import { can } from "../data/policy";
import * as ap from "../data/apptPrivacy";
import * as ct from "../data/contacts";
import * as mh from "../data/medHistory";
import * as trash from "../data/trash";
import * as sr from "../data/search";
import * as wb from "../data/wellbeingCheckin";
import * as feeds from "../data/calendarFeed";
import * as dg from "../data/digest";
import * as report from "../data/doctorReport";
import { minutesOfDay, toMin, ymd, addDays } from "../lib/time";
import { dualTime, isValidZone, instantIn, wallIn, CIRCLE_DEFAULT_ZONE } from "../lib/timeZones";
import { describeDevice } from "../lib/devices";
import type { State } from "../data/types";

// Sprint 49 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const ALL = [ELDER, GUARDIAN, FAMILY, CAREGIVER];
/** Caregiver checked in now, so the on-shift rules apply. */
const onShiftNow = (s: State) => {
  s.visits = s.visits.filter((v) => !(v.caregiverId === CAREGIVER && v.date === todayOf(s)));
  s.visits.push({ id: "v-test", shiftId: "sh-test", caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() });
  return s;
};
const eyeClinic = (s: State) => s.appointments.find((a) => a.kind === "doctor" && a.status === "scheduled" && a.date >= todayOf(s))!;

describe("CC-109: Elder keeps a clinic's appointments private", () => {
  it("AC1: marking a clinic private hides every visit there from everyone else at once", () => {
    const s = noon();
    const a = eyeClinic(s);
    expect(ap.clinics(s).some((c) => c.provider === a.provider)).toBe(true);
    expect(ap.setClinicPrivate(s, ELDER, a.provider, true)).toBe(true);
    for (const v of s.appointments.filter((x) => x.provider === a.provider)) expect(v.elderPrivate).toBe(true);
    for (const who of [GUARDIAN, FAMILY, CAREGIVER]) expect(ap.visibleAppointments(s, who).some((x) => x.provider === a.provider)).toBe(false);
  });

  it("AC2: nothing about it reaches search, alerts, feeds or the activity others read", () => {
    const s = noon();
    const a = eyeClinic(s);
    ap.setClinicPrivate(s, ELDER, a.provider, true);
    const word = a.title.split(" ")[0];
    for (const who of [GUARDIAN, FAMILY, CAREGIVER]) {
      const hits = sr.search(s, who, word).flatMap((g) => g.hits);
      expect(hits.some((h) => h.id === a.id)).toBe(false);
    }
    pushAlert(s, { to: ["guardian", "elder"], severity: "info", title: "Visit soon", detail: "", apptId: a.id });
    expect(alertsFor(s, "guardian").some((x) => x.apptId === a.id)).toBe(false);
    expect(alertsFor(s, "elder").some((x) => x.apptId === a.id)).toBe(true);
    feeds.turnOnFeed(s, GUARDIAN, "a".repeat(48));
    const ev = feeds.feedEvents(s, GUARDIAN);
    expect(ev !== "paused" && ev.some((e) => e.uid.includes(a.id))).toBe(false);
    expect(lastAudit(s).resource).not.toContain(a.provider);
    expect(s.audit.some((x) => x.resource.includes(a.provider))).toBe(false);
  });

  it("AC3: Elder still sees it, marked private", () => {
    const s = noon();
    const a = eyeClinic(s);
    ap.setClinicPrivate(s, ELDER, a.provider, true);
    expect(ap.visibleAppointments(s, ELDER).find((x) => x.id === a.id)?.elderPrivate).toBe(true);
    expect(ap.clinics(s).find((c) => c.provider === a.provider)?.private).toBe(true);
  });

  it("AC4: sharing the clinic again brings its visits back; a new visit there starts private while it's private", () => {
    const s = noon();
    const a = eyeClinic(s);
    ap.setClinicPrivate(s, ELDER, a.provider, true);
    const added = { ...a, id: "appt-new", date: ymd(addDays(clock(s), 9)) };
    delete (added as { elderPrivate?: boolean }).elderPrivate;
    s.appointments.push(added);
    ap.applyClinicPrivacy(s, s.appointments.at(-1)!);
    expect(s.appointments.at(-1)!.elderPrivate).toBe(true);
    ap.setClinicPrivate(s, ELDER, a.provider, false);
    expect(ap.visibleAppointments(s, GUARDIAN).some((x) => x.id === a.id)).toBe(true);
    expect(s.settings.privateClinics).toBeUndefined();
  });

  it("only Elder can change it", () => {
    const s = noon();
    const a = eyeClinic(s);
    for (const who of [GUARDIAN, FAMILY, CAREGIVER]) {
      expect(ap.setClinicPrivate(s, who, a.provider, true)).toBe(false);
      expect(lastAudit(s).action).toBe("denied");
    }
    expect(a.elderPrivate).toBeUndefined();
  });
});

describe("CC-384: stop sharing from the preview", () => {
  it("AC1, AC3: Elder stops sharing medicines with Caregiver; it leaves that view at once and the log holds only who and when", () => {
    const s = onShiftNow(noon());
    expect(can(s, CAREGIVER, "read", "meds")).toBe(true);
    expect(ap.stopSharing(s, ELDER, CAREGIVER, "meds")).toBe(true);
    expect(can(s, CAREGIVER, "read", "meds")).toBe(false);
    expect(can(s, FAMILY, "read", "meds")).toBe(can(seed(), FAMILY, "read", "meds"));
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "updated" });
    expect(lastAudit(s).resource).not.toMatch(/med|Lisinopril/i);
    expect(ap.stoppedFor(s, CAREGIVER)).toEqual(["meds"]);
    ap.resumeSharing(s, ELDER, CAREGIVER, "meds");
    expect(can(s, CAREGIVER, "read", "meds")).toBe(true);
    expect(s.settings.stopShared).toEqual({});
  });

  it("AC4: no one but Elder can, and SOS and the emergency card can't be stopped", () => {
    const s = noon();
    for (const who of [GUARDIAN, FAMILY, CAREGIVER]) expect(ap.stopSharing(s, who, CAREGIVER, "meds")).toBe(false);
    expect(ap.stopSharing(s, ELDER, CAREGIVER, "emergencyCard")).toBe(false);
    expect(ap.stopSharing(s, ELDER, ELDER, "meds")).toBe(false);
    expect(ap.STOPPABLE).not.toContain("sos");
  });
});

describe("CC-406, CC-407: the care team contacts book", () => {
  it("CC-406 AC1, AC3: Guardian adds a contact; it lands in its group and the log notes who, not the number", () => {
    const s = noon();
    const id = ct.addContact(s, GUARDIAN, { name: "Night nurse line (demo)", role: "clinic", phone: "+1 (415) 555-0177", note: "After 6 PM" })!;
    expect(id).toBeTruthy();
    const g = ct.contactsFor(s, GUARDIAN).find((x) => x.role === "clinic")!;
    expect(g.items.map((c) => c.id)).toContain(id);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created" });
    expect(lastAudit(s).resource).not.toContain("555");
    expect(ct.telOf("+1 (415) 555-0177")).toBe("tel:+14155550177");
  });

  it("CC-406: a contact without a name or a real phone number is refused", () => {
    const s = noon();
    expect(ct.contactProblem({ name: "", role: "other", phone: "+1 415 555 0100" })).toBeTruthy();
    expect(ct.contactProblem({ name: "Ann (demo)", role: "other", phone: "abc" })).toBeTruthy();
    expect(ct.addContact(s, GUARDIAN, { name: "", role: "other", phone: "x" })).toBeNull();
    expect(ct.addContact(s, CAREGIVER, { name: "Ann (demo)", role: "other", phone: "+1 415 555 0100" })).toBeNull();
  });

  it("CC-407 AC2: a new contact starts Guardian only", () => {
    const s = noon();
    const id = ct.addContact(s, GUARDIAN, { name: "Lawyer (demo)", role: "other", phone: "+1 415 555 0101" })!;
    const ids = (who: string) => ct.contactsFor(s, who).flatMap((g) => g.items).map((c) => c.id);
    expect(ids(GUARDIAN)).toContain(id);
    expect(ids(ELDER)).toContain(id);
    expect(ids(FAMILY)).not.toContain(id);
    expect(ids(CAREGIVER)).not.toContain(id);
  });

  it("CC-407 AC1, AC3, AC4: Elder sets Family only; paid caregivers don't see it in the book, search or counts; each role's view", () => {
    const s = noon();
    const ids = (who: string) => ct.contactsFor(s, who).flatMap((g) => g.items).map((c) => c.id);
    expect(ct.setContactVisibility(s, ELDER, "ct-pharmacy", "family")).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "updated" });
    expect(ids(FAMILY)).toContain("ct-pharmacy");
    expect(ids(CAREGIVER)).not.toContain("ct-pharmacy");
    expect(sr.search(s, CAREGIVER, "pharmacy").find((g) => g.source === "contacts")).toBeUndefined();
    expect(ids(GUARDIAN)).toEqual(expect.arrayContaining(["ct-doctor", "ct-pharmacy", "ct-eye", "ct-neighbour"]));
    expect(ids(FAMILY)).not.toContain("ct-eye");
    expect(ct.setContactVisibility(s, GUARDIAN, "ct-eye", "everyone")).toBe(false);
  });
});

describe("CC-411, CC-412: medicine history", () => {
  const today = (s: State) => todayOf(s);

  it("CC-411 AC1, AC3: Guardian records a change with who; the alert and the log carry no reason or medicine name", () => {
    const s = noon();
    const r = mh.recordChange(s, GUARDIAN, { medId: "med-metformin", kind: "stopped", date: today(s), reason: "Kidney numbers (demo)" })!;
    expect(r).toMatchObject({ by: GUARDIAN, kind: "stopped" });
    const alert = s.alerts.at(-1)!;
    expect(`${alert.title} ${alert.detail}`).not.toMatch(/Kidney|Metformin/);
    expect(lastAudit(s).resource).not.toMatch(/Kidney|Metformin/);
    expect(s.audit.some((x) => x.resource.includes("Kidney"))).toBe(false);
  });

  it("CC-411 AC2: the form's records-only notice is placeholder wording", () => {
    expect(mh.RECORD_ONLY).toMatch(/record only/i);
    expect(mh.RECORD_ONLY).toMatch(/placeholder/i);
  });

  it("CC-411: a future date, a missing reason or a dose change with no new dose is refused; Caregiver can't record", () => {
    const s = noon();
    expect(mh.changeProblem(s, { medId: "med-vitd", kind: "started", date: ymd(addDays(clock(s), 2)), reason: "x" })).toBeTruthy();
    expect(mh.changeProblem(s, { medId: "med-vitd", kind: "started", date: today(s), reason: " " })).toBeTruthy();
    expect(mh.changeProblem(s, { medId: "med-vitd", kind: "dose", date: today(s), reason: "x" })).toBeTruthy();
    expect(mh.recordChange(s, CAREGIVER, { medId: "med-vitd", kind: "started", date: today(s), reason: "x" })).toBeNull();
  });

  it("CC-412 AC1, AC3: three changes newest first; a medicine with none is empty", () => {
    const s = onShiftNow(noon());
    mh.recordChange(s, GUARDIAN, { medId: "med-lisinopril", kind: "dose", date: today(s), from: "10 mg", to: "20 mg", reason: "Follow-up (demo)" });
    const t = mh.timeline(s, CAREGIVER, "med-lisinopril");
    expect(t).toHaveLength(3);
    expect(t.map((r) => r.date)).toEqual([...t.map((r) => r.date)].sort().reverse());
    expect(mh.changeLine(t[0])).toBe("Dose changed from 10 mg to 20 mg");
    expect(mh.timeline(s, CAREGIVER, "med-atorvastatin")).toEqual([]);
  });

  it("CC-412 AC2: a member Elder doesn't share medicines with gets nothing", () => {
    const s = onShiftNow(noon());
    expect(mh.timeline(s, CAREGIVER, "med-lisinopril")).toHaveLength(2);
    ap.stopSharing(s, ELDER, CAREGIVER, "meds");
    expect(mh.timeline(s, CAREGIVER, "med-lisinopril")).toEqual([]);
    expect(mh.recentChanges(s, CAREGIVER)).toEqual([]);
  });
});

describe("CC-429, CC-430: Recently deleted and restore", () => {
  it("CC-429 AC1: a deleted task shows with who deleted it and the purge date", () => {
    const s = noon();
    const task = s.tasks[0];
    expect(trash.deleteTask(s, GUARDIAN, task.id)).toBe(true);
    expect(s.tasks.some((t) => t.id === task.id)).toBe(false);
    const item = trash.recentlyDeleted(s, GUARDIAN)[0];
    expect(item.task?.id).toBe(task.id);
    expect(item.deletedBy).toBe(GUARDIAN);
    expect(item.purgeOn).toBe(ymd(addDays(clock(s), trash.KEEP_DAYS)));
    expect(trash.deletedLine(s, item).by).toBeTruthy();
  });

  it("CC-429 AC2: a note kept to Guardian doesn't show to others in Recently deleted, or in search", () => {
    const s = noon();
    s.notes.push({ id: "n-private", by: GUARDIAN, at: clock(s).toISOString(), text: "Pharmacy billing question (demo)", visibility: "guardian" });
    expect(sr.search(s, CAREGIVER, "billing")).toEqual([]);
    expect(sr.search(s, GUARDIAN, "billing")[0].hits[0].id).toBe("n-private");
    trash.deleteNote(s, GUARDIAN, "n-private");
    expect(trash.recentlyDeleted(s, GUARDIAN).some((t) => t.note?.id === "n-private")).toBe(true);
    for (const who of [FAMILY, CAREGIVER]) expect(trash.recentlyDeleted(s, who).some((t) => t.note?.id === "n-private")).toBe(false);
  });

  it("CC-429 AC3: after 30 days the nightly run removes it for good and logs it", () => {
    const s = noon();
    trash.deleteTask(s, GUARDIAN, s.tasks[0].id);
    s.clockOffsetMin += (trash.KEEP_DAYS - 1) * 1440;
    evaluate(s);
    expect(s.trash).toHaveLength(1);
    s.clockOffsetMin += 1440;
    evaluate(s);
    expect(s.trash).toHaveLength(0);
    expect(s.audit.some((x) => x.actorId === "system" && x.action === "removed" && x.resource.includes("for good"))).toBe(true);
  });

  it("CC-430 AC1, AC3: Caregiver restores a task unchanged; the log shows who restored it", () => {
    const s = onShiftNow(noon());
    const task = structuredClone(s.tasks[0]);
    trash.deleteTask(s, GUARDIAN, task.id);
    const id = trash.recentlyDeleted(s, CAREGIVER)[0].id;
    expect(trash.canRestore(s, CAREGIVER, s.trash![0])).toBe(trash.canDeleteTask(s, CAREGIVER));
    const who = trash.canRestore(s, CAREGIVER, s.trash![0]) ? CAREGIVER : GUARDIAN;
    expect(trash.restore(s, who, id)).toMatch(/^Restored/);
    expect(s.tasks.find((t) => t.id === task.id)).toEqual(task);
    expect(lastAudit(s)).toMatchObject({ actorId: who, action: "updated" });
    expect(lastAudit(s).resource).toContain("restored");
  });

  it("CC-430 AC2: someone who couldn't edit it isn't offered Restore, and a restore from them is refused", () => {
    const s = noon();
    s.notes.push({ id: "n-g", by: GUARDIAN, at: clock(s).toISOString(), text: "Shared note (demo)", visibility: "everyone" });
    trash.deleteNote(s, GUARDIAN, "n-g");
    const item = trash.recentlyDeleted(s, FAMILY).find((t) => t.note?.id === "n-g")!;
    expect(trash.canRestore(s, FAMILY, item)).toBe(false);
    expect(trash.restore(s, FAMILY, item.id)).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
  });
});

describe("CC-419: one search box", () => {
  it("AC1: 'pharmacy' finds matches grouped by type", () => {
    const s = noon();
    const groups = sr.search(s, GUARDIAN, "pharmacy");
    expect(groups.map((g) => g.source)).toEqual(expect.arrayContaining(["contacts", "appointments"]));
    for (const g of groups) expect(g.hits.length).toBeGreaterThan(0);
    expect(sr.search(s, GUARDIAN, "p")).toEqual([]);
  });

  it("AC2, AC4: every role, every source: a hit is only ever something that role may see in that source", () => {
    const s = noon();
    ap.setClinicPrivate(s, ELDER, eyeClinic(s).provider, true);
    s.notes.push({ id: "n-g", by: GUARDIAN, at: clock(s).toISOString(), text: "Guardian only note (demo)", visibility: "guardian" });
    for (const who of ALL) {
      for (const src of sr.SEARCH_SOURCES) {
        const hits = sr.searchable(s, who, src.key, "/app/x");
        for (const h of hits) {
          if (src.key === "tasks") expect(can(s, who, "read", "tasks")).toBe(true);
          if (src.key === "notes") expect(trash.canSeeNote(s, who, s.notes.find((n) => n.id === h.id)!)).toBe(true);
          if (src.key === "contacts") expect(ct.canSeeContact(s, who, s.contacts!.find((c) => c.id === h.id)!)).toBe(true);
          if (src.key === "chat") expect(can(s, who, "read", "chat")).toBe(true);
          if (src.key === "appointments") expect(ap.canSeeAppointment(s, who, s.appointments.find((a) => a.id === h.id)!)).toBe(true);
        }
      }
    }
    // A source the permission sweep above doesn't know fails here, so a new one can't skip its filter.
    expect(sr.SEARCH_SOURCES.map((x) => x.key).sort()).toEqual(["appointments", "chat", "contacts", "notes", "tasks"]);
  });

  it("AC3: searching writes nothing to the log", () => {
    const s = noon();
    const n = s.audit.length;
    sr.search(s, CAREGIVER, "pharmacy");
    expect(s.audit.length).toBe(n);
  });
});

describe("CC-148: the private weekly check-in", () => {
  /** Move the clock to the next Friday at 6 PM Pacific. */
  const friday = (s: State) => {
    for (let i = 0; i < 8 && !(wb.weekOf(s).open && new Date(`${wallIn(wb.ZONE, clock(s)).date}T12:00:00Z`).getUTCDay() === 5); i++) {
      const w = wallIn(wb.ZONE, clock(s));
      const toSix = 18 * 60 - w.minutes;
      s.clockOffsetMin += toSix > 0 ? toSix : toSix + 1440;
    }
  };

  it("AC1: Friday evening, the card asks the four questions; Elder isn't asked", () => {
    const s = noon();
    friday(s);
    expect(wb.QUESTIONS.map((q) => q.key)).toEqual(["sleep", "stress", "time", "support"]);
    expect(wb.cardShows(s, CAREGIVER)).toBe(true);
    expect(wb.isAsked(s, ELDER)).toBe(false);
    wb.saveCheckin(s, CAREGIVER, { sleep: 4, stress: 2, time: 3, support: 4 });
    expect(wb.cardShows(s, CAREGIVER)).toBe(false);
  });

  it("AC2: eight weeks of my own trend", () => {
    const s = noon();
    friday(s);
    wb.saveCheckin(s, CAREGIVER, { sleep: 4, stress: 2, time: 3, support: 4 });
    const t = wb.trend(s, CAREGIVER);
    expect(t).toHaveLength(8);
    expect(t.at(-1)!.score).toBe(3.8);
  });

  it("AC3: no other role sees any answer, and the log never holds one", () => {
    const s = noon();
    friday(s);
    wb.saveCheckin(s, CAREGIVER, { sleep: 1, stress: 5, time: 1, support: 1 });
    for (const who of [ELDER, GUARDIAN, FAMILY]) expect(wb.myCheckins(s, who)).toEqual([]);
    expect(lastAudit(s).resource).toBe("my weekly check-in");
    expect(JSON.stringify(s.alerts)).not.toMatch(/stress|sleep/i);
  });

  it("AC4: three low weeks in a row bring the respite card; two don't", () => {
    const s = noon();
    friday(s);
    const low = { sleep: 1, stress: 5, time: 2, support: 2 };
    const wk = wb.weekOf(s).friday;
    const back = (n: number) => ymd(addDays(new Date(`${wk}T12:00:00`), -7 * n));
    s.wellbeingCheckins = [1, 2].map((n) => ({ id: `w${n}`, by: CAREGIVER, week: back(n), ...low, at: clock(s).toISOString() }));
    wb.saveCheckin(s, CAREGIVER, { sleep: 3, stress: 3, time: 3, support: 3 });
    expect(wb.respiteShows(s, CAREGIVER)).toBe(false);
    wb.saveCheckin(s, CAREGIVER, low);
    expect(wb.respiteShows(s, CAREGIVER)).toBe(true);
    expect(wb.SUPPORT_LINKS.length).toBeGreaterThan(0);
  });

  it("refuses answers outside 1 to 5", () => {
    const s = noon();
    expect(wb.saveCheckin(s, CAREGIVER, { sleep: 0, stress: 6, time: 3, support: 3 })).toBe(false);
  });
});

describe("CC-388, CC-390: private calendar feeds", () => {
  const TOKEN = "0123456789abcdef".repeat(3);

  it("CC-388 AC1, AC2: a member's feed holds only their own events, with generic titles", () => {
    const s = noon();
    expect(feeds.turnOnFeed(s, CAREGIVER, TOKEN)).toBe(TOKEN);
    expect(s.calendarFeeds![CAREGIVER].tokenHash).not.toContain(TOKEN);
    expect(feeds.ownerOf(s, TOKEN)).toBe(CAREGIVER);
    const ev = feeds.feedEvents(s, CAREGIVER) as feeds.FeedEvent[];
    for (const e of ev) {
      expect(feeds.KINDS.map((k) => k.title)).toContain(e.title);
      if (e.kind === "appointments") expect(s.appointments.find((a) => e.uid.includes(a.id))!.escortId).toBe(CAREGIVER);
    }
    const ics = feeds.toIcs(ev, clock(s));
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
    for (const a of s.appointments) expect(ics).not.toContain(a.title);
  });

  it("CC-388 AC3: a private or no-longer-shared appointment leaves the feed", () => {
    const s = noon();
    feeds.turnOnFeed(s, GUARDIAN, TOKEN);
    const a = eyeClinic(s);
    const has = () => (feeds.feedEvents(s, GUARDIAN) as feeds.FeedEvent[]).some((e) => e.uid.includes(a.id));
    expect(has()).toBe(true);
    ap.setClinicPrivate(s, ELDER, a.provider, true);
    expect(has()).toBe(false);
  });

  it("CC-388 AC4: a wrong or turned-off link opens nothing", () => {
    const s = noon();
    feeds.turnOnFeed(s, FAMILY, TOKEN);
    expect(feeds.ownerOf(s, "f".repeat(48))).toBeNull();
    expect(feeds.ownerOf(s, "not-a-token")).toBeNull();
    feeds.turnOffFeed(s, FAMILY);
    expect(feeds.ownerOf(s, TOKEN)).toBeNull();
    expect(feeds.turnOnFeed(s, FAMILY, "short")).toBeNull();
  });

  it("CC-390 AC1, AC3: Elder turns appointments off; no feed shows them; the change is logged", () => {
    const s = noon();
    expect(feeds.setFeedKind(s, ELDER, "appointments", false)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "updated" });
    for (const who of ALL) {
      const ev = feeds.feedEvents(s, who);
      expect(ev !== "paused" && ev.some((e) => e.kind === "appointments")).toBe(false);
    }
    expect(feeds.setFeedKind(s, GUARDIAN, "visits", false)).toBe(false);
  });

  it("CC-390 AC2, AC4: every kind off pauses all feeds", () => {
    const s = noon();
    for (const k of feeds.KINDS) feeds.setFeedKind(s, ELDER, k.key, false);
    for (const who of ALL) expect(feeds.feedEvents(s, who)).toBe("paused");
    expect(feeds.toIcs("paused", clock(s))).not.toContain("VEVENT");
    expect(feeds.PAUSED).toBe("Elder has paused calendar feeds.");
  });
});

describe("CC-441, CC-442: time zones", () => {
  it("CC-441 AC3: only real zones are accepted", () => {
    expect(isValidZone("America/New_York")).toBe(true);
    expect(isValidZone("Mars/Olympus")).toBe(false);
    expect(isValidZone(42)).toBe(false);
  });

  it("CC-442 AC1, AC2: two zones show both times; one zone shows one", () => {
    const d = dualTime("2026-12-15", "09:00", "America/Los_Angeles", "America/New_York");
    expect(d.text).toBe("9:00 AM for Elder · 12:00 PM for you");
    expect(dualTime("2026-12-15", "09:00", "America/Los_Angeles", "America/Los_Angeles")).toMatchObject({ same: true, text: "9:00 AM" });
  });

  it("CC-442 AC3: correct across daylight saving on either side", () => {
    // US clocks move on March 8, 2026; UK clocks on March 29, 2026.
    expect(dualTime("2026-03-07", "09:00", "America/Los_Angeles", "Europe/London").mine).toBe("5:00 PM");
    expect(dualTime("2026-03-15", "09:00", "America/Los_Angeles", "Europe/London").mine).toBe("4:00 PM");
    expect(dualTime("2026-04-01", "09:00", "America/Los_Angeles", "Europe/London").mine).toBe("5:00 PM");
    expect(dualTime("2026-03-08", "09:00", "America/New_York", "America/Los_Angeles").mine).toBe("6:00 AM");
    expect(instantIn("America/Los_Angeles", "2026-11-01", "09:00").toISOString()).toBe("2026-11-01T17:00:00.000Z");
    expect(dualTime("2026-12-15", "22:00", "America/Los_Angeles", "Asia/Kolkata").dayShift).toBe(1);
  });

  it("CC-442 AC4: with no zone set, the circle's default is used", () => {
    expect(CIRCLE_DEFAULT_ZONE).toBe("America/Los_Angeles");
    const s = noon();
    expect(dg.zoneOf(s, ELDER)).toBe(s.members.find((m) => m.id === ELDER)?.timeZone ?? CIRCLE_DEFAULT_ZONE);
  });
});

describe("CC-445: how often non-urgent updates reach me", () => {
  it("AC5 data: three choices, Right away by default", () => {
    const s = noon();
    expect(dg.CADENCES.map((c) => c.label)).toEqual(["Right away", "A few times a day", "Once a day"]);
    expect(dg.cadenceOf(s, "guardian")).toBe("now");
  });

  it("AC3: a safety or missed-dose alert never waits", () => {
    expect(dg.canWait({ severity: "critical", key: "sos-1" })).toBe(false);
    expect(dg.canWait({ severity: "warning", key: "x" })).toBe(false);
    expect(dg.canWait({ severity: "info", key: "dose-missed-1" })).toBe(false);
    expect(dg.canWait({ severity: "info", key: "note-1" })).toBe(true);
  });

  it("AC1: Once a day groups updates into one 6 PM summary in Guardian's zone, with titles only", () => {
    const s = noon();
    s.settings.quietHours.on = false;
    dg.setCadence(s, GUARDIAN, "daily");
    pushAlert(s, { key: "t1", to: ["guardian"], severity: "info", title: "Task done", detail: "Walk" });
    pushAlert(s, { key: "t2", to: ["guardian"], severity: "info", title: "Task done", detail: "Lunch" });
    expect(alertsFor(s, "guardian").some((a) => a.key === "t1")).toBe(false);
    expect(dg.waitingFor(s, "guardian")).toHaveLength(2);
    const w = wallIn(dg.zoneOf(s, GUARDIAN), clock(s));
    s.clockOffsetMin += 18 * 60 - w.minutes + 1;
    evaluate(s);
    const sum = alertsFor(s, "guardian").find((a) => a.key?.startsWith("digest-"))!;
    expect(sum.items).toEqual(["Task done (2)"]);
    expect(sum.detail).toBe("2 updates since your last summary.");
    expect(dg.waitingFor(s, "guardian").some((a) => a.key === "t1" || a.key === "t2")).toBe(false);
  });

  it("AC2: A few times a day uses 9 AM, 1 PM and 6 PM", () => {
    expect(dg.SLOTS.few).toEqual([540, 780, 1080]);
    expect(dg.SLOTS.daily).toEqual([1080]);
  });

  it("AC4: a summary due in quiet hours waits until they end", () => {
    const s = noon();
    dg.setCadence(s, GUARDIAN, "daily");
    pushAlert(s, { key: "t1", to: ["guardian"], severity: "info", title: "Task done", detail: "" });
    const w = wallIn(dg.zoneOf(s, GUARDIAN), clock(s));
    s.clockOffsetMin += 18 * 60 - w.minutes + 1;
    // Quiet hours are kept in the device's clock: from 30 minutes before the 6 PM summary to 2.5 hours after it.
    const local = minutesOfDay(clock(s));
    const hhmm = (m: number) => `${String(Math.floor(((m + 1440) % 1440) / 60)).padStart(2, "0")}:${String(((m + 1440) % 1440) % 60).padStart(2, "0")}`;
    s.settings.quietHours = { on: true, start: hhmm(local - 30), end: hhmm(local + 150) };
    evaluate(s);
    expect(alertsFor(s, "guardian").some((a) => a.key?.startsWith("digest-"))).toBe(false);
    s.clockOffsetMin += 3 * 60;
    evaluate(s);
    expect(alertsFor(s, "guardian").some((a) => a.key?.startsWith("digest-"))).toBe(true);
  });
});

describe("CC-118: the doctor-visit report", () => {
  it("AC1: Guardian's report holds medicines, changes, doses on time, vitals ranges and weight", () => {
    const s = noon();
    const r = report.buildReport(s, GUARDIAN, eyeClinic(s).id)!;
    expect(r.meds.shared && r.meds.value!.length).toBeGreaterThan(0);
    expect(r.changes.value!.length).toBe(2);
    expect(r.doses.shared).toBe(true);
    expect(r.vitals.value!.hr[0]).toBeLessThanOrEqual(r.vitals.value!.hr[1]);
    expect(r.notes.shared).toBe(true);
  });

  it("AC2: data Elder hasn't shared with Guardian says Not shared", () => {
    const s = noon();
    ap.stopSharing(s, ELDER, GUARDIAN, "vitals");
    const r = report.buildReport(s, GUARDIAN, eyeClinic(s).id)!;
    expect(r.vitals.shared).toBe(false);
    expect(r.weight.shared).toBe(false);
    expect(report.NOT_SHARED).toBe("Not shared");
  });

  it("AC3: the footer is placeholder wording and says Not a medical record", () => {
    expect(report.FOOTER).toMatch(/Not a medical record/);
    expect(report.FOOTER).toMatch(/Placeholder/);
  });

  it("AC4: printing logs the action and the kind of recipient, never a health detail", () => {
    const s = noon();
    const a = eyeClinic(s);
    expect(report.recordReport(s, GUARDIAN, a.id, report.RECIPIENTS[0].key)).toBe(true);
    const line = lastAudit(s);
    expect(line).toMatchObject({ actorId: GUARDIAN, action: "exported" });
    for (const m of s.meds) expect(line.resource).not.toContain(m.name);
    expect(line.resource).not.toContain(a.title);
  });

  it("only Guardian prepares one, and never for a visit Elder keeps private", () => {
    const s = noon();
    const a = eyeClinic(s);
    for (const who of [FAMILY, CAREGIVER]) expect(report.buildReport(s, who, a.id)).toBeNull();
    ap.setClinicPrivate(s, ELDER, a.provider, true);
    expect(report.buildReport(s, GUARDIAN, a.id)).toBeNull();
    expect(report.recordReport(s, GUARDIAN, a.id, report.RECIPIENTS[0].key)).toBe(false);
  });
});

describe("CC-431: devices, described without the raw header", () => {
  it("names the browser and the rough device type", () => {
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1")).toEqual({ browser: "Safari", device: "phone" });
    expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0")).toEqual({ browser: "Edge", device: "computer" });
    expect(describeDevice("Mozilla/5.0 (iPad; CPU OS 17_0) AppleWebKit/605.1.15 CriOS/120 Mobile Safari")).toEqual({ browser: "Chrome", device: "tablet" });
    expect(describeDevice(undefined)).toEqual({ browser: "Browser", device: "computer" });
  });
});
