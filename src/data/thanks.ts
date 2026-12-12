import type { State, ThanksNote } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { roleOf } from "./policy";
import { clock, nameOf, personaOf } from "./selectors";
import { uid } from "../lib/time";

// Sprint 47: Say thanks (CC-386, CC-387).
// CC-386: Elder or Guardian thanks whoever finished a help request or a day's care task. A ready note, or her own
// words up to 140 characters, after the health-detail check. Only the helper reads the note, in the app; everyone
// else sees a "Thanked" mark. One note per finished job from each sender.
// CC-387: My thanks lists the notes someone got, newest first, with sender and date. Only its owner sees it.

export const THANKS_MAX = 140;
export const READY_NOTES = [
  "Thank you, this made my day easier.",
  "Thank you for being there. It means a lot.",
  "Thank you for your help. I'm grateful.",
] as const;
export const THANKED = "Thanked";
export const MY_THANKS_TITLE = "My thanks";
export const MY_THANKS_EMPTY = "No thank-you notes yet. When someone thanks you for your help, it shows here.";

export type ThanksKind = ThanksNote["kind"];

/** The ref for one day's care task. */
export const taskRef = (taskId: string, date: string) => `${taskId}@${date}`;

/** Who finished the help or the task, or null when it isn't finished. */
export function helperOf(s: State, kind: ThanksKind, ref: string): string | null {
  if (kind === "help") {
    const h = s.help.find((x) => x.id === ref);
    if (!h || h.status !== "done") return null;
    return h.doneBy ?? h.claimedBy ?? null;
  }
  const at = ref.lastIndexOf("@");
  if (at < 1) return null;
  const taskId = ref.slice(0, at);
  const date = ref.slice(at + 1);
  const log = [...s.taskLogs].reverse().find((l) => l.taskId === taskId && l.date === date);
  return log?.by ?? null;
}

/** Whether this job already has a thank-you note, from anyone. */
export const isThanked = (s: State, kind: ThanksKind, ref: string) => (s.thanks ?? []).some((t) => t.kind === kind && t.ref === ref);

/** Whether `by` already thanked this job. */
const sentBy = (s: State, by: string, kind: ThanksKind, ref: string) => (s.thanks ?? []).some((t) => t.kind === kind && t.ref === ref && t.from === by);

/** Whether `by` may thank whoever finished this job now. Elder or Guardian only, never themselves, once. */
export function canThank(s: State, by: string, kind: ThanksKind, ref: string): boolean {
  const role = roleOf(s, by);
  if (role !== "elder" && role !== "guardian") return false;
  const helper = helperOf(s, kind, ref);
  if (!helper || helper === by) return false;
  return !sentBy(s, by, kind, ref);
}

/** Why a note can't go, in plain words, or null. */
export function thanksProblem(note: string): string | null {
  const t = note.trim();
  if (!t) return "Pick a note or write a few words.";
  if (t.length > THANKS_MAX) return `Keep it to ${THANKS_MAX} characters.`;
  return null;
}

/** CC-386: send a thank-you note. Returns the note, or null when it can't go (refusals are logged). */
export function sendThanks(s: State, by: string, kind: ThanksKind, ref: string, note: string): ThanksNote | null {
  if (!allowed(s, by, "write", "thanks")) return null;
  if (thanksProblem(note) || !canThank(s, by, kind, ref)) {
    audit(s, by, "denied", "send a thank-you note");
    return null;
  }
  const to = helperOf(s, kind, ref)!;
  const t: ThanksNote = { id: uid("ty"), kind, ref, from: by, to, note: note.trim(), at: clock(s).toISOString() };
  (s.thanks ??= []).push(t);
  audit(s, by, "created", "a thank-you note");
  const p = personaOf(to);
  // The lock screen says only that someone said thanks; the note is read in the app.
  if (p) pushAlert(s, { to: [p], severity: "info", title: "Someone said thank you", detail: `${nameOf(s, by)} sent you a thank-you note.`, link: `/app/${p}/thanks`, key: `thanks-${t.id}` });
  return t;
}

/** CC-387: the notes `me` got, newest first. Nobody else's. */
export const myThanks = (s: State, me: string) => (s.thanks ?? []).filter((t) => t.to === me).sort((a, b) => b.at.localeCompare(a.at));

/** CC-387: opening My thanks marks the notes seen. */
export function markThanksSeen(s: State, me: string) {
  const now = clock(s).toISOString();
  for (const t of s.thanks ?? []) if (t.to === me && !t.seenAt) t.seenAt = now;
}
