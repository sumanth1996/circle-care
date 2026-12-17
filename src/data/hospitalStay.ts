import type { HospitalStay, State } from "./types";
import { audit, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock, todayOf } from "./selectors";
import * as comingHome from "./comingHome";
import { at, uid } from "../lib/time";

// Sprint 52: Elder is in hospital (CC-501) and what the circle sees about it (CC-502).
// CC-501: Guardian marks the start of a stay. While it runs, dose reminders and their follow-ups, check-in nudges and
// visit tasks pause; SOS never does. When Guardian marks it over, nothing that fell during the stay comes back as late,
// and Circle Care offers to start a Coming Home plan.
// CC-502: everyone sees a calm banner with the start day and the visiting note. The ward and the reason show only to
// Elder, whoever wrote them, and the people Elder allows (stayDetailsTo).

export const WARD_MAX = 60;
export const REASON_MAX = 120;
export const VISITING_MAX = 200;
export const PAUSED = "Paused while Elder is in hospital";
export const SOS_NOTE = "SOS still works during the stay.";

const stays = (s: State) => s.hospitalStays ?? [];

export const currentStay = (s: State) => stays(s).find((h) => !h.endedAt);

const stamp = (h: HospitalStay) => at(h.startedOn, "00:00").getTime();
const endMs = (h: HospitalStay) => (h.endedAt ? new Date(h.endedAt).getTime() : Infinity);

/** Whether a reminder slot (date + time) falls during a stay, now or past. Used by the reminder and nudge loops. */
export function pausedSlot(s: State, date: string, time = "12:00") {
  const t = at(date, time).getTime();
  return stays(s).some((h) => t >= stamp(h) && t < endMs(h));
}

export const pausedNow = (s: State) => !!currentStay(s);

export function stayProblem(input: { startedOn: string; ward?: string; reason?: string; visiting?: string }, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startedOn)) return "Pick the day Elder went in.";
  if (input.startedOn > today) return "The stay can't start in the future.";
  if ((input.ward ?? "").trim().length > WARD_MAX) return `Keep the ward to ${WARD_MAX} characters.`;
  if ((input.reason ?? "").trim().length > REASON_MAX) return `Keep the reason to ${REASON_MAX} characters.`;
  if ((input.visiting ?? "").trim().length > VISITING_MAX) return `Keep the visiting note to ${VISITING_MAX} characters.`;
  return null;
}

/** CC-501: Guardian starts a stay, or updates the one running. */
export function startStay(s: State, by: string, input: { startedOn: string; ward?: string; reason?: string; visiting?: string }): HospitalStay | null {
  if (!allowed(s, by, "write", "hospitalStay") || stayProblem(input, todayOf(s))) return null;
  const clean = { startedOn: input.startedOn, ward: input.ward?.trim() || undefined, reason: input.reason?.trim() || undefined, visiting: input.visiting?.trim() || undefined };
  const cur = currentStay(s);
  if (cur) { Object.assign(cur, clean); audit(s, by, "updated", "Elder's hospital stay"); return cur; }
  const h: HospitalStay = { id: uid("stay"), ...clean, by, at: clock(s).toISOString() };
  (s.hospitalStays ??= []).push(h);
  audit(s, by, "created", "Elder's hospital stay");
  return h;
}

/** CC-501: Guardian marks it over. Returns true; the screen then offers a Coming Home plan. */
export function endStay(s: State, by: string) {
  const cur = currentStay(s);
  if (!cur || !allowed(s, by, "write", "hospitalStay")) return false;
  cur.endedAt = clock(s).toISOString(); cur.endedBy = by;
  audit(s, by, "updated", "Elder's hospital stay (ended)");
  return true;
}

export function startComingHome(s: State, by: string) {
  return comingHome.startPlan(s, by, todayOf(s));
}

/** Who sees the ward and reason (CC-502). */
export function seesDetails(s: State, viewer: string, h: HospitalStay) {
  if (!can(s, viewer, "read", "hospitalStay")) return false;
  return roleOf(s, viewer) === "elder" || h.by === viewer || (s.settings.stayDetailsTo ?? []).includes(viewer);
}

/** The banner for this viewer: start day and visiting for all; details only when allowed. */
export function banner(s: State, viewer: string) {
  const h = currentStay(s);
  if (!h || !can(s, viewer, "read", "hospitalStay")) return null;
  const details = seesDetails(s, viewer, h);
  return { startedOn: h.startedOn, visiting: h.visiting, ward: details ? h.ward : undefined, reason: details ? h.reason : undefined };
}

/** Elder picks who besides her and the writer sees the details. */
export function setDetailsTo(s: State, by: string, ids: string[]) {
  if (!allowed(s, by, "respond", "hospitalStay")) return false;
  const active = new Set(s.members.filter((m) => m.status === "active" && m.role !== "elder").map((m) => m.id));
  s.settings = { ...s.settings, stayDetailsTo: ids.filter((id) => active.has(id)) };
  audit(s, by, "updated", "who sees hospital stay details");
  return true;
}
