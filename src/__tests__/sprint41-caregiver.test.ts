// Sprint 41, Caregiver slice: CC-149 "Ask the circle for help".
// The clock is pinned to Monday January 11 2027 at 9:00 AM local time. The demo puts Caregiver on shift from 8:02 this
// morning, with her bath, walk and lunch still to do.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { State } from "../data/types";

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

const MONDAY_9AM = new Date(2027, 0, 11, 9, 0);

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MONDAY_9AM); });
afterEach(() => { vi.useRealTimers(); store.current = null; });

const fresh = () => { const s = seed(); evaluate(s); return s; };
const later = (s: State, hoursOn: number) => { s.clockOffsetMin += hoursOn * 60; };
const offShift = (s: State) => { s.visits = s.visits.filter((v) => !(v.caregiverId === CAREGIVER && v.date === todayOf(s))); return s; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const alertsFor = (s: State, persona: string) => s.alerts.filter((a) => (a.to as string[]).includes(persona));
/** Caregiver's next morning on the Shift Patterns rota (tomorrow, 8 AM to noon). */
const nextMorning = (s: State) => s.rota.shifts.filter((x) => x.caregiverId === CAREGIVER && x.type === "morning").sort((a, b) => a.date.localeCompare(b.date))[0];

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

describe("Sprint 41 ask data is classified", () => {
  it("keeps the care task asked about as health data", () => {
    expect(STATE_CLASSIFICATION.HelpRequest.fields.taskId).toBe("PHI");
    expect(STATE_CLASSIFICATION.HelpRequest.fields.shiftId).toBe("Operational");
    expect(STATE_CLASSIFICATION.State.fields.askCircleTo).toBe("Operational");
  });
});
