import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { applySettings, evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { can, MATRIX } from "../data/policy";
import { verifyChain } from "../data/audit";
import {
  AFTER_LATER, ASK_DETAIL, CHANGES_LINE, CYCLE_DAYS, FOOTER, HEADING, HELP_LINE, MISSED_LINE, NOTHING, REMINDER, REMINDER_TITLE, UNDER_HEADING,
  addStep, answerCareCheck, answersFor, answersPeople, canLater, canSeeAnswer, careCounts, checkToAnswer, checkedInOn, continueCareCheck,
  countLines, currentCheck, finishCareCheck, isAsked, laterCareCheck, loadCareCheckDemo, myAnswers, nextDue, notSharingDays, notePause,
  setAnswersTo, showsReminder, stepLine, stepProblem, whoSeesLine,
} from "../data/careCheck";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { State } from "../data/types";

// Sprint 35: the 3-Month Care Check (CC-303 – CC-305). Times are pinned to noon unless a test says otherwise.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const later = (s: State, days: number, time = "12:00") => { s.clockOffsetMin += days * 24 * 60; at(s, time); evaluate(s); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const day = (s: State, n: number) => ymd(addDays(clock(s), n));
const keyed = (s: State, prefix: string) => s.alerts.filter((a) => a.key?.startsWith(prefix));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
/** The circle started 90 days ago today, so a check falls due today. */
const dueToday = (time = "12:00") => { const s = seed(); at(s, time); s.careCheckStart = day(s, -CYCLE_DAYS); evaluate(s); return s; };
/** The demo: three months of dummy data, with the clock 90 days on. */
const demo = () => { const s = noon(); loadCareCheckDemo(s); evaluate(s); return s; };

/* ---------------- CC-303: the reminder and the review ---------------- */

describe("The 3-month reminder (CC-303)", () => {
  it("Given a new circle, Then no check is open, and the first falls due 90 days after Elder's consent", () => {
    const s = noon();
    expect(currentCheck(s)).toBeUndefined();
    const consent = ymd(new Date(s.settings.consent!.at));
    expect(nextDue(s)).toBe(ymd(addDays(new Date(`${consent}T12:00:00`), CYCLE_DAYS)));
  });

  it("Given 90 days since the circle started, When it falls due outside quiet hours, Then Guardian gets one reminder with the approved words", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(c).toMatchObject({ due: todayOf(s), from: day(s, -CYCLE_DAYS), to: day(s, -1) });
    const [a, ...rest] = keyed(s, "carecheck-c");
    expect(rest).toHaveLength(0);
    expect(a).toMatchObject({ to: ["guardian"], severity: "info", title: REMINDER_TITLE, detail: REMINDER, link: "/app/guardian/care-check" });
    expect(a.title).not.toMatch(/miss|help|change/i);
    expect(showsReminder(s)).toBe(true);
    // Only one, however many times the rules run.
    evaluate(s); later(s, 1);
    expect(keyed(s, "carecheck-c")).toHaveLength(1);
    expect(s.audit.some((e) => e.actorId === "system" && e.resource === "a 3-month care check")).toBe(true);
  });

  it("Given it falls due during Guardian's quiet hours, Then the reminder waits until they end", () => {
    const s = dueToday("23:00");
    const c = currentCheck(s)!;
    expect(c.remindedAt).toBeUndefined();
    expect(keyed(s, "carecheck-")).toHaveLength(0);
    expect(showsReminder(s)).toBe(false);
    later(s, 1, "06:30");
    expect(keyed(s, "carecheck-")).toHaveLength(0);
    at(s, "07:30"); evaluate(s);
    expect(keyed(s, `carecheck-${c.id}`)).toHaveLength(1);
    expect(showsReminder(s)).toBe(true);
  });

  it("Given the reminder, Then Elder and Family member are asked the questions, and Caregiver never is", () => {
    const s = dueToday();
    const [ask] = keyed(s, "carecheck-ask-");
    expect(ask.to.sort()).toEqual(["elder", "family"]);
    expect(ask.detail).toBe(ASK_DETAIL);
    expect(ask.to).not.toContain("caregiver");
    expect(isAsked(s, ELDER)).toBe(true);
    expect(isAsked(s, FAMILY)).toBe(true);
    expect(isAsked(s, GUARDIAN)).toBe(true);
    expect(isAsked(s, CAREGIVER)).toBe(false);
  });

  it("Given Later, Then the reminder hides, asks once more 7 days on, and Later isn't offered again", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(canLater(c)).toBe(true);
    expect(laterCareCheck(s, GUARDIAN, c.id)).toBe(true);
    expect(AFTER_LATER).toBe("We'll remind you once more in 7 days.");
    expect(c.againOn).toBe(day(s, 7));
    expect(showsReminder(s)).toBe(false);
    expect(canLater(c)).toBe(false);
    expect(laterCareCheck(s, GUARDIAN, c.id)).toBe(false);
    later(s, 6);
    expect(keyed(s, "carecheck-again-")).toHaveLength(0);
    later(s, 1);
    const again = keyed(s, `carecheck-again-${c.id}`);
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ to: ["guardian"], title: REMINDER_TITLE, detail: REMINDER });
    expect(showsReminder(s)).toBe(true);
    later(s, 7);
    expect(keyed(s, "carecheck-again-")).toHaveLength(1);
  });

  it("Given anyone but Guardian, Then Later, Continue and Finish are refused and audited", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(laterCareCheck(s, FAMILY, c.id)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied", resource: "put off the 3-month check" });
    expect(continueCareCheck(s, ELDER, c.id)).toBe(false);
    expect(finishCareCheck(s, CAREGIVER, c.id)).toBe(false);
    expect(c.laterAt).toBeUndefined();
    expect(c.continuedAt).toBeUndefined();
  });

  it("Given Continue, Then the reminder is read; Finish needs Continue first, and the next check is 90 days after this one fell due", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(finishCareCheck(s, GUARDIAN, c.id)).toBe(false);
    expect(continueCareCheck(s, GUARDIAN, c.id)).toBe(true);
    expect(keyed(s, `carecheck-${c.id}`)[0].read).toContain("guardian");
    expect(canLater(c)).toBe(false);
    expect(finishCareCheck(s, GUARDIAN, c.id)).toBe(true);
    expect(currentCheck(s)).toBeUndefined();
    expect(nextDue(s)).toBe(ymd(addDays(new Date(`${c.due}T12:00:00`), CYCLE_DAYS)));
    later(s, CYCLE_DAYS - 1);
    expect(currentCheck(s)).toBeUndefined();
    later(s, 1);
    expect(currentCheck(s)?.due).toBe(todayOf(s));
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});

describe("The plain counts (CC-303)", () => {
  it("Given the demo, Then the counts read 4, 4 and 3, in the approved words", () => {
    const s = demo();
    const c = currentCheck(s)!;
    expect(c.demo).toBe(true);
    expect(s.demoScenario).toBe("care-check");
    expect(careCounts(s, c)).toEqual({ missed: 4, help: 4, changes: 3 });
    const lines = countLines(careCounts(s, c)).map(([b, rest]) => b + rest);
    expect(lines).toEqual([
      "4 missed check-ins: days Elder didn't answer her daily check-in.",
      "4 help requests: times someone in the circle asked for help.",
      "3 changes noticed: things the circle noted, like a change in eating or sleep.",
    ]);
    expect(HEADING).toBe("Elder's last 3 months");
    expect(UNDER_HEADING).toBe("Just counts, no judgments. Days Elder wasn't sharing aren't counted.");
    expect(FOOTER).toBe("These counts can't tell you how Elder is. If something worries you, talk with Elder and her care team. In an emergency, call 911.");
    expect(showsReminder(s)).toBe(true);
  });

  it("Given days Elder wasn't sharing, Then neither the check-ins nor the help asked for then are counted", () => {
    const s = demo();
    const c = currentCheck(s)!;
    s.sharingPauses = [];
    expect(careCounts(s, c)).toMatchObject({ missed: 5, help: 5 });
  });

  it("Given a resting day, Then it isn't counted as missed", () => {
    const s = demo();
    const c = currentCheck(s)!;
    s.quietDays = s.quietDays.filter((q) => !q.id.startsWith("qd-demo-cc-"));
    expect(careCounts(s, c).missed).toBe(5);
  });

  it("Given Elder took Guardian off her change-notes list, Then the changes line is left out", () => {
    const s = demo();
    const c = currentCheck(s)!;
    s.settings.changeNotesTo = [CAREGIVER];
    expect(careCounts(s, c).changes).toBeNull();
    expect(countLines(careCounts(s, c))).toEqual([MISSED_LINE(4), HELP_LINE(4)]);
  });

  it("Given nothing to count, Then there are no lines and the nothing-to-count line is used", () => {
    expect(countLines({ missed: 0, help: 0, changes: 0 })).toEqual([]);
    expect(countLines({ missed: 0, help: 0, changes: null })).toEqual([]);
    expect(countLines({ missed: 0, help: 1, changes: 0 })).toEqual([MISSED_LINE(0), HELP_LINE(1), CHANGES_LINE(0)]);
    expect(NOTHING).toBe("Nothing to count from the last 3 months.");
  });

  it("Given Elder pauses and resumes sharing, Then those days are remembered as not sharing", () => {
    const s = noon();
    applySettings(s, ELDER, { sharingPaused: true });
    expect(s.sharingPauses).toHaveLength(1);
    expect(notSharingDays(s).has(todayOf(s))).toBe(true);
    later(s, 2);
    applySettings(s, ELDER, { sharingPaused: false });
    expect(s.sharingPauses![0].to).toBeDefined();
    const off = notSharingDays(s);
    expect([day(s, -2), day(s, -1), todayOf(s)].every((d) => off.has(d))).toBe(true);
    expect(off.has(day(s, -3))).toBe(false);
    // Nobody else can pause, so nothing is recorded for them.
    applySettings(s, GUARDIAN, { sharingPaused: true });
    expect(s.sharingPauses).toHaveLength(1);
    notePause(s, true); notePause(s, true);
    expect(s.sharingPauses!.filter((p) => !p.to)).toHaveLength(1);
  });

  it("Given a check-in window that ends after midnight, Then a check-in after midnight counts for the day it opened", () => {
    const s = noon();
    s.settings.checkinWindow = { start: "22:00", end: "01:00" };
    const d = day(s, -20);
    s.checkins = [{ date: day(s, -19), at: new Date(`${day(s, -19)}T00:30:00`).toISOString() }];
    expect(checkedInOn(s, d)).toBe(true);
    expect(checkedInOn(s, day(s, -19))).toBe(false);
  });
});

/* ---------------- CC-304: the three questions ---------------- */

describe("Elder's and the circle's answers (CC-304)", () => {
  it("Given Elder answers, Then Guardian sees them first, Family member doesn't until she picks him, and Caregiver never does", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(checkToAnswer(s, ELDER)?.id).toBe(c.id);
    expect(answerCareCheck(s, ELDER, c.id, "well", "  My garden  ")).toBe(true);
    expect(answerCareCheck(s, FAMILY, c.id, "harder", "Driving to see her.")).toBe(true);
    expect(answersPeople(s)).toEqual([GUARDIAN]);
    const [elder] = c.answers.filter((a) => a.by === ELDER);
    expect(elder.text).toBe("My garden");
    expect(canSeeAnswer(s, GUARDIAN, elder)).toBe(true);
    expect(canSeeAnswer(s, FAMILY, elder)).toBe(false);
    expect(canSeeAnswer(s, CAREGIVER, elder)).toBe(false);
    const groups = answersFor(s, GUARDIAN, c);
    expect(groups.map((g) => g.by)).toEqual([ELDER, FAMILY]);
    expect(groups[0].answers).toEqual([{ question: "well", text: "My garden" }]);
    expect(groups[1].name).toBe("Family member");
    expect(answersFor(s, CAREGIVER, c)).toEqual([]);
    // Elder picks Family member too.
    expect(setAnswersTo(s, ELDER, [GUARDIAN, FAMILY, CAREGIVER])).toBe(true);
    expect(answersPeople(s)).toEqual([GUARDIAN, FAMILY]);
    expect(canSeeAnswer(s, FAMILY, elder)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "updated", resource: "who sees her 3-month check answers" });
  });

  it("Given Family member answers, Then Guardian and Elder see it, and his own answers come back as his", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    answerCareCheck(s, FAMILY, c.id, "help", "A weekly call schedule.");
    const [a] = c.answers;
    expect(canSeeAnswer(s, GUARDIAN, a)).toBe(true);
    expect(canSeeAnswer(s, ELDER, a)).toBe(true);
    expect(canSeeAnswer(s, CAREGIVER, a)).toBe(false);
    expect(answersFor(s, FAMILY, c)[0].name).toBe("You");
    expect(myAnswers(c, FAMILY)).toEqual({ help: "A weekly call schedule." });
  });

  it("Given a skipped or cleared question, Then nothing shows for it", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    answerCareCheck(s, ELDER, c.id, "well", "Tea with friends");
    answerCareCheck(s, ELDER, c.id, "well", "   ");
    answerCareCheck(s, ELDER, c.id, "harder", "");
    expect(c.answers).toEqual([]);
    expect(answersFor(s, GUARDIAN, c)).toEqual([]);
    expect(answerCareCheck(s, ELDER, c.id, "help", "x".repeat(401))).toBe(false);
  });

  it("Given a paid caregiver, Then they can't answer, read or be asked, and the refusal is audited", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(checkToAnswer(s, CAREGIVER)).toBeUndefined();
    expect(answerCareCheck(s, CAREGIVER, c.id, "well", "Fine")).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "denied", resource: "answer the 3-month check" });
    expect(can(s, CAREGIVER, "read", "careCheck")).toBe(false);
    expect(MATRIX.careCheck.respond).toEqual(["guardian"]);
  });

  it("Given anyone but Elder, Then who sees her answers can't be changed, by any route", () => {
    const s = dueToday();
    expect(setAnswersTo(s, GUARDIAN, [GUARDIAN, FAMILY])).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
    applySettings(s, GUARDIAN, { careCheckAnswersTo: [GUARDIAN, FAMILY] });
    applySettings(s, ELDER, { careCheckAnswersTo: [GUARDIAN, FAMILY] });
    expect(s.settings.careCheckAnswersTo).toBeUndefined();
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "denied", resource: "change who sees Elder's 3-month check answers" });
  });

  it("Given Elder pauses sharing, Then Family member can't answer or read until she resumes", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    applySettings(s, ELDER, { sharingPaused: true });
    expect(checkToAnswer(s, FAMILY)).toBeUndefined();
    expect(answerCareCheck(s, FAMILY, c.id, "well", "Good")).toBe(false);
    expect(answerCareCheck(s, ELDER, c.id, "well", "Good")).toBe(true);
    applySettings(s, ELDER, { sharingPaused: false });
    expect(checkToAnswer(s, FAMILY)?.id).toBe(c.id);
  });
});

/* ---------------- CC-305: next steps ---------------- */

describe("Next steps from the review (CC-305)", () => {
  it("Given a visit step, Then it goes on the next visit's question list, and says who sees it before it saves", () => {
    const s = demo();
    const c = currentCheck(s)!;
    continueCareCheck(s, GUARDIAN, c.id);
    const line = whoSeesLine(s, "visit");
    expect(line).toMatch(/^It goes on the next visit's question list, which .*Elder.* can see\.$/);
    expect(line).toContain("Caregiver during shifts");
    const st = addStep(s, GUARDIAN, c.id, { text: "Ask about in-home help", to: "visit" })!;
    expect(st.apptId).toBeDefined();
    const appt = s.appointments.find((a) => a.id === st.apptId)!;
    expect(appt.questions!.some((q) => q.text === "Ask about in-home help")).toBe(true);
    expect(stepLine(s, st)).toMatch(/^On the question list for /);
    expect(c.steps).toHaveLength(1);
  });

  it("Given no visit booked, Then the step waits for the next one", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    s.appointments = s.appointments.filter((a) => a.kind !== "doctor" && a.kind !== "review");
    const st = addStep(s, GUARDIAN, c.id, { text: "Ask about a hearing test", to: "visit" })!;
    expect(st.apptId).toBeUndefined();
    expect(s.waitingQuestions.some((q) => q.text === "Ask about a hearing test")).toBe(true);
    expect(stepLine(s, st)).toBe("Waiting for the next visit to be booked");
  });

  it("Given a care task step, Then it becomes a one-off task for that person on that day, and they're told", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(whoSeesLine(s, "task")).toMatch(/^It becomes a care task, which .* can see\.$/);
    const date = day(s, 3);
    const st = addStep(s, GUARDIAN, c.id, { text: "Set up a weekly call", to: "task", owner: FAMILY, date })!;
    const task = s.tasks.find((t) => t.id === st.taskId)!;
    expect(task).toMatchObject({ title: "Set up a weekly call", recurrence: "once", date, assignee: FAMILY });
    expect(keyed(s, `carecheck-task-${task.id}`)[0]).toMatchObject({ to: ["family"], title: "You have a new task in Circle Care" });
    expect(stepLine(s, st)).toContain("Care task for Family member");
    const mine = addStep(s, GUARDIAN, c.id, { text: "Call the agency", to: "task", owner: GUARDIAN, date })!;
    expect(keyed(s, `carecheck-task-${mine.taskId}`)).toHaveLength(0);
    expect(stepLine(s, mine)).toContain("Care task for you");
    const elder = addStep(s, GUARDIAN, c.id, { text: "Try the new chair", to: "task", owner: ELDER, date })!;
    expect(s.tasks.find((t) => t.id === elder.taskId)!.assignee).toBe("elder");
  });

  it("Given a decide-together step, Then it opens a family decision with Elder asked first", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(whoSeesLine(s, "decision")).toMatch(/^It opens a family decision, with Elder asked first\. .*Elder.* can see it\.$/);
    const st = addStep(s, GUARDIAN, c.id, { text: "Should we try a day program?", to: "decision", options: ["Try it for a month", "Not yet"] })!;
    const d = s.decisions!.find((x) => x.id === st.decisionId)!;
    expect(d.question).toBe("Should we try a day program?");
    expect(keyed(s, `decision-ask-${d.id}`)[0].to).toEqual(["elder"]);
  });

  it("Given a step that can't be saved, Then it says why, and only Guardian can add one", () => {
    const s = dueToday();
    const c = currentCheck(s)!;
    expect(stepProblem(s, { text: " ", to: "visit" })).toBe("Write the step.");
    expect(stepProblem(s, { text: "Call", to: "task", owner: FAMILY, date: day(s, -1) })).toBe("Pick a day, today or later.");
    expect(stepProblem(s, { text: "Call", to: "task", date: day(s, 1) })).toBe("Pick who will do it.");
    expect(stepProblem(s, { text: "Which?", to: "decision", options: ["Only one"] })).not.toBeNull();
    expect(addStep(s, GUARDIAN, c.id, { text: "", to: "visit" })).toBeNull();
    expect(addStep(s, FAMILY, c.id, { text: "Ask about help", to: "visit" })).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied", resource: "add a next step from the 3-month check" });
    expect(c.steps).toHaveLength(0);
  });
});
