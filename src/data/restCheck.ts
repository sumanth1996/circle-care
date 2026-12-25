import type { RestCheck, RestLevel, State } from "./types";
import { can, roleOf } from "./policy";
import { clock, personaOf } from "./selectors";
import { zoneOf } from "./digest";
import { wallIn } from "../lib/timeZones";

// Sprint 65: a weekly one-tap rest check, private to the person who turned it on (CC-593), and a gentle way to ask for
// cover after the lowest answer (CC-594). Dummy profiles only.
// Off until the person turns it on and picks the day. On that day, in their own time zone, one card asks how rested they
// are: Rested, Okay or Worn out, or Not this week. They see their last 8 weeks and can delete every answer. There is no
// score, advice or health wording. Nobody else can read it, Elder and Guardian included, or tell it is used: this module
// writes nothing to the access log, not even a refusal, sends no alert, and leaves the circle's download, search and
// activity log alone. The offer of cover opens the page where that person already asks for cover, with nothing filled in.

export const QUESTION = "How rested are you this week?";
export const LEVELS: { key: RestLevel; label: string }[] = [
  { key: "rested", label: "Rested" },
  { key: "okay", label: "Okay" },
  { key: "worn", label: "Worn out" },
];
export const levelLabel = (l?: RestLevel) => LEVELS.find((x) => x.key === l)?.label ?? "No answer";
export const SKIP = "Not this week";
export const TITLE = "My rest check";
export const PRIVATE_LINE = "Only you can see this. Nobody else can tell you use it, Elder and Guardian included.";
export const DEMO_LINE = "In this demo, answers stay in this browser. Someone using the same device could open them.";
export const OFFER_TITLE = "Would some cover help?";
export const OFFER_BODY = "You can ask the circle to cover some time. Nothing about how you feel goes with it.";
export const ASK_COVER = "Ask for cover";
export const NOT_NOW = "Not now";
export const WEEKS = 8;
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const DAY_MS = 86_400_000;
const dow = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const shift = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const todayFor = (s: State, who: string) => wallIn(zoneOf(s, who), clock(s)).date;
const find = (s: State, who: string) => (s.restChecks ?? []).find((r) => r.by === who);

export const mayUse = (s: State, who: string) => can(s, who, "write", "restCheck");

/** This person's own check, or nothing. Never anyone else's. */
export const myCheck = (s: State, who: string): RestCheck | undefined => (can(s, who, "read", "restCheck") ? find(s, who) : undefined);

/** Turn it on for a day, change the day, or turn it off. Turning it off keeps the answers until they delete them. */
export function setCheck(s: State, by: string, on: boolean, day?: number): boolean {
  if (!mayUse(s, by)) return false;
  const cur = find(s, by);
  const d = Number.isInteger(day) && day! >= 0 && day! <= 6 ? day! : cur?.day ?? 0;
  if (cur) { cur.on = on; cur.day = d; }
  else if (on) s.restChecks = [...(s.restChecks ?? []), { by, on, day: d, answers: [] }];
  return true;
}

/** AC2, AC3: the card shows on the chosen day until it's answered or skipped. */
export function cardShows(s: State, who: string): boolean {
  const c = myCheck(s, who);
  if (!c?.on) return false;
  const today = todayFor(s, who);
  return dow(today) === c.day && !c.answers.some((a) => a.date === today);
}

/** An answer for today, or no level for "Not this week". Only the latest 8 weeks are kept. */
export function answer(s: State, by: string, level?: RestLevel): boolean {
  if (!mayUse(s, by) || !cardShows(s, by) || (level && !LEVELS.some((l) => l.key === level))) return false;
  const c = find(s, by)!;
  const today = todayFor(s, by);
  const oldest = shift(today, -7 * (WEEKS - 1) - 6);
  c.answers = [...c.answers.filter((a) => a.date >= oldest), { date: today, ...(level ? { level } : {}) }];
  return true;
}

/** AC4: the last 8 weeks, oldest first. A skipped or missed week has no level. */
export function weeks(s: State, who: string): { date: string; level?: RestLevel }[] {
  const c = myCheck(s, who);
  if (!c) return [];
  const today = todayFor(s, who);
  const last = shift(today, -((dow(today) - c.day + 7) % 7));
  return Array.from({ length: WEEKS }, (_, i) => {
    const date = shift(last, -7 * (WEEKS - 1 - i));
    const from = shift(date, -6);
    // An answer from before the day was changed still counts for the week it fell in.
    const hit = [...c.answers].reverse().find((a) => a.date >= from && a.date <= date && a.level);
    return { date, ...(hit ? { level: hit.level } : {}) };
  });
}

/** AC6: every answer goes. The check itself stays as it was, on or off. */
export function deleteAnswers(s: State, by: string): boolean {
  const c = mayUse(s, by) ? find(s, by) : undefined;
  if (!c) return false;
  c.answers = [];
  return true;
}

/** AC7: called when someone leaves, is removed or their access ends. */
export function dropRestOf(s: State, memberId: string) {
  if (s.restChecks?.some((r) => r.by === memberId)) s.restChecks = s.restChecks.filter((r) => r.by !== memberId);
}

/** CC-594: where this person already asks for cover. The weekly break for Guardian, their shifts or visits for others. */
export function coverPath(s: State, who: string): string {
  const role = roleOf(s, who);
  const p = personaOf(who) ?? "guardian";
  return role === "guardian" ? "/app/guardian/breaks" : role === "pro" ? `/app/${p}/schedule` : `/app/${p}/visit-swaps`;
}
