import { heldOn } from "./notToday";
import type { State } from "./types";
import { ELDER } from "./demo";
import { clock, member, todayOf } from "./selectors";
import { liveVisits } from "./visits";
import { CIRCLE_DEFAULT_ZONE, wallIn } from "../lib/timeZones";
import { minutesOfDay, toMin } from "../lib/time";

// Sprint 50, CC-463 and CC-471: two small things on Elder's home.
// The day clock says the day, the part of the day and the date in large words, in Elder's own time zone (CC-441):
// "Sunday afternoon, December 13". The visit countdown says who comes next and when, by role name only:
// "Family member visits in 3 days, Wednesday". It reads the visits planner (Sprint 46), skips removed visits and
// visits already over, and is hidden when nothing is planned.

export type PartOfDay = "morning" | "afternoon" | "evening" | "night";

export function partOfDay(minutes: number): PartOfDay {
  const h = Math.floor(minutes / 60);
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}

export const elderZone = (s: State) => member(s, s.elderId ?? ELDER)?.timeZone ?? CIRCLE_DEFAULT_ZONE;

/** CC-463: "Sunday afternoon, December 13", in Elder's zone. */
export function elderClockWords(s: State, at = clock(s)) {
  const zone = elderZone(s);
  const w = wallIn(zone, at);
  const day = at.toLocaleDateString("en-US", { timeZone: zone, weekday: "long" });
  const date = at.toLocaleDateString("en-US", { timeZone: zone, month: "long", day: "numeric" });
  return { day, part: partOfDay(w.minutes), date, text: `${day} ${partOfDay(w.minutes)}, ${date}` };
}

const dayNumber = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;

/** CC-471: the next visit still to come, by role name and days away. Null when none is planned. */
export function nextVisit(s: State) {
  const today = todayOf(s);
  const now = minutesOfDay(clock(s));
  // Sprint 55, CC-522: a day Elder said "Not today" for is skipped; its visits are held, not gone.
  const v = liveVisits(s).find((x) => !heldOn(s, x.date) && (x.date > today || (x.date === today && toMin(x.end) > now)));
  if (!v) return null;
  const who = member(s, v.by)?.name ?? "Someone from your circle";
  const days = dayNumber(v.date) - dayNumber(today);
  const weekday = new Date(`${v.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
  const when = days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days, ${weekday}`;
  return { id: v.id, who, days, weekday, text: `${who} visits ${when}` };
}
