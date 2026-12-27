// Sprint 69: the words and times on the recovery sheet and its pages, apart from the screens so they can be checked alone.
// The sheet holds its key and how to use it. It never names a person, an email address or anything about care (CC-695).

import type { WaitDays } from "./api";

export const WAITS: { days: WaitDays; label: string; text: string }[] = [
  { days: 7, label: "7 days", text: "More time to notice and stop someone who found your sheet." },
  { days: 3, label: "3 days", text: "Back in sooner, with less time to stop someone else." },
];
export const DEFAULT_WAIT: WaitDays = 7;

const PT = "America/Los_Angeles";
/** "December 26, 2026", in Pacific time. */
export const pacificDay = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: PT, month: "long", day: "numeric", year: "numeric" }).format(new Date(iso));
/** "Saturday, January 2, 8:15 PM Pacific time". */
export const pacificWhen = (iso: string) =>
  `${new Intl.DateTimeFormat("en-US", { timeZone: PT, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)).replace(/ at /, ", ").replace(/\u202f/g, " ")} Pacific time`;

/** "6 days and 4 hours", "3 hours" or "less than an hour". */
export function timeLeft(iso: string, now = Date.now()): string {
  const hours = Math.floor((Date.parse(iso) - now) / 3600_000);
  if (hours < 1) return "less than an hour";
  const d = Math.floor(hours / 24), h = hours % 24;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? "" : "s"}` : "");
  return [part(d, "day"), part(h, "hour")].filter(Boolean).join(" and ");
}

/** Where to keep it (CC-696 AC4). */
export const KEEP_IT = "Keep it on paper, somewhere you can reach without your phone, and away from anyone you wouldn't trust with your whole account.";

export const sheetSteps = (waitDays: WaitDays, address: string) => [
  `Go to ${address} and open Sign in, then Forgot your password?`,
  "Choose Use my recovery sheet. Type your email and the key on this sheet.",
  "If you can still open your authenticator app, add its code. You can then choose a new password right away.",
  `If this sheet is all you have, a ${waitDays}-day wait starts. Come back with this sheet when it's over.`,
];
export const SHEET_WARNING = "Anyone holding this sheet can ask to get into the account. If you lose it, sign in and make a new one. The old one stops working.";

/** The same sheet as plain text, for Save. */
export function sheetText(key: string, waitDays: WaitDays, madeAt: string, address: string): string {
  return ["Circle Care recovery sheet", `Made ${pacificDay(madeAt)}`, "", "Your key", key, "", "If you're locked out", ...sheetSteps(waitDays, address).map((s, i) => `${i + 1}. ${s}`), "", KEEP_IT, SHEET_WARNING, ""].join("\n");
}

/* ---------- Elder's weekly card (CC-696 AC2) ---------- */

export const OFFER_AGAIN_MS = 7 * 86_400_000;
const LATER_KEY = "circle-care-sheet-offer";
/** Not now was pressed on this device in the last week. Only the time is kept. */
export function offerPutOff(now = Date.now()): boolean {
  try { const t = Number(localStorage.getItem(LATER_KEY)); return t > 0 && now - t < OFFER_AGAIN_MS; } catch { return false; }
}
export function putOffOffer(now = Date.now()) { try { localStorage.setItem(LATER_KEY, String(now)); } catch { /* the card comes back sooner */ } }
