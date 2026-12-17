import type { State, UsualDayEntry } from "./types";
import { audit, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock, shiftForDay, todayOf } from "./selectors";
import { toMin, uid } from "../lib/time";

// Sprint 52: My usual day (CC-443) and what a caregiver sees of it (CC-444).
// CC-443: Elder writes down her usual day in her own words, a line at a time, each with an about-when time, like
// "7:30 Tea in the blue mug, then the crossword". Every line starts as Only me. She shares a line with the circle
// with one tap, and takes it back the same way.
// CC-444: a caregiver (and anyone else in the circle) sees only the lines Elder shares, in time order. The lines that
// fall inside the caregiver's shift today are highlighted. With nothing shared yet, the page says so plainly.

export const TEXT_MAX = 120;
export const MAX_LINES = 30;
export const ONLY_ME = "Only me";
export const SHARED = "Shared with the circle";
export const NOTHING_SHARED = "Elder hasn't shared anything about her usual day yet.";

const timeOk = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const live = (s: State) => (s.usualDay ?? []).filter((e) => !e.removedAt).sort((a, b) => a.time.localeCompare(b.time));

export function lineProblem(input: { time: string; text: string }): string | null {
  if (!timeOk(input.time)) return "Pick about when.";
  if (!input.text.trim()) return "Write what usually happens then.";
  if (input.text.trim().length > TEXT_MAX) return `Keep it to ${TEXT_MAX} characters.`;
  return null;
}

/** CC-443: add a line (Only me) or change one. Only Elder. */
export function saveLine(s: State, by: string, input: { id?: string; time: string; text: string }): UsualDayEntry | null {
  if (!allowed(s, by, "write", "usualDay") || lineProblem(input)) return null;
  const now = clock(s).toISOString();
  if (input.id) {
    const e = live(s).find((x) => x.id === input.id);
    if (!e) return null;
    e.time = input.time; e.text = input.text.trim(); e.updatedAt = now;
    audit(s, by, "updated", "my usual day");
    return e;
  }
  if (live(s).length >= MAX_LINES) return null;
  const e: UsualDayEntry = { id: uid("ud"), time: input.time, text: input.text.trim(), shared: false, by, at: now };
  (s.usualDay ??= []).push(e);
  audit(s, by, "created", "a line in my usual day");
  return e;
}

/** CC-443: share a line with the circle, or keep it to herself again. */
export function shareLine(s: State, by: string, id: string, shared: boolean) {
  const e = live(s).find((x) => x.id === id);
  if (!e || !allowed(s, by, "write", "usualDay")) return false;
  e.shared = shared;
  e.updatedAt = clock(s).toISOString();
  audit(s, by, "updated", shared ? "my usual day (shared a line)" : "my usual day (kept a line to myself)");
  return true;
}

export function removeLine(s: State, by: string, id: string) {
  const e = live(s).find((x) => x.id === id);
  if (!e || !allowed(s, by, "write", "usualDay")) return false;
  e.removedAt = clock(s).toISOString();
  audit(s, by, "removed", "a line in my usual day");
  return true;
}

/** Elder's own view: every line, shared or not. */
export const myDay = (s: State, by: string) => (roleOf(s, by) === "elder" ? live(s) : []);

/** CC-444: what someone else sees. Only shared lines, and each says whether it falls in their shift today. */
export function sharedDay(s: State, viewer: string): { entry: UsualDayEntry; inShift: boolean }[] {
  const role = roleOf(s, viewer);
  if (!role || role === "elder" || !can(s, viewer, "read", "usualDay")) return [];
  const shifts = shiftForDay(s, todayOf(s)).filter((sh) => sh.caregiverId === viewer);
  const inShift = (t: string) => shifts.some((sh) => {
    const a = toMin(sh.start), b = toMin(sh.end), m = toMin(t);
    return b > a ? m >= a && m < b : m >= a || m < b;
  });
  return live(s).filter((e) => e.shared).map((entry) => ({ entry, inShift: role === "pro" && inShift(entry.time) }));
}
