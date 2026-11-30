import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate, pushAlert } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { can, MATRIX, type Resource } from "../data/policy";
import { verifyChain } from "../data/audit";
import { setAway, answerAway } from "../data/away";
import { activeBreak, setBreak } from "../data/breaks";
import { claimHelp } from "../data/help";
import {
  ASK_QUIET, ASK_SARAH, PAID_PROBLEM, PLAN_B_KEEP_HOURS, activeRun, answerPlanB, answerTakeOver, backupPlanB, currentPlanB,
  imBackPlanB, keepPlanB, leavePlanB, liveRun, planBProblem, planBTaskCovered, readyPlanB, removePlanB, sarahCant,
  seenPlanBFail, seenPlanBSummary, setPlanB, showsPlanB, unseenFail, unseenPlanBSummary,
} from "../data/planB";
import {
  DECISION_TITLE, IN_PERSON, NOT_SURE, OPTIONS_PROBLEM, RECORD_NOTE, WITHOUT_MAGGIE, answerDecision, canSeeDecision,
  canSeeDecisions, decide, decideProblem, decisionsFor, maggieLine, pickOption, picksOf, postDecision, reopenDecision,
  setDecisionsTo, waitingForMaggie, waitingOnMaggie, whoSeesTasks,
} from "../data/decisions";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { State } from "../data/types";

// Sprint 34: Plan B (CC-300 – CC-302) and family decisions (CC-297 – CC-299). Times are pinned to noon.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const wait = (s: State, minutes: number) => { s.clockOffsetMin += minutes; evaluate(s); };
const later = (s: State, days: number, time = "12:00") => { s.clockOffsetMin += days * 24 * 60; at(s, time); evaluate(s); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const day = (s: State, n: number) => ymd(addDays(clock(s), n));
const keyed = (s: State, prefix: string) => s.alerts.filter((a) => a.key?.startsWith(prefix));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const guardianAlert = (s: State, key: string, extra: Partial<Parameters<typeof pushAlert>[1]> = {}) =>
  pushAlert(s, { key, to: ["guardian"], severity: "warning", title: "Circle Care needs your attention", detail: "Maggie's 8 AM medicine wasn't marked taken.", link: "/app/guardian", ...extra });
const urgentAlert = (s: State, k: string) => guardianAlert(s, `dose-g-${todayOf(s)}-${k}`, { urgent: true });
/** Ana checks in today, so she's on shift. */
const onShift = (s: State) => {
  const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === todayOf(s));
  if (v) { v.checkIn = clock(s).toISOString(); v.checkOut = undefined; }
  else s.visits.push({ id: "v-test", shiftId: s.shifts.find((x) => x.caregiverId === CAREGIVER)!.id, caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() });
  return s;
};
const offShift = (s: State) => { s.visits = s.visits.filter((x) => !(x.caregiverId === CAREGIVER && x.date === todayOf(s))); return s; };

/** Sarah asked James to be Plan B, and both James and Maggie said yes. */
const ready = () => {
  const s = noon();
  setPlanB(s, GUARDIAN, FAMILY);
  answerPlanB(s, FAMILY, true);
  answerPlanB(s, ELDER, true);
  return s;
};
/** Two urgent alerts to Sarah have each sat unopened for over 30 minutes, so James is asked. */
const quiet = () => { const s = ready(); urgentAlert(s, "u1"); urgentAlert(s, "u2"); wait(s, 31); return s; };
/** As above, and James said yes. */
const takenOver = () => { const s = quiet(); expect(answerTakeOver(s, FAMILY, true)).toBe(true); return s; };

/* ---------------- CC-300 ---------------- */

describe("Choose a Plan B (CC-300)", () => {
  it("Sarah asks James; James and Maggie are each asked, and it's audited", () => {
    const s = noon();
    const p = setPlanB(s, GUARDIAN, FAMILY)!;
    expect(p).toMatchObject({ backupId: FAMILY, status: "asked" });
    expect(keyed(s, "planb-request-")[0]).toMatchObject({ to: ["family"], title: "You have a new request in Circle Care", link: "/app/family/plan-b" });
    expect(keyed(s, "planb-elder-ask-")[0]).toMatchObject({ to: ["elder"], detail: "Sarah would like James to take over if she can't be reached. Is that OK with you?" });
    expect(s.audit.some((e) => e.actorId === GUARDIAN && e.action === "created" && e.resource === "Plan B (asked)")).toBe(true);
    expect(readyPlanB(s)).toBeUndefined();
  });

  it("James accepts and Maggie says yes: he's listed as Plan B, and gets no new access", () => {
    const before = noon();
    const s = noon();
    setPlanB(s, GUARDIAN, FAMILY);
    answerPlanB(s, FAMILY, true);
    expect(readyPlanB(s)).toBeUndefined(); // criterion 2: Maggie hasn't said yes yet
    expect(currentPlanB(s)?.backupYesAt).toBeTruthy();
    answerPlanB(s, ELDER, true);
    expect(readyPlanB(s)?.backupId).toBe(FAMILY);
    expect(keyed(s, "planb-ready-")[0]).toMatchObject({ to: ["guardian"], detail: "James is your Plan B now. James and Maggie both said yes." });
    expect(s.audit.some((e) => e.actorId === ELDER && e.action === "approved")).toBe(true);
    for (const r of Object.keys(MATRIX) as Resource[]) {
      for (const action of ["read", "write"] as const) expect(can(s, FAMILY, action, r), `${action} ${r}`).toBe(can(before, FAMILY, action, r));
    }
  });

  it("Maggie must say yes first, whichever order they answer in", () => {
    const s = noon();
    setPlanB(s, GUARDIAN, FAMILY);
    answerPlanB(s, ELDER, true);
    expect(readyPlanB(s)).toBeUndefined();
    answerPlanB(s, FAMILY, true);
    expect(readyPlanB(s)).toBeTruthy();
  });

  it("a paid caregiver can't be Plan B: it's explained and nothing is saved", () => {
    const s = noon();
    expect(planBProblem(s, CAREGIVER)).toBe(PAID_PROBLEM);
    expect(setPlanB(s, GUARDIAN, CAREGIVER)).toBeNull();
    expect(currentPlanB(s)).toBeUndefined();
  });

  it("only Sarah picks Plan B, and only James or Maggie answer; refusals are audited", () => {
    const s = noon();
    expect(setPlanB(s, FAMILY, FAMILY)).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    setPlanB(s, GUARDIAN, FAMILY);
    expect(answerPlanB(s, CAREGIVER, true)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "denied" });
  });

  it("if Maggie later says no, James stops being Plan B and Sarah is told", () => {
    const s = ready();
    expect(leavePlanB(s, ELDER)).toBe(true);
    expect(currentPlanB(s)).toBeUndefined();
    expect(keyed(s, "planb-no-")[0]).toMatchObject({ to: ["guardian"], detail: "Maggie would rather James wasn't your Plan B, so James isn't. Pick someone else if you like." });
    expect(keyed(s, "planb-elder-no-")[0].to).toEqual(["family"]);
  });

  it("if James later says no, he stops being Plan B and Sarah is told", () => {
    const s = ready();
    expect(answerPlanB(s, FAMILY, false)).toBe(true);
    expect(currentPlanB(s)).toBeUndefined();
    expect(keyed(s, "planb-no-")[0].detail).toBe("James can't be your Plan B. Pick someone else if you like.");
  });

  it("Sarah removes Plan B and James is told", () => {
    const s = ready();
    expect(removePlanB(s, GUARDIAN)).toBe(true);
    expect(currentPlanB(s)).toBeUndefined();
    expect(keyed(s, "planb-removed-")[0].to).toEqual(["family"]);
    expect(showsPlanB(s, FAMILY)).toBe(false);
  });
});

/* ---------------- CC-301 ---------------- */

describe("When Plan B starts (CC-301)", () => {
  it("two urgent alerts each unopened for 30 minutes: James is asked at once, with only the generic title", () => {
    const s = ready();
    urgentAlert(s, "u1");
    urgentAlert(s, "u2");
    wait(s, 29);
    expect(liveRun(s)).toBeUndefined();
    wait(s, 2);
    const run = liveRun(s)!;
    expect(run).toMatchObject({ status: "asked", trigger: "quiet", backupId: FAMILY });
    expect(run.alertIds).toHaveLength(2);
    const ask = keyed(s, "planb-ask-")[0];
    expect(ask).toMatchObject({ to: ["family"], title: "Circle Care needs your attention", detail: ASK_QUIET, urgent: true });
    expect(ask.held).toBeUndefined();
  });

  it("is still asked during Sarah's quiet hours: urgent requests are never held", () => {
    const s = ready();
    s.settings.quietHours = { on: true, start: "00:00", end: "23:59" };
    urgentAlert(s, "q1");
    urgentAlert(s, "q2");
    wait(s, 31);
    expect(liveRun(s)?.status).toBe("asked");
    expect(keyed(s, "planb-ask-")[0].held).toBeUndefined();
  });

  it("opening an alert in time means it doesn't count", () => {
    const s = ready();
    urgentAlert(s, "o1");
    urgentAlert(s, "o2");
    const a = s.alerts.find((x) => x.key === `dose-g-${todayOf(s)}-o1`)!;
    a.read.push("guardian");
    wait(s, 31);
    expect(liveRun(s)?.alertIds ?? []).not.toContain(a.id);
  });

  it("James says yes: Sarah's alerts within his role go to him, and Maggie's home shows he's covering", () => {
    const s = takenOver();
    const run = activeRun(s)!;
    expect(run.status).toBe("on");
    expect(keyed(s, "planb-on-")[0]).toMatchObject({ to: ["guardian"], detail: "James took over your alerts because you weren't answering. Tap I'm back when you're free." });
    expect(keyed(s, "planb-elder-on-")[0]).toMatchObject({ to: ["elder"], detail: "James is looking after things for now, until Sarah is back." });
    // The alerts that set it off reach him too.
    for (const id of run.alertIds!) expect(s.alerts.find((x) => x.id === id)!.to).toContain("family");
    guardianAlert(s, `dose-g-${todayOf(s)}-pb`);
    const a = s.alerts.find((x) => x.key === `dose-g-${todayOf(s)}-pb`)!;
    expect(a.to).toEqual(["family"]);
    expect(a.detail.startsWith("Plan B: covering for Sarah. ")).toBe(true);
    expect(a).toMatchObject({ planBId: run.id, link: "/app/family/plan-b", coverLink: "/app/guardian" });
    expect(backupPlanB(s, FAMILY).alerts.map((x) => x.id)).toContain(a.id);
  });

  it("anything James's role can't read stays with Sarah, and taking over adds no read rights", () => {
    const before = ready();
    const s = takenOver();
    guardianAlert(s, "approval-remind-pb", { link: "/app/guardian/approvals" });
    guardianAlert(s, "help-pb-x");
    for (const k of ["approval-remind-pb", "help-pb-x"]) expect(s.alerts.find((x) => x.key === k)!.to).toEqual(["guardian"]);
    for (const r of Object.keys(MATRIX) as Resource[]) {
      for (const action of ["read", "write"] as const) expect(can(s, FAMILY, action, r), `${action} ${r}`).toBe(can(before, FAMILY, action, r));
    }
  });

  it("Sarah's one-off tasks due by today show for James while he's taken over", () => {
    const s = takenOver();
    expect(planBTaskCovered(s, FAMILY, { date: todayOf(s) })).toBe(true);
    expect(planBTaskCovered(s, FAMILY, { date: day(s, 1) })).toBe(false);
    expect(planBTaskCovered(s, CAREGIVER, { date: todayOf(s) })).toBe(false);
    imBackPlanB(s, GUARDIAN);
    expect(planBTaskCovered(s, FAMILY, { date: todayOf(s) })).toBe(false);
  });

  it("Sarah's \"I can't right now\" asks James the same way", () => {
    const s = ready();
    const run = sarahCant(s, GUARDIAN)!;
    expect(run).toMatchObject({ trigger: "sarah", status: "asked" });
    expect(keyed(s, "planb-ask-")[0]).toMatchObject({ to: ["family"], detail: ASK_SARAH, urgent: true });
    answerTakeOver(s, FAMILY, true);
    expect(keyed(s, "planb-on-")[0].detail).toBe("James took over your alerts. Tap I'm back when you're free.");
    expect(sarahCant(s, FAMILY)).toBeNull();
  });

  it("an SOS reaches everyone it always did, Sarah included, and James too once he said yes", () => {
    const s = takenOver();
    guardianAlert(s, "sos-pb-1", { severity: "critical", detail: "Maggie pressed SOS.", link: "/app/sos" });
    expect(s.alerts.find((x) => x.key === "sos-pb-1")).toMatchObject({ to: ["guardian", "family"], planBId: activeRun(s)!.id });
    urgentAlert(s, "both");
    expect(s.alerts.find((x) => x.key === `dose-g-${todayOf(s)}-both`)!.to).toEqual(["guardian", "family"]);
  });

  it("before James says yes, an SOS goes only where it always did", () => {
    const s = quiet();
    guardianAlert(s, "sos-pb-2", { severity: "critical", detail: "Maggie pressed SOS.", link: "/app/sos" });
    expect(s.alerts.find((x) => x.key === "sos-pb-2")!.to).toEqual(["guardian"]);
  });

  it("a no keeps everything with Sarah, and she sees \"James couldn't take over\"", () => {
    const s = quiet();
    expect(answerTakeOver(s, FAMILY, false)).toBe(true);
    expect(liveRun(s)).toBeUndefined();
    expect(keyed(s, "planb-fail-")[0]).toMatchObject({ to: ["guardian"], detail: "James couldn't take over. Your alerts are still with you." });
    const r = unseenFail(s)!;
    expect(r.status).toBe("declined");
    guardianAlert(s, `dose-g-${todayOf(s)}-after`);
    expect(s.alerts.find((x) => x.key === `dose-g-${todayOf(s)}-after`)!.to).toEqual(["guardian"]);
    expect(seenPlanBFail(s, GUARDIAN, r.id)).toBe(true);
    expect(unseenFail(s)).toBeUndefined();
  });

  it("no answer in 30 minutes: it lapses, everything stays with Sarah, and she's told", () => {
    const s = quiet();
    wait(s, 31);
    expect(liveRun(s)).toBeUndefined();
    expect(unseenFail(s)?.status).toBe("lapsed");
    expect(keyed(s, "planb-lapsed-")[0].to).toEqual(["family"]);
    expect(keyed(s, "planb-fail-")).toHaveLength(1);
    // The same alerts don't ask again.
    wait(s, 31);
    expect(liveRun(s)).toBeUndefined();
  });

  it("only James answers a take-over; anyone else is refused and audited", () => {
    const s = quiet();
    expect(answerTakeOver(s, CAREGIVER, true)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "denied" });
    expect(liveRun(s)?.status).toBe("asked");
  });

  it("doesn't start while away mode covers Sarah", () => {
    const s = ready();
    setAway(s, GUARDIAN, { start: day(s, 1), end: day(s, 3), backupId: FAMILY });
    answerAway(s, FAMILY, true);
    later(s, 1);
    urgentAlert(s, "aw1");
    urgentAlert(s, "aw2");
    wait(s, 31);
    expect(liveRun(s)).toBeUndefined();
    expect(sarahCant(s, GUARDIAN)).toBeNull();
  });

  it("doesn't start while a covered break covers Sarah", () => {
    const s = ready();
    const date = day(s, 2);
    setBreak(s, GUARDIAN, { day: new Date(`${date}T12:00:00`).getDay(), start: "14:00", end: "17:00", askIds: [FAMILY] });
    const w = (s.breakWeeks ?? []).find((x) => x.date === date)!;
    const req = s.help.find((r) => r.id === w.helpId)!;
    expect(claimHelp(s, FAMILY, w.helpId, req.rev)).toEqual({ ok: true });
    later(s, 2, "14:30");
    expect(activeBreak(s)?.id).toBe(w.id);
    urgentAlert(s, "br1");
    urgentAlert(s, "br2");
    wait(s, 31);
    expect(liveRun(s)).toBeUndefined();
  });
});

/* ---------------- CC-302 ---------------- */

describe("Hand back (CC-302)", () => {
  it("Sarah taps I'm back: alerts come to her again, James is thanked, and she gets one summary", () => {
    const s = takenOver();
    const run = activeRun(s)!;
    guardianAlert(s, `dose-g-${todayOf(s)}-open`);
    expect(imBackPlanB(s, GUARDIAN)).toBe(true);
    expect(liveRun(s)).toBeUndefined();
    const open = s.alerts.find((x) => x.key === `dose-g-${todayOf(s)}-open`)!;
    expect(open.to).toContain("guardian");
    expect(open.movedToSarah).toBeTruthy();
    expect(keyed(s, "planb-thanks-")[0]).toMatchObject({ to: ["family"], detail: "Thank you for taking over for Sarah. Her alerts go to her again." });
    expect(keyed(s, "planb-back-")[0].detail).toMatch(/^Welcome back\. James covered for you\./);
    expect(keyed(s, "planb-elder-back-")[0].detail).toBe("Sarah is back. She's your first call again.");
    const r = unseenPlanBSummary(s)!;
    expect(r.id).toBe(run.id);
    expect(r.summary).toMatchObject({ open: 1 });
    expect(seenPlanBSummary(s, GUARDIAN, r.id)).toBe(true);
    expect(unseenPlanBSummary(s)).toBeUndefined();
    guardianAlert(s, `dose-g-${todayOf(s)}-later`);
    expect(s.alerts.find((x) => x.key === `dose-g-${todayOf(s)}-later`)!.to).toEqual(["guardian"]);
  });

  it("James can hand back too, from the 72-hour question", () => {
    const s = takenOver();
    later(s, 3, "13:00");
    const run = activeRun(s)!;
    expect(run.keepAskedAt).toBeTruthy();
    expect(keyed(s, "planb-keep-")).toHaveLength(2);
    expect(keepPlanB(s, FAMILY, false)).toBe(true);
    expect(liveRun(s)).toBeUndefined();
    expect(keyed(s, "planb-back-")[0].detail).toMatch(/^James handed your alerts back to you\./);
  });

  it("after 72 hours each is asked once; it stays on until one of them answers", () => {
    const s = takenOver();
    wait(s, PLAN_B_KEEP_HOURS * 60 - 60);
    expect(activeRun(s)!.keepAskedAt).toBeUndefined();
    wait(s, 61);
    expect(keyed(s, "planb-keep-")).toEqual([
      expect.objectContaining({ to: ["guardian"], detail: "James has covered for you for 3 days. Keep Plan B on?" }),
      expect.objectContaining({ to: ["family"], detail: "You've covered for Sarah for 3 days. Keep Plan B on?" }),
    ]);
    wait(s, 24 * 60);
    expect(activeRun(s)).toBeTruthy();
    expect(keyed(s, "planb-keep-")).toHaveLength(2);
    expect(keepPlanB(s, GUARDIAN, true)).toBe(true);
    expect(activeRun(s)!.keptBy).toBe(GUARDIAN);
    expect(keepPlanB(s, FAMILY, false)).toBe(false);
  });

  it("only Sarah taps I'm back", () => {
    const s = takenOver();
    expect(imBackPlanB(s, FAMILY)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    expect(activeRun(s)).toBeTruthy();
  });

  it("Sarah opening her alerts never ends Plan B by itself", () => {
    const s = takenOver();
    for (const a of s.alerts.filter((x) => x.to.includes("guardian"))) if (!a.read.includes("guardian")) a.read.push("guardian");
    wait(s, 60);
    expect(activeRun(s)).toBeTruthy();
  });

  it("I'm back while James is still being asked cancels the request, and he's told", () => {
    const s = quiet();
    expect(imBackPlanB(s, GUARDIAN)).toBe(true);
    expect(liveRun(s)).toBeUndefined();
    expect(keyed(s, "planb-cancel-")[0]).toMatchObject({ to: ["family"], detail: "Sarah is back. You don't need to take over." });
  });

  it("the change trail stays intact", () => {
    const s = takenOver();
    imBackPlanB(s, GUARDIAN);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});

/* ---------------- CC-297 ---------------- */

const WINTER = { question: "Where should Maggie spend the winter?", options: ["At home with more help", "With Sarah in Portland", "Sunrise Senior Living for the winter"] };
const posted = () => { const s = noon(); const d = postDecision(s, GUARDIAN, WINTER)!; return { s, d }; };

describe("Family decisions (CC-297)", () => {
  it("by default only Maggie and Sarah see a decision; James only once Maggie adds him", () => {
    const { s, d } = posted();
    expect(canSeeDecision(s, ELDER, d)).toBe(true);
    expect(canSeeDecision(s, GUARDIAN, d)).toBe(true);
    expect(canSeeDecisions(s, FAMILY)).toBe(false);
    expect(decisionsFor(s, FAMILY)).toEqual([]);
    expect(setDecisionsTo(s, ELDER, [FAMILY])).toBe(true);
    expect(canSeeDecisions(s, FAMILY)).toBe(true);
    expect(s.audit.some((e) => e.actorId === ELDER && e.resource === "who sees family decisions")).toBe(true);
  });

  it("only Maggie chooses who sees decisions", () => {
    const s = noon();
    expect(setDecisionsTo(s, GUARDIAN, [FAMILY])).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
    expect(canSeeDecisions(s, FAMILY)).toBe(false);
  });

  it("Maggie is asked first, with the lock-screen title only", () => {
    const { s, d } = posted();
    const ask = keyed(s, `decision-ask-${d.id}`)[0];
    expect(ask).toMatchObject({ to: ["elder"], title: DECISION_TITLE, link: "/app/elder/family-decisions" });
    expect(ask.title).not.toContain("winter");
    expect(waitingOnMaggie(s).map((x) => x.id)).toEqual([d.id]);
  });

  it("1 option, or a 4th, is refused with \"Add 2 or 3 options\" and not posted", () => {
    const s = noon();
    expect(postDecision(s, GUARDIAN, { question: "Q?", options: ["Only one"] })).toBeNull();
    expect(postDecision(s, GUARDIAN, { question: "Q?", options: ["A", "B", "C", "D"] })).toBeNull();
    expect(postDecision(s, GUARDIAN, { question: "Q?", options: ["A", ""] })).toBeNull();
    expect(s.decisions ?? []).toEqual([]);
    expect(OPTIONS_PROBLEM).toBe("Add 2 or 3 options.");
  });

  it("only Sarah posts", () => {
    const s = noon();
    expect(postDecision(s, FAMILY, WINTER)).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
  });

  it("a paid caregiver on shift never sees decisions unless Maggie adds her, and then only during shifts", () => {
    const { s, d } = posted();
    onShift(s);
    answerDecision(s, ELDER, d.id, d.options[0].id);
    expect(canSeeDecisions(s, CAREGIVER)).toBe(false);
    expect(pickOption(s, CAREGIVER, d.id, d.options[0].id)).toBe(false);
    setDecisionsTo(s, ELDER, [CAREGIVER]);
    expect(canSeeDecision(s, CAREGIVER, d)).toBe(true);
    offShift(s);
    expect(canSeeDecisions(s, CAREGIVER)).toBe(false);
  });
});

/* ---------------- CC-298 ---------------- */

describe("Maggie's view first (CC-298)", () => {
  it("Maggie's view shows at the top, or \"Maggie hasn't said yet\"", () => {
    const { s, d } = posted();
    expect(maggieLine(d)).toBe("Maggie hasn't said yet");
    answerDecision(s, ELDER, d.id, d.options[0].id);
    expect(maggieLine(d)).toBe("At home with more help");
    expect(keyed(s, `decision-maggie-${d.id}`)[0].to).toEqual(["guardian"]);
  });

  it("the people Maggie added see it once she has given her view, not before", () => {
    const { s, d } = posted();
    setDecisionsTo(s, ELDER, [FAMILY]);
    expect(canSeeDecision(s, FAMILY, d)).toBe(false);
    answerDecision(s, ELDER, d.id, NOT_SURE);
    expect(canSeeDecision(s, FAMILY, d)).toBe(true);
    expect(keyed(s, `decision-others-${d.id}`)[0]).toMatchObject({ to: ["family"], title: DECISION_TITLE });
  });

  it("within 3 days Sarah can't decide without Maggie's view, and is asked to give her a chance", () => {
    const { s, d } = posted();
    expect(waitingForMaggie(s, d)).toBe(true);
    expect(decideProblem(s, d, { optionId: d.options[0].id, why: "Closer to family" })).toMatch(/^Give Maggie a chance to say first\./);
    expect(decide(s, GUARDIAN, d.id, { optionId: d.options[0].id, why: "Closer to family" })).toBe(false);
    expect(d.status).toBe("open");
  });

  it("\"Talk to me in person\" shows that line instead of a pick", () => {
    const { s, d } = posted();
    answerDecision(s, ELDER, d.id, IN_PERSON);
    expect(maggieLine(d)).toBe("Talk to me in person");
  });

  it("picks show names, never totals or a winning label", () => {
    const { s, d } = posted();
    setDecisionsTo(s, ELDER, [FAMILY]);
    answerDecision(s, ELDER, d.id, d.options[0].id);
    expect(pickOption(s, FAMILY, d.id, d.options[1].id)).toBe(true);
    expect(pickOption(s, GUARDIAN, d.id, d.options[1].id)).toBe(true);
    expect(pickOption(s, FAMILY, d.id, d.options[0].id)).toBe(true); // a new pick replaces the old one
    const picks = picksOf(s, d);
    expect(picks).toEqual([
      { by: GUARDIAN, name: "Sarah", option: "With Sarah in Portland" },
      { by: FAMILY, name: "James", option: "At home with more help" },
    ]);
    for (const p of picks) expect(Object.keys(p).sort()).toEqual(["by", "name", "option"]);
    expect(pickOption(s, ELDER, d.id, d.options[0].id)).toBe(false);
  });

  it("after 3 days the record says \"Decided without Maggie's view\", and Maggie is told what was decided", () => {
    const { s, d } = posted();
    setDecisionsTo(s, ELDER, [FAMILY]);
    later(s, 3, "12:30");
    expect(waitingForMaggie(s, d)).toBe(false);
    expect(canSeeDecision(s, FAMILY, d)).toBe(true); // the others are told after 3 days
    expect(decide(s, GUARDIAN, d.id, { optionId: d.options[0].id, why: "She said last spring she wants to stay home." })).toBe(true);
    expect(d.decided).toMatchObject({ maggieView: WITHOUT_MAGGIE, withoutMaggie: true });
    expect(keyed(s, `decision-done-${d.id}`)[0]).toMatchObject({ to: ["elder"], detail: "The family decided “At home with more help” for “Where should Maggie spend the winter?”. You can reopen it if you'd like to talk again." });
  });
});

/* ---------------- CC-299 ---------------- */

describe("Decision record (CC-299)", () => {
  /** Maggie answered and James is added, so Sarah can decide now. */
  const answered = () => {
    const { s, d } = posted();
    setDecisionsTo(s, ELDER, [FAMILY]);
    answerDecision(s, ELDER, d.id, d.options[0].id);
    return { s, d };
  };

  it("saves the choice, date, Maggie's view and a why, seen by the same people", () => {
    const { s, d } = answered();
    expect(decide(s, GUARDIAN, d.id, { optionId: d.options[0].id, why: "It's what Maggie wants." })).toBe(true);
    expect(d.status).toBe("decided");
    expect(d.decided).toMatchObject({ optionId: d.options[0].id, by: GUARDIAN, why: "It's what Maggie wants.", maggieView: "At home with more help" });
    expect(d.decided!.at).toBeTruthy();
    expect(decisionsFor(s, FAMILY).map((x) => x.id)).toEqual([d.id]);
    expect(decisionsFor(s, CAREGIVER)).toEqual([]);
    expect(RECORD_NOTE).toBe("A family note, not a legal or medical record.");
  });

  it("a why is needed", () => {
    const { s, d } = answered();
    expect(decideProblem(s, d, { optionId: d.options[0].id, why: " " })).toBe("Add a short why.");
  });

  it("a follow-up becomes the owner's care task; the owner must be able to see the decision", () => {
    const { s, d } = answered();
    const date = day(s, 2);
    expect(decideProblem(s, d, { optionId: d.options[0].id, why: "Stay home", followUps: [{ text: "Ask Ana about extra hours", owner: CAREGIVER, date }] }))
      .toBe("A follow-up can only go to someone who can see this decision.");
    expect(decide(s, GUARDIAN, d.id, { optionId: d.options[0].id, why: "Stay home", followUps: [{ text: "Call the home-care agency", owner: FAMILY, date }] })).toBe(true);
    const f = d.followUps![0];
    const task = s.tasks.find((t) => t.id === f.taskId)!;
    expect(task).toMatchObject({ title: "Call the home-care agency", assignee: FAMILY, date, recurrence: "once", decisionId: d.id });
    expect(keyed(s, `decision-task-${task.id}`)[0]).toMatchObject({ to: ["family"], title: "You have a new task in Circle Care" });
  });

  it("names who else will see a follow-up task before it saves", () => {
    const s = noon();
    const who = whoSeesTasks(s);
    expect(who).toEqual(expect.arrayContaining(["Maggie", "Sarah", "James", "Ana during shifts"]));
  });

  it("Maggie reopens in one tap, and Sarah is told", () => {
    const { s, d } = answered();
    decide(s, GUARDIAN, d.id, { optionId: d.options[0].id, why: "It's what Maggie wants." });
    expect(reopenDecision(s, GUARDIAN, d.id)).toBe(false);
    expect(reopenDecision(s, ELDER, d.id)).toBe(true);
    expect(d).toMatchObject({ status: "open" });
    expect(d.decided).toBeUndefined();
    expect(keyed(s, `decision-reopen-${d.id}`)[0]).toMatchObject({ to: ["guardian"], detail: "Maggie reopened “Where should Maggie spend the winter?”." });
    expect(d.history.map((h) => h.change)).toContain("Reopened by Maggie");
  });

  it("the change trail stays intact", () => {
    const { s, d } = answered();
    decide(s, GUARDIAN, d.id, { optionId: d.options[0].id, why: "It's what Maggie wants." });
    reopenDecision(s, ELDER, d.id);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});
