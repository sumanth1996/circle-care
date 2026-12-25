import type { DoseState } from "./selectors";
import type { State } from "./types";
import { can, roleOf } from "./policy";
import { clock, dosesFor, member, tasksFor, todayOf } from "./selectors";
import { zoneOf } from "./digest";
import { taskHolder } from "./help";
import { weekAhead } from "./weekAhead";
import { wallIn } from "../lib/timeZones";

// Sprint 65: one morning card with today's doses, tasks and visits (CC-591), which follows Elder's sharing choices
// (CC-592). Dummy profiles only. It shows from 5 AM to noon in the reader's own time zone, on the home of a caregiver,
// Guardian or a family member, until they hide it for the day. It is read-only and has no rule of its own: doses need
// can(meds) and can(doses), tasks need can(tasks), and visits come from the week ahead, which leaves out a visit Elder
// keeps private. So a paid caregiver off shift sees visits only, nobody but Guardian sees a card while sharing is
// paused, and whatever is left out is left out without a word. With nothing to show there is no card.

export const MORNING_FROM = 5 * 60;
export const MORNING_TO = 12 * 60;
export const MORNING_TITLE = "This morning";
export const HIDE = "Hide until tomorrow";
export const OPEN_TODAY = "Open Today";

export type MorningDose = { key: string; time: string; name: string; given: boolean };
export type MorningLine = { key: string; time: string; title: string };
export type MorningCard = { doses: MorningDose[]; given: number; tasks: MorningLine[]; visits: MorningLine[] };

const wall = (s: State, viewer: string) => wallIn(zoneOf(s, viewer), clock(s));
const GIVEN: DoseState[] = ["taken"];

/** Whether it's morning for this person and they haven't hidden the card today. */
export function morningNow(s: State, viewer: string) {
  const role = roleOf(s, viewer);
  if (role !== "guardian" && role !== "family" && role !== "pro") return false;
  const w = wall(s, viewer);
  return w.minutes >= MORNING_FROM && w.minutes < MORNING_TO && member(s, viewer)?.morningHiddenOn !== w.date;
}

export function morningCard(s: State, viewer: string): MorningCard | null {
  if (!morningNow(s, viewer)) return null;
  const role = roleOf(s, viewer);
  // CC-592 AC4: no card at all while Elder has paused sharing. Guardian still has access as her legal guardian.
  if (s.settings.sharingPaused && role !== "guardian") return null;
  const today = todayOf(s);
  const doses: MorningDose[] = can(s, viewer, "read", "meds") && can(s, viewer, "read", "doses")
    ? dosesFor(s).map((d) => ({ key: d.key, time: d.time, name: d.med.name, given: GIVEN.includes(d.state) })).sort((a, b) => a.time.localeCompare(b.time))
    : [];
  const mine = (assignee: string) => assignee === viewer || (role === "pro" && assignee === "caregiver") || assignee === role;
  const tasks: MorningLine[] = can(s, viewer, "read", "tasks")
    ? [
        ...tasksFor(s).filter((t) => !t.log && mine(t.task.assignee) && !taskHolder(s, t.task.id)).map((t) => ({ key: t.task.id, time: t.task.time, title: t.task.title })),
        ...weekToday(s, viewer).flatMap((i) => (i.kind === "task" && i.mine ? [{ key: i.id, time: i.time, title: i.title }] : [])),
      ].filter((x, i, all) => all.findIndex((y) => y.key === x.key) === i).sort((a, b) => a.time.localeCompare(b.time))
    : [];
  const visits: MorningLine[] = weekToday(s, viewer).flatMap((i) => (i.kind === "task" ? [] : [{ key: `${i.kind}-${i.id}`, time: i.time, title: i.title }]));
  if (!doses.length && !tasks.length && !visits.length) return null;
  return { doses, given: doses.filter((d) => d.given).length, tasks, visits };

  function weekToday(st: State, who: string) {
    return weekAhead(st, who).find((d) => d.date === today)?.items ?? [];
  }
}

/** "Hide until tomorrow": the day is the reader's own, so it comes back on their next morning. */
export function hideMorning(s: State, by: string) {
  const m = member(s, by);
  if (!m || !roleOf(s, by)) return false;
  m.morningHiddenOn = wall(s, by).date;
  return true;
}

/** Only what isn't on time yet needs a word after it; the ring says how many are given. */
export const ringLabel = (c: MorningCard) => `${c.given} of ${c.doses.length} doses given today`;
