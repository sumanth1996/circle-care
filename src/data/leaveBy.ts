import type { Appointment, State } from "./types";
import { pushAlert } from "./store";
import { clock, member, nameOf, personaOf } from "./selectors";
import { canSeeAppointment } from "./apptPrivacy";
import { inQuietHours } from "./everyday";
import { styleFor } from "./itemReminders";
import { at as atTime, fmtTime, hm, minutesOfDay, ymd } from "../lib/time";

// Sprint 65: Leave by (CC-589) and one quiet reminder for the driver (CC-590). Dummy profiles only.
// CC-589: Guardian types how long the drive takes, in minutes, on an appointment; no map or outside service is asked.
// The calendar and the driver's own ride show Leave by, in the circle's time like the appointment itself. With no travel
// time, nothing extra shows. CC-590: 15 minutes before Leave by, the driver gets one reminder. It is tied to a time, so
// it never waits for a summary; in quiet hours, or when the driver's alert style is Calm, it is listed with no banner.
// It goes to the driver only, so nothing shows or plays on Elder's home, and what it went out for is kept on the
// appointment, so a reload never sends it twice.

export const TRAVEL_MAX = 240;
export const TRAVEL_PROBLEM = `Type a number of minutes from 0 to ${TRAVEL_MAX}.`;
export const REMIND_BEFORE_MIN = 15;
export const REMINDER_TITLE = "Reminder from Circle Care";

/** What the form's text means: a number of minutes, nothing, or a problem to show. */
export function readTravel(text: string): { min?: number; problem?: string } {
  const t = text.trim();
  if (!t) return {};
  if (!/^\d{1,4}$/.test(t) || Number(t) > TRAVEL_MAX) return { problem: TRAVEL_PROBLEM };
  return { min: Number(t) };
}

type Timed = Pick<Appointment, "date" | "time" | "travelMin">;

/** The moment to set off, or null when there's no travel time. */
export function leaveAt(a: Timed): Date | null {
  if (!Number.isInteger(a.travelMin) || a.travelMin! < 0 || a.travelMin! > TRAVEL_MAX) return null;
  return new Date(atTime(a.date, a.time).getTime() - a.travelMin! * 60_000);
}

/** "Leave by 2:20 PM", with "the evening before" when an early visit and a long drive cross midnight. */
export function leaveByText(a: Timed): string | null {
  const d = leaveAt(a);
  if (!d) return null;
  return `Leave by ${fmtTime(hm(d))}${ymd(d) !== a.date ? ", the evening before" : ""}`;
}

/** Who drives: whoever said "I'll drive", or the person Guardian picked to take Elder. Never Elder. */
export function driverOf(s: State, a: Pick<Appointment, "ride" | "escortId">): string | undefined {
  const id = a.ride?.by ?? a.escortId;
  const m = member(s, id);
  return m && m.role !== "elder" && m.status === "active" ? m.id : undefined;
}

/** CC-590: run by evaluate(). One reminder per appointment, for as long as its Leave by and driver stay the same. */
export function runLeaveBy(s: State) {
  const now = clock(s);
  for (const a of s.appointments) {
    const leave = a.status === "scheduled" ? leaveAt(a) : null;
    const driver = leave && driverOf(s, a);
    if (!leave || !driver) continue;
    const from = leave.getTime() - REMIND_BEFORE_MIN * 60_000;
    // Too early, or the time to leave has passed: a late "set off soon" would only worry the driver.
    if (now.getTime() < from || now.getTime() > leave.getTime()) continue;
    const mark = `${ymd(leave)} ${hm(leave)} ${driver}`;
    if (a.leaveBySent === mark || !canSeeAppointment(s, driver, a)) continue;
    const p = personaOf(driver);
    if (!p || p === "elder") continue;
    a.leaveBySent = mark;
    pushAlert(s, {
      key: `leave-by-${a.id}-${mark}`, to: [p], severity: "info", title: REMINDER_TITLE,
      detail: `${leaveByText(a)} to take ${nameOf(s, s.elderId)}.`, link: `/app/${p}/rides`,
      silent: inQuietHours(s.settings.quietHours, minutesOfDay(now)) || styleFor(s, driver) === "calm",
    });
  }
}

