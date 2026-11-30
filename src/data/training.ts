import type { State, CareTask, VisitQuestion } from "./types";
import { audit, allowed } from "./store";
import { can } from "./policy";
import { clock, member, nameOf, todayOf } from "./selectors";
import { uid } from "../lib/time";
import { ELDER, GUARDIAN } from "./demo";
import * as questions from "./visitQuestions";
import { nextVisit } from "./asNeeded";

// Sprint 32: training on a care task (CC-282 – CC-284). Anyone who does Elder's care can say "I'd like training on
// this". The next doctor visit's question list gets "Can someone show us how to do this?" with the task's name, seen
// by Elder, Guardian and whoever asked, unless Elder shares it. Once someone has been shown, Guardian records it and the
// flag clears. Guardian can also put the steps the care team showed on the task itself, with one https link. Those steps
// are health information: only people who can see the task see them, and Circle Care doesn't check them.

export const TRAINING_Q = "Can someone show us how to do this?";
export const HOWTO_MAX = 2000;
export const LINK_ERROR = "Links need to start with https://";
export const LINK_NOTE = "Opens in your browser. Circle Care doesn't check outside pages.";
export const HOWTO_HINT_INTRO =
  "Everyone who can see this task sees these steps. Medicine names and doses are safer on Elder's medicine list, where her sharing choices decide who sees them.";

/** CC-282 criterion 2, with whoever added the steps named. */
export const howToDisclaimer = (name: string) =>
  `${name} added these steps. Circle Care doesn't check them. If anything is unclear, ask ${name} or Elder's care team before you start.`;

/** The question for one task. It names the task only, never Elder's health. */
export const trainingText = (t: Pick<CareTask, "title">) => `${TRAINING_Q} Task: ${t.title}`;

/** Seeing a task, its how-to and its training record needs the same access as the task list. */
export const canSeeTask = (s: State, viewerId: string) => can(s, viewerId, "read", "tasks");

const taskOf = (s: State, id: string) => s.tasks.find((t) => t.id === id);

/** One task as one viewer sees it, or nothing if their role can't see tasks right now (Caregiver off shift, for one). */
export function taskView(s: State, viewerId: string, taskId: string) {
  const t = taskOf(s, taskId);
  if (!t || !canSeeTask(s, viewerId)) return undefined;
  const flags = t.trainingFlags ?? [];
  return {
    task: t,
    howTo: t.howTo,
    shown: [...(t.shownHow ?? [])].sort((a, b) => b.date.localeCompare(a.date)),
    flagged: flags.some((f) => f.by === viewerId),
    // Who asked is part of the training question, so only Elder, Guardian and the people who asked see the list.
    flaggedBy: viewerId === ELDER || viewerId === GUARDIAN ? flags.map((f) => f.by) : flags.filter((f) => f.by === viewerId).map((f) => f.by),
  };
}

/** People who can ask for training: anyone who can see the task, other than Elder. */
export const canFlag = (s: State, by: string) => by !== ELDER && canSeeTask(s, by);

/** Every item for this task on a list, so a later flag or a record finds the same question. */
function trainingItems(s: State, taskId: string): VisitQuestion[] {
  const today = todayOf(s);
  const lists = s.appointments.filter((a) => a.status === "scheduled" && a.date >= today && a.questions).flatMap((a) => a.questions!);
  return [...lists, ...(s.waitingQuestions ?? [])].filter((q) => q.taskId === taskId);
}

export type FlagResult = { ok: false } | { ok: true; apptId?: string; waiting?: boolean };

/**
 * CC-283: "I'd like training on this". One flag per person. The question goes on the next doctor visit's list for
 * Guardian to keep or remove; a second person's flag joins the same question. With no visit booked it waits and joins
 * the next one added (the CC-247 waiting list).
 */
export function flagTraining(s: State, by: string, taskId: string): FlagResult {
  const t = taskOf(s, taskId);
  if (!t || !canFlag(s, by)) { audit(s, by, "denied", "ask for training on a care task"); return { ok: false }; }
  if ((t.trainingFlags ?? []).some((f) => f.by === by)) return { ok: false };
  const now = clock(s).toISOString();
  t.trainingFlags = [...(t.trainingFlags ?? []), { by, at: now }];
  audit(s, by, "created", "a training request on a care task");
  const q: VisitQuestion = { id: uid("q"), by, at: now, text: trainingText(t), taskId: t.id, askedBy: [by] };
  // The question goes on the list Guardian keeps, so look for the visit as she would.
  const appt = nextVisit(s, GUARDIAN);
  if (appt) {
    questions.addTraining(appt, q);
    return { ok: true, apptId: appt.id };
  }
  const waiting = (s.waitingQuestions ?? []).find((x) => x.taskId === t.id);
  if (waiting) waiting.askedBy = [...new Set([...(waiting.askedBy ?? []), by])];
  else s.waitingQuestions = [...(s.waitingQuestions ?? []), q];
  return { ok: true, waiting: true };
}

/** Takes a flag back before anyone has shown them. */
export function unflagTraining(s: State, by: string, taskId: string) {
  const t = taskOf(s, taskId);
  if (!t || !(t.trainingFlags ?? []).some((f) => f.by === by)) return false;
  clearFlag(s, t, by);
  audit(s, by, "removed", "a training request on a care task");
  return true;
}

function clearFlag(s: State, t: CareTask, personId: string) {
  t.trainingFlags = (t.trainingFlags ?? []).filter((f) => f.by !== personId);
  for (const q of trainingItems(s, t.id)) q.askedBy = (q.askedBy ?? []).filter((id) => id !== personId);
  // A question nobody is still asking leaves the list.
  for (const a of s.appointments) if (a.questions) a.questions = a.questions.filter((q) => q.taskId !== t.id || (q.askedBy ?? []).length > 0);
  s.waitingQuestions = (s.waitingQuestions ?? []).filter((q) => q.taskId !== t.id || (q.askedBy ?? []).length > 0);
}

/** People Guardian can record as shown how: anyone in the circle who can see tasks, other than Elder. */
export function trainees(s: State) {
  return s.members.filter((m) => m.status === "active" && m.id !== ELDER && can({ ...s, settings: { ...s.settings, sharingPaused: false } }, m.id, "read", "tasks"));
}

/**
 * CC-284: Guardian records "Shown how: Caregiver, Dec 3". That person's flag clears. Only Guardian; others can read the record but
 * not change it, and a try is audited. Recording the same person again updates their date.
 */
export function recordShown(s: State, by: string, taskId: string, personId: string, date: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", "record training on a care task"); return false; }
  const t = taskOf(s, taskId);
  if (!t || !allowed(s, by, "write", "tasks")) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayOf(s)) return false;
  if (!member(s, personId) || personId === ELDER) return false;
  const now = clock(s).toISOString();
  const list = t.shownHow ?? [];
  const had = list.find((x) => x.personId === personId);
  if (had) Object.assign(had, { date, by, updatedAt: now });
  else t.shownHow = [...list, { personId, date, by, at: now }];
  clearFlag(s, t, personId);
  audit(s, by, had ? "updated" : "created", `a training record (${nameOf(s, personId)} shown how)`);
  return true;
}

/** Takes a record off, if it was made by mistake. Only Guardian. */
export function removeShown(s: State, by: string, taskId: string, personId: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", "remove a training record"); return false; }
  const t = taskOf(s, taskId);
  if (!t || !(t.shownHow ?? []).some((x) => x.personId === personId) || !allowed(s, by, "write", "tasks")) return false;
  t.shownHow = (t.shownHow ?? []).filter((x) => x.personId !== personId);
  audit(s, by, "removed", "a training record");
  return true;
}

/** CC-282 criterion 3: a link must start with https:// and be a real web address. Returns the error, or null. */
export function linkProblem(link: string) {
  const l = link.trim();
  if (!l) return null;
  if (!/^https:\/\//i.test(l)) return LINK_ERROR;
  try {
    const u = new URL(l);
    if (u.protocol !== "https:" || !u.hostname.includes(".")) return LINK_ERROR;
  } catch {
    return LINK_ERROR;
  }
  return null;
}

export type HowToResult = { ok: true } | { ok: false; error: string };

/** CC-282: Guardian adds or changes the steps on a task, with at most one https link. Audited. */
export function saveHowTo(s: State, by: string, taskId: string, input: { text: string; link?: string }): HowToResult {
  if (by !== GUARDIAN) { audit(s, by, "denied", "add steps to a care task"); return { ok: false, error: "Only Guardian can add steps." }; }
  const t = taskOf(s, taskId);
  if (!t || !allowed(s, by, "write", "tasks")) return { ok: false, error: "This task isn't there anymore." };
  const text = input.text.trim();
  if (!text) return { ok: false, error: "Write the steps first." };
  if (text.length > HOWTO_MAX) return { ok: false, error: `Keep the steps to ${HOWTO_MAX} characters.` };
  const link = (input.link ?? "").trim();
  const bad = linkProblem(link);
  if (bad) return { ok: false, error: bad };
  const now = clock(s).toISOString();
  const had = !!t.howTo;
  t.howTo = had ? { ...t.howTo!, text, link: link || undefined, by, updatedAt: now } : { text, link: link || undefined, by, at: now };
  audit(s, by, had ? "updated" : "created", "the steps on a care task");
  return { ok: true };
}

/** Guardian takes the steps off a task. */
export function removeHowTo(s: State, by: string, taskId: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", "remove the steps on a care task"); return false; }
  const t = taskOf(s, taskId);
  if (!t?.howTo || !allowed(s, by, "write", "tasks")) return false;
  t.howTo = undefined;
  audit(s, by, "removed", "the steps on a care task");
  return true;
}

/** Who asked, for "Asked by Caregiver and Family member". */
export function askedByLine(s: State, q: VisitQuestion) {
  const names = (q.askedBy ?? []).map((id) => nameOf(s, id));
  if (!names.length) return "";
  return `Asked by ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`}`;
}
