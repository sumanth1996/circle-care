// A few words the app must remember while the circle is locked: how it was unlocked (CC-99) and the day it was last used
// (CC-805). Kept in the Keychain beside the key. No name, medicine or anything about the circle goes in here.
import * as SecureStore from "expo-secure-store";
import type { UnlockNote } from "@shared/data/phoneApp";

const NAME = "circle-care-notes";
const KEYCHAIN: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const MAX = 50;

type Notes = { unlocks: UnlockNote[]; lastDay?: string };

async function read(): Promise<Notes> {
  try {
    const n = JSON.parse((await SecureStore.getItemAsync(NAME, KEYCHAIN)) ?? "{}") as Partial<Notes>;
    return { unlocks: n.unlocks ?? [], lastDay: n.lastDay };
  } catch {
    return { unlocks: [] };
  }
}

/** One change at a time, so two quick ones never lose each other. */
let last: Promise<unknown> = Promise.resolve();
function change<T>(fn: (n: Notes) => T): Promise<T> {
  const next = last.then(async () => {
    const n = await read();
    const out = fn(n);
    await SecureStore.setItemAsync(NAME, JSON.stringify(n), KEYCHAIN);
    return out;
  });
  last = next.catch(() => {});
  return next;
}

export const keepUnlockNote = (note: UnlockNote) => change((n) => { n.unlocks = [...n.unlocks, note].slice(-MAX); }).catch(() => {});
/** Takes the notes out, to be written to the activity record now that the circle is open. */
export const takeUnlockNotes = () => change((n) => n.unlocks.splice(0)).catch((): UnlockNote[] => []);

export const lastDay = async () => { await last; return (await read()).lastDay; };
export const keepLastDay = (day: string) => change((n) => { n.lastDay = day; }).catch(() => {});

/** Forgets what an earlier install of the app left behind. */
export const dropNotesBefore = (at: string) => change((n) => { n.unlocks = n.unlocks.filter((u) => u.at >= at); n.lastDay = undefined; }).catch(() => {});

export async function clearNotes() {
  await last;
  await SecureStore.deleteItemAsync(NAME, KEYCHAIN);
}
