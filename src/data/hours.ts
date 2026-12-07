import type { State, HoursCorrection, HoursReason, HoursWeek, Visit } from "./types";
import { audit, pushAlert, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock, nameOf, todayOf } from "./selectors";
import { GUARDIAN } from "./demo";
import { addDays, at as atTime, fmtTime, uid, ymd } from "../lib/time";

// Sprint 41, CC-152 "Timesheet from check-in and check-out". A caregiver's hours are worked out from her visits'
// check-in and check-out times, a week at a time (Sunday to Saturday, like the rota). This is hours only: nothing here
// knows about pay, rates or money, and nothing approves or disputes a week (that's CC-153). Plain functions on the
// state, so the store, the tests and a future API share them.

/** The reasons a time can be corrected. A fixed list, so no free text about Elder ends up on a timesheet. */
export const HOURS_REASONS: { key: HoursReason; label: string }[] = [
  { key: "forgot", label: "Forgot to check in or out" },
  { key: "phone", label: "Phone or app trouble" },
  { key: "wrong", label: "Tapped at the wrong time" },
  { key: "other", label: "Something else" },
];
export const reasonLabel = (r: HoursReason) => HOURS_REASONS.find((x) => x.key === r)?.label ?? "Something else";

/** How many weeks back My hours goes. */
export const HOURS_WEEKS_BACK = 8;

const DAY = (d: string) => new Date(`${d}T12:00:00`);
/** The Sunday that starts the week a day falls in. */
export const weekStartOf = (date: string) => ymd(addDays(DAY(date), -DAY(date).getDay()));
export const weekDates = (weekStart: string) => Array.from({ length: 7 }, (_, i) => ymd(addDays(DAY(weekStart), i)));
/** "October 11", for "Hours from Caregiver, week of October 11". */
export const weekLabel = (weekStart: string) => DAY(weekStart).toLocaleDateString("en-US", { month: "long", day: "numeric" });
/** "Oct 11 to 17", or "Oct 25 to Nov 1" across a month. */
export function weekRange(weekStart: string) {
  const a = DAY(weekStart), b = addDays(a, 6);
  const m = (d: Date) => d.toLocaleDateString("en-US", { month: "short" });
  return `${m(a)} ${a.getDate()} to ${m(b) === m(a) ? "" : `${m(b)} `}${b.getDate()}`;
}

/** "6 h 3 min", "6 h", "45 min", "0 h". */
export function fmtHours(min: number) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  if (!h && !m) return "0 h";
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
}

/** AC5: only the caregiver herself and Guardian see a caregiver's hours. */
export function canSeeHours(s: State, viewerId: string, caregiverId: string) {
  if (!can(s, viewerId, "read", "hours")) return false;
  return viewerId === caregiverId || roleOf(s, viewerId) === "guardian";
}

const correctionsOf = (s: State) => s.hoursCorrections ?? [];

/** The newest correction to one time on a visit, if any. */
export function lastCorrection(s: State, visitId: string, field: HoursCorrection["field"]) {
  const list = correctionsOf(s).filter((c) => c.visitId === visitId && c.field === field);
  return list[list.length - 1];
}

/** A visit's check-in or check-out as the timesheet counts it: the newest correction, or the visit's own time. */
export const timeOf = (s: State, v: Visit, field: HoursCorrection["field"]) => lastCorrection(s, v.id, field)?.to ?? v[field];

/** Whether a week was already sent to Guardian, which locks it. */
export const sentWeek = (s: State, caregiverId: string, weekStart: string): HoursWeek | undefined =>
  (s.hoursWeeks ?? []).find((w) => w.caregiverId === caregiverId && w.weekStart === weekStart);

export type HoursRow = {
  visit: Visit;
  date: string;
  checkIn: string;
  checkOut?: string;
  /** Counted minutes: none while still on shift or with the check-out missing. */
  minutes: number;
  /** done: both times; open: still on shift today; missing: a past day with no check-out (AC2). */
  state: "done" | "open" | "missing";
  /** AC3: the times that were corrected, with the reason. */
  corrected: { field: HoursCorrection["field"]; reason: HoursReason }[];
  /** Checked in by hand, not by location (CC-56). */
  manual: boolean;
};

export type HoursDay = { date: string; rows: HoursRow[]; minutes: number; tasksDone: number };

export type HoursWeekView = {
  caregiverId: string;
  weekStart: string;
  days: HoursDay[];
  rows: HoursRow[];
  totalMin: number;
  /** Days with a check-out missing. */
  flags: number;
  /** Still on shift today. */
  open: boolean;
  /** The week's Saturday has passed. */
  ended: boolean;
  sent?: HoursWeek;
};

/**
 * AC1, AC2, AC6: one caregiver's week, Sunday to Saturday. Each visit counts on its own date, even one that runs past
 * midnight. A day's hours are check-out minus check-in; a past visit with no check-out says "Check-out missing" and
 * counts nothing. Tasks done are the care tasks and rota tasks she finished that day. Null for anyone who may not see it.
 */
export function hoursWeek(s: State, viewerId: string, caregiverId: string, weekStart: string): HoursWeekView | null {
  if (!canSeeHours(s, viewerId, caregiverId)) return null;
  const today = todayOf(s);
  const dates = weekDates(weekStart);
  const shiftDate = new Map((s.rota?.shifts ?? []).map((x): [string, string] => [x.id, x.date]));
  const days: HoursDay[] = dates.map((date) => {
    const rows = s.visits
      .filter((v) => v.caregiverId === caregiverId && v.date === date && !!timeOf(s, v, "checkIn"))
      .map((v): HoursRow => {
        const checkIn = timeOf(s, v, "checkIn")!;
        const checkOut = timeOf(s, v, "checkOut");
        const state = checkOut ? "done" : date === today && !v.checkOut ? "open" : "missing";
        const minutes = checkOut ? Math.max(0, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 60000)) : 0;
        const corrected = (["checkIn", "checkOut"] as const).flatMap((field) => {
          const c = lastCorrection(s, v.id, field);
          return c ? [{ field, reason: c.reason }] : [];
        });
        return { visit: v, date, checkIn, checkOut, minutes, state, corrected, manual: !!v.manualReason };
      })
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn));
    const tasksDone = s.taskLogs.filter((l) => l.by === caregiverId && l.date === date).length
      + (s.rota?.tasks ?? []).filter((t) => t.doneBy === caregiverId && shiftDate.get(t.shiftId) === date).length;
    return { date, rows, minutes: rows.reduce((n, r) => n + r.minutes, 0), tasksDone };
  });
  const rows = days.flatMap((d) => d.rows);
  return {
    caregiverId, weekStart, days, rows,
    totalMin: days.reduce((n, d) => n + d.minutes, 0),
    flags: rows.filter((r) => r.state === "missing").length,
    open: rows.some((r) => r.state === "open"),
    ended: dates[6] < today,
    sent: sentWeek(s, caregiverId, weekStart),
  };
}

/** Why a week can't be sent yet, in plain words, or null when it can (AC4). */
export function cantSend(s: State, by: string, w: HoursWeekView): string | null {
  if (w.sent) return "Sent to Guardian.";
  if (w.caregiverId !== by || !can(s, by, "write", "hours")) return "Only the caregiver whose hours these are can send them.";
  if (!w.rows.length) return "No visits this week.";
  if (w.flags) return w.flags === 1 ? "Add the missing check-out first." : `Add the ${w.flags} missing check-outs first.`;
  if (w.open) return "Check out first.";
  if (!w.ended) return "You can send this week once it ends on Saturday.";
  return null;
}

/** The weeks My hours can show, newest first: this week and the ones before it. */
export function hoursWeekStarts(s: State) {
  const first = weekStartOf(todayOf(s));
  return Array.from({ length: HOURS_WEEKS_BACK + 1 }, (_, i) => ymd(addDays(DAY(first), -7 * i)));
}

const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/**
 * What a correction would set, or why it can't be made, in plain words. A check-out earlier in the day than the
 * check-in is the next morning: the visit still counts on its own date.
 */
export function planCorrection(s: State, by: string, visitId: string, field: HoursCorrection["field"], time: string): { problem: string } | { to: Date; from?: string } {
  const v = s.visits.find((x) => x.id === visitId);
  if (!v || v.caregiverId !== by) return { problem: "That visit isn't one of yours." };
  if (!isTime(time)) return { problem: "Enter a time." };
  if (sentWeek(s, by, weekStartOf(v.date))) return { problem: "This week was sent to Guardian, so it's locked." };
  const today = todayOf(s);
  if (v.date > today) return { problem: "That visit hasn't happened yet." };
  if (v.date === today && !!v.checkIn && !v.checkOut) return { problem: "You're still on this shift. Check out from Today instead." };
  const inNow = timeOf(s, v, "checkIn");
  const outNow = timeOf(s, v, "checkOut");
  let to = atTime(v.date, time);
  if (field === "checkIn") {
    if (outNow && to.getTime() >= new Date(outNow).getTime()) return { problem: "The check-in has to be before the check-out." };
  } else {
    if (!inNow) return { problem: "Add the check-in first." };
    const start = new Date(inNow).getTime();
    if (to.getTime() <= start) to = addDays(to, 1);
    if (to.getTime() - start > 24 * 3600000) return { problem: "That's more than 24 hours after the check-in." };
  }
  if (to.getTime() > clock(s).getTime()) return { problem: "That time hasn't happened yet." };
  const from = field === "checkIn" ? inNow : outNow;
  if (from && new Date(from).getTime() === to.getTime()) return { problem: "That's the time it already shows." };
  return from ? { to, from } : { to };
}

/**
 * AC3: the caregiver corrects a check-in or check-out time with a reason. The visit keeps its own time; the correction
 * is a new record, and the audit log keeps the time before. Refused for someone else's visit, a week already sent, a
 * visit she's still on, a time in the future, or a check-out before the check-in (see planCorrection).
 */
export function correctHours(s: State, by: string, visitId: string, field: HoursCorrection["field"], time: string, reason: HoursReason): HoursCorrection | null {
  if (!allowed(s, by, "write", "hours")) return null;
  if (!HOURS_REASONS.some((r) => r.key === reason)) return null;
  const plan = planCorrection(s, by, visitId, field, time);
  if ("problem" in plan) { audit(s, by, "denied", "correct hours"); return null; }
  const v = s.visits.find((x) => x.id === visitId)!;
  const c: HoursCorrection = { id: uid("hc"), visitId, field, ...(plan.from ? { from: plan.from } : {}), to: plan.to.toISOString(), reason, by, at: clock(s).toISOString() };
  s.hoursCorrections = [...correctionsOf(s), c];
  const what = field === "checkIn" ? "check-in" : "check-out";
  audit(s, by, "updated", `hours on ${v.date}: ${what} ${plan.from ? `was ${fmtTime(plan.from)}` : "was missing"}, now ${fmtTime(plan.to)} (${reasonLabel(reason).toLowerCase()})`);
  return c;
}

/**
 * AC4: with nothing missing and the week over, the caregiver sends it to Guardian. Guardian sees "Hours from Caregiver,
 * week of [date]" in Approvals with the same table, read only, and the week is locked.
 */
export function sendHours(s: State, by: string, weekStart: string): HoursWeek | null {
  if (!allowed(s, by, "write", "hours")) return null;
  const w = hoursWeek(s, by, by, weekStart);
  if (!w || cantSend(s, by, w)) { audit(s, by, "denied", "send hours to Guardian"); return null; }
  const now = clock(s).toISOString();
  const rec: HoursWeek = { id: uid("hw"), caregiverId: by, weekStart, sentBy: by, sentAt: now };
  s.hoursWeeks = [...(s.hoursWeeks ?? []), rec];
  audit(s, by, "created", `hours for the week of ${weekStart}, sent to Guardian`);
  if (can(s, GUARDIAN, "read", "hours")) {
    pushAlert(s, { key: `hours-sent-${rec.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `Hours from ${nameOf(s, by)}, week of ${weekLabel(weekStart)}.`, link: "/app/guardian/approvals" });
  }
  return rec;
}

/** What Guardian sees under Approvals: every week sent to her, newest first. Read only. */
export function sentHours(s: State, viewerId: string) {
  return (s.hoursWeeks ?? [])
    .filter((w) => canSeeHours(s, viewerId, w.caregiverId))
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
    .map((w) => ({ sent: w, week: hoursWeek(s, viewerId, w.caregiverId, w.weekStart)! }));
}
