// CC-803: the website's colours (src/styles.css and src/dark.css) as the app's tokens, light and dark. A test reads both
// style sheets and fails when one of these no longer matches.
import { useColorScheme } from "react-native";
import type { Persona } from "@shared/data/types";

const light = {
  canvas: "#fbfbfd", paper: "#ffffff", mist: "#f5f5f7", line: "#e8e8ed",
  ink: "#1d1d1f", "ink-2": "#424245", muted: "#636366", faint: "#6e6e73",
  blue: "#0066cc", "blue-soft": "#e8f1fd",
  elder: "#b84f00", "elder-soft": "#fff4e5",
  care: "#127a8c", "care-soft": "#e6f6f9",
  guard: "#5e5ce6", "guard-soft": "#efeffd",
  green: "#1e7f36", "green-soft": "#e9f8ed",
  "yellow-soft": "#fff8e1",
  red: "#d70015", "red-soft": "#ffeceb",
  "ring-track": "#ececf0",
};
export type Token = keyof typeof light;
const dark: Record<Token, string> = {
  canvas: "#000000", paper: "#1c1c1e", mist: "#2c2c2e", line: "#38383a",
  ink: "#f5f5f7", "ink-2": "#d1d1d6", muted: "#a1a1a6", faint: "#98989d",
  blue: "#4da3ff", "blue-soft": "#0f2a47",
  elder: "#ff9f45", "elder-soft": "#3a2410",
  care: "#4cc6d9", "care-soft": "#0e2f35",
  guard: "#a3a1ff", "guard-soft": "#26254a",
  green: "#30d158", "green-soft": "#0f2e19",
  "yellow-soft": "#3a3010",
  red: "#ff6961", "red-soft": "#3d1414",
  "ring-track": "#3a3a3c",
};
export const themes = { light, dark };

/** Words on a filled button: white on the light theme's deep colours, near black on the dark theme's bright ones. */
export const onFill = { light: "#ffffff", dark: "#1c1c1e" };

export type Theme = { dark: boolean; c: Record<Token, string>; onFill: string };
export function useTheme(): Theme {
  const dark = useColorScheme() === "dark";
  return { dark, c: dark ? themes.dark : themes.light, onFill: dark ? onFill.dark : onFill.light };
}

/** The shared rules name a colour as the website writes it, "var(--red)". */
export function fromCss(c: Record<Token, string>, css: string): string {
  const name = /^var\(--([\w-]+)\)$/.exec(css)?.[1];
  return name && name in c ? c[name as Token] : css.startsWith("#") ? css : c.ink;
}

/** Each person's own colour, the same as on the website. Family member has the website's blue. */
export const ROLE: Record<Persona, { fill: Token; soft: Token }> = {
  elder: { fill: "elder", soft: "elder-soft" },
  guardian: { fill: "guard", soft: "guard-soft" },
  caregiver: { fill: "care", soft: "care-soft" },
  family: { fill: "blue", soft: "blue-soft" },
};

export const RADIUS = { card: 28, tile: 18, small: 12 };
