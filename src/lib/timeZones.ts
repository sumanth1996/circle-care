// Sprint 49, CC-441, CC-442: time zones. One shared validator (used by the API and the app) and one shared
// formatter, built on the browser's own Intl time-zone data so daylight saving time is always right.

/** The circle's default zone when Elder hasn't picked one. Circle Care's pilot runs on Pacific time. */
export const CIRCLE_DEFAULT_ZONE = "America/Los_Angeles";

let zoneList: string[] | null = null;
/** Every IANA zone this runtime knows, e.g. "America/New_York". */
export function allZones(): string[] {
  if (zoneList) return zoneList;
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  zoneList = intl.supportedValuesOf ? intl.supportedValuesOf("timeZone") : [CIRCLE_DEFAULT_ZONE, "America/Denver", "America/Chicago", "America/New_York", "UTC"];
  return zoneList;
}

/** CC-441: a zone is valid only if it's a real IANA name this runtime can format. "UTC" is accepted too. */
export function isValidZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || zone.length < 2 || zone.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(zone)) return false;
  if (zone !== "UTC" && !allZones().includes(zone)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); return true; } catch { return false; }
}

export const ZONE_PROBLEM = "That isn't a time zone we recognise. Pick one from the list, like America/New_York.";

/** The zone this browser is set to, if it's a valid one. */
export function browserZone(): string | undefined {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidZone(z) ? z : undefined;
  } catch { return undefined; }
}

/** "America/New_York" -> "New York (Eastern Time)". */
export function zoneLabel(zone: string, at = new Date()) {
  const city = zone.split("/").pop()!.replace(/_/g, " ");
  let name = "";
  try {
    name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "long" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch { /* ignore */ }
  return name ? `${city} (${name.replace(/ (Standard|Daylight) Time$/, " Time")})` : city;
}

function partsIn(zone: string, d: Date) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
}

/** Minutes the zone is ahead of UTC at instant `d` (negative west of Greenwich). */
export function offsetMinutes(zone: string, d: Date) {
  const p = partsIn(zone, d);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - d.getTime()) / 60_000);
}

/** The instant of a wall-clock date and time ("2026-03-08", "09:00") in a zone, correct across daylight saving. */
export function instantIn(zone: string, date: string, time: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess - offsetMinutes(zone, new Date(guess)) * 60_000;
  t = guess - offsetMinutes(zone, new Date(t)) * 60_000;
  return new Date(t);
}

/** The wall-clock date and time of an instant in a zone. */
export function wallIn(zone: string, d: Date) {
  const p = partsIn(zone, d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: `${p.y}-${pad(p.mo)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.mi)}`, minutes: p.h * 60 + p.mi };
}

/** "9:00 AM" for an instant in a zone. */
export function fmtIn(zone: string, d: Date) {
  return d.toLocaleTimeString("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" });
}

/** True when two zones show the same wall-clock time at `d`. */
export const sameClock = (a: string, b: string, d: Date) => offsetMinutes(a, d) === offsetMinutes(b, d);

/**
 * CC-442: one time for two people. A time set in Elder's zone, shown as "9:00 AM for Elder · 12:00 PM for you".
 * When both clocks agree, one time. `elderLabel` names whose time it is (e.g. "Elder" or "Elder, circle default").
 */
export function dualTime(date: string, time: string, elderZone: string, myZone: string, elderLabel = "Elder") {
  const inst = instantIn(elderZone, date, time);
  const theirs = fmtIn(elderZone, inst);
  if (sameClock(elderZone, myZone, inst)) return { text: theirs, theirs, mine: theirs, same: true, dayShift: 0 };
  const mine = fmtIn(myZone, inst);
  const dayShift = Math.sign(wallIn(myZone, inst).date.localeCompare(date));
  const mineText = dayShift > 0 ? `${mine} the next day` : dayShift < 0 ? `${mine} the day before` : mine;
  return { text: `${theirs} for ${elderLabel} · ${mineText} for you`, theirs, mine: mineText, same: false, dayShift };
}
