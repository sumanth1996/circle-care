import type { DailyAid, Persona, State } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, personaOf, todayOf } from "./selectors";
import { pushCalmNote } from "./calmAlerts";
import { addDays, uid, ymd } from "../lib/time";

// Sprint 57: everyday aids (CC-505, CC-506). Dummy profiles only.
// CC-505: a member adds an everyday aid (glasses, hearing aids, a cane), where it's kept and a short note. It lists for
// the whole circle, apart from care supplies, because nothing here is bought or restocked. When Elder hides an aid,
// only Elder and Guardian see it.
// CC-506: a member sets a reminder every N days for the person they pick. On the day, that person gets one calm note in
// the app. In quiet hours it waits until they end. Done moves the next date on by N days from today.

export const NAME_MAX = 40;
export const WHERE_MAX = 80;
export const NOTE_MAX = 120;
export const EVERY_MAX = 90;

const clean = (t: string) => t.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();

export type AidInput = { name: string; where: string; note?: string };

/** Why an aid can't be saved, in plain words, or null. */
export function aidProblem(input: AidInput): string | null {
  const name = clean(input.name);
  const where = clean(input.where);
  if (!name) return "Write what the aid is.";
  if (name.length > NAME_MAX) return `Keep the name to ${NAME_MAX} characters.`;
  if (!where) return "Write where it's kept.";
  if (where.length > WHERE_MAX) return `Keep where it's kept to ${WHERE_MAX} characters.`;
  if (clean(input.note ?? "").length > NOTE_MAX) return `Keep the note to ${NOTE_MAX} characters.`;
  return null;
}

const full = (s: State, viewer: string) => { const r = roleOf(s, viewer); return r === "elder" || r === "guardian"; };

/** CC-505: the aids one person sees. A hidden aid shows only to Elder and Guardian. */
export function aidsFor(s: State, viewer: string): DailyAid[] {
  if (!can(s, viewer, "read", "dailyAids")) return [];
  return (s.dailyAids ?? []).filter((a) => !a.hidden || full(s, viewer)).sort((a, b) => a.name.localeCompare(b.name));
}

/** CC-505: add an aid. It lists for the circle straight away. */
export function addAid(s: State, by: string, input: AidInput): DailyAid | null {
  if (!allowed(s, by, "write", "dailyAids") || aidProblem(input)) return null;
  const note = clean(input.note ?? "");
  const a: DailyAid = { id: uid("aid"), name: clean(input.name), where: clean(input.where), ...(note ? { note } : {}), by, at: clock(s).toISOString() };
  s.dailyAids = [...(s.dailyAids ?? []), a];
  audit(s, by, "created", "an everyday aid");
  return a;
}

const find = (s: State, id: string) => (s.dailyAids ?? []).find((x) => x.id === id);
/** Someone who can see the aid can change it; a hidden one only Elder and Guardian. */
const writable = (s: State, by: string, id: string) => {
  const a = find(s, id);
  if (!a || !allowed(s, by, "write", "dailyAids")) return undefined;
  if (a.hidden && !full(s, by)) { audit(s, by, "denied", "change a hidden everyday aid"); return undefined; }
  return a;
};

/** CC-505: only Elder hides an aid or shows it again. */
export function setAidHidden(s: State, by: string, id: string, hidden: boolean) {
  const a = find(s, id);
  if (!a) return false;
  if (roleOf(s, by) !== "elder") { audit(s, by, "denied", "hide an everyday aid"); return false; }
  if (hidden) a.hidden = true; else delete a.hidden;
  audit(s, by, "updated", hidden ? "an everyday aid (hidden)" : "an everyday aid (shown)");
  return true;
}

/** Whoever added an aid, or Elder or Guardian, can take it off. */
export function removeAid(s: State, by: string, id: string) {
  const a = writable(s, by, id);
  if (!a) return false;
  if (a.by !== by && !full(s, by)) { audit(s, by, "denied", "remove someone else's everyday aid"); return false; }
  s.dailyAids = (s.dailyAids ?? []).filter((x) => x.id !== id);
  audit(s, by, "removed", "an everyday aid");
  return true;
}

/** Who can get an aid's reminder: active members who can see it. */
export function reminderPeople(s: State, aid: DailyAid) {
  return s.members.filter((m) => m.status === "active" && !m.textOnly && can(s, m.id, "read", "dailyAids") && (!aid.hidden || full(s, m.id)));
}

/** CC-506: remind `to` every `every` days, starting today. Off when every is 0. */
export function setAidReminder(s: State, by: string, id: string, every: number, to: string) {
  const a = writable(s, by, id);
  if (!a) return false;
  if (!every) {
    delete a.remindEvery; delete a.remindTo; delete a.nextOn;
    audit(s, by, "updated", "an everyday aid reminder (off)");
    return true;
  }
  if (!Number.isInteger(every) || every < 1 || every > EVERY_MAX) return false;
  if (!reminderPeople(s, a).some((m) => m.id === to)) return false;
  a.remindEvery = every; a.remindTo = to; a.nextOn = todayOf(s);
  audit(s, by, "updated", "an everyday aid reminder");
  return true;
}

/** CC-506: Done moves the next reminder on by N days from today, whatever day it was due. */
export function aidDone(s: State, by: string, id: string) {
  const a = writable(s, by, id);
  if (!a || !a.remindEvery) return false;
  a.nextOn = ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), a.remindEvery));
  audit(s, by, "updated", "an everyday aid reminder (done)");
  return true;
}

/** "Every day", "Every 3 days". */
export const everyText = (n: number) => (n === 1 ? "Every day" : `Every ${n} days`);

/** The note's words: the aid and where it's kept. Never the note. */
export const reminderText = (a: Pick<DailyAid, "name" | "where">) => `Time to check ${a.name}. Kept: ${a.where}.`;

/**
 * CC-506: on the day a reminder is due (or later, if it was missed), one calm note to the person picked. The key names
 * the aid and the due day, so it goes once. In quiet hours pushCalmNote holds it until they end.
 */
export function runAidReminders(s: State) {
  const today = todayOf(s);
  for (const a of s.dailyAids ?? []) {
    if (!a.remindEvery || !a.remindTo || !a.nextOn || a.nextOn > today) continue;
    const m = member(s, a.remindTo);
    if (!m || !reminderPeople(s, a).some((x) => x.id === m.id)) continue;
    const p = personaOf(m.id) as Persona | undefined;
    if (!p) continue;
    pushCalmNote(s, { key: `aid-${a.id}-${a.nextOn}`, to: [p], detail: reminderText(a), link: "/app/aids" });
  }
}
