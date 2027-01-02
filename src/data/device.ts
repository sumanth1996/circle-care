// Sprint 72, CC-802: what the store needs from the device it runs on. The care rules are the same on the website and in
// the iPhone app; only these few things differ: where the circle is saved, how it is encrypted, and how the store
// hears that it is about to go away. The browser version below is what the website has always done. The phone app gives
// its own version (mobile/src/phone/device.ts) with setDevice() before the store starts.
import type { State } from "./types";
import { cryptoAvailable, deleteFile, deviceKey, encryptForStorage, loadEncrypted, wipeDevice } from "../lib/secureStorage";
import { saveWhenPageGoes } from "./saver";

export const STATE_KEY = "circle-care-demo";

export interface Device {
  /** Gets ready to save, such as loading the key. Not awaited, so a slow device never holds the app up. */
  warmUp(): void;
  /** Turns the circle into what is stored. */
  encode(state: State): Promise<string> | string;
  /** Writes it. Throws when it can't be saved. */
  store(encoded: string): void;
  /** What is stored now, or null when nothing readable is. */
  read(): Promise<State | null>;
  /** Removes the stored circle and its key. */
  wipe(): Promise<void>;
  /** Calls back when the app is being hidden or closed. Returns a function that stops listening. */
  onLeaving(fn: () => void): () => void;
  /** Calls back when another copy on this device saved (a second browser tab). Returns a function that stops listening. */
  onSavedElsewhere(fn: () => void): () => void;
  /** Whether photos can be kept on this device, and how one is deleted. */
  hasFiles(): boolean;
  deleteFile(id: string): Promise<void>;
  /** When the public demo last started fresh, if this device follows one. */
  demoResetAt(): Promise<string | undefined>;
  /** Told how each save went: true when it was written, false when it wasn't. */
  saved(ok: boolean): void;
}

/** CC-380: when the public demo last started fresh, as the server reports it. Undefined anywhere else. */
async function demoResetAt(): Promise<string | undefined> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 1500);
    const r = await fetch("/api/config", { signal: ctl.signal, headers: { accept: "application/json" } });
    clearTimeout(timer);
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return undefined;
    const c = (await r.json()) as { demo?: boolean; demoResetAt?: string };
    return c.demo ? c.demoResetAt : undefined;
  } catch {
    return undefined;
  }
}

export const browserDevice: Device = {
  // Start loading the device key now, so the first save after a change isn't held up by it (CC-195).
  warmUp() { if (cryptoAvailable()) deviceKey().catch(() => {}); },
  encode: (state) => (cryptoAvailable() ? encryptForStorage(state) : JSON.stringify(state)),
  store: (encoded) => localStorage.setItem(STATE_KEY, encoded),
  read: async () => (cryptoAvailable() ? loadEncrypted<State>(STATE_KEY) : (JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as State | null)),
  async wipe() {
    await wipeDevice([STATE_KEY]);
    try {
      const log = JSON.parse(localStorage.getItem("circle-care-deletions") ?? "[]") as string[];
      localStorage.setItem("circle-care-deletions", JSON.stringify([...log, new Date().toISOString()]));
    } catch { /* ignore */ }
  },
  onLeaving: (fn) => saveWhenPageGoes(fn),
  onSavedElsewhere(fn) {
    const onStorage = (e: StorageEvent) => { if (e.key === STATE_KEY && e.newValue) fn(); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  },
  hasFiles: cryptoAvailable,
  deleteFile,
  demoResetAt,
  saved() {},
};

let current: Device = browserDevice;
/** The device the store runs on: the browser, unless the phone app has set its own. */
export const device = () => current;
/** Set once, before the store starts. */
export const setDevice = (d: Device) => { current = d; };
