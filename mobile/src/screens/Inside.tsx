// Everything behind the lock. It exists only while the circle is open (CC-99).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRootNavigationState, useRouter } from "expo-router";
import { useStore } from "@shared/data/store";
import type { Persona } from "@shared/data/types";
import { todayOf } from "@shared/data/selectors";
import { duplicateWords } from "@shared/data/saferDoses";
import { keepLastDay, takeUnlockNotes } from "../phone/notes";
import { planKey, putAwayReminders, syncReminders } from "../phone/reminders";
import { onTarget, peekTarget, takeTarget } from "../phone/target";
import { DemoLabel, Row, Stack, T, useToast } from "../ui/parts";
import { Logo } from "../ui/ring";
import { useTheme } from "../ui/tokens";
import { People } from "./Picker";

/** `pick`: the first opening of a day asks whose day to show. A tapped reminder already says whose: Elder's. */
export function Inside({ pick, children }: { pick: boolean; children: ReactNode }) {
  const { state, actions } = useStore();
  const [picking, setPicking] = useState(() => pick && !(peekTarget()?.screen === "dose" && state.persona === "elder"));
  const choose = (p: Persona) => { actions.setPersona(p); setPicking(false); };

  // How the app was unlocked while the circle was still locked goes into the activity record now.
  useEffect(() => { takeUnlockNotes().then((notes) => { if (notes.length) actions.noteUnlocks(notes); }); }, [actions]);
  // Coming back to the app brings every screen up to the minute (CC-807 AC6).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") actions.catchUp(); });
    return () => sub.remove();
  }, [actions]);

  const home = !!state.persona && !picking;
  const today = todayOf(state);
  useEffect(() => { if (home) keepLastDay(today); }, [home, today]);

  return (
    <>
      <KeepReminders />
      <AlreadyRecorded />
      {home ? <>{children}<GoToTarget /></> : <PickScreen onPick={choose} />}
    </>
  );
}

function PickScreen({ onPick }: { onPick: (p: Persona) => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView testID="picker" style={{ backgroundColor: c.canvas }} contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, paddingHorizontal: 24, gap: 24 }}>
      <Row style={{ justifyContent: "flex-end", minHeight: 40 }}><DemoLabel /></Row>
      <Stack gap={12} style={{ alignItems: "center" }}>
        <Logo size={118} />
        <T kind="title" center accessibilityRole="header">Whose day would you like to see?</T>
        <T color="muted" center>You can switch at any time.</T>
      </Stack>
      <People onPick={onPick} />
    </ScrollView>
  );
}

/** CC-101: the phone's waiting reminders follow the circle, each time it opens and each time something changes. */
function KeepReminders() {
  const { state } = useStore();
  const elder = state.persona === "elder";
  const plan = planKey(state);
  const answered = useMemo(() => state.doses.length, [state.doses.length]);
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    const match = () => { (elder ? syncReminders(latest.current) : putAwayReminders()).catch(() => {}); };
    match();
    // Also each time the app comes back: the week is topped up, and a yes given in the phone's Settings takes effect.
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") match(); });
    return () => sub.remove();
  }, [elder, plan, answered]);
  return null;
}

/** CC-806 AC4: a dose someone already marked isn't recorded twice, and this says who was first. */
function AlreadyRecorded() {
  const { state, me } = useStore();
  const toast = useToast();
  const events = state.doseHistory ?? [];
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!seen.current) { seen.current = new Set(events.map((e) => e.id)); return; }
    for (const e of events) {
      if (seen.current.has(e.id)) continue;
      seen.current.add(e.id);
      if (e.kind === "duplicate" && e.by === me && !e.demo) toast(duplicateWords(state, e));
    }
  }, [events, me, state, toast]);
  return null;
}

/** CC-99 AC7: after the unlock, a tapped reminder or a link lands on the screen it was for. */
function GoToTarget() {
  const { state } = useStore();
  const router = useRouter();
  const ready = !!useRootNavigationState()?.key;
  const waiting = useSyncExternalStore(onTarget, peekTarget);
  useEffect(() => {
    if (!ready || !waiting) return;
    const t = takeTarget();
    // A reminder is Elder's. With Guardian on this phone it only opens the home.
    if (t?.screen === "dose" && state.persona === "elder") router.push({ pathname: "/dose", params: { date: t.date, time: t.time } });
    else if (t?.screen === "medicines" && state.persona === "guardian") router.push("/medicines");
  }, [ready, waiting, router, state.persona]);
  return null;
}
