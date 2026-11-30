import type { State, CareTask, FamilyDecision, Persona } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, nameOf, personaOf, todayOf } from "./selectors";
import { fmtShortDay, uid, ymd } from "../lib/time";
import { ELDER, GUARDIAN } from "./demo";

// Sprint 34: family decisions (CC-297 – CC-299). Sarah posts a question about Maggie with 2 or 3 options. Maggie is
// asked first, with large buttons, read aloud. The people she has added in her Privacy Center see it once she has
// answered, or after 3 days. Her view stays at the top; everyone else's pick shows with their name, never as a
// count. Sarah marks it decided with a short why, and follow-ups become their owner's care tasks. Maggie can reopen
// it in one tap. It's a family note, not a legal or medical record.

export const QUESTION_MAX = 200;
export const OPTION_MAX = 120;
export const WHY_MAX = 280;
export const FOLLOW_UP_MAX = 200;
/** CC-298 criterion 2: how long Maggie has to give her view before Sarah can decide without it. */
export const MAGGIE_FIRST_DAYS = 3;
export const NOT_SURE = "not-sure";
export const IN_PERSON = "in-person";
/** CC-297 criterion 3: the lock-screen title. Nothing about the question. */
export const DECISION_TITLE = "Circle Care: a family decision needs your view";
/** CC-299 criterion 4. */
export const RECORD_NOTE = "A family note, not a legal or medical record.";
export const WITHOUT_MAGGIE = "Decided without Maggie's view";
export const OPTIONS_PROBLEM = "Add 2 or 3 options.";
const STEP_TIME = "10:00";
const DAY_MS = 86400000;

const decisionsOf = (s: State) => s.decisions ?? [];
const iso = (s: State) => clock(s).toISOString();
const find = (s: State, id: string) => decisionsOf(s).find((d) => d.id === id);

/** CC-297: the people Maggie can add: active family members and paid caregivers. Sarah always sees decisions. */
export const decisionCandidates = (s: State) => s.members.filter((m) => m.status === "active" && (m.role === "family" || m.role === "pro"));

/** The people Maggie has added, still in the circle. */
export const decisionsPeople = (s: State) => {
  const ok = new Set(decisionCandidates(s).map((m) => m.id));
  return (s.settings.decisionsTo ?? []).filter((id) => ok.has(id));
};

/** CC-297 criterion 1: who sees family decisions is Maggie's to choose. Only Maggie; audited. */
export function setDecisionsTo(s: State, by: string, ids: string[]) {
  if (by !== ELDER) { audit(s, by, "denied", "change who sees family decisions"); return false; }
  const ok = new Set(decisionCandidates(s).map((m) => m.id));
  s.settings = { ...s.settings, decisionsTo: [...new Set(ids)].filter((id) => ok.has(id)) };
  audit(s, by, "updated", "who sees family decisions");
  return true;
}

/** Whether this person can see family decisions at all: Maggie, Sarah, and those Maggie added (a caregiver on shift). */
export const canSeeDecisions = (s: State, id: string) => can(s, id, "read", "decisions");

/** Maggie and Sarah see a decision from the start; the others once Maggie has answered, or after 3 days. */
export function canSeeDecision(s: State, id: string, d: FamilyDecision) {
  if (!canSeeDecisions(s, id)) return false;
  return id === ELDER || id === GUARDIAN || !!d.othersToldAt;
}

export type DecisionInput = { question: string; options: string[] };

/** Why a decision can't be posted, in plain words, or null. CC-297 criterion 4: 2 or 3 options. */
export function decisionProblem(input: DecisionInput): string | null {
  const q = input.question.trim();
  if (!q) return "Write the question.";
  if (q.length > QUESTION_MAX) return `Keep the question to ${QUESTION_MAX} characters.`;
  const opts = input.options.map((o) => o.trim());
  if (opts.some((o) => !o) || opts.length < 2 || opts.length > 3) return OPTIONS_PROBLEM;
  if (opts.some((o) => o.length > OPTION_MAX)) return `Keep each option to ${OPTION_MAX} characters.`;
  if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) return "Make each option different.";
  return null;
}

function history(s: State, d: FamilyDecision, by: string, change: string) {
  d.history.push({ at: iso(s), by, change });
}

/** The people besides Maggie and Sarah who are told about a decision. */
function others(s: State): Persona[] {
  const out = new Set<Persona>();
  for (const id of decisionsPeople(s)) {
    const p = personaOf(id);
    if (p && p !== "elder" && p !== "guardian") out.add(p);
  }
  return [...out];
}

/** CC-298: once Maggie has answered, or after 3 days, the others she added see it. The alert names nothing. */
function tellOthers(s: State, d: FamilyDecision) {
  d.othersToldAt = iso(s);
  const to = others(s);
  if (to.length) pushAlert(s, { key: `decision-others-${d.id}`, to, severity: "info", title: DECISION_TITLE, detail: "Sarah asked the family for views on a decision.", link: "/app/family-decisions" });
}

/** CC-297: Sarah posts a decision. Only Sarah; 2 or 3 options. Maggie is asked first. Audited. */
export function postDecision(s: State, by: string, input: DecisionInput): FamilyDecision | null {
  if (by !== GUARDIAN) { audit(s, by, "denied", "post a family decision"); return null; }
  if (!allowed(s, by, "write", "decisions")) return null;
  if (decisionProblem(input)) return null;
  const d: FamilyDecision = {
    id: uid("dec"), question: input.question.trim(), options: input.options.map((text) => ({ id: uid("opt"), text: text.trim() })),
    by, at: iso(s), status: "open", picks: [], history: [],
  };
  history(s, d, by, "Posted");
  s.decisions = [...decisionsOf(s), d];
  audit(s, by, "created", "a family decision");
  // Criteria 2 and 3: Maggie first, with the generic lock-screen title.
  pushAlert(s, { key: `decision-ask-${d.id}`, to: ["elder"], severity: "info", title: DECISION_TITLE, detail: `Sarah would like your view: ${d.question}`, link: "/app/elder/family-decisions" });
  return d;
}

/** CC-298: Maggie's view, as everyone reads it. */
export function maggieLine(d: FamilyDecision) {
  if (!d.maggie) return "Maggie hasn't said yet";
  if (d.maggie.answer === NOT_SURE) return "Not sure yet";
  if (d.maggie.answer === IN_PERSON) return "Talk to me in person";
  return d.options.find((o) => o.id === d.maggie!.answer)?.text ?? "Maggie hasn't said yet";
}

/** CC-298 criteria 1 and 3: Maggie gives her view: an option, Not sure yet, or Talk to me in person. Only Maggie. */
export function answerDecision(s: State, by: string, id: string, answer: string) {
  const d = find(s, id);
  if (by !== ELDER) { audit(s, by, "denied", "give Maggie's view on a family decision"); return false; }
  if (!d || d.status !== "open") return false;
  if (answer !== NOT_SURE && answer !== IN_PERSON && !d.options.some((o) => o.id === answer)) return false;
  d.maggie = { answer, at: iso(s) };
  history(s, d, by, `Maggie: ${maggieLine(d)}`);
  audit(s, by, "updated", "her view on a family decision");
  const a = s.alerts.find((x) => x.key === `decision-ask-${d.id}`);
  if (a && !a.read.includes("elder")) a.read.push("elder");
  pushAlert(s, { key: `decision-maggie-${d.id}-${d.maggie.at}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `Maggie gave her view on “${d.question}”.`, link: "/app/guardian/family-decisions" });
  if (!d.othersToldAt) tellOthers(s, d);
  return true;
}

/** CC-298 criterion 4: anyone else who can see it picks an option. One pick each; a new pick replaces the old. */
export function pickOption(s: State, by: string, id: string, optionId: string) {
  const d = find(s, id);
  if (!d || by === ELDER) return false;
  if (!canSeeDecision(s, by, d) || !allowed(s, by, "respond", "decisions")) { if (!canSeeDecisions(s, by)) audit(s, by, "denied", "pick on a family decision"); return false; }
  if (d.status !== "open" || !d.options.some((o) => o.id === optionId)) return false;
  d.picks = [...d.picks.filter((p) => p.by !== by), { by, optionId, at: iso(s) }];
  audit(s, by, "updated", "a pick on a family decision");
  return true;
}

/** Each pick, with the name of who picked it. Never a count, percentage or "winning" label. */
export const picksOf = (s: State, d: FamilyDecision) =>
  d.picks.map((p) => ({ by: p.by, name: nameOf(s, p.by), option: d.options.find((o) => o.id === p.optionId)?.text ?? "" }));

/** When Sarah can mark it decided without Maggie's view. */
export const maggieDeadline = (d: FamilyDecision) => new Date(new Date(d.at).getTime() + MAGGIE_FIRST_DAYS * DAY_MS);

/** CC-298 criterion 2: Maggie hasn't answered and 3 days haven't passed. */
export const waitingForMaggie = (s: State, d: FamilyDecision) => !d.maggie && clock(s).getTime() < maggieDeadline(d).getTime();

export type FollowUpInput = { text: string; owner: string; date: string };
export type DecideInput = { optionId: string; why: string; followUps?: FollowUpInput[] };

/** The people a follow-up can go to: those who can see the decision (CC-299 criterion 2). */
export const followUpOwners = (s: State, d: FamilyDecision) => s.members.filter((m) => m.status === "active" && canSeeDecision(s, m.id, d));

/** Why a decision can't be marked decided, in plain words, or null. */
export function decideProblem(s: State, d: FamilyDecision, input: DecideInput): string | null {
  if (d.status !== "open") return "This decision is already decided.";
  if (waitingForMaggie(s, d)) return `Give Maggie a chance to say first. You can decide without her view from ${fmtShortDay(ymd(maggieDeadline(d)))}.`;
  if (!d.options.some((o) => o.id === input.optionId)) return "Pick what was decided.";
  const why = input.why.trim();
  if (!why) return "Add a short why.";
  if (why.length > WHY_MAX) return `Keep the why to ${WHY_MAX} characters.`;
  const owners = new Set(followUpOwners(s, d).map((m) => m.id));
  for (const f of input.followUps ?? []) {
    if (!f.text.trim() || f.text.trim().length > FOLLOW_UP_MAX) return `Write each follow-up in up to ${FOLLOW_UP_MAX} characters.`;
    if (!owners.has(f.owner)) return "A follow-up can only go to someone who can see this decision.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || f.date < todayOf(s)) return "Pick a date for each follow-up, today or later.";
  }
  return null;
}

/** CC-299 criterion 2: the people who'll see a follow-up task, named before it saves. */
export function whoSeesTasks(s: State) {
  return s.members
    .filter((m) => m.status === "active" && m.role !== "pro" && can(s, m.id, "read", "tasks"))
    .map((m) => m.short)
    .concat(s.members.filter((m) => m.status === "active" && m.role === "pro").map((m) => `${m.short} during shifts`));
}

/**
 * CC-298, CC-299: Sarah marks it decided. Within 3 days she needs Maggie's view first; after that the record says it
 * was decided without it, and Maggie is told what was decided either way. Follow-ups become care tasks. Audited.
 */
export function decide(s: State, by: string, id: string, input: DecideInput) {
  const d = find(s, id);
  if (by !== GUARDIAN) { audit(s, by, "denied", "mark a family decision decided"); return false; }
  if (!d || !allowed(s, by, "write", "decisions") || decideProblem(s, d, input)) return false;
  const now = iso(s);
  const withoutMaggie = !d.maggie;
  const option = d.options.find((o) => o.id === input.optionId)!;
  d.status = "decided";
  d.decided = { optionId: option.id, at: now, by, why: input.why.trim(), maggieView: withoutMaggie ? WITHOUT_MAGGIE : maggieLine(d), ...(withoutMaggie ? { withoutMaggie } : {}) };
  history(s, d, by, `Decided: ${option.text}`);
  for (const f of input.followUps ?? []) {
    const task: CareTask = { id: uid("t"), title: f.text.trim(), icon: "heart", time: STEP_TIME, recurrence: "once", date: f.date, assignee: f.owner === ELDER ? "elder" : f.owner, decisionId: d.id };
    s.tasks.push(task);
    d.followUps = [...(d.followUps ?? []), { taskId: task.id, owner: f.owner, date: f.date, text: task.title, by, at: now }];
    const p = personaOf(f.owner);
    if (p && f.owner !== GUARDIAN) pushAlert(s, { key: `decision-task-${task.id}`, to: [p], severity: "info", title: "You have a new task in Circle Care", detail: `From a family decision: ${task.title}, ${fmtShortDay(f.date)}.`, link: p === "elder" ? "/app/elder" : `/app/${p}` });
  }
  audit(s, by, "updated", "a family decision (decided)");
  // Criterion 5: Maggie is told what was decided.
  pushAlert(s, { key: `decision-done-${d.id}-${now}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `The family decided “${option.text}” for “${d.question}”. You can reopen it if you'd like to talk again.`, link: "/app/elder/family-decisions" });
  return true;
}

/** CC-299 criterion 3: Maggie reopens a decision in one tap, and Sarah is told. Only Maggie. */
export function reopenDecision(s: State, by: string, id: string) {
  const d = find(s, id);
  if (by !== ELDER) { audit(s, by, "denied", "reopen a family decision"); return false; }
  if (!d || d.status !== "decided") return false;
  d.status = "open";
  d.reopenedAt = iso(s);
  d.decided = undefined;
  history(s, d, by, "Reopened by Maggie");
  audit(s, by, "updated", "a family decision (reopened)");
  pushAlert(s, { key: `decision-reopen-${d.id}-${d.reopenedAt}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `Maggie reopened “${d.question}”.`, link: "/app/guardian/family-decisions" });
  return true;
}

/** Runs on every tick: after 3 days without Maggie's view, the others she added are told (CC-298). */
export function runDecisions(s: State) {
  if (!s.decisions?.length) return;
  for (const d of s.decisions) {
    if (d.status === "open" && !d.othersToldAt && !waitingForMaggie(s, d)) tellOthers(s, d);
  }
}

/** The decisions this person can see, open ones first, newest first. */
export function decisionsFor(s: State, viewerId: string) {
  return decisionsOf(s)
    .filter((d) => canSeeDecision(s, viewerId, d))
    .sort((a, b) => (a.status === b.status ? b.at.localeCompare(a.at) : a.status === "open" ? -1 : 1));
}

/** Decisions waiting for Maggie's view, for her home. */
export const waitingOnMaggie = (s: State) => decisionsOf(s).filter((d) => d.status === "open" && !d.maggie);
