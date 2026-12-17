import type { Medication, PendingMedChange, State } from "./types";
import { audit, allowed, pushAlert, saveMedication } from "./store";
import { roleOf } from "./policy";
import { clock, nameOf, personaOf } from "./selectors";
import { uid } from "../lib/time";

// Sprint 52, CC-483: a second check on dose changes.
// With the setting on, a change to a medicine's dose or times by Elder or Guardian doesn't take effect straight away.
// It waits, marked "Waiting for a second check", until a different person who can change medicines (Elder or
// Guardian) confirms it. If it doesn't match what they see, they say so and the person who made it gets one calm note.
// The person who made the change can withdraw it. Other edits (instructions, pausing) go through as before.
// The checking hint is a placeholder until the clinical advisor's wording comes in.
//
// Sprint 56, CC-484: Guardian (or Elder) can pick who may confirm. With people picked, only they can confirm or say
// it doesn't match, and only they hear that a change waits. A picked family member can check too: they can read
// medicines but never change one. With nobody picked, any other Elder or Guardian can, as before. The person who made
// a change is never offered Confirm, and the rules here refuse it (logged) whatever the screen does. A change still
// waiting after 24 hours reminds the person who made it once, through the calm alerts queue (quiet hours and summaries).

export const WAITING = "Waiting for a second check";
export const CHECK_HINT = "Check the change against the pharmacy label before you confirm."; // placeholder: clinical advisor wording pending
export const CONFIRM = "Confirm the change";
export const MISMATCH = "Doesn't match";

const changers = (s: State) => s.members.filter((m) => m.status === "active" && (m.role === "elder" || m.role === "guardian")).map((m) => m.id);

/** CC-484: who can be picked to confirm: active Elder, Guardian and family members (they can read medicines). */
export const candidates = (s: State) => s.members.filter((m) => m.status === "active" && (m.role === "elder" || m.role === "guardian" || m.role === "family"));

/** CC-484: the people picked to confirm, still active and still able to read medicines. Empty: nobody picked. */
export function picked(s: State): string[] {
  const ok = new Set(candidates(s).map((m) => m.id));
  return (s.settings.secondCheckBy ?? []).filter((id) => ok.has(id) && allowed(s, id, "read", "meds"));
}

/** CC-484: who may confirm a change: the picked people, or with nobody picked, any Elder or Guardian. */
export const confirmers = (s: State) => (picked(s).length ? picked(s) : changers(s));

/** CC-484: whether this member may check changes (the maker of a change still can't check their own). */
export const canConfirm = (s: State, viewer: string) => confirmers(s).includes(viewer);

export const REMIND_AFTER_MS = 24 * 60 * 60 * 1000;

export const secondCheckOn = (s: State) => !!s.settings.secondCheck;

/** Elder or Guardian turns the second check on or off. */
export function setSecondCheck(s: State, by: string, on: boolean) {
  if (!allowed(s, by, "write", "meds")) return false;
  s.settings = { ...s.settings, secondCheck: on };
  audit(s, by, "updated", `second check on dose changes (${on ? "on" : "off"})`);
  return true;
}

/** CC-484: Elder or Guardian picks who may confirm. An empty list means anyone who changes medicines, as before. */
export function setConfirmers(s: State, by: string, ids: string[]) {
  if (!allowed(s, by, "write", "meds")) return false;
  const ok = new Set(candidates(s).map((m) => m.id));
  const list = [...new Set(ids)].filter((id) => ok.has(id));
  if (list.length !== new Set(ids).size) { audit(s, by, "denied", "pick who confirms dose changes"); return false; }
  s.settings = { ...s.settings, secondCheckBy: list };
  audit(s, by, "updated", `who confirms dose changes (${list.length ? `${list.length} picked` : "anyone who changes medicines"})`);
  return true;
}

const doseChanged = (before: Medication, med: Medication) => before.dose !== med.dose || before.times.join() !== med.times.join();

/**
 * Used by the store's saveMed: with the setting on and a dose or time change to an existing medicine, hold that part
 * and save the rest as usual. Returns true when something was held.
 */
/** Whether saving this edit would wait for a second check (so the screen can say so). */
export function wouldHold(s: State, med: Medication, isNew: boolean): boolean {
  if (!secondCheckOn(s) || isNew || med.prn) return false;
  const before = s.meds.find((m) => m.id === med.id);
  return !!before && doseChanged(before, med);
}

export function holdIfNeeded(s: State, by: string, med: Medication, isNew: boolean): boolean {
  if (!secondCheckOn(s) || isNew || med.prn) return false;
  const before = s.meds.find((m) => m.id === med.id);
  if (!before || !doseChanged(before, med)) return false;
  if (!allowed(s, by, "write", "meds")) return true;
  // A newer change for the same medicine replaces one still waiting.
  for (const p of s.pendingMedChanges ?? []) if (p.medId === med.id && p.status === "waiting") p.status = "withdrawn";
  const p: PendingMedChange = {
    id: uid("pmc"), medId: med.id, dose: med.dose, times: [...med.times], beforeDose: before.dose, beforeTimes: [...before.times],
    by, at: clock(s).toISOString(), status: "waiting",
  };
  (s.pendingMedChanges ??= []).push(p);
  // Anything else edited in the same save still goes through.
  const rest = { ...med, dose: before.dose, times: before.times };
  if (JSON.stringify({ ...rest, history: [] }) !== JSON.stringify({ ...before, history: [] })) saveMedication(s, by, rest, false);
  audit(s, by, "created", "a dose change waiting for a second check");
  const others = confirmers(s).filter((id) => id !== by).map(personaOf).filter((p): p is NonNullable<typeof p> => !!p);
  if (others.length) pushAlert(s, { key: `second-check-${p.id}`, to: others, severity: "info", title: "A dose change is waiting for your check", detail: `${nameOf(s, by)} changed a medicine.`, link: "/app/second-check" });
  return true;
}

export const waitingFor = (s: State, medId: string) => (s.pendingMedChanges ?? []).find((p) => p.medId === medId && p.status === "waiting");

/** What this viewer may check: changes made by someone else, still waiting, if they're among the confirmers. */
export function toCheck(s: State, viewer: string): PendingMedChange[] {
  if (!canConfirm(s, viewer)) return [];
  return (s.pendingMedChanges ?? []).filter((p) => p.status === "waiting" && p.by !== viewer && s.meds.some((m) => m.id === p.medId));
}

export function myWaiting(s: State, viewer: string): PendingMedChange[] {
  return (s.pendingMedChanges ?? []).filter((p) => p.status === "waiting" && p.by === viewer);
}

function find(s: State, by: string, id: string) {
  const p = (s.pendingMedChanges ?? []).find((x) => x.id === id && x.status === "waiting");
  if (!p) return null;
  // CC-484: the maker never checks their own change, and only the confirmers check at all. Refusals are logged.
  const ok = p.by !== by && canConfirm(s, by) && (picked(s).length ? allowed(s, by, "read", "meds") : allowed(s, by, "write", "meds"));
  if (!ok) { audit(s, by, "denied", "check a dose change"); return null; }
  return p;
}

/** A different Elder or Guardian confirms: the change takes effect, recorded as theirs too. */
export function confirmChange(s: State, by: string, id: string) {
  const p = find(s, by, id);
  const med = p && s.meds.find((m) => m.id === p.medId);
  if (!p || !med) return false;
  p.status = "confirmed"; p.checkedBy = by; p.checkedAt = clock(s).toISOString();
  saveMedication(s, p.by, { ...med, dose: p.dose, times: p.times }, false);
  audit(s, by, "approved", "a dose change after a second check");
  return true;
}

/** It doesn't match what they see: nothing changes, and the person who made it hears once. */
export function flagMismatch(s: State, by: string, id: string) {
  const p = find(s, by, id);
  if (!p) return false;
  p.status = "mismatch"; p.checkedBy = by; p.checkedAt = clock(s).toISOString();
  const to = personaOf(p.by);
  if (to) pushAlert(s, { key: `second-check-no-${p.id}`, to: [to], severity: "info", title: "Your dose change didn't match", detail: `${nameOf(s, by)} checked it and nothing changed. Have another look at the label.`, link: "/app/second-check" });
  audit(s, by, "declined", "a dose change after a second check");
  return true;
}

export function withdrawChange(s: State, by: string, id: string) {
  const p = (s.pendingMedChanges ?? []).find((x) => x.id === id && x.status === "waiting" && x.by === by);
  if (!p) return false;
  p.status = "withdrawn";
  audit(s, by, "removed", "a dose change waiting for a second check");
  return true;
}

export const roleCanCheck = (s: State, viewer: string) => roleOf(s, viewer) === "elder" || roleOf(s, viewer) === "guardian";

/** CC-484: who can open the page: Elder and Guardian, and anyone picked to confirm. */
export const canOpen = (s: State, viewer: string) => roleCanCheck(s, viewer) || canConfirm(s, viewer);

export const REMINDER_TITLE = "Your dose change is still waiting for a check";

/** CC-484: a change still waiting after 24 hours reminds the person who made it, once. */
export function runReminders(s: State) {
  const now = clock(s).getTime();
  for (const p of s.pendingMedChanges ?? []) {
    if (p.status !== "waiting" || p.remindedAt || now - Date.parse(p.at) < REMIND_AFTER_MS) continue;
    p.remindedAt = clock(s).toISOString();
    const to = personaOf(p.by);
    if (to) pushAlert(s, { key: `second-check-remind-${p.id}`, to: [to], severity: "info", title: REMINDER_TITLE, detail: "Nobody has checked it yet. You can ask someone, or withdraw it.", link: "/app/second-check" });
  }
}
