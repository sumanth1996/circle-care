import type { CareContact, ContactRole, ContactVisibility, Member, State } from "./types";
import { audit, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { uid } from "../lib/time";

// Sprint 49, CC-406, CC-407: the care team contacts book.
// Elder and Guardian keep the people and places that help with Elder's care in one book: name, role (pharmacy,
// doctor, agency...), phone, an optional email and a short note, grouped by role. Phones and emails are links. Adding
// and editing are logged. The people on Elder's emergency card are circle members: the book links to them rather
// than copying their numbers, so a changed number is never out of date in two places.
// CC-407: Elder decides who sees each contact: Guardian only, Guardian and family, or the whole circle (paid
// caregivers too). A new contact starts Guardian only. Her change applies at once and is logged.

export const ROLES: { key: ContactRole; label: string }[] = [
  { key: "doctor", label: "Doctors" },
  { key: "pharmacy", label: "Pharmacy" },
  { key: "clinic", label: "Clinics and hospitals" },
  { key: "agency", label: "Home care agency" },
  { key: "insurance", label: "Insurance (placeholder)" },
  { key: "neighbour", label: "Neighbours and friends" },
  { key: "other", label: "Other" },
];
export const roleLabel = (r: ContactRole) => ROLES.find((x) => x.key === r)?.label ?? "Other";

export const VISIBILITY: { key: ContactVisibility; label: string; hint: string }[] = [
  { key: "guardian", label: "Guardian only", hint: "Only you and Guardian see it." },
  { key: "family", label: "Guardian and family", hint: "Family members see it too. Paid caregivers don't." },
  { key: "everyone", label: "Everyone in the circle", hint: "Paid caregivers see it too." },
];
export const visibilityLabel = (v: ContactVisibility) => VISIBILITY.find((x) => x.key === v)?.label ?? "Guardian only";

export interface ContactInput { name: string; role: ContactRole; phone: string; email?: string; note?: string }

/** Why a contact can't be saved, or null. */
export function contactProblem(c: ContactInput): string | null {
  if (!c.name.trim()) return "Add a name.";
  if (c.name.trim().length > 80) return "Keep the name to 80 characters.";
  if (!ROLES.some((r) => r.key === c.role)) return "Pick a role.";
  const digits = c.phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return "Add a phone number with 7 to 15 digits.";
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) return "Check the email address.";
  if ((c.note ?? "").length > 200) return "Keep the note to 200 characters.";
  return null;
}

/** CC-407: whether this person may see this contact. */
export function canSeeContact(s: State, viewerId: string, c: CareContact) {
  if (!can(s, viewerId, "read", "contacts")) return false;
  const role = roleOf(s, viewerId);
  if (role === "elder" || role === "guardian") return true;
  if (role === "family") return c.visibility === "family" || c.visibility === "everyone";
  return c.visibility === "everyone";
}

/** The contacts this person may see, grouped by role in the book's order, each group sorted by name. */
export function contactsFor(s: State, viewerId: string) {
  const mine = (s.contacts ?? []).filter((c) => canSeeContact(s, viewerId, c));
  return ROLES.map((r) => ({ role: r.key, label: r.label, items: mine.filter((c) => c.role === r.key).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.items.length);
}

/** The emergency-card people the book links to (circle members on the escalation list). Read-only here. */
export function emergencyPeople(s: State, viewerId: string): Member[] {
  if (!can(s, viewerId, "read", "emergencyCard")) return [];
  return s.settings.escalation.map((id) => s.members.find((m) => m.id === id && m.status === "active")).filter((m): m is Member => !!m);
}

export const telOf = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** CC-406: add a contact. It starts Guardian only (CC-407). Returns its id, or null when refused. */
export function addContact(s: State, by: string, c: ContactInput): string | null {
  if (!allowed(s, by, "write", "contacts")) return null;
  if (contactProblem(c)) { audit(s, by, "denied", "add a contact (not valid)"); return null; }
  const now = clock(s).toISOString();
  const item: CareContact = { id: uid("ct"), name: c.name.trim(), role: c.role, phone: c.phone.trim(), email: c.email?.trim() || undefined, note: c.note?.trim() || undefined, visibility: "guardian", by, at: now };
  (s.contacts ??= []).push(item);
  audit(s, by, "created", `a contact (${roleLabel(c.role)})`);
  return item.id;
}

/** CC-406: edit a contact. Its visibility stays as Elder set it. */
export function editContact(s: State, by: string, id: string, c: ContactInput) {
  const item = s.contacts?.find((x) => x.id === id);
  if (!item || !allowed(s, by, "write", "contacts")) return false;
  if (contactProblem(c)) { audit(s, by, "denied", "edit a contact (not valid)"); return false; }
  Object.assign(item, { name: c.name.trim(), role: c.role, phone: c.phone.trim(), email: c.email?.trim() || undefined, note: c.note?.trim() || undefined, updatedAt: clock(s).toISOString() });
  audit(s, by, "updated", `a contact (${roleLabel(c.role)})`);
  return true;
}

/** CC-407: only Elder changes who sees a contact. It applies at once and is logged. */
export function setContactVisibility(s: State, by: string, id: string, v: ContactVisibility) {
  const item = s.contacts?.find((x) => x.id === id);
  if (!item || !VISIBILITY.some((x) => x.key === v) || !allowed(s, by, "respond", "contacts")) return false;
  item.visibility = v;
  audit(s, by, "updated", `who sees a contact (${visibilityLabel(v)})`);
  return true;
}
