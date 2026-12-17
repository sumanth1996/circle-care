import type { State, WeeklyGoal } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock, todayOf } from "./selectors";
import { addDays, uid, ymd } from "../lib/time";

// Sprint 53: Elder's one small goal for the week (CC-519) and the circle's cheers (CC-520).
// CC-519: Elder picks a suggested goal or types one (up to 80 characters). It shows in the goal ring on her home for
// that week (Monday to Sunday). She can hide it from the circle. Once the week ends she can Mark done or Let it go,
// and no score or streak is shown anywhere. The log records that a goal was set, hidden or closed, never its words.
// CC-520: anyone who can see the goal can cheer it once. Elder sees how many cheers and from whom. Cheers never send
// Elder a reminder, nudge or alert.

export const GOAL_MAX = 80;
export const SUGGESTED = ["Walk to the mailbox each day", "Call an old friend", "Try one new recipe", "Sit outside for ten minutes", "Water the plants"];

/** The Monday of the week holding `date` (YYYY-MM-DD). */
export const mondayOf = (date: string) => {
  const d = new Date(`${date}T12:00:00`);
  return ymd(addDays(d, -((d.getDay() + 6) % 7)));
};
export const thisWeek = (s: State) => mondayOf(todayOf(s));

const goals = (s: State) => s.weeklyGoals ?? [];

/** Elder's goal for this week, if she set one. */
export const currentGoal = (s: State) => goals(s).find((g) => g.week === thisWeek(s));

/** CC-519 AC3: the latest goal from a week that has ended and that Elder hasn't closed yet. */
export const goalToClose = (s: State) => goals(s).filter((g) => g.week < thisWeek(s) && !g.outcome).sort((a, b) => b.week.localeCompare(a.week))[0];

/** What a viewer sees: Elder sees her own goal; others only while it isn't hidden. */
export function goalFor(s: State, viewer: string): WeeklyGoal | null {
  if (!can(s, viewer, "read", "weeklyGoal")) return null;
  const g = currentGoal(s);
  if (!g) return null;
  if (roleOf(s, viewer) === "elder") return g;
  return g.hidden ? null : g;
}

export function goalProblem(text: string) {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return "Pick a goal or type one.";
  if (t.length > GOAL_MAX) return `Keep it to ${GOAL_MAX} characters.`;
  return null;
}

/** CC-519: Elder sets (or changes) this week's goal. Cheers stay with the goal when only its words change. */
export function setGoal(s: State, by: string, text: string) {
  if (!allowed(s, by, "write", "weeklyGoal") || goalProblem(text)) return false;
  const t = text.replace(/\s+/g, " ").trim();
  const g = currentGoal(s);
  if (g) g.text = t;
  else s.weeklyGoals = [...goals(s), { id: uid("goal"), week: thisWeek(s), text: t, at: clock(s).toISOString(), cheers: [] }];
  audit(s, by, g ? "updated" : "created", "Elder's goal for the week");
  return true;
}

/** CC-519 AC2: hide from the circle, or show again. */
export function hideGoal(s: State, by: string, hidden: boolean) {
  const g = currentGoal(s);
  if (!g || !allowed(s, by, "write", "weeklyGoal")) return false;
  g.hidden = hidden;
  audit(s, by, "updated", `Elder's goal for the week (${hidden ? "hidden from the circle" : "shown to the circle"})`);
  return true;
}

/** CC-519 AC3: once its week has ended, Elder marks it done or lets it go. */
export function closeGoal(s: State, by: string, id: string, outcome: "done" | "let-go") {
  const g = goals(s).find((x) => x.id === id);
  if (!g || g.outcome || g.week >= thisWeek(s) || !allowed(s, by, "write", "weeklyGoal")) return false;
  g.outcome = outcome; g.outcomeAt = clock(s).toISOString();
  audit(s, by, "updated", "Elder's goal for last week (closed)");
  return true;
}

/** CC-520: one cheer per member, only on a goal they can see, and never an alert to Elder. */
export function cheerGoal(s: State, by: string) {
  const g = goalFor(s, by);
  if (!g || roleOf(s, by) === "elder" || g.cheers.some((c) => c.by === by)) return false;
  if (!allowed(s, by, "respond", "weeklyGoal")) return false;
  g.cheers.push({ by, at: clock(s).toISOString() });
  audit(s, by, "created", "a cheer for Elder's weekly goal");
  return true;
}
