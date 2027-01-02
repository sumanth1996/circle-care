// CC-805, CC-99: opening the app. The ring draws itself, closes with its glow and moves up; the lock screen builds
// around it. Nothing here is about the circle.
import { useEffect, useRef, useState } from "react";
import { ScrollView, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { uncover } from "../../modules/circle-care-phone/src";
import type { Gate } from "../phone/gate";
import { Button, DemoLabel, Row, Stack, T } from "../ui/parts";
import { INTRO_MS, Logo } from "../ui/ring";
import { useTheme } from "../ui/tokens";

const LOGO = 150;
const INTRO_TOTAL = INTRO_MS.draw + INTRO_MS.glow + INTRO_MS.move;

const WORDS = {
  locked: { title: "Circle Care is locked", body: "Nothing about the circle shows until you unlock." },
  "no-passcode": { title: "This phone needs a passcode", body: "Circle Care opens only on a phone with a passcode, so that nobody else can read the circle. Set one in Settings, Face ID & Passcode, then come back." },
  unreadable: { title: "The saved circle can't be read", body: "It was changed, or its key is no longer on this phone. Nothing of it is shown. You can try again, or start a fresh demo." },
} as const;

export function LockScreen({ gate, onSettled, onUnlock, onFresh }: { gate: Gate; onSettled: () => void; onUnlock: () => void; onFresh: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const still = useReducedMotion();
  // Decided once, when the app opens: the long intro shows only then, and never with Reduce Motion on.
  const [intro] = useState(gate.at === "intro" && !still);
  const top = insets.top + 72;
  const drop = Math.max(0, height / 2 - top - LOGO / 2);
  const y = useSharedValue(intro ? drop : 0);
  const [settled, setSettled] = useState(!intro);
  const told = useRef(false);
  const settledNow = useRef(onSettled);
  settledNow.current = onSettled;

  useEffect(() => {
    if (!intro) return;
    y.value = withDelay(INTRO_MS.draw + INTRO_MS.glow, withTiming(0, { duration: INTRO_MS.move, easing: Easing.inOut(Easing.cubic) }));
    const t = setTimeout(() => setSettled(true), INTRO_TOTAL);
    return () => clearTimeout(t);
  }, [intro, y]);
  // The circle's screens are gone by now, so the cover that came down over them can go too.
  useEffect(uncover, [gate.at]);
  // The iPhone is asked once the screen has settled, and only when this is the first time.
  useEffect(() => {
    if (!settled || told.current) return;
    told.current = true;
    settledNow.current();
  }, [settled]);

  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const words = gate.at === "no-passcode" || gate.at === "unreadable" ? WORDS[gate.at] : WORDS.locked;
  return (
    <ScrollView testID="lock-screen" style={{ backgroundColor: c.canvas }} alwaysBounceVertical={false} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}>
      <Row style={{ justifyContent: "flex-end", minHeight: 40 }}><DemoLabel /></Row>
      <Animated.View style={[{ alignItems: "center", marginTop: 16 }, move]}><Logo size={LOGO} draws={intro} /></Animated.View>
      {settled && (
        <Animated.View entering={still ? undefined : FadeIn.duration(250)} style={{ flexGrow: 1, justifyContent: "space-between", paddingTop: 24, gap: 32 }}>
          <Stack gap={8}>
            <T kind="title" center accessibilityRole="header">{words.title}</T>
            <T color="muted" center>{words.body}</T>
          </Stack>
          {gate.at === "unreadable" ? (
            <Stack>
              <Button big title="Try again" onPress={onUnlock} />
              <Button look="plain" title="Start a fresh demo" hint="Erases the saved circle from this phone" onPress={onFresh} />
            </Stack>
          ) : gate.at === "no-passcode" ? null : (
            <Button big title="Unlock" hint="Uses Face ID or your phone's passcode" disabled={gate.at === "asking"} onPress={onUnlock} testID="unlock" />
          )}
        </Animated.View>
      )}
    </ScrollView>
  );
}
