import type { CareTask, State } from "./types";
import { audit, pushAlert } from "./store";
import { can } from "./policy";
import { clock, personaOf, tasksFor, todayOf } from "./selectors";
import { ref } from "./phiRefs";
import { checklistProgress } from "./checklists";
import { UNDO_MS } from "./coordinationTime";
import { uid } from "../lib/time";

// Sprint 51, CC-451: mark several tasks done at once.
// Guardian ticks the tasks on today's list and taps Mark done: each one closes with its own log entry and its own
// line in the activity log, all sharing one batch id so Undo (for 10 seconds) takes back exactly that batch. A task
// that can't be marked is shown with its checkbox off and the reason in words.

export const BULK_UNDO_MS = UNDO_MS;

/** Why this person can't tick this task today, or null when they can. */
export function bulkBlock(s: State, by: string, task: CareTask): string | null {
  if (!can(s, by, "write", "tasks")) return "You can't mark tasks done";
  const today = tasksFor(s).find((t) => t.task.id === task.id);
  if (!today) return "Not on today's list";
  if (today.done) return "Already done today";
  const p = checklistProgress(task);
  if (p && p.done < p.total) return `Checklist ${p.done} of ${p.total} done`;
  return null;
}

/** CC-451: close each ticked task. Returns the batch id, or null when nothing could be closed. */
export function markManyDone(s: State, by: string, taskIds: string[], batch = uid("bt")) {
  const today = todayOf(s), at = clock(s).toISOString();
  let n = 0;
  for (const id of [...new Set(taskIds)]) {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) continue;
    const why = bulkBlock(s, by, t);
    if (why) { audit(s, by, "denied", `mark ${ref("task", id)} done (${why.toLowerCase()})`); continue; }
    s.taskLogs.push({ taskId: id, date: today, by, at, batch });
    audit(s, by, "updated", `${ref("task", id)} marked done (one of several)`);
    n++;
  }
  return n ? { batch, count: n } : null;
}

/** CC-451: take back a batch within 10 seconds. Only whoever marked it. */
export function undoBatch(s: State, by: string, batch: string) {
  const logs = s.taskLogs.filter((l) => l.batch === batch);
  if (!logs.length || logs.some((l) => l.by !== by)) return false;
  if (clock(s).getTime() - Date.parse(logs[0].at) > BULK_UNDO_MS) { audit(s, by, "denied", "undo marking tasks done (too late)"); return false; }
  s.taskLogs = s.taskLogs.filter((l) => l.batch !== batch);
  for (const l of logs) audit(s, by, "updated", `${ref("task", l.taskId)} back to not done (undo)`);
  return true;
}

/* Sprint 53, CC-452 ---------------------------------------------------------------------------------------------- */
// Guardian ticks several tasks and moves them to another day or hands them to someone else, all or nothing: every task
// is checked first, and if any one can't change, none do and the reason is shown for that task. Each task gets its own
// log line; each affected person gets one grouped note (held for their quiet hours like any other). Up to 25 at once.

export const BULK_MAX = 25;
export type BulkFailure = { taskId: string; why: string };
const REPEATS: Record<string, string> = { daily: "every day", weekdays: "on weekdays", weekends: "at weekends" };

/** Who to tell about a task: the member it's assigned to, or everyone in that role. */
function ownersOf(s: State, assignee: string) {
  const byId = s.members.find((m) => m.id === assignee && m.status === "active");
  if (byId) return [byId.id];
  return s.members.filter((m) => m.status === "active" && m.role === assignee).map((m) => m.id);
}

function precheck(s: State, by: string, ids: string[], each: (t: CareTask) => string | null): { tasks: CareTask[]; failed: BulkFailure[] } {
  const unique = [...new Set(ids)];
  if (!can(s, by, "write", "tasks")) return { tasks: [], failed: unique.map((taskId) => ({ taskId, why: "You can't change tasks" })) };
  if (!unique.length) return { tasks: [], failed: [] };
  if (unique.length > BULK_MAX) return { tasks: [], failed: [{ taskId: "", why: `Pick up to ${BULK_MAX} tasks at once` }] };
  const tasks: CareTask[] = [], failed: BulkFailure[] = [];
  for (const id of unique) {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) { failed.push({ taskId: id, why: "This task was removed" }); continue; }
    const why = each(t);
    if (why) failed.push({ taskId: id, why }); else tasks.push(t);
  }
  return { tasks, failed };
}

function tell(s: State, by: string, groups: Map<string, string[]>, what: (n: number) => string, key: string) {
  for (const [id, list] of groups) {
    const p = personaOf(id);
    if (id === by || !p) continue;
    // CC-31: the lock-screen title stays generic; the task names show only inside the app.
    pushAlert(s, { to: [p], severity: "info", title: "Update from Circle Care", detail: `${what(list.length)}: ${list.slice(0, 5).join(", ")}${list.length > 5 ? ` and ${list.length - 5} more` : ""}.`, link: `/app/${p}`, key: `${key}-${id}` });
  }
}

/** CC-452: what would stop a move, task by task. Changes nothing. */
export function checkMove(s: State, by: string, taskIds: string[], day: string) {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T12:00:00Z`));
  return precheck(s, by, taskIds, (t) => {
    if (!valid) return "Pick a day";
    if (t.recurrence !== "once") return `Repeats ${REPEATS[t.recurrence]}, so it can't move to one day`;
    if (t.date === day) return "Already on that day";
    if (day < todayOf(s)) return "Pick today or a later day";
    return null;
  });
}

/** CC-452: move one-off tasks to another day. Returns the failures (empty when all moved). */
export function moveMany(s: State, by: string, taskIds: string[], day: string): { moved: number; failed: BulkFailure[] } {
  const { tasks, failed } = checkMove(s, by, taskIds, day);
  if (failed.length) { audit(s, by, "denied", `move ${taskIds.length} tasks (${failed.length} can't move)`); return { moved: 0, failed }; }
  const batch = uid("bm"), groups = new Map<string, string[]>();
  for (const t of tasks) {
    t.date = day;
    audit(s, by, "updated", `${ref("task", t.id)} moved to another day (one of several)`);
    for (const o of ownersOf(s, t.assignee)) groups.set(o, [...(groups.get(o) ?? []), t.title]);
  }
  tell(s, by, groups, (n) => `${n === 1 ? "A task" : `${n} tasks`} moved to ${day}`, `bulk-move-${batch}`);
  return { moved: tasks.length, failed: [] };
}

/** CC-452: what would stop a hand-over, task by task. Changes nothing. */
export function checkHandOver(s: State, by: string, taskIds: string[], to: string) {
  const target = s.members.find((m) => m.id === to && m.status === "active");
  return precheck(s, by, taskIds, (t) => {
    if (!target) return "Pick someone in the circle";
    if (target.textOnly) return `${target.short} gets texts only, so can't take tasks`;
    if (t.assignee === to) return `Already with ${target.short}`;
    return null;
  });
}

/** CC-452: hand tasks to someone else in the circle. Returns the failures (empty when all handed over). */
export function handOverMany(s: State, by: string, taskIds: string[], to: string): { handed: number; failed: BulkFailure[] } {
  const { tasks, failed } = checkHandOver(s, by, taskIds, to);
  if (failed.length) { audit(s, by, "denied", `hand over ${taskIds.length} tasks (${failed.length} can't move)`); return { handed: 0, failed }; }
  const batch = uid("bh"), groups = new Map<string, string[]>();
  for (const t of tasks) {
    for (const o of ownersOf(s, t.assignee)) if (o !== to) groups.set(o, [...(groups.get(o) ?? []), t.title]);
    t.assignee = to;
    audit(s, by, "updated", `${ref("task", t.id)} handed to someone else (one of several)`);
  }
  tell(s, by, groups, (n) => `${n === 1 ? "A task was" : `${n} tasks were`} handed to someone else`, `bulk-from-${batch}`);
  tell(s, by, new Map([[to, tasks.map((t) => t.title)]]), (n) => `${n === 1 ? "A task" : `${n} tasks`} handed to you`, `bulk-to-${batch}`);
  return { handed: tasks.length, failed: [] };
}
