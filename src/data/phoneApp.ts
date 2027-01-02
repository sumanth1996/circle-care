// Sprint 72, CC-99: how the iPhone app was opened. The phone checks the face or the passcode itself and only says yes or
// no, so a note holds the time and the way, never anything about the face or the passcode. Opening it with Face ID is the
// ordinary way and isn't noted.
import type { AuditEvent, State } from "./types";
import { append } from "./audit";
import { meId } from "./selectors";
import { uid } from "../lib/time";

export type UnlockNote = { at: string; how: "passcode" | "failed" };

export const UNLOCK_TEXT: Record<UnlockNote["how"], string> = {
  passcode: "a note: the phone app was opened with the passcode",
  failed: "a note: an unlock of the phone app didn't work",
};
/** What the phone's own list says for each. */
export const UNLOCK_LINE: Record<UnlockNote["how"], string> = { passcode: "Opened with the phone's passcode", failed: "Unlock didn't work" };

/** Adds notes kept while the circle was locked to the activity record, with the time each one happened. */
export function noteUnlocks(s: State, notes: UnlockNote[]) {
  for (const n of notes) append(s.audit, { id: uid("a"), at: n.at, actorId: s.persona ? meId(s.persona) : "system", action: "created", resource: UNLOCK_TEXT[n.how] });
}

/** The notes in the activity record, newest first. */
export function unlockNotes(s: State): { id: string; at: string; how: UnlockNote["how"] }[] {
  const how = (e: AuditEvent) => (Object.keys(UNLOCK_TEXT) as UnlockNote["how"][]).find((k) => UNLOCK_TEXT[k] === e.resource);
  return s.audit.flatMap((e) => { const h = how(e); return h ? [{ id: e.id, at: e.at, how: h }] : []; }).sort((a, b) => b.at.localeCompare(a.at));
}
