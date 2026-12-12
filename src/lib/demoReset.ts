// Sprint 47, CC-380: the public demo starts fresh every night at 3:00 AM Pacific. Shared by the server (/api/config)
// and the browser (it drops a stored demo copy made before the last reset).

export const RESET_HOUR = 3;
export const RESET_ZONE = "America/Los_Angeles";

/** Minutes the zone is ahead of UTC at `d` (Pacific is -480 or -420). */
function zoneOffsetMin(d: Date, timeZone = RESET_ZONE) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(d)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>;
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** The most recent 3:00 AM Pacific at or before `now`. */
export function lastResetAt(now: Date): Date {
  const local = new Date(now.getTime() + zoneOffsetMin(now) * 60000);
  for (let back = 0; back < 3; back++) {
    const y = local.getUTCFullYear(), m = local.getUTCMonth(), day = local.getUTCDate() - back;
    // 3:00 AM local is never inside a daylight-saving jump in this zone (the jumps happen at 2:00 AM).
    const guess = new Date(Date.UTC(y, m, day, RESET_HOUR, 0, 0));
    const at = new Date(guess.getTime() - zoneOffsetMin(guess) * 60000);
    const fixed = new Date(guess.getTime() - zoneOffsetMin(at) * 60000);
    if (fixed.getTime() <= now.getTime()) return fixed;
  }
  return new Date(now.getTime() - 86_400_000);
}

/** Whether a demo copy made at `seededAt` is older than the last nightly reset. */
export function needsReset(seededAt: string | undefined, now: Date): boolean {
  if (!seededAt) return false;
  const t = Date.parse(seededAt);
  return !Number.isNaN(t) && t < lastResetAt(now).getTime();
}

/** Whether a demo copy made at `seededAt` is older than the reset the server reported (`resetAt`). */
export function resetSince(seededAt: string | undefined, resetAt: string | undefined): boolean {
  if (!seededAt || !resetAt) return false;
  const t = Date.parse(seededAt), r = Date.parse(resetAt);
  return !Number.isNaN(t) && !Number.isNaN(r) && t < r;
}
