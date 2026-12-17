/**
 * The one read-aloud helper (Sprint 27 CC-254, widened in Sprint 49 CC-447).
 * Every place that speaks goes through here so the voice speed stays the same everywhere.
 */
import { useEffect, useState } from "react";

/** Slower than normal speech, for Elder (CC-447 asks for 0.8). */
export const READ_RATE = 0.8;

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

/** Stops anything being read. */
export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}

/**
 * Sprint 55, CC-448: the speed and device voice Elder picked in Settings. Set while she is signed in (ReadPrefsSync in
 * the app shell); everyone else hears the default. Only the browser's own speechSynthesis voices are used.
 */
let prefs: { rate: number; voice?: string } | null = null;

export function setReadPrefs(next: { rate: number; voice?: string } | null) {
  prefs = next;
}

export const readPrefs = () => prefs;

/** The device voice with this name, if the browser has it. */
function voiceNamed(name?: string) {
  if (!name || !canSpeak() || typeof window.speechSynthesis.getVoices !== "function") return undefined;
  return window.speechSynthesis.getVoices().find((v) => v.name === name);
}

/** Reads one piece of text, stopping whatever was being read first. */
export function speak(text: string, onEnd?: () => void, override?: { rate: number; voice?: string }) {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const use = override ?? prefs;
  u.rate = use?.rate ?? READ_RATE;
  const v = voiceNamed(use?.voice);
  if (v) u.voice = v;
  if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
  window.speechSynthesis.speak(u);
}

/** True once the device has at least one voice. Some browsers load voices late, so this listens for them. */
export function useHasVoice() {
  const check = () => canSpeak() && typeof window.speechSynthesis.getVoices === "function" && window.speechSynthesis.getVoices().length > 0;
  const [has, setHas] = useState(check);
  useEffect(() => {
    if (!canSpeak()) return;
    const synth = window.speechSynthesis;
    const on = () => setHas(check());
    on();
    synth.addEventListener?.("voiceschanged", on);
    return () => synth.removeEventListener?.("voiceschanged", on);
  }, []);
  return has;
}
