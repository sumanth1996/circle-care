import type { ReachPref, State } from "./types";
import { audit } from "./store";
import { clock, nameOf } from "./selectors";
import { roleOf } from "./policy";
import { zoneOf } from "./digest";
import { fmtIn, instantIn, wallIn } from "../lib/timeZones";

// Sprint 51, CC-499 and CC-500: my best way and hours to be reached.
// A member says how they'd like to be reached (chat, call or text) and between which hours, in their own time zone.
// Only they can set or clear it, and each change goes in the activity log. It collects no new phone number or address:
// a call or text goes to the number the circle already has. Their circle card then shows "Best: text, 9 AM to 6 PM",
// turned into the reader's own time zone. Nobody outside the circle ever sees it.

export const WAYS: { value: ReachPref["way"]; label: string }[] = [
  { value: "chat", label: "Chat" },
  { value: "call", label: "Call" },
  { value: "text", label: "Text" },
];

export type ReachInput = Pick<ReachPref, "way" | "from" | "until">;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Why this preference can't be saved, or null when it can. */
export function reachProblem(input: Partial<ReachInput>): string | null {
  if (!WAYS.some((w) => w.value === input.way)) return "Pick chat, call or text.";
  if (!input.from || !HHMM.test(input.from) || !input.until || !HHMM.test(input.until)) return "Pick a start and an end time.";
  if (input.from === input.until) return "The start and end times need to be different.";
  return null;
}

/** CC-499: save my own preference. Only the three fields are kept, so no number or address can slip in. */
export function setReach(s: State, by: string, input: ReachInput) {
  const me = s.members.find((m) => m.id === by);
  if (!me || roleOf(s, by) === null) { audit(s, by, "denied", "set my best way to be reached"); return false; }
  if (reachProblem(input)) { audit(s, by, "denied", "set my best way to be reached (not valid)"); return false; }
  me.reach = { way: input.way, from: input.from, until: input.until, at: clock(s).toISOString() };
  audit(s, by, "updated", "my best way and hours to be reached");
  return true;
}

/** CC-499: clear my own preference. */
export function clearReach(s: State, by: string) {
  const me = s.members.find((m) => m.id === by);
  if (!me?.reach || roleOf(s, by) === null) return false;
  delete me.reach;
  audit(s, by, "removed", "my best way and hours to be reached");
  return true;
}

/** "9:00 AM" -> "9 AM"; "9:30 AM" stays. */
const short = (t: string) => t.replace(/\s/g, " ").replace(":00 ", " ");

/**
 * CC-500: the line on a member's circle card, in the reader's time zone, such as "Best: text, 9 AM to 6 PM".
 * Null when they set nothing, or when the reader isn't an active member of the circle.
 */
export function reachLine(s: State, viewerId: string, memberId: string): string | null {
  if (!s.members.some((x) => x.id === viewerId && x.status === "active")) return null;
  const m = s.members.find((x) => x.id === memberId);
  if (!m?.reach || m.status !== "active" || reachProblem(m.reach)) return null;
  const theirZone = zoneOf(s, memberId), myZone = zoneOf(s, viewerId);
  const day = wallIn(theirZone, clock(s)).date;
  const from = instantIn(theirZone, day, m.reach.from);
  const untilDay = m.reach.until < m.reach.from ? nextDay(day) : day;
  const until = instantIn(theirZone, untilDay, m.reach.until);
  const way = WAYS.find((w) => w.value === m.reach!.way)!.label.toLowerCase();
  return `Best: ${way}, ${short(fmtIn(myZone, from))} to ${short(fmtIn(myZone, until))}`;
}

/** The words for a screen reader: "Best way to reach Caregiver: text, 9 AM to 6 PM, your time". */
export function reachLabel(s: State, viewerId: string, memberId: string) {
  const line = reachLine(s, viewerId, memberId);
  return line ? `Best way to reach ${nameOf(s, memberId)}: ${line.replace(/^Best: /, "")}, your time` : null;
}

function nextDay(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
