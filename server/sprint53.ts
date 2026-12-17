// Sprint 53 server pieces.
// CC-482: the status page shows the last 7 days (today and the 6 before, Pacific time), each Up, Some trouble or
// No data, in words as well as colour. Every status check adds to that day's count of passed or failed checks. A
// failure seen while the database is down is kept in memory and written once the database answers again. A day with
// no checks is never shown as Up, and any failed check makes the day Some trouble.

import { Router } from "express";
import type { Deps } from "./auth";
import type { Queryable } from "./db";
import { limit } from "./ratelimit";

export type DayState = "Up" | "Some trouble" | "No data";
export interface UptimeDay { day: string; label: string; state: DayState }

/** YYYY-MM-DD in Pacific time. */
export const pacificDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const DAY_LABEL = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

/** The 7 Pacific days ending today, oldest first. */
export function lastSevenDays(now: Date): string[] {
  const today = pacificDay(now);
  const base = Date.parse(`${today}T12:00:00Z`);
  return Array.from({ length: 7 }, (_, i) => new Date(base - (6 - i) * 86_400_000).toISOString().slice(0, 10));
}

export const dayState = (row?: { ok: number; failed: number }): DayState => (!row || row.ok + row.failed === 0 ? "No data" : row.failed > 0 ? "Some trouble" : "Up");

/** Failures seen while the database couldn't take them, by day, written on the next good check. */
const pending = new Map<string, number>();

export async function recordCheck(db: Queryable, up: boolean, now: Date) {
  const day = pacificDay(now);
  if (!up) { pending.set(day, (pending.get(day) ?? 0) + 1); return; }
  const owed = [...pending.entries()];
  pending.clear();
  try {
    for (const [d, failed] of owed) {
      await db.query("INSERT INTO health_days (day, ok, failed, updated_at) VALUES ($1, 0, $2, $3) ON CONFLICT (day) DO UPDATE SET failed = health_days.failed + $2, updated_at = $3", [d, failed, now.toISOString()]);
    }
    await db.query("INSERT INTO health_days (day, ok, failed, updated_at) VALUES ($1, 1, 0, $2) ON CONFLICT (day) DO UPDATE SET ok = health_days.ok + 1, updated_at = $2", [day, now.toISOString()]);
  } catch {
    for (const [d, n] of owed) pending.set(d, (pending.get(d) ?? 0) + n);
  }
}

export async function uptimeDays(db: Queryable, now: Date): Promise<UptimeDay[]> {
  const days = lastSevenDays(now);
  const rows = (await db.query<{ day: string | Date; ok: number; failed: number }>("SELECT day, ok, failed FROM health_days WHERE day >= $1 AND day <= $2", [days[0], days[6]])).rows;
  const by = new Map(rows.map((r) => [typeof r.day === "string" ? r.day.slice(0, 10) : r.day.toISOString().slice(0, 10), { ok: Number(r.ok), failed: Number(r.failed) }]));
  const today = pacificDay(now);
  return days.map((day) => {
    const t = pending.get(day) ?? 0;
    const row = by.get(day);
    const merged = t ? { ok: row?.ok ?? 0, failed: (row?.failed ?? 0) + t } : row;
    return { day, label: day === today ? "Today" : DAY_LABEL.format(new Date(`${day}T12:00:00Z`)), state: dayState(merged) };
  });
}

/** Test hook: forget failures held in memory. */
export const _resetPending = () => pending.clear();

export function sprint53Router(d: Deps): Router {
  const r = Router();
  const daysLimit = limit(d, { name: "status-days", by: "ip", windowMs: 60_000, max: 60 });
  r.get("/status/days", daysLimit, (_req, res, next) => {
    (async () => {
      let days: UptimeDay[];
      try { days = await uptimeDays(d.db, d.now()); }
      catch { days = lastSevenDays(d.now()).map((day) => ({ day, label: day === pacificDay(d.now()) ? "Today" : DAY_LABEL.format(new Date(`${day}T12:00:00Z`)), state: "No data" as const })); }
      res.setHeader("Cache-Control", "no-store");
      res.json({ days });
    })().catch(next);
  });
  return r;
}

/** CC-482: check once every few minutes even when nobody has the status page open, so quiet days still have data. */
export function scheduleSelfCheck(db: Queryable, everyMs = 10 * 60_000, now = () => new Date()) {
  const run = async () => {
    let up = false;
    try { await db.query("SELECT 1"); up = true; } catch { up = false; }
    await recordCheck(db, up, now());
  };
  const t = setInterval(() => { void run(); }, everyMs);
  t.unref?.();
  return { first: run(), stop: () => clearInterval(t) };
}
