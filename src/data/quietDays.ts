import type { State, QuietDay } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { clock, currentQuiet, todayOf } from "./selectors";
import { addDays, fmtShortDay, uid, ymd } from "../lib/time";
import { ELDER } from "./demo";

// Sprint 22: quiet days (CC-129). Elder taps "Resting today" or "Away until…" so her family isn't alarmed. Missed
// check-in prompts, the guardian's missed check-in alert, the 7 PM "nothing logged" nudge and the no-meals note
// pause until the end of that day. Medicine, SOS and late-caregiver alerts never pause. No reason is asked or kept.

/** How far ahead Elder can say she's away, in days. */
export const QUIET_MAX_DAYS = 14;

/** The last day Elder can pick for "Away until…". */
export const quietMaxDay = (s: State) => ymd(addDays(clock(s), QUIET_MAX_DAYS));

/** What Guardian and the family see instead of an alert: "Elder is resting today", "Elder is away until Fri, Dec 4". */
export function quietLine(s: State, q: QuietDay) {
  if (q.kind === "resting" || q.until === todayOf(s)) return q.kind === "resting" ? "Elder is resting today" : "Elder is away today";
  return `Elder is away until ${fmtShortDay(q.until)}`;
}

/** CC-129: Elder starts a resting day (today only) or an away period (today until `until`). Only Elder; audited. */
export function setQuiet(s: State, by: string, kind: QuietDay["kind"], until?: string): QuietDay | null {
  if (by !== ELDER) { audit(s, by, "denied", "set Elder's resting or away days"); return null; }
  if (!allowed(s, by, "write", "quietDays")) return null;
  const today = todayOf(s);
  const last = kind === "resting" ? today : until;
  if (!last || !/^\d{4}-\d{2}-\d{2}$/.test(last) || last < today || last > quietMaxDay(s)) return null;
  const now = clock(s).toISOString();
  // A new choice replaces one that is still on.
  const on = currentQuiet(s);
  if (on) on.endedAt = now;
  const q: QuietDay = { id: uid("quiet"), kind, from: today, until: last, by, at: now };
  s.quietDays = [...(s.quietDays ?? []), q];
  audit(s, by, "created", kind === "resting" ? "a resting day" : "away days");
  pushAlert(s, {
    key: `quiet-${q.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care",
    detail: `${quietLine(s, q)}. Check-in reminders are paused${kind === "resting" || last === today ? " until tonight" : ""}. Medicine and SOS alerts still come to you.`,
    link: "/app/guardian",
  });
  return q;
}

/** CC-129: Elder is back. Check-ins count again from her next window. Only Elder. */
export function endQuiet(s: State, by: string) {
  const q = currentQuiet(s);
  if (!q) return false;
  if (by !== ELDER) { audit(s, by, "denied", "end Elder's resting or away days"); return false; }
  q.endedAt = clock(s).toISOString();
  audit(s, by, "updated", q.kind === "resting" ? "resting day ended" : "away days ended (I'm back)");
  pushAlert(s, { key: `quiet-back-${q.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: "Elder says she's back. Check-in reminders are on again from her next check-in.", link: "/app/guardian" });
  return true;
}

/* ---------------- Sprint 55, CC-450: a quiet day each week ---------------- */

// Elder can keep a weekday quiet, like every Saturday. Planning a visit on it suggests the nearest open day, and a
// visit saved anyway shows "Quiet day" on the plan. Nothing is ever blocked, and no reason is asked or kept.

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

const weekdayOf = (date: string) => new Date(`${date}T12:00:00`).getDay();

/** The weekdays Elder keeps quiet, 0 (Sunday) to 6. */
export const quietWeekdays = (s: State) => (s.quietWeekdays ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);

/** CC-450: whether a day falls on one of Elder's quiet weekdays. */
export const isQuietWeekday = (s: State, date: string) => quietWeekdays(s).includes(weekdayOf(date));

/** CC-450: only Elder sets or clears a quiet weekday. Audited without a reason, because there isn't one. */
export function setQuietWeekday(s: State, by: string, weekday: number, on: boolean) {
  if (by !== ELDER) { audit(s, by, "denied", "set Elder's quiet day each week"); return false; }
  if (!allowed(s, by, "write", "quietDays") || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) return false;
  const list = quietWeekdays(s).filter((d) => d !== weekday);
  if (on) list.push(weekday);
  s.quietWeekdays = list.sort((a, b) => a - b);
  audit(s, by, "updated", "Elder's quiet day each week");
  return true;
}

/**
 * CC-450: the nearest day to `date` that isn't quiet, looking after it first, from today up to `lastDay`.
 * `isQuiet` says which days count as quiet (a quiet weekday, and any other quiet day the caller knows of).
 */
export function nearestOpenDay(s: State, date: string, lastDay: string, isQuiet: (d: string) => boolean = (d) => isQuietWeekday(s, d)): string | null {
  const today = todayOf(s);
  const base = new Date(`${date}T12:00:00`);
  for (let i = 1; i <= 31; i++) {
    for (const d of [ymd(addDays(base, i)), ymd(addDays(base, -i))]) {
      if (d < today || d > lastDay) continue;
      if (!isQuiet(d)) return d;
    }
  }
  return null;
}
