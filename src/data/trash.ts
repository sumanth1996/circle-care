import type { CareNote, CareTask, State, TrashItem } from "./types";
import { audit } from "./store";
import { can, roleOf } from "./policy";
import { clock, nameOf, todayOf } from "./selectors";
import { ref } from "./phiRefs";
import { addDays, uid, ymd } from "../lib/time";

// Sprint 49, CC-429, CC-430: Recently deleted.
// Deleting a care task or a note moves it to Recently deleted for 30 days, with who deleted it and the day it goes
// for good. Moving it out of the list means every screen that reads tasks or notes stops showing it at once. Someone
// who couldn't see the item doesn't see it here either. The nightly run removes items after 30 days and logs it.
// CC-430: Restore puts it back exactly as it was, with a "Restored" message; the activity log shows who restored it.
// Restore is only offered to someone who could have deleted (edited) it.

export const KEEP_DAYS = 30;

/** Whether this person may delete (and so restore) a task: Elder or Guardian, or whoever added it. */
export function canEditTask(s: State, by: string) {
  const role = roleOf(s, by);
  return can(s, by, "write", "tasks") && (role === "elder" || role === "guardian");
}
/** A note: its writer, or Guardian. */
export function canEditNote(s: State, by: string, n: CareNote) {
  return can(s, by, "write", "notes") && (n.by === by || roleOf(s, by) === "guardian");
}
/** Whether this person may see a note at all (the Notes page's own rule). */
export function canSeeNote(s: State, viewerId: string, n: CareNote) {
  if (!can(s, viewerId, "read", "notes")) return false;
  return n.visibility === "everyone" || roleOf(s, viewerId) === "guardian" || n.by === viewerId;
}

export function canDeleteTask(s: State, by: string) { return canEditTask(s, by); }
export function canDeleteNote(s: State, by: string, noteId: string) {
  const n = s.notes.find((x) => x.id === noteId);
  return !!n && canEditNote(s, by, n);
}

function put(s: State, by: string, item: Omit<TrashItem, "id" | "deletedBy" | "deletedAt" | "purgeOn">) {
  const now = clock(s);
  (s.trash ??= []).push({ ...item, id: uid("tr"), deletedBy: by, deletedAt: now.toISOString(), purgeOn: ymd(addDays(now, KEEP_DAYS)) });
}

/** CC-429: delete a care task. It moves to Recently deleted. */
export function deleteTask(s: State, by: string, taskId: string) {
  const t = s.tasks.find((x) => x.id === taskId);
  if (!t) return false;
  if (!canEditTask(s, by)) { audit(s, by, "denied", "delete a care task"); return false; }
  s.tasks = s.tasks.filter((x) => x.id !== taskId);
  put(s, by, { kind: "task", task: t });
  audit(s, by, "removed", `${ref("task", taskId)} (to Recently deleted)`);
  return true;
}

/** CC-429: delete a note. Only its writer or Guardian. */
export function deleteNote(s: State, by: string, noteId: string) {
  const n = s.notes.find((x) => x.id === noteId);
  if (!n) return false;
  if (!canEditNote(s, by, n)) { audit(s, by, "denied", "delete a note"); return false; }
  s.notes = s.notes.filter((x) => x.id !== noteId);
  put(s, by, { kind: "note", note: n });
  audit(s, by, "removed", "a note (to Recently deleted)");
  return true;
}

/** Whether this person sees this deleted item. */
export function canSeeDeleted(s: State, viewerId: string, t: TrashItem) {
  if (t.kind === "task") return can(s, viewerId, "read", "tasks");
  return !!t.note && canSeeNote(s, viewerId, t.note);
}
/** CC-430: whether Restore is offered: only to someone who could edit it. */
export function canRestore(s: State, viewerId: string, t: TrashItem) {
  if (t.kind === "task") return canEditTask(s, viewerId);
  return !!t.note && canEditNote(s, viewerId, t.note);
}

/** CC-429: Recently deleted, as this person may see it, newest first. */
export function recentlyDeleted(s: State, viewerId: string) {
  return (s.trash ?? []).filter((t) => canSeeDeleted(s, viewerId, t)).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

export const trashTitle = (t: TrashItem) => (t.kind === "task" ? t.task?.title ?? "Care task" : t.note?.text ?? "Note");

/** CC-430: put it back exactly as it was. Returns the message to show, or null when refused. */
export function restore(s: State, by: string, trashId: string): string | null {
  const t = s.trash?.find((x) => x.id === trashId);
  if (!t) return null;
  if (!canRestore(s, by, t)) { audit(s, by, "denied", "restore a deleted item"); return null; }
  s.trash = s.trash!.filter((x) => x.id !== trashId);
  if (t.kind === "task" && t.task) {
    s.tasks.push(t.task as CareTask);
    audit(s, by, "updated", `${ref("task", t.task.id)} (restored)`);
  } else if (t.note) {
    s.notes.push(t.note);
    audit(s, by, "updated", "a note (restored)");
  }
  return t.kind === "task" ? "Restored. The task is back on the list." : "Restored. The note is back.";
}

/** CC-429: the nightly run removes items kept 30 days, and logs each removal. */
export function runPurge(s: State) {
  if (!s.trash?.length) return;
  const today = todayOf(s);
  const keep: TrashItem[] = [];
  for (const t of s.trash) {
    if (t.purgeOn > today) { keep.push(t); continue; }
    audit(s, "system", "removed", t.kind === "task" ? `${ref("task", t.task?.id)} (for good, after ${KEEP_DAYS} days)` : `a note (for good, after ${KEEP_DAYS} days)`);
  }
  s.trash = keep;
}

/** "Deleted by Guardian · goes for good on Jan 12". */
export function deletedLine(s: State, t: TrashItem) {
  return { by: nameOf(s, t.deletedBy), purgeOn: t.purgeOn };
}
