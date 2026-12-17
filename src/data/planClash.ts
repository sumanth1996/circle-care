import type { Appointment, State } from "./types";
import { canSeeAppointment } from "./apptPrivacy";
import { isQuietWeekday, nearestOpenDay } from "./quietDays";
import { planEnd, quietOn, type VisitInput } from "./visits";
import { heldOn } from "./notToday";
import { fmtTime, toMin } from "../lib/time";

// Sprint 55: calm planning checks for a visit (CC-449, CC-450).
// CC-449: before a visit is saved, the form warns, calmly, when it falls close to one of Elder's appointments, and
// names it. "Save anyway" saves it: both stay, and the plan marks the clash. An appointment the planner may not see
// (apptPrivacy.ts) is named only "Busy", with no time, title or place.
// CC-450: a visit on Elder's quiet day each week gets a hint with the nearest open day. Saved anyway, it shows
// "Quiet day" on the plan. Nothing is ever blocked.

/** An appointment counts as at least an hour, so a visit just after it still shows as close. */
export const MIN_BLOCK = 60;
export const BUSY = "Busy";
export const SAVE_ANYWAY = "Save anyway";
export const QUIET_CHIP = "Quiet day";

export type Clash = { id: string; label: string };

const window = (a: Pick<Appointment, "time" | "durationMin">) => {
  const start = toMin(a.time);
  return { start, end: start + Math.max(a.durationMin || 0, MIN_BLOCK) };
};

/** CC-449: the appointments a visit clashes with, as this viewer may see them. */
export function clashesFor(s: State, viewer: string, input: Pick<VisitInput, "date" | "start" | "end">): Clash[] {
  const vs = toMin(input.start);
  const ve = toMin(input.end);
  return s.appointments
    .filter((a) => a.date === input.date && a.status !== "cancelled")
    .filter((a) => { const w = window(a); return vs < w.end && w.start < ve; })
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((a) => {
      if (!canSeeAppointment(s, viewer, a)) return { id: a.id, label: BUSY };
      const w = window(a);
      return { id: a.id, label: `${a.title}, ${fmtTime(a.time)} to ${fmtTime(`${String(Math.floor(w.end / 60) % 24).padStart(2, "0")}:${String(w.end % 60).padStart(2, "0")}`)}` };
    });
}

/** CC-449: the calm warning's words. "Busy" alone when the viewer may not see the appointment. */
export function clashWarning(clashes: Clash[]) {
  if (!clashes.length) return null;
  const labels = [...new Set(clashes.map((c) => c.label))];
  if (labels.every((l) => l === BUSY)) return `Elder is ${BUSY.toLowerCase()} around then. You can pick another time, or save anyway.`;
  return `This is close to ${labels.join(" and ")}. You can pick another time, or save anyway.`;
}

/** A day counts as quiet for planning when it's Elder's quiet weekday, a quiet day she asked for, or held. */
export const quietForPlanning = (s: State, date: string) => isQuietWeekday(s, date) || !!quietOn(s, date) || !!heldOn(s, date);

/** CC-450: the hint for a visit on Elder's quiet day each week, with the nearest open day. Null on any other day. */
export function quietHint(s: State, date: string) {
  if (!isQuietWeekday(s, date)) return null;
  return { suggest: nearestOpenDay(s, date, planEnd(s), (d) => quietForPlanning(s, d)) };
}
