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

/** Reads one piece of text, stopping whatever was being read first. */
export function speak(text: string, onEnd?: () => void) {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = READ_RATE;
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
