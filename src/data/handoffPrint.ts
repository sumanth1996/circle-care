// Sprint 62, CC-579 and CC-580: today's hand-off on one printed page. Dummy profiles only.
//
// CC-579: who is next, the open tasks and what to know, in large text, with the date and "Demo data".
// CC-580: the page is built from exactly what this person may see on screen, by the same rules: a member Elder hides
// appointments from sees only "Appointment" and the time, someone who can't read today's tasks sees a plain line
// instead of them, and nothing private to Elder is listed. The screen and the printed page draw this one sheet, so they
// can't differ. Printing writes who printed and when to the log, with no content.

import type { State } from "./types";
import { audit } from "./store";
import { can, roleOf } from "./policy";
import { clock, nameOf, shiftForDay, tasksFor, todayOf } from "./selectors";
import { ELDER } from "./demo";
import { addDays, fmtDay, fmtTime, minutesOfDay, toMin, ymd } from "../lib/time";

export const PRINT_TITLE = "Today's hand-off";
export const DEMO_DATA = "Demo data";
export const NOT_SHARED_TASKS = "Today's tasks aren't shared with you right now.";
export const NOT_SHARED_NEXT = "The schedule isn't shared with you right now.";
export const NO_ONE_NEXT = "No one is set for the next shift yet.";
export const NO_TASKS = "Nothing is left on today's list.";
export const NOTHING_TO_KNOW = "Nothing else to know today.";
export const MASKED_APPT = "Appointment";
/** How far ahead "who is next" looks. */
const LOOK_DAYS = 7;

/** The people who read hand-offs: Guardian, family and caregivers (the permission matrix). */
export const mayPrint = (s: State, viewer: string) => {
  const role = roleOf(s, viewer);
  return role !== null && role !== "elder" && can(s, viewer, "read", "handoffs");
};

export interface HandoffSheet {
  date: string;
  /** "Monday, December 21" */
  dateLabel: string;
  next: string;
  /** Open tasks, or null when today's tasks aren't shared with this person. */
  tasks: string[] | null;
  know: string[];
}

/** CC-579: the next shift after now, from the rota when there is one, else the weekly shifts. */
function nextShift(s: State, viewer: string): string {
  if (!can(s, viewer, "read", "schedule")) return NOT_SHARED_NEXT;
  const now = clock(s);
  const nowMin = minutesOfDay(now);
  const today = todayOf(s);
  for (let i = 0; i < LOOK_DAYS; i++) {
    const date = ymd(addDays(new Date(`${today}T12:00:00`), i));
    const rota = (s.rota?.shifts ?? []).filter((x) => x.date === date).map((x) => ({ start: x.start, end: x.end, id: x.caregiverId }));
    const weekly = shiftForDay(s, date).map((x) => ({ start: x.start, end: x.end, id: x.caregiverId && x.accepted ? x.caregiverId : null }));
    const list = (rota.length ? rota : weekly).filter((x) => i > 0 || toMin(x.start) > nowMin).sort((a, b) => toMin(a.start) - toMin(b.start));
    const first = list[0];
    if (!first) continue;
    const who = first.id ? nameOf(s, first.id) : "Not covered yet";
    const day = i === 0 ? "today" : i === 1 ? "tomorrow" : fmtDay(date);
    return `${who}, ${day} from ${fmtTime(first.start)} to ${fmtTime(first.end)}`;
  }
  return NO_ONE_NEXT;
}

/** CC-580: today's appointments as this person may see them. Elder's own private visits are left out entirely. */
function appointmentLines(s: State, viewer: string): string[] {
  const today = todayOf(s);
  const full = can(s, viewer, "read", "appointments");
  return s.appointments
    .filter((a) => a.date === today && a.status === "scheduled" && !(a.elderPrivate && viewer !== ELDER))
    .sort((a, b) => toMin(a.time) - toMin(b.time))
    .map((a) => `${full ? a.title : MASKED_APPT}, ${fmtTime(a.time)}`);
}

/** The newest hand-off note's "watch for" and notes, when this person reads hand-offs. */
function lastHandoffLines(s: State, viewer: string): string[] {
  if (!can(s, viewer, "read", "handoffs")) return [];
  const last = [...s.handoffs].filter((h) => !h.skippedReason).sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!last) return [];
  const out: string[] = [];
  if (last.concerns && last.concerns !== "None") out.push(`To watch: ${last.concerns}`);
  if (last.notes.trim()) out.push(`From the last hand-off: ${last.notes.trim()}`);
  return out;
}

/** The one sheet the screen and the printed page both draw. Null for someone who doesn't read hand-offs. */
export function handoffSheet(s: State, viewer: string): HandoffSheet | null {
  if (!mayPrint(s, viewer)) return null;
  const date = todayOf(s);
  const tasks = can(s, viewer, "read", "tasks") ? tasksFor(s).filter((t) => !t.done).map((t) => `${t.task.title}, ${fmtTime(t.task.time)}`) : null;
  return { date, dateLabel: fmtDay(date), next: nextShift(s, viewer), tasks, know: [...appointmentLines(s, viewer), ...lastHandoffLines(s, viewer)] };
}

/** Every line of the sheet, in reading order, as plain text. The unit test compares the screen and print with it. */
export function sheetLines(sh: HandoffSheet): string[] {
  return [
    PRINT_TITLE, sh.dateLabel, DEMO_DATA,
    "Who is next", sh.next,
    "Open tasks", ...(sh.tasks === null ? [NOT_SHARED_TASKS] : sh.tasks.length ? sh.tasks : [NO_TASKS]),
    "What to know", ...(sh.know.length ? sh.know : [NOTHING_TO_KNOW]),
  ];
}

/** CC-580 AC2: who printed and when, with no content. */
export function recordPrint(s: State, by: string) {
  if (!mayPrint(s, by)) { audit(s, by, "denied", "print today's hand-off"); return false; }
  audit(s, by, "exported", "today's hand-off (printed)");
  return true;
}
