// CC-803: the small set of parts every screen shares. Sizes follow the phone's text size (Dynamic Type), every button is
// at least 44 points tall, and a card or bar made of glass turns solid when the phone asks for less transparency.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextProps, type ViewProps, type ViewStyle } from "react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { SymbolView } from "expo-symbols";
import type { SFSymbol } from "sf-symbols-typescript";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RADIUS, useTheme, type Token } from "./tokens";

/* ---------- the phone's own settings ---------- */

type Setting = "reduceMotion" | "reduceTransparency";
function usePhoneSetting(name: Setting) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    (name === "reduceMotion" ? AccessibilityInfo.isReduceMotionEnabled() : AccessibilityInfo.isReduceTransparencyEnabled()).then(setOn).catch(() => {});
    const sub = AccessibilityInfo.addEventListener(name === "reduceMotion" ? "reduceMotionChanged" : "reduceTransparencyChanged", setOn);
    return () => sub.remove();
  }, [name]);
  return on;
}
export const useReduceTransparency = () => usePhoneSetting("reduceTransparency");

/** True from the text size where a row of two things no longer fits side by side. */
export const useLargeText = () => useWindowDimensions().fontScale >= 1.5;

/* ---------- text ---------- */

const TYPE = {
  hero: { fontSize: 34, lineHeight: 41, fontWeight: "700", letterSpacing: -0.6, ramp: "largeTitle" },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700", letterSpacing: -0.5, ramp: "title1" },
  heading: { fontSize: 20, lineHeight: 25, fontWeight: "600", letterSpacing: -0.2, ramp: "title3" },
  lead: { fontSize: 20, lineHeight: 27, fontWeight: "400", letterSpacing: 0, ramp: "title3" },
  strong: { fontSize: 17, lineHeight: 22, fontWeight: "600", letterSpacing: -0.2, ramp: "headline" },
  body: { fontSize: 17, lineHeight: 23, fontWeight: "400", letterSpacing: -0.2, ramp: "body" },
  small: { fontSize: 15, lineHeight: 20, fontWeight: "400", letterSpacing: -0.1, ramp: "subheadline" },
  tiny: { fontSize: 13, lineHeight: 18, fontWeight: "500", letterSpacing: 0, ramp: "footnote" },
} as const;

export type TProps = TextProps & { kind?: keyof typeof TYPE; color?: Token; center?: boolean };
export function T({ kind = "body", color = "ink", center, style, ...rest }: TProps) {
  const { c } = useTheme();
  const { ramp, ...type } = TYPE[kind];
  return <Text dynamicTypeRamp={ramp} {...rest} style={[type, { color: c[color] }, center && { textAlign: "center" }, style]} />;
}
/** A heading VoiceOver can jump to. */
export const Heading = (p: TProps) => <T kind="heading" accessibilityRole="header" {...p} />;

/* ---------- surfaces ---------- */

export type SurfaceProps = ViewProps & { glass?: boolean; radius?: number; pad?: number };
/** A card: Apple's own glass on iOS 26 and later, and otherwise a plain solid card that reads just as well. */
export function Card({ glass = false, radius = RADIUS.card, pad = 20, style, children, ...rest }: SurfaceProps) {
  const { c, dark } = useTheme();
  const solid = useReduceTransparency();
  const box: StyleProp<ViewStyle> = [{ borderRadius: radius, padding: pad }, style];
  if (glass && !solid && isLiquidGlassAvailable()) return <GlassView glassEffectStyle="regular" {...rest} style={box}>{children}</GlassView>;
  return <View {...rest} style={[{ backgroundColor: c.paper, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }, !dark && styles.lift, box]}>{children}</View>;
}

export const Row = ({ gap = 12, style, ...rest }: ViewProps & { gap?: number }) => <View {...rest} style={[{ flexDirection: "row", alignItems: "center", gap }, style]} />;
export const Stack = ({ gap = 12, style, ...rest }: ViewProps & { gap?: number }) => <View {...rest} style={[{ gap }, style]} />;

/* ---------- small things ---------- */

/** An Apple symbol. Hidden from VoiceOver, because the words beside it say what it means. */
export function Icon({ name, size = 22, color = "ink", tint }: { name: SFSymbol; size?: number; color?: Token; tint?: string }) {
  const { c } = useTheme();
  const scale = Math.min(useWindowDimensions().fontScale, 1.6);
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SymbolView name={name} size={size * scale} tintColor={tint ?? c[color]} weight="semibold" />
    </View>
  );
}

export function IconTile({ name, tint, size = 44 }: { name: SFSymbol; tint: string; size?: number }) {
  const { c } = useTheme();
  return <View style={{ minWidth: size, minHeight: size, borderRadius: RADIUS.small, alignItems: "center", justifyContent: "center", backgroundColor: c.mist }}><Icon name={name} tint={tint} /></View>;
}

/** A word in a soft pill: a dose's state, a time. The word carries the meaning; the colour only helps. */
export function Badge({ children, tone = "blue", soft = "blue-soft", icon }: { children: ReactNode; tone?: Token; soft?: Token; icon?: SFSymbol }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", backgroundColor: c[soft], borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
      {icon && <Icon name={icon} size={13} color={tone} />}
      <T kind="tiny" color={tone} style={{ fontWeight: "600", flexShrink: 1 }}>{children}</T>
    </View>
  );
}

/** CC-805 AC7: on every screen. */
export const DemoLabel = () => <Badge tone="ink-2" soft="mist">Demo data</Badge>;

export function Avatar({ letter, fill, size = 48 }: { letter: string; fill: Token; size?: number }) {
  const { c, onFill } = useTheme();
  return (
    <View accessible={false} accessibilityElementsHidden style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c[fill], alignItems: "center", justifyContent: "center" }}>
      <T kind="strong" allowFontScaling={false} style={{ color: onFill, fontSize: size * 0.42, lineHeight: size * 0.52 }}>{letter}</T>
    </View>
  );
}

/* ---------- buttons ---------- */

export type ButtonProps = {
  title: string;
  onPress: () => void;
  /** Filled with a colour, soft grey, or words alone. */
  look?: "fill" | "soft" | "plain";
  tone?: Token;
  icon?: SFSymbol;
  big?: boolean;
  disabled?: boolean;
  /** Read by VoiceOver instead of the title, when the title alone isn't enough ("Check in: Lisinopril not confirmed"). */
  label?: string;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};
export function Button({ title, onPress, look = "fill", tone = "blue", icon, big, disabled, label, hint, style, testID }: ButtonProps) {
  const { c, onFill } = useTheme();
  const ink = look === "fill" ? onFill : look === "soft" ? c.ink : c[tone];
  return (
    <Pressable
      testID={testID} accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled }}
      disabled={disabled} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [
        styles.button, { minHeight: big ? 64 : 48, paddingVertical: big ? 14 : 10, borderRadius: big ? 32 : 24 },
        look === "fill" && { backgroundColor: c[tone] }, look === "soft" && { backgroundColor: c.mist },
        pressed && { opacity: 0.75 }, disabled && { opacity: 0.5 }, style,
      ]}
    >
      {icon && <Icon name={icon} size={big ? 22 : 18} tint={ink} />}
      <T kind={big ? "heading" : "strong"} center style={{ color: ink, flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}

/** A row that opens something. */
export function LinkRow({ title, sub, icon, tint, onPress, last, trailing = "chevron.right", danger, hint }: { title: string; sub?: string; icon?: SFSymbol; tint?: string; onPress: () => void; last?: boolean; trailing?: SFSymbol; danger?: boolean; hint?: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={sub ? `${title}. ${sub}` : title} accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [styles.row, { borderColor: c.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }, pressed && { opacity: 0.6 }]}>
      {icon && <Icon name={icon} size={20} tint={tint ?? (danger ? c.red : c.muted)} />}
      <View style={{ flex: 1, gap: 2 }}>
        <T color={danger ? "red" : "ink"}>{title}</T>
        {sub && <T kind="small" color="muted">{sub}</T>}
      </View>
      <Icon name={trailing} size={14} color="faint" />
    </Pressable>
  );
}

/* ---------- toast ---------- */

const ToastCtx = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

/** One line that confirms what just happened. VoiceOver says it too. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const show = useCallback((t: string) => {
    if (timer.current) clearTimeout(timer.current);
    setText(t);
    AccessibilityInfo.announceForAccessibility(t);
    // Long enough to read: at least 4 seconds, more for a longer line.
    timer.current = setTimeout(() => setText(null), Math.max(4000, t.length * 70));
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <ToastCtx.Provider value={useMemo(() => show, [show])}>
      {children}
      {text && (
        <View pointerEvents="none" style={[styles.toast, { bottom: insets.bottom + 72 }]}>
          <View testID="toast" style={{ backgroundColor: c.ink, borderRadius: 22, paddingHorizontal: 20, paddingVertical: 13 }}><T kind="small" center style={{ color: c.canvas, fontWeight: "600" }}>{text}</T></View>
        </View>
      )}
    </ToastCtx.Provider>
  );
}

const styles = StyleSheet.create({
  lift: { shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52, paddingVertical: 12 },
  toast: { position: "absolute", left: 20, right: 20, alignItems: "center" },
});
