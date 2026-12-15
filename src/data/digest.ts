import type { Alert, Persona, State, UpdatesCadence } from "./types";
import { audit, pushAlert } from "./store";
import { isUrgent } from "./calmAlerts";
import { inQuietHours } from "./everyday";
import { clock, meId, personaOf } from "./selectors";
import { roleOf } from "./policy";
import { CIRCLE_DEFAULT_ZONE, wallIn } from "../lib/timeZones";
import { addDays, fromMin, minutesOfDay } from "../lib/time";

// Sprint 49, CC-445: how often non-urgent updates reach me.
// Each person picks Right away (the default), A few times a day (9 AM, 1 PM and 6 PM) or Once a day (6 PM), in their
// own time zone. Until then their non-urgent updates wait, unlisted, and then arrive together as one summary that
// gives counts and titles only (titles never carry health details, CC-31). Urgent alerts (SOS, missed doses, safety,
// anything marked warning or critical) always come at once. A summary due in Guardian's quiet hours waits until they
// end.

export const CADENCES: { key: UpdatesCadence; label: string; hint: string }[] = [
  { key: "now", label: "Right away", hint: "Each update as it happens." },
  { key: "few", label: "A few times a day", hint: "One summary at 9 AM, 1 PM and 6 PM." },
  { key: "daily", label: "Once a day", hint: "One summary at 6 PM." },
];
export const SLOTS: Record<Exclude<UpdatesCadence, "now">, number[]> = { few: [9 * 60, 13 * 60, 18 * 60], daily: [18 * 60] };

const PERSONAS: Persona[] = ["elder", "guardian", "caregiver", "family"];
const member = (s: State, p: Persona) => s.members.find((m) => m.id === meId(p));
export const cadenceOf = (s: State, p: Persona): UpdatesCadence => member(s, p)?.updatesCadence ?? "now";
export const zoneOf = (s: State, memberId: string) => s.members.find((m) => m.id === memberId)?.timeZone ?? CIRCLE_DEFAULT_ZONE;

/** Whether an alert may wait for a summary: info only, not urgent, not a dose alert, not itself a summary. */
export function canWait(a: Pick<Alert, "severity" | "urgent" | "key">) {
  return !isUrgent(a) && a.severity === "info" && !(a.key ?? "").match(/^(dose-|digest-|quiet-summary-)/);
}

/** Who this alert waits for. */
export function digestFor(s: State, a: Pick<Alert, "to" | "severity" | "urgent" | "key">): Persona[] {
  if (!canWait(a)) return [];
  return a.to.filter((p) => cadenceOf(s, p) !== "now");
}

/** CC-445: set my own cadence. Switching to Right away lets anything waiting through at once. */
export function setCadence(s: State, by: string, c: UpdatesCadence) {
  const m = s.members.find((x) => x.id === by);
  const p = personaOf(by);
  if (!m || !roleOf(s, by) || !CADENCES.some((x) => x.key === c)) { audit(s, by, "denied", "change how often updates come"); return false; }
  m.updatesCadence = c;
  if (c === "now" && p) for (const a of s.alerts) if (a.digest?.includes(p)) { a.digest = a.digest.filter((x) => x !== p); if (!a.digest.length) delete a.digest; }
  // Count from the latest slot, so a summary isn't sent for times before the change.
  if (c !== "now") (s.digestSent ??= {})[by] = latestSlot(s, by, c) ?? "";
  audit(s, by, "updated", `how often updates come (${CADENCES.find((x) => x.key === c)!.label})`);
  return true;
}

/** The latest summary time at or before now, in the person's zone, as "YYYY-MM-DD HH:MM". */
export function latestSlot(s: State, memberId: string, c: Exclude<UpdatesCadence, "now">) {
  const now = clock(s);
  const w = wallIn(zoneOf(s, memberId), now);
  const today = SLOTS[c].filter((m) => m <= w.minutes);
  if (today.length) return `${w.date} ${fromMin(today.at(-1)!)}`;
  const y = wallIn(zoneOf(s, memberId), addDays(now, -1));
  return `${y.date} ${fromMin(SLOTS[c].at(-1)!)}`;
}

/** The next summary time, "1:00 PM", for the settings screen. */
export function nextSlotLabel(s: State, memberId: string, c: Exclude<UpdatesCadence, "now">) {
  const w = wallIn(zoneOf(s, memberId), clock(s));
  const next = SLOTS[c].find((m) => m > w.minutes) ?? SLOTS[c][0];
  const h = Math.floor(next / 60);
  return `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`;
}

/** Waiting updates for one person. */
export const waitingFor = (s: State, p: Persona) => s.alerts.filter((a) => a.digest?.includes(p));

/** CC-445: send each person's summary when its time comes. Guardian's waits for her quiet hours to end. */
export function runDigests(s: State) {
  for (const p of PERSONAS) {
    const c = cadenceOf(s, p);
    if (c === "now") continue;
    const id = meId(p);
    const slot = latestSlot(s, id, c);
    if ((s.digestSent?.[id] ?? "") >= slot) continue;
    const waiting = waitingFor(s, p);
    if (!waiting.length) { (s.digestSent ??= {})[id] = slot; continue; }
    if (p === "guardian" && s.settings.quietHours.on && inQuietHours(s.settings.quietHours, minutesOfDay(clock(s)))) continue;
    for (const a of waiting) { a.digest = a.digest!.filter((x) => x !== p); if (!a.digest.length) delete a.digest; }
    const counts = new Map<string, number>();
    for (const a of waiting) counts.set(a.title, (counts.get(a.title) ?? 0) + 1);
    const n = waiting.length;
    (s.digestSent ??= {})[id] = slot;
    pushAlert(s, {
      key: `digest-${id}-${slot}`, to: [p], severity: "info", title: "Your summary from Circle Care",
      detail: `${n} ${n === 1 ? "update" : "updates"} since your last summary.`,
      items: [...counts].map(([t, k]) => (k > 1 ? `${t} (${k})` : t)),
      link: `/app/${p}/alerts`,
    });
  }
}

// Sprint 50, CC-446: see what is waiting for my summary, and read one early.
/** What is waiting for my next summary, newest first. Urgent alerts never wait, so they are never here. */
export const waitingNewest = (s: State, p: Persona) => waitingFor(s, p).slice().sort((a, b) => b.at.localeCompare(a.at));

/** The heading over the waiting group: "Waiting for your 6 PM summary". Null when I get updates right away. */
export function waitingHeading(s: State, p: Persona) {
  const c = cadenceOf(s, p);
  if (c === "now") return null;
  return `Waiting for your ${nextSlotLabel(s, meId(p), c).replace(":00", "")} summary`;
}

/** CC-446: "Read now". The update leaves my summary (so it isn't counted twice) and shows as read. */
export function readEarly(s: State, by: string, alertId: string) {
  const p = personaOf(by);
  const a = s.alerts.find((x) => x.id === alertId);
  if (!p || !a || !a.digest?.includes(p)) { audit(s, by, "denied", "read a waiting update early"); return false; }
  a.digest = a.digest.filter((x) => x !== p);
  if (!a.digest.length) delete a.digest;
  if (!a.read.includes(p)) a.read.push(p);
  audit(s, by, "viewed", "a waiting update, read before the summary");
  return true;
}
