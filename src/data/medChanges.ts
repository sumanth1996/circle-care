import type { State, ComingHome, DischargeChange, DischargeMed, Medication } from "./types";
import { allowed, audit, saveMedication } from "./store";
import { can } from "./policy";
import { clock } from "./selectors";
import { stopMed } from "./saferDoses";
import { activePlan } from "./comingHome";
import { addDays, uid } from "../lib/time";
import { ELDER, GUARDIAN } from "./demo";

// Sprint 45, CC-215: after a hospital stay, Guardian (or Elder) types in the hospital's medicine list and sees it next
// to Elder's own, line by line. Nothing changes until someone confirms each change, and a medicine that's missing from
// the hospital list is never stopped by itself: it's flagged to ask about. Circle Care gives no medical advice.

export const ASK_LINE = "Questions? Ask the pharmacist or doctor.";
export const NOT_ON_LIST = "Not on hospital list";
export const NOT_ON_LIST_HINT = "Nothing changes by itself. Ask the pharmacist or doctor whether to keep taking it.";
/** CC-215: today's doses show "Changed after hospital" for this many days. */
export const TAG_DAYS = 14;
export const TAG = "Changed after hospital";
export const DISCHARGE_MAX = 20;
const NAME_MAX = 60;

export type LineKind = "new" | "dose" | "stopped" | "same" | "notOnList";
export const LINE_LABEL: Record<LineKind, string> = {
  new: "New",
  dose: "Dose changed",
  stopped: "Stopped",
  same: "Same",
  notOnList: NOT_ON_LIST,
};

/** One line of the comparison. `key` is what a confirmation names; lines with nothing to confirm have none. */
export type CompareLine = {
  kind: LineKind;
  name: string;
  /** Elder's list today ("10 mg · 1 tablet · 8:00 AM"). */
  before?: string;
  /** The hospital's list. */
  after?: string;
  medId?: string;
  dischargeId?: string;
  key?: string;
};

const norm = (n: string) => n.trim().toLowerCase().replace(/\s+/g, " ");
const active = (s: State) => s.meds.filter((m) => !m.stopped && !m.prn);
const sameTimes = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
const describe = (strength: string, dose: string, times: string[]) => [strength, dose, times.length ? times.join(", ") : ""].filter(Boolean).join(" · ");

/** Elder and Guardian see the hospital list; nobody else does. */
export const canSeeDischarge = (s: State, viewer: string) => (viewer === ELDER || viewer === GUARDIAN) && can(s, viewer, "read", "discharge");

export type DischargeInput = { name: string; strength: string; dose: string; times: string[]; status: "take" | "stop" };

function editablePlan(s: State, by: string, planId: string) {
  const p = (s.plans ?? []).find((x) => x.id === planId);
  if (!p || p.archived) return undefined;
  if (!allowed(s, by, "write", "discharge")) return undefined;
  return p;
}

/** Adds one medicine from the hospital papers. A list that's been confirmed is kept as it was. */
export function addDischargeMed(s: State, by: string, planId: string, input: DischargeInput): DischargeMed | null {
  const p = editablePlan(s, by, planId);
  if (!p) return null;
  const name = input.name.trim().slice(0, NAME_MAX);
  if (!name || (input.status !== "take" && input.status !== "stop")) return null;
  const times = input.times.filter((t) => /^\d{2}:\d{2}$/.test(t));
  const list = p.discharge ?? { meds: [], by, at: clock(s).toISOString() };
  if (list.confirmedAt || list.meds.length >= DISCHARGE_MAX) return null;
  const m: DischargeMed = { id: uid("dm"), name, strength: input.strength.trim().slice(0, 30), dose: input.dose.trim().slice(0, 30), times, status: input.status };
  p.discharge = { ...list, meds: [...list.meds, m] };
  audit(s, by, "updated", "the hospital medicine list");
  return m;
}

export function removeDischargeMed(s: State, by: string, planId: string, id: string) {
  const p = editablePlan(s, by, planId);
  if (!p?.discharge || p.discharge.confirmedAt) return false;
  const before = p.discharge.meds.length;
  p.discharge = { ...p.discharge, meds: p.discharge.meds.filter((m) => m.id !== id) };
  if (p.discharge.meds.length === before) return false;
  audit(s, by, "updated", "the hospital medicine list");
  return true;
}

/**
 * The hospital's list next to Elder's, one line per medicine. A medicine on Elder's list that the hospital list
 * doesn't mention is "Not on hospital list": it's flagged, never stopped.
 */
export function compareLists(s: State, plan: ComingHome): CompareLine[] {
  const list = plan.discharge;
  if (!list) return [];
  const mine = active(s);
  const lines: CompareLine[] = [];
  const mentioned = new Set<string>();
  for (const d of list.meds) {
    const m = mine.find((x) => norm(x.name) === norm(d.name));
    const after = d.status === "stop" ? "Stop" : describe(d.strength, d.dose, d.times);
    if (m) mentioned.add(m.id);
    const before = m ? describe(m.strength, m.dose, m.times) : undefined;
    if (d.status === "stop") {
      lines.push(m ? { kind: "stopped", name: m.name, before, after, medId: m.id, dischargeId: d.id, key: `stop:${d.id}` } : { kind: "same", name: d.name, after: "Stop (not on Elder's list)", dischargeId: d.id });
    } else if (!m) {
      lines.push({ kind: "new", name: d.name, after, dischargeId: d.id, key: `new:${d.id}` });
    } else if (norm(m.strength) !== norm(d.strength) || norm(m.dose) !== norm(d.dose) || !sameTimes(m.times, d.times)) {
      lines.push({ kind: "dose", name: m.name, before, after, medId: m.id, dischargeId: d.id, key: `dose:${d.id}` });
    } else {
      lines.push({ kind: "same", name: m.name, before, after, medId: m.id, dischargeId: d.id });
    }
  }
  for (const m of mine) if (!mentioned.has(m.id)) lines.push({ kind: "notOnList", name: m.name, before: describe(m.strength, m.dose, m.times), medId: m.id });
  const order: LineKind[] = ["new", "dose", "stopped", "notOnList", "same"];
  return lines.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** The lines someone has to confirm before anything changes. */
export const changesToConfirm = (s: State, plan: ComingHome) => compareLists(s, plan).filter((l) => l.key);

/**
 * CC-215: "Confirm these changes". Only the lines picked change Elder's list: a new medicine is added with its
 * reminders, a changed one gets the hospital's dose and times, a stopped one moves to the Stopped list. Who confirmed
 * and when is kept on the plan and in the audit log. A medicine not on the hospital list is never touched.
 */
export function applyChanges(s: State, by: string, planId: string, keys: string[]): DischargeChange[] | null {
  const p = editablePlan(s, by, planId);
  if (!p?.discharge || p.discharge.confirmedAt) return null;
  if (!allowed(s, by, "write", "meds")) return null;
  const picked = new Set(keys);
  const lines = compareLists(s, p).filter((l) => l.key && picked.has(l.key));
  const now = clock(s).toISOString();
  const applied: DischargeChange[] = [];
  for (const l of lines) {
    const d = p.discharge.meds.find((x) => x.id === l.dischargeId);
    if (!d) continue;
    if (l.kind === "new") {
      const med: Medication = {
        id: uid("med"), name: d.name, strength: d.strength, dose: d.dose || "As on the hospital list", times: d.times, instructions: "",
        prescriber: "Hospital discharge list", purpose: "", critical: false, paused: false, pill: { color: "#FFFFFF", shape: "round" }, history: [],
        afterHospital: { at: now, by, change: "new" },
      };
      if (saveMedication(s, by, med, true)) applied.push({ kind: "new", name: d.name, medId: med.id });
    } else if (l.kind === "dose" && l.medId) {
      const before = s.meds.find((m) => m.id === l.medId);
      if (!before) continue;
      const med: Medication = { ...before, strength: d.strength || before.strength, dose: d.dose || before.dose, times: d.times.length ? d.times : before.times, afterHospital: { at: now, by, change: "dose" } };
      if (saveMedication(s, by, med, false)) applied.push({ kind: "dose", name: before.name, medId: before.id });
    } else if (l.kind === "stopped" && l.medId) {
      if (stopMed(s, by, l.medId, "On the hospital list to stop")) applied.push({ kind: "stopped", name: l.name, medId: l.medId });
    }
  }
  p.discharge = { ...p.discharge, confirmedBy: by, confirmedAt: now, applied };
  audit(s, by, "approved", `the hospital medicine list (${applied.length} ${applied.length === 1 ? "change" : "changes"} confirmed)`);
  return applied;
}

/** CC-215: today's doses show "Changed after hospital" for 14 days after the change was confirmed. */
export function changedAfterHospital(s: State, m: Medication) {
  if (!m.afterHospital || m.stopped) return false;
  return clock(s).getTime() < addDays(new Date(m.afterHospital.at), TAG_DAYS).getTime();
}

/** The active plan, if Guardian or Elder can see its hospital list. */
export function dischargePlan(s: State, viewer: string) {
  const p = activePlan(s);
  return p && canSeeDischarge(s, viewer) ? p : undefined;
}
