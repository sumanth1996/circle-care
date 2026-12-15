import type { CallRequest, Persona, State } from "./types";
import { audit, pushAlert } from "./store";
import { ELDER, GUARDIAN } from "./demo";
import { clock, nameOf, personaOf } from "./selectors";
import { roleOf } from "./policy";
import { uid } from "../lib/time";

// Sprint 50, CC-457 and CC-458: "Please call me".
// Elder taps Please call me and picks one person. That person gets one calm note, "Elder would like a call when you
// can". It is never an SOS: it is an ordinary info update, so it waits for Guardian's quiet hours and for each
// person's own summary choice (CC-445), with no sound, no urgency and no emergency words. The note carries no health
// detail. When they've called, they tap "I called" (or Guardian does), and Elder's home says "Called back". If no one
// has marked it after 24 hours, Elder sees a gentle "Ask someone else?". That check is worked out when the screen is
// read, so there is no timer behind it.

export const CALL_NOTE_TITLE = "Elder would like a call";
export const CALL_NOTE_TEXT = "Elder would like a call when you can.";
export const CALLED_BACK = "Called back";
export const ASK_SOMEONE_ELSE = "Ask someone else?";
/** Hours before Elder is offered to ask someone else. */
export const STALE_HOURS = 24;
/** Hours a "Called back" line stays on Elder's home. */
export const SHOW_CALLED_HOURS = 24;

/** The people Elder can ask: active members who use the app (they have a persona to get the note). */
export function callablePeople(s: State) {
  return s.members.filter((m) => m.status === "active" && m.id !== ELDER && !m.textOnly && personaOf(m.id));
}

export const requests = (s: State) => s.callRequests ?? [];
const hoursSince = (s: State, at: string) => (clock(s).getTime() - new Date(at).getTime()) / 3600_000;

/** Open requests (not called back, not moved to someone else). */
export const openRequests = (s: State) => requests(s).filter((r) => !r.closedAt && !r.movedTo);

/** What Elder's home shows for one request. */
export type CallLine = { id: string; to: string; name: string; state: "waiting" | "stale" | "called"; at: string };

/** CC-458: Elder's lines: open requests (waiting, or stale after 24 hours) and calls marked in the last day. */
export function elderCallLines(s: State): CallLine[] {
  return requests(s)
    .filter((r) => !r.movedTo && (!r.closedAt || hoursSince(s, r.closedAt) < SHOW_CALLED_HOURS))
    .map((r) => ({
      id: r.id, to: r.to, name: nameOf(s, r.to), at: r.closedAt ?? r.at,
      state: r.closedAt ? "called" as const : hoursSince(s, r.at) >= STALE_HOURS ? "stale" as const : "waiting" as const,
    }));
}

/** Requests one member may mark: the ones made to them, and every open one for Guardian. */
export function requestsFor(s: State, memberId: string) {
  return openRequests(s).filter((r) => r.to === memberId || roleOf(s, memberId) === "guardian");
}

function send(s: State, r: CallRequest) {
  const p = personaOf(r.to) as Persona;
  pushAlert(s, { key: `call-request-${r.id}`, to: [p], severity: "info", title: CALL_NOTE_TITLE, detail: CALL_NOTE_TEXT, link: `/app/${p}/alerts` });
}

/** CC-457: Elder asks one person to call. One open request per person: asking again changes nothing. */
export function requestCall(s: State, by: string, to: string): CallRequest | null {
  if (by !== ELDER || !callablePeople(s).some((m) => m.id === to)) { audit(s, by, "denied", "ask for a call"); return null; }
  const open = openRequests(s).find((r) => r.to === to);
  if (open) return open;
  const r: CallRequest = { id: uid("call"), to, at: clock(s).toISOString() };
  (s.callRequests ??= []).push(r);
  send(s, r);
  audit(s, by, "created", `a call request to ${nameOf(s, to)}`);
  return r;
}

/** CC-458: "I called". Only the person asked, or Guardian, may mark it. */
export function markCalled(s: State, by: string, id: string) {
  const r = openRequests(s).find((x) => x.id === id);
  if (!r || (r.to !== by && by !== GUARDIAN)) { audit(s, by, "denied", "mark a call request as called"); return false; }
  r.closedAt = clock(s).toISOString();
  r.closedBy = by;
  // The note has done its job, so it reads as read for the person who called.
  const p = personaOf(r.to);
  const note = s.alerts.find((a) => a.key === `call-request-${r.id}`);
  if (note && p && !note.read.includes(p)) note.read.push(p);
  audit(s, by, "updated", `a call request to ${nameOf(s, r.to)} (called back)`);
  return true;
}

/** CC-458: after 24 hours, Elder asks someone else. The old request moves to the new one. */
export function askSomeoneElse(s: State, by: string, id: string, to: string) {
  const r = openRequests(s).find((x) => x.id === id);
  if (!r || by !== ELDER || to === r.to || hoursSince(s, r.at) < STALE_HOURS) { audit(s, by, "denied", "ask someone else for a call"); return null; }
  const next = requestCall(s, by, to);
  if (next) r.movedTo = next.id;
  return next;
}
