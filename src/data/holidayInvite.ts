import type { Member, State } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, todayOf } from "./selectors";
import { holidayState, liveHolidays, planEnd } from "./visits";
import { ROLE_NAME } from "./onCall";

// Sprint 58: a holiday invite card from the visits planner (CC-555) and the link that opens the holiday plan (CC-556).
// Dummy profiles only. Days and role names only: never why, never how Elder is.
// CC-555: Guardian taps "Make an invite card" on the visit plan and sees the holiday days nobody has yet, and who is
// coming on the others by role, with "Copy link". Circle Care sends nothing: Guardian copies the link and shares it.
// The link is the circle's own invite link for that person (/app/invite/<member>) with a holiday-plan target, so the
// invite's 72-hour expiry and any reset still apply.
// CC-556: opening it as a new member lands on the holiday visit plan once they accept; someone already in the circle
// goes straight there; an expired or reset invite says calmly to ask Guardian for a new link. The target is checked
// against a fixed list of in-app pages, so a link can never send anyone elsewhere.

/** The only places an invite link may lead, by key. Anything else is ignored. */
export const TARGETS = { holiday: "visits?plan=holiday" } as const;
export type InviteTarget = keyof typeof TARGETS;

/** Same as the invite page (CC-17): an invitation lasts 72 hours. */
export const INVITE_HOURS = 72;

export const EXPIRED = "This invite link has expired or was reset. Please ask Guardian for a new link.";
export const NOTHING_SENT = "Circle Care doesn't send this. Copy the link and share it yourself.";
export const NO_OPEN_DAYS = "Every holiday on the plan has someone with Elder.";

/** CC-556: only a key on the fixed list counts. */
export function safeTarget(raw: string | null | undefined): InviteTarget | null {
  return raw && Object.prototype.hasOwnProperty.call(TARGETS, raw) ? (raw as InviteTarget) : null;
}

/** Who a holiday invite can be for: family members, pending or already in. Caregivers plan shifts, not visits. */
export const inviteePeople = (s: State) => s.members.filter((m) => m.role === "family" && (m.status === "active" || m.status === "pending"));

export type InviteStatus = "member" | "pending" | "expired";

/** CC-556: where an invite stands. A reset (revoked or removed) invite reads as expired. */
export function inviteStatus(s: State, memberId: string): InviteStatus {
  const m = member(s, memberId);
  if (!m || m.status === "revoked") return "expired";
  if (m.status === "active") return "member";
  if (m.invitedAt && clock(s).getTime() - new Date(m.invitedAt).getTime() > INVITE_HOURS * 3600000) return "expired";
  return "pending";
}

/** CC-556: the in-app page a target opens for this member's role. Always one of TARGETS, under /app. */
export function landingFor(m: Pick<Member, "role"> | undefined, target: InviteTarget) {
  const p = m?.role === "guardian" ? "guardian" : "family";
  return `/app/${p}/${TARGETS[target]}`;
}

/** The path the link opens (the app adds its own address in front). */
export const invitePath = (memberId: string, target: InviteTarget = "holiday") => `/app/invite/${encodeURIComponent(memberId)}?to=${target}`;

export type CardDay = { date: string; name: string; open: boolean; roles: string[] };

/** CC-555 AC1, AC2: the holiday days on the plan, with role names of who is coming. Nothing else. */
export function cardDays(s: State, viewer: string): CardDay[] {
  if (!can(s, viewer, "read", "visits")) return [];
  const today = todayOf(s);
  return liveHolidays(s).filter((h) => h.date >= today && h.date <= planEnd(s)).map((h) => {
    const st = holidayState(s, h, viewer);
    const roles = st.kind === "covered" ? [...new Set(st.who.map((id) => { const m = member(s, id); return m ? ROLE_NAME[m.role] : "Someone"; }))] : [];
    return { date: h.date, name: h.label || "Holiday", open: st.kind !== "covered", roles };
  });
}

/** The open days, soonest first, for the plan's marks (CC-556 AC1). */
export const openDays = (s: State, viewer: string) => cardDays(s, viewer).filter((d) => d.open);

/** CC-555 AC3: Guardian copies the link. Nothing is sent; the copy is in the access log, with no names. */
export function copyHolidayLink(s: State, by: string, memberId: string): string | null {
  if (roleOf(s, by) !== "guardian") { audit(s, by, "denied", "make a holiday invite link"); return null; }
  if (!allowed(s, by, "approve", "visits") || !allowed(s, by, "invite", "circle")) return null;
  if (!inviteePeople(s).some((m) => m.id === memberId)) { audit(s, by, "denied", "make a holiday invite link for someone who can't plan visits"); return null; }
  if (inviteStatus(s, memberId) === "expired") { audit(s, by, "denied", "make a holiday invite link from an expired invite"); return null; }
  audit(s, by, "created", "a holiday invite link (copied by Guardian, nothing sent)");
  return invitePath(memberId);
}
