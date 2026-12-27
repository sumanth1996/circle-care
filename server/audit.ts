// Audit trail (CC-185). Callers pass only masked details: last four digits,
// field names, counts. This module refuses obviously sensitive values as a
// second line of defence.

import type { Queryable } from "./db";

export type AuditAction =
  | "account.created" | "auth.signin" | "auth.failed" | "auth.locked" | "auth.signout"
  | "profile.updated" | "ssn.set" | "ssn.changed" | "ssn.duplicate"
  | "photo.updated" | "photo.removed"
  | "bank.added" | "bank.replaced"
  | "card.added" | "card.removed" | "card.primary"
  | "nonprod.blocked" | "audit.exported"
  | "ratelimit.exceeded"
  | "auth.signout_all" | "password.changed" | "password.reset_requested" | "password.reset" | "email.undeliverable"
  | "auth.challenge" | "auth.mfa_failed" | "mfa.locked" | "mfa.enrolled" | "mfa.recovery_used" | "mfa.enrol_password_wrong"
  | "mfa.reset_requested" | "mfa.reset_wait_started" | "mfa.reset_cancelled" | "mfa.reset_completed"
  | "security.reviewed"
  | "preview.refused" // Sprint 47, CC-385
  | "auth.signout_device" | "timezone.updated" // Sprint 49, CC-432, CC-441
  | "session.extended" // Sprint 50, CC-465
  | "passkey.added" | "passkey.removed" // Sprint 51, CC-382
  | "mfa.codes_replaced" // Sprint 65, CC-614
  // Sprint 69: the recovery sheet (CC-695 to CC-700), and proof that it's still you (CC-702). Never the key or a code.
  | "sheet.made" | "sheet.replaced" | "sheet.removed" | "sheet.code_wrong" | "sheet.wait_started" | "sheet.wait_stopped"
  | "sheet.password_set" | "sheet.recovered" | "sheet.undone" | "proof.failed"
  | "email.confirmed" | "password.reset_wait" | "password.wait_stopped" | "sheet.wait_skipped"; // Sprint 70, CC-705. Never the address.

/** A standalone run of 9+ digits (SSN, account or card number) or a dashed SSN. Hex hashes don't match. */
export const LOOKS_SENSITIVE = /(^|[^0-9a-z])\d{9,}([^0-9a-z]|$)|\b\d{3}-\d{2}-\d{4}\b/i;

export async function audit(q: Queryable, e: { action: AuditAction; actor?: string | null; subject?: string | null; detail?: Record<string, unknown>; at?: Date }) {
  const detail = e.detail ?? {};
  const json = JSON.stringify(detail);
  if (LOOKS_SENSITIVE.test(json)) throw new Error("Refusing to write unmasked digits to the audit log");
  await q.query(
    "INSERT INTO audit_events (at, actor_user_id, subject_user_id, action, detail) VALUES ($1, $2, $3, $4, $5::jsonb)",
    [e.at ?? new Date(), e.actor ?? null, e.subject ?? e.actor ?? null, e.action, json],
  );
}

const LIMIT_LABEL: Record<string, string> = { ssn: "Social Security number changes", profile: "profile changes", photo: "photo changes", payments: "payment-method changes", vault: "payment details entered", account: "account changes" };

/** Plain-language descriptions for My account → Security (CC-185). */
export function describe(action: string, d: Record<string, unknown>): string {
  switch (action) {
    case "account.created": return "Account created";
    case "auth.signin": return d.method === "passkey" ? "Signed in with a passkey" : d.secondStep === "recovery_code" ? "Signed in with a recovery code" : d.secondStep ? "Signed in with a code from your authenticator app" : "Signed in";
    case "auth.challenge": return "Password accepted — waiting for the sign-in code";
    case "auth.mfa_failed": return "Wrong sign-in code entered";
    case "mfa.locked": return "Sign-in codes paused for 15 minutes after 5 wrong codes";
    case "mfa.enrolled": return "Two-step sign-in turned on (authenticator app)";
    case "mfa.enrol_password_wrong": return "Wrong password entered while setting up two-step sign-in";
    case "mfa.recovery_used": return `A recovery code was used — ${d.remaining} left`;
    case "mfa.codes_replaced": return "New recovery codes made. The old ones no longer work";
    case "sheet.made": return `Recovery sheet made (${d.waitDays}-day wait)`;
    case "sheet.replaced": return `New recovery sheet made (${d.waitDays}-day wait). The old one no longer works`;
    case "sheet.removed": return "Recovery sheet removed. It no longer works";
    case "sheet.code_wrong": return "Someone used your recovery sheet with a wrong authenticator code";
    case "sheet.wait_started": return `Someone used your recovery sheet. A ${d.waitDays}-day wait started`;
    case "sheet.wait_stopped": return "Waiting recovery stopped. The sheet it used no longer works";
    case "sheet.password_set": return "New password chosen with your recovery sheet and an authenticator code. Every device signed out";
    case "sheet.recovered": return "Account recovered with your recovery sheet after the wait. Every device signed out";
    case "sheet.undone": return "Recovery undone. The earlier sign-in is back and every device was signed out";
    case "proof.failed": return "A check that it's still you didn't pass";
    case "mfa.reset_requested": return "Someone with your password asked to reset two-step sign-in — a confirm link was emailed";
    case "mfa.reset_wait_started": return `Reset of two-step sign-in confirmed by email — it can be finished after a ${d.waitHours}-hour wait`;
    case "mfa.reset_cancelled": return d.by === "password" ? "Waiting reset of two-step sign-in cancelled because the password changed" : "Waiting reset of two-step sign-in cancelled";
    case "mfa.reset_completed": return "Two-step sign-in reset after the wait — every device signed out";
    case "auth.failed": return "Sign-in attempt with a wrong password";
    case "auth.locked": return "Sign-in locked for 15 minutes after too many attempts";
    case "auth.signout": return "Signed out";
    case "auth.signout_device": return d.current ? `Signed out on this ${d.device}` : `Signed out another device (${d.device})`;
    case "timezone.updated": return `Time zone set to ${d.timeZone}`;
    case "session.extended": return "Stayed signed in";
    case "passkey.added": return typeof d.label === "string" ? `Passkey added (${d.label})` : "Passkey added";
    case "passkey.removed": return typeof d.label === "string" ? `Passkey removed (${d.label})` : "Passkey removed";
    case "profile.updated": return `Profile updated (${(d.fields as string[] | undefined)?.join(", ") ?? "details"})`;
    case "ssn.set": return `Social Security number ending ${d.last4} added`;
    case "ssn.changed": return `Social Security number changed to one ending ${d.last4}`;
    case "ssn.duplicate": return "Someone tried to use a Social Security number that's already on another account";
    case "photo.updated": return "Profile photo updated";
    case "photo.removed": return "Profile photo removed";
    case "bank.added": return `Bank account ending ${d.last4} added`;
    case "bank.replaced": return `Bank account replaced — now ending ${d.last4}`;
    case "card.added": return `${d.brand} ending ${d.last4} added`;
    case "card.removed": return `${d.brand} ending ${d.last4} removed`;
    case "card.primary": return `${d.brand} ending ${d.last4} is now your primary payment method`;
    case "nonprod.blocked": return `A non-test ${d.field} was blocked in this test environment`;
    case "audit.exported": return "Masked audit export generated";
    case "security.reviewed": return `Weekly security activity review marked done by ${d.reviewer ?? "a reviewer"}`;
    case "auth.signout_all": return `Signed out everywhere (${d.sessions} ${d.sessions === 1 ? "device" : "devices"})`;
    case "password.changed": return d.method === "passkey" ? "Password changed after a passkey check. Other devices signed out" : "Password changed — other devices signed out";
    case "password.reset_requested": return "Someone asked for a password reset link";
    case "password.reset": return d.method === "after_wait" ? "Password reset with an emailed link, after the wait. Every device signed out" : "Password reset with an emailed link — every device signed out";
    case "password.reset_wait": return `A new password was chosen with an emailed link. It starts working after a ${d.waitHours}-hour wait`;
    case "password.wait_stopped": return "Waiting new password stopped. Nothing changed";
    case "email.confirmed": return "Email address confirmed";
    case "sheet.wait_skipped": return "Your recovery sheet was used with a link sent to your email, so there was no wait";
    case "email.undeliverable": return "An account email couldn't be sent";
    case "ratelimit.exceeded": return `Too many ${LIMIT_LABEL[String(d.limit)] ?? "requests"} in a short time — paused for a while`;
    default: return action;
  }
}
