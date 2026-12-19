import type { Appointment, State } from "./types";
import type { Resource } from "./policy";
import { audit } from "./store";
import { can, roleOf } from "./policy";
import { nameOf, todayOf } from "./selectors";

// Sprint 49, CC-109: Elder controls which clinic appointments are shared.
// In her Privacy Center Elder marks a clinic or specialist private. From that moment it's hidden from everyone
// else everywhere: the calendar, alerts, the evening recap, search, calendar feeds and the activity log. No title,
// time or place, not even a "private appointment" placeholder. Elder still sees it, with a private mark. Turning it
// back on restores it. Every view asks one shared check, canSeeAppointment.
//
// Sprint 49, CC-384: from a preview of what one member sees, Elder taps "Stop sharing this" and confirms. That part
// disappears from that member's view at once. It's Elder's own consent change, so it's saved even while previewing,
// and the log notes only who changed sharing and when.

/** The one shared check: whether someone may see this appointment at all. */
export function canSeeAppointment(s: State, viewerId: string, a: Pick<Appointment, "elderPrivate">) {
  if (!can(s, viewerId, "read", "appointments")) return false;
  return !a.elderPrivate || roleOf(s, viewerId) === "elder";
}

/** Appointments this person may see. */
export const visibleAppointments = (s: State, viewerId: string) => s.appointments.filter((a) => canSeeAppointment(s, viewerId, a));

/** The kinds of visit that happen at a clinic or a specialist, which Elder can keep private. */
const CLINIC_KINDS = new Set<Appointment["kind"]>(["doctor", "review", "lab"]);

/** The clinics and specialists Elder has marked private. */
export const privateClinics = (s: State) => s.settings.privateClinics ?? [];

/** Elder's clinics: each place with a visit from today on, or one she has marked private, with its upcoming visits. */
export function clinics(s: State) {
  const today = todayOf(s);
  const upcoming = s.appointments
    .filter((a) => CLINIC_KINDS.has(a.kind) && a.status === "scheduled" && a.date >= today)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const names = [...new Set([...upcoming.map((a) => a.provider), ...privateClinics(s)])];
  return names.map((provider) => ({ provider, private: privateClinics(s).includes(provider), visits: upcoming.filter((a) => a.provider === provider) }));
}

/** A visit added at a clinic Elder keeps private is private from the start. */
export function applyClinicPrivacy(s: State, a: Appointment) {
  if (privateClinics(s).includes(a.provider)) a.elderPrivate = true;
}

/** Only Elder keeps a clinic private or shares it again; every visit there, past and future, follows at once.
 *  The log never names the clinic, so others can't learn of it. */
export function setClinicPrivate(s: State, by: string, provider: string, on: boolean) {
  if (roleOf(s, by) !== "elder" || !provider) { audit(s, by, "denied", "change who sees a clinic's visits"); return false; }
  const list = privateClinics(s).filter((p) => p !== provider);
  if (on) list.push(provider);
  if (list.length) s.settings.privateClinics = list; else delete s.settings.privateClinics;
  for (const a of s.appointments) if (a.provider === provider) { if (on) a.elderPrivate = true; else delete a.elderPrivate; }
  audit(s, by, "updated", "clinic sharing");
  return true;
}

/** Only Elder keeps a visit private or shares it again. The log never names the visit, so others can't learn of it. */
export function setAppointmentPrivate(s: State, by: string, apptId: string, on: boolean) {
  const a = s.appointments.find((x) => x.id === apptId);
  if (roleOf(s, by) !== "elder" || !a) { audit(s, by, "denied", "change who sees an appointment"); return false; }
  if (!!a.elderPrivate === on) return true;
  if (on) a.elderPrivate = true; else delete a.elderPrivate;
  audit(s, by, "updated", "appointment sharing");
  return true;
}

/** Sprint 55: access-log lines about a wish list claim carry this tag (wishList.ts GIFT_TAG). */
export const GIFT_LINE = "[gift]";
/** Sprint 59, CC-546: access-log lines about a friendly hello carry this, so only Guardian's list shows them. */
export const HELLO_LINE = "[hello]";

/** Whether an audit line may be shown to this viewer: lines about a private visit are Elder's alone. */
export function auditLineVisible(s: State, viewerId: string, resource: string) {
  // Sprint 55, CC-369: who said they'd get a wish is never listed, so a gift stays a surprise, for Elder too.
  if (resource.includes(GIFT_LINE)) return false;
  // Sprint 59, CC-545, CC-546: a friendly hello would hint that someone went quiet, so only Guardian's list shows it.
  if (resource.includes(HELLO_LINE) && roleOf(s, viewerId) !== "guardian") return false;
  if (roleOf(s, viewerId) === "elder") return true;
  const ids = [...resource.matchAll(/\[appt:([^\]\s]+)\]/g)].map((m) => m[1]);
  return ids.every((id) => !s.appointments.find((a) => a.id === id)?.elderPrivate);
}

/* CC-384 ---------------------------------------------------------------------------------------------------------- */

/** The parts of the app Elder can stop sharing with one person from a preview. SOS and the emergency card stay. */
export const STOPPABLE: Resource[] = ["meds", "tasks", "appointments", "notes", "chat", "help", "schedule", "vitals", "wellbeing", "docs", "calls", "aboutMe", "visitCheckins", "contacts", "medHistory"];

/** CC-384: Elder stops sharing one part of the app with one member. Only Elder, only for someone else in the circle. */
export function stopSharing(s: State, by: string, memberId: string, resource: Resource) {
  const who = s.members.find((m) => m.id === memberId);
  if (roleOf(s, by) !== "elder" || !who || who.role === "elder" || !STOPPABLE.includes(resource)) { audit(s, by, "denied", "stop sharing"); return false; }
  const map = (s.settings.stopShared ??= {});
  const list = (map[memberId] ??= []);
  if (!list.includes(resource)) list.push(resource);
  audit(s, by, "updated", `sharing with ${nameOf(s, memberId)}`);
  return true;
}

/** Elder shares it again (from her Privacy Center). */
export function resumeSharing(s: State, by: string, memberId: string, resource: Resource) {
  if (roleOf(s, by) !== "elder") { audit(s, by, "denied", "share again"); return false; }
  const list = s.settings.stopShared?.[memberId];
  if (!list?.includes(resource)) return true;
  s.settings.stopShared![memberId] = list.filter((r) => r !== resource);
  if (!s.settings.stopShared![memberId].length) delete s.settings.stopShared![memberId];
  audit(s, by, "updated", `sharing with ${nameOf(s, memberId)}`);
  return true;
}

/** What Elder stopped sharing with each person, for her Privacy Center. */
export function stoppedFor(s: State, memberId: string) {
  return (s.settings.stopShared?.[memberId] ?? []) as Resource[];
}
