/* CC-332 (Sprint 42): Caregiver Today in three parts, Now, Next and Later.
   The order lives here as plain functions, so it can be tested without drawing the page. A dose and a care task are
   both "items": each has the minute it's due, whether it's done, and whether it's late. */

/** A task counts as due this many minutes before its time, the same window a dose uses (see dosesFor). */
export const DUE_EARLY_MIN = 15;
/** How many items wait under Next. The rest fold under Later. */
export const NEXT_COUNT = 3;

export type PlanKind = "dose" | "task";

export interface PlanItem<T = unknown> {
  /** Stable and unique across doses and tasks. */
  id: string;
  kind: PlanKind;
  /** What the person reads, such as "Lisinopril 10 mg" or "Breakfast". Used to break ties. */
  title: string;
  /** Minutes after today's midnight it's due. Last night's are negative: 11:30 PM yesterday is -30. */
  dueMin: number;
  /** Given, not given with a reason, or ticked off. */
  done: boolean;
  /** Past its own late point: a late or overdue dose, a task more than an hour past its time. */
  overdue: boolean;
  /** Whether it's due now. Doses pass their own state; left out, it's worked out from the time. */
  due?: boolean;
  /** A high-priority medicine. */
  critical?: boolean;
  /** Whatever the screen needs to draw it. */
  ref: T;
}

export interface TodayPlan<T> {
  /** The one item to do first, or null when nothing is due yet. */
  now: PlanItem<T> | null;
  /** The next few after it, due or not. */
  next: PlanItem<T>[];
  /** Everything still to do after those. */
  later: PlanItem<T>[];
  /** What's finished today, in the order it was due. */
  done: PlanItem<T>[];
}

/** Whether an item is due at `nowMin` (minutes after today's midnight). */
export function isDueAt(item: PlanItem, nowMin: number) {
  if (item.done) return false;
  if (item.due !== undefined) return item.due;
  return item.overdue || nowMin >= item.dueMin - DUE_EARLY_MIN;
}

/**
 * The order of what's left: anything overdue first, then by the minute it's due. At the same minute a dose comes
 * before a task, a high-priority medicine before the others, then by title, so the order never jumps around.
 */
export function compareOpen(a: PlanItem, b: PlanItem) {
  return Number(b.overdue) - Number(a.overdue)
    || a.dueMin - b.dueMin
    || (a.kind === b.kind ? 0 : a.kind === "dose" ? -1 : 1)
    || Number(!!b.critical) - Number(!!a.critical)
    || a.title.localeCompare(b.title)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Done items in the order they were due, with the same tie-breaks. */
function compareDone(a: PlanItem, b: PlanItem) {
  return a.dueMin - b.dueMin
    || (a.kind === b.kind ? 0 : a.kind === "dose" ? -1 : 1)
    || a.title.localeCompare(b.title)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Splits the day: Now is the first item in order that is due (overdue first, then the earliest), Next the
 * `nextCount` after it, Later the rest. When nothing is due yet, Now is empty and Next starts with what comes first.
 */
export function planToday<T>(items: PlanItem<T>[], nowMin: number, nextCount = NEXT_COUNT): TodayPlan<T> {
  const open = items.filter((i) => !i.done).sort(compareOpen);
  const now = open.find((i) => isDueAt(i, nowMin)) ?? null;
  const rest = now ? open.filter((i) => i !== now) : open;
  return {
    now,
    next: rest.slice(0, Math.max(0, nextCount)),
    later: rest.slice(Math.max(0, nextCount)),
    done: items.filter((i) => i.done).sort(compareDone),
  };
}

/* ---------- Words for the shift bar and the summaries ---------- */

/** The sentence the shift ring is read out as. */
export function shiftRingLabel(done: number, total: number) {
  if (total === 0) return "No shift tasks today";
  return `${done} of ${total} shift ${total === 1 ? "task" : "tasks"} done`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The line under "On shift since": what's left before the hand-off. `endPassed` is true once the shift's end time
 * has gone by. `end` is the end time as the person reads it ("2:00 PM").
 */
export function shiftLeftLine(done: number, total: number, end: string | null, endPassed: boolean) {
  const left = Math.max(0, total - done);
  if (total > 0 && left === 0) return endPassed && end ? `All shift tasks done. Your shift ended at ${end}.` : "All shift tasks done";
  if (!end) return total ? `${plural(left, "task")} left` : "No shift tasks today";
  if (endPassed) return total ? `Your shift ended at ${end}. ${plural(left, "task")} left.` : `Your shift ended at ${end}.`;
  return total ? `${plural(left, "task")} left before the ${end} hand-off` : `Hand-off at ${end}`;
}

/** How late something is, in plain words: "25 minutes late", "1 hour 10 minutes late". */
export function lateWords(minutes: number) {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${plural(m, "minute")} late`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return `${plural(h, "hour")}${rest ? ` ${plural(rest, "minute")}` : ""} late`;
}

/** "Breakfast, Lisinopril and Help with shower", or the first few and "2 more". */
export function listWords(titles: string[], show = 3) {
  if (titles.length === 0) return "";
  if (titles.length === 1) return titles[0];
  if (titles.length <= show) return `${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}`;
  return `${titles.slice(0, show).join(", ")} and ${titles.length - show} more`;
}

/** The one-line summary of Done today: "4 done today", and how many doses weren't given, if any. */
export function doneSummary(done: number, notGiven: number) {
  if (done + notGiven === 0) return "Nothing done yet today";
  return `${done} done today${notGiven ? `, ${notGiven} not given` : ""}`;
}

/** The one-line summary of Pills on hand: "2 running low", or that none are. */
export function pillsSummary(lowNames: string[], tracked: number) {
  if (tracked === 0) return "No medicines to count";
  if (lowNames.length === 0) return "None running low";
  return `${lowNames.length} running low: ${listWords(lowNames)}`;
}
