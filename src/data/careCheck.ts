import type { State, Appointment, CareCheck, CareCheckAnswer, CareCheckStep, CareQuestion, CareTask, ChangeNote, Checkin, HelpRequest, Member, QuietDay, VisitQuestion } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, nameOf, personaOf, quietFor, todayOf } from "./selectors";
import { addDays, at as atTime, fmtShortDay, minutesOfDay, toMin, uid, ymd } from "../lib/time";
import { ELDER, GUARDIAN, CAREGIVER, FAMILY } from "./demo";
import { inQuietHours } from "./everyday";
import { canSeeHelp } from "./help";
import { canSeeChanges, nextVisitFor } from "./changeNotes";
import * as questions from "./visitQuestions";
import { decisionProblem, decisionsPeople, postDecision, whoSeesTasks } from "./decisions";
import { DEMO_LABEL } from "./saferDoses";

// Sprint 35: the 3-Month Care Check (CC-303 – CC-305). Every 90 days, counted from the last check or the day the
// circle started, Guardian gets one reminder outside her quiet hours. The review shows plain counts from the last 3 months
// that she can already see (missed check-ins, help requests, changes noticed), never a score, a label or a diagnosis,
// and days Elder wasn't sharing aren't counted. Later asks once more 7 days on. Elder, Guardian and family are asked
// three questions; Elder's answers come first and go only to the people she picks, Guardian by default. A paid
// caregiver is never asked and sees nothing. Next steps go to the visit question list, a care task or a family
// decision, and the app says who will see each one before it saves.

export { DEMO_LABEL };

/* ---------------- CC-303: the wording Sumanth approved on Nov 30, 2026. Don't change it without a new sign-off. ---------------- */

export const REMINDER = "Time for Elder's 3-month check. A short look back, about 2 minutes.";
/** The lock-screen line: nothing about Elder's health. */
export const REMINDER_TITLE = "Time for Elder's 3-month check";
export const HEADING = "Elder's last 3 months";
export const UNDER_HEADING = "Just counts, no judgments. Days Elder wasn't sharing aren't counted.";
/** Each count line, as [the bold part, the rest]. Together they read exactly as approved. */
export const MISSED_LINE = (n: number): [string, string] => [`${n} missed check-ins`, ": days Elder didn't answer her daily check-in."];
export const HELP_LINE = (n: number): [string, string] => [`${n} help requests`, ": times someone in the circle asked for help."];
export const CHANGES_LINE = (n: number): [string, string] => [`${n} changes noticed`, ": things the circle noted, like a change in eating or sleep."];
export const FOOTER = "These counts can't tell you how Elder is. If something worries you, talk with Elder and her care team. In an emergency, call 911.";
export const CONTINUE = "Continue";
export const LATER = "Later";
export const AFTER_LATER = "We'll remind you once more in 7 days.";
export const NOTHING = "Nothing to count from the last 3 months.";
export const DEMO_BANNER = "Demo: dummy data, clock moved ahead 90 days.";

/* ---------------- CC-304 and CC-305 wording ---------------- */

export type CareQuestionKey = CareQuestion;
export const QUESTIONS: { key: CareQuestion; text: string }[] = [
  { key: "well", text: "What's going well?" },
  { key: "harder", text: "What's getting harder?" },
  { key: "help", text: "What would help?" },
];
export const questionText = (q: CareQuestion) => QUESTIONS.find((x) => x.key === q)?.text ?? q;
export const ANSWER_MAX = 400;
export const STEP_MAX = 200;
export const ASK_DETAIL = "Guardian's 3-month check: three short questions for you, when you're ready.";
export const STEP_WHERE: Record<CareCheckStep["to"], string> = { visit: "Next visit", task: "Care task", decision: "Decide together" };

export const CYCLE_DAYS = 90;
export const AGAIN_DAYS = 7;
const STEP_TIME = "10:00";
const PAUSE_KEEP_DAYS = 400;

const checksOf = (s: State) => s.careChecks ?? [];
const iso = (s: State) => clock(s).toISOString();
const find = (s: State, id: string) => checksOf(s).find((c) => c.id === id);
const plusDays = (date: string, n: number) => ymd(addDays(new Date(`${date}T12:00:00`), n));
const list = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Every day from `from` to `to`, both included. */
export function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = plusDays(d, 1)) out.push(d);
  return out;
}

/* ---------------- CC-303: when a check falls due ---------------- */

/** The day the checks count from: the demo's start, or the day the circle started (Elder's consent). */
export function circleStart(s: State): string | undefined {
  const consent = s.settings.consent?.at ? ymd(new Date(s.settings.consent.at)) : undefined;
  return s.careCheckStart ?? consent;
}

/** The day the next check falls due: 90 days after the last one, or after the circle started. */
export function nextDue(s: State): string | null {
  const last = checksOf(s).at(-1)?.due;
  const start = circleStart(s);
  const anchor = last && start ? (last > start ? last : start) : last ?? start;
  return anchor ? plusDays(anchor, CYCLE_DAYS) : null;
}

/** The newest check, while it isn't finished. */
export function currentCheck(s: State): CareCheck | undefined {
  const c = checksOf(s).at(-1);
  return c && !c.doneAt ? c : undefined;
}

/** CC-303 criterion 1: the reminder shows on Guardian's home, except after Later until it asks again. */
export function showsReminder(s: State) {
  const c = currentCheck(s);
  return !!c && !!c.remindedAt && (!c.laterAt || !!c.remindedAgainAt);
}

/** CC-303 criterion 3: Later is offered once. */
export const canLater = (c: CareCheck) => !c.laterAt && !c.continuedAt;

/** The people asked the three questions: Elder, Guardian and family who can answer now. Never a paid caregiver (CC-304). */
export const askedPeople = (s: State): Member[] =>
  s.members.filter((m) => m.status === "active" && m.role !== "pro" && can(s, m.id, "write", "careCheck"));

function askOthers(s: State, c: CareCheck) {
  const to = new Set(askedPeople(s).map((m) => personaOf(m.id)).filter((p) => p && p !== "guardian"));
  if (to.size) pushAlert(s, { key: `carecheck-ask-${c.id}`, to: [...to] as ("elder" | "family")[], severity: "info", title: "Update from Circle Care", detail: ASK_DETAIL, link: "/app/care-check" });
}

/**
 * Runs on every tick. CC-303: on the day a check falls due it opens, looking back over the 90 days before. The one
 * reminder waits for the end of Guardian's quiet hours, and Elder and family are asked the questions at the same time.
 * After Later, it asks once more 7 days on.
 */
export function runCareChecks(s: State) {
  const today = todayOf(s);
  let due = nextDue(s);
  if (due && due <= today) {
    // If the app slept through more than one, only the latest 3 months are looked at.
    while (plusDays(due, CYCLE_DAYS) <= today) due = plusDays(due, CYCLE_DAYS);
    const c: CareCheck = { id: uid("cc"), due, from: plusDays(due, -CYCLE_DAYS), to: plusDays(due, -1), answers: [], steps: [], ...(s.demoScenario === "care-check" ? { demo: true } : {}) };
    s.careChecks = [...checksOf(s), c];
    audit(s, "system", "created", "a 3-month care check");
  }
  const c = currentCheck(s);
  if (!c || inQuietHours(s.settings.quietHours, minutesOfDay(clock(s)))) return;
  if (!c.remindedAt) {
    c.remindedAt = iso(s);
    pushAlert(s, { key: `carecheck-${c.id}`, to: ["guardian"], severity: "info", title: REMINDER_TITLE, detail: REMINDER, link: "/app/guardian/care-check" });
    askOthers(s, c);
  } else if (c.againOn && !c.remindedAgainAt && today >= c.againOn) {
    c.remindedAgainAt = iso(s);
    pushAlert(s, { key: `carecheck-again-${c.id}`, to: ["guardian"], severity: "info", title: REMINDER_TITLE, detail: REMINDER, link: "/app/guardian/care-check" });
  }
}

function readReminder(s: State, c: CareCheck) {
  for (const a of s.alerts) if ((a.key === `carecheck-${c.id}` || a.key === `carecheck-again-${c.id}`) && !a.read.includes("guardian")) a.read.push("guardian");
}

/** CC-303 criterion 3: Later, once. It asks again in 7 days. Only Guardian. */
export function laterCareCheck(s: State, by: string, id: string) {
  const c = find(s, id);
  if (by !== GUARDIAN) { audit(s, by, "denied", "put off the 3-month check"); return false; }
  if (!c || c.doneAt || !canLater(c) || !allowed(s, by, "respond", "careCheck")) return false;
  c.laterAt = iso(s);
  c.againOn = plusDays(todayOf(s), AGAIN_DAYS);
  readReminder(s, c);
  audit(s, by, "updated", "the 3-month check (later)");
  return true;
}

/** Guardian goes on from the counts to the answers and next steps. */
export function continueCareCheck(s: State, by: string, id: string) {
  const c = find(s, id);
  if (by !== GUARDIAN) { audit(s, by, "denied", "open the 3-month check"); return false; }
  if (!c || c.doneAt || !allowed(s, by, "respond", "careCheck")) return false;
  if (!c.continuedAt) c.continuedAt = iso(s);
  readReminder(s, c);
  audit(s, by, "viewed", "the 3-month check");
  return true;
}

/** Guardian finishes the check. The next one is due 90 days after this one fell due. */
export function finishCareCheck(s: State, by: string, id: string) {
  const c = find(s, id);
  if (by !== GUARDIAN) { audit(s, by, "denied", "finish the 3-month check"); return false; }
  if (!c || c.doneAt || !c.continuedAt || !allowed(s, by, "respond", "careCheck")) return false;
  c.doneAt = iso(s);
  readReminder(s, c);
  audit(s, by, "updated", "the 3-month check (finished)");
  return true;
}

/* ---------------- CC-303: the plain counts ---------------- */

/** CC-303 refinement: a time Elder paused sharing. Called when she pauses or resumes. */
export function notePause(s: State, paused: boolean) {
  const now = clock(s);
  const keep = (s.sharingPauses ?? []).filter((p) => !p.to || now.getTime() - new Date(p.to).getTime() < PAUSE_KEEP_DAYS * 86400000);
  if (paused) s.sharingPauses = [...keep.filter((p) => p.to), { from: now.toISOString() }];
  else s.sharingPauses = keep.map((p) => (p.to ? p : { ...p, to: now.toISOString() }));
}

/**
 * Whether Elder answered her daily check-in for the window that opens on `date`, looking back. Only a check-in in
 * that window counts (from an hour before it opens, as her button shows, to its end, after midnight for a late window).
 */
export function checkedInOn(s: State, date: string) {
  const { start, end } = s.settings.checkinWindow;
  if (toMin(end) >= toMin(start)) return s.checkins.some((c) => c.date === date);
  const opens = atTime(date, start).getTime() - 3600000;
  const closes = atTime(plusDays(date, 1), end).getTime();
  return s.checkins.some((c) => { const t = new Date(c.at).getTime(); return t >= opens && t <= closes; });
}

/** Every day Elder wasn't sharing for any part of it, including today while she still is. */
export function notSharingDays(s: State) {
  const out = new Set<string>();
  for (const p of s.sharingPauses ?? []) {
    for (const d of daysBetween(ymd(new Date(p.from)), ymd(p.to ? new Date(p.to) : clock(s)))) out.add(d);
  }
  if (s.settings.sharingPaused) out.add(todayOf(s));
  return out;
}

export type CareCounts = { missed: number; help: number; changes: number | null };

/**
 * CC-303 criterion 2: plain counts Guardian can already see, over the check's 3 months. Days Elder wasn't sharing aren't
 * counted, and neither are her resting or away days (CC-129). The changes line shows only while Elder has Guardian on
 * her change-notes list (CC-258); otherwise it's left out. Settled changes still count: they were noticed.
 */
export function careCounts(s: State, c: CareCheck): CareCounts {
  const off = notSharingDays(s);
  const counted = (date: string) => date >= c.from && date <= c.to && !off.has(date);
  const missed = daysBetween(c.from, c.to).filter((d) => counted(d) && !quietFor(s, d) && !checkedInOn(s, d)).length;
  const help = s.help.filter((r) => r.status !== "cancelled" && counted(ymd(new Date(r.at))) && canSeeHelp(s, GUARDIAN, r)).length;
  const changes = canSeeChanges(s, GUARDIAN) ? (s.changeNotes ?? []).filter((n) => !n.nothingNew && counted(n.date)).length : null;
  return { missed, help, changes };
}

/** The count lines Guardian sees, or none when there's nothing to count. */
export function countLines(n: CareCounts): [string, string][] {
  if (!n.missed && !n.help && !n.changes) return [];
  return [MISSED_LINE(n.missed), HELP_LINE(n.help), ...(n.changes === null ? [] : [CHANGES_LINE(n.changes)])];
}

/* ---------------- CC-304: the three questions ---------------- */

/** CC-304: the people Elder can pick to see her answers: Guardian and active family. Never a paid caregiver. */
export const answerCandidates = (s: State) => s.members.filter((m) => m.status === "active" && !m.textOnly && (m.role === "guardian" || m.role === "family"));

/** Who sees Elder's answers: the people she picked, Guardian only until she chooses. */
export function answersPeople(s: State) {
  const ok = new Set(answerCandidates(s).map((m) => m.id));
  return (s.settings.careCheckAnswersTo ?? [GUARDIAN]).filter((id) => ok.has(id));
}

/** CC-304 criterion 2: only Elder picks who sees her answers. Audited. */
export function setAnswersTo(s: State, by: string, ids: string[]) {
  if (by !== ELDER) { audit(s, by, "denied", "change who sees Elder's 3-month check answers"); return false; }
  const ok = new Set(answerCandidates(s).map((m) => m.id));
  s.settings = { ...s.settings, careCheckAnswersTo: [...new Set(ids)].filter((id) => ok.has(id)) };
  audit(s, by, "updated", "who sees her 3-month check answers");
  return true;
}

/**
 * Who reads an answer. Everyone reads their own. Elder's go to the people she picked (CC-304 criterion 2). Anyone
 * else's go to Guardian, who runs the check, and to Elder, since they're about her. A paid caregiver reads none.
 */
export function canSeeAnswer(s: State, viewer: string, a: CareCheckAnswer) {
  if (!can(s, viewer, "read", "careCheck")) return false;
  if (viewer === a.by) return true;
  if (a.by === ELDER) return answersPeople(s).includes(viewer);
  return viewer === ELDER || viewer === GUARDIAN;
}

/** Whether this person is asked the questions in a check. */
export const isAsked = (s: State, id: string) => askedPeople(s).some((m) => m.id === id);

/**
 * CC-304: one answer. An empty answer clears it, as if the question was skipped, and a skipped question shows nothing.
 * Only the people asked; never a paid caregiver. Audited, without the answer.
 */
export function answerCareCheck(s: State, by: string, id: string, question: CareQuestion, text: string) {
  const c = find(s, id);
  if (!c || c.doneAt || !QUESTIONS.some((q) => q.key === question)) return false;
  if (!isAsked(s, by)) { audit(s, by, "denied", "answer the 3-month check"); return false; }
  const t = text.trim();
  if (t.length > ANSWER_MAX) return false;
  c.answers = c.answers.filter((a) => !(a.by === by && a.question === question));
  if (t) c.answers.push({ by, question, text: t, at: iso(s) });
  audit(s, by, "updated", "an answer in the 3-month check");
  return true;
}

export type AnswerGroup = { by: string; name: string; answers: { question: CareQuestion; text: string }[] };

/** CC-304 criteria 1, 3 and 4: the answers this person may read, Elder's first, then each person's with their name. */
export function answersFor(s: State, viewer: string, c: CareCheck): AnswerGroup[] {
  const seen = c.answers.filter((a) => canSeeAnswer(s, viewer, a));
  const people = [...new Set(seen.map((a) => a.by))].sort((a, b) => (a === ELDER ? -1 : b === ELDER ? 1 : a === GUARDIAN ? -1 : b === GUARDIAN ? 1 : a.localeCompare(b)));
  return people.map((by) => ({
    by,
    name: by === viewer ? "You" : nameOf(s, by),
    answers: QUESTIONS.map((q) => seen.find((a) => a.by === by && a.question === q.key)).filter((a): a is CareCheckAnswer => !!a).map((a) => ({ question: a.question, text: a.text })),
  }));
}

/** This person's own answers, by question. */
export const myAnswers = (c: CareCheck, me: string) => Object.fromEntries(c.answers.filter((a) => a.by === me).map((a) => [a.question, a.text])) as Partial<Record<CareQuestion, string>>;

/** The check this person is asked about, while it's open and they've been asked. */
export function checkToAnswer(s: State, me: string): CareCheck | undefined {
  const c = currentCheck(s);
  return c && c.remindedAt && isAsked(s, me) ? c : undefined;
}

/* ---------------- CC-305: next steps ---------------- */

export type StepInput = { text: string; to: CareCheckStep["to"]; owner?: string; date?: string; options?: string[] };

/** The people a care task can go to: anyone active in the circle (a paid caregiver sees it during shifts). */
export const stepOwners = (s: State) => s.members.filter((m) => m.status === "active");

/** Why a step can't be saved, in plain words, or null. */
export function stepProblem(s: State, input: StepInput): string | null {
  const t = input.text.trim();
  if (!t) return "Write the step.";
  if (t.length > STEP_MAX) return `Keep the step to ${STEP_MAX} characters.`;
  if (input.to === "task") {
    if (!input.owner || !stepOwners(s).some((m) => m.id === input.owner)) return "Pick who will do it.";
    if (!input.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date < todayOf(s)) return "Pick a day, today or later.";
  }
  if (input.to === "decision") return decisionProblem({ question: t, options: input.options ?? [] });
  return null;
}

/** First names, with paid caregivers marked "during shifts", since they'd see it only on shift. */
function withShifts(s: State, ids: string[]) {
  return ids.map((id) => {
    const m = s.members.find((x) => x.id === id);
    return m?.role === "pro" ? `${m.short} during shifts` : nameOf(s, id);
  });
}

/** CC-305 criterion 4: who will be able to see the step where it goes, named before it saves. */
export function whoSeesStep(s: State, to: CareCheckStep["to"]): string[] {
  if (to === "task") return whoSeesTasks(s);
  if (to === "decision") return withShifts(s, [ELDER, GUARDIAN, ...decisionsPeople(s)]);
  // The visit question list (CC-217): whoever can see it now, and paid caregivers during shifts unless sharing is
  // paused. Elder can still hide an item so only she and Guardian see it.
  const ids = s.members
    .filter((m) => m.status === "active" && (m.role === "pro" ? !s.settings.sharingPaused : questions.canSeeQuestions(s, m.id)))
    .map((m) => m.id);
  return withShifts(s, ids);
}

/** The sentence shown before a step saves. */
export function whoSeesLine(s: State, to: CareCheckStep["to"]) {
  const who = list(whoSeesStep(s, to));
  if (to === "visit") return `It goes on the next visit's question list, which ${who} can see.`;
  if (to === "task") return `It becomes a care task, which ${who} can see.`;
  return `It opens a family decision, with Elder asked first. ${who} can see it.`;
}

/**
 * CC-305: Guardian adds a next step. Next visit puts it on the shared question list (CC-217), or waits for the next
 * visit booked (CC-247); Care task makes it that person's task on that day; Decide together opens a family decision
 * with the step as its question (CC-297). Only Guardian. Audited.
 */
export function addStep(s: State, by: string, id: string, input: StepInput): CareCheckStep | null {
  const c = find(s, id);
  if (by !== GUARDIAN) { audit(s, by, "denied", "add a next step from the 3-month check"); return null; }
  if (!c || c.doneAt || !allowed(s, by, "respond", "careCheck") || stepProblem(s, input)) return null;
  const text = input.text.trim();
  const step: CareCheckStep = { id: uid("ccs"), text, to: input.to, by, at: iso(s) };
  if (input.to === "visit") {
    const appt = nextVisitFor(s, by);
    if (appt) {
      if (!questions.addQuestion(s, by, appt.id, text)) return null;
      step.apptId = appt.id;
    } else {
      if (!questions.canSeeQuestions(s, by)) return null;
      const q: VisitQuestion = { id: uid("q"), by, at: iso(s), text };
      s.waitingQuestions = [...(s.waitingQuestions ?? []), q];
      audit(s, by, "created", "a question waiting for the next visit");
    }
  } else if (input.to === "task") {
    const owner = input.owner!;
    const task: CareTask = { id: uid("t"), title: text, icon: "heart", time: STEP_TIME, recurrence: "once", date: input.date!, assignee: owner === ELDER ? "elder" : owner };
    s.tasks.push(task);
    Object.assign(step, { owner, date: input.date, taskId: task.id });
    const p = personaOf(owner);
    if (p && owner !== GUARDIAN) pushAlert(s, { key: `carecheck-task-${task.id}`, to: [p], severity: "info", title: "You have a new task in Circle Care", detail: `From Elder's 3-month check: ${text}, ${fmtShortDay(input.date!)}.`, link: p === "elder" ? "/app/elder" : `/app/${p}` });
  } else {
    const d = postDecision(s, by, { question: text, options: input.options ?? [] });
    if (!d) return null;
    step.decisionId = d.id;
  }
  c.steps.push(step);
  audit(s, by, "created", "a next step from the 3-month check");
  return step;
}

/** Where a saved step went, in a line. */
export function stepLine(s: State, st: CareCheckStep) {
  if (st.to === "visit") {
    const appt = st.apptId ? s.appointments.find((a) => a.id === st.apptId) : undefined;
    return appt ? `On the question list for ${appt.title}, ${fmtShortDay(appt.date)}` : "Waiting for the next visit to be booked";
  }
  if (st.to === "task") return `Care task for ${st.owner === GUARDIAN ? "you" : nameOf(s, st.owner!)}, ${fmtShortDay(st.date!)}`;
  return "A family decision, Elder asked first";
}

/* ---------------- CC-303 criterion 4: the demo ---------------- */

const DEMO_HELP = "help-demo-cc-";
const DEMO_QUIET = "qd-demo-cc-";
const DEMO_APPT = "appt-demo-cc-";

/**
 * CC-303 criterion 4: the presenter moves the clock 90 days ahead, over dummy data for those 3 months: Elder checked
 * in most days and missed 4, rested one day, and paused sharing for two (a check-in missed then isn't counted); five
 * help requests, one posted while she wasn't sharing; three changes noticed. The check falls due on the new day, and
 * a dummy check-up is booked for the visit list. Every record is marked as demo or named as dummy.
 */
export function loadCareCheckDemo(s: State) {
  s.careChecks = checksOf(s).filter((c) => !c.demo);
  s.help = s.help.filter((r) => !r.id.startsWith(DEMO_HELP));
  s.changeNotes = (s.changeNotes ?? []).filter((n) => !n.demo);
  s.quietDays = (s.quietDays ?? []).filter((q) => !q.id.startsWith(DEMO_QUIET));
  s.appointments = s.appointments.filter((a) => !a.id.startsWith(DEMO_APPT));
  const start = todayOf(s);
  const day = (n: number) => plusDays(start, n);
  const stamp = (n: number, time: string) => atTime(day(n), time).toISOString();
  // Three months of check-ins from today on. Four missed, a resting day, and two days while sharing was paused.
  const missed = new Set([11, 34, 58, 77]);
  const resting = 46;
  const paused = [62, 63];
  const have = new Set(s.checkins.map((c) => c.date));
  const checkins: Checkin[] = [];
  for (let n = 0; n < CYCLE_DAYS; n++) {
    if (missed.has(n) || n === resting || n === paused[1] || have.has(day(n))) continue;
    checkins.push({ date: day(n), at: stamp(n, `08:${String(20 + (n % 30)).padStart(2, "0")}`), mood: ["😊", "🙂", "😌"][n % 3] });
  }
  s.checkins = [...s.checkins, ...checkins].sort((a, b) => a.at.localeCompare(b.at));
  const quiet: QuietDay = { id: `${DEMO_QUIET}${resting}`, kind: "resting", from: day(resting), until: day(resting), by: ELDER, at: stamp(resting, "07:40"), endedAt: stamp(resting + 1, "07:30") };
  s.quietDays = [...s.quietDays, quiet];
  s.sharingPauses = [...(s.sharingPauses ?? []), { from: stamp(paused[0], "19:00"), to: stamp(paused[1], "20:00") }];
  const req = (n: number, kind: HelpRequest["kind"], note: string, by: string): HelpRequest => ({
    id: `${DEMO_HELP}${n}`, kind, note, date: day(n + 2), time: "10:00", audience: [FAMILY], by, at: stamp(n, "09:15"),
    status: "done", claimedBy: FAMILY, claimedAt: stamp(n, "11:00"), doneBy: FAMILY, closedAt: stamp(n + 2, "12:00"), rev: 2,
    history: [{ at: stamp(n, "09:15"), by, change: "Posted" }],
  });
  s.help.push(
    req(9, "ride", "A ride to the eye doctor.", GUARDIAN),
    req(27, "groceries", "Groceries for the week.", GUARDIAN),
    req(44, "company", "Sit with Elder on Saturday afternoon.", GUARDIAN),
    req(63, "groceries", "Milk and bread.", ELDER),
    req(71, "ride", "A ride to church.", ELDER),
  );
  const note = (n: number, by: string, areas: ChangeNote["areas"], text: string, extra: Partial<ChangeNote> = {}): ChangeNote => ({
    id: uid("chg"), by, at: stamp(n, by === CAREGIVER ? "13:55" : "17:10"), date: day(n), areas, ...(text ? { note: text } : {}), demo: true, ...extra,
  });
  s.changeNotes = [
    ...s.changeNotes,
    note(5, CAREGIVER, [], "", { nothingNew: true }),
    note(16, CAREGIVER, ["eating"], "Left half of her lunch."),
    note(38, FAMILY, ["sleeping"], "Said she's been up very early."),
    note(52, CAREGIVER, [], "", { nothingNew: true }),
    note(66, CAREGIVER, ["mood"], "Quieter than usual.", { settledAt: stamp(68, "18:30"), settledBy: GUARDIAN, settledWhy: "She missed her garden club. Back to herself." }),
  ];
  const appt: Appointment = {
    id: `${DEMO_APPT}${start}`, date: day(CYCLE_DAYS + 12), time: "10:30", durationMin: 45, kind: "doctor", title: "Check-up (demo)",
    provider: "Dr. Rivera Clinic (dummy profile)", location: "Demo clinic", medIds: [], status: "scheduled", createdBy: GUARDIAN,
  };
  s.appointments.push(appt);
  // The checks count from today, and the clock moves 90 days on, out of Guardian's quiet hours if it lands in them.
  s.careCheckStart = start;
  s.clockOffsetMin += CYCLE_DAYS * 1440;
  const q = s.settings.quietHours;
  const min = minutesOfDay(clock(s));
  if (inQuietHours(q, min)) s.clockOffsetMin += ((toMin(q.end) - min + 1440) % 1440) + 1;
  s.demoScenario = "care-check";
  audit(s, GUARDIAN, "created", "the 3-Month Care Check demo scenario (dummy profiles)");
  return true;
}
