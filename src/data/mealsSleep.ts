import type { Meal, MealAmount, MealEntry, SleepEntry, SleepQuality, State, VisitQuestion } from "./types";
import { audit, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock, todayOf } from "./selectors";
import { nextVisitFor } from "./changeNotes";
import * as questions from "./visitQuestions";
import { addDays, uid, ymd } from "../lib/time";

// Sprint 52: meals and drinks (CC-479, CC-480) and sleep (CC-517, CC-518).
// CC-479: a caregiver on shift (or Guardian) logs how much Elder ate at breakfast, lunch and dinner (None, Some or
// Most) and how many cups she drank. Elder decides whether the circle sees it; with sharing off, only Elder and the
// person who logged it see an entry, and turning sharing on later never shows what was logged while it was off.
// CC-480: a week view, 7 days by 3 meals, says "Not logged" where nobody wrote anything; it never guesses.
// CC-517: the same for sleep: Slept well, So-so or Poorly, and how many naps, with its own sharing switch.
// CC-518: Guardian sees the last two weeks of sleep as a strip and can add one line to the next visit's questions.

export const MEALS: Meal[] = ["breakfast", "lunch", "dinner"];
export const MEAL_LABEL: Record<Meal, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };
export const AMOUNT_LABEL: Record<MealAmount, string> = { none: "None", some: "Some", most: "Most" };
export const QUALITY_LABEL: Record<SleepQuality, string> = { well: "Slept well", soso: "So-so", poorly: "Poorly" };
export const NOT_LOGGED = "Not logged";
export const CUPS_MAX = 12;
export const NAPS_MAX = 6;
export const SHARING_OFF = "Elder keeps this to herself for now.";

type Kind = "meals" | "sleep";
const shareOf = (s: State, k: Kind) => (k === "meals" ? s.settings.mealShare : s.settings.sleepShare);

/** Whether this viewer sees an entry: Elder and its writer always; others only if it was logged while sharing was on. */
function sees(s: State, viewer: string, k: Kind, e: { by: string; at: string }) {
  if (!can(s, viewer, "read", "mealsSleep")) return false;
  if (roleOf(s, viewer) === "elder" || e.by === viewer) return true;
  const sh = shareOf(s, k);
  return !!sh?.on && !!sh.since && e.at >= sh.since;
}

export const sharingOn = (s: State, k: Kind) => !!shareOf(s, k)?.on;

/** Elder turns sharing on or off. Turning it on starts from now; nothing earlier shows. */
export function setSharing(s: State, by: string, k: Kind, on: boolean) {
  if (!allowed(s, by, "respond", "mealsSleep")) return false;
  const v = on ? { on: true, since: clock(s).toISOString() } : { on: false };
  s.settings = { ...s.settings, [k === "meals" ? "mealShare" : "sleepShare"]: v };
  audit(s, by, "updated", `${k === "meals" ? "meal" : "sleep"} sharing (${on ? "on" : "off"})`);
  return true;
}

export const canLog = (s: State, viewer: string) => can(s, viewer, "write", "mealsSleep");

/** CC-479: log or correct one meal for a day. A second log of the same meal replaces the first. */
export function logMeal(s: State, by: string, input: { date?: string; meal: Meal; amount: MealAmount; cups?: number }): MealEntry | null {
  if (!allowed(s, by, "write", "mealsSleep")) return null;
  const date = input.date ?? todayOf(s);
  if (date > todayOf(s) || !MEALS.includes(input.meal) || !(input.amount in AMOUNT_LABEL)) return null;
  const cups = input.cups === undefined ? undefined : Math.max(0, Math.min(CUPS_MAX, Math.round(input.cups)));
  s.meals = (s.meals ?? []).filter((m) => !(m.date === date && m.meal === input.meal));
  const e: MealEntry = { id: uid("meal"), date, meal: input.meal, amount: input.amount, cups, by, at: clock(s).toISOString() };
  s.meals.push(e);
  audit(s, by, "created", "a meal entry");
  return e;
}

/** CC-517: log or correct last night's sleep. */
export function logSleep(s: State, by: string, input: { date?: string; quality: SleepQuality; naps?: number }): SleepEntry | null {
  if (!allowed(s, by, "write", "mealsSleep")) return null;
  const date = input.date ?? todayOf(s);
  if (date > todayOf(s) || !(input.quality in QUALITY_LABEL)) return null;
  const naps = input.naps === undefined ? undefined : Math.max(0, Math.min(NAPS_MAX, Math.round(input.naps)));
  s.sleep = (s.sleep ?? []).filter((x) => x.date !== date);
  const e: SleepEntry = { id: uid("slp"), date, quality: input.quality, naps, by, at: clock(s).toISOString() };
  s.sleep.push(e);
  audit(s, by, "created", "a sleep entry");
  return e;
}

export const days = (s: State, n: number) => Array.from({ length: n }, (_, i) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), -(n - 1 - i))));

/** CC-480: 7 days by 3 meals. Each cell is an entry the viewer may see, or null ("Not logged"). */
export function mealWeek(s: State, viewer: string) {
  const mine = (s.meals ?? []).filter((m) => sees(s, viewer, "meals", m));
  return days(s, 7).map((date) => ({
    date,
    meals: MEALS.map((meal) => ({ meal, entry: mine.find((m) => m.date === date && m.meal === meal) ?? null })),
  }));
}

/** CC-518: the last two weeks of sleep the viewer may see, oldest first. */
export function sleepStrip(s: State, viewer: string, n = 14) {
  const mine = (s.sleep ?? []).filter((x) => sees(s, viewer, "sleep", x));
  return days(s, n).map((date) => ({ date, entry: mine.find((x) => x.date === date) ?? null }));
}

export function sleepSummary(s: State, viewer: string) {
  const strip = sleepStrip(s, viewer).filter((d) => d.entry);
  const poorly = strip.filter((d) => d.entry!.quality === "poorly").length;
  return { logged: strip.length, poorly };
}

/**
 * Shared by CC-518 and CC-504: put one line on the next visit's questions, or on the waiting list when no visit is
 * booked. The line is in plain words and the visit list's own rules decide who sees it. Never added twice.
 */
export function addToVisitPrep(s: State, by: string, text: string): { ok: boolean; waiting?: boolean; already?: boolean } {
  if (roleOf(s, by) !== "guardian" || !allowed(s, by, "write", "questions")) return { ok: false };
  const appt = nextVisitFor(s, by);
  const onList = appt ? questions.questionsFor(s, by, appt.id).some((q) => q.text === text) : false;
  if (onList || (s.waitingQuestions ?? []).some((q) => q.text === text)) return { ok: false, already: true };
  if (appt) return questions.addQuestion(s, by, appt.id, text) ? { ok: true } : { ok: false };
  const q: VisitQuestion = { id: uid("q"), by, at: clock(s).toISOString(), text };
  s.waitingQuestions = [...(s.waitingQuestions ?? []), q];
  audit(s, by, "created", "a question waiting for the next visit");
  return { ok: true, waiting: true };
}

export function sleepVisitText(s: State, viewer: string) {
  const { logged, poorly } = sleepSummary(s, viewer);
  return `Sleep over the last two weeks: ${poorly} of ${logged} logged nights were poor. Anything we should try?`;
}
