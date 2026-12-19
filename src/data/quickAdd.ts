import type { HelpKind } from "./types";
import { addDays, pad, ymd } from "../lib/time";

// Sprint 60: Quick add (CC-565) and its hints and member suggestions (CC-566). Dummy profiles only.
// One typed line fills the new task form for review: "Pick up groceries Tue 3pm @Caregiver" gives the title "Pick up
// groceries", next Tuesday, 3:00 PM and Caregiver as whose turn. It runs in the browser only and saves nothing: the form's
// own button saves. Dates are Pacific, as the app keeps them, from the `today` it's given. An @name that matches no one
// in this circle stays in the title as plain text.

export const QUICK_HINT = "Try “Pick up groceries tomorrow 9am @Family member”. Words like today, tomorrow, Mon, 3pm and @name fill in the form.";
export const QUICK_HINT_WORDS = ["tomorrow", "9am", "Mon", "@name"] as const;
export const TITLE_MAX = 80;

/** Someone a task could go to, by the name the form shows (a role name, like "Caregiver"). */
export type QuickPerson = { id: string; name: string };

export type QuickParse = { title: string; date?: string; time?: string; who?: string; kind?: HelpKind };

const DAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const plus = (today: string, n: number) => ymd(addDays(new Date(`${today}T12:00:00`), n));
const weekday = (today: string) => new Date(`${today}T12:00:00`).getDay();

/** The next date on or after today that falls on this weekday. */
export const nextWeekday = (today: string, d: number) => plus(today, (d - weekday(today) + 7) % 7);

/** A month and day that has passed this year means next year. */
function monthDay(today: string, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const year = Number(today.slice(0, 4));
  const pick = (y: number) => `${y}-${pad(m)}-${pad(d)}`;
  const date = new Date(`${pick(year)}T12:00:00`);
  if (date.getMonth() !== m - 1) return undefined;
  return pick(year) >= today ? pick(year) : pick(year + 1);
}

function to24(h: number, min: number, ap?: string): string | undefined {
  if (min > 59) return undefined;
  if (ap) {
    if (h < 1 || h > 12) return undefined;
    const hh = ap === "am" ? h % 12 : (h % 12) + 12;
    return `${pad(hh)}:${pad(min)}`;
  }
  return h <= 23 ? `${pad(h)}:${pad(min)}` : undefined;
}

/** What kind of help the words sound like, so the form's kind matches. Anything else is "Something else". */
export function kindOf(title: string): HelpKind {
  const t = title.toLowerCase();
  if (/\b(ride|drive|lift)\b/.test(t)) return "ride";
  if (/\b(groceries|grocery|shopping|shop|errand)\b/.test(t)) return "groceries";
  if (/\bvisit\b/.test(t)) return "visit";
  if (/\b(call|phone|ring)\b/.test(t)) return "phone";
  if (/\b(company|walk|chat)\b/.test(t)) return "company";
  return "other";
}

/** Matches "@name" against the people the task could go to: their whole name (spaces optional), or a first word that is theirs alone. */
function matchPerson(rest: string, people: readonly QuickPerson[]): { who: QuickPerson; length: number } | undefined {
  const lower = rest.toLowerCase();
  const byLength = [...people].sort((a, b) => b.name.length - a.name.length);
  for (const p of byLength) {
    for (const form of [p.name.toLowerCase(), p.name.toLowerCase().replace(/\s+/g, "")]) {
      if (lower.startsWith(form) && !/[a-z0-9]/i.test(rest.charAt(form.length))) return { who: p, length: form.length };
    }
  }
  const word = /^[a-z]+/i.exec(rest)?.[0].toLowerCase();
  if (!word) return undefined;
  const firsts = people.filter((p) => p.name.toLowerCase().split(/\s+/)[0] === word);
  return firsts.length === 1 ? { who: firsts[0], length: word.length } : undefined;
}

/**
 * CC-565: read one line. AC1: the title, date, time and person. AC2: a line with no date or name fills only the title
 * (and a time, when it has one). AC3: an @name that matches no one stays as plain text.
 */
export function parseQuickAdd(line: string, today: string, people: readonly QuickPerson[]): QuickParse {
  let rest = ` ${line.replace(/\s+/g, " ").trim()} `;
  const out: QuickParse = { title: "" };
  const cut = (re: RegExp, fn: (m: RegExpExecArray) => boolean) => {
    const m = re.exec(rest);
    if (m && fn(m)) rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
  };

  // @name first, so a name is never read as a day ("@Sat" stays a name try).
  let i = rest.indexOf("@");
  while (i >= 0 && !out.who) {
    const hit = matchPerson(rest.slice(i + 1), people);
    if (hit && (i === 0 || /\s/.test(rest.charAt(i - 1)))) {
      out.who = hit.who.id;
      rest = `${rest.slice(0, i)} ${rest.slice(i + 1 + hit.length)}`;
      break;
    }
    i = rest.indexOf("@", i + 1);
  }

  cut(/\s(?:on\s|by\s)?(today|tonight)(?=[\s,.]|$)/i, () => { out.date = today; return true; });
  if (!out.date) cut(/\s(?:on\s|by\s)?(tomorrow|tmrw|tmr)(?=[\s,.]|$)/i, () => { out.date = plus(today, 1); return true; });
  if (!out.date) {
    cut(/\s(?:on\s|by\s|next\s)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)(?=[\s,.]|$)/i, (m) => {
      const d = DAYS[m[1].toLowerCase()];
      if (d === undefined) return false;
      out.date = nextWeekday(today, d);
      return true;
    });
  }
  if (!out.date) {
    cut(/\s(?:on\s)?(\d{1,2})\/(\d{1,2})(?=[\s,.]|$)/, (m) => { out.date = monthDay(today, Number(m[1]), Number(m[2])); return !!out.date; });
  }
  if (!out.date) {
    cut(/\s(?:on\s)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s(\d{1,2})(?:st|nd|rd|th)?(?=[\s,.]|$)/i, (m) => {
      out.date = monthDay(today, MONTHS.indexOf(m[1].toLowerCase()) + 1, Number(m[2]));
      return !!out.date;
    });
  }

  cut(/\s(?:at\s)?(\d{1,2})(?::(\d{2}))?\s?(am|pm|a\.m\.|p\.m\.)(?=[\s,.]|$)/i, (m) => {
    out.time = to24(Number(m[1]), Number(m[2] ?? 0), m[3].toLowerCase().startsWith("a") ? "am" : "pm");
    return !!out.time;
  });
  if (!out.time) cut(/\s(?:at\s)?(noon|midday)(?=[\s,.]|$)/i, () => { out.time = "12:00"; return true; });
  if (!out.time) cut(/\s(?:at\s)?(\d{1,2}):(\d{2})(?=[\s,.]|$)/, (m) => { out.time = to24(Number(m[1]), Number(m[2])); return !!out.time; });

  const title = rest.replace(/\s+/g, " ").trim().replace(/\s+(at|on|by|for)$/i, "").replace(/[,\s]+$/, "").slice(0, TITLE_MAX).trim();
  out.title = title;
  if (title) out.kind = kindOf(title);
  return out;
}

/** CC-566: the "@" being typed at the end of the line, with the letters after it, or null when there's none. */
export function mentionAt(line: string): { start: number; query: string } | null {
  const m = /(^|\s)@([a-z]*(?: [a-z]+)?)$/i.exec(line);
  if (!m) return null;
  return { start: m.index + m[1].length, query: m[2] };
}

/** CC-566 AC2, AC3: the people in this circle whose name starts with what's typed after "@". */
export function suggest(line: string, people: readonly QuickPerson[]): QuickPerson[] {
  const at = mentionAt(line);
  if (!at) return [];
  const q = at.query.toLowerCase().trim();
  return people.filter((p) => p.name.toLowerCase().startsWith(q) || p.name.toLowerCase().replace(/\s+/g, "").startsWith(q.replace(/\s+/g, "")));
}

/** CC-566 AC2: picking a suggestion puts the whole name in place of what was typed. */
export function pickSuggestion(line: string, p: QuickPerson): string {
  const at = mentionAt(line);
  if (!at) return line;
  return `${line.slice(0, at.start)}@${p.name} `;
}
