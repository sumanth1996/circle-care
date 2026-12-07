import type { Member, Persona, State, WeeklyCall } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, personaOf, todayOf } from "./selectors";
import { addDays, at as atTime, fmtTime, uid, ymd } from "../lib/time";
import { DAY_NAMES } from "./breaks";

// Sprint 41: a regular weekly call (CC-141). Guardian or a family member sets a day and time they will call Elder each
// week ("Sundays at 5 PM"). On the day, Elder's home shows "Call with Family member at 5 PM" with their picture; 10
// minutes before, it says "Family member calls you in 10 minutes" and the caller gets an in-app reminder, which waits
// for Guardian's quiet hours like her other updates. "Can't make it this week" skips only that week, and Elder is told
// when they'll call next. Only the person who set it up changes, skips or stops it. The access log keeps who changed a
// weekly call and when, never the day or time. Nothing is dialled: Elder's call screen opens with the caller first.

/** CC-141 AC3: Elder's home and the caller's reminder, this many minutes before. */
export const REMIND_MIN = 10;
/** How long after its time a call stays on Elder's home. */
export const SHOW_AFTER_MIN = 60;
/** How many coming weeks the caller's page lists. */
export const WEEKS_SHOWN = 4;
const MIN = 60000;

const callsOf = (s: State) => s.weeklyCalls ?? [];
const weekdayOf = (date: string) => new Date(`${date}T12:00:00`).getDay();

/** "5 PM", "5:30 PM": the shorter time Elder reads and hears. */
export function shortTime(t: string) {
  return fmtTime(t).replace(/ /g, " ").replace(":00", "");
}

/** "Sundays at 5 PM". */
export const weeklyRule = (c: Pick<WeeklyCall, "day" | "time">) => `${DAY_NAMES[c.day]}s at ${shortTime(c.time)}`;

/** A call that's still on: not stopped, and its caller is still an active Guardian or family member. */
function isLive(s: State, c: WeeklyCall) {
  if (c.stoppedAt) return false;
  const role = roleOf(s, c.by);
  return role === "guardian" || role === "family";
}

/** Every weekly call that's still on, earliest in the day first. */
export const liveCalls = (s: State) => callsOf(s).filter((c) => isLive(s, c)).sort((a, b) => a.time.localeCompare(b.time));

/** The weekly call this person set up, if it's still on. One each. */
export const myWeeklyCall = (s: State, by: string) => callsOf(s).find((c) => c.by === by && !c.stoppedAt);

/** The date of the next call that hasn't finished yet, today included while it's still on Elder's home. */
export function nextCallDate(s: State, c: Pick<WeeklyCall, "day" | "time">, from = clock(s)) {
  for (let i = 0; i < 8; i++) {
    const date = ymd(addDays(from, i));
    if (weekdayOf(date) !== c.day) continue;
    if (atTime(date, c.time).getTime() + SHOW_AFTER_MIN * MIN > from.getTime()) return date;
  }
  return ymd(addDays(from, 7));
}

/** The coming weeks' calls, for the caller's page and Guardian's calendar: date and whether that week is skipped. */
export function comingWeeks(s: State, c: WeeklyCall, weeks = WEEKS_SHOWN) {
  const first = nextCallDate(s, c);
  return Array.from({ length: weeks }, (_, i) => {
    const date = ymd(addDays(new Date(`${first}T12:00:00`), i * 7));
    return { date, skipped: c.skipped.includes(date) };
  });
}

/** CC-141 AC1: the weekly calls on a day of Guardian's calendar, skipped ones marked. */
export function callsOn(s: State, viewer: string, date: string) {
  if (!can(s, viewer, "read", "weeklyCalls")) return [];
  return liveCalls(s)
    .filter((c) => c.day === weekdayOf(date) && date >= ymd(new Date(c.at)))
    .map((c) => ({ call: c, skipped: c.skipped.includes(date) }));
}

export type WeeklyInput = { day: number; time: string };

/** Why a weekly call can't be saved, in plain words, or null. */
export function weeklyProblem(input: WeeklyInput): string | null {
  if (!Number.isInteger(input.day) || input.day < 0 || input.day > 6) return "Pick a day.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) return "Pick a time.";
  return null;
}

/** Whether this person may set up a weekly call of their own: Guardian or a family member Elder's sharing lets in. */
export const canSetWeekly = (s: State, by: string) => can(s, by, "write", "weeklyCalls");

/**
 * CC-141 AC1: Guardian or a family member sets their weekly call, or changes its day or time. Changing it clears the
 * weeks they had skipped. Audited with who and when only.
 */
export function setWeeklyCall(s: State, by: string, input: WeeklyInput) {
  if (!allowed(s, by, "write", "weeklyCalls") || weeklyProblem(input)) return false;
  const now = clock(s).toISOString();
  const mine = myWeeklyCall(s, by);
  if (mine) {
    if (mine.day === input.day && mine.time === input.time) return true;
    mine.day = input.day;
    mine.time = input.time;
    mine.skipped = [];
    mine.updatedAt = now;
    audit(s, by, "updated", "a weekly call with Elder");
    return true;
  }
  s.weeklyCalls = [...callsOf(s), { id: uid("wc"), by, day: input.day, time: input.time, at: now, skipped: [] }];
  audit(s, by, "created", "a weekly call with Elder");
  return true;
}

/** Only the caller changes their weekly call. Anyone else is refused, and the refusal is audited. */
function ownCall(s: State, by: string, id: string) {
  if (!allowed(s, by, "write", "weeklyCalls")) return undefined;
  const c = callsOf(s).find((x) => x.id === id && !x.stoppedAt);
  if (!c) return undefined;
  if (c.by !== by) { audit(s, by, "denied", "change someone else's weekly call with Elder"); return undefined; }
  return c;
}

/** CC-141 AC4: "Can't make it this week" skips the next call only. The one after it stays. */
export function skipWeek(s: State, by: string, id: string) {
  const c = ownCall(s, by, id);
  if (!c) return false;
  const date = nextCallDate(s, c);
  if (c.skipped.includes(date)) return false;
  // Keep only weeks still to come, so the list stays short.
  c.skipped = [...c.skipped.filter((d) => d >= todayOf(s)), date];
  c.updatedAt = clock(s).toISOString();
  audit(s, by, "updated", "a weekly call with Elder");
  return true;
}

/** "I can call after all": the skipped week is back on. */
export function unskipWeek(s: State, by: string, id: string) {
  const c = ownCall(s, by, id);
  if (!c) return false;
  const date = nextCallDate(s, c);
  if (!c.skipped.includes(date)) return false;
  c.skipped = c.skipped.filter((d) => d !== date);
  c.updatedAt = clock(s).toISOString();
  audit(s, by, "updated", "a weekly call with Elder");
  return true;
}

/** CC-141 AC6: the caller stops their weekly call. It leaves Elder's home and doesn't come back next week. */
export function stopWeeklyCall(s: State, by: string, id: string) {
  const c = ownCall(s, by, id);
  if (!c) return false;
  const now = clock(s).toISOString();
  c.stoppedAt = now;
  c.stoppedBy = by;
  audit(s, by, "removed", "a weekly call with Elder");
  return true;
}

export type ElderCallLine = {
  call: WeeklyCall;
  who: Member;
  /** What Elder reads, at her text size. */
  text: string;
  /** "soon": in the 10 minutes before. "skipped": they can't call today. */
  tone: "today" | "soon" | "skipped";
};

/**
 * CC-141 AC2 – AC4: the weekly calls on Elder's home today. From the morning: "Call with Family member at 5 PM". In
 * the 10 minutes before: "Family member calls you in 10 minutes". A skipped week: "Family member can't call today and
 * will call next Sunday." A call leaves an hour after its time; a stopped call never shows.
 */
export function elderCallLines(s: State): ElderCallLine[] {
  const now = clock(s);
  const today = todayOf(s);
  const out: ElderCallLine[] = [];
  for (const c of liveCalls(s)) {
    if (c.day !== weekdayOf(today)) continue;
    const who = member(s, c.by);
    if (!who) continue;
    const start = atTime(today, c.time).getTime();
    if (c.skipped.includes(today)) {
      out.push({ call: c, who, tone: "skipped", text: `${who.short} can't call today and will call next ${DAY_NAMES[c.day]}.` });
      continue;
    }
    if (now.getTime() >= start + SHOW_AFTER_MIN * MIN) continue;
    const left = Math.ceil((start - now.getTime()) / MIN);
    if (left > 0 && left <= REMIND_MIN) {
      out.push({ call: c, who, tone: "soon", text: `${who.short} calls you in ${left} ${left === 1 ? "minute" : "minutes"}` });
    } else {
      out.push({ call: c, who, tone: "today", text: `Call with ${who.short} at ${shortTime(c.time)}` });
    }
  }
  return out;
}

/** CC-141 AC5: where a line on Elder's home leads: her call screen, with that person first. */
export const callFirstLink = (memberId: string) => `/app/elder/call?first=${encodeURIComponent(memberId)}`;

/**
 * CC-141 AC3: run by evaluate(). 10 minutes before a call, its caller gets one in-app reminder. An info update, so for
 * Guardian it waits for her quiet hours. Nothing for a skipped week, a stopped call, or one whose time has passed.
 */
export function runWeeklyCalls(s: State) {
  const now = clock(s).getTime();
  const today = todayOf(s);
  for (const c of liveCalls(s)) {
    if (c.day !== weekdayOf(today) || c.skipped.includes(today)) continue;
    const start = atTime(today, c.time).getTime();
    if (now < start - REMIND_MIN * MIN || now >= start) continue;
    const persona: Persona | undefined = personaOf(c.by);
    if (!persona || !can(s, c.by, "read", "weeklyCalls")) continue;
    pushAlert(s, {
      key: `weekly-call-${c.id}-${today}`, to: [persona], severity: "info",
      title: "You have a reminder from Circle Care",
      detail: `Your weekly call with Elder is at ${shortTime(c.time)}.`,
      link: `/app/${persona}/weekly-call`,
    });
  }
}
