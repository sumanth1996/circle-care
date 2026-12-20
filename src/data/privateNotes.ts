import type { PrivateNote, State } from "./types";
import { allowed, audit } from "./store";
import { can } from "./policy";
import { clock } from "./selectors";
import { CHAT_MAX, inChat } from "./everyday";
import { sendChat } from "./everydayActions";
import { matchesSafeWord } from "./safeWord";
import { fmtShortDay, uid, ymd } from "../lib/time";

// Sprint 61: My notes. Dummy profiles only.
// CC-567 AC1: a member's private note shows a lock and "Only you can see this". Nobody else, Elder included, can open,
// change or delete it: a try is refused as if it isn't there, and the refusal is in the access log. AC2: when the
// member leaves the circle or is removed, their private notes go with them (circleExit.ts calls dropNotesOf). AC3: an
// empty list says "Jot something down. Only you will see it." AC4: adding, changing and deleting are in the access log
// without the words. The words never go into the activity log, a download or search: those read other lists.
// CC-568 AC1: "Share with circle", after a confirm, posts a copy to the family chat through the chat's own path
// (sendChat), and the note shows "Shared on <date>". AC2: the chat's rules apply to the copy exactly as to any message:
// Elder's sharing choices and who is in the chat (the chat's own check), the family safe word, and the health-word check
// the screen runs first. AC3: cancelling posts nothing, and the note itself stays private after sharing.

export const NOTE_MAX = CHAT_MAX;
export const ONLY_YOU = "Only you can see this";
export const EMPTY = "Jot something down. Only you will see it.";
export const SHARE = "Share with circle";
export const SHARE_TITLE = "Share this note with the circle?";
export const SHARE_BODY = "A copy goes to the family chat, where everyone in the chat can read it. This note stays private to you.";
export const SHARED_TOAST = "Shared with the circle";

const now = (s: State) => clock(s).toISOString();
const list = (s: State) => s.privateNotes ?? [];
const clean = (t: string) => t.replace(/\r\n?/g, "\n").trim().slice(0, NOTE_MAX);

/** The viewer's own notes, newest first. Never anyone else's. */
export function myNotes(s: State, viewer: string): PrivateNote[] {
  if (!can(s, viewer, "read", "privateNotes")) return [];
  return list(s).filter((n) => n.by === viewer).sort((a, b) => (b.updatedAt ?? b.at).localeCompare(a.updatedAt ?? a.at));
}

/** One note, for its author only. Anyone else gets nothing, as if it weren't there, and the try is logged. */
export function openNote(s: State, viewer: string, id: string): PrivateNote | null {
  const n = list(s).find((x) => x.id === id);
  if (!n || n.by !== viewer || !can(s, viewer, "read", "privateNotes")) { audit(s, viewer, "denied", "open a private note"); return null; }
  return n;
}

const own = (s: State, by: string, id: string, what: string) => {
  const n = list(s).find((x) => x.id === id);
  if (!n || n.by !== by) { audit(s, by, "denied", what); return null; }
  return allowed(s, by, "write", "privateNotes") ? n : null;
};

/** CC-567 AC1, AC4: add a note. The log says a note was added, never what it says. */
export function addNote(s: State, by: string, text: string): PrivateNote | null {
  const t = clean(text);
  if (!t) return null;
  if (!allowed(s, by, "write", "privateNotes")) return null;
  const n: PrivateNote = { id: uid("pn"), by, text: t, at: now(s) };
  s.privateNotes = [...list(s), n];
  audit(s, by, "created", "a private note");
  return n;
}

export function editNote(s: State, by: string, id: string, text: string): boolean {
  const n = own(s, by, id, "change a private note");
  const t = clean(text);
  if (!n || !t) return false;
  if (t === n.text) return true;
  n.text = t;
  n.updatedAt = now(s);
  audit(s, by, "updated", "a private note");
  return true;
}

export function deleteNote(s: State, by: string, id: string): boolean {
  const n = own(s, by, id, "delete a private note");
  if (!n) return false;
  s.privateNotes = list(s).filter((x) => x.id !== id);
  audit(s, by, "removed", "a private note");
  return true;
}

/** CC-568: why a note can't be shared now, or null when it can. The chat's own rules decide. */
export function cantShare(s: State, by: string, n: PrivateNote): string | null {
  if (n.by !== by) return "Only the person who wrote this note can share it.";
  if (!inChat(s, by) || !can(s, by, "write", "chat")) return "You can't post in the family chat right now, so this note can't be shared.";
  if (n.text.length > CHAT_MAX) return `A chat message can be up to ${CHAT_MAX} characters. Make the note shorter to share it.`;
  if (matchesSafeWord(s, n.text)) return "This note holds the family safe word, which never goes in the chat. Edit the note to share it.";
  return null;
}

/** CC-568 AC1: post a copy to the family chat through the chat's own path. The note itself stays private. */
export function shareNote(s: State, by: string, id: string): boolean {
  const n = own(s, by, id, "share a private note");
  if (!n) return false;
  if (!sendChat(s, by, n.text)) return false;
  n.sharedAt = now(s);
  audit(s, by, "created", "a copy of a private note in the family chat");
  return true;
}

/** "Shared on Mon, Dec 21", Pacific time as the app keeps it. */
export const sharedLine = (n: PrivateNote) => (n.sharedAt ? `Shared on ${fmtShortDay(ymd(new Date(n.sharedAt)))}` : "");

/** CC-567 AC2: a member who leaves or is removed takes their private notes with them. */
export function dropNotesOf(s: State, memberId: string) {
  const before = list(s).length;
  const kept = list(s).filter((n) => n.by !== memberId);
  if (kept.length === before) return 0;
  s.privateNotes = kept;
  audit(s, "system", "removed", "private notes of a member who is no longer in the circle");
  return before - kept.length;
}
