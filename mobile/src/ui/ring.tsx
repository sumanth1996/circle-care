// CC-803: the day ring and the logo ring, drawn for the phone. Segment lengths come from the website's own ringGeometry,
// so a ring of five parts looks the same in both.
import { useEffect, type ReactNode } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import Svg, { Circle, G } from "react-native-svg";
import { ringGeometry, RING_COLORS } from "@shared/components/ringShape";
import { useTheme } from "./tokens";

const ACircle = Animated.createAnimatedComponent(Circle);
const AG = Animated.createAnimatedComponent(G);

const CLOSE_MS = 700;

/** One part of the day. It sweeps closed when its part is done, and simply appears with Reduce Motion on. */
function Arc({ c, r, width, length, turn, color, closed }: { c: number; r: number; width: number; length: number; turn: number; color: string; closed: boolean }) {
  const still = useReducedMotion();
  const p = useSharedValue(closed ? 1 : 0);
  useEffect(() => { p.value = still ? (closed ? 1 : 0) : withTiming(closed ? 1 : 0, { duration: CLOSE_MS, easing: Easing.out(Easing.cubic) }); }, [closed, still, p]);
  const round = 2 * Math.PI * r;
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - p.value), opacity: p.value > 0.001 ? 1 : 0 }));
  return <ACircle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={[length, round]} transform={`rotate(${turn} ${c} ${c})`} animatedProps={props} />;
}

export type DayRingProps = {
  total: number;
  done: number;
  size?: number;
  stroke?: number;
  /** The sentence VoiceOver reads, such as "4 of 7 parts of your day done". */
  label: string;
  children?: ReactNode;
};

/** The day as a ring that closes. When the last part meets, it glows as on the website. */
export function DayRing({ total, done, size = 168, stroke = 15, label, children }: DayRingProps) {
  const { c, dark } = useTheme();
  const still = useReducedMotion();
  const { n, gap, seg } = ringGeometry(total);
  const whole = total > 0 && done >= total;
  const mid = size / 2;
  // Room around the ring for its glow.
  const r = mid - stroke * 1.25;
  const round = 2 * Math.PI * r;
  const glow = useSharedValue(whole ? 1 : 0);
  useEffect(() => { glow.value = still ? (whole ? 1 : 0) : whole ? withDelay(CLOSE_MS * 0.7, withTiming(1, { duration: 600 })) : withTiming(0, { duration: 200 }); }, [whole, still, glow]);
  const glowProps = useAnimatedProps(() => ({ opacity: glow.value }));
  const parts = Array.from({ length: n }, (_, i) => ({ turn: -90 + gap / 2 + (i * 360) / n, color: RING_COLORS[i % RING_COLORS.length], on: total > 0 && i < done }));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} testID="day-ring" style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle cx={mid} cy={mid} r={r} fill="none" stroke={c["ring-track"]} strokeWidth={stroke} />
        <AG animatedProps={glowProps}>
          {[2.3, 1.7].map((k) => parts.map((p, i) => (
            <Circle key={`${k}-${i}`} cx={mid} cy={mid} r={r} fill="none" stroke={p.color} strokeOpacity={dark ? 0.2 : 0.14} strokeWidth={stroke * k} strokeDasharray={[(seg / 360) * round, round]} transform={`rotate(${p.turn} ${mid} ${mid})`} />
          )))}
        </AG>
        {parts.map((p, i) => <Arc key={i} c={mid} r={r} width={stroke} length={(seg / 360) * round} turn={p.turn} color={p.color} closed={p.on} />)}
      </Svg>
      {children}
    </View>
  );
}

export const INTRO_MS = { draw: 1000, glow: 350, move: 500 };

const LOGO_DOTS = [
  { x: 256, y: 124, color: "#5E5CE6", at: 0 },
  { x: 370, y: 322, color: "#30B0C7", at: 1 / 3 },
  { x: 142, y: 322, color: "#0071E3", at: 2 / 3 },
];

/** The Circle Care logo. With `draws`, its ring draws itself, each person's dot lands as the ring reaches it, and the
 *  closed ring glows once. Measurements are public/icon.svg's. */
export function Logo({ size = 96, draws = false }: { size?: number; draws?: boolean }) {
  const { dark } = useTheme();
  const still = useReducedMotion();
  const moving = draws && !still;
  const p = useSharedValue(moving ? 0 : 1);
  const glow = useSharedValue(moving ? 0 : 0.5);
  useEffect(() => {
    if (!moving) return;
    p.value = withTiming(1, { duration: INTRO_MS.draw, easing: Easing.inOut(Easing.cubic) });
    glow.value = withDelay(INTRO_MS.draw, withTiming(1, { duration: INTRO_MS.glow }));
  }, [moving, p, glow]);
  const round = 2 * Math.PI * 132;
  const ring = useAnimatedProps(() => ({ strokeDashoffset: round * (1 - p.value) }));
  const core = useAnimatedProps(() => ({ r: 58 * Math.min(1, p.value * 2) }));
  const halo = useAnimatedProps(() => ({ opacity: glow.value }));
  return (
    <Svg width={size} height={size} viewBox="80 80 352 352" accessibilityElementsHidden>
      <AG animatedProps={halo}>
        {[64, 44].map((w) => <Circle key={w} cx={256} cy={256} r={132} fill="none" stroke="#8FB2FF" strokeOpacity={dark ? 0.16 : 0.2} strokeWidth={w} />)}
        {[86, 72].map((r) => <Circle key={r} cx={256} cy={256} r={r} fill="#FF9F0A" fillOpacity={0.14} />)}
      </AG>
      <ACircle cx={256} cy={256} r={132} fill="none" stroke="#DCE6FB" strokeWidth={22} strokeLinecap="round" strokeDasharray={[round, round]} transform="rotate(-90 256 256)" animatedProps={ring} />
      <ACircle cx={256} cy={256} fill="#FF9F0A" animatedProps={core} />
      {LOGO_DOTS.map((d) => <LogoDot key={d.color} {...d} p={p} />)}
    </Svg>
  );
}

function LogoDot({ x, y, color, at, p }: { x: number; y: number; color: string; at: number; p: { value: number } }) {
  const props = useAnimatedProps(() => ({ r: 34 * Math.max(0, Math.min(1, (p.value - at) * 6)) }));
  return <ACircle cx={x} cy={y} fill={color} animatedProps={props} />;
}
