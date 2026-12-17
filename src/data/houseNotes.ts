import type { HouseNote, HouseRoom, State } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { looksLikeCode } from "./memoryAids";
import { uid } from "../lib/time";

// Sprint 54: house notes for stand-in helpers.
// CC-413: Elder or Guardian keeps practical notes about Elder's home, grouped by room, so a stand-in helper finds
// things without a phone call. A note that looks like a code or password is refused, with a hint to write who to ask
// instead: codes never live here. CC-414: a note can be Family only. A paid caregiver never gets it, on any screen,
// because every read goes through canSeeHouseNote.

export const TEXT_MAX = 280;
export const ROOMS: { key: HouseRoom; label: string }[] = [
  { key: "kitchen", label: "Kitchen" },
  { key: "living", label: "Living room" },
  { key: "bedroom", label: "Bedroom" },
  { key: "bathroom", label: "Bathroom" },
  { key: "outside", label: "Outside" },
  { key: "other", label: "Other" },
];
export const roomLabel = (r: HouseRoom) => ROOMS.find((x) => x.key === r)?.label ?? "Other";
export const CODE_PROBLEM = "Please don't store codes or passwords here. Write who to ask instead, like \"Ask Guardian for the door code\".";
export const EMPTY = "No house notes yet";

const ROOM_KEYS = new Set(ROOMS.map((r) => r.key));
const clean = (t: string) => t.replace(/\s+/g, " ").trim();

/** Why a house note can't be saved, or null. */
export function houseNoteProblem(text: string): string | null {
  const t = clean(text);
  if (!t) return "Write the note first.";
  if (t.length > TEXT_MAX) return `Keep the note to ${TEXT_MAX} characters.`;
  if (looksLikeCode(t)) return CODE_PROBLEM;
  return null;
}

/** CC-414: a Family-only note is never shown to a paid caregiver. */
export function canSeeHouseNote(s: State, viewer: string, n: HouseNote) {
  if (!can(s, viewer, "read", "houseNotes")) return false;
  return n.audience === "everyone" || roleOf(s, viewer) !== "pro";
}

export const canWriteHouseNotes = (s: State, who: string) => can(s, who, "write", "houseNotes");

/** CC-413: the notes this person may see, grouped by room in the fixed room order. Empty rooms are left out. */
export function notesByRoom(s: State, viewer: string) {
  const mine = (s.houseNotes ?? []).filter((n) => canSeeHouseNote(s, viewer, n));
  return ROOMS.map((r) => ({ room: r.key, label: r.label, notes: mine.filter((n) => n.room === r.key).sort((a, b) => a.at.localeCompare(b.at)) }))
    .filter((g) => g.notes.length > 0);
}

/** CC-413, CC-414: add a note. Returns it, or null when refused. The log never holds the words. */
export function addHouseNote(s: State, by: string, room: HouseRoom, text: string, audience: HouseNote["audience"] = "everyone"): HouseNote | null {
  if (!allowed(s, by, "write", "houseNotes")) return null;
  if (!ROOM_KEYS.has(room) || houseNoteProblem(text)) return null;
  const n: HouseNote = { id: uid("hn"), room, text: clean(text), audience: audience === "family" ? "family" : "everyone", by, at: clock(s).toISOString() };
  (s.houseNotes ??= []).push(n);
  audit(s, by, "created", `a house note (${n.audience === "family" ? "Family only" : "Everyone"})`);
  return n;
}

/** Change a note's words, room or who sees it. Elder or Guardian. */
export function editHouseNote(s: State, by: string, id: string, edit: Partial<Pick<HouseNote, "room" | "text" | "audience">>) {
  const n = (s.houseNotes ?? []).find((x) => x.id === id);
  if (!n || !allowed(s, by, "write", "houseNotes")) return false;
  if (edit.text !== undefined && houseNoteProblem(edit.text)) return false;
  if (edit.room !== undefined && !ROOM_KEYS.has(edit.room)) return false;
  if (edit.text !== undefined) n.text = clean(edit.text);
  if (edit.room !== undefined) n.room = edit.room;
  if (edit.audience !== undefined) n.audience = edit.audience === "family" ? "family" : "everyone";
  n.editedAt = clock(s).toISOString();
  audit(s, by, "updated", `a house note (${n.audience === "family" ? "Family only" : "Everyone"})`);
  return true;
}

export function removeHouseNote(s: State, by: string, id: string) {
  if (!allowed(s, by, "write", "houseNotes")) return false;
  const before = (s.houseNotes ?? []).length;
  s.houseNotes = (s.houseNotes ?? []).filter((x) => x.id !== id);
  if (s.houseNotes.length === before) return false;
  audit(s, by, "removed", "a house note");
  return true;
}
