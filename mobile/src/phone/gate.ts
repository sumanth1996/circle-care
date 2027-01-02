// CC-99: nothing of the circle is read, or even in memory, until the iPhone says the right person is holding it. The
// circle locks again after 5 minutes away: its screens go, its key goes, and the next unlock reads the file afresh.
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { State } from "@shared/data/types";
import { clock } from "@shared/data/selectors";
import { ymd } from "@shared/lib/time";
import { forgetCircle } from "@shared/data/store";
import { uncover } from "../../modules/circle-care-phone/src";
import * as vault from "./vault";
import { hasPasscode, unlock } from "./unlock";
import { dropNotesBefore, keepUnlockNote, lastDay } from "./notes";

export const RELOCK_MIN = 5;
const startedAt = new Date().toISOString();

export type Gate =
  /** The splash is still up while the app looks at whether it was used today. */
  | { at: "starting" }
  /** Just opened: the ring draws itself, then the lock screen settles around it. */
  | { at: "intro" }
  | { at: "locked" }
  | { at: "asking" }
  | { at: "no-passcode" }
  | { at: "unreadable" }
  /** `pick` is true on the first opening of a day, when the app asks whose day to show. */
  | { at: "open"; state: State; pick: boolean };

/** Whether being away from `left` until `now` locks the app. A clock set back counts as away too long. */
export const awayTooLong = (left: number, now: number) => now < left || now - left >= RELOCK_MIN * 60_000;

export function useGate() {
  const [gate, setGate] = useState<Gate>({ at: "starting" });
  const now = useRef(gate);
  now.current = gate;
  const left = useRef<number | null>(null);

  // The ring draws itself on the first opening of a day. Later the same day the app goes straight to the lock screen.
  useEffect(() => {
    lastDay().then((day) => setGate((g) => (g.at === "starting" ? { at: day === ymd(new Date()) ? "locked" : "intro" } : g)));
  }, []);

  const openCircle = useCallback(async () => {
    const o = await vault.open();
    if (o.kind === "unreadable") return setGate({ at: "unreadable" });
    // Keychain notes can outlive a deleted app, like its key. A new circle doesn't take over an old one's.
    if (o.kind === "fresh") await dropNotesBefore(startedAt);
    const usedToday = (await lastDay()) === ymd(clock(o.state));
    setGate({ at: "open", state: o.state, pick: !usedToday });
  }, []);

  /** Asks the iPhone. Runs when the lock screen settles, when the app comes back locked, and from the Unlock button. */
  const ask = useCallback(async () => {
    if (now.current.at === "open" || now.current.at === "asking") return;
    now.current = { at: "asking" };
    setGate({ at: "asking" });
    const u = await unlock();
    if (u.ok) {
      if (u.note) await keepUnlockNote({ at: new Date().toISOString(), how: u.note });
      await openCircle();
    } else if (u.why === "no-passcode") setGate({ at: "no-passcode" });
    else {
      if (u.why === "failed") await keepUnlockNote({ at: new Date().toISOString(), how: u.note });
      setGate({ at: "locked" });
    }
  }, [openCircle]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") left.current ??= Date.now();
      if (s !== "active") return;
      const since = left.current;
      left.current = null;
      if (now.current.at === "no-passcode") hasPasscode().then((has) => { if (has) ask(); }).catch(() => {});
      else if ((now.current.at === "open" || now.current.at === "unreadable") && since !== null && awayTooLong(since, Date.now())) {
        // The lock screen asks once it is in place, as it does when the app opens, and only then does the cover go.
        vault.close();
        forgetCircle();
        setGate({ at: "locked" });
        return;
      } else if (now.current.at === "locked" && since !== null) ask();
      uncover();
    });
    return () => sub.remove();
  }, [ask]);

  /** The saved circle can't be read: erase what is there and start the demo fresh. Trying again goes through `ask`. */
  const startFresh = useCallback(async () => {
    await vault.erase().catch(() => {});
    await openCircle();
  }, [openCircle]);

  return { gate, ask, startFresh };
}
