import type { JobRepeat, JobRound, Persona, State, StandingJob } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, nameOf, personaOf, todayOf } from "./selectors";
import { fmtShortDay, uid, ymd, addDays } from "../lib/time";

// Sprint 46: Standing jobs (CC-361 – CC-363). Recurring family admin with one standing owner, so Guardian stops doing
// it all herself. Job names only: no money fields, and the title carries the usual no-health-details hint.
// CC-361: Guardian creates a job that repeats weekly, monthly or every 3 months. A family member adopts it, and each
// round shows as their task from its due date. Ticking a round done schedules the next one, once. A job with no owner
// shows "Needs an owner", and Guardian can ask someone to adopt it.
// CC-362: the owner hands a job back ("Needs an owner", one notice to Guardian), or asks someone to cover one round. The
// person who accepts has that round only; the owner keeps the job from the next. Nobody accepted by the day before the
// round: it shows "Needs cover".
// CC-363: Guardian's list of every job with its owner, next due date and state. Overdue first, with "Nudge owner": one
// reminder for the owner, and a second nudge the same day is politely refused.

export const TITLE_MAX = 60;
export const REPEATS: { key: JobRepeat; label: string; every: string }[] = [
  { key: "weekly", label: "Every week", every: "week" },
  { key: "monthly", label: "Every month", every: "month" },
  { key: "quarterly", label: "Every 3 months", every: "3 months" },
];
export const NEEDS_OWNER = "Needs an owner";
export const NEEDS_COVER = "Needs cover";
export const OVERDUE = "Overdue";
export const ON_TRACK = "On track";
export const NUDGE_REFUSED = "You've already nudged them today. You can nudge again tomorrow.";

const iso = (s: State) => clock(s).toISOString();
const dateOk = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(`${d}T12:00:00`).getTime());
const dayAfter = (date: string, n: number) => ymd(addDays(new Date(`${date}T12:00:00`), n));

export const repeatLabel = (r: JobRepeat) => REPEATS.find((x) => x.key === r)?.label ?? "";

/**
 * The next due date after `date`. Months keep the day of the month, clamped to the month's last day, so a job due on
 * Jan 31 is next due Feb 28 (or 29), then Mar 31 again (the first due day is kept as the anchor).
 */
export function nextDue(date: string, repeat: JobRepeat, anchorDay = Number(date.slice(8, 10))): string {
  if (repeat === "weekly") return dayAfter(date, 7);
  const months = repeat === "monthly" ? 1 : 3;
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7)) - 1 + months;
  const year = y + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  const last = new Date(year, month + 1, 0).getDate();
  return ymd(new Date(year, month, Math.min(anchorDay, last), 12));
}

export const liveJobs = (s: State) => (s.standingJobs ?? []).filter((j) => !j.endedAt);
const find = (s: State, id: string) => liveJobs(s).find((j) => j.id === id);
/** The round in hand: the last one, not yet done. */
export const currentRound = (j: StandingJob): JobRound | undefined => { const r = j.rounds[j.rounds.length - 1]; return r && !r.doneAt ? r : undefined; };
/** The last round that was done, for "Done by Family member on Tue, Dec 8". */
export const lastDone = (j: StandingJob) => [...j.rounds].reverse().find((r) => r.doneAt);
/** Who does this round: whoever covers it, or the owner. */
export const doerOf = (j: StandingJob, r?: JobRound) => r?.coverBy ?? j.ownerId;

/** Who can own or cover a job: active Guardians and family members, not text-only ones. */
export const jobPeople = (s: State) => s.members.filter((m) => m.status === "active" && !m.textOnly && (m.role === "guardian" || m.role === "family"));

/* ---------------- CC-361: create, adopt, tick ---------------- */

export type JobInput = { title: string; repeat: JobRepeat; firstDue: string; ownerId?: string };

export function jobProblem(s: State, input: JobInput): string | null {
  const t = input.title.trim();
  if (!t) return "Give the job a short name.";
  if (t.length > TITLE_MAX) return `Keep the name under ${TITLE_MAX} characters.`;
  if (!REPEATS.some((r) => r.key === input.repeat)) return "Pick how often it repeats.";
  if (!dateOk(input.firstDue) || input.firstDue < todayOf(s)) return "Pick today or a day ahead for the first round.";
  if (input.ownerId && !jobPeople(s).some((m) => m.id === input.ownerId)) return "Pick someone in the circle.";
  return null;
}

/** CC-361 AC1, AC3: Guardian creates a standing job. With no owner it shows "Needs an owner". Audited by name only. */
export function createJob(s: State, by: string, input: JobInput): StandingJob | null {
  if (!allowed(s, by, "write", "standingJobs") || jobProblem(s, input)) return null;
  const j: StandingJob = {
    id: uid("job"), title: input.title.trim(), repeat: input.repeat, by, at: iso(s), rounds: [{ due: input.firstDue }],
    ...(input.ownerId ? { ownerId: input.ownerId } : {}),
  };
  s.standingJobs = [...(s.standingJobs ?? []), j];
  audit(s, by, "created", "a standing job");
  if (j.ownerId && j.ownerId !== by) tell(s, j.ownerId, `job-new-${j.id}`, `${nameOf(s, by)} gave you a standing job: ${j.title}, ${repeatLabel(j.repeat).toLowerCase()}. The first round is due ${fmtShortDay(input.firstDue)}.`);
  return j;
}

function tell(s: State, to: string, key: string, detail: string) {
  const p: Persona | undefined = personaOf(to);
  if (p && p !== "elder" && p !== "caregiver") pushAlert(s, { key, to: [p], severity: "info", title: "Update from Circle Care", detail, link: `/app/${p}/jobs` });
}

/** CC-361 AC3: Guardian asks one person to adopt a job that has no owner. */
export function askAdopt(s: State, by: string, id: string, memberId: string) {
  if (!allowed(s, by, "write", "standingJobs")) return false;
  const j = find(s, id);
  if (!j || j.ownerId || !jobPeople(s).some((m) => m.id === memberId) || memberId === by) return false;
  j.adoptAskedTo = memberId;
  audit(s, by, "updated", "a standing job (asked someone to take it on)");
  tell(s, memberId, `job-adopt-${j.id}-${memberId}-${todayOf(s)}`, `${nameOf(s, by)} asks if you'll take on a standing job: ${j.title}.`);
  return true;
}

/** CC-361 AC1: a family member (or Guardian) adopts a job with no owner. Its rounds become their tasks. */
export function adoptJob(s: State, by: string, id: string) {
  if (!allowed(s, by, "respond", "standingJobs")) return false;
  const j = find(s, id);
  if (!j || j.ownerId || !jobPeople(s).some((m) => m.id === by)) return false;
  j.ownerId = by;
  delete j.adoptAskedTo;
  audit(s, by, "updated", "a standing job (took it on)");
  if (j.by !== by) tell(s, j.by, `job-adopted-${j.id}-${iso(s)}`, `${nameOf(s, by)} took on ${j.title}.`);
  return true;
}

/** CC-361 AC1: the rounds that are this person's tasks today: due today or earlier, theirs or covered by them. */
export function myRounds(s: State, viewer: string, date = todayOf(s)) {
  if (!can(s, viewer, "read", "standingJobs")) return [];
  return liveJobs(s)
    .map((j) => ({ job: j, round: currentRound(j) }))
    .filter((x): x is { job: StandingJob; round: JobRound } => !!x.round && x.round.due <= date && doerOf(x.job, x.round) === viewer)
    .sort((a, b) => a.round.due.localeCompare(b.round.due));
}

/**
 * CC-361 AC2: whoever does the round ticks it. The next round is scheduled once, the right number of weeks or months
 * on from the due date, and Guardian sees it as done.
 */
export function markDone(s: State, by: string, id: string) {
  if (!allowed(s, by, "respond", "standingJobs")) return false;
  const j = find(s, id);
  const r = j && currentRound(j);
  if (!j || !r || doerOf(j, r) !== by) { if (j) audit(s, by, "denied", "tick someone else's standing job"); return false; }
  r.doneAt = iso(s);
  r.doneBy = by;
  const anchor = Number(j.rounds[0].due.slice(8, 10));
  const next = nextDue(r.due, j.repeat, anchor);
  if (!j.rounds.some((x) => x.due === next)) j.rounds.push({ due: next });
  audit(s, by, "updated", "a standing job (round done)");
  return true;
}

/* ---------------- CC-362: hand back, cover ---------------- */

/** CC-362 AC1: the owner hands the job back. It shows "Needs an owner" and Guardian gets one notice. */
export function handBack(s: State, by: string, id: string) {
  if (!allowed(s, by, "respond", "standingJobs")) return false;
  const j = find(s, id);
  if (!j || j.ownerId !== by) { if (j) audit(s, by, "denied", "hand back someone else's standing job"); return false; }
  delete j.ownerId;
  const r = currentRound(j);
  if (r) { delete r.coverAskedAt; delete r.coverAskedTo; }
  audit(s, by, "updated", "a standing job (handed back)");
  for (const g of s.members.filter((m) => m.role === "guardian" && m.status === "active" && m.id !== by)) {
    tell(s, g.id, `job-back-${j.id}-${iso(s)}`, `${nameOf(s, by)} handed back ${j.title}. It needs an owner.`);
  }
  return true;
}

/** CC-362 AC2: the owner asks the circle to cover the round in hand. */
export function askCover(s: State, by: string, id: string) {
  if (!allowed(s, by, "respond", "standingJobs")) return false;
  const j = find(s, id);
  const r = j && currentRound(j);
  if (!j || !r || j.ownerId !== by || r.coverBy) return false;
  const to = jobPeople(s).map((m) => m.id).filter((x) => x !== by);
  if (!to.length) return false;
  r.coverAskedAt = iso(s);
  r.coverAskedTo = to;
  audit(s, by, "updated", "a standing job (asked for cover)");
  for (const m of to) tell(s, m, `job-cover-${j.id}-${r.due}-${m}`, `${nameOf(s, by)} asks if you can cover ${j.title} once, due ${fmtShortDay(r.due)}.`);
  return true;
}

/** Whether this person was asked to cover the round in hand and can still accept. */
export const canCover = (s: State, by: string, j: StandingJob) => {
  const r = currentRound(j);
  return !!r && !r.coverBy && !!r.coverAskedTo?.includes(by) && can(s, by, "respond", "standingJobs") && j.ownerId !== by;
};

/** CC-362 AC2: someone accepts. Only this round moves to them; the owner keeps the job from the next round. */
export function acceptCover(s: State, by: string, id: string) {
  const j = find(s, id);
  if (!j || !canCover(s, by, j)) { audit(s, by, "denied", "cover a standing job"); return false; }
  const r = currentRound(j)!;
  r.coverBy = by;
  audit(s, by, "updated", "a standing job (covering one round)");
  if (j.ownerId) tell(s, j.ownerId, `job-covered-${j.id}-${r.due}`, `${nameOf(s, by)} will cover ${j.title} on ${fmtShortDay(r.due)}. It's back with you from the next round.`);
  return true;
}

/* ---------------- CC-363: Guardian's list ---------------- */

export type JobState = "overdue" | "needsOwner" | "needsCover" | "onTrack";
export const STATE_LABEL: Record<JobState, string> = { overdue: OVERDUE, needsOwner: NEEDS_OWNER, needsCover: NEEDS_COVER, onTrack: ON_TRACK };
const ORDER: JobState[] = ["overdue", "needsCover", "needsOwner", "onTrack"];

/** One job's state. Overdue once its round's due day has passed; Needs cover from the day before a round nobody took. */
export function jobState(s: State, j: StandingJob): JobState {
  const r = currentRound(j);
  const today = todayOf(s);
  if (!j.ownerId && !r?.coverBy) return "needsOwner";
  if (r && r.due < today) return "overdue";
  if (r && r.coverAskedAt && !r.coverBy && dayAfter(r.due, -1) <= today) return "needsCover";
  return "onTrack";
}

/** CC-363 AC1, AC2: every job with its owner, next due date and state; overdue first, then by due date. */
export function jobList(s: State, viewer: string) {
  if (!can(s, viewer, "read", "standingJobs")) return [];
  return liveJobs(s)
    .map((j) => ({ job: j, round: currentRound(j), state: jobState(s, j) }))
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.round?.due ?? "").localeCompare(b.round?.due ?? ""));
}

export const gapCount = (s: State, viewer: string) => jobList(s, viewer).filter((x) => x.state !== "onTrack").length;

export type NudgeResult = { ok: true } | { ok: false; reason: string };

/** CC-363 AC3: Guardian nudges the owner of an overdue round: one reminder, at most once a day per round. */
export function nudgeOwner(s: State, by: string, id: string): NudgeResult {
  if (!allowed(s, by, "write", "standingJobs")) return { ok: false, reason: "Only Guardian can nudge." };
  const j = find(s, id);
  const r = j && currentRound(j);
  const who = j && doerOf(j, r);
  if (!j || !r || !who || jobState(s, j) !== "overdue") return { ok: false, reason: "There's nothing overdue to nudge about." };
  const today = todayOf(s);
  if (r.nudged?.includes(today)) return { ok: false, reason: NUDGE_REFUSED };
  r.nudged = [...(r.nudged ?? []).filter((d) => d >= dayAfter(today, -30)), today];
  audit(s, by, "updated", "a standing job (nudged the owner)");
  tell(s, who, `job-nudge-${j.id}-${r.due}-${today}`, `A reminder from ${nameOf(s, by)}: ${j.title} was due ${fmtShortDay(r.due)}.`);
  return { ok: true };
}

/** Guardian ends a job. Its history stays in the access log. */
export function endJob(s: State, by: string, id: string) {
  if (!allowed(s, by, "write", "standingJobs")) return false;
  const j = find(s, id);
  if (!j) return false;
  j.endedAt = iso(s);
  audit(s, by, "removed", "a standing job");
  return true;
}

export const isGuardian = (s: State, id: string) => roleOf(s, id) === "guardian";
