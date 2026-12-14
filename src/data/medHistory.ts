import type { MedChangeKind, MedChangeRecord, State } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, nameOf, todayOf } from "./selectors";
import { ref } from "./phiRefs";
import { uid } from "../lib/time";

// Sprint 49, CC-411, CC-412: a medicine's change history.
// Elder or Guardian records that a medicine was started, had its dose changed or was stopped, with the day it took
// effect and the reason; who recorded it is saved with it. It's a record only: it doesn't change the medicine
// schedule, and the screen says so. The reason stays on the record: alerts and the log never carry it.
// CC-412: the timeline for one medicine, newest first. Someone who doesn't see medicines sees nothing at all.

export const KINDS: { key: MedChangeKind; label: string }[] = [
  { key: "started", label: "Started" },
  { key: "dose", label: "Dose changed" },
  { key: "stopped", label: "Stopped" },
];
export const kindLabel = (k: MedChangeKind) => KINDS.find((x) => x.key === k)?.label ?? "Changed";

/** Placeholder wording until it's reviewed. */
export const RECORD_ONLY = "This is a record only. It doesn't change Elder's medicine schedule or reminders. (Placeholder wording.)";

export interface ChangeInput { medId: string; kind: MedChangeKind; date: string; reason: string; from?: string; to?: string }

export function changeProblem(s: State, c: ChangeInput): string | null {
  if (!s.meds.some((m) => m.id === c.medId)) return "Pick a medicine.";
  if (!KINDS.some((k) => k.key === c.kind)) return "Pick what changed.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date) || Number.isNaN(Date.parse(c.date))) return "Pick the day it changed.";
  if (c.date > todayOf(s)) return "Pick a day that's today or earlier.";
  if (!c.reason.trim()) return "Add the reason, in a few words.";
  if (c.reason.length > 200) return "Keep the reason to 200 characters.";
  if (c.kind === "dose" && !c.to?.trim()) return "Add the new dose.";
  return null;
}

/** CC-411: record a change. Returns the record, or null when refused. */
export function recordChange(s: State, by: string, c: ChangeInput): MedChangeRecord | null {
  if (!allowed(s, by, "write", "medHistory")) return null;
  if (changeProblem(s, c)) { audit(s, by, "denied", "record a medicine change (not valid)"); return null; }
  const rec: MedChangeRecord = {
    id: uid("mc"), medId: c.medId, kind: c.kind, date: c.date, reason: c.reason.trim(),
    ...(c.kind === "dose" ? { from: c.from?.trim() || undefined, to: c.to?.trim() } : {}),
    by, at: clock(s).toISOString(),
  };
  (s.medRecords ??= []).push(rec);
  audit(s, by, "created", `a medicine change record for ${ref("med", c.medId)}`);
  // No reason and no medicine name in the alert: those stay on the record, inside the app.
  pushAlert(s, { to: ["elder", "guardian"], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} recorded a medicine change.`, link: "/app/guardian/meds" });
  return rec;
}

/** CC-412: one medicine's changes, newest first, or nothing for someone who doesn't see medicines. */
export function timeline(s: State, viewerId: string, medId: string): MedChangeRecord[] {
  if (!can(s, viewerId, "read", "medHistory") || !can(s, viewerId, "read", "meds")) return [];
  return (s.medRecords ?? []).filter((r) => r.medId === medId).sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
}

/** Every change in the last `days` days, newest first (the doctor-visit report). */
export function recentChanges(s: State, viewerId: string, days = 90): MedChangeRecord[] {
  if (!can(s, viewerId, "read", "medHistory") || !can(s, viewerId, "read", "meds")) return [];
  const from = new Date(clock(s).getTime() - days * 86_400_000).toISOString().slice(0, 10);
  return (s.medRecords ?? []).filter((r) => r.date >= from).sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
}

/** One line for a record: "Dose changed from 5 mg to 10 mg". */
export function changeLine(r: MedChangeRecord) {
  if (r.kind === "dose") return r.from ? `Dose changed from ${r.from} to ${r.to}` : `Dose changed to ${r.to}`;
  return kindLabel(r.kind);
}
