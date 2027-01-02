// Sprint 72, CC-101: the medicine reminders an iPhone keeps for Elder, so they arrive with the app closed and no internet.
// Plain rules on the state, like the rest of src/data: the phone app (mobile/) only hands the plan to the phone.
// The lock screen can be read by anyone nearby, so a reminder says the time and nothing else: no medicine, strength,
// person or condition.
import type { State } from "./types";
import { clock, dosesFor, type DoseSlot } from "./selectors";
import { pausedSlot } from "./hospitalStay";
import { addDays, at, fmtTime, ymd } from "../lib/time";

/** How far ahead reminders are set. */
export const PLAN_DAYS = 7;
/** An iPhone keeps only the 64 soonest waiting reminders of an app, so the app never asks for more than 60. */
export const PLAN_MAX = 60;

export interface PlannedReminder {
  /** Names the day and time only, so the phone's own list of reminders holds nothing about health either. */
  id: string;
  date: string;
  time: string;
  /** When the phone shows it, on the phone's own clock. */
  fireAt: Date;
  text: string;
}

export const reminderId = (date: string, time: string) => `dose-${date}-${time.replace(":", "")}`;
export const reminderText = (time: string) => `Time for your ${fmtTime(time)} medicine`;

/** One reminder for each medicine time still to come with something left to answer, soonest first. Only Elder gets them. */
export function reminderPlan(s: State, days = PLAN_DAYS, max = PLAN_MAX): PlannedReminder[] {
  if (s.persona !== "elder") return [];
  const now = clock(s);
  const out = new Map<string, PlannedReminder>();
  for (let i = 0; i < days; i++) {
    const date = ymd(addDays(now, i));
    for (const d of dosesFor(s, date)) {
      if (d.log || pausedSlot(s, date, d.time)) continue;
      const due = at(date, d.time);
      if (due.getTime() <= now.getTime()) continue;
      const id = reminderId(date, d.time);
      // The demo clock can run ahead of the phone's clock; the phone shows the reminder on its own clock.
      if (!out.has(id)) out.set(id, { id, date, time: d.time, fireAt: new Date(due.getTime() - s.clockOffsetMin * 60000), text: reminderText(d.time) });
    }
  }
  return [...out.values()].sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime()).slice(0, max);
}

/** The dose a tapped reminder opens: the first one at that time still to answer, or the first one if all are answered. */
export function doseForReminder(s: State, date: string, time: string): DoseSlot | undefined {
  const at = dosesFor(s, date).filter((d) => d.time === time);
  return at.find((d) => !d.log) ?? at[0];
}
