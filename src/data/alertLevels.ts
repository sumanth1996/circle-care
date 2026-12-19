import type { AlertLevel, State, TestAlert, UpdatesCadence } from "./types";
import { allowed, audit } from "./store";
import { roleOf } from "./policy";
import { clock, member } from "./selectors";
import { CADENCES, cadenceOf, setCadence } from "./digest";
import { quietNow } from "./calmAlerts";
import { fmtTime } from "../lib/time";

// Sprint 58: how loud alerts are (CC-553), a test alert to my own device (CC-539) and what quiet hours do to it
// (CC-540). Dummy profiles only. Nothing here changes how real alerts are held.
// CC-553: the setup checklist asks "How loud should alerts be?" with Calm, Balanced and Every update. Each one only sets
// the two settings Guardian already has: when updates arrive (CC-445) and quiet hours (CC-63, CC-208), so both can be
// changed later in Settings. Skipping the step picks Calm. Audited.
// CC-539: "Send me a test" shows a sample alert marked Test, with no health details, on this device only: the browser's
// notification when it's allowed, otherwise a banner in the app. If it isn't seen within a minute, coming back to
// Settings shows a short list of what to check.
// CC-540: during quiet hours the screen first says that a real non-urgent alert would wait until morning, and offers
// "Send anyway".

const label = (c: UpdatesCadence) => CADENCES.find((x) => x.key === c)!.label;

/** The three levels, in Settings' own words: the update choice and quiet hours. */
export const LEVELS: { key: AlertLevel; label: string; cadence: UpdatesCadence; quiet: boolean; line: string }[] = [
  { key: "calm", label: "Calm", cadence: "daily", quiet: true, line: `Updates ${label("daily").toLowerCase()}, with quiet hours on.` },
  { key: "balanced", label: "Balanced", cadence: "few", quiet: true, line: `Updates ${label("few").toLowerCase()}, with quiet hours on.` },
  { key: "every", label: "Every update", cadence: "now", quiet: false, line: `Updates ${label("now").toLowerCase()}, with quiet hours off.` },
];
export const DEFAULT_LEVEL: AlertLevel = "calm";
export const URGENT_LINE = "SOS, falls and missed high-priority doses always come right away.";

export const levelLabel = (k: AlertLevel) => LEVELS.find((l) => l.key === k)!.label;

/** The level Guardian's settings match now, or null when they've been set by hand to something else. */
export function levelNow(s: State): AlertLevel | null {
  const c = cadenceOf(s, "guardian");
  return LEVELS.find((l) => l.cadence === c && l.quiet === s.settings.quietHours.on)?.key ?? null;
}

/** CC-553 AC2: Guardian picks a level. It writes the update choice and quiet hours, nothing else. Audited. */
export function setAlertLevel(s: State, by: string, level: AlertLevel, skipped = false): boolean {
  const l = LEVELS.find((x) => x.key === level);
  if (roleOf(s, by) !== "guardian" || !allowed(s, by, "write", "settings") || !l) { audit(s, by, "denied", "set how loud alerts are"); return false; }
  setCadence(s, by, l.cadence);
  s.settings.quietHours = { ...s.settings.quietHours, on: l.quiet };
  s.settings.alertLevel = l.key;
  audit(s, by, "updated", `how loud alerts are (${l.label}${skipped ? ", setup step skipped" : ""})`);
  return true;
}

/** CC-553 AC3: skipping the setup step picks Calm. */
export const skipAlertLevel = (s: State, by: string) => setAlertLevel(s, by, DEFAULT_LEVEL, true);

/* ---------------- CC-539, CC-540: a test alert to my own device ---------------- */

export const TEST_TITLE = "Test: Circle Care";
export const TEST_TEXT = "This is a test alert from Circle Care. Nothing is wrong.";
export const TEST_TAG = "Test";
/** How long before a test that wasn't seen shows the checklist. */
export const SEEN_WITHIN_MS = 60_000;
export const CHECKLIST = [
  "Notifications are allowed for Circle Care in this browser's site settings.",
  "Do Not Disturb or Focus is off on this device.",
  "Push notifications are on under How we reach you.",
  "The sound on this device is turned up.",
];

/** CC-540 AC1: whether quiet hours would hold a real non-urgent alert now, and until when. */
export function quietNote(s: State): string | null {
  if (!quietNow(s)) return null;
  return `Quiet hours are on now. A real non-urgent alert would wait until ${fmtTime(s.settings.quietHours.end)} in the morning. Urgent ones still come through.`;
}

/** CC-539 AC1: note that I sent myself a test. Nothing goes to anyone else, and no alert is added for the circle. */
export function sendTest(s: State, by: string, via: TestAlert["via"]): boolean {
  const m = member(s, by);
  if (!m || roleOf(s, by) !== "guardian") { audit(s, by, "denied", "send a test alert"); return false; }
  m.testAlert = { at: clock(s).toISOString(), via };
  audit(s, by, "created", "a test alert to their own device");
  return true;
}

/** The person says they saw it. */
export function sawTest(s: State, by: string): boolean {
  const t = member(s, by)?.testAlert;
  if (!t || t.seenAt) return false;
  t.seenAt = clock(s).toISOString();
  return true;
}

/** Done with the checklist: the test is put away. */
export function clearTest(s: State, by: string) {
  const m = member(s, by);
  if (!m?.testAlert) return false;
  delete m.testAlert;
  return true;
}

/** CC-539 AC2: a test not seen within a minute shows the checklist when Settings opens again. */
export function needsChecklist(s: State, memberId: string) {
  const t = member(s, memberId)?.testAlert;
  return !!t && !t.seenAt && clock(s).getTime() - new Date(t.at).getTime() >= SEEN_WITHIN_MS;
}
