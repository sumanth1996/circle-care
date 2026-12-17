import type { State, VisitMessage } from "./types";
import { allowed, audit } from "./store";
import { can } from "./policy";
import { clock } from "./selectors";
import { liveVisits } from "./visits";
import { ELDER } from "./demo";
import { uid } from "../lib/time";

// Sprint 55, CC-472: a short message on a visit, like "Bringing the photo album". Only whoever planned the visit
// writes it: plain text, up to 80 characters. It shows on Elder's countdown to that visit. "Hide message" stops it
// showing; the visit itself doesn't change.

export const TEXT_MAX = 80;
export const HIDE = "Hide message";

const clean = (t: string) => t.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();

export function messageProblem(text: string): string | null {
  const t = clean(text);
  if (!t) return "Write a few words first.";
  if (t.length > TEXT_MAX) return `Keep it to ${TEXT_MAX} characters.`;
  return null;
}

/** The message on a visit, while Elder hasn't hidden it. */
export const messageFor = (s: State, visitId: string): VisitMessage | undefined =>
  (s.visitMessages ?? []).find((m) => m.visitId === visitId && !m.hiddenAt);

/** What the visitor last wrote on their own visit, hidden or not (they aren't told it was hidden). */
export const ownMessage = (s: State, by: string, visitId: string) => (s.visitMessages ?? []).find((m) => m.visitId === visitId && m.by === by);

/** CC-472: the visitor adds or changes the message on their own visit. Empty text takes it off. */
export function setVisitMessage(s: State, by: string, visitId: string, text: string) {
  const v = liveVisits(s).find((x) => x.id === visitId);
  if (!v || !allowed(s, by, "write", "visitMessages")) return false;
  if (v.by !== by) { audit(s, by, "denied", "write on someone else's visit"); return false; }
  const rest = (s.visitMessages ?? []).filter((m) => m.visitId !== visitId);
  if (!clean(text)) {
    if (rest.length === (s.visitMessages ?? []).length) return false;
    s.visitMessages = rest;
    audit(s, by, "removed", "a message on a visit");
    return true;
  }
  if (messageProblem(text)) return false;
  const m: VisitMessage = { id: uid("vm"), visitId, text: clean(text), by, at: clock(s).toISOString() };
  s.visitMessages = [...rest, m];
  audit(s, by, "updated", "a message on a visit");
  return true;
}

/** CC-472: Elder taps "Hide message". Only Elder. */
export function hideVisitMessage(s: State, by: string, id: string) {
  if (by !== ELDER) { audit(s, by, "denied", "hide a message on Elder's countdown"); return false; }
  const m = (s.visitMessages ?? []).find((x) => x.id === id);
  if (!m || m.hiddenAt || !can(s, by, "respond", "visitMessages")) return false;
  m.hiddenAt = clock(s).toISOString();
  audit(s, by, "updated", "a message on a visit (hidden)");
  return true;
}
