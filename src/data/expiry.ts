import { ymd } from "../lib/time";

// Sprint 41: one helper for "Current", "Expires soon" and "Expired", shared by caregiver credentials (CC-171) and
// document renewal dates (CC-157). Dates are plain days (YYYY-MM-DD) on the demo clock. A date is good through the
// day itself and has expired from the day after.

export type ExpiryStatus = "current" | "soon" | "expired";

export const EXPIRY_LABEL: Record<ExpiryStatus, string> = { current: "Current", soon: "Expires soon", expired: "Expired" };

const noon = (day: string) => new Date(`${day}T12:00:00`);

/** A real day written as YYYY-MM-DD ("2027-02-30" is not one), between the years 2000 and 2099. */
export function isDay(day: string): boolean {
  if (typeof day !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(day)) return false;
  const d = noon(day);
  return !Number.isNaN(d.getTime()) && ymd(d) === day;
}

/** Whole days from `today` to `day`: 0 on the day itself, negative once it has passed. */
export function daysUntil(today: string, day: string): number {
  return Math.round((noon(day).getTime() - noon(today).getTime()) / 86400000);
}

/** Expired after the day; Expires soon from `soonDays` before it, through the day itself; Current before that. */
export function expiryStatus(today: string, day: string, soonDays: number): ExpiryStatus {
  const left = daysUntil(today, day);
  return left < 0 ? "expired" : left <= soonDays ? "soon" : "current";
}

/** "Mar 3", with the year when it isn't this year: "Mar 3, 2028". */
export function shortDate(day: string, today: string): string {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return noon(day).toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

/** "today", "tomorrow", "in 12 days", "yesterday" or "3 days ago". */
export function fromToday(today: string, day: string): string {
  const n = daysUntil(today, day);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
