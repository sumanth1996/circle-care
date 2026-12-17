// Voice confirmation (CC-73). Uses the browser's speech recognition ONLY when it
// can run on this device (processLocally). If recognition would need to send
// audio to a cloud service, voice stays off — health-related speech never leaves
// the phone. No audio or transcript is stored.

type Rec = {
  lang: string; interimResults: boolean; maxAlternatives: number; processLocally?: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; abort(): void;
};
type RecCtor = { new (): Rec; available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string> };

const ctor = (): RecCtor | undefined => (window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: RecCtor }).webkitSpeechRecognition;

export type VoiceSupport = "on-device" | "cloud-only" | "none";

/** Quick, synchronous check: could this browser possibly listen on-device? */
export function voiceMaybe(): boolean {
  const C = ctor();
  return !!C && typeof C.available === "function";
}

/**
 * Asks the browser whether on-device recognition is ready, and gives up after a few seconds. Called when the person
 * taps a voice button, and (Sprint 41, CC-137) when Elder's home opens, so her Speak button shows only where speech
 * would stay on the device. Asking sends no audio anywhere.
 */
export async function voiceSupport(lang = "en-US"): Promise<VoiceSupport> {
  const C = ctor();
  if (!C) return "none";
  if (!C.available) return "cloud-only";
  try {
    const r = await Promise.race([C.available({ langs: [lang], processLocally: true }), new Promise<string>((res) => setTimeout(() => res("timeout"), 4000))]);
    return r === "available" ? "on-device" : "cloud-only";
  } catch {
    return "cloud-only";
  }
}

export type Intent = "taken" | "skipped" | "unknown";

/** Maps what was said to an intent. Kept deliberately small and forgiving. */
export function intentOf(text: string): Intent {
  const t = text.toLowerCase();
  if (/\b(skip|later|not now|no)\b/.test(t)) return "skipped";
  if (/\b(took|taken|take|done|yes|did)\b/.test(t)) return "taken";
  return "unknown";
}

export function listenOnce(lang = "en-US"): { result: Promise<string>; stop: () => void } {
  const C = ctor()!;
  const r = new C();
  r.lang = lang;
  r.interimResults = false;
  r.maxAlternatives = 1;
  r.processLocally = true;
  let stop = () => r.abort();
  const result = new Promise<string>((resolve, reject) => {
    let heard = "";
    r.onresult = (e) => { heard = e.results[0]?.[0]?.transcript ?? ""; };
    r.onerror = (e) => reject(new Error(e.error));
    r.onend = () => resolve(heard);
    stop = () => { r.abort(); resolve(""); };
    r.start();
  });
  return { result, stop: () => stop() };
}

/* ---------------- Sprint 41, CC-137: call or confirm by voice ---------------- */

/** What Elder said on her home: call someone on her call screen, get help, stop, or something else. */
export type HomeCommand = { kind: "call"; id: string } | { kind: "help" } | { kind: "stop" } | { kind: "unknown" };
/** Someone she can call, and the names she might use for them ("Guardian", "Legal guardian", "Daughter"). */
export type Callable = { id: string; names: string[] };

const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/** CC-137 AC5: Elder's Speak button shows only where recognition stays on the device, never where it would go online. */
export const speakShows = (v: VoiceSupport) => v === "on-device";

/** "Stop" (or "Cancel") while a call counts down. */
export const isStop = (text: string) => /\b(stop|cancel)\b/.test(plain(text));

/**
 * Maps what Elder said on her home to a command. "Help" or "Emergency" anywhere means help, so it wins over a call.
 * "Call" and a name matches the names of the people on her call screen, from the first word of a name. No name, a name
 * nobody on her screen has, or a name two people share, is unknown: she then picks on her call screen.
 */
export function commandOf(text: string, people: Callable[]): HomeCommand {
  const t = plain(text);
  if (/\b(help|emergency|sos)\b/.test(t)) return { kind: "help" };
  if (isStop(t)) return { kind: "stop" };
  const m = /\b(?:call|phone|ring)\b(.*)$/.exec(t);
  const said = (m?.[1] ?? "").replace(/\b(my|to|please|now|the)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!said) return { kind: "unknown" };
  let best: { id: string; len: number; tie: boolean } | null = null;
  for (const p of people) {
    for (const n of p.names.map(plain)) {
      if (n.length < 3) continue;
      // The whole name ("call family member"), the name and a word after it ("call guardian back"), or its first
      // words ("call family"). "Respite caregiver" isn't "Caregiver": a word before the name doesn't fit.
      const fits = said === n || said.startsWith(`${n} `) || n.startsWith(`${said} `);
      if (!fits) continue;
      const len = Math.min(n.length, said.length);
      if (!best || len > best.len) best = { id: p.id, len, tie: false };
      else if (len === best.len && best.id !== p.id) best.tie = true;
    }
  }
  return best && !best.tie ? { kind: "call", id: best.id } : { kind: "unknown" };
}

/** CC-137 AC2: seconds before the call opens, so she can still stop it. */
export const CALL_COUNTDOWN_S = 3;
/** How many times the countdown starts listening for "Stop" again after hearing something else. */
const STOP_TRIES = 3;

/**
 * CC-137 AC2: counts down, then calls `onCall`, unless `stop()` is called first (her Stop button) or, with `listen`,
 * she says "Stop". What she says is only checked for "Stop" and never kept. `cancel()` ends it quietly (the screen
 * went away), calling neither.
 */
export function callCountdown(o: { seconds?: number; listen: boolean; onTick: (left: number) => void; onCall: () => void; onStop: () => void }) {
  let left = o.seconds ?? CALL_COUNTDOWN_S;
  let done = false;
  let tries = 0;
  let ear: { stop: () => void } | null = null;
  const end = () => {
    if (done) return false;
    done = true;
    clearInterval(timer);
    const e = ear;
    ear = null;
    e?.stop();
    return true;
  };
  const stop = () => { if (end()) o.onStop(); };
  const hear = () => {
    if (done || !o.listen || tries >= STOP_TRIES || typeof window === "undefined" || !ctor()) return;
    tries += 1;
    const l = listenOnce();
    ear = l;
    l.result.then((said) => { if (!done) { if (isStop(said)) stop(); else hear(); } }, () => { if (!done) hear(); });
  };
  const timer = setInterval(() => {
    left -= 1;
    if (left > 0) o.onTick(left);
    else if (end()) o.onCall();
  }, 1000);
  o.onTick(left);
  hear();
  return { stop, cancel: () => { end(); } };
}


/**
 * Sprint 55, CC-448: the reading voices this device has, by name. Only the browser's own speechSynthesis voices: no
 * outside service, and nothing is sent anywhere. English voices first. Empty while the browser is still loading them.
 */
export function deviceVoices(): { name: string; lang: string }[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof window.speechSynthesis.getVoices !== "function") return [];
  const all = window.speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang }));
  const seen = new Set<string>();
  return all
    .filter((v) => (seen.has(v.name) ? false : (seen.add(v.name), true)))
    .sort((a, b) => Number(!b.lang.startsWith("en")) - Number(!a.lang.startsWith("en")) || a.name.localeCompare(b.name));
}
