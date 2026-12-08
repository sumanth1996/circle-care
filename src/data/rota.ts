import type { State, Rota, RotaPattern, RotaRule, RotaShift, ShiftTask, ShiftType, TemplateItem, Unavailable, Member } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, member, nameOf, personaOf, shiftForDay, todayOf } from "./selectors";
import { postHelp, helpCandidates } from "./help";
import { addDays, fmtShortDay, fmtTime, toMin, uid, ymd } from "../lib/time";
import { GUARDIAN, CAREGIVER } from "./demo";
// Sprint 41, CC-171: an expired credential keeps a paid caregiver off new shifts.
import { shiftBlock } from "./credentials";

// Sprint 28: Shift Patterns & Coverage (CC-264 – CC-271).
// Guardian sets a repeating rota once (CC-264). The app keeps 8 weeks of shifts made from it, topping up whenever the
// rules run. A shift can change on its own or split the pattern from that date (CC-265). Tasks belong to the shift,
// not the person, so they go with it to whoever covers (CC-266). Caregivers mark days they can't work, with a reason
// only they see (CC-267). Coverage shows four weeks, gaps first (CC-268). Each shift type has a task list (CC-269).
// Elder's home says who is coming today (CC-270). A demo scenario shows all of it on dummy profiles (CC-271).
// This sits beside the weekly shifts from CC-54 (state.shifts), which keep working as before.

/** CC-264: shifts are made this many days ahead. */
export const AHEAD_DAYS = 56;
/** CC-264: the preview before Guardian confirms. */
export const PREVIEW_DAYS = 42;
/** CC-268: the coverage view. */
export const COVERAGE_DAYS = 28;
/** CC-267, CC-268: a gap this close is flagged. */
export const SOON_DAYS = 14;
export const REASON_MAX = 140;
export const DEMO_LABEL = "Dummy profile (demo)";
/** CC-271: the second caregiver in the demo scenario. Made up. */
export const DEMO_CAREGIVER = "m-evening-demo";

export const TYPE_LABEL: Record<ShiftType, string> = { morning: "Morning", evening: "Evening", overnight: "Overnight" };
export const SHIFT_TYPES: ShiftType[] = ["morning", "evening", "overnight"];
export const RULE_LABEL: Record<RotaRule, string> = { weekly: "Every week", biweekly: "Every other week", onoff: "Days on, days off" };
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** CC-269: what each shift type starts with. Medicine tasks only point to the medicine schedule. */
export const DEFAULT_TEMPLATES: TemplateItem[] = [
  { id: "tpl-m1", type: "morning", title: "Help with breakfast" },
  { id: "tpl-m2", type: "morning", title: "Morning medicines (see the medicine schedule)", medicines: true },
  { id: "tpl-m3", type: "morning", title: "Morning walk, 15 minutes" },
  { id: "tpl-e1", type: "evening", title: "Make dinner" },
  { id: "tpl-e2", type: "evening", title: "Evening medicines (see the medicine schedule)", medicines: true },
  { id: "tpl-e3", type: "evening", title: "Lay out clothes for tomorrow" },
  { id: "tpl-o1", type: "overnight", title: "Check the doors are locked" },
  { id: "tpl-o2", type: "overnight", title: "Look in on Elder at 2 AM" },
];

export const emptyRota = (): Rota => ({ patterns: [], shifts: [], tasks: [], templates: DEFAULT_TEMPLATES.map((t) => ({ ...t })), unavailable: [] });

/** The rota, made on first use (states saved before Sprint 28 don't have one). */
export function rotaOf(s: State): Rota {
  if (!s.rota) s.rota = emptyRota();
  return s.rota;
}

/** For reading only: never changes the state (safe during render). */
const view = (s: State): Rota => s.rota ?? emptyRota();

/* ---------------- Dates ---------------- */

const DAY_MS = 86400000;
const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
/** Whole days from a to b (b later is positive). */
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY_MS);
const plusDays = (d: string, n: number) => ymd(addDays(new Date(`${d}T12:00:00`), n));
const weekday = (d: string) => new Date(`${d}T12:00:00`).getDay();
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(utc(d));
const isTime = (t: unknown): t is string => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** Does the rule have this date as a working day (ignoring from and until)? */
export function ruleWorks(p: Pick<RotaPattern, "rule" | "days" | "on" | "off" | "anchor">, date: string) {
  const diff = daysBetween(p.anchor, date);
  if (p.rule === "onoff") return diff >= 0 && diff % (p.on + p.off) < p.on;
  if (!p.days.includes(weekday(date))) return false;
  if (p.rule === "weekly") return true;
  // Every other week: the anchor's week (Sunday to Saturday) and every second week after it.
  const weeks = Math.floor(daysBetween(plusDays(p.anchor, -weekday(p.anchor)), plusDays(date, -weekday(date))) / 7);
  return weeks >= 0 && weeks % 2 === 0;
}

export function worksOn(p: RotaPattern, date: string) {
  if (date < p.from || (p.until && date > p.until)) return false;
  return ruleWorks(p, date);
}

/** The dates a pattern works, from `from` for `days` days. */
export function patternDates(p: RotaPattern, from: string, days: number) {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = plusDays(from, i);
    if (worksOn(p, d)) out.push(d);
  }
  return out;
}

/** Minutes a shift lasts; an overnight shift ends the next morning. */
export const shiftMinutes = (start: string, end: string) => ((toMin(end) - toMin(start)) + 1440) % 1440 || 1440;

/* ---------------- CC-264: set a repeating rota ---------------- */

export type PatternInput = {
  rule: RotaRule; days: number[]; on: number; off: number; from: string;
  start: string; end: string; type: ShiftType; caregiverId: string | null;
};

/** Paid or family caregivers who can be put on a shift. */
export const shiftPeople = (s: State) => s.members.filter((m) => (m.role === "pro" || m.role === "family") && m.status === "active" && !m.textOnly);

/** Why a pattern can't be saved, or null when it can. */
export function patternProblem(s: State, input: PatternInput): string | null {
  if (!input || !(input.rule in RULE_LABEL)) return "Pick how it repeats.";
  if (!SHIFT_TYPES.includes(input.type)) return "Pick a shift type.";
  if (!isDay(input.from)) return "Pick a start date.";
  if (input.from < todayOf(s)) return "The start date can't be in the past.";
  if (!isTime(input.start) || !isTime(input.end) || input.start === input.end) return "Pick a start and end time.";
  if (input.rule === "onoff") {
    if (!Number.isInteger(input.on) || !Number.isInteger(input.off) || input.on < 1 || input.off < 1 || input.on > 14 || input.off > 14) return "Days on and days off are each 1 to 14.";
  } else if (!Array.isArray(input.days) || !input.days.length || input.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    return "Pick at least one day.";
  }
  if (input.caregiverId !== null && !shiftPeople(s).some((m) => m.id === input.caregiverId)) return "Pick someone from the circle.";
  // Sprint 41, CC-171: "Caregiver's CPR expired on Mar 3. Renew it to add Caregiver to new shifts."
  return shiftBlock(s, input.caregiverId);
}

const asPattern = (s: State, input: PatternInput, by: string): RotaPattern => ({
  id: uid("rp"), rule: input.rule, days: input.rule === "onoff" ? [] : [...new Set(input.days)].sort(),
  on: input.rule === "onoff" ? input.on : 0, off: input.rule === "onoff" ? input.off : 0,
  anchor: input.from, from: input.from, start: input.start, end: input.end, type: input.type,
  caregiverId: input.caregiverId, by, at: clock(s).toISOString(),
});

/** CC-264 criterion 2: the next 6 weeks of dates, before Guardian confirms. Nothing is saved. */
export function previewPattern(s: State, input: PatternInput): string[] {
  if (patternProblem(s, input)) return [];
  return patternDates(asPattern(s, input, GUARDIAN), input.from, PREVIEW_DAYS);
}

/** One line describing a pattern: "Every week on Mon, Wed · 8:00 AM to 12:00 PM". */
export function patternLine(p: Pick<RotaPattern, "rule" | "days" | "on" | "off" | "start" | "end">) {
  const short = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const when = p.rule === "onoff" ? `${p.on} ${p.on === 1 ? "day" : "days"} on, ${p.off} off` : `${RULE_LABEL[p.rule]} on ${p.days.map((d) => short[d]).join(", ")}`;
  return `${when} · ${fmtTime(p.start)} to ${fmtTime(p.end)}`;
}

function guardianOnly(s: State, by: string, what: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", what); return false; }
  return allowed(s, by, "write", "schedule");
}

/** CC-264: Guardian saves a pattern. Shifts are made 8 weeks ahead straight away. */
export function createPattern(s: State, by: string, input: PatternInput): RotaPattern | null {
  if (!guardianOnly(s, by, "set a repeating rota")) return null;
  if (patternProblem(s, input)) return null;
  const r = rotaOf(s);
  const p = asPattern(s, input, by);
  r.patterns.push(p);
  topUp(s);
  audit(s, by, "created", `a repeating rota (${TYPE_LABEL[p.type].toLowerCase()} shifts)`);
  if (p.caregiverId) tellPerson(s, p.caregiverId, `rota-new-${p.id}`, `Guardian added you to a repeating rota: ${patternLine(p)}.`);
  return p;
}

/** CC-264 criterion 3: shifts up to 8 weeks ahead for every pattern still running. Safe to run again and again. */
export function topUp(s: State) {
  if (!s.rota) return;
  const r = s.rota;
  const today = todayOf(s);
  for (const p of r.patterns) {
    if (p.endedAt) continue;
    const first = p.from > today ? p.from : today;
    const have = new Set(r.shifts.filter((x) => x.patternId === p.id).map((x) => x.date));
    for (const date of patternDates(p, first, AHEAD_DAYS - Math.max(0, daysBetween(today, first)))) {
      if (have.has(date)) continue;
      const off = p.caregiverId && r.unavailable.some((u) => u.by === p.caregiverId && u.date === date);
      const sh: RotaShift = {
        id: uid("rs"), patternId: p.id, date, start: p.start, end: p.end, type: p.type,
        caregiverId: off ? null : p.caregiverId, ...(off ? { unavailableBy: p.caregiverId! } : {}), ...(p.demo ? { demo: true } : {}),
      };
      r.shifts.push(sh);
      addTemplateTasks(s, sh);
    }
  }
}

/** CC-264 criterion 4: ending removes the shifts after today that the pattern made; today and the past stay. */
export function endPattern(s: State, by: string, id: string) {
  if (!guardianOnly(s, by, "end a repeating rota")) return false;
  const r = rotaOf(s);
  const p = r.patterns.find((x) => x.id === id);
  if (!p || p.endedAt) return false;
  const today = todayOf(s);
  p.endedAt = clock(s).toISOString();
  p.until = p.until && p.until < today ? p.until : today;
  removeShifts(s, (x) => x.patternId === id && x.date > today);
  audit(s, by, "removed", `a repeating rota (${TYPE_LABEL[p.type].toLowerCase()} shifts)`);
  return true;
}

function removeShifts(s: State, which: (x: RotaShift) => boolean) {
  const r = rotaOf(s);
  const gone = new Set(r.shifts.filter(which).map((x) => x.id));
  r.shifts = r.shifts.filter((x) => !gone.has(x.id));
  r.tasks = r.tasks.filter((t) => !gone.has(t.shiftId));
}

/** Patterns still running, newest first. */
export const livePatterns = (s: State) => [...(s.rota?.patterns ?? [])].filter((p) => !p.endedAt).reverse();

/* ---------------- CC-265: change one shift, or this and all after ---------------- */

export type ShiftChange = { start: string; end: string; caregiverId: string | null };

function changeProblem(s: State, ch: ShiftChange) {
  if (!ch || !isTime(ch.start) || !isTime(ch.end) || ch.start === ch.end) return true;
  return ch.caregiverId !== null && !shiftPeople(s).some((m) => m.id === ch.caregiverId);
}

/**
 * CC-265 criterion 3: what "This and all after" would do to the next 6 shifts of the pattern, from this one on.
 * The rhythm stays the same, so the dates don't move; only the time or person changes.
 */
export function previewSplit(s: State, shiftId: string, ch: ShiftChange) {
  const r = view(s);
  const sh = r.shifts.find((x) => x.id === shiftId);
  if (!sh || changeProblem(s, ch)) return [];
  if (ch.caregiverId !== sh.caregiverId && shiftBlock(s, ch.caregiverId)) return []; // Sprint 41, CC-171
  return r.shifts
    .filter((x) => x.patternId === sh.patternId && x.date >= sh.date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6)
    .map((x) => {
      const keep = x.changed && x.id !== sh.id;
      return {
        date: x.date,
        before: `${fmtTime(x.start)} to ${fmtTime(x.end)}, ${who(s, x.caregiverId)}`,
        after: keep ? `${fmtTime(x.start)} to ${fmtTime(x.end)}, ${who(s, x.caregiverId)} (changed on its own, kept)` : `${fmtTime(ch.start)} to ${fmtTime(ch.end)}, ${who(s, ch.caregiverId)}`,
      };
    });
}

const who = (s: State, id: string | null | undefined) => (id ? nameOf(s, id) : "uncovered");

/**
 * CC-265: "Just this shift" changes only this date and marks it changed. "This and all after" ends the pattern the
 * day before and starts a new one from this date with the change, on the same rhythm. Shifts that were changed on
 * their own keep their change. Tasks go with the shift whenever the person changes (CC-266).
 */
export function changeShift(s: State, by: string, shiftId: string, scope: "one" | "after", ch: ShiftChange) {
  if (!guardianOnly(s, by, "change a shift")) return false;
  const r = rotaOf(s);
  const sh = r.shifts.find((x) => x.id === shiftId);
  if (!sh || changeProblem(s, ch)) return false;
  // Sprint 41, CC-171: a change or swap can't put someone with an expired credential on a shift. Changing the time of
  // a shift they already have is fine.
  if (ch.caregiverId !== sh.caregiverId && shiftBlock(s, ch.caregiverId)) return false;
  if (sh.date < todayOf(s)) return false;
  const now = clock(s).toISOString();
  if (scope === "one") {
    applyChange(s, sh, ch, by);
    sh.changed = true; sh.changedBy = by; sh.changedAt = now;
    audit(s, by, "updated", `one ${TYPE_LABEL[sh.type].toLowerCase()} shift on ${sh.date}`);
    return true;
  }
  const old = r.patterns.find((p) => p.id === sh.patternId);
  if (!old || old.endedAt) return false;
  const next: RotaPattern = { ...old, id: uid("rp"), from: sh.date, start: ch.start, end: ch.end, caregiverId: ch.caregiverId, by, at: now };
  delete next.endedAt;
  old.until = plusDays(sh.date, -1);
  old.endedAt = now;
  r.patterns.push(next);
  for (const x of r.shifts.filter((y) => y.patternId === old.id && y.date >= sh.date)) {
    x.patternId = next.id;
    if (x.changed && x.id !== sh.id) continue;
    applyChange(s, x, ch, by);
    delete x.changed; delete x.changedBy; delete x.changedAt;
  }
  topUp(s);
  audit(s, by, "updated", `a repeating rota from ${sh.date} (${TYPE_LABEL[sh.type].toLowerCase()} shifts)`);
  return true;
}

function applyChange(s: State, sh: RotaShift, ch: ShiftChange, by: string) {
  sh.start = ch.start;
  sh.end = ch.end;
  if (ch.caregiverId !== sh.caregiverId) {
    reassign(s, sh, ch.caregiverId, by);
    delete sh.unavailableBy;
  }
  delete sh.askedTo; delete sh.askedAt;
}

/** CC-265 criterion 4: an approved swap (CC-60) on a rota shift counts as "Just this shift". */
export function applySwap(s: State, shiftId: string, to: string) {
  const sh = rotaOf(s).shifts.find((x) => x.id === shiftId);
  if (!sh || sh.date < todayOf(s)) return false;
  return changeShift(s, GUARDIAN, shiftId, "one", { start: sh.start, end: sh.end, caregiverId: to });
}

/* ---------------- CC-266: tasks follow the shift ---------------- */

/**
 * The shift moves to `to` (or to nobody). Its open tasks go with it, marked with whose shift they were on; finished
 * tasks keep who did them. The earlier caregiver is told once, unless they made the change themselves.
 */
export function reassign(s: State, sh: RotaShift, to: string | null, by: string) {
  const from = sh.caregiverId;
  if (from === to) return;
  sh.caregiverId = to;
  const r = rotaOf(s);
  const usual = r.patterns.find((p) => p.id === sh.patternId)?.caregiverId;
  const open = r.tasks.filter((t) => t.shiftId === sh.id && !t.doneBy);
  for (const t of open) {
    if (from) t.movedFrom = from;
    // Back with the person the rota names, or with whoever they came from: nothing has moved.
    if (t.movedFrom === to || (to && to === usual)) delete t.movedFrom;
  }
  if (from && to && from !== by && open.length) {
    tellPerson(s, from, `rota-moved-${sh.id}-${to}`, `${open.length} ${open.length === 1 ? "task" : "tasks"} from your ${fmtShortDay(sh.date)} shift moved to ${nameOf(s, to)}, who is covering it.`);
  }
  if (to && to !== by) tellPerson(s, to, `rota-on-${sh.id}-${to}`, `You're on the ${TYPE_LABEL[sh.type].toLowerCase()} shift on ${fmtShortDay(sh.date)}, ${fmtTime(sh.start)} to ${fmtTime(sh.end)}.`);
}

function tellPerson(s: State, id: string, key: string, detail: string) {
  const p = personaOf(id);
  if (p) pushAlert(s, { key, to: [p], severity: "info", title: "You have a shift update in Circle Care", detail, link: p === "guardian" ? "/app/guardian/rota" : p === "family" ? "/app/family/shifts" : "/app/caregiver/schedule" });
}

/** Tasks on a shift, in the order of its template. */
export function tasksOf(s: State, shiftId: string): ShiftTask[] {
  const r = view(s);
  const order = (t: ShiftTask) => { const i = r.templates.findIndex((x) => x.id === t.itemId); return i < 0 ? 999 : i; };
  return r.tasks.filter((t) => t.shiftId === shiftId).sort((a, b) => order(a) - order(b));
}

/** CC-266 criteria 1 and 4: someone's shifts from today, with their tasks. Moved shifts leave the old person's list. */
export function myShifts(s: State, who: string, days = SOON_DAYS) {
  const today = todayOf(s);
  const last = plusDays(today, days - 1);
  return view(s).shifts
    .filter((x) => x.caregiverId === who && x.date >= today && x.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date) || toMin(a.start) - toMin(b.start))
    .map((shift) => ({ shift, tasks: tasksOf(s, shift.id) }));
}

/** CC-266 criterion 3: finishing (or reopening) a task on your own shift. */
export function doneShiftTask(s: State, by: string, taskId: string, done: boolean) {
  const r = rotaOf(s);
  const t = r.tasks.find((x) => x.id === taskId);
  const sh = t && r.shifts.find((x) => x.id === t.shiftId);
  if (!t || !sh || sh.caregiverId !== by || sh.date !== todayOf(s)) { audit(s, by, "denied", "finish a shift task"); return false; }
  if (done) { t.doneBy = by; t.doneAt = clock(s).toISOString(); } else { delete t.doneBy; delete t.doneAt; }
  return true;
}

/** "Moved from Caregiver's shift" for the person now on it. */
export const movedLine = (s: State, t: ShiftTask) => (t.movedFrom ? `Moved from ${member(s, t.movedFrom)?.short ?? "someone"}'s shift` : undefined);

/* ---------------- CC-267: days a caregiver can't work ---------------- */

const canMark = (s: State, by: string) => {
  const m = member(s, by);
  return !!m && (m.role === "pro" || m.role === "family") && m.status === "active" && !m.textOnly && can(s, by, "propose", "schedule");
};

/**
 * CC-267: a caregiver marks days they can't work, with an optional reason only they see. Their shifts on those days
 * become uncovered and Guardian is told once per day, without the reason.
 */
export function markUnavailable(s: State, by: string, dates: string[], reason?: string) {
  if (!canMark(s, by)) { audit(s, by, "denied", "mark days they can't work"); return false; }
  const today = todayOf(s);
  const days = [...new Set(dates)].filter((d) => isDay(d) && d >= today).sort();
  if (!days.length) return false;
  const r = rotaOf(s);
  const text = reason?.trim().slice(0, REASON_MAX) || undefined;
  for (const date of days) {
    if (r.unavailable.some((u) => u.by === by && u.date === date)) continue;
    r.unavailable.push({ id: uid("un"), by, date, ...(text ? { reason: text } : {}), at: clock(s).toISOString() });
    const hit = r.shifts.filter((x) => x.date === date && x.caregiverId === by);
    for (const sh of hit) { reassign(s, sh, null, by); sh.unavailableBy = by; }
    if (hit.length) {
      pushAlert(s, {
        key: `rota-unavailable-${by}-${date}`, to: ["guardian"], severity: daysBetween(today, date) < SOON_DAYS ? "warning" : "info",
        title: "You have a shift update in Circle Care",
        detail: `${nameOf(s, by)} can't work on ${fmtShortDay(date)}. ${hit.length === 1 ? "That shift is" : `${hit.length} shifts are`} uncovered.`, link: "/app/guardian/rota",
      });
    }
  }
  audit(s, by, "created", `${days.length === 1 ? "a day" : `${days.length} days`} they can't work`);
  return true;
}

/** CC-267 criterion 4: removing the mark gives the shift back, unless someone else has taken it. */
export function unmarkUnavailable(s: State, by: string, id: string) {
  const r = rotaOf(s);
  const u = r.unavailable.find((x) => x.id === id);
  if (!u || u.by !== by) { audit(s, by, "denied", "change someone else's days off"); return false; }
  r.unavailable = r.unavailable.filter((x) => x.id !== id);
  for (const sh of r.shifts.filter((x) => x.date === u.date && x.unavailableBy === by)) {
    delete sh.unavailableBy;
    if (sh.caregiverId === null && !sh.changed) reassign(s, sh, by, by);
  }
  audit(s, by, "removed", "a day they can't work");
  return true;
}

/**
 * CC-267 criterion 1: unavailable days as a viewer may see them. The caregiver sees their own reasons; everyone
 * else gets the day without any reason.
 */
export function unavailableFor(s: State, viewer: string): Unavailable[] {
  return (s.rota?.unavailable ?? []).map((u) => (u.by === viewer ? { ...u } : { id: u.id, by: u.by, date: u.date, at: u.at }));
}

/* ---------------- CC-268: four weeks of coverage ---------------- */

export type CoverageSlot = { shift: RotaShift; gap: boolean; soon: boolean };
export type CoverageDay = { date: string; slots: CoverageSlot[]; gaps: number };

/** CC-268: four weeks from today, each day's shifts with gaps first. A gap within 14 days is flagged as soon. */
export function coverage(s: State, days = COVERAGE_DAYS): CoverageDay[] {
  const today = todayOf(s);
  const r = view(s);
  const out: CoverageDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = plusDays(today, i);
    const slots = r.shifts
      .filter((x) => x.date === date)
      .map((shift) => ({ shift, gap: !shift.caregiverId, soon: !shift.caregiverId && i < SOON_DAYS }))
      .sort((a, b) => Number(b.gap) - Number(a.gap) || toMin(a.shift.start) - toMin(b.shift.start));
    out.push({ date, slots, gaps: slots.filter((x) => x.gap).length });
  }
  return out;
}

export const coverageGapCount = (s: State, days = COVERAGE_DAYS) => coverage(s, days).reduce((n, d) => n + d.gaps, 0);

/** CC-268 criterion 4: a day read as one line, gaps first. */
export function dayLine(s: State, day: CoverageDay) {
  const d = new Date(`${day.date}T12:00:00`);
  const head = `${WEEKDAY[d.getDay()]}, ${d.toLocaleDateString("en-US", { month: "long", day: "numeric" })}`;
  if (!day.slots.length) return `${head}: no shifts.`;
  const parts = day.slots.map(({ shift, gap }) => `${TYPE_LABEL[shift.type]}, ${fmtTime(shift.start)} to ${fmtTime(shift.end)}, ${gap ? "uncovered" : nameOf(s, shift.caregiverId)}`);
  return `${head}: ${day.gaps ? `${day.gaps} ${day.gaps === 1 ? "gap" : "gaps"}. ` : ""}${parts.join(". ")}.`;
}

/** CC-268 criterion 2: post a gap to the Help board for the people Guardian picks (everyone who can see it by default). */
export function postGap(s: State, by: string, shiftId: string, audience?: string[]) {
  if (!guardianOnly(s, by, "post a gap to the Help board")) return null;
  const sh = rotaOf(s).shifts.find((x) => x.id === shiftId);
  if (!sh || sh.caregiverId || sh.date < todayOf(s)) return null;
  const req = postHelp(s, by, {
    kind: "other", note: `Cover the ${TYPE_LABEL[sh.type].toLowerCase()} shift, ${fmtTime(sh.start)} to ${fmtTime(sh.end)}`,
    date: sh.date, time: sh.start, audience: audience ?? helpCandidates(s).map((m) => m.id),
  });
  if (req) sh.helpId = req.id;
  return req;
}

/** CC-268 criterion 2: ask one caregiver to cover a gap. They're told and can say yes or no. */
export function askToCover(s: State, by: string, shiftId: string, to: string) {
  if (!guardianOnly(s, by, "ask someone to cover a shift")) return false;
  const sh = rotaOf(s).shifts.find((x) => x.id === shiftId);
  if (!sh || sh.caregiverId || sh.date < todayOf(s)) return false;
  if (!shiftPeople(s).some((m) => m.id === to) || sh.unavailableBy === to) return false;
  if (shiftBlock(s, to)) return false; // Sprint 41, CC-171
  sh.askedTo = to;
  sh.askedAt = clock(s).toISOString();
  tellPerson(s, to, `rota-ask-${sh.id}-${to}`, `Guardian asked if you can cover the ${TYPE_LABEL[sh.type].toLowerCase()} shift on ${fmtShortDay(sh.date)}, ${fmtTime(sh.start)} to ${fmtTime(sh.end)}.`);
  audit(s, by, "created", `a request to ${nameOf(s, to)} to cover a shift`);
  return true;
}

/** Shifts someone has been asked to cover and hasn't answered. */
export const askedOf = (s: State, who: string) => (s.rota?.shifts ?? []).filter((x) => x.askedTo === who && !x.caregiverId && x.date >= todayOf(s)).sort((a, b) => a.date.localeCompare(b.date));

/** The person asked says yes (the shift and its tasks move to them) or no. Guardian hears either way. */
export function answerCover(s: State, by: string, shiftId: string, yes: boolean) {
  const sh = rotaOf(s).shifts.find((x) => x.id === shiftId);
  if (!sh || sh.askedTo !== by) { audit(s, by, "denied", "answer a request to cover a shift"); return false; }
  // Sprint 41, CC-171: an ask made before a credential expired can't put them on the shift now.
  if (yes && !sh.caregiverId && shiftBlock(s, by)) { audit(s, by, "denied", "cover a shift"); return false; }
  delete sh.askedTo; delete sh.askedAt;
  if (yes && !sh.caregiverId) {
    reassign(s, sh, by, by);
    sh.changed = true; sh.changedBy = by; sh.changedAt = clock(s).toISOString();
  }
  pushAlert(s, {
    key: `rota-answer-${sh.id}-${by}`, to: ["guardian"], severity: "info", title: "You have a shift update in Circle Care",
    detail: yes ? `${nameOf(s, by)} will cover the ${fmtShortDay(sh.date)} ${TYPE_LABEL[sh.type].toLowerCase()} shift.` : `${nameOf(s, by)} can't cover the ${fmtShortDay(sh.date)} ${TYPE_LABEL[sh.type].toLowerCase()} shift.`,
    link: "/app/guardian/rota",
  });
  audit(s, by, "updated", yes ? "said yes to covering a shift" : "said no to covering a shift");
  return true;
}

/* ---------------- CC-269: task lists for each shift type ---------------- */

function addTemplateTasks(s: State, sh: RotaShift) {
  const r = rotaOf(s);
  for (const item of r.templates.filter((t) => t.type === sh.type)) {
    if (r.tasks.some((t) => t.shiftId === sh.id && t.itemId === item.id)) continue;
    r.tasks.push({ id: uid("st"), shiftId: sh.id, title: item.title, itemId: item.id, ...(item.medicines ? { medicines: true } : {}) });
  }
}

export const templateFor = (s: State, type: ShiftType) => view(s).templates.filter((t) => t.type === type);

/** CC-269 criterion 3: a list change reaches shifts from tomorrow on; today's and past shifts stay as they were. */
function refreshFuture(s: State, type: ShiftType) {
  const r = rotaOf(s);
  const today = todayOf(s);
  const ids = new Set(r.templates.filter((t) => t.type === type).map((t) => t.id));
  const future = new Set(r.shifts.filter((x) => x.type === type && x.date > today).map((x) => x.id));
  r.tasks = r.tasks.filter((t) => !future.has(t.shiftId) || !t.itemId || ids.has(t.itemId) || !!t.doneBy);
  for (const sh of r.shifts.filter((x) => future.has(x.id))) addTemplateTasks(s, sh);
  for (const t of r.tasks.filter((x) => future.has(x.shiftId) && x.itemId)) {
    const item = r.templates.find((i) => i.id === t.itemId);
    if (item) t.title = item.title;
  }
}

/** CC-269 criteria 1 and 4: add a task to a list. A medicine task names no medicine or dose. */
export function addTemplateItem(s: State, by: string, type: ShiftType, title: string, medicines = false) {
  if (!guardianOnly(s, by, "change a shift task list")) return null;
  const text = medicines ? `${TYPE_LABEL[type]} medicines (see the medicine schedule)` : title.trim().slice(0, 80);
  if (!SHIFT_TYPES.includes(type) || !text) return null;
  const item: TemplateItem = { id: uid("tpl"), type, title: text, ...(medicines ? { medicines: true } : {}) };
  rotaOf(s).templates.push(item);
  refreshFuture(s, type);
  audit(s, by, "updated", `the ${type} shift task list`);
  return item;
}

export function removeTemplateItem(s: State, by: string, id: string) {
  if (!guardianOnly(s, by, "change a shift task list")) return false;
  const r = rotaOf(s);
  const item = r.templates.find((t) => t.id === id);
  if (!item) return false;
  r.templates = r.templates.filter((t) => t.id !== id);
  refreshFuture(s, item.type);
  audit(s, by, "updated", `the ${item.type} shift task list`);
  return true;
}

/** Move a task up (-1) or down (+1) within its list. */
export function moveTemplateItem(s: State, by: string, id: string, dir: -1 | 1) {
  if (!guardianOnly(s, by, "change a shift task list")) return false;
  const r = rotaOf(s);
  const item = r.templates.find((t) => t.id === id);
  if (!item) return false;
  const same = r.templates.filter((t) => t.type === item.type);
  const i = same.indexOf(item);
  const j = i + dir;
  if (j < 0 || j >= same.length) return false;
  const a = r.templates.indexOf(same[i]);
  const b = r.templates.indexOf(same[j]);
  [r.templates[a], r.templates[b]] = [r.templates[b], r.templates[a]];
  audit(s, by, "updated", `the ${item.type} shift task list`);
  return true;
}

/* ---------------- CC-270: who is coming today ---------------- */

export type ComingToday =
  | { kind: "person"; person: Member; start: string; end: string; here: boolean }
  | { kind: "arranging"; start: string; end: string; here: boolean };

const endsAfter = (start: string, end: string, nowMin: number) => toMin(end) <= toMin(start) || toMin(end) > nowMin;

/**
 * CC-270: the next shift today that hasn't ended, from the rota, or else from the weekly schedule (CC-54).
 * An uncovered shift says Guardian is arranging someone; never a blank.
 */
export function comingToday(s: State): ComingToday | null {
  const today = todayOf(s);
  const now = clock(s);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const rota = (s.rota?.shifts ?? []).filter((x) => x.date === today).map((x) => ({ start: x.start, end: x.end, id: x.caregiverId }));
  const weekly = shiftForDay(s, today).map((x) => ({ start: x.start, end: x.end, id: x.caregiverId && x.accepted ? x.caregiverId : null }));
  const list = (rota.length ? rota : weekly).filter((x) => endsAfter(x.start, x.end, nowMin)).sort((a, b) => toMin(a.start) - toMin(b.start));
  const next = list[0];
  if (!next) return null;
  const person = next.id ? member(s, next.id) : undefined;
  // A shift that has started (and hasn't ended) is "here until", not "coming at".
  const here = toMin(next.start) <= nowMin && (toMin(next.end) > nowMin || toMin(next.end) <= toMin(next.start));
  return person && person.status === "active" ? { kind: "person", person, start: next.start, end: next.end, here } : { kind: "arranging", start: next.start, end: next.end, here };
}

/** "9 in the morning", "2:30 in the afternoon", "6 in the evening", "10 at night". */
export function spokenTime(t: string) {
  const m = toMin(t);
  const h = Math.floor(m / 60);
  const min = m % 60;
  const h12 = h % 12 || 12;
  const part = h < 12 ? (h === 0 ? "at night" : "in the morning") : h < 17 ? "in the afternoon" : h < 21 ? "in the evening" : "at night";
  if (h === 12 && min === 0) return "noon";
  return `${h12}${min ? `:${String(min).padStart(2, "0")}` : ""} ${part}`;
}

/** CC-270 criterion 2: what the tile says aloud. */
export function comingTodaySay(c: ComingToday) {
  if (c.kind === "arranging") return `Guardian is arranging someone for ${c.here ? `now until ${spokenTime(c.end)}` : spokenTime(c.start)}.`;
  return c.here ? `${c.person.short} is with you until ${spokenTime(c.end)}.` : `${c.person.short} is coming at ${spokenTime(c.start)}.`;
}

/* ---------------- CC-271: the demo scenario ---------------- */

/**
 * CC-271: a rota on dummy profiles. Caregiver works weekday mornings; the evening caregiver, a second made-up caregiver, works evenings two
 * days on and one off. Evening caregiver's first evening was given to Caregiver as a one-off change, so its tasks moved with it, and the evening caregiver
 * can't work a later evening, which leaves exactly one gap in the next four weeks.
 */
export function loadShiftPatternsDemo(s: State) {
  const r = rotaOf(s);
  const demoPatterns = new Set(r.patterns.filter((p) => p.demo).map((p) => p.id));
  r.patterns = r.patterns.filter((p) => !p.demo);
  removeShifts(s, (x) => demoPatterns.has(x.patternId));
  r.unavailable = r.unavailable.filter((u) => u.by !== DEMO_CAREGIVER);
  if (!s.members.some((m) => m.id === DEMO_CAREGIVER)) {
    s.members.push({ id: DEMO_CAREGIVER, name: "Evening caregiver", short: "Evening caregiver", role: "pro", relation: "Home care aide", phone: "+1 (415) 555-0163", color: "#BF5AF2", status: "active", demo: true });
  } else {
    const evening = s.members.find((m) => m.id === DEMO_CAREGIVER)!;
    evening.status = "active";
  }
  const today = todayOf(s);
  const tomorrow = plusDays(today, 1);
  const now = clock(s).toISOString();
  const caregiver: RotaPattern = { id: uid("rp"), rule: "weekly", days: [1, 2, 3, 4, 5], on: 0, off: 0, anchor: tomorrow, from: tomorrow, start: "08:00", end: "12:00", type: "morning", caregiverId: CAREGIVER, by: GUARDIAN, at: now, demo: true };
  const evening: RotaPattern = { id: uid("rp"), rule: "onoff", days: [], on: 2, off: 1, anchor: tomorrow, from: tomorrow, start: "17:00", end: "20:00", type: "evening", caregiverId: DEMO_CAREGIVER, by: GUARDIAN, at: now, demo: true };
  r.patterns.push(caregiver, evening);
  topUp(s);
  const evenings = r.shifts.filter((x) => x.patternId === evening.id).sort((a, b) => a.date.localeCompare(b.date));
  // One-off change: Evening caregiver's first evening goes to Caregiver, and its tasks go with it.
  const first = evenings[0];
  reassign(s, first, CAREGIVER, GUARDIAN);
  first.changed = true; first.changedBy = GUARDIAN; first.changedAt = now;
  // One gap: The evening caregiver can't work his third evening (within the next 14 days).
  const gap = evenings[2];
  r.unavailable.push({ id: uid("un"), by: DEMO_CAREGIVER, date: gap.date, reason: "Family event", at: now });
  reassign(s, gap, null, DEMO_CAREGIVER);
  gap.unavailableBy = DEMO_CAREGIVER;
  s.demoScenario = "shift-patterns";
  audit(s, GUARDIAN, "created", "the Shift Patterns demo scenario (dummy profiles)");
  return true;
}

/** CC-271 criterion 1: in the demo scenario every person carries the label. */
export const personTag = (s: State, m?: Member) => (m && (m.demo || s.demoScenario === "shift-patterns") ? DEMO_LABEL : undefined);

/** For Guardian's away mode and the weekly schedule: is anyone uncovered on a rota shift today? */
export const rotaGapsSoon = (s: State) => coverage(s, SOON_DAYS).reduce((n, d) => n + d.gaps, 0);
