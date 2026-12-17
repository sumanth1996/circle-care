import type { CoordKind, State } from "./types";
import { roleOf } from "./policy";
import { clock } from "./selectors";
import { ymd } from "../lib/time";
import { KINDS, weekStart } from "./coordinationTime";
import { liveJobs } from "./standingJobs";

// Sprint 56, CC-368: Guardian's weekly load board. Each member who notes coordination time (Guardian and family) gets a
// bar of this week's minutes (Monday to Sunday), split by kind of work. When one person carries over 60% of the
// minutes, the board suggests one of their recurring care tasks to offer as a standing job. It is a suggestion only:
// nothing is created until Guardian makes the job herself. Only totals show here, never single entries, and no pay,
// rates or money. Nothing logged this week: an empty state says how to note time.

export const HEAVY_SHARE = 0.6;
export const TITLE = "Who's carrying what";
export const EMPTY = "No time noted this week yet. On a care task or a call log entry, tap \"I spent time on this\" and it shows here.";

export interface LoadRow { id: string; name: string; total: number; byKind: Record<CoordKind, number>; share: number }
export interface HandOff { memberId: string; name: string; share: number; taskId?: string; taskTitle?: string }

/** Only Guardian sees the board. */
export const canSee = (s: State, viewer: string) => roleOf(s, viewer) === "guardian";

const zero = () => Object.fromEntries(KINDS.map((k) => [k.key, 0])) as Record<CoordKind, number>;

/** This week's entries (since Monday), from members who are still active. */
function weekEntries(s: State) {
  const start = weekStart(clock(s));
  const active = new Set(s.members.filter((m) => m.status === "active").map((m) => m.id));
  return (s.coordTime ?? []).filter((e) => active.has(e.by) && ymd(new Date(e.at)) >= start);
}

/** A row per Guardian and family member, most minutes first. Empty when nobody noted time this week. */
export function rows(s: State, viewer: string): LoadRow[] {
  if (!canSee(s, viewer)) return [];
  const entries = weekEntries(s);
  const total = entries.reduce((a, e) => a + e.minutes, 0);
  if (!total) return [];
  const people = s.members.filter((m) => m.status === "active" && (m.role === "guardian" || m.role === "family"));
  return people
    .map((m) => {
      const byKind = zero();
      for (const e of entries) if (e.by === m.id) byKind[e.kind] += e.minutes;
      const sum = Object.values(byKind).reduce((a, b) => a + b, 0);
      return { id: m.id, name: m.name, total: sum, byKind, share: sum / total };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/**
 * Over 60% of the week's minutes with one person: which of their recurring care tasks to offer as a standing job. The
 * task they spent the most time on wins; failing that, a recurring task assigned to them. A task that is already a
 * standing job isn't suggested again. Returns undefined when nobody is over 60%.
 */
export function handOff(s: State, viewer: string): HandOff | undefined {
  const list = rows(s, viewer);
  const top = list[0];
  if (!top || top.share <= HEAVY_SHARE) return undefined;
  const jobs = new Set(liveJobs(s).map((j) => j.title.trim().toLowerCase()));
  const recurring = s.tasks.filter((t) => t.recurrence !== "once" && !jobs.has(t.title.trim().toLowerCase()));
  const spent = new Map<string, number>();
  for (const e of weekEntries(s)) if (e.by === top.id && e.source.kind === "task") spent.set(e.source.id, (spent.get(e.source.id) ?? 0) + e.minutes);
  const byTime = recurring.filter((t) => spent.has(t.id)).sort((a, b) => (spent.get(b.id) ?? 0) - (spent.get(a.id) ?? 0) || a.title.localeCompare(b.title))[0];
  const task = byTime ?? recurring.find((t) => t.assignee === top.id);
  return { memberId: top.id, name: top.name, share: top.share, ...(task ? { taskId: task.id, taskTitle: task.title } : {}) };
}

/** "62%" */
export const pct = (share: number) => `${Math.round(share * 100)}%`;
