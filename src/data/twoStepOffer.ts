import type { State } from "./types";
import { audit } from "./store";
import { roleOf } from "./policy";
import { clock } from "./selectors";

// Sprint 47, CC-379: a card on Elder's home that offers two-step sign-in. Turn on, or Not now (back in a week). In the
// demo, Turn on walks through a pretend authenticator with a dummy key and dummy recovery codes. A real Elder account
// without two-step sign-in uses the real setup. SOS and Call stay on screen the whole time.

export const OFFER_TITLE = "Keep your account safe";
export const OFFER_TEXT = "Two-step sign-in asks for a short code from your phone when you sign in, so nobody else can get in with your password.";
export const SNOOZE_DAYS = 7;
/** Shown only in the demo. Never a real secret. */
export const DEMO_KEY = "DEMO DEMO DEMO DEMO";
export const DEMO_CODES = ["demo-1111", "demo-2222", "demo-3333", "demo-4444", "demo-5555", "demo-6666"];

/** Whether the card shows on Elder's home today. */
export function showOffer(s: State) {
  const o = s.twoStepOffer;
  if (o?.onAt) return false;
  if (!o?.dismissedAt) return true;
  return clock(s).getTime() - Date.parse(o.dismissedAt) >= SNOOZE_DAYS * 86_400_000;
}

/** Not now: back in a week. */
export function snoozeOffer(s: State, by: string) {
  if (roleOf(s, by) !== "elder") { audit(s, by, "denied", "change the two-step sign-in offer"); return false; }
  s.twoStepOffer = { ...s.twoStepOffer, dismissedAt: clock(s).toISOString() };
  audit(s, by, "updated", "put off two-step sign-in for a week");
  return true;
}

/** Turned on (in the demo, a pretend setup). */
export function turnOnTwoStep(s: State, by: string) {
  if (roleOf(s, by) !== "elder") { audit(s, by, "denied", "turn on two-step sign-in"); return false; }
  s.twoStepOffer = { ...s.twoStepOffer, onAt: clock(s).toISOString() };
  audit(s, by, "updated", "turned on two-step sign-in");
  return true;
}
