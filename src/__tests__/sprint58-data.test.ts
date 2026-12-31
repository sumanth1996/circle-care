// Sprint 58 data rules, on the clearly labelled dummy profiles only: calm saves (CC-551, CC-552), the month recap
// (CC-549, CC-550), the holiday invite card and link (CC-555, CC-556), on-call evenings (CC-537, CC-538), a test alert
// and quiet hours (CC-539, CC-540), whose turn (CC-547, CC-548), tasks while visiting (CC-543, CC-544), how loud alerts
// are (CC-553) and the homepage line (CC-554). Pinned to wall times, Pacific as the app keeps it.
import { afterEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import { postHelp } from "../data/help";
import { cadenceOf, CADENCES } from "../data/digest";
import { setupSteps, loadNewAccountDemo } from "../data/setup";
import * as save from "../lib/calmSave";
import * as mr from "../data/monthRecap";
import * as hi from "../data/holidayInvite";
import * as oc from "../data/onCall";
import * as lv from "../data/alertLevels";
import * as fair from "../data/fairShare";
import * as vt from "../data/visitTasks";
import { addVisit } from "../data/visits";
import type { HelpRequest, State } from "../data/types";

const at = (s: State, time: string) => {
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const noon = () => at(seed(), "12:00");
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const guardianNotes = (s: State, key: string) => s.alerts.filter((a) => a.key?.startsWith(key) && a.to.includes("guardian"));
const ROOT = resolve(__dirname, "../..");

afterEach(() => { vi.unstubAllGlobals(); });

/* ---------------- CC-551, CC-552 ---------------- */

describe("CC-551, CC-552: calm saves", () => {
  const storage = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it("offline pauses saving, with the calm words", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(save.isOffline()).toBe(true);
    expect(save.attemptProblem()).toBe("offline");
    expect(save.OFFLINE_TEXT).toBe("You're offline and saving is paused.");
    vi.stubGlobal("navigator", { onLine: true });
    expect(save.attemptProblem()).toBeNull();
  });
  it("says what didn't save and that the text is still there", () => {
    expect(save.failText("note", "offline")).toMatch(/^Your note didn't save\. You're offline/);
    expect(save.failText("note", "failed")).toContain("What you typed is still here.");
  });
  it("a forced failure is used up one save at a time, so Try again can succeed", () => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("sessionStorage", storage());
    sessionStorage.setItem(save.FAIL_KEY, "2");
    expect(save.attemptProblem()).toBe("failed");
    expect(save.attemptProblem()).toBe("failed");
    expect(save.attemptProblem()).toBeNull();
  });
  it("the reference code has the friendly error code's form", () => {
    const code = save.makeRef();
    expect(code).toMatch(save.REF_PATTERN);
    expect(read("server/errorRef.ts")).toContain("23456789ABCDEFGHJKMNPQRSTUVWXYZ");
    expect(save.makeRef(() => new Uint8Array([0, 1, 2, 3, 4, 5]))).toBe("E-234567");
  });
});

function read(p: string) { return readFileSync(resolve(ROOT, p), "utf8"); }

/* ---------------- CC-549, CC-550 ---------------- */

describe("CC-549: the monthly circle recap", () => {
  const lastMonth = (s: State) => mr.pickableMonths(s)[0];
  it("only months that have ended can be picked, in the circle's time", () => {
    const s = noon();
    const now = todayOf(s).slice(0, 7);
    expect(mr.pickableMonths(s)).not.toContain(now);
    expect(mr.ended(s, now)).toBe(false);
    expect(mr.recapFor(s, GUARDIAN, now).kind).toBe("none");
    expect(mr.ended(s, lastMonth(s))).toBe(true);
  });
  it("counts visits, finished tasks and help posts by role, for that month only", () => {
    const s = noon();
    const m = lastMonth(s);
    s.familyVisits = [
      { id: "v1", by: FAMILY, date: `${m}-03`, start: "10:00", end: "11:00", at: `${m}-01T10:00:00.000Z` },
      { id: "v2", by: FAMILY, date: `${m}-28`, start: "10:00", end: "11:00", at: `${m}-01T10:00:00.000Z` },
      { id: "v3", by: GUARDIAN, date: `${m}-15`, start: "10:00", end: "11:00", at: `${m}-01T10:00:00.000Z`, removedAt: `${m}-14T10:00:00.000Z` },
    ];
    s.taskLogs = [...s.taskLogs, { taskId: "t1", date: `${m}-10`, by: CAREGIVER, at: `${m}-10T18:00:00.000Z` }, { taskId: "t2", date: `${m}-11`, by: ELDER, at: `${m}-11T18:00:00.000Z` }];
    s.help = [...(s.help ?? []), { id: "h-x", kind: "groceries", note: "", date: `${m}-05`, time: "10:00", audience: [FAMILY], by: GUARDIAN, at: `${m}-04T18:00:00.000Z`, status: "done", doneBy: FAMILY, closedAt: `${m}-05T18:00:00.000Z`, rev: 3, history: [] }];
    const rows = mr.countMonth(s, m);
    const row = (r: string) => rows.find((x) => x.role === r)!;
    expect(row("family").visits).toBe(2);
    expect(row("guardian").visits).toBe(0);
    expect(row("family").tasks).toBeGreaterThanOrEqual(1);
    expect(row("pro").tasks).toBeGreaterThanOrEqual(1);
    expect(row("guardian").posts).toBeGreaterThanOrEqual(1);
    // Elder's own routines are hers: her row counts only help she asked for.
    expect(row("elder").tasks).toBe(0);
  });
  it("shows the kept dummy-profile month to Guardian only, and logs each view", () => {
    const s = noon();
    const v = mr.recapFor(s, GUARDIAN, lastMonth(s));
    expect(v.kind).toBe("recap");
    if (v.kind === "recap") { expect(v.demo).toBe(true); expect(v.rows.map((r) => r.role)).toContain("family"); }
    for (const id of [FAMILY, CAREGIVER, ELDER]) expect(mr.recapFor(s, id, lastMonth(s)).kind).toBe("none");
    expect(mr.viewRecap(s, GUARDIAN, lastMonth(s))).toBe(true);
    expect(lastAudit(s).action).toBe("viewed");
    expect(lastAudit(s).resource).toContain(mr.monthName(lastMonth(s)));
    expect(mr.viewRecap(s, FAMILY, lastMonth(s))).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });
  it("follows Elder's sharing: paused hides it all, and a column she stopped sharing shows Not shared", () => {
    const s = noon();
    s.settings.stopShared = { ...(s.settings.stopShared ?? {}), [GUARDIAN]: ["help"] };
    const v = mr.recapFor(s, GUARDIAN, lastMonth(s));
    expect(v.kind === "recap" && v.shown.posts).toBe(false);
    expect(v.kind === "recap" && v.shown.visits).toBe(true);
    s.settings.sharingPaused = true;
    expect(mr.recapFor(s, GUARDIAN, lastMonth(s)).kind).toBe("paused");
  });
  it("keeps a finished month once, and no more than a year", () => {
    const s = noon();
    const before = (s.monthRecaps ?? []).length;
    mr.runMonthRecap(s);
    mr.runMonthRecap(s);
    expect((s.monthRecaps ?? []).length).toBe(before);
    s.monthRecaps = [...(s.monthRecaps ?? []), { month: "2001-01", rows: [], at: "2001-02-01T00:00:00.000Z" }];
    mr.runMonthRecap(s);
    expect(s.monthRecaps!.some((r) => r.month === "2001-01")).toBe(false);
  });
});

describe("CC-550: print or save the monthly recap", () => {
  it("Guardian's printout is logged; anyone else is refused and that is logged", () => {
    const s = noon();
    const m = mr.pickableMonths(s)[0];
    expect(mr.printRecap(s, GUARDIAN, m)).toBe(true);
    expect(lastAudit(s).action).toBe("exported");
    expect(mr.printRecap(s, FAMILY, m)).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });
});

/* ---------------- CC-555, CC-556 ---------------- */

describe("CC-555: holiday invite card", () => {
  it("lists holiday days with their name and, when covered, who is coming by role only", () => {
    const s = noon();
    const days = hi.cardDays(s, GUARDIAN);
    expect(days.length).toBeGreaterThan(0);
    expect(days[0]).toMatchObject({ name: "Family holiday", open: true, roles: [] });
    expect(Object.keys(days[0]).sort()).toEqual(["date", "name", "open", "roles"]);
    addVisit(s, FAMILY, { date: days[0].date, start: "12:00", end: "14:00" });
    expect(hi.cardDays(s, GUARDIAN)[0]).toMatchObject({ open: false, roles: ["Family member"] });
  });
  it("Guardian copies the circle invite link with a holiday target; nothing is sent", () => {
    const s = noon();
    const alerts = s.alerts.length;
    expect(hi.copyHolidayLink(s, GUARDIAN, FAMILY)).toBe(`/app/invite/${FAMILY}?to=holiday`);
    expect(lastAudit(s).resource).toContain("nothing sent");
    expect(s.alerts.length).toBe(alerts);
  });
  it("is Guardian's alone, only for family, and refused from an expired invite, each refusal audited", () => {
    const s = noon();
    expect(hi.copyHolidayLink(s, FAMILY, FAMILY)).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    expect(hi.copyHolidayLink(s, GUARDIAN, CAREGIVER)).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    s.members.push({ id: "m-cousin", name: "Dummy cousin (demo)", short: "Cousin", role: "family", relation: "Cousin", phone: "", color: "#34C759", status: "pending", invitedAt: addDays(clock(s), -4).toISOString(), demo: true });
    expect(hi.copyHolidayLink(s, GUARDIAN, "m-cousin")).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
  });
});

describe("CC-556: the invite link opens the holiday plan", () => {
  it("accepts only targets on the fixed list", () => {
    expect(hi.safeTarget("holiday")).toBe("holiday");
    for (const bad of ["", null, "https://example.com", "//example.com", "../settings", "__proto__", "constructor", "toString"]) expect(hi.safeTarget(bad)).toBeNull();
  });
  it("a member goes straight to the plan, a fresh invite waits for Accept, and an old or reset one is expired", () => {
    const s = noon();
    expect(hi.inviteStatus(s, FAMILY)).toBe("member");
    s.members.push({ id: "m-new", name: "Dummy relative (demo)", short: "Relative", role: "family", relation: "Niece", phone: "", color: "#34C759", status: "pending", invitedAt: addDays(clock(s), -1).toISOString(), demo: true });
    expect(hi.inviteStatus(s, "m-new")).toBe("pending");
    s.clockOffsetMin += 3 * 24 * 60;
    expect(hi.inviteStatus(s, "m-new")).toBe("expired");
    s.members.find((m) => m.id === FAMILY)!.status = "revoked";
    expect(hi.inviteStatus(s, FAMILY)).toBe("expired");
    expect(hi.inviteStatus(s, "no-such-member")).toBe("expired");
  });
  it("lands on an in-app page for the role, always under /app", () => {
    expect(hi.landingFor({ role: "family" }, "holiday")).toBe("/app/family/visits?plan=holiday");
    expect(hi.landingFor({ role: "guardian" }, "holiday")).toBe("/app/guardian/visits?plan=holiday");
    expect(hi.landingFor(undefined, "holiday").startsWith("/app/")).toBe(true);
    const s = noon();
    expect(hi.openDays(s, FAMILY).every((d) => d.open)).toBe(true);
  });
});

/* ---------------- CC-537, CC-538 ---------------- */

describe("CC-537: who is on call each evening", () => {
  it("Guardian sets a member; the circle and Elder see the role, and the change is audited", () => {
    const s = noon();
    expect(oc.setOnCall(s, GUARDIAN, day(s, 3), CAREGIVER)).toBe(true);
    expect(lastAudit(s).resource).toContain("Caregiver");
    expect(oc.nightState(s, day(s, 3))).toMatchObject({ kind: "set", role: "Caregiver" });
    expect(oc.tonightFor(s, ELDER)).toMatchObject({ kind: "set", role: "Family member" });
  });
  it("only Guardian sets the rota, and never someone outside the circle; refusals are audited", () => {
    const s = noon();
    expect(oc.setOnCall(s, FAMILY, day(s, 3), FAMILY)).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(oc.setOnCall(s, GUARDIAN, day(s, 3), ELDER)).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(oc.setOnCall(s, GUARDIAN, day(s, 30), FAMILY)).toBe(false);
  });
  it("with no one set for tonight, from 5 PM the evening reads Nobody yet", () => {
    const s = noon();
    oc.setOnCall(s, GUARDIAN, todayOf(s), "");
    expect(oc.nightState(s, todayOf(s)).kind).toBe("open");
    at(s, "17:00");
    expect(oc.nightWords(oc.nightState(s, todayOf(s)))).toBe(oc.NOBODY_YET);
  });
  it("carries the one plain line about emergencies", () => {
    expect(oc.NOT_EMERGENCY).toBe("This is not an emergency service. In an emergency, call 911.");
  });
});

describe("CC-538: swap an on-call evening", () => {
  it("the person on call offers it; another member takes it; Guardian gets one note; the first to take it wins", () => {
    const s = noon();
    const tonight = todayOf(s);
    expect(oc.offerNight(s, CAREGIVER, tonight)).toBe(false);
    expect(oc.offerNight(s, FAMILY, tonight)).toBe(true);
    expect(oc.canTake(s, tonight, FAMILY)).toBe(false);
    expect(oc.takeNight(s, CAREGIVER, tonight)).toEqual({ ok: true });
    expect(oc.nightOn(s, tonight)!.memberId).toBe(CAREGIVER);
    expect(guardianNotes(s, "oncall-taken")).toHaveLength(1);
    expect(guardianNotes(s, "oncall-taken")[0].detail).toContain("Caregiver took");
    expect(oc.takeNight(s, GUARDIAN, tonight)).toMatchObject({ ok: false, heldBy: CAREGIVER });
    expect(guardianNotes(s, "oncall-taken")).toHaveLength(1);
  });
  it("untaken by 4 PM, the night stays theirs and Guardian is told once, worked out when read", () => {
    const s = noon();
    const tonight = todayOf(s);
    oc.offerNight(s, FAMILY, tonight);
    s.clockOffsetMin += toMin("16:00") - minutesOfDay(clock(s));
    const n = oc.nightOn(s, tonight)!;
    expect(oc.offerLapsed(s, n)).toBe(true);
    expect(oc.offerOpen(s, n)).toBe(false);
    expect(oc.takeNight(s, CAREGIVER, tonight).ok).toBe(false);
    evaluate(s); evaluate(s);
    expect(guardianNotes(s, "oncall-lapsed")).toHaveLength(1);
    expect(guardianNotes(s, "oncall-lapsed")[0].detail).toContain("stays with Family member");
    expect(oc.nightOn(s, tonight)!.memberId).toBe(FAMILY);
    expect(oc.offerNight(s, FAMILY, tonight)).toBe(false);
  });
});

/* ---------------- CC-539, CC-540, CC-553 ---------------- */

describe("CC-539: a test alert to my own device", () => {
  it("is noted for Guardian only, sends nothing to anyone, and is audited", () => {
    const s = noon();
    const alerts = s.alerts.length;
    expect(lv.sendTest(s, GUARDIAN, "banner")).toBe(true);
    expect(s.alerts.length).toBe(alerts);
    expect(lastAudit(s).resource).toBe("a test alert to their own device");
    expect(lv.TEST_TEXT).not.toMatch(/dose|medicine|heart|fall/i);
    expect(lv.sendTest(s, FAMILY, "banner")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });
  it("not seen within a minute, the checklist shows; seeing it or clearing it puts it away", () => {
    const s = noon();
    lv.sendTest(s, GUARDIAN, "device");
    expect(lv.needsChecklist(s, GUARDIAN)).toBe(false);
    s.clockOffsetMin += 2;
    expect(lv.needsChecklist(s, GUARDIAN)).toBe(true);
    expect(lv.CHECKLIST.length).toBeGreaterThanOrEqual(3);
    lv.sawTest(s, GUARDIAN);
    expect(lv.needsChecklist(s, GUARDIAN)).toBe(false);
    lv.clearTest(s, GUARDIAN);
    expect(s.members.find((m) => m.id === GUARDIAN)!.testAlert).toBeUndefined();
  });
});

describe("CC-540: quiet hours on a test alert", () => {
  it("in quiet hours it says a real non-urgent alert would wait until morning, without changing how alerts are held", () => {
    const s = at(seed(), "23:00");
    s.settings.quietHours = { on: true, start: "22:00", end: "07:00" };
    const before = JSON.stringify(s.settings.quietHours);
    expect(lv.quietNote(s)).toMatch(/would wait until 7:00 AM in the morning/);
    expect(JSON.stringify(s.settings.quietHours)).toBe(before);
    expect(lv.quietNote(noon())).toBeNull();
  });
});

describe("CC-553: how loud alerts are", () => {
  it("offers Calm, Balanced and Every update, each in Settings' own words", () => {
    expect(lv.LEVELS.map((l) => l.label)).toEqual(["Calm", "Balanced", "Every update"]);
    for (const l of lv.LEVELS) {
      expect(l.line).toContain(CADENCES.find((c) => c.key === l.cadence)!.label.toLowerCase());
      expect(l.line).toContain("quiet hours");
    }
  });
  it("writes the existing update choice and quiet hours, and Settings shows the same level", () => {
    const s = noon();
    expect(lv.setAlertLevel(s, GUARDIAN, "balanced")).toBe(true);
    expect(cadenceOf(s, "guardian")).toBe("few");
    expect(s.settings.quietHours.on).toBe(true);
    expect(lv.levelNow(s)).toBe("balanced");
    lv.setAlertLevel(s, GUARDIAN, "every");
    expect(cadenceOf(s, "guardian")).toBe("now");
    expect(s.settings.quietHours.on).toBe(false);
    expect(lastAudit(s).resource).toBe("how loud alerts are (Every update)");
  });
  it("is a setup step; skipping picks Calm; only Guardian sets it", () => {
    const s = noon();
    loadNewAccountDemo(s);
    expect(setupSteps(s).find((x) => x.id === "alerts")).toMatchObject({ title: "How loud should alerts be?", done: false });
    expect(lv.skipAlertLevel(s, GUARDIAN)).toBe(true);
    expect(s.settings.alertLevel).toBe("calm");
    expect(cadenceOf(s, "guardian")).toBe("daily");
    expect(lastAudit(s).resource).toContain("skipped");
    expect(setupSteps(s).find((x) => x.id === "alerts")!.done).toBe(true);
    expect(lv.setAlertLevel(s, FAMILY, "every")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });
});

/* ---------------- CC-547, CC-548 ---------------- */

const done = (s: State, by: string, daysAgo: number): HelpRequest => {
  const closed = addDays(clock(s), -daysAgo).toISOString();
  const r: HelpRequest = { id: `h-${by}-${daysAgo}-${Math.random()}`, kind: "other", note: "x", date: closed.slice(0, 10), time: "10:00", audience: [FAMILY, CAREGIVER], by: GUARDIAN, at: closed, status: "done", doneBy: by, closedAt: closed, rev: 3, history: [] };
  s.help = [...(s.help ?? []), r];
  return r;
};

describe("CC-547: whose turn for a new task", () => {
  it("suggests whoever finished the fewest in the last 14 days, ties by name", () => {
    const s = noon();
    s.help = [];
    done(s, FAMILY, 2);
    done(s, GUARDIAN, 3);
    expect(fair.suggestTurn(s)).toBe(CAREGIVER);
    done(s, CAREGIVER, 1); done(s, CAREGIVER, 2);
    // Family member and Guardian have 1 each: "Family member" comes first by name.
    expect(fair.suggestTurn(s)).toBe(FAMILY);
  });
  it("counts only the last 14 days", () => {
    const s = noon();
    s.help = [];
    done(s, CAREGIVER, 20); done(s, CAREGIVER, 30);
    done(s, FAMILY, 1);
    done(s, GUARDIAN, 1);
    expect(fair.finishedCount(s, CAREGIVER)).toBe(0);
    expect(fair.suggestTurn(s)).toBe(CAREGIVER);
  });
  it("skips anyone on Away mode", () => {
    const s = noon();
    s.help = [];
    done(s, FAMILY, 1); done(s, CAREGIVER, 1);
    expect(fair.suggestTurn(s)).toBe(GUARDIAN);
    s.aways = [{ id: "aw", start: day(s, -1), end: day(s, 3), backupId: FAMILY, status: "accepted", by: GUARDIAN, at: clock(s).toISOString() }];
    expect(fair.onAway(s, GUARDIAN)).toBe(true);
    expect(fair.suggestTurn(s)).not.toBe(GUARDIAN);
  });
  it("only suggests among the people who will see the task", () => {
    const s = noon();
    s.help = [];
    done(s, GUARDIAN, 1);
    expect(fair.effectiveTurn(s, [FAMILY], undefined)).toBe(FAMILY);
  });
});

describe("CC-548: fair-share suggestions are private and optional", () => {
  it("Guardian's own pick is what's saved, never the suggestion", () => {
    const s = noon();
    expect(fair.effectiveTurn(s, [FAMILY, CAREGIVER], FAMILY)).toBe(FAMILY);
    expect(fair.effectiveTurn(s, [FAMILY, CAREGIVER], null)).toBeNull();
    const r = postHelp(s, GUARDIAN, { kind: "groceries", note: "", date: day(s, 2), time: "10:00", audience: [FAMILY, CAREGIVER] })!;
    expect(fair.setTurn(s, GUARDIAN, r.id, FAMILY)).toBe(true);
    expect(r.turnOf).toBe(FAMILY);
    expect(fair.seesPick(s, GUARDIAN, r.turnOf)).toBe(true);
    expect(fair.seesPick(s, FAMILY, r.turnOf)).toBe(true);
    expect(fair.seesPick(s, CAREGIVER, r.turnOf)).toBe(false);
    expect(fair.setTurn(s, FAMILY, r.id, CAREGIVER)).toBe(false);
  });
  it("a member who turns suggestions off is never suggested; the change is audited", () => {
    const s = noon();
    s.help = [];
    expect(fair.suggestTurn(s)).toBe(CAREGIVER);
    expect(fair.setIncluded(s, CAREGIVER, false)).toBe(true);
    expect(lastAudit(s).resource).toContain("off");
    expect(fair.suggestTurn(s)).not.toBe(CAREGIVER);
    expect(fair.setIncluded(s, ELDER, false)).toBe(false);
  });
  it("the screens never show a count", () => {
    const src = read("src/components/s58Widgets.tsx");
    expect(src).not.toContain("finishedCount");
    expect(fair.WHY).not.toMatch(/\d/);
  });
});

/* ---------------- CC-543, CC-544 ---------------- */

describe("CC-543: open tasks when I have a visit", () => {
  const setUp = () => {
    const s = noon();
    const vDate = day(s, 2);
    const fv = (s.familyVisits ?? []).find((v) => v.by === FAMILY && v.date === vDate && !v.removedAt)!;
    const a = postHelp(s, GUARDIAN, { kind: "groceries", note: "", date: vDate, time: "11:00", audience: [FAMILY, CAREGIVER] })!;
    const b = postHelp(s, GUARDIAN, { kind: "phone", note: "", date: vDate, time: "13:00", audience: [FAMILY, CAREGIVER] })!;
    const visit = vt.myVisits(s, FAMILY).find((v) => v.key === `fv:${fv.id}`)!;
    return { s, visit, a, b };
  };
  it("lists the board's open tasks for that day under While you're there", () => {
    const { s, visit, a, b } = setUp();
    expect(visit).toBeTruthy();
    const ids = vt.dayTasks(s, FAMILY, visit).map((t) => t.r.id);
    expect(ids).toEqual(expect.arrayContaining([a.id, b.id]));
  });
  it("Add to my visit claims it through the board (audited); others see it taken by role, and the first claim wins", () => {
    const { s, visit, a } = setUp();
    expect(vt.addToVisit(s, FAMILY, visit.key, a.id, a.rev)).toEqual({ ok: true });
    expect(s.audit.slice(-2).map((x) => x.resource)).toEqual(["a help request (claimed)", "a help request (added to their visit)"]);
    expect(a.withVisit).toBe(visit.key);
    // Caregiver takes a visit request for the same day, and sees the task as taken.
    const v = postHelp(s, GUARDIAN, { kind: "visit", note: "", date: visit.date, time: "10:00", audience: [CAREGIVER] })!;
    expect(vt.myVisits(s, CAREGIVER)).toHaveLength(0);
    s.help.find((x) => x.id === v.id)!.status = "claimed";
    s.help.find((x) => x.id === v.id)!.claimedBy = CAREGIVER;
    const cv = vt.myVisits(s, CAREGIVER)[0];
    expect(cv.key).toBe(`hr:${v.id}`);
    expect(vt.dayTasks(s, CAREGIVER, cv).find((t) => t.r.id === a.id)).toMatchObject({ kind: "taken", byRole: "Family member" });
    expect(vt.addToVisit(s, CAREGIVER, cv.key, a.id, 1).ok).toBe(false);
  });
  it("with nothing open, says nothing else is needed", () => {
    const { s, visit, a, b } = setUp();
    vt.addToVisit(s, FAMILY, visit.key, a.id, a.rev);
    vt.addToVisit(s, FAMILY, visit.key, b.id, b.rev);
    // On a Thursday the visit falls on Saturday, when the demo's own "Sit with Mom" request is open too: take that as well.
    for (const t of vt.dayTasks(s, FAMILY, visit)) if (t.kind === "open") vt.addToVisit(s, FAMILY, visit.key, t.r.id, t.r.rev);
    expect(vt.nothingOpen(vt.dayTasks(s, FAMILY, visit))).toBe(true);
    expect(vt.NOTHING_ELSE).toMatch(/Nothing else is needed/);
  });
  it("refuses a task from another day or a visit that isn't mine, and audits it", () => {
    const { s, visit } = setUp();
    const other = postHelp(s, GUARDIAN, { kind: "groceries", note: "", date: day(s, 5), time: "11:00", audience: [FAMILY] })!;
    expect(vt.addToVisit(s, FAMILY, visit.key, other.id, other.rev).ok).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(vt.addToVisit(s, CAREGIVER, visit.key, other.id, other.rev).ok).toBe(false);
  });
});

describe("CC-544: tick bundled tasks at visit check-in", () => {
  it("one save: ticked are done, the rest go back to the board open and unassigned, each audited", () => {
    const s = noon();
    const vDate = day(s, 2);
    const fv = (s.familyVisits ?? []).find((v) => v.by === FAMILY && v.date === vDate && !v.removedAt)!;
    const a = postHelp(s, GUARDIAN, { kind: "groceries", note: "", date: vDate, time: "11:00", audience: [FAMILY] })!;
    const b = postHelp(s, GUARDIAN, { kind: "phone", note: "", date: vDate, time: "13:00", audience: [FAMILY] })!;
    const key = `fv:${fv.id}`;
    vt.addToVisit(s, FAMILY, key, a.id, a.rev);
    vt.addToVisit(s, FAMILY, key, b.id, b.rev);
    expect(vt.checkInVisit(s, FAMILY, key, [a.id])).toBeNull();
    s.clockOffsetMin += 2 * 24 * 60;
    const auditBefore = s.audit.length;
    expect(vt.checkInVisit(s, FAMILY, key, [a.id])).toEqual({ done: 1, back: 1 });
    expect(a.status).toBe("done");
    expect(b.status).toBe("open");
    expect(b.claimedBy).toBeUndefined();
    expect(b.withVisit).toBeUndefined();
    expect(s.audit.slice(auditBefore).map((x) => x.resource)).toEqual(["a help request (done)", "a help request (reopened)"]);
  });
});

/* ---------------- CC-554 ---------------- */

describe("CC-554: the homepage line about held alerts", () => {
  it("says routine updates wait in quiet hours and urgent ones come through, with no claims, and links to the demo settings", () => {
    const src = read("src/pages/Landing.tsx");
    expect(src).toContain("Routine updates are held during quiet hours, and urgent ones still come through.");
    expect(src).toContain('to="/app/guardian/settings"');
    const line = src.split("\n").find((l) => l.includes("Routine updates are held"))!;
    expect(line).not.toMatch(/HIPAA|complian|medical|legal|guarantee|certif|free/i);
  });
});
