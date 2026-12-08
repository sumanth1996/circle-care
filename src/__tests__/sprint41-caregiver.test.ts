// Sprint 41, Caregiver slice: CC-149 "Ask the circle for help" and CC-152 "Timesheet from check-in and check-out".
// The clock is pinned to Monday January 11 2027 at 9:00 AM local time. The demo puts Caregiver on shift from 8:02 this
// morning, with her bath, walk and lunch still to do, and her past week of visits (Tuesday's has no check-out).
// CC-152 is hours only: nothing here pays, rates, approves or disputes a week (that's CC-153).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HoursReason, State } from "../data/types";

// The pages read the store through useStore. Here it reads a demo state the test sets up.
const store = vi.hoisted(() => ({ current: null as null | { state: State; me: string } }));
vi.mock("../data/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/store")>();
  const actions = new Proxy({}, { get: () => () => undefined });
  return { ...actual, useStore: () => ({ state: store.current!.state, me: store.current!.me, actions }) };
});

const { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } = await import("../data/demo");
const { evaluate } = await import("../data/store");
const { clock, todayOf } = await import("../data/selectors");
const { can, MATRIX } = await import("../data/policy");
const { STATE_CLASSIFICATION } = await import("../data/classification");
const { loadShiftPatternsDemo, DEMO_CAREGIVER } = await import("../data/rota");
const help = await import("../data/help");
const hours = await import("../data/hours");
const { HoursTable, HoursFromCaregiver } = await import("../components/hours");
const { default: CaregiverHours } = await import("../pages/caregiver/CaregiverHours");

const MONDAY_9AM = new Date(2027, 0, 11, 9, 0);
const THIS_WEEK = "2027-01-10";
const LAST_WEEK = "2027-01-03";
const MONEY = /\b(pay|paid|payment|payroll|rate|rates|wage|wages|salary|invoice|invoices|overtime|earn|earned|earnings)\b|\$/i;

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MONDAY_9AM); });
afterEach(() => { vi.useRealTimers(); store.current = null; });

const fresh = () => { const s = seed(); evaluate(s); return s; };
const later = (s: State, hoursOn: number) => { s.clockOffsetMin += hoursOn * 60; };
const offShift = (s: State) => { s.visits = s.visits.filter((v) => !(v.caregiverId === CAREGIVER && v.date === todayOf(s))); return s; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const alertsFor = (s: State, persona: string) => s.alerts.filter((a) => (a.to as string[]).includes(persona));
/** Caregiver's next morning on the Shift Patterns rota (tomorrow, 8 AM to noon). */
const nextMorning = (s: State) => s.rota.shifts.filter((x) => x.caregiverId === CAREGIVER && x.type === "morning").sort((a, b) => a.date.localeCompare(b.date))[0];
const html = (s: State, me: string, el: Parameters<typeof renderToStaticMarkup>[0]) => { store.current = { state: s, me }; return renderToStaticMarkup(el); };

/* ---------------- CC-149: Ask the circle for help ---------------- */

describe("CC-149 who may ask, and who it goes to", () => {
  it("asking is its own action, for a paid caregiver only while she's checked in", () => {
    expect(MATRIX.help.ask).toEqual(["pro@shift"]);
    expect(MATRIX.help.write).toEqual(["guardian"]);
    const s = fresh();
    expect(can(s, CAREGIVER, "ask", "help")).toBe(true);
    expect(can(s, CAREGIVER, "write", "help")).toBe(false);
    for (const id of [ELDER, GUARDIAN, FAMILY]) expect(can(s, id, "ask", "help")).toBe(false);
    offShift(s);
    expect(can(s, CAREGIVER, "ask", "help")).toBe(false);
    expect(help.canAskTask(s, CAREGIVER, "t-bath")).toBe(false);
    expect(help.askCircle(s, CAREGIVER, { taskId: "t-bath" })).toBeNull();
    expect(s.help.some((r) => r.taskId)).toBe(false);
  });

  it("only tasks on today's list that are hers and not done yet can be asked about", () => {
    const s = fresh();
    expect(help.canAskTask(s, CAREGIVER, "t-bath")).toBe(true);
    expect(help.canAskTask(s, CAREGIVER, "t-breakfast")).toBe(false); // done at 8:30
    expect(help.canAskTask(s, CAREGIVER, "t-water")).toBe(false); // Elder's own
    expect(help.canAskTask(s, CAREGIVER, "t-nope")).toBe(false);
  });

  it("goes to everyone Guardian can pick for help, until Guardian picks who; only Guardian can pick", () => {
    const s = fresh();
    expect(help.askCirclePeople(s)).toEqual(help.helpCandidates(s).map((m) => m.id));
    expect(help.setAskCircleTo(s, CAREGIVER, [])).toBe(false);
    expect(help.setAskCircleTo(s, FAMILY, [])).toBe(false);
    expect(help.setAskCircleTo(s, GUARDIAN, [FAMILY, ELDER, "nobody"])).toBe(true);
    expect(help.askCirclePeople(s)).toEqual([FAMILY]);
    expect(lastAudit(s).resource).toBe("who a caregiver's ask to the circle goes to");
  });

  it("with nobody to ask, nothing is posted", () => {
    const s = fresh();
    help.setAskCircleTo(s, GUARDIAN, []);
    expect(help.askCircle(s, CAREGIVER, { taskId: "t-bath" })).toBeNull();
  });
});

describe("CC-149 asking about a care task", () => {
  it("posts to the people picked, tells Guardian, and keeps the note out of the audit log", () => {
    const s = fresh();
    const r = help.askCircle(s, CAREGIVER, { taskId: "t-bath", note: "  I need to leave by noon today.  " })!;
    expect(r).not.toBeNull();
    expect(r.taskId).toBe("t-bath");
    expect(r.title).toBe("Care task: Help with shower");
    expect(r.date).toBe(todayOf(s));
    expect(r.time).toBe("09:30");
    expect(r.note).toBe("I need to leave by noon today.");
    expect(r.audience).toEqual([FAMILY]);
    expect(r.audience).not.toContain(CAREGIVER);
    expect(r.history.at(-1)?.change).toBe("Asked the circle");
    expect(lastAudit(s).resource).toBe("an ask to the circle to cover a care task");
    expect(s.audit.some((e) => e.resource.includes("noon"))).toBe(false);
    expect(alertsFor(s, "family").some((a) => a.key === `help-new-${r.id}`)).toBe(true);
    expect(alertsFor(s, "guardian").some((a) => a.key === `help-asked-${r.id}` && a.detail.startsWith("Caregiver asked the circle to cover"))).toBe(true);
    // The note is trimmed to 280 characters, and the same task can't be asked about twice.
    expect(help.canAskTask(s, CAREGIVER, "t-bath")).toBe(false);
    expect(help.askCircle(s, CAREGIVER, { taskId: "t-bath" })).toBeNull();
    const long = help.askCircle(s, CAREGIVER, { taskId: "t-walk", note: "x".repeat(400) })!;
    expect(long.note).toHaveLength(help.HELP_NOTE_MAX);
  });

  it("asks for exactly one thing: a task or a shift", () => {
    const s = fresh();
    expect(help.askCircle(s, CAREGIVER, {})).toBeNull();
    expect(help.askCircle(s, CAREGIVER, { taskId: "t-bath", shiftId: "x" })).toBeNull();
  });

  it("the caregiver sees her own ask; Elder, Guardian and the people picked see it too", () => {
    const s = fresh();
    const r = help.askCircle(s, CAREGIVER, { taskId: "t-bath" })!;
    for (const id of [CAREGIVER, ELDER, GUARDIAN, FAMILY]) expect(help.canSeeHelp(s, id, r)).toBe(true);
  });

  it("the first “I'll do it” wins, the asker can't take her own, and she's told who has it", () => {
    const s = fresh();
    const r = help.askCircle(s, CAREGIVER, { taskId: "t-bath" })!;
    expect(help.claimHelp(s, CAREGIVER, r.id, r.rev)).toEqual({ ok: false });
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "denied" });
    const seen = r.rev;
    expect(help.claimHelp(s, FAMILY, r.id, seen).ok).toBe(true);
    expect(help.claimHelp(s, GUARDIAN, r.id, seen)).toEqual({ ok: false, heldBy: FAMILY });
    expect(help.taskHolder(s, "t-bath")).toBe(FAMILY);
    const told = alertsFor(s, "caregiver").find((a) => a.key === `help-ask-taken-${r.id}-${r.rev}`);
    expect(told?.detail).toMatch(/^Family member has this: Care task: Help with shower/);
    expect(s.audit.some((e) => e.resource === "a care task moved by an ask to the circle")).toBe(true);
  });

  it("when the person who took it finishes, the task counts as done by them today", () => {
    const s = fresh();
    const r = help.askCircle(s, CAREGIVER, { taskId: "t-bath" })!;
    help.claimHelp(s, FAMILY, r.id, r.rev);
    expect(help.finishHelp(s, FAMILY, r.id)).toBe(true);
    expect(s.taskLogs.filter((l) => l.taskId === "t-bath" && l.date === todayOf(s))).toEqual([expect.objectContaining({ by: FAMILY })]);
  });

  it("she can take back an ask no one has taken yet, and only her own", () => {
    const s = fresh();
    const r = help.askCircle(s, CAREGIVER, { taskId: "t-bath" })!;
    expect(help.withdrawAsk(s, FAMILY, r.id)).toBe(false);
    expect(help.withdrawAsk(s, CAREGIVER, r.id)).toBe(true);
    expect(r.status).toBe("cancelled");
    expect(help.canAskTask(s, CAREGIVER, "t-bath")).toBe(true);
    const again = help.askCircle(s, CAREGIVER, { taskId: "t-bath" })!;
    help.claimHelp(s, FAMILY, again.id, again.rev);
    expect(help.withdrawAsk(s, CAREGIVER, again.id)).toBe(false);
  });

  it("an ask for a task she then did herself closes as done already", () => {
    const s = fresh();
    const r = help.askCircle(s, CAREGIVER, { taskId: "t-bath" })!;
    s.taskLogs.push({ taskId: "t-bath", date: todayOf(s), by: CAREGIVER, at: clock(s).toISOString() });
    help.runHelp(s);
    expect(r.status).toBe("cancelled");
    expect(r.history.at(-1)?.change).toBe("Done already");
  });

  it("an ask no one took by its time tells the caregiver and Guardian once", () => {
    const s = fresh();
    const r = help.askCircle(s, CAREGIVER, { taskId: "t-lunch" })!;
    later(s, 3); // 12:00, before lunch at 12:30
    help.runHelp(s);
    expect(r.remindedUnclaimed).toBeFalsy();
    later(s, 1); // 13:00
    help.runHelp(s);
    help.runHelp(s);
    expect(r.remindedUnclaimed).toBe(true);
    expect(alertsFor(s, "caregiver").filter((a) => a.key === `help-ask-open-mine-${r.id}`)).toHaveLength(1);
    expect(alertsFor(s, "guardian").filter((a) => a.key === `help-ask-open-${r.id}`)).toHaveLength(1);
  });
});

describe("CC-149 asking about a shift on the rota", () => {
  it("only her own upcoming shifts, and only people who work shifts see it", () => {
    const s = fresh();
    loadShiftPatternsDemo(s);
    const sh = nextMorning(s);
    expect(help.canAskShift(s, CAREGIVER, sh.id)).toBe(true);
    const theirs = s.rota.shifts.find((x) => x.caregiverId === DEMO_CAREGIVER)!;
    expect(help.canAskShift(s, CAREGIVER, theirs.id)).toBe(false);
    const r = help.askCircle(s, CAREGIVER, { shiftId: sh.id })!;
    expect(r.shiftId).toBe(sh.id);
    expect(r.title).toBe("Cover the morning shift");
    expect([r.date, r.time, r.until]).toEqual([sh.date, sh.start, sh.end]);
    expect(r.audience.sort()).toEqual([DEMO_CAREGIVER, FAMILY].sort());
    expect(lastAudit(s).resource).toBe("an ask to the circle to cover a shift");
    expect(help.canAskShift(s, CAREGIVER, sh.id)).toBe(false);
  });

  it("taking it moves the shift, marked as changed, so Guardian's rota shows who changed it", () => {
    const s = fresh();
    loadShiftPatternsDemo(s);
    const sh = nextMorning(s);
    const r = help.askCircle(s, CAREGIVER, { shiftId: sh.id })!;
    expect(help.claimHelp(s, FAMILY, r.id, r.rev).ok).toBe(true);
    expect(sh).toMatchObject({ caregiverId: FAMILY, changed: true, changedBy: FAMILY });
    expect(s.audit.some((e) => e.resource === "a shift moved by an ask to the circle")).toBe(true);
    // "Can't anymore" gives the shift back to the caregiver who asked.
    expect(help.releaseHelp(s, FAMILY, r.id)).toBe(true);
    expect(sh.caregiverId).toBe(CAREGIVER);
    expect(r.status).toBe("open");
  });

  it("Guardian cancelling a taken ask gives the shift back too", () => {
    const s = fresh();
    loadShiftPatternsDemo(s);
    const sh = nextMorning(s);
    const r = help.askCircle(s, CAREGIVER, { shiftId: sh.id })!;
    help.claimHelp(s, DEMO_CAREGIVER, r.id, r.rev);
    expect(sh.caregiverId).toBe(DEMO_CAREGIVER);
    expect(help.cancelHelp(s, GUARDIAN, r.id)).toBe(true);
    expect(sh.caregiverId).toBe(CAREGIVER);
    expect(sh.changedBy).toBe(GUARDIAN);
  });

  it("an untaken shift ask tells her and Guardian when the shift starts, if that's within a day", () => {
    const s = fresh();
    loadShiftPatternsDemo(s);
    const sh = nextMorning(s);
    const r = help.askCircle(s, CAREGIVER, { shiftId: sh.id })!;
    later(s, 22); // 7 AM tomorrow
    help.runHelp(s);
    expect(r.remindedUnclaimed).toBeFalsy();
    later(s, 1); // 8 AM, when the shift starts
    help.runHelp(s);
    expect(r.remindedUnclaimed).toBe(true);
  });
});

/* ---------------- CC-152: Timesheet from check-in and check-out ---------------- */

describe("CC-152 who sees hours", () => {
  it("only the caregiver herself and Guardian; only the caregiver writes", () => {
    expect(MATRIX.hours).toEqual({ read: ["guardian", "pro"], write: ["pro"] });
    const s = fresh();
    loadShiftPatternsDemo(s);
    expect(hours.canSeeHours(s, CAREGIVER, CAREGIVER)).toBe(true);
    expect(hours.canSeeHours(s, GUARDIAN, CAREGIVER)).toBe(true);
    for (const id of [ELDER, FAMILY, DEMO_CAREGIVER]) {
      expect(hours.canSeeHours(s, id, CAREGIVER)).toBe(false);
      expect(hours.hoursWeek(s, id, CAREGIVER, LAST_WEEK)).toBeNull();
    }
    expect(can(s, GUARDIAN, "write", "hours")).toBe(false);
  });
});

describe("CC-152 a week of hours", () => {
  it("weeks run Sunday to Saturday, newest first", () => {
    const s = fresh();
    expect(hours.weekStartOf(todayOf(s))).toBe(THIS_WEEK);
    expect(hours.hoursWeekStarts(s).slice(0, 2)).toEqual([THIS_WEEK, LAST_WEEK]);
    expect(hours.hoursWeekStarts(s)).toHaveLength(hours.HOURS_WEEKS_BACK + 1);
    expect(hours.weekLabel(LAST_WEEK)).toBe("January 3");
    expect(hours.weekRange(LAST_WEEK)).toBe("Jan 3 to 9");
    expect(hours.weekRange("2026-11-29")).toBe("Nov 29 to Dec 5");
    expect(hours.fmtHours(363)).toBe("6 h 3 min");
    expect(hours.fmtHours(0)).toBe("0 h");
    expect(hours.fmtHours(45)).toBe("45 min");
  });

  it("counts each day from check-in to check-out, flags a missing check-out and counts it as nothing", () => {
    const s = fresh();
    const w = hours.hoursWeek(s, CAREGIVER, CAREGIVER, LAST_WEEK)!;
    expect(w.days.map((d) => d.date)).toEqual(hours.weekDates(LAST_WEEK));
    expect(w.rows).toHaveLength(5);
    const missing = w.rows.filter((r) => r.state === "missing");
    expect(missing.map((r) => r.date)).toEqual(["2027-01-05"]);
    expect(missing[0].minutes).toBe(0);
    expect(w.flags).toBe(1);
    for (const r of w.rows.filter((x) => x.state === "done")) expect(r.minutes).toBe(363); // 8:02 to 2:05
    expect(w.totalMin).toBe(4 * 363);
    expect(w.ended).toBe(true);
    // Tasks done that day: her care tasks (Wednesday: breakfast, shower, walk, lunch).
    expect(w.days.find((d) => d.date === "2027-01-06")!.tasksDone).toBe(4);
    expect(w.days.find((d) => d.date === "2027-01-03")!.rows).toEqual([]);
  });

  it("this week shows today's visit as on shift, not missing, and can't be sent yet", () => {
    const s = fresh();
    const w = hours.hoursWeek(s, CAREGIVER, CAREGIVER, THIS_WEEK)!;
    expect(w.rows.map((r) => r.state)).toEqual(["open"]);
    expect(w.flags).toBe(0);
    expect(w.open).toBe(true);
    expect(w.ended).toBe(false);
    expect(hours.cantSend(s, CAREGIVER, w)).toBe("Check out first.");
  });
});

describe("CC-152 correcting a time", () => {
  const missingVisit = (s: State) => s.visits.find((v) => v.caregiverId === CAREGIVER && v.date === "2027-01-05")!;

  it("adds the missing check-out with a reason; the visit keeps its own time and the log keeps the time before", () => {
    const s = fresh();
    const v = missingVisit(s);
    expect(v.checkOut).toBeUndefined();
    expect(hours.correctHours(s, CAREGIVER, v.id, "checkOut", "14:00", "forgot")).not.toBeNull();
    expect(v.checkOut).toBeUndefined();
    expect(lastAudit(s).resource).toContain("hours on 2027-01-05: check-out was missing, now");
    expect(lastAudit(s).resource).toContain("(forgot to check in or out)");
    const w = hours.hoursWeek(s, CAREGIVER, CAREGIVER, LAST_WEEK)!;
    const row = w.rows.find((r) => r.visit.id === v.id)!;
    expect(row.state).toBe("done");
    expect(row.minutes).toBe(358); // 8:02 to 2:00
    expect(row.corrected).toEqual([{ field: "checkOut", reason: "forgot" }]);
    expect(w.flags).toBe(0);
    expect(w.totalMin).toBe(4 * 363 + 358);
  });

  it("a second correction wins, and each one keeps what it replaced", () => {
    const s = fresh();
    const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === "2027-01-06")!;
    const first = hours.correctHours(s, CAREGIVER, v.id, "checkIn", "08:00", "wrong")!;
    expect(first.from).toBe(v.checkIn);
    expect(lastAudit(s).resource).toMatch(/check-in was .+, now .+ \(tapped at the wrong time\)$/);
    const second = hours.correctHours(s, CAREGIVER, v.id, "checkIn", "07:55", "phone")!;
    expect(second.from).toBe(first.to);
    expect(hours.timeOf(s, v, "checkIn")).toBe(second.to);
    expect(v.checkIn).not.toBe(second.to);
  });

  it("a check-out earlier in the day than the check-in is the next morning, on the same day's row", () => {
    const s = fresh();
    const v = missingVisit(s);
    const plan = hours.planCorrection(s, CAREGIVER, v.id, "checkOut", "01:00");
    expect("to" in plan && plan.to.getDate()).toBe(6);
    hours.correctHours(s, CAREGIVER, v.id, "checkOut", "01:00", "forgot");
    expect(hours.hoursWeek(s, CAREGIVER, CAREGIVER, LAST_WEEK)!.rows.find((r) => r.visit.id === v.id)!.date).toBe("2027-01-05");
  });

  it("refuses someone else's visit, today's open visit, a check-in after the check-out, a bad time or reason", () => {
    const s = fresh();
    const v = missingVisit(s);
    const today = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === todayOf(s))!;
    const done = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === "2027-01-06")!;
    const sunday = s.visits.find((x) => x.caregiverId === FAMILY)!;
    expect(hours.correctHours(s, FAMILY, v.id, "checkOut", "14:00", "forgot")).toBeNull();
    expect(hours.correctHours(s, GUARDIAN, v.id, "checkOut", "14:00", "forgot")).toBeNull();
    expect(hours.correctHours(s, CAREGIVER, sunday.id, "checkOut", "14:00", "forgot")).toBeNull();
    expect(hours.planCorrection(s, CAREGIVER, today.id, "checkIn", "08:00")).toEqual({ problem: "You're still on this shift. Check out from Today instead." });
    expect(hours.planCorrection(s, CAREGIVER, done.id, "checkIn", "15:00")).toEqual({ problem: "The check-in has to be before the check-out." });
    expect(hours.planCorrection(s, CAREGIVER, done.id, "checkIn", "8am")).toEqual({ problem: "Enter a time." });
    expect(hours.correctHours(s, CAREGIVER, v.id, "checkOut", "14:00", "because" as HoursReason)).toBeNull();
    expect(s.hoursCorrections ?? []).toEqual([]);
  });
});

describe("CC-152 sending a week to Guardian", () => {
  const fixed = () => {
    const s = fresh();
    const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === "2027-01-05")!;
    hours.correctHours(s, CAREGIVER, v.id, "checkOut", "14:00", "forgot");
    return { s, v };
  };

  it("waits until nothing is missing", () => {
    const s = fresh();
    const w = hours.hoursWeek(s, CAREGIVER, CAREGIVER, LAST_WEEK)!;
    expect(hours.cantSend(s, CAREGIVER, w)).toBe("Add the missing check-out first.");
    expect(hours.sendHours(s, CAREGIVER, LAST_WEEK)).toBeNull();
    expect(s.hoursWeeks ?? []).toEqual([]);
  });

  it("sends, tells Guardian, and locks the week", () => {
    const { s, v } = fixed();
    expect(hours.cantSend(s, CAREGIVER, hours.hoursWeek(s, CAREGIVER, CAREGIVER, LAST_WEEK)!)).toBeNull();
    expect(hours.sendHours(s, FAMILY, LAST_WEEK)).toBeNull();
    const sent = hours.sendHours(s, CAREGIVER, LAST_WEEK)!;
    expect(sent).toMatchObject({ caregiverId: CAREGIVER, weekStart: LAST_WEEK, sentBy: CAREGIVER });
    const a = alertsFor(s, "guardian").find((x) => x.key === `hours-sent-${sent.id}`)!;
    expect(a.detail).toBe("Hours from Caregiver, week of January 3.");
    expect(a.link).toBe("/app/guardian/approvals");
    // Locked: no more corrections, and it can't be sent twice.
    expect(hours.planCorrection(s, CAREGIVER, v.id, "checkOut", "13:30")).toEqual({ problem: "This week was sent to Guardian, so it's locked." });
    expect(hours.correctHours(s, CAREGIVER, v.id, "checkOut", "13:30", "wrong")).toBeNull();
    expect(hours.sendHours(s, CAREGIVER, LAST_WEEK)).toBeNull();
    expect(s.hoursWeeks).toHaveLength(1);
  });

  it("Guardian sees the same table, read only; Family member and Elder see nothing", () => {
    const { s } = fixed();
    hours.sendHours(s, CAREGIVER, LAST_WEEK);
    const list = hours.sentHours(s, GUARDIAN);
    expect(list).toHaveLength(1);
    expect(list[0].week.totalMin).toBe(hours.hoursWeek(s, CAREGIVER, CAREGIVER, LAST_WEEK)!.totalMin);
    expect(hours.sentHours(s, FAMILY)).toEqual([]);
    expect(hours.sentHours(s, ELDER)).toEqual([]);
  });

  it("a week that hasn't ended can't be sent", () => {
    const s = fresh();
    later(s, 6); // 3 PM: she checks out
    s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === todayOf(s))!.checkOut = clock(s).toISOString();
    const w = hours.hoursWeek(s, CAREGIVER, CAREGIVER, THIS_WEEK)!;
    expect(w.open).toBe(false);
    expect(hours.cantSend(s, CAREGIVER, w)).toBe("You can send this week once it ends on Saturday.");
  });
});

describe("CC-152 the screens", () => {
  it("My hours shows this week, today's shift as on shift, who sees it, and no money", () => {
    const s = fresh();
    const page = html(s, CAREGIVER, createElement(CaregiverHours));
    expect(page).toContain("My hours");
    expect(page).toContain("This week");
    expect(page).toContain("On shift");
    expect(page).toContain("Check out first.");
    expect(page).toContain("Earlier week");
    expect(page).toContain("Only you and Guardian see your hours.");
    expect(page).not.toMatch(MONEY);
  });

  it("the table shows a missing check-out, then the correction with its reason", () => {
    const s = fresh();
    const before = html(s, CAREGIVER, createElement(HoursTable, { week: hours.hoursWeek(s, CAREGIVER, CAREGIVER, LAST_WEEK)!, label: "Hours" }));
    expect(before).toContain("Check-out missing");
    expect(before).toContain("No visit");
    expect(before).toContain("Week total");
    expect(before).toContain("24 h 12 min");
    const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === "2027-01-05")!;
    hours.correctHours(s, CAREGIVER, v.id, "checkOut", "14:00", "forgot");
    const after = html(s, CAREGIVER, createElement(HoursTable, { week: hours.hoursWeek(s, CAREGIVER, CAREGIVER, LAST_WEEK)!, label: "Hours" }));
    expect(after).not.toContain("Check-out missing");
    expect(after).toContain("Corrected");
    expect(after).toContain("Forgot to check in or out");
    expect(after).not.toMatch(MONEY);
  });

  it("Approvals lists the sent week for Guardian, with nothing to approve or dispute", () => {
    const s = fresh();
    expect(html(s, GUARDIAN, createElement(HoursFromCaregiver))).toBe("");
    const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === "2027-01-05")!;
    hours.correctHours(s, CAREGIVER, v.id, "checkOut", "14:00", "forgot");
    hours.sendHours(s, CAREGIVER, LAST_WEEK);
    const section = html(s, GUARDIAN, createElement(HoursFromCaregiver));
    expect(section).toContain("Hours from caregivers");
    expect(section).toContain("Hours from Caregiver, week of January 3");
    expect(section).toContain("Read only.");
    expect(section).not.toMatch(/approve|dispute/i);
    expect(section).not.toMatch(MONEY);
    expect(html(s, FAMILY, createElement(HoursFromCaregiver))).toBe("");
  });
});

describe("Sprint 41 caregiver data is classified", () => {
  it("keeps who and when on a timesheet as health data, guarded by hours", () => {
    expect(STATE_CLASSIFICATION.HoursCorrection.resource).toBe("hours");
    expect(STATE_CLASSIFICATION.HoursWeek.resource).toBe("hours");
    for (const f of ["from", "to", "reason", "by", "at"]) expect(STATE_CLASSIFICATION.HoursCorrection.fields[f]).toBe("PHI");
    for (const f of ["caregiverId", "weekStart", "sentBy", "sentAt"]) expect(STATE_CLASSIFICATION.HoursWeek.fields[f]).toBe("PHI");
    expect(STATE_CLASSIFICATION.HelpRequest.fields.taskId).toBe("PHI");
    expect(STATE_CLASSIFICATION.HelpRequest.fields.shiftId).toBe("Operational");
    expect(STATE_CLASSIFICATION.State.fields.askCircleTo).toBe("Operational");
  });
});
