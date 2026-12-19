import type { FamilyVisit, HelpRequest, Persona, State } from "./types";
import { audit } from "./store";
import { can } from "./policy";
import { clock, personaOf, todayOf } from "./selectors";
import { canSeeHelp } from "./help";
import { liveVisits } from "./visits";
import { ROLE_NAME, roleName } from "./onCall";
import { pushCalmNote, CALM_PREFIX } from "./calmAlerts";
import { fmtTime, fromMin, hm, minutesOfDay, toMin } from "../lib/time";

// Sprint 60: Running Late (CC-557, CC-558) and how long a visitor can stay (CC-561, CC-562). Dummy profiles only.
// A visit is one the member has: a visit they planned on the visit plan ("fv:<id>") or "A visit" request they took on
// the Help board ("hr:<id>"), as in Sprint 58's tasks while visiting. Only that member sets its new arrival time or how
// long they can stay. Elder's home reads both, worked out when read; nothing is stored about her.

export const LATE_CHOICES = [15, 30, 60] as const;
export type LateMin = (typeof LATE_CHOICES)[number];
export const STAY_CHOICES: readonly { min: number | null; label: string }[] = [
  { min: 30, label: "30 min" },
  { min: 60, label: "1 hour" },
  { min: 120, label: "2 hours" },
  { min: null, label: "Not sure" },
];
/** CC-562: the leaving-soon note shows for the last 15 minutes of a visit with a set length. */
export const LEAVING_SOON_MIN = 15;

type Target = { key: string; date: string; planned: string; visitor: string | undefined; rec: FamilyVisit | HelpRequest; live: boolean };

/** The visit a key names, with its day, planned arrival time and the member who has it. */
export function visitTarget(s: State, key: string): Target | null {
  const [kind, id] = [key.slice(0, 3), key.slice(3)];
  if (kind === "fv:") {
    const v = (s.familyVisits ?? []).find((x) => x.id === id);
    if (!v) return null;
    return { key, date: v.date, planned: v.start, visitor: v.by, rec: v, live: liveVisits(s).some((x) => x.id === id) };
  }
  if (kind === "hr:") {
    const r = (s.help ?? []).find((x) => x.id === id);
    if (!r || r.kind !== "visit") return null;
    return { key, date: r.date, planned: r.time, visitor: r.claimedBy, rec: r, live: r.status === "claimed" };
  }
  return null;
}

/** The arrival time the circle sees now: the new time while running late, else the planned one. */
export const arrivalOf = (t: Target) => t.rec.late?.until ?? t.planned;

/** Whether `by` has this visit and may set its times. Refusals are audited. */
function mine(s: State, by: string, key: string, what: string): Target | null {
  const t = visitTarget(s, key);
  if (!t || !t.live || t.visitor !== by || !can(s, by, "write", "visitTimes")) { audit(s, by, "denied", what); return null; }
  return t;
}

/** Who in the circle hears about this visit: people who can see it, never the visitor, and not Elder (her home shows it). */
function circleFor(s: State, t: Target): Persona[] {
  const out = new Set<Persona>();
  for (const m of s.members) {
    if (m.status !== "active" || m.id === t.visitor || m.role === "elder") continue;
    const sees = t.key.startsWith("fv:") ? can(s, m.id, "read", "visits") : canSeeHelp(s, m.id, t.rec as HelpRequest);
    const p = personaOf(m.id);
    if (sees && p) out.add(p);
  }
  return [...out];
}

/** CC-557 AC3: the calm note's words. Only the new time: no place and no reason. */
export const lateNote = (role: string, until: string) => `${role} is now coming at ${fmtTime(until)}.`;

export type LateResult = { until: string; noted: boolean } | null;

/**
 * CC-557: "Running late" by 15, 30 or 60 minutes, on the day of the visit, before arriving. The new time counts from the
 * planned time, so picking again replaces it (AC2). The circle gets one calm note per visit, held in quiet hours (AC3);
 * a later change updates that note's time and sends nothing new.
 */
export function setLate(s: State, by: string, key: string, min: number): LateResult {
  const t = mine(s, by, key, "set a visit's new arrival time");
  if (!t) return null;
  if (!LATE_CHOICES.includes(min as LateMin) || t.date !== todayOf(s) || t.rec.arrivedAt) { audit(s, by, "denied", "set a visit's new arrival time"); return null; }
  const was = t.rec.late?.was ?? t.planned;
  const end = toMin(was) + min;
  if (end >= 24 * 60) { audit(s, by, "denied", "set a visit's new arrival time"); return null; }
  const until = fromMin(end);
  t.rec.late = { until, was, by, at: clock(s).toISOString() };
  const detail = lateNote(roleName(s, by), until);
  const noteKey = `${CALM_PREFIX}late-${key}`;
  const old = s.alerts.find((a) => a.key === noteKey);
  let noted = false;
  if (old) old.detail = detail;
  else noted = pushCalmNote(s, { key: noteKey, to: circleFor(s, t), detail });
  audit(s, by, "updated", "a visit's arrival time (running late)");
  return { until, noted };
}

/** CC-561: how long the visitor can stay. null is "Not sure", which shows no leaving time. */
export function setStay(s: State, by: string, key: string, min: number | null) {
  const t = mine(s, by, key, "set how long they can stay at a visit");
  if (!t) return false;
  if (!STAY_CHOICES.some((c) => c.min === min)) { audit(s, by, "denied", "set how long they can stay at a visit"); return false; }
  t.rec.stay = { min, by, at: clock(s).toISOString() };
  audit(s, by, "updated", "how long they can stay at a visit");
  return true;
}

/** CC-558 AC2, CC-562 AC2: the visitor says they've arrived, or that they've left. On the visit's day only. */
export function markArrived(s: State, by: string, key: string) {
  const t = mine(s, by, key, "check in to a visit");
  if (!t || t.date !== todayOf(s) || t.rec.arrivedAt) { if (t) audit(s, by, "denied", "check in to a visit"); return false; }
  t.rec.arrivedAt = clock(s).toISOString();
  audit(s, by, "updated", "a visit (arrived)");
  return true;
}

export function markLeft(s: State, by: string, key: string) {
  const t = mine(s, by, key, "check out of a visit");
  if (!t || t.date !== todayOf(s) || !t.rec.arrivedAt || t.rec.leftAt) { if (t) audit(s, by, "denied", "check out of a visit"); return false; }
  t.rec.leftAt = clock(s).toISOString();
  audit(s, by, "updated", "a visit (left)");
  return true;
}

/** CC-561 AC1: when the visitor will leave: from when they arrived, else from the arrival time. None for "Not sure". */
export function leaveTime(t: Target): string | undefined {
  const min = t.rec.stay?.min;
  if (!min) return undefined;
  const from = t.rec.arrivedAt ? hm(new Date(t.rec.arrivedAt)) : arrivalOf(t);
  const end = toMin(from) + min;
  return end < 24 * 60 ? fromMin(end) : "23:59";
}

/** CC-561 AC1: the line on the visitor's own card. */
export const leaveLine = (leave: string) => `You'll leave around ${fmtTime(leave)}`;

/** Today's visits that are still going ahead, for Elder's home. */
function today(s: State): Target[] {
  const day = todayOf(s);
  const keys = [
    ...liveVisits(s).filter((v) => v.date === day).map((v) => `fv:${v.id}`),
    ...(s.help ?? []).filter((r) => r.kind === "visit" && r.status === "claimed" && r.date === day).map((r) => `hr:${r.id}`),
  ];
  return keys.map((k) => visitTarget(s, k)).filter((t): t is Target => !!t && t.live);
}

export type ArrivalNote = { key: string; role: string; until: string; was: string };

/** CC-558: on Elder's home, each visitor running late today, until they arrive (AC2). By role name only. */
export function arrivalNotes(s: State, viewer: string): ArrivalNote[] {
  if (!can(s, viewer, "read", "visitTimes")) return [];
  return today(s)
    .filter((t) => t.rec.late && !t.rec.arrivedAt && !t.rec.leftAt && t.visitor)
    .map((t) => ({ key: t.key, role: ROLE_NAME[s.members.find((m) => m.id === t.visitor)?.role ?? "family"], until: t.rec.late!.until, was: t.rec.late!.was }));
}

/** CC-558 AC1: "Caregiver is coming at 3:30 PM". */
export const arrivalLine = (n: ArrivalNote) => `${n.role} is coming at ${fmtTime(n.until)}`;

export type LeavingNote = { key: string; role: string; leave: string; left: number };

/** CC-562: in the last 15 minutes of a visit with a set length, once it has started, until the visitor leaves (AC2). */
export function leavingNotes(s: State, viewer: string): LeavingNote[] {
  if (!can(s, viewer, "read", "visitTimes")) return [];
  const now = minutesOfDay(clock(s));
  const out: LeavingNote[] = [];
  for (const t of today(s)) {
    const leave = leaveTime(t);
    if (!leave || t.rec.leftAt || !t.visitor) continue;
    const started = !!t.rec.arrivedAt || now >= toMin(arrivalOf(t));
    const left = toMin(leave) - now;
    if (started && left > 0 && left <= LEAVING_SOON_MIN) {
      out.push({ key: t.key, role: ROLE_NAME[s.members.find((m) => m.id === t.visitor)?.role ?? "family"], leave, left });
    }
  }
  return out;
}

/** CC-562 AC1: "Caregiver leaves at 3:00 PM". */
export const leavingLine = (n: LeavingNote) => `${n.role} leaves at ${fmtTime(n.leave)}`;
