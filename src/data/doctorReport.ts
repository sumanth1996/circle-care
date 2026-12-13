import type { ReportRecipient, State } from "./types";
import { audit, allowed } from "./store";
import { can } from "./policy";
import { clock, nameOf } from "./selectors";
import { canSeeAppointment } from "./apptPrivacy";
import { changeLine, recentChanges } from "./medHistory";
import { ref } from "./phiRefs";
import { addDays, toMin, uid, ymd } from "../lib/time";
import { detectEvents, readingsFor, summarize, weightSeries } from "../lib/health";

// Sprint 49, CC-118: a printable doctor-visit report.
// Guardian taps Prepare report on a doctor appointment and gets one printable page: Elder's medicines and recent
// changes, how many doses were taken on time in the last 30 days, heart-rate and oxygen ranges and unusual readings
// over the last 7 days, her weight trend, and Guardian's own notes. Anything Elder doesn't share with Guardian says
// "Not shared" rather than going missing. The footer says it was prepared from Circle Care and isn't a medical record
// (placeholder wording until reviewed). It prints with the browser's own print (print CSS, no PDF library). Printing
// or sharing it is logged with the kind of recipient only: never a health detail.

export const NOT_SHARED = "Not shared";
export const FOOTER = "Prepared from Circle Care. Not a medical record. Placeholder wording until it's reviewed.";
export const RECIPIENTS: { key: ReportRecipient; label: string }[] = [
  { key: "print", label: "Printed to take along" },
  { key: "doctor", label: "Shared with the doctor's office" },
  { key: "self", label: "Saved for my own records" },
];
export const ON_TIME_MIN = 60;

export interface ReportSection<T> { shared: boolean; value?: T }
export interface VisitReport {
  appt: { title: string; provider: string; date: string; time: string };
  preparedAt: string;
  preparedBy: string;
  meds: ReportSection<{ name: string; strength: string; dose: string; times: string }[]>;
  changes: ReportSection<{ date: string; name: string; line: string }[]>;
  doses: ReportSection<{ onTime: number; total: number; pct: number | null }>;
  vitals: ReportSection<{ hr: [number, number]; spo2: [number, number]; unusual: string[] }>;
  weight: ReportSection<{ first: number; last: number; change: number; from: string; to: string }>;
  notes: ReportSection<{ at: string; text: string }[]>;
}

/** Build the report, or null when this person may not prepare one for this appointment. Read-only: never audits. */
export function buildReport(s: State, by: string, apptId: string): VisitReport | null {
  const a = s.appointments.find((x) => x.id === apptId);
  if (!a || a.kind !== "doctor" || !can(s, by, "read", "visitReport") || !canSeeAppointment(s, by, a)) return null;
  const now = clock(s);
  const today = ymd(now);
  const from30 = ymd(addDays(now, -30));
  const medsOk = can(s, by, "read", "meds");
  const vitalsOk = can(s, by, "read", "vitals");
  const dosesOk = can(s, by, "read", "doses");
  const meds = s.meds.filter((m) => !m.stopped);
  const medName = (id: string) => s.meds.find((m) => m.id === id)?.name ?? "A medicine";
  const recorded = s.doses.filter((d) => d.date >= from30 && d.date <= today);
  const onTime = recorded.filter((d) => d.status === "taken" && (d.at.slice(0, 10) !== d.date || toMin(new Date(d.at).toTimeString().slice(0, 5)) - toMin(d.time) <= ON_TIME_MIN)).length;
  const days = Array.from({ length: 7 }, (_, i) => ymd(addDays(now, -6 + i)));
  const readings = days.flatMap((d) => readingsFor(d, now, s.settings.vitals.intervalMin, s.health.overrides, today));
  const hr = summarize(readings.map((r) => r.hr));
  const o2 = summarize(readings.map((r) => r.spo2));
  const unusual = detectEvents(readings, s.settings.vitals.thresholds).slice(0, 6).map((e) => `${new Date(e.at).toLocaleDateString([], { month: "short", day: "numeric" })}: ${e.label}`);
  const ws = weightSeries(now, 30);
  return {
    appt: { title: a.title, provider: a.provider, date: a.date, time: a.time },
    preparedAt: now.toISOString(),
    preparedBy: nameOf(s, by),
    meds: medsOk ? { shared: true, value: meds.map((m) => ({ name: m.name, strength: m.strength, dose: m.dose, times: m.prn ? "As needed" : m.times.join(", ") })) } : { shared: false },
    changes: medsOk ? { shared: true, value: recentChanges(s, by, 90).map((r) => ({ date: r.date, name: medName(r.medId), line: changeLine(r) })) } : { shared: false },
    doses: dosesOk ? { shared: true, value: { onTime, total: recorded.length, pct: recorded.length ? Math.round((onTime / recorded.length) * 100) : null } } : { shared: false },
    vitals: vitalsOk ? { shared: true, value: { hr: [hr.min, hr.max], spo2: [o2.min, o2.max], unusual } } : { shared: false },
    weight: vitalsOk && ws.length > 1 ? { shared: true, value: { first: ws[0].kg, last: ws.at(-1)!.kg, change: Math.round((ws.at(-1)!.kg - ws[0].kg) * 10) / 10, from: ws[0].date, to: ws.at(-1)!.date } } : { shared: false },
    notes: { shared: true, value: s.notes.filter((n) => n.by === by && n.at.slice(0, 10) >= from30).map((n) => ({ at: n.at, text: n.text })) },
  };
}

/** Log that the report was printed or shared: who, when and the kind of recipient. Never a health detail. */
export function recordReport(s: State, by: string, apptId: string, recipient: ReportRecipient) {
  if (!allowed(s, by, "export", "visitReport")) return false;
  const a = s.appointments.find((x) => x.id === apptId);
  if (!a || !canSeeAppointment(s, by, a) || !RECIPIENTS.some((r) => r.key === recipient)) { audit(s, by, "denied", "share a doctor-visit report"); return false; }
  (s.visitReports ??= []).push({ id: uid("vr"), apptId, by, at: clock(s).toISOString(), recipient });
  audit(s, by, "exported", `a doctor-visit report for ${ref("appt", apptId)} (${RECIPIENTS.find((r) => r.key === recipient)!.label.toLowerCase()})`);
  return true;
}
