// A still stand-in for the animation library: values jump to where they were going, so a test sees the finished screen.
import { useRef } from "react";
import { View } from "react-native";

export const motion = { reduced: false };
const id = <T>(x: T) => x;
const ease = () => id;
const Animated = { View, createAnimatedComponent: id };
export default Animated;
export const createAnimatedComponent = id;
export const useReducedMotion = () => motion.reduced;
export const useSharedValue = <T>(value: T) => useRef({ value }).current;
export const useAnimatedProps = <T>(fn: () => T) => fn();
export const useAnimatedStyle = <T>(fn: () => T) => fn();
export const withTiming = id;
export const withDelay = <T>(_ms: number, v: T) => v;
export const Easing = { out: ease, inOut: ease, cubic: id };
export const FadeIn = { duration: () => undefined };
