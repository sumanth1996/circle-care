// Sprint 26 part 2, "Safer Doses": as-needed medicines with the label's limits (CC-241), recording a dose with
// label warnings (CC-242), one medicine's dose history (CC-245) and "Ask at the next visit" (CC-247).
//
// The label and warning wording here is a proof-of-concept draft. It hasn't been reviewed by a pharmacist, so
// every screen that shows it carries POC_NOTE. Circle Care never blocks a dose: it warns and tells Guardian.

import type { Appointment, Medication, PrnDose, State, VisitQuestion } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { ref } from "./phiRefs"; // CC-350: audit names health records by reference
import { can, roleOf } from "./policy";
import { clock, doseThresholds, nameOf, todayOf, yesterdayOf } from "./selectors";
import * as questions from "./visitQuestions";
import { GUARDIAN } from "./demo";
import { addDays, at as atTime, fmtTime, uid, ymd } from "../lib/time";

/** Shown wherever label limits or warnings appear, until a pharmacist signs the wording off. */
export const POC_NOTE = "Dummy profile (demo): the label and warning wording is a proof-of-concept draft until a pharmacist reviews it.";

export const NO_LIMITS = "Label limits not entered. Circle Care won't warn about timing for this medicine.";
export const ONLY_OWNERS = "Only Elder or Guardian can change the label limits.";

/** Guardian's lock screen says only this; the medicine and the times are in the app (CC-31). */
export const WARNING_TITLE = "Circle Care needs your attention";

export const isPrn = (m?: Medication) => !!m?.prn;
export const hasLimits = (m: Medication) => !!(m.prn?.minHours || m.prn?.max24h);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "As needed. The label says: at least 4 hours apart, no more than 3 in 24 hours." */
export function labelLine(m: Medication) {
  const p = m.prn;
  if (!p) return "";
  const parts: string[] = [];
  if (p.minHours) parts.push(`at least ${plural(p.minHours, "hour", "hours")} apart`);
  if (p.max24h) parts.push(`no more than ${p.max24h} in 24 hours`);
  return parts.length ? `As needed. The label says: ${parts.join(", ")}.` : "As needed.";
}

/** "at least 4 hours apart, no more than 3 in 24 hours", for the change history. */
export function limitsText(m: Medication) {
  return labelLine(m).replace(/^As needed\.( The label says: )?/, "").replace(/\.$/, "") || "not entered";
}

/** "Copied from the label by Guardian. If you're not sure, ask Elder's pharmacist." */
export const copiedLine = (s: State, m: Medication) =>
  m.prn ? `Copied from the label by ${nameOf(s, m.prn.by)}. If you're not sure, ask Elder's pharmacist.` : "";

/** Only Elder and Guardian change the limits (the "meds" write rule). Caregiver and Family member see them. */
export const canEditLimits = (s: State, who: string) => can(s, who, "write", "meds");

const monthDay = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** "at 2:10 PM", "yesterday at 2:10 PM" or "on Nov 25 at 2:10 PM". */
export function whenText(s: State, iso: string) {
  const d = new Date(iso);
  const day = ymd(d);
  if (day === todayOf(s)) return `at ${fmtTime(d)}`;
  if (day === yesterdayOf(s)) return `yesterday at ${fmtTime(d)}`;
  return `on ${monthDay(d)} at ${fmtTime(d)}`;
}

/** As-needed doses of one medicine up to now, oldest first. */
export function prnFor(s: State, medId: string) {
  const now = clock(s).getTime();
  return (s.prnDoses ?? []).filter((d) => d.medId === medId && new Date(d.at).getTime() <= now).sort((a, b) => a.at.localeCompare(b.at));
}

export const lastGiven = (s: State, medId: string): PrnDose | undefined => prnFor(s, medId).at(-1);

/** CC-242: "Last given at 2:10 PM by Caregiver". Never a next time: that's for the label and the pharmacist. */
export function lastGivenLine(s: State, medId: string) {
  const d = lastGiven(s, medId);
  return d ? `Last given ${whenText(s, d.at)} by ${nameOf(s, d.by)}` : "Not given yet";
}

export interface PrnCheck {
  last?: PrnDose;
  /** Sooner than the label's hours apart. */
  tooSoon: boolean;
  /** One more would be more than the label's most in 24 hours. */
  overMax: boolean;
  /** Doses in the last 24 hours, before this one. */
  in24: number;
}

/** What the label says about giving one now. With no limits entered, nothing is checked. */
export function checkPrn(s: State, medId: string): PrnCheck {
  const m = s.meds.find((x) => x.id === medId);
  const now = clock(s).getTime();
  const last = lastGiven(s, medId);
  const in24 = prnFor(s, medId).filter((d) => now - new Date(d.at).getTime() < 24 * 3600000).length;
  const p = m?.prn;
  const tooSoon = !!(p?.minHours && last && now - new Date(last.at).getTime() < p.minHours * 3600000);
  const overMax = !!(p?.max24h && in24 + 1 > p.max24h);
  return { last, tooSoon, overMax, in24 };
}

/** "The last one was given at 2:10 PM by Caregiver. The label says at least 4 hours apart." */
export function tooSoonDetail(s: State, m: Medication, c: PrnCheck) {
  if (!c.last) return "";
  return `The last one was given ${whenText(s, c.last.at)} by ${nameOf(s, c.last.by)}. The label says at least ${plural(m.prn?.minHours ?? 0, "hour", "hours")} apart.`;
}

/** "That would be 4 in the last 24 hours. The label says no more than 3." */
export function overMaxDetail(m: Medication, c: PrnCheck) {
  return `That would be ${c.in24 + 1} in the last 24 hours. The label says no more than ${m.prn?.max24h}.`;
}

export function warningWords(d: Pick<PrnDose, "warnings">) {
  const w = d.warnings ?? [];
  const out: string[] = [];
  if (w.includes("too-soon")) out.push("Sooner than the label says");
  if (w.includes("over-max")) out.push("More than the label says in 24 hours");
  return out.join(". ");
}

/**
 * CC-242: record one dose of an as-needed medicine. It's never blocked: a dose sooner than the label's hours apart,
 * or over its most in 24 hours, is saved with the warning, and Guardian gets an urgent alert (it reaches her in quiet
 * hours) whose lock-screen text names nothing. Returns the dose, or null when nothing was saved.
 */
export function recordPrn(s: State, by: string, medId: string): PrnDose | null {
  const m = s.meds.find((x) => x.id === medId);
  if (!m?.prn || m.stopped || m.paused) return null;
  if (!allowed(s, by, "write", "doses")) return null;
  const c = checkPrn(s, medId);
  const warnings: PrnDose["warnings"] = [];
  if (c.tooSoon) warnings.push("too-soon");
  if (c.overMax) warnings.push("over-max");
  const d: PrnDose = { id: uid("prn"), medId, by, at: clock(s).toISOString(), ...(warnings.length ? { warnings } : {}) };
  s.prnDoses = [...(s.prnDoses ?? []), d];
  audit(s, by, "created", `an as-needed dose of ${ref("med", m.id)}${warnings.length ? `, ${warningWords(d).toLowerCase()}` : ""}`);
  if (warnings.length && by !== GUARDIAN) {
    const why = [c.tooSoon ? tooSoonDetail(s, m, c) : "", c.overMax ? overMaxDetail(m, c) : ""].filter(Boolean).join(" ");
    pushAlert(s, {
      key: `prn-warn-${d.id}`, to: ["guardian"], severity: "warning", urgent: true, title: WARNING_TITLE,
      detail: `${nameOf(s, by)} recorded ${m.name} ${whenText(s, d.at)}: ${warningWords(d).toLowerCase()}. ${why}`,
      link: "/app/guardian/meds",
    });
  }
  return d;
}

/* ---------- CC-245: one medicine's dose history ---------- */

export type HistoryKind = "taken" | "late" | "skipped" | "refused" | "missed" | "undone" | "as-needed";
export const kindWord: Record<HistoryKind, string> = {
  taken: "Taken", late: "Taken late", skipped: "Skipped", refused: "Declined", missed: "Missed", undone: "Undone", "as-needed": "Taken (as needed)",
};

export interface HistoryRow {
  key: string;
  date: string;
  /** When it happened; for a missed dose, when it was due. */
  at: string;
  kind: HistoryKind;
  by?: string;
  note?: string;
  /** The scheduled time, for scheduled doses. */
  time?: string;
  prn?: PrnDose;
}

export const HISTORY_DAYS = 14;

/** History needs both the medicine and its doses: Caregiver only on shift, Family member only while Elder shares with him. */
export const canSeeHistory = (s: State, viewer: string) => can(s, viewer, "read", "meds") && can(s, viewer, "read", "doses");

/** Days a paid caregiver checked in for a visit. */
const workedDays = (s: State, viewer: string) => new Set(s.visits.filter((v) => v.caregiverId === viewer && v.checkIn).map((v) => v.date));

/**
 * CC-245: the last 14 days of one medicine, newest first: taken, taken late, skipped, declined, missed and undone,
 * each with when and who. As-needed doses show when, who and any warning. A paid caregiver sees only the days she
 * worked. A dose counts as missed once Guardian would have been alerted, and only from when records began.
 */
export function historyFor(s: State, viewer: string, medId: string, days = HISTORY_DAYS): HistoryRow[] {
  const m = s.meds.find((x) => x.id === medId);
  if (!m || !canSeeHistory(s, viewer)) return [];
  const now = clock(s);
  const from = ymd(addDays(now, -(days - 1)));
  const today = todayOf(s);
  const rows: HistoryRow[] = [];
  const th = doseThresholds(s, m);
  const kept = s.doses.reduce((min, d) => (d.date < min ? d.date : min), today);
  const added = m.history[0] ? ymd(new Date(m.history[0].at)) : from;
  const firstMissed = [from, kept, added].sort().at(-1)!;
  const stoppedAt = m.stopped ? new Date(m.stopped.at).getTime() : Infinity;

  for (let day = from; day <= today; day = ymd(addDays(atTime(day, "12:00"), 1))) {
    for (const t of m.times) {
      const log = s.doses.find((d) => d.medId === m.id && d.date === day && d.time === t);
      const due = atTime(day, t).getTime();
      if (log) {
        const late = log.status === "taken" && new Date(log.at).getTime() - due >= th.caregiver * 60000;
        rows.push({ key: `log-${log.id}`, date: day, at: log.at, time: t, kind: log.status === "taken" ? (late ? "late" : "taken") : log.status, by: log.by, note: log.reason });
      } else if (day >= firstMissed && !(m.paused && !m.stopped) && due < stoppedAt && now.getTime() - due >= th.guardian * 60000) {
        rows.push({ key: `missed-${day}-${t}`, date: day, at: new Date(due).toISOString(), time: t, kind: "missed" });
      }
    }
  }
  for (const e of s.doseHistory ?? []) {
    if (e.kind === "undone" && e.medId === m.id && e.date >= from) rows.push({ key: `undo-${e.id}`, date: e.date, at: e.at, time: e.time, kind: "undone", by: e.by });
  }
  for (const d of prnFor(s, m.id)) {
    const day = ymd(new Date(d.at));
    if (day >= from) rows.push({ key: `prn-${d.id}`, date: day, at: d.at, kind: "as-needed", by: d.by, note: d.warnings?.length ? warningWords(d) : undefined, prn: d });
  }
  const worked = roleOf(s, viewer) === "pro" ? workedDays(s, viewer) : null;
  return rows.filter((r) => !worked || worked.has(r.date)).sort((a, b) => b.at.localeCompare(a.at));
}

/** "Taken at 8:06 AM by Caregiver", "Missed (due at 6:00 PM)". */
export function historyText(s: State, r: HistoryRow) {
  if (r.kind === "missed") return `Missed (due at ${fmtTime(r.time!)})`;
  const due = r.time && r.kind !== "undone" ? ` (due ${fmtTime(r.time)})` : "";
  return `${kindWord[r.kind]} at ${fmtTime(r.at)} by ${nameOf(s, r.by)}${due}`;
}

/* ---------- CC-247: ask at the next visit ---------- */

/** The next doctor visit or medicine review that can take questions, for this viewer. */
export function nextVisit(s: State, viewer: string): Appointment | undefined {
  return questions.upcomingVisits(s, viewer).find((a) => a.kind === "doctor" || a.kind === "review");
}

/** The question names the date and what happened, never the medicine (others on the list may not see medicines). */
export function visitQuestionText(d: PrnDose) {
  const w = d.warnings ?? [];
  const what = w.includes("too-soon") && w.includes("over-max")
    ? "sooner than its label says, and more than its label allows in 24 hours"
    : w.includes("too-soon") ? "sooner than its label says" : "more than its label allows in 24 hours";
  const at = new Date(d.at);
  return `On ${monthDay(at)} at ${fmtTime(at)}, Elder had an as-needed medicine ${what}. Is that OK, or should anything change?`;
}

export type AskResult = { ok: false } | { ok: true; appt?: Appointment; waiting?: boolean };

/**
 * CC-247: put a warning on the next visit's shared question list (CC-217). With no visit booked, the question waits
 * on its own list and joins the next visit when one is booked.
 */
export function askAtVisit(s: State, by: string, prnId: string): AskResult {
  const d = (s.prnDoses ?? []).find((x) => x.id === prnId);
  if (!d?.warnings?.length || d.askedAt) return { ok: false };
  if (!canSeeHistory(s, by) || !allowed(s, by, "write", "questions")) return { ok: false };
  const text = visitQuestionText(d);
  const appt = nextVisit(s, by);
  if (appt) {
    if (!questions.addQuestion(s, by, appt.id, text)) return { ok: false };
  } else {
    if (!questions.canSeeQuestions(s, by)) return { ok: false };
    const q: VisitQuestion = { id: uid("q"), by, at: clock(s).toISOString(), text };
    s.waitingQuestions = [...(s.waitingQuestions ?? []), q];
    audit(s, by, "created", "a question waiting for the next visit");
  }
  d.askedBy = by;
  d.askedAt = clock(s).toISOString();
  return appt ? { ok: true, appt } : { ok: true, waiting: true };
}

/** Run by the rules engine: once a doctor visit or review is booked, waiting questions join its list. */
export function attachWaiting(s: State) {
  if (!s.waitingQuestions?.length) return;
  const today = todayOf(s);
  const appt = s.appointments
    .filter((a) => !a.elderPrivate && a.status === "scheduled" && a.date >= today && (a.kind === "doctor" || a.kind === "review"))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  if (!appt) return;
  questions.appendQuestions(appt, s.waitingQuestions);
  s.waitingQuestions = [];
}

/** Who sees the waiting list: the same people who see visit questions, and only the items each may see (CC-283). */
export const waitingFor = (s: State, viewer: string) => (questions.canSeeQuestions(s, viewer) ? (s.waitingQuestions ?? []).filter((q) => questions.visibleTo(q, viewer)) : []);
