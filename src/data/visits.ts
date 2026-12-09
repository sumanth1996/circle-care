import type { HelpRequest, HolidayDay, Member, Persona, State, FamilyVisit, VisitQuietDay } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, nameOf, personaOf, todayOf } from "./selectors";
import { addDays, fmtShortDay, fmtTime, toMin, uid, ymd } from "../lib/time";
import { ELDER } from "./demo";
import { announce, helpCandidates } from "./help";
import { callsOn } from "./weeklyCalls";

// Sprint 46: Holiday visits (CC-357 – CC-359). Times and names only, never why someone visits or how Elder is.
// CC-357: a shared plan of who visits Elder over the coming weeks. Guardian and family add a visit (day, start, end); it
// shows with their role name for the whole circle, and Elder sees the same plan. A visit that overlaps another gets a
// gentle note with a free day nearby, and still saves. Only whoever planned a visit (or Guardian) moves or removes it,
// and the access log keeps who and when.
// CC-358: Guardian marks holidays. A marked day with no visit, weekly call or claimed help shows "No one yet"; "Ask the
// circle" turns it into a help request and the day shows "Asked" until someone claims it.
// CC-359: Elder's home lists this week's visitors by first name and day, in large text. "I'd like a quiet day" keeps a
// day free: each visitor planned that day gets one kind note offering another day (never why), and undo withdraws it.

/** How many weeks ahead the plan shows and accepts visits. */
export const PLAN_WEEKS = 4;
export const PLAN_DAYS = PLAN_WEEKS * 7;
/** Elder's card covers today and the next 6 days. */
export const ELDER_DAYS = 7;
export const LABEL_MAX = 40;

export const ELDER_CARD_TITLE = "Visiting this week";
export const ELDER_EMPTY = "No visits planned this week";
export const QUIET_BUTTON = "I'd like a quiet day";
export const QUIET_SHOWN = "Quiet day, your choice";
export const NO_ONE_YET = "No one yet";

const iso = (s: State) => clock(s).toISOString();
const dateOk = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(`${d}T12:00:00`).getTime());
const timeOk = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const dayAfter = (date: string, n: number) => ymd(addDays(new Date(`${date}T12:00:00`), n));

/** The last day the plan reaches. */
export const planEnd = (s: State) => dayAfter(todayOf(s), PLAN_DAYS - 1);

/** Every visit still on the plan, earliest first. */
export const liveVisits = (s: State) =>
  (s.familyVisits ?? []).filter((v) => !v.removedAt).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

/** Visits on one day. */
export const visitsOn = (s: State, date: string) => liveVisits(s).filter((v) => v.date === date);

/** "Sat, Dec 12, 2 PM to 4 PM". */
export const visitWhen = (v: Pick<FamilyVisit, "date" | "start" | "end">) => `${fmtShortDay(v.date)}, ${fmtTime(v.start)} to ${fmtTime(v.end)}`;

/* ---------------- CC-357: the plan ---------------- */

export type VisitInput = { date: string; start: string; end: string };

/** Why a visit can't be saved, in plain words, or null. */
export function visitProblem(s: State, input: VisitInput): string | null {
  if (!dateOk(input.date)) return "Pick a day.";
  if (input.date < todayOf(s)) return "Pick today or a day ahead.";
  if (input.date > planEnd(s)) return `Pick a day in the next ${PLAN_WEEKS} weeks.`;
  if (!timeOk(input.start) || !timeOk(input.end)) return "Pick a start and end time.";
  if (toMin(input.end) <= toMin(input.start)) return "The visit has to end after it starts.";
  return null;
}

/** Whether this person may plan visits: Guardian, or a family member while Elder shares with them. */
export const canPlanVisits = (s: State, by: string) => can(s, by, "write", "visits");

/** Other visits on the same day whose times overlap this one. */
export function overlaps(s: State, input: VisitInput, exceptId?: string) {
  return visitsOn(s, input.date).filter((v) => v.id !== exceptId && toMin(v.start) < toMin(input.end) && toMin(input.start) < toMin(v.end));
}

/** A quiet day Elder asked for that's still on. */
export const quietOn = (s: State, date: string) => (s.visitQuietDays ?? []).find((q) => q.date === date && !q.undoneAt);

/** CC-357 AC2: the nearest free day to `date` in the plan (no visit, no quiet day), looking after it first. */
export function freeDayNear(s: State, date: string, exceptId?: string): string | null {
  const today = todayOf(s);
  const end = planEnd(s);
  for (let i = 1; i <= PLAN_DAYS; i++) {
    for (const d of [dayAfter(date, i), dayAfter(date, -i)]) {
      if (d < today || d > end) continue;
      if (quietOn(s, d)) continue;
      if (visitsOn(s, d).some((v) => v.id !== exceptId)) continue;
      return d;
    }
  }
  return null;
}

export type SavedVisit = { visit: FamilyVisit; overlap: FamilyVisit[]; freeDay: string | null };

/** The gentle note after saving a visit that overlaps another. It never stops the save. */
export function overlapNote(s: State, saved: SavedVisit) {
  if (!saved.overlap.length) return null;
  const who = [...new Set(saved.overlap.map((v) => nameOf(s, v.by)))].join(" and ");
  return `${who} ${saved.overlap.length > 1 || who.includes(" and ") ? "are" : "is"} also visiting then.${saved.freeDay ? ` ${fmtShortDay(saved.freeDay)} is free, if that suits you better.` : ""}`;
}

/** CC-357 AC1: Guardian or a family member adds their own visit. Audited with who and when only. */
export function addVisit(s: State, by: string, input: VisitInput): SavedVisit | null {
  if (!allowed(s, by, "write", "visits") || visitProblem(s, input)) return null;
  const overlap = overlaps(s, input);
  const visit: FamilyVisit = { id: uid("visit"), by, date: input.date, start: input.start, end: input.end, at: iso(s) };
  s.familyVisits = [...(s.familyVisits ?? []), visit];
  audit(s, by, "created", "a visit to Elder");
  return { visit, overlap, freeDay: overlap.length ? freeDayNear(s, input.date, visit.id) : null };
}

/** Only whoever planned a visit, or Guardian, changes it. Anyone else is refused, and the refusal is audited. */
function ownVisit(s: State, by: string, id: string) {
  if (!allowed(s, by, "write", "visits")) return undefined;
  const v = liveVisits(s).find((x) => x.id === id);
  if (!v) return undefined;
  if (v.by !== by && roleOf(s, by) !== "guardian") { audit(s, by, "denied", "change someone else's visit to Elder"); return undefined; }
  return v;
}

/** CC-357 AC3: move a visit to another day or time. Everyone sees the new plan; the log keeps who and when. */
export function moveVisit(s: State, by: string, id: string, input: VisitInput): SavedVisit | null {
  const v = ownVisit(s, by, id);
  if (!v || visitProblem(s, input)) return null;
  v.date = input.date;
  v.start = input.start;
  v.end = input.end;
  v.updatedAt = iso(s);
  audit(s, by, "updated", "a visit to Elder");
  const overlap = overlaps(s, input, v.id);
  return { visit: v, overlap, freeDay: overlap.length ? freeDayNear(s, input.date, v.id) : null };
}

/** CC-357 AC3: remove a visit from the plan. */
export function removeVisit(s: State, by: string, id: string) {
  const v = ownVisit(s, by, id);
  if (!v) return false;
  v.removedAt = iso(s);
  v.removedBy = by;
  audit(s, by, "removed", "a visit to Elder");
  return true;
}

/* ---------------- CC-358: holidays ---------------- */

export const liveHolidays = (s: State) => (s.holidayDays ?? []).filter((h) => !h.removedAt).sort((a, b) => a.date.localeCompare(b.date));
export const holidayOn = (s: State, date: string) => liveHolidays(s).find((h) => h.date === date);

/** CC-358 AC1: Guardian marks a day as a holiday, with an optional name. */
export function markHoliday(s: State, by: string, date: string, label = ""): HolidayDay | null {
  if (!allowed(s, by, "approve", "visits")) return null;
  if (!dateOk(date) || date < todayOf(s) || date > planEnd(s)) return null;
  const on = holidayOn(s, date);
  if (on) return on;
  const h: HolidayDay = { id: uid("hol"), date, by, at: iso(s), ...(label.trim() ? { label: label.trim().slice(0, LABEL_MAX) } : {}) };
  s.holidayDays = [...(s.holidayDays ?? []), h];
  audit(s, by, "created", "a holiday on the visits plan");
  return h;
}

/** Guardian takes a holiday off the plan. Any help request it made stays on the Help board. */
export function unmarkHoliday(s: State, by: string, id: string) {
  if (!allowed(s, by, "approve", "visits")) return false;
  const h = liveHolidays(s).find((x) => x.id === id);
  if (!h) return false;
  h.removedAt = iso(s);
  audit(s, by, "removed", "a holiday on the visits plan");
  return true;
}

const helpFor = (s: State, h: HolidayDay): HelpRequest | undefined => (h.helpId ? (s.help ?? []).find((r) => r.id === h.helpId) : undefined);

export type HolidayState =
  | { kind: "covered"; who: string[] }
  | { kind: "asked" }
  | { kind: "none" };

/**
 * CC-358: whether anyone is with Elder on a holiday. Covered by a visit, a weekly call that isn't skipped, or someone
 * who claimed the request from "Ask the circle". Otherwise "Asked" while that request is open, or "No one yet".
 */
export function holidayState(s: State, h: HolidayDay, viewer = ELDER): HolidayState {
  const who = new Set<string>();
  for (const v of visitsOn(s, h.date)) who.add(v.by);
  for (const c of callsOn(s, can(s, viewer, "read", "weeklyCalls") ? viewer : ELDER, h.date)) if (!c.skipped) who.add(c.call.by);
  const r = helpFor(s, h);
  if (r && (r.status === "claimed" || r.status === "done") && r.claimedBy) who.add(r.claimedBy);
  if (who.size) return { kind: "covered", who: [...who] };
  if (r && r.status === "open") return { kind: "asked" };
  return { kind: "none" };
}

/** The holidays with no one yet, soonest first. Guardian's home and the plan show these. */
export const lonelyHolidays = (s: State) => liveHolidays(s).filter((h) => h.date >= todayOf(s) && holidayState(s, h).kind === "none");

/** CC-358 AC2: Guardian asks the circle to visit on a holiday with no one yet. The day then shows "Asked". */
export function askForHoliday(s: State, by: string, id: string): HelpRequest | null {
  if (!allowed(s, by, "approve", "visits") || !allowed(s, by, "write", "help")) return null;
  const h = liveHolidays(s).find((x) => x.id === id);
  if (!h || holidayState(s, h).kind !== "none") return null;
  const audience = helpCandidates(s).map((m) => m.id).filter((x) => x !== by && roleOf(s, x) !== "pro");
  if (!audience.length) return null;
  const r: HelpRequest = {
    id: uid("help"), kind: "visit", note: "", title: `Visit Elder on ${fmtShortDay(h.date)}`, date: h.date, time: "12:00", anyTime: true,
    audience, by, at: iso(s), status: "open", rev: 1, history: [{ at: iso(s), by, change: "Asked" }], holidayId: h.id,
  };
  s.help = [...(s.help ?? []), r];
  h.helpId = r.id;
  audit(s, by, "created", "a help request");
  announce(s, r, `new-${r.id}`);
  return r;
}

/* ---------------- The plan, day by day ---------------- */

export type PlanDay = { date: string; visits: FamilyVisit[]; holiday?: HolidayDay; holidayState?: HolidayState; quiet: boolean };

/** CC-357, CC-358: the coming weeks, one row per day with visits, a holiday or a quiet day. Empty days are left out. */
export function planDays(s: State, viewer: string, days = PLAN_DAYS): PlanDay[] {
  if (!can(s, viewer, "read", "visits")) return [];
  const out: PlanDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = dayAfter(todayOf(s), i);
    const vs = visitsOn(s, date);
    const holiday = holidayOn(s, date);
    const quiet = !!quietOn(s, date);
    if (!vs.length && !holiday && !quiet) continue;
    out.push({ date, visits: vs, quiet, ...(holiday ? { holiday, holidayState: holidayState(s, holiday, viewer) } : {}) });
  }
  return out;
}

/* ---------------- CC-359: Elder's week ---------------- */

/** The name Elder sees for a visitor: their short name, as everywhere else in the demo. */
export function firstName(m?: Member) {
  if (!m) return "Someone";
  return m.short;
}

export type ElderDay = { date: string; quiet: boolean; visitors: { id: string; name: string; start: string }[] };

/** CC-359 AC1: today and the next 6 days, each with who's coming (names and days only). */
export function elderWeek(s: State): ElderDay[] {
  return Array.from({ length: ELDER_DAYS }, (_, i) => {
    const date = dayAfter(todayOf(s), i);
    const quiet = !!quietOn(s, date);
    const visitors = visitsOn(s, date).map((v) => ({ id: v.id, name: firstName(member(s, v.by)), start: v.start }));
    return { date, quiet, visitors };
  });
}

/** "Saturday" this week; "Today" and "Tomorrow" by name. */
export function elderDayName(s: State, date: string) {
  if (date === todayOf(s)) return "Today";
  if (date === dayAfter(todayOf(s), 1)) return "Tomorrow";
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
}

const noteKey = (q: VisitQuietDay, visitId: string) => `visit-quiet-${q.id}-${visitId}`;

/**
 * CC-359 AC2: Elder keeps a day this week free of visits. Each person planned that day gets one kind note offering
 * another day. The note never says why. Only Elder; audited.
 */
export function setQuietDay(s: State, by: string, date: string): VisitQuietDay | null {
  if (by !== ELDER) { audit(s, by, "denied", "set Elder's quiet day"); return null; }
  if (!allowed(s, by, "propose", "visits")) return null;
  if (!dateOk(date) || date < todayOf(s) || date > dayAfter(todayOf(s), ELDER_DAYS - 1)) return null;
  const on = quietOn(s, date);
  if (on) return on;
  const q: VisitQuietDay = { id: uid("vq"), date, at: iso(s), noted: [] };
  const other = freeDayNear(s, date);
  for (const v of visitsOn(s, date)) {
    const p: Persona | undefined = personaOf(v.by);
    q.noted.push(v.id);
    if (!p || p === "elder") continue;
    pushAlert(s, {
      key: noteKey(q, v.id), to: [p], severity: "info", title: "Update from Circle Care",
      detail: `Elder would like a quiet day on ${fmtShortDay(date)}. Could you visit another day?${other ? ` ${fmtShortDay(other)} is free.` : ""}`,
      link: `/app/${p}/visits`,
    });
  }
  s.visitQuietDays = [...(s.visitQuietDays ?? []), q];
  audit(s, by, "created", "a quiet day with no visits");
  return q;
}

/** CC-359 AC3: Elder undoes a quiet day. The notes to visitors are withdrawn. Only Elder; audited. */
export function undoQuietDay(s: State, by: string, date: string) {
  if (by !== ELDER) { audit(s, by, "denied", "undo Elder's quiet day"); return false; }
  const q = quietOn(s, date);
  if (!q) return false;
  q.undoneAt = iso(s);
  const keys = new Set(q.noted.map((id) => noteKey(q, id)));
  s.alerts = s.alerts.filter((a) => !a.key || !keys.has(a.key));
  audit(s, by, "updated", "a quiet day with no visits (undone)");
  return true;
}
