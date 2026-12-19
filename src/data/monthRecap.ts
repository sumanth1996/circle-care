import type { MonthRoleCount, State } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf, type Resource } from "./policy";
import { clock, todayOf } from "./selectors";

// Sprint 58: the monthly circle recap (CC-549, CC-550). Dummy profiles only. Counts by role, never names or health.
// CC-549: once a month has ended (in the circle's time, Pacific), Guardian opens Recaps, then Month recap, and sees how
// many visits, finished tasks and help board posts each role had that month. A column shows only while Elder shares
// what it counts with Guardian today, and nothing shows while Elder has paused sharing. Each view is in the access log.
// A finished month's counts are kept once, the first time the app runs after it ends; a month with nothing kept is
// counted from what is there.
// CC-550: "Print or save" opens a clean print layout of the same counts, marked with the demo's dummy-profile label.

export const ROLES: MonthRoleCount["role"][] = ["guardian", "family", "pro", "elder"];
export const KEEP_MONTHS = 12;
export const PAUSED = "Elder has paused sharing, so the month recap waits until she shares again.";
export const NOT_SHARED = "Not shared";

/** The columns and what each needs Elder to share with Guardian. */
export const COLUMNS: { key: "visits" | "tasks" | "posts"; label: string; resource: Resource }[] = [
  { key: "visits", label: "Visits", resource: "visits" },
  { key: "tasks", label: "Tasks finished", resource: "tasks" },
  { key: "posts", label: "Help board posts", resource: "help" },
];

const monthOf = (date: string) => date.slice(0, 7);
const prevMonth = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
};

/** "November 2026". */
export const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

/** The months Guardian can pick, newest first: last month back a year. The month under way is never one of them. */
export function pickableMonths(s: State) {
  const out: string[] = [];
  let m = prevMonth(monthOf(todayOf(s)));
  for (let i = 0; i < KEEP_MONTHS; i++) { out.push(m); m = prevMonth(m); }
  return out;
}

/** Whether a month has ended in the circle's time. */
export const ended = (s: State, month: string) => /^\d{4}-\d{2}$/.test(month) && month < monthOf(todayOf(s));

const roleIn = (s: State, id?: string): MonthRoleCount["role"] | null => {
  const r = id ? s.members.find((m) => m.id === id)?.role : undefined;
  return r ?? null;
};

/** CC-549: count one month from what is on record. Only dates in that month, Pacific. */
export function countMonth(s: State, month: string): MonthRoleCount[] {
  const rows = new Map<MonthRoleCount["role"], MonthRoleCount>(ROLES.map((r) => [r, { role: r, visits: 0, tasks: 0, posts: 0 }]));
  // Elder's own routines say how her days go, so her row counts only the help she asked for.
  const add = (id: string | undefined, key: "visits" | "tasks" | "posts") => { const r = roleIn(s, id); if (r && (r !== "elder" || key === "posts")) rows.get(r)![key] += 1; };
  for (const v of s.familyVisits ?? []) if (!v.removedAt && monthOf(v.date) === month) add(v.by, "visits");
  for (const v of s.visits ?? []) if (v.checkIn && monthOf(v.date) === month) add(v.caregiverId, "visits");
  for (const l of s.taskLogs ?? []) if (monthOf(l.date) === month) add(l.by, "tasks");
  for (const j of s.standingJobs ?? []) for (const r of j.rounds) if (r.doneAt && r.doneBy && monthOf(r.doneAt.slice(0, 10)) === month) add(r.doneBy, "tasks");
  for (const h of s.help ?? []) {
    if (h.status === "done" && h.doneBy && h.closedAt && monthOf(h.closedAt.slice(0, 10)) === month) add(h.doneBy, "tasks");
    if (monthOf(h.at.slice(0, 10)) === month) add(h.by, "posts");
  }
  return ROLES.map((r) => rows.get(r)!);
}

/** CC-549: once a month ends, keep its counts once. Keeps the last 12 months. */
export function runMonthRecap(s: State) {
  const last = prevMonth(monthOf(todayOf(s)));
  if (!(s.monthRecaps ?? []).some((r) => r.month === last)) {
    s.monthRecaps = [...(s.monthRecaps ?? []), { month: last, rows: countMonth(s, last), at: clock(s).toISOString() }];
  }
  const oldest = pickableMonths(s).at(-1)!;
  if ((s.monthRecaps ?? []).some((r) => r.month < oldest)) s.monthRecaps = (s.monthRecaps ?? []).filter((r) => r.month >= oldest);
}

export type MonthView =
  | { kind: "none" }
  | { kind: "paused" }
  | { kind: "recap"; month: string; rows: MonthRoleCount[]; shown: Record<"visits" | "tasks" | "posts", boolean>; demo: boolean };

/** CC-549: what Guardian sees for a month, following Elder's sharing today. Nothing for anyone else. */
export function recapFor(s: State, viewer: string, month: string): MonthView {
  if (!can(s, viewer, "read", "monthRecap") || !ended(s, month)) return { kind: "none" };
  if (s.settings.sharingPaused) return { kind: "paused" };
  const kept = (s.monthRecaps ?? []).find((r) => r.month === month);
  const rows = kept?.rows ?? countMonth(s, month);
  const shown = Object.fromEntries(COLUMNS.map((c) => [c.key, can(s, viewer, "read", c.resource)])) as Record<"visits" | "tasks" | "posts", boolean>;
  return { kind: "recap", month, rows: rows.filter((r) => r.role !== "elder" || r.posts > 0), shown, demo: !!kept?.demo };
}

/** CC-549: every view is written to the access log, with the month only. */
export function viewRecap(s: State, by: string, month: string) {
  if (!allowed(s, by, "read", "monthRecap")) return false;
  audit(s, by, "viewed", `the month recap for ${monthName(month)}`);
  return true;
}

/** CC-550: opening the print layout is logged as a printout. */
export function printRecap(s: State, by: string, month: string) {
  if (!allowed(s, by, "export", "monthRecap")) return false;
  if (roleOf(s, by) !== "guardian" || !ended(s, month)) { audit(s, by, "denied", "print a month recap"); return false; }
  audit(s, by, "exported", `the month recap for ${monthName(month)} (print or save)`);
  return true;
}
