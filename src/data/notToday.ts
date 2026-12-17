import type { HeldDay, Persona, State } from "./types";
import { allowed, audit } from "./store";
import { can } from "./policy";
import { clock, member, personaOf, todayOf } from "./selectors";
import { pushCalmNote } from "./calmAlerts";
import { liveVisits } from "./visits";
import { ELDER } from "./demo";
import { addDays, fmtShortDay, uid, ymd } from "../lib/time";

// Sprint 55: "Not today" for visits (CC-522, CC-523).
// CC-522: Elder taps "Not today" for today or tomorrow. Visits planned that day show as held, never cancelled or
// deleted: the hold is a flag for the day. "Visits are fine again" lifts it and every visit is back as it was. Nothing
// else pauses: medicine reminders and "Please call me" work as usual. Elder is never asked for a reason.
// CC-523: each person with a visit planned that day gets one calm note, "Elder would like a quiet day", with no
// reason. It goes through the calm alerts queue (held in quiet hours), offers Send a message and Call, and is sent
// once: tapping "Not today" again for the same day sends nothing new.

export const NOT_TODAY = "Not today";
export const FINE_AGAIN = "Visits are fine again";
export const HELD = "Held";
export const NOTE_TEXT = "Elder would like a quiet day";

const dayAfter = (date: string, n: number) => ymd(addDays(new Date(`${date}T12:00:00`), n));

/** The two days Elder can choose: today and tomorrow. */
export const notTodayDays = (s: State) => [todayOf(s), dayAfter(todayOf(s), 1)];

/** The hold on a day, if it's on. */
export const heldOn = (s: State, date: string): HeldDay | undefined => (s.notToday ?? []).find((h) => h.date === date && !h.undoneAt);

/** CC-522: whether a visit is held. It stays on the plan either way. */
export const visitHeld = (s: State, v: { date: string }) => !!heldOn(s, v.date);

/** The note's words. Never a reason. */
export const noteDetail = (date: string, today: string) =>
  `${NOTE_TEXT} ${date === today ? "today" : `on ${fmtShortDay(date)}`}. Your visit is held, not cancelled. You can send a message or call.`;

/** CC-522: Elder holds visits for today or tomorrow. No reason is asked or kept. */
export function setNotToday(s: State, by: string, date: string): HeldDay | null {
  if (by !== ELDER) { audit(s, by, "denied", "hold Elder's visits"); return null; }
  if (!allowed(s, by, "write", "notToday") || !notTodayDays(s).includes(date)) return null;
  const on = heldOn(s, date);
  if (on) return on;
  // The same day again reuses its record, so the people already told aren't told twice (CC-523).
  const old = (s.notToday ?? []).find((h) => h.date === date);
  const h: HeldDay = old ?? { id: uid("nt"), date, at: clock(s).toISOString(), noted: [] };
  if (old) { delete old.undoneAt; old.at = clock(s).toISOString(); } else s.notToday = [...(s.notToday ?? []), h];
  notifyVisitors(s, h);
  audit(s, by, old ? "updated" : "created", "a day with visits held");
  return h;
}

/** CC-522: "Visits are fine again". Every held visit is back as it was. */
export function undoNotToday(s: State, by: string, date: string) {
  if (by !== ELDER) { audit(s, by, "denied", "lift the hold on Elder's visits"); return false; }
  const h = heldOn(s, date);
  if (!h || !allowed(s, by, "write", "notToday")) return false;
  h.undoneAt = clock(s).toISOString();
  audit(s, by, "updated", "a day with visits held (lifted)");
  return true;
}

/** CC-523: one calm note to each visitor planned that day, once per person per day. */
function notifyVisitors(s: State, h: HeldDay) {
  for (const v of liveVisits(s).filter((x) => x.date === h.date)) {
    if (v.by === ELDER || h.noted.includes(v.by)) continue;
    const p: Persona | undefined = personaOf(v.by);
    h.noted.push(v.by);
    if (!p || p === "elder") continue;
    pushCalmNote(s, { key: `not-today-${h.date}-${v.by}`, to: [p], detail: noteDetail(h.date, todayOf(s)), link: `/app/${p}/visits` });
  }
}

/** CC-523: what a visitor sees for their held visits: the day, and ways to reach Elder. Never why. */
export function heldVisitsFor(s: State, viewer: string) {
  if (!can(s, viewer, "read", "notToday")) return [];
  const elder = member(s, s.elderId ?? ELDER);
  return liveVisits(s)
    .filter((v) => v.by === viewer && v.date >= todayOf(s) && heldOn(s, v.date))
    .map((v) => ({ id: v.id, date: v.date, start: v.start, end: v.end, phone: elder?.phone ?? "" }));
}
