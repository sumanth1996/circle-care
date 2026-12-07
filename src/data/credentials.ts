import type { State, Credential, CredentialName, Member } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, member, personaOf, todayOf } from "./selectors";
import { inQuietHours } from "./everyday";
import { minutesOfDay, uid } from "../lib/time";
import { daysUntil, expiryStatus, isDay, shortDate, EXPIRY_LABEL, type ExpiryStatus } from "./expiry";

// Sprint 41: Caregiver credentials (CC-171). Dummy data only.
// Guardian keeps each paid caregiver's HCA registration, CPR, TB screening and training hours: a name and the date it
// expires, and who entered it. Never a document, a number or a result. Each shows Current, Expires soon or Expired.
// 30 days before a credential expires, Guardian and that caregiver each get one calm reminder, outside quiet hours.
// An expired credential keeps that caregiver off new shifts, rotas and swaps (rota.ts) until Guardian enters the new
// date; shifts they already have stay, flagged. The list is Guardian's alone, and the audit log never says which
// credential or date, because Elder reads the access log.

/* ---------------- Wording ---------------- */

export const CREDENTIAL_NAMES: readonly CredentialName[] = ["HCA registration", "CPR", "TB screening", "Training hours"];
export const PAGE_TITLE = "Caregiver credentials";
export const LINK = "/app/guardian/credentials";
/** Days before the expiry date that a credential shows Expires soon, and the reminder goes out. */
export const SOON_DAYS = 30;
export const REMINDER_TITLE = "You have a reminder from Circle Care";
export const AUDIT_NAME = "a caregiver credential";

const iso = (s: State) => clock(s).toISOString();
const rank = (c: Credential) => CREDENTIAL_NAMES.indexOf(c.name);

/* ---------------- Reading ---------------- */

export const credentialsOf = (s: State) => s.credentials ?? [];

/** Whether someone sees credentials at all: Guardian only. */
export const showsCredentials = (s: State, viewer: string) => can(s, viewer, "read", "careCredentials");

/** Paid caregivers whose credentials Guardian keeps: every professional caregiver who hasn't been removed. */
export const paidCaregivers = (s: State): Member[] => s.members.filter((m) => m.role === "pro" && m.status !== "revoked");

/** One caregiver's credentials, in the order of CREDENTIAL_NAMES. */
export const credentialsFor = (s: State, memberId: string) =>
  credentialsOf(s).filter((c) => c.memberId === memberId).sort((a, b) => rank(a) - rank(b));

/** Names this caregiver has no date for yet. */
export const missingFor = (s: State, memberId: string) =>
  CREDENTIAL_NAMES.filter((n) => !credentialsOf(s).some((c) => c.memberId === memberId && c.name === n));

export const statusOf = (s: State, c: Pick<Credential, "expiresOn">): ExpiryStatus => expiryStatus(todayOf(s), c.expiresOn, SOON_DAYS);
export const statusLabel = (s: State, c: Pick<Credential, "expiresOn">) => EXPIRY_LABEL[statusOf(s, c)];

/** "CPR, expires Mar 3" or "CPR, expired Mar 3". */
export function credentialLine(s: State, c: Credential) {
  const when = shortDate(c.expiresOn, todayOf(s));
  return `${c.name}, ${statusOf(s, c) === "expired" ? "expired" : "expires"} ${when}`;
}

/** A caregiver's expired credentials, the one that expired first on top. */
export const expiredFor = (s: State, memberId: string) =>
  credentialsFor(s, memberId).filter((c) => statusOf(s, c) === "expired").sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || rank(a) - rank(b));

/** A caregiver's credentials that expire within 30 days, soonest first. */
export const soonFor = (s: State, memberId: string) =>
  credentialsFor(s, memberId).filter((c) => statusOf(s, c) === "soon").sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || rank(a) - rank(b));

/** How many credentials have expired, across every paid caregiver: the count beside Guardian's menu item. */
export const expiredCount = (s: State) => paidCaregivers(s).reduce((n, m) => n + expiredFor(s, m.id).length, 0);

/**
 * CC-171 criterion 4: why this person can't go on a new shift, or null when they can. Only paid caregivers have
 * credentials; anyone else is never held back by this.
 * "Caregiver's CPR expired on Mar 3. Renew it to add Caregiver to new shifts."
 */
export function shiftBlock(s: State, memberId: string | null | undefined): string | null {
  if (!memberId) return null;
  const m = member(s, memberId);
  if (!m || m.role !== "pro") return null;
  const c = expiredFor(s, memberId)[0];
  if (!c) return null;
  return `${m.short}'s ${c.name} expired on ${shortDate(c.expiresOn, todayOf(s))}. Renew it to add ${m.short} to new shifts.`;
}

/** A short flag for a shift someone already has: "CPR expired". Null when nothing has expired. */
export function shiftFlag(s: State, memberId: string | null | undefined): string | null {
  if (!memberId || member(s, memberId)?.role !== "pro") return null;
  const list = expiredFor(s, memberId);
  return list.length ? `${list.map((c) => c.name).join(", ")} expired` : null;
}

/* ---------------- Writing (Guardian only) ---------------- */

/** Why a credential can't be saved, or null when it can. */
export function credentialProblem(s: State, memberId: string, name: string, expiresOn: string): string | null {
  if (!paidCaregivers(s).some((m) => m.id === memberId)) return "Pick a paid caregiver.";
  if (!CREDENTIAL_NAMES.includes(name as CredentialName)) return "Pick a credential.";
  if (!isDay(expiresOn)) return "Pick the date it expires.";
  return null;
}

/**
 * CC-171 criterion 2: Guardian adds a credential. Only its name, the expiry date and who entered it are kept, and the
 * change is audited without saying which. One of each name per caregiver: a second one is a renewal.
 */
export function addCredential(s: State, by: string, memberId: string, name: CredentialName, expiresOn: string): Credential | null {
  if (!allowed(s, by, "write", "careCredentials")) return null;
  if (credentialProblem(s, memberId, name, expiresOn)) return null;
  if (credentialsOf(s).some((c) => c.memberId === memberId && c.name === name)) return null;
  const c: Credential = { id: uid("cred"), memberId, name, expiresOn, by, at: iso(s) };
  s.credentials = [...credentialsOf(s), c];
  audit(s, by, "created", AUDIT_NAME);
  return c;
}

/**
 * CC-171 criterion 2: Guardian renews a credential with its new expiry date. The reminders for the old date stop;
 * a new one goes out 30 days before the new date. Audited without saying which.
 */
export function renewCredential(s: State, by: string, id: string, expiresOn: string) {
  if (!allowed(s, by, "write", "careCredentials")) return false;
  const c = credentialsOf(s).find((x) => x.id === id);
  if (!c || !isDay(expiresOn) || expiresOn === c.expiresOn) return false;
  settleReminders(s, c);
  c.expiresOn = expiresOn;
  c.renewedBy = by;
  c.renewedAt = iso(s);
  audit(s, by, "updated", `${AUDIT_NAME} (renewed)`);
  return true;
}

/** Guardian takes a credential off the list, for one entered by mistake. */
export function removeCredential(s: State, by: string, id: string) {
  if (!allowed(s, by, "write", "careCredentials")) return false;
  const c = credentialsOf(s).find((x) => x.id === id);
  if (!c) return false;
  settleReminders(s, c);
  s.credentials = credentialsOf(s).filter((x) => x.id !== id);
  audit(s, by, "removed", AUDIT_NAME);
  return true;
}

/* ---------------- CC-171 criterion 3: one reminder each, 30 days out ---------------- */

const guardianKey = (c: Credential) => `cred-g-${c.id}-${c.expiresOn}`;
const caregiverKey = (c: Credential) => `cred-c-${c.id}-${c.expiresOn}`;

/** Reminders about this credential's current date are marked read: it was renewed or removed. */
function settleReminders(s: State, c: Credential) {
  const keys = new Set([guardianKey(c), caregiverKey(c)]);
  for (const a of s.alerts) if (a.key && keys.has(a.key)) for (const p of a.to) if (!a.read.includes(p)) a.read.push(p);
}

/**
 * Within 30 days of a credential's expiry date, Guardian and that caregiver each get one in-app reminder naming the
 * credential and the date. Nothing goes out during Guardian's quiet hours: it waits for the morning. The keys carry
 * the date, so each date is reminded once and a renewed credential is reminded again before its new date. A
 * caregiver without their own app view (Respite caregiver in the demo) isn't sent one; Guardian still is.
 */
export function runCredentials(s: State) {
  const list = credentialsOf(s);
  if (!list.length || inQuietHours(s.settings.quietHours, minutesOfDay(clock(s)))) return;
  const today = todayOf(s);
  for (const c of list) {
    const m = member(s, c.memberId);
    if (!m || m.role !== "pro" || m.status === "revoked") continue;
    const left = daysUntil(today, c.expiresOn);
    if (left < 0 || left > SOON_DAYS) continue;
    const when = shortDate(c.expiresOn, today);
    pushAlert(s, {
      key: guardianKey(c), to: ["guardian"], severity: "info", title: REMINDER_TITLE,
      detail: `${m.short}'s ${c.name} expires on ${when}. Add the new date once it's renewed.`, link: LINK,
    });
    const p = personaOf(c.memberId);
    if (p) {
      pushAlert(s, {
        key: caregiverKey(c), to: [p], severity: "info", title: REMINDER_TITLE,
        detail: `Your ${c.name} expires on ${when}. Let Guardian know the new date once it's renewed.`, link: `/app/${p}`,
      });
    }
  }
}
