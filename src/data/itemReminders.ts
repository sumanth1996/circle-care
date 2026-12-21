// Sprint 62, CC-577 and CC-578: "Want a reminder for this?" after a person adds a medicine, a Help board task or a
// visit, and the "Ask about reminders" switch in their own settings. Dummy profiles only.
//
// CC-577: only the roles that can add each kind see the question (Guardian, Family member, Caregiver), once per item.
// "Not now" changes nothing and is kept on the item, so the card never comes back for it. "Yes" sets one reminder with
// the person's usual alert style (Calm, Balanced or Every update) and the circle's quiet hours, audited as usual. The
// reminder reaches them as an ordinary Circle Care alert, so it waits for quiet hours and their update choice the same
// way every other alert does (pushAlert), and it never names a medicine on the lock screen.
// CC-578: off means new items save with no question; reminders are then only the ones set by hand. The change is written
// to the log as a settings change, like the person's other settings.

import type { AlertLevel, FamilyVisit, HelpRequest, ItemReminder, Medication, ReminderItemKind, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { roleOf, type Resource } from "./policy";
import { clock, member, personaOf, todayOf } from "./selectors";
import { DEFAULT_LEVEL, levelLabel, levelNow } from "./alertLevels";
import { at as atTime, fmtTime, minutesOfDay, toMin, uid } from "../lib/time";

export const REMINDER_ASK = "Want a reminder for this?";
export const REMINDER_YES = "Yes, remind me";
export const REMINDER_NO = "Not now";
export const ASK_SWITCH = "Ask about reminders";
export const ASK_SWITCH_ON = "After you add a medicine, a Help board task or a visit, we ask if you want a reminder.";
export const ASK_SWITCH_OFF = "New items save with no question. You can still set reminders by hand.";
/** How long before a task or visit its reminder comes. */
export const LEAD_MIN = 60;

const KIND_RESOURCE: Record<ReminderItemKind, Resource> = { med: "meds", help: "help", visit: "visits" };
export const KIND_WORD: Record<ReminderItemKind, string> = { med: "medicine", help: "Help board task", visit: "visit" };
/** CC-577: the roles that are asked. Elder isn't: she has her own reminders read aloud. */
const ASKED_ROLES = new Set(["guardian", "family", "pro"]);

type Item = Medication | HelpRequest | FamilyVisit;

export function findItem(s: State, kind: ReminderItemKind, id: string): Item | undefined {
  if (kind === "med") return s.meds.find((m) => m.id === id);
  if (kind === "help") return (s.help ?? []).find((r) => r.id === id);
  return (s.familyVisits ?? []).find((v) => v.id === id && !v.removedAt);
}

/** CC-578: whether this person wants the question. Unset is on. */
export const asksReminders = (s: State, memberId: string) => member(s, memberId)?.askReminders !== false;

/** Whether this person may add this kind of item at all (the same rule the save itself follows). */
export function mayAdd(s: State, memberId: string, kind: ReminderItemKind) {
  const role = roleOf(s, memberId);
  return !!role && ASKED_ROLES.has(role) && allowed(s, memberId, "write", KIND_RESOURCE[kind]);
}

/** CC-577 AC1: the card shows for a new item this person added, that hasn't been answered, while they want the question. */
export function canAsk(s: State, memberId: string, kind: ReminderItemKind, id: string) {
  if (!mayAdd(s, memberId, kind) || !asksReminders(s, memberId)) return false;
  const item = findItem(s, kind, id);
  if (!item || item.reminderAsk) return false;
  // A task or visit carries who added it; only that person is asked.
  if ("by" in item && typeof item.by === "string" && item.by !== memberId) return false;
  return true;
}

/** CC-577: the person's usual alert style. Guardian's is the level her settings match; anyone else's follows when
 *  their updates come (right away is Every update, a few times a day is Balanced, once a day is Calm). */
export function styleFor(s: State, memberId: string): AlertLevel {
  if (roleOf(s, memberId) === "guardian") return levelNow(s) ?? s.settings.alertLevel ?? DEFAULT_LEVEL;
  const c = member(s, memberId)?.updatesCadence;
  return c === "now" ? "every" : c === "few" ? "balanced" : c === "daily" ? "calm" : DEFAULT_LEVEL;
}

/** The line under the question: which style and quiet hours it would use, already picked. */
export function styleLine(s: State, memberId: string) {
  const q = s.settings.quietHours;
  return `${levelLabel(styleFor(s, memberId))} alerts${q.on ? `, quiet from ${fmtTime(q.start)} to ${fmtTime(q.end)}` : ", quiet hours off"}. You can change these in your settings.`;
}

/** CC-577 AC2: "Not now". Nothing else changes, and the card doesn't come back for this item. */
export function declineReminder(s: State, by: string, kind: ReminderItemKind, id: string) {
  if (!canAsk(s, by, kind, id)) return false;
  findItem(s, kind, id)!.reminderAsk = "declined";
  return true;
}

/** CC-577 AC3: "Yes". One reminder with the person's usual alert style and the quiet hours, audited. */
export function setItemReminder(s: State, by: string, kind: ReminderItemKind, id: string): ItemReminder | null {
  if (!canAsk(s, by, kind, id)) { audit(s, by, "denied", `set a reminder for a ${KIND_WORD[kind]}`); return null; }
  const style = styleFor(s, by);
  const r: ItemReminder = { id: uid("rem"), kind, itemId: id, by, style, quiet: { ...s.settings.quietHours }, at: clock(s).toISOString() };
  s.itemReminders = [...(s.itemReminders ?? []), r];
  findItem(s, kind, id)!.reminderAsk = "set";
  audit(s, by, "created", `a reminder for a ${KIND_WORD[kind]} (${levelLabel(style)})`);
  return r;
}

/** CC-578: the switch in the person's own settings. Recorded as a settings change, like their other settings. */
export function setAskReminders(s: State, by: string, on: boolean) {
  const m = member(s, by);
  if (!m || !roleOf(s, by)) { audit(s, by, "denied", "change their settings"); return false; }
  if (on) delete m.askReminders; else m.askReminders = false;
  audit(s, by, "updated", `their settings (${ASK_SWITCH}: ${on ? "on" : "off"})`);
  return true;
}

export const remindersOf = (s: State, by: string) => (s.itemReminders ?? []).filter((r) => r.by === by);

/** When a reminder comes today, as minutes after midnight, or null when it doesn't come today. */
export function dueToday(s: State, r: ItemReminder): number | null {
  const item = findItem(s, r.kind, r.itemId);
  if (!item) return null;
  const today = todayOf(s);
  if (r.kind === "med") {
    const m = item as Medication;
    if (m.paused || m.stopped || !m.times.length) return null;
    return Math.min(...m.times.map(toMin));
  }
  const date = r.kind === "help" ? (item as HelpRequest).date : (item as FamilyVisit).date;
  const time = r.kind === "help" ? (item as HelpRequest).time : (item as FamilyVisit).start;
  if (r.kind === "help" && (item as HelpRequest).status !== "open" && (item as HelpRequest).status !== "claimed") return null;
  const when = atTime(date, time);
  if (Number.isNaN(when.getTime()) || date !== today) return null;
  return Math.max(0, toMin(time) - LEAD_MIN);
}

/** Runs with the rest of the demo's timed checks: a reminder due now goes out as a calm, ordinary alert. */
export function runItemReminders(s: State) {
  const now = minutesOfDay(clock(s));
  const today = todayOf(s);
  for (const r of s.itemReminders ?? []) {
    const due = dueToday(s, r);
    const p = personaOf(r.by);
    if (due === null || !p || now < due || member(s, r.by)?.status !== "active") continue;
    // No medicine, task or visit name on the lock screen: the alert opens the screen where it is.
    const link = r.kind === "med" ? "/app/guardian/meds" : r.kind === "help" ? "/app/help" : `/app/${p}/visits`;
    pushAlert(s, { key: `rem-${r.id}-${today}`, to: [p], severity: "info", title: "Reminder from Circle Care", detail: `You asked for a reminder about a ${KIND_WORD[r.kind]}.`, link });
  }
}
