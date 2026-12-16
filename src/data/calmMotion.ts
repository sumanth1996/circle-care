import type { Member, MotionPick, State } from "./types";
import { audit } from "./store";

// Sprint 51, CC-497 and CC-498: Calm motion.
// Each member picks how much the screens move and glow: Full (the default, with animated, glowing icons), Calm (icons
// move once and glow softly, nothing loops) or Off (nothing moves or glows). The pick is kept on the member, so it
// follows them, and it applies at once: the app shell puts it on the page root as data-calm, and the CSS tokens in
// calm-motion.css make icons, the closing ring and toasts follow it. Every change of state is still said in words or
// colour, so Off hides nothing.
// CC-498: a member who hasn't picked starts in Calm when their device asks for less motion, with a one-time note.
// Their own pick always wins over the device.

export const MOTION_PICKS: { value: MotionPick; label: string; hint: string }[] = [
  { value: "full", label: "Full", hint: "Icons move and glow softly. This is how Circle Care starts." },
  { value: "calm", label: "Calm", hint: "Icons move once when they appear, with a fainter glow. Nothing loops." },
  { value: "off", label: "Off", hint: "Nothing moves or glows. Changes still show in words and colour." },
];

export const MOTION_NOTE = "Your device asks for less motion, so Circle Care starts in Calm. You can change it in Settings, under Display.";

export const isMotionPick = (v: unknown): v is MotionPick => v === "full" || v === "calm" || v === "off";

/** Whether this browser asks for less motion. False where there's no browser. */
export function deviceReducesMotion(): boolean {
  try { return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}

/** CC-497, CC-498: what applies for this member: their pick, else Calm when the device asks for less motion, else Full. */
export function effectiveMotion(m: Pick<Member, "motion"> | undefined, deviceReduces: boolean): { motion: MotionPick; from: "pick" | "device" | "default" } {
  if (m?.motion && isMotionPick(m.motion)) return { motion: m.motion, from: "pick" };
  if (deviceReduces) return { motion: "calm", from: "device" };
  return { motion: "full", from: "default" };
}

/** CC-498: the one-time note shows only to a member who hasn't picked, on a device that asks for less motion. */
export function showMotionNote(m: Pick<Member, "motion" | "motionNoteSeen"> | undefined, deviceReduces: boolean) {
  return !!m && deviceReduces && !m.motion && !m.motionNoteSeen;
}

/** CC-497: a member sets their own pick. Nobody can set it for someone else. */
export function setMotion(s: State, by: string, pick: MotionPick) {
  const me = s.members.find((m) => m.id === by);
  if (!me || me.status !== "active" || !isMotionPick(pick)) { audit(s, by, "denied", "change motion and glow (not recognised)"); return false; }
  if (me.motion === pick) return true;
  me.motion = pick;
  me.motionNoteSeen = true;
  audit(s, by, "updated", `my motion and glow setting (${pick})`);
  return true;
}

/** CC-498: the member closed the note. */
export function dismissMotionNote(s: State, by: string) {
  const me = s.members.find((m) => m.id === by);
  if (me) me.motionNoteSeen = true;
}
