import type { State } from "./types";

// Sprint 60: Add Circle Care to a phone's home screen (CC-569) and a gentle prompt after the first sign-in (CC-570).
// Steps only: no app store, no native features and nothing sent to a server. "Not now" is kept on this device alone.

export type PhoneKind = "ios" | "android";

export const SHEET_TITLE = "Add to home screen";
export const ALREADY_ADDED = "Circle Care is already on your home screen. Open it from there any time.";
export const NOT_NOW_KEY = "cc-home-screen-not-now";

export const TABS: readonly { key: PhoneKind; label: string }[] = [
  { key: "ios", label: "iPhone (Safari)" },
  { key: "android", label: "Android (Chrome)" },
];

export const STEPS: Record<PhoneKind, readonly string[]> = {
  ios: [
    "Open Circle Care in Safari.",
    "Tap the Share button. It's a square with an arrow pointing up, at the bottom of the screen.",
    "Scroll down and tap Add to Home Screen.",
    "Tap Add, at the top right.",
    "Find the Circle Care icon on your home screen. Tap it to open Circle Care.",
  ],
  android: [
    "Open Circle Care in Chrome.",
    "Tap the menu button. It's three dots, at the top right.",
    "Tap Add to home screen. Some phones say Install app.",
    "Tap Add, or Install.",
    "Find the Circle Care icon on your home screen. Tap it to open Circle Care.",
  ],
};

/** CC-569 AC1: which steps to show first, from the browser's user agent. Anything that isn't Android gets iPhone's. */
export function phoneKind(ua: string): PhoneKind {
  return /android/i.test(ua) ? "android" : "ios";
}

/** CC-569 AC2: whether the site was opened from the home screen already. */
export function isStandalone(w: { matchMedia?: (q: string) => { matches: boolean }; navigator?: { standalone?: boolean } } | undefined): boolean {
  if (!w) return false;
  try {
    if (w.matchMedia?.("(display-mode: standalone)").matches) return true;
  } catch { /* no media queries */ }
  return w.navigator?.standalone === true;
}

/** CC-570 AC1: a phone-sized screen. */
export const PHONE_QUERY = "(max-width: 640px)";

/** CC-570 AC1: right after the first sign-in on this circle: this member has signed in once. */
export const firstSignIn = (s: State, memberId: string) => s.audit.filter((a) => a.actorId === memberId && a.action === "signed in").length === 1;

/** CC-570 AC2: "Not now" hides the card on this device. */
export function saidNotNow(store: Pick<Storage, "getItem"> | undefined, memberId: string) {
  try { return store?.getItem(`${NOT_NOW_KEY}-${memberId}`) === "1"; } catch { return false; }
}
export function sayNotNow(store: Pick<Storage, "setItem"> | undefined, memberId: string) {
  try { store?.setItem(`${NOT_NOW_KEY}-${memberId}`, "1"); } catch { /* private mode: it shows again next time */ }
}

/** CC-570: whether the card shows. */
export const showPrompt = (o: { first: boolean; phone: boolean; standalone: boolean; notNow: boolean }) => o.first && o.phone && !o.standalone && !o.notNow;
