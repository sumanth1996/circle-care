// CC-101: hands the shared reminder plan (src/data/phoneReminders.ts) to the iPhone, which shows each one at its time with
// the app closed and no internet. No push service and no server. The phone holds only a day, a time and the plain text.
import * as Notifications from "expo-notifications";
import { reminderPlan, type PlannedReminder } from "@shared/data/phoneReminders";
import { dosesFor } from "@shared/data/selectors";
import type { State } from "@shared/data/types";

const OURS = "dose-";
const TEST_ID = "test-reminder";
/** A plain word about the time, never a medicine, strength, person or condition. */
export const TEST_TEXT = "This is a test reminder. It worked.";

export type Permission = "on" | "off" | "ask";

const asPermission = (p: Notifications.NotificationPermissionsStatus): Permission =>
  p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL ? "on" : p.canAskAgain && p.ios?.status !== Notifications.IosAuthorizationStatus.DENIED ? "ask" : "off";

export const reminderPermission = async () => asPermission(await Notifications.getPermissionsAsync());
export const askForReminders = async () => asPermission(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }));

const schedule = (id: string, text: string, when: Date, data: Record<string, string>) =>
  Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title: "Circle Care", body: text, sound: "default", data },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
  });

/** One change to the phone's list at a time, in the order asked for. */
let last: Promise<unknown> = Promise.resolve();
const inTurn = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = last.then(fn);
  last = next.catch(() => {});
  return next;
};

/** What the phone is already waiting to show, from this run of the app: id to time. */
let set = new Map<string, number>();

/** Makes the phone's waiting reminders match the plan: takes away what no longer applies, adds or moves the rest. */
export const syncReminders = (s: State) => inTurn(async () => {
  const plan = reminderPlan(s);
  const waiting = new Set((await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier).filter((id) => id.startsWith(OURS)));
  const want = new Map(plan.map((r) => [r.id, r]));
  for (const id of waiting) if (!want.has(id)) await Notifications.cancelScheduledNotificationAsync(id);
  if (plan.length && (await reminderPermission()) !== "on") return;
  const now = new Map<string, number>();
  for (const r of plan) {
    const at = r.fireAt.getTime();
    // A second either way is the same reminder; the demo clock rounds to whole minutes.
    const same = waiting.has(r.id) && Math.abs((set.get(r.id) ?? NaN) - at) < 1000;
    if (!same) await schedule(r.id, r.text, r.fireAt, { date: r.date, time: r.time });
    now.set(r.id, at);
  }
  set = now;
  // A reminder already on the lock screen goes once its dose is answered or someone else uses this phone.
  for (const n of await Notifications.getPresentedNotificationsAsync()) {
    const id = n.request.identifier;
    if (id.startsWith(OURS) && !stillOpen(s, id)) await Notifications.dismissNotificationAsync(id);
  }
});

/** Whether a reminder that was already shown still has something to answer. */
function stillOpen(s: State, id: string) {
  const m = /^dose-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})$/.exec(id);
  return !!m && s.persona === "elder" && dosesFor(s, m[1]).some((d) => d.time === `${m[2]}:${m[3]}` && !d.log);
}

/** Changes whenever the plan does, so the phone's list is only touched when it has to be. */
export const planKey = (s: State) => reminderPlan(s).map((r: PlannedReminder) => `${r.id}@${r.fireAt.getTime()}`).join("|");

/** Another person is using this phone: Elder's reminders go, waiting or already shown. A test someone just set stays. */
export const putAwayReminders = () => inTurn(async () => {
  set = new Map();
  for (const n of await Notifications.getAllScheduledNotificationsAsync()) if (n.identifier.startsWith(OURS)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  for (const n of await Notifications.getPresentedNotificationsAsync()) if (n.request.identifier.startsWith(OURS)) await Notifications.dismissNotificationAsync(n.request.identifier);
});

/** Erase: nothing at all waits, and nothing stays on the lock screen. */
export const clearReminders = () => inTurn(async () => {
  set = new Map();
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
});

/** More, Test a reminder: one in a minute, so anyone can see it arrive with the app closed. */
export const testReminder = () => inTurn(() => schedule(TEST_ID, TEST_TEXT, new Date(Date.now() + 60_000), {}));
