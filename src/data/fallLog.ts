import type { FallRecord, State } from "./types";
import { audit, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock, todayOf } from "./selectors";
import { addToVisitPrep } from "./mealsSleep";
import { fmtShortDay, fmtTime, uid } from "../lib/time";

// Sprint 52: write down a fall (CC-503) and Guardian's list of them (CC-504).
// CC-503: anyone in the circle writes down when and where Elder fell and who was told. The form says first, plainly,
// "If someone is hurt, call emergency services". It sends no alert: it's a record, not an alarm.
// CC-504: Elder and Guardian see the list, newest first. Guardian can put one line on the next visit's questions.
// With nothing written down, the list says "Nothing recorded".

export const PLACE_MAX = 60;
export const TOLD_MAX = 80;
export const HURT = "If someone is hurt, call emergency services.";
export const NOTHING = "Nothing recorded";
export const SAVED = "Written down. No one was alerted.";

export function fallProblem(s: State, input: { date: string; time: string; place: string; told: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return "Pick the day.";
  if (input.date > todayOf(s)) return "The day can't be in the future.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) return "Pick about when.";
  if (!input.place.trim()) return "Write where it happened.";
  if (input.place.trim().length > PLACE_MAX) return `Keep the place to ${PLACE_MAX} characters.`;
  if (input.told.trim().length > TOLD_MAX) return `Keep this to ${TOLD_MAX} characters.`;
  return null;
}

/** CC-503: write one down. No alert. */
export function recordFall(s: State, by: string, input: { date: string; time: string; place: string; told: string }): FallRecord | null {
  if (!allowed(s, by, "write", "falls") || fallProblem(s, input)) return null;
  const f: FallRecord = { id: uid("fall"), date: input.date, time: input.time, place: input.place.trim(), told: input.told.trim(), by, at: clock(s).toISOString() };
  (s.falls ??= []).push(f);
  audit(s, by, "created", "a fall record");
  return f;
}

/** CC-504: Elder and Guardian only, newest first. */
export function fallList(s: State, viewer: string): FallRecord[] {
  if (!can(s, viewer, "read", "falls")) return [];
  return (s.falls ?? []).filter((f) => !f.removedAt).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}

export function removeFall(s: State, by: string, id: string) {
  const f = (s.falls ?? []).find((x) => x.id === id && !x.removedAt);
  if (!f || !can(s, by, "read", "falls") || !allowed(s, by, "write", "falls")) return false;
  f.removedAt = clock(s).toISOString(); f.removedBy = by;
  audit(s, by, "removed", "a fall record");
  return true;
}

export const fallVisitText = (f: FallRecord) => `Elder fell on ${fmtShortDay(f.date)} at about ${fmtTime(f.time)} (${f.place}). What should we watch for?`;

/** CC-504: Guardian adds one fall to the next visit's questions. */
export function askAtVisit(s: State, by: string, id: string) {
  const f = fallList(s, by).find((x) => x.id === id);
  if (!f || roleOf(s, by) !== "guardian") return { ok: false };
  const r = addToVisitPrep(s, by, fallVisitText(f));
  if (r.ok || r.already) f.askedAt ??= clock(s).toISOString();
  return r;
}
