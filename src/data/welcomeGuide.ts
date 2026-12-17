import type { HelpRequest, Member, State } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { canSeeHelp } from "./help";
import { ELDER } from "./demo";

// Sprint 54: a short welcome for new members.
// CC-415: when someone accepts an invite, the next time they open Circle Care a 3-step guide shows: who is in the
// circle, open help requests they can take, and what Elder shares with them. Every step is built from what that
// member can already see (the same can() checks as "See what they see"), so the guide never shows anything extra.
// CC-416: Guardian may write a short welcome note for step 1; with none, a plain default shows.

export const NOTE_MAX = 400;
export const DEFAULT_WELCOME = "Welcome to the circle. Thank you for helping. Take a look around, and ask Guardian if anything is unclear.";
export const STEPS = ["Who's in the circle", "Where you can help", "What Elder shares with you"] as const;

/** What a member can be shown in step 3, as resource and plain label. Read access only, never more. */
export const SHARE_ITEMS: { res: Parameters<typeof can>[3]; label: string }[] = [
  { res: "schedule", label: "Elder's day plan" },
  { res: "meds", label: "Medicine list" },
  { res: "appointments", label: "Appointments" },
  { res: "contacts", label: "Contacts" },
  { res: "aboutMe", label: "What matters to Elder" },
  { res: "notes", label: "Care notes" },
  { res: "houseNotes", label: "House notes" },
];

const clean = (t: string) => t.replace(/\s+/g, " ").trim();

/** CC-415: whether this member should see the guide now. */
export function guideDue(s: State, memberId: string) {
  const m = s.members.find((x) => x.id === memberId);
  return !!m && m.status === "active" && !!m.guideDue && can(s, memberId, "read", "welcomeGuide");
}

/** CC-415: accepting an invite makes the guide due once. Elder and Guardian never need it. */
export function markGuideDue(m: Member) {
  if (m.role === "elder" || m.role === "guardian") return;
  m.guideDue = true;
  delete m.guideDoneAt;
}

/** Finish or skip the guide. It doesn't come back. */
export function finishGuide(s: State, memberId: string) {
  const m = s.members.find((x) => x.id === memberId);
  if (!m || !m.guideDue) return false;
  delete m.guideDue;
  m.guideDoneAt = clock(s).toISOString();
  return true;
}

/** CC-416: the words step 1 shows. */
export const welcomeText = (s: State) => s.welcomeNote?.text || DEFAULT_WELCOME;

/** CC-416: Guardian saves (or clears, with empty text) the welcome note. Plain text only. */
export function setWelcomeNote(s: State, by: string, text: string) {
  if (!allowed(s, by, "write", "welcomeGuide")) return false;
  const t = clean(text);
  if (t.length > NOTE_MAX) return false;
  if (!t) delete s.welcomeNote; else s.welcomeNote = { text: t, by, at: clock(s).toISOString() };
  audit(s, by, "updated", "the welcome note for new members");
  return true;
}

const ROLE_WORD: Record<Member["role"], string> = { elder: "Elder", guardian: "Guardian", family: "Family", pro: "Caregiver" };

/** CC-415: the three steps, each from what this member can already see. */
export function guideFor(s: State, viewer: string) {
  const people = can(s, viewer, "read", "circle")
    ? s.members.filter((m) => m.status === "active").map((m) => ({ id: m.id, role: ROLE_WORD[m.role], you: m.id === viewer }))
    : [];
  const help: HelpRequest[] = can(s, viewer, "read", "help")
    ? (s.help ?? []).filter((h) => h.status === "open" && canSeeHelp(s, viewer, h)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    : [];
  const shared = SHARE_ITEMS.filter((x) => can(s, viewer, "read", x.res)).map((x) => x.label);
  return { note: welcomeText(s), people, help, shared, role: roleOf(s, viewer), elder: ELDER };
}
