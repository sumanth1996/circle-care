import type { Persona, RememberDate, RememberKind, State } from "./types";
import { allowed, audit } from "./store";
import { can } from "./policy";
import { clock, member, personaOf, todayOf } from "./selectors";
import { pushCalmNote } from "./calmAlerts";
import { uid } from "../lib/time";

// Sprint 55: dates to remember (CC-532, CC-533).
// CC-532: anyone in the circle can add a date to remember: a name, a day and a month, and what kind it is. There is
// no year field anywhere, so no one's birth year is ever kept. The list shows in calendar order from today (Pacific).
// CC-533: three days before, members who turned on date notes (off by default) get one in-app note through the calm
// alerts queue. In quiet hours it waits until they end. Never a push or a text.

export const NAME_MAX = 40;
export const NOTE_DAYS = 3;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
export const KINDS: { key: RememberKind; label: string }[] = [
  { key: "birthday", label: "Birthday" },
  { key: "anniversary", label: "Anniversary" },
  { key: "other", label: "Other" },
];
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const clean = (t: string) => t.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
const pad = (n: number) => String(n).padStart(2, "0");

export type DateInput = { name: string; day: number; month: number; kind: RememberKind };

/** Why a date can't be saved, in plain words, or null. */
export function dateProblem(input: DateInput): string | null {
  const name = clean(input.name);
  if (!name) return "Write whose date it is.";
  if (name.length > NAME_MAX) return `Keep the name to ${NAME_MAX} characters.`;
  if (!Number.isInteger(input.month) || input.month < 1 || input.month > 12) return "Pick a month.";
  if (!Number.isInteger(input.day) || input.day < 1 || input.day > DAYS_IN[input.month - 1]) return "Pick a day in that month.";
  if (!KINDS.some((k) => k.key === input.kind)) return "Pick what kind of date it is.";
  return null;
}

/** "December 24". Never a year. */
export const dayMonth = (d: Pick<RememberDate, "day" | "month">) => `${MONTHS[d.month - 1]} ${d.day}`;

const dayNum = (date: string) => Math.round(new Date(`${date}T12:00:00Z`).getTime() / 86400000);

/** The next time this date comes round, today included (Pacific). Feb 29 falls on Feb 28 in other years. */
export function nextOccurrence(s: State, d: Pick<RememberDate, "day" | "month">) {
  const today = todayOf(s);
  const y = Number(today.slice(0, 4));
  const on = (year: number) => {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const day = d.month === 2 && d.day === 29 && !leap ? 28 : d.day;
    return `${year}-${pad(d.month)}-${pad(day)}`;
  };
  const date = on(y) >= today ? on(y) : on(y + 1);
  return { date, days: dayNum(date) - dayNum(today) };
}

/** CC-532: the dates in calendar order from today, with how many days away. */
export function datesFor(s: State, viewer: string) {
  if (!can(s, viewer, "read", "datesToRemember")) return [];
  return (s.datesToRemember ?? [])
    .map((d) => ({ ...d, next: nextOccurrence(s, d) }))
    .sort((a, b) => a.next.days - b.next.days || a.name.localeCompare(b.name));
}

/** "Today", "Tomorrow", "In 3 days". */
export const daysAway = (days: number) => (days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`);

/** CC-532: add a date. No year is taken or kept. */
export function addDate(s: State, by: string, input: DateInput): RememberDate | null {
  if (!allowed(s, by, "write", "datesToRemember") || dateProblem(input)) return null;
  const d: RememberDate = { id: uid("rd"), name: clean(input.name), day: input.day, month: input.month, kind: input.kind, by, at: clock(s).toISOString() };
  s.datesToRemember = [...(s.datesToRemember ?? []), d];
  audit(s, by, "created", "a date to remember");
  return d;
}

/** Whoever added a date, or Elder or Guardian, can take it off. */
export function removeDate(s: State, by: string, id: string) {
  const d = (s.datesToRemember ?? []).find((x) => x.id === id);
  if (!d || !allowed(s, by, "write", "datesToRemember")) return false;
  const role = personaOf(by);
  if (d.by !== by && role !== "elder" && role !== "guardian") { audit(s, by, "denied", "remove someone else's date to remember"); return false; }
  s.datesToRemember = (s.datesToRemember ?? []).filter((x) => x.id !== id);
  audit(s, by, "removed", "a date to remember");
  return true;
}

/** CC-533: whether this member has date notes on. Off unless they turned it on. */
export const datesNoteOn = (s: State, id: string) => !!member(s, id)?.datesNote;

/** CC-533: a member turns their own date notes on or off. */
export function setDatesNote(s: State, by: string, on: boolean) {
  const m = member(s, by);
  if (!m || !can(s, by, "read", "datesToRemember")) return false;
  if (on) m.datesNote = true; else delete m.datesNote;
  audit(s, by, "updated", "date notes setting");
  return true;
}

const KIND_WORD: Record<RememberKind, string> = { birthday: "birthday", anniversary: "anniversary", other: "date" };

/** The note's words. No year, and no age. */
export const noteText = (d: Pick<RememberDate, "name" | "kind" | "day" | "month">, days: number) =>
  `${d.name}'s ${KIND_WORD[d.kind]} is ${days === 1 ? "tomorrow" : `in ${days} days`}, on ${dayMonth(d)}.`;

/**
 * CC-533: three days before a date, one calm in-app note to each member who turned date notes on. The key is the date
 * and the year it falls in, so it goes once. A date added later than that still gets its note the next tick, as long
 * as it is still ahead. In quiet hours pushCalmNote holds it until they end.
 */
export function runDateNotes(s: State) {
  const to = [...new Set(s.members.filter((m) => m.status === "active" && m.datesNote && can(s, m.id, "read", "datesToRemember")).map((m) => personaOf(m.id)).filter((p): p is Persona => !!p))];
  if (!to.length) return;
  for (const d of s.datesToRemember ?? []) {
    const { date, days } = nextOccurrence(s, d);
    if (days < 1 || days > NOTE_DAYS) continue;
    pushCalmNote(s, { key: `date-${d.id}-${date}`, to, detail: noteText(d, days), link: "/app/dates" });
  }
}
