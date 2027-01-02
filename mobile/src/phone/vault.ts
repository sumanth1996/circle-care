// Sprint 72, CC-804: the circle stays encrypted on this phone. Same design as the website's src/lib/secureStorage.ts:
// AES-256-GCM, a new random start value for each save, one file, and a wrong key or a changed file shows nothing at all.
// The key lives in the iPhone's Keychain, can be used only while the phone is unlocked, and never leaves this phone, so a
// copy of the file (a backup, a cable) can't be read anywhere else. Nothing here writes to a log, and every error has a
// fixed message with nothing from the circle in it.
import { AESEncryptionKey, AESKeySize, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import type { State } from "@shared/data/types";
import { seed, STATE_VERSION } from "@shared/data/demo";

const KEY = "circle-care-key";
const KEYCHAIN: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const FILE = "circle.bin";
const TEMP = "circle.new";

const file = () => new File(Paths.document, FILE);
const temp = () => new File(Paths.document, TEMP);

/** The key while the circle is open, or being made. One promise for everyone, so two saves at once never make two keys.
 *  Dropped when the circle locks. */
let inUse: Promise<AESEncryptionKey> | null = null;

async function savedKey(): Promise<AESEncryptionKey | null> {
  const hex = await SecureStore.getItemAsync(KEY, KEYCHAIN);
  return hex ? AESEncryptionKey.import(hex, "hex") : null;
}

async function savedOrNewKey(): Promise<AESEncryptionKey> {
  const saved = await savedKey();
  if (saved) return saved;
  const made = await AESEncryptionKey.generate(AESKeySize.AES256);
  await SecureStore.setItemAsync(KEY, await made.encoded("hex"), KEYCHAIN);
  return made;
}

function key(): Promise<AESEncryptionKey> {
  if (!inUse) {
    const mine = (inUse = savedOrNewKey());
    // A failure isn't kept: the next save tries again.
    mine.catch(() => { if (inUse === mine) inUse = null; });
  }
  return inUse;
}

const remove = (f: File) => { if (f.exists) f.delete(); };

export type Opened =
  /** The circle as it was left. */
  | { kind: "open"; state: State }
  /** Nothing was saved yet, so the demo starts on its first day. */
  | { kind: "fresh"; state: State }
  /** There is a saved circle, but its key is gone or it was changed. Nothing of it is shown. */
  | { kind: "unreadable" };

/** Opens the saved circle. Call it only after the person unlocked the app (CC-99). */
export async function open(): Promise<Opened> {
  try {
    // A save that was cut off after the old file went is finished here. One cut off before that is thrown away.
    if (temp().exists) {
      if (file().exists) remove(temp());
      else temp().moveSync(file());
    }
    if (!file().exists) {
      // iPhone Keychain entries can outlive a deleted app, so the first run never reuses an old key.
      await forgetKey();
      return { kind: "fresh", state: seed() };
    }
    const k = await savedKey();
    if (!k) return { kind: "unreadable" };
    const plain = await aesDecryptAsync(AESSealedData.fromCombined(file().bytesSync()), k);
    const state = JSON.parse(new TextDecoder().decode(plain)) as State;
    inUse = Promise.resolve(k);
    // As on the website: a circle saved by an older version of the demo starts over.
    return state?.version === STATE_VERSION ? { kind: "open", state } : { kind: "fresh", state: seed() };
  } catch {
    return { kind: "unreadable" };
  }
}

/** Turns the circle into what is saved. */
export async function encrypt(state: State): Promise<string> {
  const sealed = await aesEncryptAsync(new TextEncoder().encode(JSON.stringify(state)), await key());
  return sealed.combined("base64");
}

/** Saves it: first beside the old file, then in its place, so a save that fails leaves the last good one. */
export function write(encoded: string) {
  const next = temp();
  try {
    next.writeSync(encoded, { encoding: "base64" });
    next.moveSync(file(), { overwrite: true });
  } catch {
    throw new Error("The circle wasn't saved on this phone.");
  }
}

async function forgetKey() {
  // A key still being made is finished first, so it can't arrive in the Keychain after the erase.
  await inUse?.catch(() => {});
  inUse = null;
  await SecureStore.deleteItemAsync(KEY, KEYCHAIN);
}

/** Erase from this phone: the file and its key. Without the key, any copy of the file stays unreadable for good. */
export async function erase() {
  await forgetKey();
  remove(temp());
  remove(file());
}

/** The circle is locked again: the key leaves memory and is read from the Keychain at the next unlock. */
export function close() {
  inUse = null;
}
