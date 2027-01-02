// CC-99, CC-101: a tapped reminder or a link opens the app locked. Where it was going waits here until the person has
// unlocked. Only the app's own screens are accepted, so a link can't ask for anything else.
export type Target = { screen: "dose"; date: string; time: string } | { screen: "medicines" } | { screen: "today" };

let waiting: Target | null = null;
const listeners = new Set<() => void>();

export function setTarget(t: Target | null) {
  waiting = t;
  listeners.forEach((fn) => fn());
}
export const peekTarget = () => waiting;
export function takeTarget() {
  const t = waiting;
  waiting = null;
  return t;
}
export function onTarget(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What a reminder carries: a day and a time, nothing else. */
export function doseTarget(data: unknown): Target | null {
  const d = (data ?? {}) as { date?: unknown; time?: unknown };
  return typeof d.date === "string" && DAY.test(d.date) && typeof d.time === "string" && TIME.test(d.time) ? { screen: "dose", date: d.date, time: d.time } : null;
}

/** circlecare://dose?date=2027-01-02&time=08:00, circlecare://medicines, circlecare://today. Anything else is null. */
export function linkTarget(link: string): Target | null {
  const m = /^(?:circlecare:\/\/)?\/?(dose|medicines|today)\/?(?:\?(.*))?$/.exec(link);
  if (!m) return null;
  if (m[1] !== "dose") return { screen: m[1] as "medicines" | "today" };
  const q = new Map((m[2] ?? "").split("&").map((p) => p.split("=").map((x) => { try { return decodeURIComponent(x); } catch { return ""; } }) as [string, string]));
  return doseTarget({ date: q.get("date"), time: q.get("time") });
}
