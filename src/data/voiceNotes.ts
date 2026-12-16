import type { State, VoiceNote } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, nameOf, personaOf } from "./selectors";
import { uid } from "../lib/time";

// Sprint 52: voice notes (CC-491) and listening to them (CC-492).
// CC-491: anyone in the circle records a short voice note, up to 60 seconds, for everyone or for one person. Without a
// microphone (or with it refused), they type a short note instead. The sound is kept encrypted on this device; the
// record keeps only who, when, how long and who it's for.
// CC-492: a note plays at 0.75x, 1x or 1.5x. Playing it marks it Listened for that person. Anyone can answer with a
// voice note or a short text. Elder can delete any note for everyone; the sound is wiped and the line says so.

export const MAX_SECONDS = 60;
export const TEXT_MAX = 280;
export const SPEEDS = [0.75, 1, 1.5] as const;
export const EVERYONE = "all";
export const NO_MIC = "Your microphone isn't available, so type a short note instead.";
export const DELETED = "Elder deleted this note.";
export const EMPTY = "No voice notes yet.";

const live = (s: State) => (s.voiceNotes ?? []);

export const canSeeNote = (s: State, viewer: string, n: VoiceNote) =>
  can(s, viewer, "read", "voiceNotes") && (n.to === EVERYONE || n.to === viewer || n.by === viewer);

/** Newest first. Deleted notes stay as a line so replies still make sense. */
export function notesFor(s: State, viewer: string): VoiceNote[] {
  return live(s).filter((n) => canSeeNote(s, viewer, n)).sort((a, b) => b.at.localeCompare(a.at));
}

export function recipients(s: State, by: string) {
  return s.members.filter((m) => m.status === "active" && m.id !== by && roleOf(s, m.id));
}

export function noteProblem(s: State, input: { kind: "voice" | "text"; to: string; seconds?: number; text?: string }) {
  if (input.to !== EVERYONE && !s.members.some((m) => m.id === input.to && m.status === "active")) return "Pick who it's for.";
  if (input.kind === "voice") {
    if (!input.seconds || input.seconds < 1) return "That recording was too short.";
    if (input.seconds > MAX_SECONDS) return `Keep it to ${MAX_SECONDS} seconds.`;
    return null;
  }
  if (!input.text?.trim()) return "Write your note.";
  if (input.text.trim().length > TEXT_MAX) return `Keep it to ${TEXT_MAX} characters.`;
  return null;
}

/** CC-491/492: add a note or a reply. The screen stores the sound under the returned id. */
export function addNote(s: State, by: string, input: { id?: string; kind: "voice" | "text"; to: string; seconds?: number; text?: string; replyTo?: string }): VoiceNote | null {
  if (!allowed(s, by, "write", "voiceNotes") || noteProblem(s, input)) return null;
  const parent = input.replyTo ? live(s).find((n) => n.id === input.replyTo && canSeeNote(s, by, n)) : undefined;
  if (input.replyTo && !parent) return null;
  const to = parent ? (parent.by === by ? parent.to : parent.to === EVERYONE ? EVERYONE : parent.by) : input.to;
  const n: VoiceNote = {
    id: input.id && /^vn[\w-]{4,40}$/.test(input.id) && !live(s).some((x) => x.id === input.id) ? input.id : uid("vn"), kind: input.kind, to, by, at: clock(s).toISOString(), listenedBy: [by],
    ...(input.kind === "voice" ? { seconds: Math.round(input.seconds!) } : { text: input.text!.trim() }),
    ...(parent ? { replyTo: parent.id } : {}),
  };
  (s.voiceNotes ??= []).push(n);
  audit(s, by, "created", n.kind === "voice" ? "a voice note" : "a short note");
  const to2 = (to === EVERYONE ? s.members.filter((m) => m.status === "active" && m.id !== by).map((m) => m.id) : [to]).map(personaOf).filter((p): p is NonNullable<typeof p> => !!p);
  if (to2.length) pushAlert(s, { key: `voice-${n.id}`, to: to2, severity: "info", title: `${nameOf(s, by)} left you a note`, detail: "Open Circle Care to hear it.", link: "/app/voice-notes" });
  return n;
}

/** CC-492: playing a note marks it Listened for this person. */
export function markListened(s: State, by: string, id: string) {
  const n = live(s).find((x) => x.id === id);
  if (!n || n.deletedAt || !canSeeNote(s, by, n) || n.listenedBy.includes(by)) return false;
  n.listenedBy = [...n.listenedBy, by];
  return true;
}

export const listened = (n: VoiceNote, viewer: string) => n.listenedBy.includes(viewer);
export const unheard = (s: State, viewer: string) => notesFor(s, viewer).filter((n) => !n.deletedAt && !listened(n, viewer)).length;

/** CC-492: Elder deletes a note for everyone. Returns the id whose stored sound the screen must wipe. */
export function deleteNote(s: State, by: string, id: string): string | null {
  const n = live(s).find((x) => x.id === id && !x.deletedAt);
  if (!n || !allowed(s, by, "delete", "voiceNotes")) return null;
  n.deletedAt = clock(s).toISOString(); n.deletedBy = by;
  delete n.text;
  audit(s, by, "removed", "a note for everyone");
  return n.id;
}

export const fmtSeconds = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
