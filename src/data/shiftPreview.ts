import type { State } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, shiftForDay, tasksFor, todayOf } from "./selectors";
import { myShifts } from "./rota";
import { ROLE_NAME } from "./onCall";
import { addDays, fmtShortDay, fmtTime, minutesOfDay, toMin, ymd } from "../lib/time";

// Sprint 59: preview the next shift the evening before (CC-237). Dummy profiles only.
// From 5 PM in the circle's time (Pacific) the evening before a scheduled shift, the caregiver sees a read-only list of
// tomorrow's care task titles and times: only what the shift itself shows, with no doses, notes or health details.
// Guardian turns previews off for one caregiver in that caregiver's access settings on the care circle page (on by
// default); off, nothing shows. Everything else a caregiver reads stays limited to their shift as before, and so does
// this: it closes at midnight, when the shift day starts. Pausing all sharing, or Elder stopping care tasks for this
// person, hides it too. Every view is audited, and so is every change to the setting.

export const PREVIEW_FROM = "17:00";
export const PREVIEW_TITLE = "Tomorrow's shift";
export const PREVIEW_NOT_YET = "A preview of your next shift opens at 5:00 PM the evening before.";
export const PREVIEW_OFF = "Previews of the next shift are off for you. Guardian can turn them on.";
export const PREVIEW_NONE = "No shift tomorrow.";
export const PREVIEW_LINE = "Read only: task names and times, as your shift shows them.";

export type PreviewTask = { title: string; time?: string };
export type Preview = { date: string; start: string; end: string; tasks: PreviewTask[] };

export const tomorrowOf = (s: State) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), 1));

/** CC-237 AC2: on unless Guardian turned it off for this caregiver. */
export const previewOn = (s: State, id: string) => !(s.settings.shiftPreviewOff ?? []).includes(id);

/** The caregiver's shift tomorrow: a weekly shift they accepted, or one on a repeating rota. */
export function tomorrowShift(s: State, id: string): { start: string; end: string; rotaId?: string } | null {
  const date = tomorrowOf(s);
  const weekly = shiftForDay(s, date).filter((x) => x.caregiverId === id && x.accepted).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (weekly) return { start: weekly.start, end: weekly.end };
  const rota = s.rota ? myShifts(s, id, 2).find((x) => x.shift.date === date) : undefined;
  return rota ? { start: rota.shift.start, end: rota.shift.end, rotaId: rota.shift.id } : null;
}

export type PreviewState = { kind: "preview"; preview: Preview } | { kind: "off" } | { kind: "notYet" } | { kind: "none" } | { kind: "hidden" };

/** CC-237 AC1, AC2: what this caregiver may see now. */
export function previewState(s: State, viewer: string): PreviewState {
  if (roleOf(s, viewer) !== "pro" || !can(s, viewer, "read", "shiftPreview")) return { kind: "hidden" };
  if (s.settings.stopShared?.[viewer]?.includes("tasks")) return { kind: "hidden" };
  if (!previewOn(s, viewer)) return { kind: "off" };
  const sh = tomorrowShift(s, viewer);
  if (!sh) return { kind: "none" };
  if (minutesOfDay(clock(s)) < toMin(PREVIEW_FROM)) return { kind: "notYet" };
  const date = tomorrowOf(s);
  const tasks: PreviewTask[] = tasksFor(s, date)
    .filter((t) => t.task.assignee === "caregiver" || t.task.assignee === viewer)
    .map((t) => ({ title: t.task.title, time: t.task.time }));
  if (sh.rotaId) {
    const rota = myShifts(s, viewer, 2).find((x) => x.shift.id === sh.rotaId);
    for (const t of rota?.tasks ?? []) tasks.push({ title: t.title });
  }
  return { kind: "preview", preview: { date, start: sh.start, end: sh.end, tasks } };
}

/** The preview itself, or null. */
export const previewFor = (s: State, viewer: string) => { const p = previewState(s, viewer); return p.kind === "preview" ? p.preview : null; };

/** "8:00 AM to 2:00 PM". */
export const previewSpan = (p: Preview) => `${fmtTime(p.start)} to ${fmtTime(p.end)}`;

/** CC-237: every view of a preview is in the access log. Nothing is logged when there's nothing to see. */
export function viewPreview(s: State, by: string): boolean {
  if (!allowed(s, by, "read", "shiftPreview")) return false;
  const p = previewFor(s, by);
  if (!p) { audit(s, by, "denied", "view tomorrow's shift preview"); return false; }
  audit(s, by, "viewed", `the next-shift preview for ${fmtShortDay(p.date)}`);
  return true;
}

/** CC-237 AC2: Guardian turns a caregiver's preview on or off. Audited either way. */
export function setPreview(s: State, by: string, caregiverId: string, on: boolean): boolean {
  if (!allowed(s, by, "write", "shiftPreview")) return false;
  const m = member(s, caregiverId);
  if (!m || m.role !== "pro") { audit(s, by, "denied", "change a shift preview for someone who isn't a caregiver"); return false; }
  const off = (s.settings.shiftPreviewOff ?? []).filter((x) => x !== caregiverId);
  if (!on) off.push(caregiverId);
  if (off.length) s.settings.shiftPreviewOff = off; else delete s.settings.shiftPreviewOff;
  audit(s, by, "updated", `the next-shift preview for ${ROLE_NAME[m.role]} (${on ? "on" : "off"})`);
  return true;
}
