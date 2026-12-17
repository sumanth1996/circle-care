import type { ReadSpeed, State } from "./types";
import { audit } from "./store";
import { roleOf } from "./policy";
import { ELDER } from "./demo";
import { READ_RATE } from "../lib/readAloud";

// Sprint 55, CC-448: Elder picks a reading speed (Slow, Normal, Fast) and a device voice in Settings. Read aloud
// uses them everywhere, and "Try it" reads a short sample. The rate and the voice's name are kept in Elder's
// settings. Only the browser's own speechSynthesis voices are offered; nothing goes to an outside service.

export const SPEEDS: { key: ReadSpeed; label: string; rate: number }[] = [
  { key: "slow", label: "Slow", rate: 0.65 },
  { key: "normal", label: "Normal", rate: READ_RATE },
  { key: "fast", label: "Fast", rate: 1 },
];
export const SAMPLE = "Good morning. This is how I will read to you.";
export const NAME_MAX = 120;

export const speedOf = (s: State): ReadSpeed => s.settings.voice?.rate ?? "normal";
export const rateOf = (speed: ReadSpeed) => SPEEDS.find((x) => x.key === speed)?.rate ?? READ_RATE;

/** What Read aloud uses for Elder: her rate and voice name. */
export const readPrefsOf = (s: State) => ({ rate: rateOf(speedOf(s)), ...(s.settings.voice?.name ? { voice: s.settings.voice.name } : {}) });

/** CC-448: only Elder changes her reading speed and voice. An empty name means the device's own default. */
export function setReadVoice(s: State, by: string, speed: ReadSpeed, name?: string) {
  if (by !== ELDER || roleOf(s, by) !== "elder") { audit(s, by, "denied", "change Elder's reading voice"); return false; }
  if (!SPEEDS.some((x) => x.key === speed)) return false;
  const n = (name ?? "").replace(/[<>]/g, "").trim().slice(0, NAME_MAX);
  s.settings.voice = { rate: speed, ...(n ? { name: n } : {}) };
  audit(s, by, "updated", "reading speed and voice");
  return true;
}
