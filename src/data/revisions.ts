import type { CareNote, CareTask, Revision, State } from "./types";
import { audit } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { ref } from "./phiRefs";
import { canEditNote, canEditTask, canSeeNote } from "./trash";
import { uid } from "../lib/time";

// Sprint 51, CC-433: History of changes.
// Every edit to a note or a care task writes a revision in the same change as the edit itself: who, when, which
// fields changed, and the values before and after. Item history shows the latest 50, newest first. Someone who can't
// see the item can't reach its history either: the history checks the item's own rule every time it is read.
// CC-477 adds family chat edits (see circleMessages.ts).

export const HISTORY_MAX = 50;
export const NOTE_MAX = 2000;

/** The field names people read in History. */
export const FIELD_LABEL: Record<string, string> = {
  text: "Words", visibility: "Who can see it", title: "Name", time: "Time", recurrence: "How often", assignee: "Who does it",
};

export const fieldsLine = (r: Pick<Revision, "fields">) => r.fields.map((f) => FIELD_LABEL[f] ?? f).join(", ");

/** Write one revision. The caller has already checked permission and made the change. */
export function recordRevision(s: State, r: Omit<Revision, "id" | "at">) {
  (s.revisions ??= []).push({ ...r, id: uid("rv"), at: clock(s).toISOString() });
}

/** Which of these fields differ, with their before and after values. */
function diff<T extends object>(before: T, after: Partial<T>, keys: (keyof T & string)[]) {
  const fields: string[] = [];
  const b: Record<string, string> = {}, a: Record<string, string> = {};
  for (const k of keys) {
    if (!(k in after) || after[k] === undefined) continue;
    const was = String(before[k] ?? ""), now = String(after[k] ?? "");
    if (was === now) continue;
    fields.push(k); b[k] = was; a[k] = now;
  }
  return { fields, before: b, after: a };
}

export type NoteEdit = Partial<Pick<CareNote, "text" | "visibility">>;

/** CC-433: change a note. Its writer or Guardian, as for deleting it. */
export function editNote(s: State, by: string, noteId: string, edit: NoteEdit) {
  const n = s.notes.find((x) => x.id === noteId);
  if (!n) return false;
  if (!canEditNote(s, by, n)) { audit(s, by, "denied", "edit a note"); return false; }
  const clean: NoteEdit = {};
  if (edit.text !== undefined) {
    const t = edit.text.trim();
    if (!t || t.length > NOTE_MAX) return false;
    clean.text = t;
  }
  if (edit.visibility !== undefined) {
    // Making a note Guardian-only needs the private-notes right; only Guardian has it.
    if (edit.visibility === "guardian" && !can(s, by, "write", "notes.private")) { audit(s, by, "denied", "make a note Guardian-only"); return false; }
    clean.visibility = edit.visibility;
  }
  const d = diff(n, clean, ["text", "visibility"]);
  if (!d.fields.length) return false;
  Object.assign(n, clean);
  recordRevision(s, { kind: "note", itemId: n.id, by, ...d });
  audit(s, by, "updated", `a note (${d.fields.join(", ")})`);
  return true;
}

export type TaskEdit = Partial<Pick<CareTask, "title" | "time" | "recurrence" | "assignee">>;

/** CC-433: change a care task. Elder or Guardian, as for deleting it. */
export function editTask(s: State, by: string, taskId: string, edit: TaskEdit) {
  const t = s.tasks.find((x) => x.id === taskId);
  if (!t) return false;
  if (!canEditTask(s, by)) { audit(s, by, "denied", "edit a care task"); return false; }
  const clean: TaskEdit = { ...edit };
  if (clean.title !== undefined) { clean.title = clean.title.trim(); if (!clean.title || clean.title.length > 120) return false; }
  if (clean.time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clean.time)) return false;
  const d = diff(t, clean, ["title", "time", "recurrence", "assignee"]);
  if (!d.fields.length) return false;
  Object.assign(t, clean);
  recordRevision(s, { kind: "task", itemId: t.id, by, ...d });
  audit(s, by, "updated", `${ref("task", t.id)} (${d.fields.join(", ")})`);
  return true;
}

/** Whether this person may see this item, and so its history. */
export function canSeeItem(s: State, viewerId: string, kind: Revision["kind"], itemId: string) {
  if (kind === "note") {
    const n = s.notes.find((x) => x.id === itemId);
    return !!n && canSeeNote(s, viewerId, n);
  }
  if (kind === "task") return !!s.tasks.find((x) => x.id === itemId) && can(s, viewerId, "read", "tasks");
  // Chat history is for Guardian alone (CC-477).
  return roleOf(s, viewerId) === "guardian" && can(s, viewerId, "read", "chat") && s.chat.messages.some((m) => m.id === itemId);
}

/** CC-433: an item's history as this person may see it: latest 50, newest first. Empty when they can't see the item. */
export function historyFor(s: State, viewerId: string, kind: Revision["kind"], itemId: string): Revision[] {
  if (!canSeeItem(s, viewerId, kind, itemId)) return [];
  return (s.revisions ?? []).filter((r) => r.kind === kind && r.itemId === itemId)
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, HISTORY_MAX);
}

/** How many changes an item has had, for the History button. 0 when the viewer can't see it. */
export const historyCount = (s: State, viewerId: string, kind: Revision["kind"], itemId: string) => historyFor(s, viewerId, kind, itemId).length;

/**
 * Sprint 54, CC-434: bring back an earlier version of a note. It sets the note's text to the text before that change
 * and records the restore as a new history entry, so nothing is lost. Only someone who may edit the note.
 */
export function restoreNoteVersion(s: State, by: string, revisionId: string) {
  const r = (s.revisions ?? []).find((x) => x.id === revisionId && x.kind === "note");
  if (!r) return false;
  const n = s.notes.find((x) => x.id === r.itemId);
  if (!n || !canEditNote(s, by, n)) { audit(s, by, "denied", "restore a note version"); return false; }
  const before = (r.before as { text?: string }).text;
  if (typeof before !== "string" || before === n.text) return false;
  return editNote(s, by, n.id, { text: before });
}
