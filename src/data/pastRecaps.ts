import type { RecapDay, State, VisitQuestion } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock, todayOf } from "./selectors";
import { dailyShared, recap } from "./everyday";
import { nextVisitFor } from "./changeNotes";
import * as questions from "./visitQuestions";
import { addDays, fmtShortDay, minutesOfDay, toMin, ymd } from "../lib/time";

// Sprint 57: past evening recaps (CC-526, CC-527). Dummy profiles only.
// CC-526: from 7 PM each evening the recap Guardian could see is kept for 30 days. Guardian picks a date in the last 30
// days and sees that day's recap, or "No recap for this day". Elder's feeling, water and meals were only kept if she
// shared them that day, and they show again only while she shares today: today's rules, not the past day's.
// CC-527: "Add to visit prep" puts a link to that day's recap on the next doctor visit's list, never a copy. Only Elder
// and Guardian see it there. With no visit coming up, the button is off and says "No appointment yet".

export const KEEP_DAYS = 30;
export const SNAPSHOT_AT = "19:00";
export const NONE = "No recap for this day";

const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));

/** The dates Guardian can pick, newest first: yesterday back to 30 days ago, and today once the recap is kept. */
export function pickableDates(s: State) {
  const out: string[] = [];
  for (let n = 0; n <= KEEP_DAYS; n++) out.push(day(s, -n));
  return out;
}

export const inRange = (s: State, date: string) => date >= day(s, -KEEP_DAYS) && date <= todayOf(s);

/** CC-526: one past recap as Guardian may see it now, or null when there is none for that day. */
export function recapOn(s: State, viewer: string, date: string): RecapDay | null {
  if (!can(s, viewer, "read", "recapHistory") || !inRange(s, date)) return null;
  const r = (s.recapHistory ?? []).find((x) => x.date === date);
  if (!r) return null;
  // AC3: what Elder doesn't share today stays hidden, whatever she shared that day.
  if (r.log && !dailyShared(s)) { const { log: _hidden, ...rest } = r; void _hidden; return rest; }
  return r;
}

/** Whether Elder's wellbeing is hidden from this recap now because of today's sharing. */
export const wellbeingHidden = (s: State, date: string) => !dailyShared(s) && !!(s.recapHistory ?? []).find((x) => x.date === date)?.log;

/** What tonight's recap looks like, kept as Guardian sees it (recap() already applies Elder's sharing). */
export function snapshot(s: State): RecapDay {
  const r = recap(s);
  const log = r.log && !r.log.private ? { ...(r.log.feeling ? { feeling: r.log.feeling } : {}), water: r.log.water, meals: r.log.meals.length } : undefined;
  return {
    date: todayOf(s),
    headline: r.headline,
    doses: { taken: r.doses.taken, total: r.doses.total },
    tasks: { done: r.tasks.done, total: r.tasks.total },
    visits: r.visits.length,
    ...(r.checkin ? { checkin: r.checkin } : {}),
    ...(log ? { log } : {}),
  };
}

/** CC-526: from 7 PM, keep tonight's recap once, and let go of any older than 30 days. */
export function runRecapSnapshot(s: State) {
  const today = todayOf(s);
  const oldest = day(s, -KEEP_DAYS);
  if ((s.recapHistory ?? []).some((r) => r.date < oldest)) s.recapHistory = (s.recapHistory ?? []).filter((r) => r.date >= oldest);
  if (minutesOfDay(clock(s)) < toMin(SNAPSHOT_AT)) return;
  if ((s.recapHistory ?? []).some((r) => r.date === today)) return;
  s.recapHistory = [...(s.recapHistory ?? []), snapshot(s)];
}

/** The words on the visit list: a link, not the recap. */
export const linkText = (date: string) => `Evening recap from ${fmtShortDay(date)}`;

/** CC-527: the next visit a recap can go to, if any. */
export const visitFor = (s: State, viewer: string) => nextVisitFor(s, viewer);

/** Whether this day's recap is already on that visit's list. */
export function alreadyLinked(s: State, viewer: string, date: string) {
  const appt = visitFor(s, viewer);
  return !!appt && questions.questionsFor(s, viewer, appt.id).some((q) => q.recapDate === date);
}

/** CC-527: put a link to a past recap on the next visit's list, for Elder and Guardian only. */
export function addRecapToVisit(s: State, by: string, date: string): { ok: boolean; noVisit?: boolean; already?: boolean } {
  if (roleOf(s, by) !== "guardian" || !allowed(s, by, "write", "questions") || !recapOn(s, by, date)) return { ok: false };
  const appt = visitFor(s, by);
  if (!appt) return { ok: false, noVisit: true };
  if (alreadyLinked(s, by, date)) return { ok: false, already: true };
  const q: VisitQuestion | null = questions.addQuestion(s, by, appt.id, linkText(date));
  if (!q) return { ok: false };
  q.recapDate = date;
  q.hidden = true;
  audit(s, by, "created", "a link to a past evening recap on a visit's list");
  return { ok: true };
}
