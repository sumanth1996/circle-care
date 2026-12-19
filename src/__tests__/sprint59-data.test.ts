// Sprint 59 data rules, on the clearly labelled dummy profiles only: the week ahead (CC-541) and the days that need
// someone (CC-542), quiet members (CC-545) and a friendly hello (CC-546), the next-shift preview (CC-237), and asking for
// a correction to a record (CC-351). Pinned to wall times, Pacific as the app keeps it.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { can, MATRIX } from "../data/policy";
import { addDays, fmtShortDay, minutesOfDay, toMin, ymd } from "../lib/time";
import { postHelp, claimHelp } from "../data/help";
import { auditLineVisible, HELLO_LINE } from "../data/apptPrivacy";
import * as wa from "../data/weekAhead";
import * as q from "../data/quietMembers";
import * as sp from "../data/shiftPreview";
import * as cr from "../data/corrections";
import type { Appointment, State } from "../data/types";

const at = (s: State, time: string) => {
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const noon = () => at(seed(), "12:00");
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const later = (s: State, days: number) => { s.clockOffsetMin += days * 1440; evaluate(s); return s; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const dayOf = (s: State, viewer: string, date: string) => wa.weekAhead(s, viewer).find((d) => d.date === date)!;
const titles = (s: State, viewer: string, date: string) => dayOf(s, viewer, date).items.map((i) => i.title);
/** Clear the seeded visits, shifts and help, so each test sets only what it checks. */
const blank = (s: State) => { s.familyVisits = []; s.shifts = []; s.help = []; s.appointments = s.appointments.filter((a) => a.date < todayOf(s) || a.date > day(s, 7)); s.visitQuietDays = []; return s; };
const appt = (s: State, id: string, date: string, extra: Partial<Appointment> = {}): Appointment => {
  const a: Appointment = { id, date, time: "10:00", durationMin: 60, kind: "doctor", title: "Dummy profile check-up", provider: "Dummy clinic", location: "1 Dummy St", medIds: [], status: "scheduled", createdBy: GUARDIAN, ...extra };
  s.appointments.push(a);
  return a;
};
const onShift = (s: State) => { s.visits = [{ id: "v-now", shiftId: "s-caregiver", caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() }]; };
const offShift = (s: State) => { s.visits = s.visits.filter((v) => v.date !== todayOf(s)); };

describe("Sprint 59 permissions", () => {
  it("adds hellos for Guardian, the preview for caregivers, and corrections asked by Elder and answered by the writer", () => {
    expect(MATRIX.hellos).toEqual({ read: ["guardian"], write: ["guardian"] });
    expect(MATRIX.shiftPreview).toEqual({ read: ["pro"], write: ["guardian"] });
    expect(MATRIX.corrections.write).toEqual(["elder", "guardian"]);
    expect(MATRIX.corrections.respond).toEqual(["guardian", "family", "pro"]);
  });
  it("keeps legal wording out of the corrections feature", () => {
    // The words people read: the code with its comments taken out.
    const src = (read("src/data/corrections.ts") + read("src/components/sprint59.tsx")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const w of [/\blegal\b/i, /\bright to\b/i, /\bHIPAA\b/, /\blaw\b/i, /\bcomplian/i, /\bdeadline\b/i]) expect(src).not.toMatch(w);
  });
});

/* ---------------- CC-541 ---------------- */

describe("CC-541: the week ahead by day", () => {
  it("lists the next 7 days from today, in the circle's time", () => {
    const s = noon();
    const w = wa.weekAhead(s, GUARDIAN);
    expect(w.map((d) => d.date)).toEqual([0, 1, 2, 3, 4, 5, 6].map((n) => day(s, n)));
    expect(w[0].label).toMatch(/^Today, /);
    expect(w[1].label).toMatch(/^Tomorrow, /);
  });

  it("shows visits, appointments and open tasks by day, each as its own rules allow", () => {
    const s = blank(noon());
    const d2 = day(s, 2);
    s.familyVisits = [{ id: "fv-1", by: FAMILY, date: d2, start: "14:00", end: "16:00", at: clock(s).toISOString() }];
    appt(s, "appt-week", d2);
    s.shifts = [{ id: "s-cg", caregiverId: CAREGIVER, days: [0, 1, 2, 3, 4, 5, 6], start: "08:00", end: "14:00", accepted: true }];
    const r = postHelp(s, GUARDIAN, { kind: "groceries", note: "", date: d2, time: "11:00", audience: [FAMILY] })!;
    expect(titles(s, GUARDIAN, d2)).toEqual(["Caregiver's shift, 8:00 AM to 2:00 PM", "Dummy profile check-up, 10:00 AM", "Groceries", "Family member visiting, 2:00 PM to 4:00 PM"]);
    // Family member: the appointment is "Appointment" and its time only; their own visit is "Your visit".
    expect(titles(s, FAMILY, d2)).toEqual(["Caregiver's shift, 8:00 AM to 2:00 PM", "Appointment, 10:00 AM", "Groceries", "Your visit, 2:00 PM to 4:00 PM"]);
    // Caregiver: no visit plan, a request only for Family member stays off, and only their own shift.
    expect(titles(s, CAREGIVER, d2)).toEqual(["Your shift, 8:00 AM to 2:00 PM", "Appointment, 10:00 AM"]);
    claimHelp(s, FAMILY, r.id, r.rev);
    expect(dayOf(s, FAMILY, d2).items.find((i) => i.kind === "task")).toMatchObject({ status: "claimed", mine: true });
  });

  it("keeps an appointment Elder marked private hers, with no placeholder", () => {
    const s = blank(noon());
    appt(s, "appt-private", day(s, 1), { elderPrivate: true });
    for (const v of [GUARDIAN, FAMILY, CAREGIVER]) expect(dayOf(s, v, day(s, 1)).items).toEqual([]);
  });

  it("shows nothing beyond emergencies to family and caregivers while Elder pauses sharing", () => {
    const s = noon();
    s.settings.sharingPaused = true;
    for (const v of [FAMILY, CAREGIVER]) expect(wa.weekAhead(s, v).flatMap((d) => [...d.items, ...d.needs])).toEqual([]);
    expect(wa.weekAhead(s, GUARDIAN).some((d) => d.items.length)).toBe(true);
  });

  it("follows a caregiver's shift limits for care tasks", () => {
    const s = blank(noon());
    s.tasks.push({ id: "t-once-cg", title: "Dummy profile next step", icon: "check", time: "09:00", recurrence: "once", assignee: CAREGIVER, date: day(s, 1) });
    offShift(s);
    expect(titles(s, CAREGIVER, day(s, 1))).toEqual([]);
    onShift(s);
    expect(titles(s, CAREGIVER, day(s, 1))).toEqual(["Dummy profile next step"]);
  });
});

/* ---------------- CC-542 ---------------- */

describe("CC-542: days that need someone", () => {
  it("flags a day with no planned visit, and I can help opens the visit plan for that day", () => {
    const s = blank(noon());
    const d3 = day(s, 3);
    expect(dayOf(s, GUARDIAN, d3).needs).toEqual([{ kind: "visit", date: d3, to: `/app/guardian/visits?day=${d3}` }]);
    expect(dayOf(s, FAMILY, d3).needs[0]).toMatchObject({ kind: "visit", to: `/app/family/visits?day=${d3}` });
    s.familyVisits = [{ id: "fv-2", by: FAMILY, date: d3, start: "10:00", end: "11:00", at: clock(s).toISOString() }];
    expect(dayOf(s, GUARDIAN, d3).needs).toEqual([]);
  });

  it("never flags a day Elder asked to keep quiet, and counts a family member's own shift as a visit", () => {
    const s = blank(noon());
    s.visitQuietDays = [{ id: "q-1", date: day(s, 4), by: ELDER, at: clock(s).toISOString() } as never];
    expect(dayOf(s, GUARDIAN, day(s, 4)).needs).toEqual([]);
    expect(dayOf(s, GUARDIAN, day(s, 4)).quiet).toBe(true);
    const wd = new Date(`${day(s, 5)}T12:00:00`).getDay();
    s.shifts = [{ id: "s-fam", caregiverId: FAMILY, days: [wd], start: "10:00", end: "16:00", accepted: true }];
    expect(dayOf(s, GUARDIAN, day(s, 5)).needs).toEqual([]);
    s.shifts = [{ id: "s-cg", caregiverId: CAREGIVER, days: [wd], start: "08:00", end: "14:00", accepted: true }];
    expect(dayOf(s, GUARDIAN, day(s, 5)).needs.map((n) => n.kind)).toEqual(["visit"]);
  });

  it("flags an unclaimed ride for the people who could take it, linking to its claim on the Help board", () => {
    const s = blank(noon());
    const d1 = day(s, 1);
    const r = postHelp(s, GUARDIAN, { kind: "ride", note: "", date: d1, time: "09:30", audience: [FAMILY, CAREGIVER] })!;
    expect(dayOf(s, FAMILY, d1).needs.find((n) => n.kind === "ride")).toEqual({ kind: "ride", date: d1, id: r.id, time: "09:30", to: `/app/family?show=${r.id}` });
    // A paid caregiver can't read the visit plan, so only the ride is flagged for them.
    expect(dayOf(s, CAREGIVER, d1).needs).toEqual([{ kind: "ride", date: d1, id: r.id, time: "09:30", to: `/app/caregiver/help?show=${r.id}` }]);
    expect(wa.needWords(dayOf(s, CAREGIVER, d1).needs[0])).toBe("A ride at 9:30 AM isn't taken yet");
    claimHelp(s, CAREGIVER, r.id, r.rev);
    expect(dayOf(s, FAMILY, d1).needs.map((n) => n.kind)).toEqual(["visit"]);
  });

  it("flags a ride to an appointment that needs a driver, linking to Rides", () => {
    const s = blank(noon());
    appt(s, "appt-ride", day(s, 2), { ride: { needed: true } });
    expect(dayOf(s, CAREGIVER, day(s, 2)).needs).toEqual([{ kind: "apptRide", date: day(s, 2), id: "appt-ride", time: "10:00", to: "/app/caregiver/rides" }]);
    s.appointments.find((a) => a.id === "appt-ride")!.ride!.by = FAMILY;
    expect(dayOf(s, CAREGIVER, day(s, 2)).needs).toEqual([]);
  });
});

/* ---------------- CC-545, CC-546 ---------------- */

describe("CC-545: members who have gone quiet", () => {
  it("nobody is quiet in the fresh demo; after 21 days without activity, Guardian sees who is", () => {
    const s = noon();
    expect(q.quietMembers(s, GUARDIAN)).toEqual([]);
    later(s, 22);
    expect(q.quietMembers(s, GUARDIAN).map((m) => m.id).sort()).toEqual([CAREGIVER, FAMILY].sort());
  });

  it("is worked out on read from what the app already keeps: one view brings them back", () => {
    const s = later(noon(), 22);
    s.audit.push({ id: "a-x", at: clock(s).toISOString(), actorId: FAMILY, action: "viewed", resource: "the Help board", prev: "", hash: "" });
    expect(q.isGoneQuiet(s, GUARDIAN, FAMILY)).toBe(false);
    expect(q.isGoneQuiet(s, GUARDIAN, CAREGIVER)).toBe(true);
  });

  it("never marks Elder, Guardian, someone just invited, a pending invite or a text-only member", () => {
    const s = later(noon(), 30);
    s.members.push({ id: "m-new", name: "Dummy profile cousin", short: "Cousin", role: "family", relation: "Cousin", phone: "", color: "", status: "active", invitedAt: addDays(clock(s), -5).toISOString(), demo: true });
    s.members.push({ id: "m-text", name: "Dummy profile neighbour", short: "Neighbour", role: "family", relation: "Neighbour", phone: "", color: "", status: "active", textOnly: true, demo: true });
    const ids = q.quietMembers(s, GUARDIAN).map((m) => m.id);
    for (const id of [ELDER, GUARDIAN, "m-new", "m-text", "m-respite"]) expect(ids).not.toContain(id);
  });

  it("only Guardian ever sees the mark", () => {
    const s = later(noon(), 22);
    for (const v of [ELDER, FAMILY, CAREGIVER]) expect(q.quietMembers(s, v)).toEqual([]);
    expect(q.QUIET_LINE).not.toMatch(/\d|days|did|didn't/);
  });
});

describe("CC-546: a friendly hello", () => {
  it("sends one in-app note to that member, linking to Catch up on their home, and logs it for Guardian only", () => {
    const s = later(noon(), 22);
    expect(q.canHello(s, GUARDIAN, FAMILY)).toBe(true);
    expect(q.sendHello(s, GUARDIAN, FAMILY)).toBe(true);
    const note = s.alerts.filter((a) => a.title === q.HELLO_TITLE);
    expect(note).toHaveLength(1);
    expect(note[0]).toMatchObject({ to: ["family"], link: "/app/family", detail: q.HELLO_TEXT });
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created" });
    expect(lastAudit(s).resource).toContain(HELLO_LINE);
    expect(auditLineVisible(s, GUARDIAN, lastAudit(s).resource)).toBe(true);
    expect(auditLineVisible(s, ELDER, lastAudit(s).resource)).toBe(false);
  });

  it("rests 14 days after a hello, says when it's back, and then can go again", () => {
    const s = later(noon(), 22);
    q.sendHello(s, GUARDIAN, FAMILY);
    expect(q.canHello(s, GUARDIAN, FAMILY)).toBe(false);
    expect(q.helloAgainDay(s, FAMILY)).toBe(new Date(addDays(clock(s), 14)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }));
    expect(q.sendHello(s, GUARDIAN, FAMILY)).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(s.alerts.filter((a) => a.title === q.HELLO_TITLE)).toHaveLength(1);
    later(s, 14);
    expect(q.helloAgainDay(s, FAMILY)).toBeNull();
    expect(q.canHello(s, GUARDIAN, FAMILY)).toBe(true);
  });

  it("refuses anyone but Guardian, and a member who isn't quiet, with a log line", () => {
    const s = later(noon(), 22);
    expect(q.sendHello(s, FAMILY, CAREGIVER)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    const t = noon();
    expect(q.sendHello(t, GUARDIAN, FAMILY)).toBe(false);
    expect(lastAudit(t).action).toBe("denied");
  });
});

/* ---------------- CC-237 ---------------- */

describe("CC-237: the next shift, the evening before", () => {
  const withShift = (time: string) => {
    const s = at(seed(), time);
    s.shifts = [{ id: "s-caregiver", caregiverId: CAREGIVER, days: [0, 1, 2, 3, 4, 5, 6], start: "08:00", end: "14:00", accepted: true }];
    return s;
  };

  it("opens at 5 PM the evening before, with tomorrow's task titles and times only", () => {
    expect(sp.previewState(withShift("16:59"), CAREGIVER).kind).toBe("notYet");
    const s = withShift("17:30");
    const p = sp.previewFor(s, CAREGIVER)!;
    expect(p).toMatchObject({ date: day(s, 1), start: "08:00", end: "14:00" });
    expect(p.tasks.map((t) => t.title)).toContain("Breakfast");
    expect(p.tasks.map((t) => t.title)).not.toContain("Drink a glass of water"); // Elder's own
    for (const t of p.tasks) expect(Object.keys(t).sort()).toEqual(["time", "title"]);
    expect(JSON.stringify(p)).not.toMatch(/Lisinopril|Metformin|mg\b/);
  });

  it("shows nothing without a shift tomorrow, and nothing to anyone but a caregiver", () => {
    const s = at(seed(), "18:00");
    s.shifts = [];
    expect(sp.previewState(s, CAREGIVER).kind).toBe("none");
    for (const v of [GUARDIAN, FAMILY, ELDER]) expect(sp.previewState(withShift("18:00"), v).kind).toBe("hidden");
  });

  it("Guardian turns it off for the caregiver (on by default), and nothing shows; anyone else is refused", () => {
    const s = withShift("18:00");
    expect(sp.previewOn(s, CAREGIVER)).toBe(true);
    expect(sp.setPreview(s, FAMILY, CAREGIVER, false)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    expect(sp.setPreview(s, GUARDIAN, CAREGIVER, false)).toBe(true);
    expect(lastAudit(s).resource).toContain("(off)");
    expect(sp.previewState(s, CAREGIVER).kind).toBe("off");
    expect(sp.viewPreview(s, CAREGIVER)).toBe(false);
    sp.setPreview(s, GUARDIAN, CAREGIVER, true);
    expect(s.settings.shiftPreviewOff).toBeUndefined();
    expect(sp.setPreview(s, GUARDIAN, FAMILY, false)).toBe(false);
  });

  it("audits every view, and keeps to Elder's sharing", () => {
    const s = withShift("18:00");
    expect(sp.viewPreview(s, CAREGIVER)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "viewed", resource: `the next-shift preview for ${fmtShortDay(day(s, 1))}` });
    sp.viewPreview(s, CAREGIVER);
    expect(s.audit.filter((a) => a.resource.startsWith("the next-shift preview")).length).toBe(2);
    s.settings.stopShared = { [CAREGIVER]: ["tasks"] };
    expect(sp.previewState(s, CAREGIVER).kind).toBe("hidden");
    s.settings.stopShared = {};
    s.settings.sharingPaused = true;
    expect(sp.previewState(s, CAREGIVER).kind).toBe("hidden");
  });
});

/* ---------------- CC-351 ---------------- */

describe("CC-351: asking for a correction to a record", () => {
  const note = (s: State) => s.notes.find((n) => n.by === CAREGIVER)!;

  it("Elder asks about a note and its writer gets the request", () => {
    const s = noon();
    const n = note(s);
    expect(cr.canAsk(s, ELDER, "note", n.id)).toBe(true);
    const r = cr.askCorrection(s, ELDER, { kind: "note", itemId: n.id, field: "text", what: "We went to the rose garden, not the lake." })!;
    expect(r).toMatchObject({ to: CAREGIVER, status: "waiting", by: ELDER });
    expect(s.alerts.some((a) => a.key === `correction-${r.id}` && a.to.includes("caregiver") && a.link === "/app/caregiver/corrections")).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "created", resource: "a correction request (note)" });
    // One waiting request per part of a record.
    expect(cr.canAsk(s, ELDER, "note", n.id)).toBe(false);
  });

  it("a medicine goes to Guardian; Guardian asks only with Elder; nobody else asks", () => {
    const s = noon();
    s.corrections = [];
    expect(cr.responderFor(s, "med", "med-metformin")).toBe(GUARDIAN);
    expect(cr.canAsk(s, GUARDIAN, "med", "med-metformin")).toBe(false); // she can change it herself
    const n = note(s);
    expect(cr.askCorrection(s, GUARDIAN, { kind: "note", itemId: n.id, field: "text", what: "Dummy profile: wrong place." })).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    expect(cr.askCorrection(s, GUARDIAN, { kind: "note", itemId: n.id, field: "text", what: "Dummy profile: wrong place.", withElder: true })).toMatchObject({ withElder: true, to: CAREGIVER });
    expect(cr.askCorrection(s, FAMILY, { kind: "med", itemId: "med-metformin", field: "instructions", what: "x" })).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
  });

  it("accepted: the record is updated, the original stays visible marked Corrected with who and when, and it's logged", () => {
    const s = noon();
    onShift(s);
    const n = note(s);
    const before = n.text;
    const r = cr.askCorrection(s, ELDER, { kind: "note", itemId: n.id, field: "text", what: "It was the rose garden." })!;
    expect(cr.acceptCorrection(s, GUARDIAN, r.id, "Rose garden")).toBe(false); // not the writer
    expect(cr.acceptCorrection(s, CAREGIVER, r.id, "We walked to the rose garden. Elder loved the roses!")).toBe(true);
    expect(n.text).toBe("We walked to the rose garden. Elder loved the roses!");
    expect(s.revisions?.some((v) => v.kind === "note" && v.itemId === n.id && v.before.text === before)).toBe(true);
    const done = s.corrections!.find((x) => x.id === r.id)!;
    expect(done).toMatchObject({ status: "accepted", answeredBy: CAREGIVER, before });
    expect(s.audit.some((a) => a.actorId === CAREGIVER && a.resource === "a record after a correction request (note, corrected)")).toBe(true);
    // Everyone who can see the note sees the mark and the original words.
    expect(cr.marksOn(s, FAMILY, "note", n.id).map((x) => x.before)).toEqual([before]);
    expect(cr.correctedLine(s, ELDER, done)).toMatch(/^Corrected by Caregiver on /);
    expect(s.alerts.some((a) => a.key === `correction-answer-${r.id}` && a.to.includes("elder"))).toBe(true);
  });

  it("a caregiver answers only while they can see the record (on shift)", () => {
    const s = noon();
    offShift(s);
    const n = note(s);
    const r = cr.askCorrection(s, ELDER, { kind: "note", itemId: n.id, field: "text", what: "Wrong place." })!;
    expect(cr.canAnswer(s, CAREGIVER, r)).toBe(false);
    expect(cr.askedOf(s, CAREGIVER).map((x) => x.id)).toEqual([r.id]);
    onShift(s);
    expect(cr.canAnswer(s, CAREGIVER, r)).toBe(true);
  });

  it("declined: Elder sees the reason and adds her own statement, kept with the record", () => {
    const s = noon();
    const r = s.corrections!.find((x) => x.id === "cr-demo-1")!;
    expect(cr.declineCorrection(s, GUARDIAN, r.id, "")).toBe(false);
    expect(cr.declineCorrection(s, GUARDIAN, r.id, "The pharmacy label says with water. Dummy profile.")).toBe(true);
    expect(cr.requestsFor(s, ELDER).find((x) => x.id === r.id)).toMatchObject({ status: "declined", reason: "The pharmacy label says with water. Dummy profile." });
    expect(cr.addStatement(s, FAMILY, r.id, "Not mine to add")).toBe(false);
    expect(cr.addStatement(s, ELDER, r.id, "I still take it with breakfast.")).toBe(true);
    expect(cr.addStatement(s, ELDER, r.id, "Twice")).toBe(false);
    expect(cr.marksOn(s, FAMILY, "med", "med-lisinopril")[0].statement?.text).toBe("I still take it with breakfast.");
    expect(s.meds.find((m) => m.id === "med-lisinopril")!.instructions).toBe("Take with a full glass of water.");
  });

  it("no answer after 30 days shows Overdue to Elder and Guardian, as a reminder only", () => {
    const s = noon();
    const demo = s.corrections!.find((x) => x.id === "cr-demo-1")!;
    expect(cr.isOverdue(s, demo)).toBe(true);
    expect(cr.requestsFor(s, ELDER).map((x) => x.id)).toContain(demo.id);
    expect(cr.requestsFor(s, GUARDIAN).map((x) => x.id)).toContain(demo.id);
    expect(cr.requestsFor(s, CAREGIVER)).toEqual([]);
    const r = cr.askCorrection(s, ELDER, { kind: "note", itemId: note(s).id, field: "text", what: "Wrong place." })!;
    later(s, 29);
    expect(cr.isOverdue(s, r)).toBe(false);
    later(s, 1);
    expect(cr.isOverdue(s, r)).toBe(true);
    expect(cr.OVERDUE_LINE).toBe("No answer yet after 30 days.");
  });

  it("works for a visit check-in and a visit's notes too, by their writers", () => {
    const s = noon();
    const c = s.visitCheckins!.find((x) => x.id === "vc-demo")!;
    expect(cr.fieldsOf(s, "checkin", c.id).map((f) => f.key)).toEqual(expect.arrayContaining(["mail", "upkeep"]));
    expect(cr.responderFor(s, "checkin", c.id)).toBe(GUARDIAN);
    const r = cr.askCorrection(s, ELDER, { kind: "checkin", itemId: c.id, field: "upkeep", what: "The porch light works now." })!;
    expect(cr.acceptCorrection(s, GUARDIAN, r.id, "The porch light was out; fixed since.")).toBe(true);
    expect(c.items.upkeep?.note).toBe("The porch light was out; fixed since.");
    const a = s.appointments.find((x) => x.notes)!;
    if (a) expect(cr.responderFor(s, "visitNote", a.id)).toBe(a.notes!.updatedBy ?? a.notes!.by);
    expect(can(s, ELDER, "write", "corrections")).toBe(true);
  });
});
