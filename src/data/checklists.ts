import type { CareTask, ChecklistTemplate, State } from "./types";
import { audit } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { ref } from "./phiRefs";
import { UNDO_MS } from "./coordinationTime";
import { uid } from "../lib/time";

// Sprint 51, CC-493 and CC-494: shared checklists.
// Guardian or a caregiver writes a checklist once (a name and up to 20 steps) and the whole circle can add it to a
// care task. A task takes its own copy, so changing the checklist later never changes a task that already uses it.
// Deleting a checklist can be undone for a few seconds. On a task, the steps can be ticked, the task shows
// "4 of 6 done", and once every step is ticked Circle Care offers to mark the task done.

export const MAX_ITEMS = 20;
export const MAX_ITEM_TEXT = 120;
export const MAX_NAME = 60;
export const TOO_MANY = `A checklist holds ${MAX_ITEMS} steps at most, so Circle Care kept the first ${MAX_ITEMS}.`;
export const CHECKLIST_UNDO_MS = UNDO_MS;

/** Guardian and caregivers write checklists; everyone in the circle who can read tasks can use them. */
export function canWriteChecklists(s: State, by: string) {
  const role = roleOf(s, by);
  return (role === "guardian" || role === "pro") && can(s, by, "write", "tasks");
}

/** Clean steps: trimmed, no blanks, each at most 120 characters, at most 20. */
export function cleanItems(items: string[]) {
  const list = items.map((x) => x.trim().slice(0, MAX_ITEM_TEXT)).filter(Boolean);
  return { items: list.slice(0, MAX_ITEMS), trimmed: list.length > MAX_ITEMS };
}

/** Checklists still in use (not deleted), by name. */
export const activeChecklists = (s: State) => (s.checklists ?? []).filter((c) => !c.deletedAt).sort((a, b) => a.name.localeCompare(b.name));

/** CC-493: save a new checklist or change one. Returns its id and whether steps past 20 were left out. */
export function saveChecklist(s: State, by: string, input: { id?: string; name: string; items: string[] }) {
  if (!canWriteChecklists(s, by)) { audit(s, by, "denied", "save a checklist"); return null; }
  const name = input.name.trim().slice(0, MAX_NAME);
  const { items, trimmed } = cleanItems(input.items);
  if (!name || !items.length) return null;
  const now = clock(s).toISOString();
  if (input.id) {
    const c = (s.checklists ?? []).find((x) => x.id === input.id && !x.deletedAt);
    if (!c) return null;
    c.name = name; c.items = items; c.updatedAt = now;
    audit(s, by, "updated", "a checklist");
    return { id: c.id, trimmed };
  }
  const id = uid("cl");
  (s.checklists ??= []).push({ id, name, items, by, at: now });
  audit(s, by, "created", "a checklist");
  return { id, trimmed };
}

/** CC-493: delete a checklist. Tasks that use it keep their copy. */
export function deleteChecklist(s: State, by: string, id: string) {
  const c = (s.checklists ?? []).find((x) => x.id === id && !x.deletedAt);
  if (!c) return false;
  if (!canWriteChecklists(s, by)) { audit(s, by, "denied", "delete a checklist"); return false; }
  purgeChecklists(s);
  c.deletedAt = clock(s).toISOString(); c.deletedBy = by;
  audit(s, by, "removed", "a checklist");
  return true;
}

/** CC-493: Undo a delete, for a few seconds, by whoever deleted it. */
export function restoreChecklist(s: State, by: string, id: string) {
  const c = (s.checklists ?? []).find((x) => x.id === id && x.deletedAt);
  if (!c || c.deletedBy !== by) return false;
  if (clock(s).getTime() - Date.parse(c.deletedAt!) > CHECKLIST_UNDO_MS) return false;
  delete c.deletedAt; delete c.deletedBy;
  audit(s, by, "updated", "a checklist (restored by undo)");
  return true;
}

/** Deleted checklists are dropped for good once their undo time has passed (run when the state is read). */
export function purgeChecklists(s: State) {
  const now = clock(s).getTime();
  if (s.checklists?.some((c) => c.deletedAt && now - Date.parse(c.deletedAt) > CHECKLIST_UNDO_MS)) {
    s.checklists = s.checklists.filter((c) => !c.deletedAt || now - Date.parse(c.deletedAt) <= CHECKLIST_UNDO_MS);
  }
}

/** CC-494: add a copy of a checklist to a task. Anyone who can change tasks may. */
export function addChecklistToTask(s: State, by: string, taskId: string, checklistId: string) {
  const t = s.tasks.find((x) => x.id === taskId);
  const c = (s.checklists ?? []).find((x) => x.id === checklistId && !x.deletedAt);
  if (!t || !c) return false;
  if (!can(s, by, "write", "tasks")) { audit(s, by, "denied", "add a checklist to a task"); return false; }
  t.checklist = { templateId: c.id, name: c.name, items: c.items.map((text) => ({ id: uid("ci"), text })), by, at: clock(s).toISOString() };
  audit(s, by, "updated", `${ref("task", t.id)} (checklist added)`);
  return true;
}

/** CC-494: take a checklist off a task. */
export function removeChecklistFromTask(s: State, by: string, taskId: string) {
  const t = s.tasks.find((x) => x.id === taskId);
  if (!t?.checklist) return false;
  if (!can(s, by, "write", "tasks")) { audit(s, by, "denied", "remove a checklist from a task"); return false; }
  delete t.checklist;
  audit(s, by, "updated", `${ref("task", t.id)} (checklist removed)`);
  return true;
}

/** CC-494: tick or untick one step. */
export function tickItem(s: State, by: string, taskId: string, itemId: string, done: boolean) {
  const t = s.tasks.find((x) => x.id === taskId);
  const item = t?.checklist?.items.find((x) => x.id === itemId);
  if (!t || !item) return false;
  if (!can(s, by, "write", "tasks")) { audit(s, by, "denied", "tick a checklist step"); return false; }
  if (done === !!item.doneAt) return true;
  if (done) { item.doneBy = by; item.doneAt = clock(s).toISOString(); } else { delete item.doneBy; delete item.doneAt; }
  audit(s, by, "updated", `${ref("task", t.id)} checklist step ${done ? "ticked" : "unticked"}`);
  return true;
}

/** CC-494: "4 of 6 done", or null when the task has no checklist. */
export function checklistProgress(t: Pick<CareTask, "checklist">) {
  if (!t.checklist?.items.length) return null;
  const total = t.checklist.items.length, done = t.checklist.items.filter((x) => x.doneAt).length;
  return { done, total, label: `${done} of ${total} done`, all: done === total };
}

export type { ChecklistTemplate };
