// Sprint 58: calm saves (CC-551, CC-552). Plain helpers, so the hook, the banner and the tests share them.
// CC-551: while the browser is offline, saving is paused and a calm banner says so on every screen. What was typed stays
// in the form's own state; nothing extra is kept on the device.
// CC-552: a save that fails says what didn't save and offers Try again, which sends the very same request again. A
// second failure shows a reference code in the same short form as the friendly error code (Sprint 50, CC-468).

export const OFFLINE_TEXT = "You're offline and saving is paused.";
export const OFFLINE_HINT = "What you type stays here. Save works again once you're back online.";
export const SAVED_TEXT = "Saved";
export const TRY_AGAIN = "Try again";

/** For tests only: sessionStorage holds how many saves should fail next, as if the connection dropped. */
export const FAIL_KEY = "cc-fail-save";

/** The letters and digits of the friendly error reference code (server/errorRef.ts): none that look alike. */
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const REF_PATTERN = /^E-[2-9A-HJKMNP-Z]{6}$/;

/** A reference code like "E-7K3QF2", in the same form the server uses, made on this device when it can't reach us. */
export function makeRef(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  let out = "E-";
  for (const b of random(6)) out += REF_ALPHABET[b % REF_ALPHABET.length];
  return out;
}

/** Whether the browser says it's offline. */
export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** For tests: use up one forced failure, if any are set. */
export function forcedFailure(): boolean {
  try {
    const n = Number(sessionStorage.getItem(FAIL_KEY) ?? "0");
    if (!(n > 0)) return false;
    if (n - 1 > 0) sessionStorage.setItem(FAIL_KEY, String(n - 1)); else sessionStorage.removeItem(FAIL_KEY);
    return true;
  } catch { return false; }
}

/** Why one attempt can't save right now, or null when it can. */
export function attemptProblem(): "offline" | "failed" | null {
  if (isOffline()) return "offline";
  if (forcedFailure()) return "failed";
  return null;
}

/** "Your note didn't save." plus why, in plain words. */
export function failText(what: string, why: "offline" | "failed") {
  return `Your ${what} didn't save. ${why === "offline" ? "You're offline right now." : "The connection dropped."} What you typed is still here.`;
}
