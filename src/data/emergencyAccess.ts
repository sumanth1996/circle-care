import type { EmergencyGrant, EmergencyReason, State } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, emergencyGrantFor, onShift, roleOf } from "./policy";
import { clock, nameOf } from "./selectors";
import { uid } from "../lib/time";

// Sprint 48, CC-348: break-glass emergency access.
// A paid caregiver in the circle who is off shift presses Emergency access, picks a reason from a fixed list and
// confirms. The emergency card and the medicine list open read-only for 60 minutes. Who, when and why go in the audit
// log; Elder and Guardian hear at once, with no health details and no reason in the title. Access ends by time
// alone (policy.ts). A third use in 30 days asks Guardian to review. Anyone outside the circle sees no button, and the
// permission check refuses them.

export const GRANT_MIN = 60;
export const REVIEW_AFTER = 3;
export const REVIEW_DAYS = 30;

export const REASONS: { key: EmergencyReason; label: string }[] = [
  { key: "help-now", label: "Elder needs help right now" },
  { key: "paramedics", label: "Paramedics are asking" },
  { key: "medicine-question", label: "An urgent medicine question" },
  { key: "cant-reach-guardian", label: "I can't reach Guardian" },
];
export const reasonLabel = (r: EmergencyReason) => REASONS.find((x) => x.key === r)?.label ?? "Emergency";

/** Who sees the button: an active paid caregiver in the circle who isn't checked in to a visit right now. */
export function canBreakGlass(s: State, by: string) {
  return roleOf(s, by) === "pro" && !onShift(s, by);
}

/** How many times this caregiver opened access in the last 30 days. */
export function usesIn30Days(s: State, by: string) {
  const from = clock(s).getTime() - REVIEW_DAYS * 86_400_000;
  return (s.emergencyGrants ?? []).filter((g) => g.by === by && Date.parse(g.at) >= from).length;
}

/** CC-348: open break-glass access. Returns the grant, or null when it's refused (refusals are logged). */
export function openEmergencyAccess(s: State, by: string, reason: EmergencyReason): EmergencyGrant | null {
  if (!allowed(s, by, "write", "emergencyAccess")) return null;
  if (!canBreakGlass(s, by) || !REASONS.some((x) => x.key === reason)) { audit(s, by, "denied", "open emergency access"); return null; }
  const live = emergencyGrantFor(s, by);
  if (live) return live;
  const now = clock(s);
  const g: EmergencyGrant = { id: uid("eg"), by, reason, at: now.toISOString(), expiresAt: new Date(now.getTime() + GRANT_MIN * 60_000).toISOString() };
  (s.emergencyGrants ??= []).push(g);
  audit(s, by, "created", `emergency access for ${GRANT_MIN} minutes (reason: ${reasonLabel(reason)})`);
  pushAlert(s, { to: ["elder", "guardian"], severity: "warning", title: "Emergency access was opened", detail: `${nameOf(s, by)} opened the emergency card and medicine list for ${GRANT_MIN} minutes. Reason given: ${reasonLabel(reason)}.`, link: "/app/guardian/privacy", key: `eg-${g.id}` });
  const uses = usesIn30Days(s, by);
  if (uses >= REVIEW_AFTER) pushAlert(s, { to: ["guardian"], severity: "warning", title: "Please review emergency access", detail: `${nameOf(s, by)} has used emergency access ${uses} times in 30 days.`, link: "/app/guardian/privacy", key: `eg-review-${by}-${uses}` });
  return g;
}

/** The caregiver ends access early. It stops at once. */
export function endEmergencyAccess(s: State, by: string) {
  const g = emergencyGrantFor(s, by);
  if (!g) return;
  g.endedAt = clock(s).toISOString();
  g.endedHow = "ended";
  audit(s, by, "updated", "emergency access (ended early)");
}

/** Notes the end of access that ran out, so the log reads clearly. Access already stopped by time (policy.ts). */
export function runEmergencyExpiry(s: State) {
  const now = clock(s).toISOString();
  for (const g of s.emergencyGrants ?? []) {
    if (g.endedAt || g.expiresAt > now) continue;
    g.endedAt = g.expiresAt;
    g.endedHow = "expired";
    audit(s, g.by, "updated", "emergency access (ended after 60 minutes)");
  }
}

/** Minutes left on a caregiver's access, or 0. */
export function minutesLeft(s: State, by: string) {
  const g = emergencyGrantFor(s, by);
  return g ? Math.max(1, Math.ceil((Date.parse(g.expiresAt) - clock(s).getTime()) / 60_000)) : 0;
}

/** For Elder and Guardian: every use, newest first. */
export function emergencyLog(s: State, viewer: string) {
  if (!can(s, viewer, "read", "emergencyAccess")) return [];
  return [...(s.emergencyGrants ?? [])].reverse();
}
