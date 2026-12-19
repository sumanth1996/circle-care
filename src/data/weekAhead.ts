import type { State } from "./types";
import { can, roleOf } from "./policy";
import { member, shiftForDay, todayOf } from "./selectors";
import { canSeeAppointment } from "./apptPrivacy";
import { canSeeHelp, helpView, onBoard } from "./help";
import { canDrive } from "./rides";
import { nextStepsFor } from "./visitNotes";
import { quietOn, visitsOn } from "./visits";
import { ROLE_NAME } from "./onCall";
import { addDays, fmtShortDay, fmtTime, ymd } from "../lib/time";

// Sprint 59: the week ahead (CC-541) and the days in it that need someone (CC-542). Dummy profiles only.
// CC-541: "Week ahead" lists the next 7 days in the circle's time (Pacific), today first, with the visits, appointments
// and open tasks on each. Nothing here has a rule of its own: each item is shown only when the viewer may already see it
// elsewhere, by that item's own check. Visits follow `visits` (so a paid caregiver sees only their own shifts, which
// follow `schedule`), appointments follow canSeeAppointment (a visit Elder keeps private stays hers, with no
// placeholder), help requests follow canSeeHelp, and one-off next steps follow `tasks` (so a caregiver's shift limits
// hold). Apart from Elder and Guardian, an appointment shows as "Appointment" and its time only, as rides do.
// CC-542: a day with no planned visit on the visit plan, or with an unclaimed ride, shows "Needs someone". A family
// member's own shift that day counts as a visit; a paid caregiver's shift is their work and doesn't. A day Elder asked
// to keep quiet is never flagged. "No planned visit" is only worked out for people who can read the visit plan;
// everyone else sees only the rides they could take. "I can help" opens the visit plan for that day, or the ride's
// claim on the Help board (or the Rides page, for a ride to an appointment).

export const WEEK_DAYS = 7;
export const NEEDS_SOMEONE = "Needs someone";
export const I_CAN_HELP = "I can help";
export const NOTHING_PLANNED = "Nothing planned yet.";

export type WeekItem =
  | { kind: "visit"; id: string; time: string; title: string; mine: boolean }
  | { kind: "shift"; id: string; time: string; title: string; mine: boolean }
  | { kind: "appointment"; id: string; time: string; title: string }
  | { kind: "task"; id: string; time: string; title: string; status: "open" | "claimed"; mine: boolean };

/** Why a day needs someone, and where "I can help" goes. */
export type Need =
  | { kind: "visit"; date: string; to: string }
  | { kind: "ride"; date: string; id: string; time: string; to: string }
  | { kind: "apptRide"; date: string; id: string; time: string; to: string };

export type WeekDay = { date: string; label: string; items: WeekItem[]; needs: Need[]; quiet: boolean };

const dayAfter = (date: string, n: number) => ymd(addDays(new Date(`${date}T12:00:00`), n));

/** The days of the week ahead, today first. */
export const weekDates = (s: State) => Array.from({ length: WEEK_DAYS }, (_, i) => dayAfter(todayOf(s), i));

const span = (start: string, end: string) => `${fmtTime(start)} to ${fmtTime(end)}`;
const roleName = (s: State, id?: string | null) => { const m = member(s, id); return m ? ROLE_NAME[m.role] : "Someone"; };

/** Where someone's own pages live. Family member's Help board is their home. */
const base = (s: State, viewer: string) => {
  const r = roleOf(s, viewer);
  return r === "pro" ? "/app/caregiver" : r === "family" ? "/app/family" : r === "elder" ? "/app/elder" : "/app/guardian";
};
export const helpPath = (s: State, viewer: string) => (roleOf(s, viewer) === "family" ? "/app/family" : `${base(s, viewer)}/help`);
export const visitPlanPath = (s: State, viewer: string, date: string) => `${base(s, viewer)}/visits?day=${date}`;

/** CC-541 AC1, AC2: one day as this viewer may see it. */
function itemsOn(s: State, viewer: string, date: string): WeekItem[] {
  const out: WeekItem[] = [];
  const elderOrGuardian = viewer === s.elderId || roleOf(s, viewer) === "guardian";
  // Visits on the visit plan, by role name; a paid caregiver can't read the plan, so they see only their own shifts.
  if (can(s, viewer, "read", "visits")) {
    for (const v of visitsOn(s, date)) {
      const mine = v.by === viewer;
      out.push({ kind: "visit", id: v.id, time: v.start, title: `${mine ? "Your visit" : `${roleName(s, v.by)} visiting`}, ${span(v.start, v.end)}`, mine });
    }
  }
  if (can(s, viewer, "read", "schedule")) {
    const pro = roleOf(s, viewer) === "pro";
    for (const sh of shiftForDay(s, date)) {
      if (!sh.caregiverId || !sh.accepted || member(s, sh.caregiverId)?.status !== "active") continue;
      if (pro && sh.caregiverId !== viewer) continue;
      const mine = sh.caregiverId === viewer;
      out.push({ kind: "shift", id: sh.id, time: sh.start, title: `${mine ? "Your shift" : `${roleName(s, sh.caregiverId)}'s shift`}, ${span(sh.start, sh.end)}`, mine });
    }
  }
  // Appointments: canSeeAppointment keeps one Elder marked private hers alone, with no placeholder.
  for (const a of s.appointments) {
    if (a.date !== date || a.status !== "scheduled" || !canSeeAppointment(s, viewer, a)) continue;
    out.push({ kind: "appointment", id: a.id, time: a.time, title: `${elderOrGuardian ? a.title : "Appointment"}, ${fmtTime(a.time)}` });
  }
  // Open tasks: help requests still on the board, and the viewer's own one-off next steps.
  for (const r of s.help ?? []) {
    if (r.date !== date || (r.status !== "open" && r.status !== "claimed") || !onBoard(s, r) || !canSeeHelp(s, viewer, r)) continue;
    const v = helpView(s, viewer, r);
    out.push({ kind: "task", id: r.id, time: r.anyTime ? "23:59" : r.time, title: v.title, status: r.status, mine: r.claimedBy === viewer });
  }
  for (const t of nextStepsFor(s, viewer)) {
    if (t.done || t.task.date !== date) continue;
    out.push({ kind: "task", id: t.task.id, time: t.task.time, title: t.task.title, status: "claimed", mine: true });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** A visit on the plan, or a family member's (or Guardian's) own shift that day. A paid caregiver's shift is their work,
 *  so it doesn't count as a visit. */
function someoneVisits(s: State, date: string) {
  if (visitsOn(s, date).length) return true;
  return shiftForDay(s, date).some((sh) => sh.accepted && !!sh.caregiverId && ["family", "guardian"].includes(member(s, sh.caregiverId)?.role ?? "") && member(s, sh.caregiverId)?.status === "active");
}

/** CC-542 AC1: why a day needs someone, as this viewer may see it. Never on a day Elder asked to keep quiet. */
function needsOn(s: State, viewer: string, date: string): Need[] {
  if (quietOn(s, date)) return [];
  const out: Need[] = [];
  if (can(s, viewer, "read", "visits") && !someoneVisits(s, date)) out.push({ kind: "visit", date, to: visitPlanPath(s, viewer, date) });
  for (const r of s.help ?? []) {
    if (r.kind !== "ride" || r.date !== date || r.status !== "open" || !onBoard(s, r) || !canSeeHelp(s, viewer, r)) continue;
    out.push({ kind: "ride", date, id: r.id, time: r.time, to: `${helpPath(s, viewer)}?show=${r.id}` });
  }
  for (const a of s.appointments) {
    if (a.date !== date || a.status !== "scheduled" || !a.ride?.needed || a.ride.by || !canDrive(s, viewer, a)) continue;
    out.push({ kind: "apptRide", date, id: a.id, time: a.time, to: `${base(s, viewer)}/rides` });
  }
  return out;
}

/** The label a day goes by: Today, Tomorrow, then the short day. */
export function dayLabel(s: State, date: string) {
  const today = todayOf(s);
  return date === today ? `Today, ${fmtShortDay(date)}` : date === dayAfter(today, 1) ? `Tomorrow, ${fmtShortDay(date)}` : fmtShortDay(date);
}

/** CC-541, CC-542: the week ahead for one viewer. Elder has her own week on her home; this is for the circle. */
export function weekAhead(s: State, viewer: string): WeekDay[] {
  if (!roleOf(s, viewer)) return [];
  return weekDates(s).map((date) => ({ date, label: dayLabel(s, date), items: itemsOn(s, viewer, date), needs: needsOn(s, viewer, date), quiet: !!quietOn(s, date) && can(s, viewer, "read", "visits") }));
}

/** CC-542: the words for one need. */
export function needWords(n: Need) {
  return n.kind === "visit" ? "No visit planned yet" : n.kind === "ride" ? `A ride at ${fmtTime(n.time)} isn't taken yet` : `A ride to an appointment at ${fmtTime(n.time)} needs a driver`;
}

/** CC-542 AC2: where "I can help" goes for this need. Only a link this viewer could already open. */
export const helpLink = (n: Need) => n.to;
