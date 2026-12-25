import type { Appointment, Persona, State } from "./types";
import { audit, pushAlert } from "./store";
import { ELDER, GUARDIAN } from "./demo";
import { clock, nameOf, personaOf } from "./selectors";
import { can, roleOf } from "./policy";
import { canSeeAppointment } from "./apptPrivacy";
import { driverOf, leaveByText } from "./leaveBy"; // Sprint 65, CC-589

// Sprint 50, CC-461 and CC-462: rides to appointments.
// Guardian (or Elder) marks an appointment "Ride needed". Anyone in the circle who may see it taps "I'll drive" and it
// shows "Ride covered" with the driver's role. If the driver taps "Can't make it", it goes back to Ride needed and
// Guardian is told once. Two people can't both claim it: the second is refused. Apart from Elder and Guardian, people
// see only the day, the time and the place, never what the appointment is for. Two days ahead, if no one has said
// they'll drive, Guardian gets one calm note that names the day only. It respects quiet hours and never repeats.

export const RIDE_NEEDED = "Ride needed";
export const RIDE_COVERED = "Ride covered";
export const NOTICE_HOURS = 48;
export const NOTICE_TITLE = "A ride isn't covered yet";

const startOf = (a: Pick<Appointment, "date" | "time">) => new Date(`${a.date}T${a.time}:00`);
const weekday = (a: Pick<Appointment, "date">) => new Date(`${a.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });

/** Upcoming, scheduled, and visible to this person. */
function upcoming(s: State, viewerId: string) {
  const now = clock(s).getTime();
  return s.appointments
    .filter((a) => a.status === "scheduled" && startOf(a).getTime() > now && canSeeAppointment(s, viewerId, a))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/** Elder and Guardian may say a ride is needed. */
export const canMarkRide = (s: State, by: string) => by === ELDER || can(s, by, "write", "appointments");
/** Anyone but Elder who may see the appointment may offer to drive. */
export const canDrive = (s: State, by: string, a: Appointment) =>
  by !== ELDER && ["guardian", "family", "pro"].includes(roleOf(s, by) ?? "") && canSeeAppointment(s, by, a);
/** Elder and Guardian see what the appointment is; everyone else sees only when and where. */
const seesTitle = (s: State, viewerId: string) => viewerId === ELDER || roleOf(s, viewerId) === "guardian";

export type RideView = {
  id: string; date: string; time: string; location: string;
  /** Only for Elder and Guardian. */
  title?: string;
  needed: boolean; covered: boolean;
  /** The driver's role name, such as "Family member". */
  driver?: string;
  mine: boolean;
  /** Sprint 65, CC-589: when to set off, for the driver, and for Elder and Guardian. */
  leaveBy?: string;
};

/** CC-461 AC3: what one person sees of each upcoming ride. Others get only the time and place. */
export function ridesFor(s: State, viewerId: string, all = false): RideView[] {
  return upcoming(s, viewerId)
    // Sprint 65, CC-589: someone Guardian picked to take Elder sees that ride too, once it has a travel time.
    .filter((a) => all || a.ride?.needed || (driverOf(s, a) === viewerId && !!leaveByText(a)))
    .map((a) => ({
      id: a.id, date: a.date, time: a.time, location: a.location,
      ...(seesTitle(s, viewerId) ? { title: a.title } : {}),
      needed: !!a.ride?.needed, covered: !!a.ride?.by,
      ...(a.ride?.by ? { driver: nameOf(s, a.ride.by) } : {}),
      mine: a.ride?.by === viewerId,
      ...(leaveByText(a) && (seesTitle(s, viewerId) || driverOf(s, a) === viewerId) ? { leaveBy: leaveByText(a)! } : {}),
    }));
}

/** Guardian or Elder turns "Ride needed" on or off. Off clears any driver. */
export function setRideNeeded(s: State, by: string, apptId: string, on: boolean) {
  const a = s.appointments.find((x) => x.id === apptId);
  if (!a || !canMarkRide(s, by) || !canSeeAppointment(s, by, a)) { audit(s, by, "denied", "change whether a ride is needed"); return false; }
  if (on) a.ride = { ...(a.ride ?? {}), needed: true };
  else delete a.ride;
  audit(s, by, "updated", `the ride to an appointment on ${a.date} (${on ? "needed" : "not needed"})`);
  return true;
}

/** CC-461 AC1: "I'll drive". Refused if someone else already said so (the first one counts). */
export function claimRide(s: State, by: string, apptId: string) {
  const a = s.appointments.find((x) => x.id === apptId);
  if (!a?.ride?.needed || !canDrive(s, by, a)) { audit(s, by, "denied", "offer to drive"); return false; }
  if (a.ride.by && a.ride.by !== by) { audit(s, by, "denied", `offer to drive on ${a.date} (already covered)`); return false; }
  if (a.ride.by === by) return true;
  a.ride.by = by;
  a.ride.claimedAt = clock(s).toISOString();
  audit(s, by, "updated", `the ride to an appointment on ${a.date} (will drive)`);
  return true;
}

/** CC-461 AC2: "Can't make it". Back to Ride needed, and Guardian is told once. */
export function releaseRide(s: State, by: string, apptId: string) {
  const a = s.appointments.find((x) => x.id === apptId);
  if (!a?.ride?.by || a.ride.by !== by) { audit(s, by, "denied", "give up a ride"); return false; }
  const claimedAt = a.ride.claimedAt ?? "";
  delete a.ride.by;
  delete a.ride.claimedAt;
  audit(s, by, "updated", `the ride to an appointment on ${a.date} (can't make it)`);
  if (by !== GUARDIAN) {
    pushAlert(s, {
      key: `ride-release-${a.id}-${claimedAt}`, to: ["guardian"], severity: "info", title: "A ride needs a driver again",
      detail: `${nameOf(s, by)} can't drive Elder on ${weekday(a)} after all. The ride is open again.`, link: "/app/guardian/rides",
    });
  }
  return true;
}

/** CC-462: two days ahead, one calm note to Guardian about a ride no one has claimed. Run by evaluate(). */
export function runRideChecks(s: State) {
  const now = clock(s).getTime();
  for (const a of s.appointments) {
    if (a.status !== "scheduled" || !a.ride?.needed || a.ride.by || a.ride.noticeAt || a.elderPrivate) continue;
    const ms = startOf(a).getTime() - now;
    if (ms <= 0 || ms > NOTICE_HOURS * 3600_000) continue;
    a.ride.noticeAt = clock(s).toISOString();
    pushAlert(s, {
      key: `ride-uncovered-${a.id}`, to: ["guardian"] as Persona[], severity: "info", title: NOTICE_TITLE,
      detail: `No one has said they'll drive Elder on ${weekday(a)} yet.`, link: "/app/guardian/rides",
    });
  }
}

/** Where a ride page lives for this person. */
export const ridesPath = (memberId: string) => `/app/${personaOf(memberId) ?? "guardian"}/rides`;
