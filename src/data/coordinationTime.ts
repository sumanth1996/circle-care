import type { CoordEntry, CoordKind, State } from "./types";
import { audit, allowed } from "./store";
import { clock } from "./selectors";
import { uid, ymd } from "../lib/time";

// Sprint 47, CC-367: Guardian and family note time spent on coordination, on a care task or a call log entry:
// 15, 30, 60 or 90 minutes and what kind of work. Undo works for 10 seconds. My week totals the minutes by kind.
// Each person sees only their own entries. Minutes only: no pay, rates or money.

export const MINUTES = [15, 30, 60, 90] as const;
export const KINDS: { key: CoordKind; label: string }[] = [
  { key: "calls", label: "Phone calls" },
  { key: "scheduling", label: "Scheduling" },
  { key: "refills", label: "Refills" },
  { key: "other", label: "Other" },
];
export const UNDO_MS = 10_000;
export const SPENT_BUTTON = "I spent time on this";

/** CC-367: note time spent. Returns the entry, so the screen can offer Undo. */
export function logTime(s: State, by: string, minutes: number, kind: CoordKind, source: CoordEntry["source"]): CoordEntry | null {
  if (!allowed(s, by, "write", "coordTime")) return null;
  const okSource = source.kind === "task" ? s.tasks.some((t) => t.id === source.id) : s.calls.some((c) => c.id === source.id);
  if (!(MINUTES as readonly number[]).includes(minutes) || !KINDS.some((k) => k.key === kind) || !okSource) {
    audit(s, by, "denied", "note coordination time");
    return null;
  }
  const e: CoordEntry = { id: uid("ct"), by, minutes: minutes as CoordEntry["minutes"], kind, source: { kind: source.kind, id: source.id }, at: clock(s).toISOString() };
  (s.coordTime ??= []).push(e);
  audit(s, by, "created", "a coordination time entry");
  return e;
}

/** CC-367: Undo, only by its owner and only within 10 seconds. */
export function undoTime(s: State, by: string, id: string): boolean {
  const list = s.coordTime ?? [];
  const i = list.findIndex((e) => e.id === id);
  if (i < 0 || list[i].by !== by || clock(s).getTime() - Date.parse(list[i].at) > UNDO_MS) {
    audit(s, by, "denied", "undo a coordination time entry");
    return false;
  }
  list.splice(i, 1);
  audit(s, by, "removed", "a coordination time entry");
  return true;
}

/** Monday of the week that holds `d`. */
export function weekStart(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return ymd(x);
}

/** CC-367: my own entries this week (Monday to Sunday), newest first. */
export function myWeek(s: State, me: string) {
  const start = weekStart(clock(s));
  return (s.coordTime ?? []).filter((e) => e.by === me && ymd(new Date(e.at)) >= start).sort((a, b) => b.at.localeCompare(a.at));
}

/** CC-367: this week's minutes by kind, and the total. */
export function myWeekTotals(s: State, me: string) {
  const byKind = Object.fromEntries(KINDS.map((k) => [k.key, 0])) as Record<CoordKind, number>;
  for (const e of myWeek(s, me)) byKind[e.kind] += e.minutes;
  return { byKind, total: Object.values(byKind).reduce((a, b) => a + b, 0) };
}

/** "1 hr 30 min", "45 min", "0 min". */
export function minutesLabel(n: number) {
  const h = Math.floor(n / 60), m = n % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
