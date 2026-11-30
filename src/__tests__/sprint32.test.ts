import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate, pushAlert } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { can, MATRIX, type Resource } from "../data/policy";
import { verifyChain } from "../data/audit";
import { setAway, answerAway } from "../data/away";
import { claimHelp, releaseHelp, helpBoard } from "../data/help";
import {
  ASK_AHEAD_DAYS, BREAK_TITLE, activeBreak, breakProblem, breakTaskCovered, breaksOn, deleteBreak, keepWeek, liveBreak,
  moveProblem, moveWeek, myCover, guardianWeeks, seenBreakSummary, setBreak, skipWeek, unseenSummary, type BreakInput,
} from "../data/breaks";
import {
  LINK_ERROR, TRAINING_Q, askedByLine, flagTraining, howToDisclaimer, linkProblem, recordShown, removeHowTo, removeShown,
  saveHowTo, taskView, unflagTraining,
} from "../data/training";
import { printList, questionsFor, shareTraining } from "../data/visitQuestions";
import { nextVisit } from "../data/asNeeded";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { BreakWeek, State } from "../data/types";

// Sprint 32 "Breaks & Training" (CC-279 – CC-284). Times are pinned to noon; breaks run 2 PM to 5 PM.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const later = (s: State, days: number, time = "12:00") => { s.clockOffsetMin += days * 24 * 60; at(s, time); evaluate(s); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const day = (s: State, n: number) => ymd(addDays(clock(s), n));
const weekday = (date: string) => new Date(`${date}T12:00:00`).getDay();
const keyed = (s: State, prefix: string) => s.alerts.filter((a) => a.key?.startsWith(prefix));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
/** A break on the weekday n days from now, 2 PM to 5 PM, asking Family member. */
const input = (s: State, n: number, over: Partial<BreakInput> = {}): BreakInput => ({ day: weekday(day(s, n)), start: "14:00", end: "17:00", askIds: [FAMILY], ...over });
const weeks = (s: State) => s.breakWeeks ?? [];
const reqOf = (s: State, w: BreakWeek) => s.help.find((r) => r.id === w.helpId)!;
/** Guardian's break in 2 days, asked of Family member, who has claimed it. */
const claimed = () => {
  const s = noon();
  setBreak(s, GUARDIAN, input(s, 2));
  const w = weeks(s)[0];
  expect(claimHelp(s, FAMILY, w.helpId, reqOf(s, w).rev)).toEqual({ ok: true });
  return { s, w };
};
/** As above, and it's now 2:30 PM on the day: Family member is covering. */
const covering = () => { const { s, w } = claimed(); later(s, 2, "14:30"); return { s, w }; };
const guardianAlert = (s: State, key: string, extra: Partial<Parameters<typeof pushAlert>[1]> = {}) =>
  pushAlert(s, { key, to: ["guardian"], severity: "warning", title: "Circle Care needs your attention", detail: "Elder's 8 AM medicine wasn't marked taken.", link: "/app/guardian", ...extra });
/** Caregiver checks in today, so she's on shift. */
const onShift = (s: State) => {
  const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === todayOf(s));
  if (v) { v.checkIn = clock(s).toISOString(); v.checkOut = undefined; }
  else s.visits.push({ id: "v-test", shiftId: s.shifts.find((x) => x.caregiverId === CAREGIVER)!.id, caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() });
  return s;
};
const offShift = (s: State) => { s.visits = s.visits.filter((x) => !(x.caregiverId === CAREGIVER && x.date === todayOf(s))); return s; };

/* ---------------- CC-279 ---------------- */

describe("Set a regular break (CC-279)", () => {
  it("Guardian sets a weekly break; a help request 'Guardian's break' goes to the family she picked, and it's audited", () => {
    const s = noon();
    const b = setBreak(s, GUARDIAN, input(s, 3, { note: "I'll have my phone on" }))!;
    expect(b).toMatchObject({ start: "14:00", end: "17:00", askIds: [FAMILY], by: GUARDIAN });
    expect(s.audit.some((e) => e.actorId === GUARDIAN && e.action === "created" && e.resource === "weekly break")).toBe(true);
    expect(weeks(s)).toHaveLength(1);
    const w = weeks(s)[0];
    expect(w).toMatchObject({ date: day(s, 3), start: "14:00", end: "17:00", status: "asked" });
    const r = reqOf(s, w);
    expect(r).toMatchObject({ title: BREAK_TITLE, time: "14:00", until: "17:00", audience: [FAMILY], status: "open", note: "I'll have my phone on", breakWeekId: w.id });
    expect(keyed(s, `help-new-${r.id}`)[0]).toMatchObject({ to: ["family"], title: "New help request in Circle Care" });
    expect(keyed(s, `help-new-${r.id}`)[0].detail).toMatch(/^Guardian asked you to cover her break: .+, 2:00 PM to 5:00 PM\.$/);
    // It's on Family member's Help board, not Caregiver's.
    expect(helpBoard(s, FAMILY).some((x) => x.id === r.id)).toBe(true);
    expect(helpBoard(s, CAREGIVER).some((x) => x.id === r.id)).toBe(false);
  });

  it("only family can be asked, and only Guardian can set it; every refusal is audited", () => {
    const s = noon();
    expect(breakProblem(s, input(s, 3, { askIds: [CAREGIVER] }))).toBe("Only family members can cover your break.");
    expect(setBreak(s, GUARDIAN, input(s, 3, { askIds: [CAREGIVER] }))).toBeNull();
    expect(setBreak(s, FAMILY, input(s, 3))).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    expect(setBreak(s, ELDER, input(s, 3))).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "denied" });
    expect(liveBreak(s)).toBeUndefined();
  });

  it("explains a break that can't be saved, in plain words", () => {
    const s = noon();
    expect(breakProblem(s, input(s, 3, { start: "17:00", end: "14:00" }))).toBe("Your break needs to end after it starts, on the same day.");
    expect(breakProblem(s, input(s, 3, { start: "06:00", end: "19:00" }))).toBe("A break can be up to 12 hours.");
    expect(breakProblem(s, input(s, 3, { askIds: [] }))).toBe("Pick at least one family member to ask.");
    expect(breakProblem(s, input(s, 3))).toBeNull();
  });

  it("asks 7 days ahead, one week at a time, and never for a break that has already started", () => {
    const s = noon();
    setBreak(s, GUARDIAN, input(s, 1));
    expect(weeks(s).map((w) => w.date)).toEqual([day(s, 1)]);
    // Next week's break is 8 days out: not asked yet.
    later(s, 0, "13:00");
    expect(weeks(s)).toHaveLength(1);
    // Tomorrow at 2:30 PM the next week is exactly within 7 days.
    later(s, 1, "14:30");
    expect(weeks(s).map((w) => w.date)).toEqual([day(s, 0), day(s, ASK_AHEAD_DAYS)]);
    // A break set for today after it starts isn't asked for today.
    const t = noon();
    at(t, "15:00");
    setBreak(t, GUARDIAN, input(t, 0));
    expect(weeks(t).every((w) => w.date !== day(t, 0))).toBe(true);
  });

  it("shows on the circle calendar with no reason, only to the people who see the request", () => {
    const s = noon();
    setBreak(s, GUARDIAN, input(s, 3, { note: "Back by five" }));
    const d = day(s, 3);
    expect(breaksOn(s, GUARDIAN, d)).toHaveLength(1);
    expect(breaksOn(s, FAMILY, d)).toHaveLength(1);
    onShift(s);
    expect(breaksOn(s, CAREGIVER, d)).toHaveLength(0);
    expect(Object.keys(breaksOn(s, FAMILY, d)[0]).sort()).toEqual(["cover", "week"]);
  });

  it("changing the time updates the open request and opens a claim again; the claimer is told", () => {
    const { s, w } = claimed();
    setBreak(s, GUARDIAN, input(s, 2, { start: "15:00", end: "18:00" }));
    const r = reqOf(s, w);
    expect(r).toMatchObject({ status: "open", time: "15:00", until: "18:00" });
    expect(r.claimedBy).toBeUndefined();
    expect(w).toMatchObject({ start: "15:00", end: "18:00" });
    expect(keyed(s, `help-break-reopen-${r.id}`)[0]).toMatchObject({ to: ["family"], detail: expect.stringMatching(/^Guardian changed her break to .+, so it's open again/) });
    expect(lastAudit(s).resource).not.toMatch(/Elder/);
  });

  it("changing the day closes this week's request; deleting the break closes every request and tells whoever had one", () => {
    const { s, w } = claimed();
    setBreak(s, GUARDIAN, input(s, 4));
    expect(w.status).toBe("cancelled");
    expect(reqOf(s, w).status).toBe("cancelled");
    expect(keyed(s, `help-cancel-${w.helpId}`)[0].to).toEqual(["family"]);
    const next = weeks(s).find((x) => x.status === "asked")!;
    expect(next.date).toBe(day(s, 4));
    expect(deleteBreak(s, FAMILY)).toBe(false);
    expect(deleteBreak(s, GUARDIAN)).toBe(true);
    expect(liveBreak(s)).toBeUndefined();
    expect(reqOf(s, next).status).toBe("cancelled");
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "removed", resource: "weekly break" });
    later(s, 7);
    expect(weeks(s).filter((x) => x.status === "asked")).toHaveLength(0);
  });
});

/* ---------------- CC-280 ---------------- */

describe("Cover while Guardian's on a break (CC-280)", () => {
  it("when the break starts, Guardian's alerts that Family member can see go to him, marked as covering", () => {
    const { s, w } = covering();
    expect(activeBreak(s)?.id).toBe(w.id);
    expect(w.coverId).toBe(FAMILY);
    expect(keyed(s, `break-start-${w.id}`)[0]).toMatchObject({ to: ["family"], title: "Update from Circle Care" });
    guardianAlert(s, `dose-g-${day(s, 0)}-brk`);
    const a = s.alerts.find((x) => x.key === `dose-g-${day(s, 0)}-brk`)!;
    expect(a.to).toEqual(["family"]);
    expect(a.detail.startsWith("Covering Guardian's break. ")).toBe(true);
    expect(a).toMatchObject({ breakId: w.id, link: "/app/family/breaks", coverLink: "/app/guardian" });
    expect(myCover(s, FAMILY).alerts.map((x) => x.id)).toContain(a.id);
  });

  it("an SOS or urgent alert reaches both of them at once", () => {
    const { s, w } = covering();
    guardianAlert(s, "sos-brk-1", { severity: "critical", title: "Circle Care needs your attention", detail: "Elder pressed SOS.", link: "/app/sos" });
    expect(s.alerts.find((x) => x.key === "sos-brk-1")).toMatchObject({ to: ["guardian", "family"], breakId: w.id });
    guardianAlert(s, `dose-g-${day(s, 0)}-urgent`, { urgent: true });
    expect(s.alerts.find((x) => x.key === `dose-g-${day(s, 0)}-urgent`)!.to).toEqual(["guardian", "family"]);
  });

  it("anything Family member's role can't read stays with Guardian, and covering adds no read rights", () => {
    const before = claimed().s;
    const { s } = covering();
    guardianAlert(s, "approval-remind-brk", { link: "/app/guardian/approvals" });
    guardianAlert(s, "help-brk-x");
    for (const k of ["approval-remind-brk", "help-brk-x"]) expect(s.alerts.find((x) => x.key === k)!.to).toEqual(["guardian"]);
    for (const r of Object.keys(MATRIX) as Resource[]) {
      for (const action of ["read", "write"] as const) expect(can(s, FAMILY, action, r), `${action} ${r}`).toBe(can(before, FAMILY, action, r));
    }
    // Every alert routed to Family member is one his role can already read.
    for (const a of s.alerts.filter((x) => x.breakId && x.to.includes("family"))) {
      const k = a.key ?? "sos-";
      const res = k.startsWith("dose-g-") ? "doses" : k.startsWith("checkin-") ? "history" : k.startsWith("late-") ? "schedule" : k.startsWith("sos-") ? "sos" : "calls";
      expect(can(s, FAMILY, "read", res)).toBe(true);
    }
  });

  it("Guardian's one-off tasks due during the break show for Family member, not before or after", () => {
    const { s, w } = covering();
    expect(breakTaskCovered(s, FAMILY, { date: w.date, time: "15:00" })).toBe(true);
    expect(breakTaskCovered(s, FAMILY, { date: w.date, time: "17:30" })).toBe(false);
    expect(breakTaskCovered(s, FAMILY, { date: day(s, 1), time: "15:00" })).toBe(false);
    expect(breakTaskCovered(s, CAREGIVER, { date: w.date, time: "15:00" })).toBe(false);
  });

  it("before the break starts nothing is routed, and an uncovered break changes nothing", () => {
    const { s } = claimed();
    guardianAlert(s, `dose-g-${day(s, 0)}-early`);
    expect(s.alerts.find((x) => x.key === `dose-g-${day(s, 0)}-early`)!.to).toEqual(["guardian"]);
    const t = noon();
    setBreak(t, GUARDIAN, input(t, 2));
    later(t, 2, "14:30");
    expect(activeBreak(t)).toBeUndefined();
    guardianAlert(t, `dose-g-${day(t, 0)}-open`);
    expect(t.alerts.find((x) => x.key === `dose-g-${day(t, 0)}-open`)!.to).toEqual(["guardian"]);
  });

  it("at the end, open alerts move to Guardian with one short summary, Family member is thanked, and the request is done", () => {
    const { s, w } = covering();
    guardianAlert(s, `dose-g-${day(s, 0)}-left`);
    later(s, 0, "17:05");
    expect(activeBreak(s)).toBeUndefined();
    const left = s.alerts.find((x) => x.key === `dose-g-${day(s, 0)}-left`)!;
    expect(left.to).toContain("guardian");
    expect(left.movedToGuardian).toBeTruthy();
    const back = keyed(s, `break-back-${w.id}`)[0];
    expect(back).toMatchObject({ to: ["guardian"], title: "Update from Circle Care", link: "/app/guardian/breaks" });
    expect(back.detail).toMatch(/^Your break is over\. Family member covered it\./);
    expect(back.items?.[0]).toMatch(/^\d+ alerts? went to Family member$/);
    expect(keyed(s, `break-thanks-${w.id}`)[0]).toMatchObject({ to: ["family"], detail: "Thank you for covering Guardian's break. Her alerts go to her again." });
    expect(reqOf(s, w)).toMatchObject({ status: "done", doneBy: FAMILY });
    expect(w.summary!.alerts).toBeGreaterThanOrEqual(1);
    expect(unseenSummary(s)?.id).toBe(w.id);
    expect(seenBreakSummary(s, FAMILY, w.id)).toBe(false);
    expect(seenBreakSummary(s, GUARDIAN, w.id)).toBe(true);
    expect(unseenSummary(s)).toBeUndefined();
    // After the break, alerts go to Guardian again.
    guardianAlert(s, `dose-g-${day(s, 0)}-after`);
    expect(s.alerts.find((x) => x.key === `dose-g-${day(s, 0)}-after`)!.to).toEqual(["guardian"]);
    expect(myCover(s, FAMILY).last?.id).toBe(w.id);
  });

  it("if Family member can't anymore partway through, cover ends early and Guardian is told", () => {
    const { s, w } = covering();
    expect(releaseHelp(s, FAMILY, w.helpId)).toBe(true);
    evaluate(s);
    expect(activeBreak(s)).toBeUndefined();
    expect(keyed(s, `break-back-${w.id}`)[0].detail).toBe("Family member can't cover the rest of your break, so your alerts come to you again.");
    expect(keyed(s, `break-thanks-${w.id}`)).toHaveLength(0);
  });

  it("away mode wins over a break when both run", () => {
    const s = noon();
    setAway(s, GUARDIAN, { start: day(s, 1), end: day(s, 3), backupId: FAMILY });
    answerAway(s, FAMILY, true);
    setBreak(s, GUARDIAN, input(s, 2));
    const w = weeks(s)[0];
    claimHelp(s, FAMILY, w.helpId, reqOf(s, w).rev);
    later(s, 2, "14:30");
    guardianAlert(s, `dose-g-${day(s, 0)}-both`);
    const a = s.alerts.find((x) => x.key === `dose-g-${day(s, 0)}-both`)!;
    expect(a.awayId).toBeTruthy();
    expect(a.breakId).toBeUndefined();
    expect(a.detail.startsWith("Covering for Guardian. ")).toBe(true);
  });
});

/* ---------------- CC-281 ---------------- */

describe("A break nobody has picked up (CC-281)", () => {
  /** A break in 2 days nobody claims; it's now 6:05 PM the day before. */
  const unclaimed = () => { const s = noon(); setBreak(s, GUARDIAN, input(s, 2)); later(s, 1, "18:05"); return s; };

  it("at 6 PM the day before, Guardian gets one note to keep it, move it or skip this week", () => {
    const s = unclaimed();
    const w = weeks(s)[0];
    const n = keyed(s, `break-nudge-${w.id}`);
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ to: ["guardian"], title: "You have a reminder from Circle Care", link: "/app/guardian/breaks" });
    expect(n[0].detail).toBe("No one has picked up your break tomorrow, 2:00 PM to 5:00 PM. Keep it, move it or skip this week.");
    later(s, 0, "20:00");
    expect(keyed(s, `break-nudge-${w.id}`)).toHaveLength(1);
    expect(guardianWeeks(s)[0]).toMatchObject({ nudged: true, open: true });
  });

  it("isn't sent when someone has it, or before 6 PM", () => {
    const s = noon();
    setBreak(s, GUARDIAN, input(s, 2));
    later(s, 1, "17:30");
    expect(keyed(s, "break-nudge-")).toHaveLength(0);
    const { s: c } = claimed();
    later(c, 1, "18:30");
    expect(keyed(c, "break-nudge-")).toHaveLength(0);
  });

  it("Keep leaves it on the Help board, still asked", () => {
    const s = unclaimed();
    const w = weeks(s)[0];
    expect(keepWeek(s, FAMILY, w.id)).toBe(false);
    expect(keepWeek(s, GUARDIAN, w.id)).toBe(true);
    expect(w).toMatchObject({ kept: true, status: "asked" });
    expect(reqOf(s, w).status).toBe("open");
    expect(guardianWeeks(s)[0].nudged).toBe(false);
    expect(keyed(s, `break-nudge-${w.id}`)[0].read).toContain("guardian");
  });

  it("Move changes this week only; the request goes out again, and next week is unchanged", () => {
    const s = unclaimed();
    const w = weeks(s)[0];
    const slot = w.slot;
    expect(moveProblem(s, { date: day(s, 1), start: "17:00", end: "16:00" })).toBe("Your break needs to end after it starts, on the same day.");
    expect(moveProblem(s, { date: day(s, 0), start: "09:00", end: "10:00" })).toBe("Pick a time that hasn't started yet.");
    expect(moveWeek(s, GUARDIAN, w.id, { date: day(s, 2), start: "10:00", end: "12:00" })).toBe(true);
    expect(w).toMatchObject({ date: day(s, 2), start: "10:00", end: "12:00", moved: true, slot });
    expect(reqOf(s, w)).toMatchObject({ date: day(s, 2), time: "10:00", until: "12:00", status: "open" });
    expect(keyed(s, `help-break-moved-${w.helpId}`)[0].to).toEqual(["family"]);
    // The rule doesn't ask for the moved week's slot again; next week's comes in its own time.
    later(s, 1);
    expect(weeks(s).filter((x) => x.slot === slot)).toHaveLength(1);
    later(s, 6, "15:00");
    const next = weeks(s).find((x) => x.slot !== slot)!;
    expect(next).toMatchObject({ start: "14:00", end: "17:00" });
    expect(next.moved).toBeUndefined();
  });

  it("Skip closes this week's request; next week's break is unchanged", () => {
    const s = unclaimed();
    const w = weeks(s)[0];
    expect(skipWeek(s, GUARDIAN, w.id)).toBe(true);
    expect(w.status).toBe("skipped");
    expect(reqOf(s, w).status).toBe("cancelled");
    expect(guardianWeeks(s)).toHaveLength(0);
    later(s, 1, "17:30");
    expect(activeBreak(s)).toBeUndefined();
    later(s, 6, "15:00");
    expect(weeks(s).filter((x) => x.status === "asked")).toHaveLength(1);
  });
});

/* ---------------- CC-282 ---------------- */

describe("Steps on a care task (CC-282)", () => {
  it("Guardian adds the steps and one https link; everyone who can see the task sees them, with the disclaimer", () => {
    const s = onShift(noon());
    const res = saveHowTo(s, GUARDIAN, "t-bath", { text: "1. Lock the chair brakes. 2. Stand facing Elder.", link: "https://example.org/transfer-video" });
    expect(res).toEqual({ ok: true });
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created", resource: "the steps on a care task" });
    for (const who of [ELDER, GUARDIAN, FAMILY, CAREGIVER]) expect(taskView(s, who, "t-bath")?.howTo?.text, who).toMatch(/^1\. Lock/);
    expect(howToDisclaimer("Guardian")).toBe("Guardian added these steps. Circle Care doesn't check them. If anything is unclear, ask Guardian or Elder's care team before you start.");
    saveHowTo(s, GUARDIAN, "t-bath", { text: "Updated steps." });
    expect(s.tasks.find((t) => t.id === "t-bath")!.howTo).toMatchObject({ text: "Updated steps.", link: undefined, updatedAt: expect.any(String) });
    expect(lastAudit(s).action).toBe("updated");
  });

  it("refuses a link that isn't https, and anyone but Guardian; refusals are audited", () => {
    const s = noon();
    expect(linkProblem("http://example.org")).toBe(LINK_ERROR);
    expect(linkProblem("javascript:alert(1)")).toBe(LINK_ERROR);
    expect(linkProblem("https://localhost")).toBe(LINK_ERROR);
    expect(linkProblem("")).toBeNull();
    expect(saveHowTo(s, GUARDIAN, "t-bath", { text: "Steps", link: "http://example.org" })).toEqual({ ok: false, error: "Links need to start with https://" });
    expect(saveHowTo(s, FAMILY, "t-bath", { text: "Steps" })).toMatchObject({ ok: false });
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    expect(s.tasks.find((t) => t.id === "t-bath")!.howTo).toBeUndefined();
  });

  it("only people who can see the task see its steps: Caregiver only on shift, nobody else while Elder pauses sharing", () => {
    const s = noon();
    saveHowTo(s, GUARDIAN, "t-bath", { text: "Steps." });
    offShift(s);
    expect(taskView(s, CAREGIVER, "t-bath")).toBeUndefined();
    onShift(s);
    expect(taskView(s, CAREGIVER, "t-bath")?.howTo?.text).toBe("Steps.");
    s.settings.sharingPaused = true;
    expect(taskView(s, FAMILY, "t-bath")).toBeUndefined();
    expect(taskView(s, CAREGIVER, "t-bath")).toBeUndefined();
    expect(taskView(s, GUARDIAN, "t-bath")).toBeTruthy();
  });

  it("Guardian can remove the steps", () => {
    const s = noon();
    saveHowTo(s, GUARDIAN, "t-bath", { text: "Steps." });
    expect(removeHowTo(s, FAMILY, "t-bath")).toBe(false);
    expect(removeHowTo(s, GUARDIAN, "t-bath")).toBe(true);
    expect(s.tasks.find((t) => t.id === "t-bath")!.howTo).toBeUndefined();
  });
});

/* ---------------- CC-283 ---------------- */

describe("I'd like training on this (CC-283)", () => {
  const qOf = (s: State, apptId: string, viewer: string) => questionsFor(s, viewer, apptId).find((q) => q.taskId === "t-bath");

  it("adds one question, naming the task only, to the next doctor visit, seen by Elder, Guardian and whoever asked", () => {
    const s = onShift(noon());
    const res = flagTraining(s, FAMILY, "t-bath");
    expect(res).toMatchObject({ ok: true });
    const appt = nextVisit(s, GUARDIAN)!;
    expect(res).toMatchObject({ apptId: appt.id });
    const q = qOf(s, appt.id, GUARDIAN)!;
    expect(q.text).toBe(`${TRAINING_Q} Task: Help with shower`);
    expect(q.text).not.toMatch(/metformin|lisinopril|med-/i);
    expect(q.askedBy).toEqual([FAMILY]);
    expect(qOf(s, appt.id, ELDER)).toBeTruthy();
    expect(qOf(s, appt.id, FAMILY)).toBeTruthy();
    expect(qOf(s, appt.id, CAREGIVER)).toBeUndefined();
    expect(askedByLine(s, q)).toBe("Asked by Family member");
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "created" });
  });

  it("a second person's flag joins the same question; one flag each; Elder doesn't flag", () => {
    const s = onShift(noon());
    flagTraining(s, FAMILY, "t-bath");
    expect(flagTraining(s, FAMILY, "t-bath")).toEqual({ ok: false });
    expect(flagTraining(s, CAREGIVER, "t-bath")).toMatchObject({ ok: true });
    expect(flagTraining(s, ELDER, "t-bath")).toEqual({ ok: false });
    const appt = nextVisit(s, GUARDIAN)!;
    const list = questionsFor(s, GUARDIAN, appt.id).filter((q) => q.taskId === "t-bath");
    expect(list).toHaveLength(1);
    expect(list[0].askedBy).toEqual([FAMILY, CAREGIVER]);
    expect(askedByLine(s, list[0])).toBe("Asked by Family member and Caregiver");
    expect(qOf(s, appt.id, CAREGIVER)).toBeTruthy();
    expect(taskView(s, FAMILY, "t-bath")!.flaggedBy).toEqual([FAMILY]);
    expect(taskView(s, GUARDIAN, "t-bath")!.flaggedBy).toEqual([FAMILY, CAREGIVER]);
  });

  it("Caregiver can't flag off shift; nobody can flag a task they can't see", () => {
    const s = offShift(noon());
    expect(flagTraining(s, CAREGIVER, "t-bath")).toEqual({ ok: false });
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "denied" });
  });

  it("Elder can share it with everyone on the list, and only she can; it stays off printouts unless added", () => {
    const s = onShift(noon());
    flagTraining(s, FAMILY, "t-bath");
    const appt = nextVisit(s, GUARDIAN)!;
    const q = qOf(s, appt.id, GUARDIAN)!;
    expect(printList(s, GUARDIAN, appt.id).some((x) => x.id === q.id)).toBe(false);
    expect(printList(s, GUARDIAN, appt.id, true).some((x) => x.id === q.id)).toBe(true);
    expect(shareTraining(s, GUARDIAN, appt.id, q.id, true)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
    expect(shareTraining(s, ELDER, appt.id, q.id, true)).toBe(true);
    expect(qOf(s, appt.id, CAREGIVER)).toBeTruthy();
    expect(printList(s, GUARDIAN, appt.id).some((x) => x.id === q.id)).toBe(true);
  });

  it("with no visit booked, it waits and joins the next one; taking it back removes it", () => {
    const s = noon();
    for (const a of s.appointments) if (a.kind === "doctor" || a.kind === "review") a.status = "cancelled";
    expect(flagTraining(s, FAMILY, "t-bath")).toEqual({ ok: true, waiting: true });
    expect((s.waitingQuestions ?? []).filter((q) => q.taskId === "t-bath")).toHaveLength(1);
    expect(unflagTraining(s, FAMILY, "t-bath")).toBe(true);
    expect((s.waitingQuestions ?? []).filter((q) => q.taskId === "t-bath")).toHaveLength(0);
    expect(s.tasks.find((t) => t.id === "t-bath")!.trainingFlags).toEqual([]);
  });
});

/* ---------------- CC-284 ---------------- */

describe("Record who was shown how (CC-284)", () => {
  it("Guardian records 'Shown how: Caregiver', and Caregiver's request clears from the task and the question", () => {
    const s = onShift(noon());
    flagTraining(s, FAMILY, "t-bath");
    flagTraining(s, CAREGIVER, "t-bath");
    expect(recordShown(s, GUARDIAN, "t-bath", CAREGIVER, todayOf(s))).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created" });
    const v = taskView(s, FAMILY, "t-bath")!;
    expect(v.shown).toEqual([expect.objectContaining({ personId: CAREGIVER, date: todayOf(s), by: GUARDIAN })]);
    expect(s.tasks.find((t) => t.id === "t-bath")!.trainingFlags!.map((f) => f.by)).toEqual([FAMILY]);
    const appt = nextVisit(s, GUARDIAN)!;
    expect(questionsFor(s, GUARDIAN, appt.id).find((q) => q.taskId === "t-bath")!.askedBy).toEqual([FAMILY]);
    // Once Family member is shown too, nobody is still asking and the question leaves the list.
    recordShown(s, GUARDIAN, "t-bath", FAMILY, todayOf(s));
    expect(questionsFor(s, GUARDIAN, appt.id).some((q) => q.taskId === "t-bath")).toBe(false);
  });

  it("others can read it but not change it; a future date is refused; recording again updates the date", () => {
    const s = onShift(noon());
    expect(recordShown(s, FAMILY, "t-bath", CAREGIVER, todayOf(s))).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    expect(recordShown(s, GUARDIAN, "t-bath", CAREGIVER, day(s, 1))).toBe(false);
    expect(recordShown(s, GUARDIAN, "t-bath", ELDER, todayOf(s))).toBe(false);
    recordShown(s, GUARDIAN, "t-bath", CAREGIVER, day(s, -3));
    recordShown(s, GUARDIAN, "t-bath", CAREGIVER, day(s, -1));
    const shown = s.tasks.find((t) => t.id === "t-bath")!.shownHow!;
    expect(shown).toHaveLength(1);
    expect(shown[0].date).toBe(day(s, -1));
    expect(lastAudit(s).action).toBe("updated");
    expect(removeShown(s, FAMILY, "t-bath", CAREGIVER)).toBe(false);
    expect(removeShown(s, GUARDIAN, "t-bath", CAREGIVER)).toBe(true);
    expect(s.tasks.find((t) => t.id === "t-bath")!.shownHow).toEqual([]);
  });

  it("keeps the access log chain whole through a sprint's worth of changes", () => {
    const { s, w } = covering();
    saveHowTo(s, GUARDIAN, "t-bath", { text: "Steps." });
    flagTraining(s, FAMILY, "t-bath");
    recordShown(s, GUARDIAN, "t-bath", FAMILY, todayOf(s));
    later(s, 0, "17:10");
    seenBreakSummary(s, GUARDIAN, w.id);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});
