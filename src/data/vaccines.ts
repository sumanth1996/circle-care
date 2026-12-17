import type { Persona, State, VaccineRecord } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, nameOf, personaOf, todayOf } from "./selectors";
import { addDays, fmtShortDay, uid, ymd } from "../lib/time";

// Sprint 52: Elder's vaccine record (CC-439) and a calm note when one is due (CC-440).
// CC-439: Elder or Guardian writes down a vaccine: its name, the day it was given, when the next one is due and where.
// The list is newest first. Elder decides who else may see it (Guardian always can); until she picks, it's Guardian
// only. The page says plainly that this is the family's own record, not a medical record and not advice.
// CC-440: 14 days before a vaccine is due, Elder and the people who can see the list get one note. The note on the
// lock screen names no vaccine. One tap adds a once-only task, "Book a visit", for whoever tapped it.

export const NAME_MAX = 60;
export const PLACE_MAX = 60;
export const DUE_NOTE_DAYS = 14;
export const NOT_ADVICE = "This is your family's own record, not a medical record and not medical advice. Ask the clinic or pharmacy what's right for Elder.";
export const EMPTY = "No vaccines written down yet.";
export const BOOK_TASK = "Book a visit";

const dateOk = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(`${d}T12:00:00`).getTime());

/** Who besides Elder and Guardian may see the list: only the people Elder picked, still active. */
export function vaccinePeople(s: State): string[] {
  const active = new Set(s.members.filter((m) => m.status === "active" && m.role !== "elder").map((m) => m.id));
  const guardians = s.members.filter((m) => m.role === "guardian" && m.status === "active").map((m) => m.id);
  return [...new Set([...guardians, ...(s.settings.vaccinesTo ?? [])])].filter((id) => active.has(id));
}

export function canSeeVaccines(s: State, viewer: string) {
  if (!can(s, viewer, "read", "vaccines")) return false;
  return roleOf(s, viewer) === "elder" || vaccinePeople(s).includes(viewer);
}

/** CC-439: newest given first. Nothing for someone Elder hasn't picked. */
export function vaccineList(s: State, viewer: string): VaccineRecord[] {
  if (!canSeeVaccines(s, viewer)) return [];
  return (s.vaccines ?? []).filter((v) => !v.removedAt).sort((a, b) => b.givenOn.localeCompare(a.givenOn) || b.at.localeCompare(a.at));
}

export type VaccineInput = { name: string; givenOn: string; dueOn?: string; place?: string };

export function vaccineProblem(s: State, v: VaccineInput): string | null {
  if (!v.name.trim()) return "Write the vaccine's name.";
  if (v.name.trim().length > NAME_MAX) return `Keep the name to ${NAME_MAX} characters.`;
  if (!dateOk(v.givenOn)) return "Pick the day it was given.";
  if (v.givenOn > todayOf(s)) return "The day it was given can't be in the future.";
  if (v.dueOn && !dateOk(v.dueOn)) return "Pick a day the next one is due, or leave it empty.";
  if (v.dueOn && v.dueOn <= v.givenOn) return "The next one is due after the day it was given.";
  if ((v.place ?? "").trim().length > PLACE_MAX) return `Keep the place to ${PLACE_MAX} characters.`;
  return null;
}

/** CC-439: add a vaccine, or change one (`id`). Only Elder and Guardian. */
export function saveVaccine(s: State, by: string, input: VaccineInput & { id?: string }): VaccineRecord | null {
  if (!allowed(s, by, "write", "vaccines") || vaccineProblem(s, input)) return null;
  const now = clock(s).toISOString();
  const clean = { name: input.name.trim(), givenOn: input.givenOn, dueOn: input.dueOn || undefined, place: input.place?.trim() || undefined };
  if (input.id) {
    const v = (s.vaccines ?? []).find((x) => x.id === input.id && !x.removedAt);
    if (!v) return null;
    // A new due day gets its own note.
    if (v.dueOn !== clean.dueOn) { v.notedAt = undefined; v.taskId = undefined; }
    Object.assign(v, clean, { updatedAt: now });
    audit(s, by, "updated", "a vaccine record");
    return v;
  }
  const v: VaccineRecord = { id: uid("vac"), ...clean, by, at: now };
  (s.vaccines ??= []).push(v);
  audit(s, by, "created", "a vaccine record");
  return v;
}

export function removeVaccine(s: State, by: string, id: string) {
  const v = (s.vaccines ?? []).find((x) => x.id === id && !x.removedAt);
  if (!v || !allowed(s, by, "write", "vaccines")) return false;
  v.removedAt = clock(s).toISOString();
  v.removedBy = by;
  audit(s, by, "removed", "a vaccine record");
  return true;
}

/** CC-439: Elder picks who else sees her vaccines. Guardian always does. */
export function setVaccinesTo(s: State, by: string, ids: string[]) {
  if (!allowed(s, by, "respond", "vaccines")) return false;
  const ok = new Set(s.members.filter((m) => m.status === "active" && m.role !== "elder").map((m) => m.id));
  s.settings.vaccinesTo = [...new Set(ids)].filter((id) => ok.has(id));
  audit(s, by, "updated", "who sees my vaccines");
  return true;
}

/** Due within the next 14 days (or overdue), for the list's "Due soon" tag. */
export const dueSoon = (s: State, v: VaccineRecord) => !!v.dueOn && v.dueOn <= ymd(addDays(clock(s), DUE_NOTE_DAYS));

/** CC-440: one calm note for each vaccine due within 14 days, to Elder and the people who can see the list. */
export function runVaccineNotes(s: State) {
  const today = todayOf(s);
  for (const v of s.vaccines ?? []) {
    if (v.removedAt || v.notedAt || !v.dueOn || v.dueOn < today || !dueSoon(s, v)) continue;
    v.notedAt = clock(s).toISOString();
    const to = new Set<Persona>(["elder"]);
    for (const id of vaccinePeople(s)) { const p = personaOf(id); if (p) to.add(p); }
    pushAlert(s, {
      key: `vaccine-due-${v.id}-${v.dueOn}`, to: [...to], severity: "info", title: "A reminder from Circle Care",
      // Nothing on the lock screen says which vaccine.
      detail: `Something in Elder's vaccine record is due on ${fmtShortDay(v.dueOn)}. Open Circle Care to see it.`,
      link: "/app/vaccines",
    });
  }
}

/** CC-440: one tap adds "Book a visit" as a once-only task for today, for whoever tapped it. Only once per vaccine. */
export function addBookingTask(s: State, by: string, id: string) {
  const v = (s.vaccines ?? []).find((x) => x.id === id && !x.removedAt);
  if (!v || !canSeeVaccines(s, by) || !can(s, by, "read", "tasks")) { audit(s, by, "denied", "add a task from a vaccine note"); return null; }
  if (v.taskId && s.tasks.some((t) => t.id === v.taskId)) return null;
  const taskId = uid("t-vac");
  s.tasks.push({ id: taskId, title: BOOK_TASK, icon: "phone", time: "10:00", recurrence: "once", date: todayOf(s), assignee: by, createdAt: clock(s).toISOString() });
  v.taskId = taskId;
  audit(s, by, "created", "a task to book a visit");
  return taskId;
}

export const vaccineWhen = (v: VaccineRecord) => `Given ${fmtShortDay(v.givenOn)}${v.dueOn ? `, next due ${fmtShortDay(v.dueOn)}` : ""}`;
export const writerName = (s: State, v: VaccineRecord) => nameOf(s, v.by);
