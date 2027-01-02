// CC-99: asks the iPhone to check who is holding it. The phone looks at the face or the passcode itself and answers only
// yes or no, so the app never sees either one.
import * as LocalAuthentication from "expo-local-authentication";
import { askPasscode } from "../../modules/circle-care-phone/src";
import type { UnlockNote } from "@shared/data/phoneApp";

export type Unlock =
  | { ok: true; note?: UnlockNote["how"] }
  /** The person closed the question. The lock screen stays and nothing is noted. */
  | { ok: false; why: "closed" }
  /** The phone didn't recognise them. */
  | { ok: false; why: "failed"; note: "failed" }
  /** The phone has no passcode, so it can't protect the circle. */
  | { ok: false; why: "no-passcode" };

const REASON = "Unlock Circle Care";
/** Answers after which the phone's own passcode is the next step. */
const TO_PASSCODE = new Set(["user_fallback", "lockout", "not_enrolled", "not_available", "missing_usage_description"]);
const CLOSED = new Set(["user_cancel", "app_cancel", "system_cancel", "invalid_context"]);

const answer = (error: string): Unlock =>
  error === "passcode_not_set" ? { ok: false, why: "no-passcode" } : CLOSED.has(error) ? { ok: false, why: "closed" } : { ok: false, why: "failed", note: "failed" };

async function withPasscode(): Promise<Unlock> {
  const error = await askPasscode(REASON);
  return error === null ? { ok: true, note: "passcode" } : answer(error);
}

export async function hasPasscode() {
  return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
}

export async function unlock(): Promise<Unlock> {
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    if (level === LocalAuthentication.SecurityLevel.NONE) return { ok: false, why: "no-passcode" };
    if (level === LocalAuthentication.SecurityLevel.SECRET) return await withPasscode();
    const face = await LocalAuthentication.authenticateAsync({ promptMessage: REASON, cancelLabel: "Cancel", fallbackLabel: "Use passcode", disableDeviceFallback: true });
    if (face.success) return { ok: true };
    return TO_PASSCODE.has(face.error) ? await withPasscode() : answer(face.error);
  } catch {
    return { ok: false, why: "failed", note: "failed" };
  }
}
