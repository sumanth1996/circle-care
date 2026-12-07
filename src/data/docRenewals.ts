import type { State, DocRenewal } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, todayOf } from "./selectors";
import { inQuietHours } from "./everyday";
import { minutesOfDay, uid } from "../lib/time";
import { daysUntil, expiryStatus, fromToday, isDay, shortDate, EXPIRY_LABEL, type ExpiryStatus } from "./expiry";

// Sprint 41: Renewal reminders for documents (CC-157). Dummy data only.
// In Guardian's Documents list (Notes & documents), Guardian adds a document by its name and renewal date only: no
// upload, no photo, no document number. Calm reminders go out 60, 30 and 7 days before, never in quiet hours, and the
// Calendar shows a yellow "Renew [name]" on the day. Renewed, with a new date, stops the old reminders and starts new
// ones. The list is Guardian's alone: nothing in the app shares it yet. The audit log never names a document.

/* ---------------- Wording ---------------- */

export const NAME_MAX = 40;
export const SECTION_TITLE = "Renewal dates";
export const NAME_HINT = "Just the name, like Elder's photo ID. Leave out any document number.";
export const NUMBER_PROBLEM = "Leave out numbers like the document number. The name is enough.";
export const LINK = "/app/guardian/notes#renewals";
/** Reminders go out this many days before the renewal date, one at each. */
export const THRESHOLDS = [60, 30, 7] as const;
/** From the first reminder on, a document shows Expires soon. */
export const SOON_DAYS = THRESHOLDS[0];
export const REMINDER_TITLE = "You have a reminder from Circle Care";
export const AUDIT_NAME = "a document renewal date";

/** The Calendar entry on the renewal date. */
export const calendarTitle = (name: string) => `Renew ${name}`;

const iso = (s: State) => clock(s).toISOString();
const clean = (name: string) => name.trim().replace(/\s+/g, " ");

/* ---------------- Reading ---------------- */

export const renewalsOf = (s: State) => s.docRenewals ?? [];

/** Whether someone sees the renewal list, its reminders and its Calendar entries: Guardian only. */
export const showsRenewals = (s: State, viewer: string) => can(s, viewer, "read", "docs.renewals");

/** Soonest renewal date first, then A to Z. */
export const sortedRenewals = (s: State) => [...renewalsOf(s)].sort((a, b) => a.renewOn.localeCompare(b.renewOn) || a.name.localeCompare(b.name));

/** What a viewer sees on one Calendar day: nothing unless they can read the list. */
export const renewalsOn = (s: State, viewer: string, day: string): DocRenewal[] =>
  showsRenewals(s, viewer) ? sortedRenewals(s).filter((r) => r.renewOn === day) : [];

export const renewalStatus = (s: State, r: Pick<DocRenewal, "renewOn">): ExpiryStatus => expiryStatus(todayOf(s), r.renewOn, SOON_DAYS);
export const renewalLabel = (s: State, r: Pick<DocRenewal, "renewOn">) => EXPIRY_LABEL[renewalStatus(s, r)];

/** "Renew by Mar 3, in 30 days" or "Renewal date was Mar 3, 2 days ago". */
export function renewalLine(s: State, r: DocRenewal) {
  const today = todayOf(s);
  const when = `${shortDate(r.renewOn, today)}, ${fromToday(today, r.renewOn)}`;
  return renewalStatus(s, r) === "expired" ? `Renewal date was ${when}` : `Renew by ${when}`;
}

/* ---------------- Writing (Guardian only) ---------------- */

/** A run of 4 or more digits, even with spaces or dashes between them, reads as a document number. */
const looksLikeNumber = (name: string) => /\d(?:[\s-]?\d){3,}/.test(name);

/** Why a name can't be saved, or null when it can. */
export function nameProblem(s: State, name: string, except?: string): string | null {
  const n = clean(name);
  if (!n) return "Add the document's name.";
  if (n.length > NAME_MAX) return `Keep the name to ${NAME_MAX} characters.`;
  if (looksLikeNumber(n)) return NUMBER_PROBLEM;
  if (renewalsOf(s).some((r) => r.id !== except && r.name.toLowerCase() === n.toLowerCase())) return "That document is already on the list.";
  return null;
}

/** Why a renewal date can't be saved, or null when it can. */
export function dateProblem(s: State, day: string): string | null {
  if (!isDay(day)) return "Pick the renewal date.";
  if (day < todayOf(s)) return "Pick today or a later date.";
  return null;
}

/** CC-157 criterion 1: Guardian adds a document by its name and renewal date only. Audited without its name. */
export function addRenewal(s: State, by: string, name: string, renewOn: string): DocRenewal | null {
  if (!allowed(s, by, "write", "docs.renewals")) return null;
  if (nameProblem(s, name) || dateProblem(s, renewOn)) return null;
  const r: DocRenewal = { id: uid("rn"), name: clean(name), renewOn, by, at: iso(s) };
  s.docRenewals = [...renewalsOf(s), r];
  audit(s, by, "created", AUDIT_NAME);
  return r;
}

/**
 * CC-157 criterion 3: Renewed, with the new date. The reminders for the old date stop (any still unread are marked
 * read and their keys carry the old date), and new ones go out before the new date.
 */
export function markRenewed(s: State, by: string, id: string, renewOn: string) {
  if (!allowed(s, by, "write", "docs.renewals")) return false;
  const r = renewalsOf(s).find((x) => x.id === id);
  if (!r || dateProblem(s, renewOn) || renewOn <= r.renewOn) return false;
  settleReminders(s, r);
  r.renewOn = renewOn;
  r.renewedBy = by;
  r.renewedAt = iso(s);
  audit(s, by, "updated", `${AUDIT_NAME} (renewed)`);
  return true;
}

/** Guardian takes a document off the list. Its reminders stop. */
export function removeRenewal(s: State, by: string, id: string) {
  if (!allowed(s, by, "write", "docs.renewals")) return false;
  const r = renewalsOf(s).find((x) => x.id === id);
  if (!r) return false;
  settleReminders(s, r);
  s.docRenewals = renewalsOf(s).filter((x) => x.id !== id);
  audit(s, by, "removed", AUDIT_NAME);
  return true;
}

/* ---------------- CC-157 criterion 2: calm reminders at 60, 30 and 7 days ---------------- */

const keyPrefix = (r: DocRenewal) => `renew-${r.id}-`;
const keyFor = (r: DocRenewal, days: number) => `renew-${r.id}-${r.renewOn}-${days}`;

/** Every reminder sent about this document so far is marked read. */
function settleReminders(s: State, r: DocRenewal, keep?: string) {
  for (const a of s.alerts) if (a.key?.startsWith(keyPrefix(r)) && a.key !== keep && !a.read.includes("guardian")) a.read.push("guardian");
}

/** The reminder due now, by how many days are left: 60, 30 or 7. Null before the first one and after the date. */
export function dueReminder(today: string, renewOn: string): number | null {
  const left = daysUntil(today, renewOn);
  if (left < 0) return null;
  const reached = THRESHOLDS.filter((t) => left <= t);
  return reached.length ? Math.min(...reached) : null;
}

/**
 * One reminder at each of 60, 30 and 7 days before the renewal date, to Guardian only, never during Guardian's quiet hours
 * (it waits for the morning). If the app wasn't opened for a while, only the latest one due goes out, and a new one
 * marks the one before it read, so there's never more than one waiting.
 */
export function runRenewals(s: State) {
  const list = renewalsOf(s);
  if (!list.length || inQuietHours(s.settings.quietHours, minutesOfDay(clock(s)))) return;
  const today = todayOf(s);
  for (const r of list) {
    const t = dueReminder(today, r.renewOn);
    if (t === null) continue;
    const key = keyFor(r, t);
    if (s.alerts.some((a) => a.key === key)) continue;
    settleReminders(s, r, key);
    const left = daysUntil(today, r.renewOn);
    pushAlert(s, {
      key, to: ["guardian"], severity: "info", title: REMINDER_TITLE,
      detail: `Renew ${r.name} by ${shortDate(r.renewOn, today)}${left === 0 ? ", today" : left === 1 ? ", tomorrow" : `, in ${left} days`}.`,
      link: LINK,
    });
  }
}
