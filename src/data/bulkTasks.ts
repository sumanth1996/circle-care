import type { CareTask, State } from "./types";
import { audit } from "./store";
import { can } from "./policy";
import { clock, tasksFor, todayOf } from "./selectors";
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
