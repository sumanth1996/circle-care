// Opens the whole app, as app/ has it, on the pretend iPhone.
import { AppState } from "react-native";
import { renderRouter, screen as shown, act, fireEvent, testRouter } from "expo-router/testing-library";
import { seed } from "@shared/data/demo";
import type { State } from "@shared/data/types";
import * as vault from "../src/phone/vault";
import { phone } from "./phone";

type Listener = (s: string) => void;
const listeners = new Set<Listener>();
/** The phone sends the app to the background, or brings it back. */
export async function phoneSays(s: "active" | "inactive" | "background") {
  await act(async () => { listeners.forEach((fn) => fn(s)); await settle(); });
}
export function listenToPhone() {
  listeners.clear();
  jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: Listener) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; }) as never);
}

/** Lets promises finish and, with fake timers, moves the clock on. */
export async function settle(ms = 0) {
  for (let i = 0; i < 12; i++) await Promise.resolve();
  if (ms) jest.advanceTimersByTime(ms);
  for (let i = 0; i < 12; i++) await Promise.resolve();
}
export const wait = (ms: number) => act(async () => { for (let t = 0; t < ms; t += 250) await settle(250); });

/** Saves a circle on the phone before the app opens. `usedToday` skips the day's first questions. */
export async function saved(change: (s: State) => void, usedToday = true) {
  vault.close();
  const s = seed();
  change(s);
  vault.write(await vault.encrypt(s));
  vault.close();
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (usedToday) phone.keychain.set("circle-care-notes", { value: JSON.stringify({ unlocks: [], lastDay: day }), accessible: "" });
}

let router: { getPathname(): string } | null = null;
/** Opens the app and lets `ms` go by: by default long enough for the intro and the unlock. */
export async function openApp(initialUrl = "/", ms = 2500) {
  const r = await renderRouter("./app", { initialUrl });
  router = r;
  await wait(ms);
  return r;
}

export const during = (fn: () => unknown) => act(async () => { fn(); await settle(50); });
type Found = ReturnType<typeof shown.getByTestId>;
/** Presses a button, found by its test id or given. */
export const press = async (what: string | Found) => { await fireEvent.press(typeof what === "string" ? shown.getByTestId(what) : what); await wait(50); };

/** What is on the screen now, and a few ways around the app. */
export const screen = new Proxy({} as typeof shown & { go(to: string): Promise<void>; at(): string; type(id: string, text: string): Promise<void> }, {
  get(_, name) {
    if (name === "go") return async (to: string) => { await testRouter.navigate(to); await wait(50); };
    if (name === "at") return () => router!.getPathname();
    if (name === "type") return async (id: string, text: string) => { await fireEvent.changeText(shown.getByTestId(id), text); };
    return (shown as never)[name];
  },
});
