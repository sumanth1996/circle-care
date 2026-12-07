// Sprint 42, CC-338: one icon family and one avatar style. Pure helpers, so the colours can be checked for contrast in
// unit tests (src/__tests__/sprint42-lists.test.ts) without a browser.
import type { Member } from "../data/types";

/** The colour tokens in src/styles.css (:root), as hex. The unit tests fail if these drift from the stylesheet. */
export const TOKEN_HEX: Record<string, string> = {
  "--elder": "#b84f00",
  "--care": "#127a8c",
  "--guard": "#5e5ce6",
  "--blue": "#0066cc",
  "--green": "#1e7f36",
  "--red": "#d70015",
  "--muted": "#636366",
  "--faint": "#6e6e73",
  "--ink": "#1d1d1f",
  "--ink-2": "#424245",
};

/** Each role's colour, text-safe on white. A Family member uses the action blue. */
export const ROLE_TONE: Record<Member["role"], string> = {
  elder: "var(--elder)",
  pro: "var(--care)",
  guardian: "var(--guard)",
  family: "var(--blue)",
};

/** How much of the role colour goes into an avatar's background, in percent. At 6% the initials keep 4.5:1. */
export const AVATAR_TINT = 6;
/** How much of the colour goes into an icon tile's background, in percent. The line icon keeps at least 3:1 on it. */
export const TILE_TINT = 10;

type Rgb = [number, number, number];

/** Reads "#rgb", "#rrggbb" or "var(--token)" (a token listed in TOKEN_HEX). Anything else gives null. */
export function rgbOf(color: string): Rgb | null {
  const v = color.trim().match(/^var\((--[\w-]+)\)$/);
  const hex = (v ? TOKEN_HEX[v[1]] : color.trim()) ?? "";
  const m = hex.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

export const hexOf = (rgb: Rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

/** WCAG 2.1 relative luminance. */
export function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two colours. */
export function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `pct` percent of `rgb` mixed into `base`, the way CSS `color-mix(in srgb, c pct%, base)` does it. */
export const mix = (rgb: Rgb, pct: number, base: Rgb = [255, 255, 255]): Rgb =>
  rgb.map((c, i) => (c * pct) / 100 + base[i] * (1 - pct / 100)) as Rgb;

/**
 * The colour an icon tile draws its line icon in. Token colours are text-safe, so they keep at least 3:1 on their own
 * light tint and are used as they are. A lighter colour (an orange such as #eb6834) is darkened toward ink, a little at
 * a time, until the icon reaches 3:1 on the tile (WCAG 1.4.11, non-text contrast).
 */
export function tileInk(color: string): string {
  const rgb = rgbOf(color);
  if (!rgb) return color;
  const bg = mix(rgb, TILE_TINT);
  if (contrast(rgb, bg) >= 3) return color;
  const ink = rgbOf("var(--ink)")!;
  for (let k = 5; k <= 100; k += 5) {
    const darker = mix(ink, k, rgb);
    if (contrast(darker, bg) >= 3) return hexOf(darker);
  }
  return "var(--ink)";
}

/** "Legal guardian" gives "LG", "Elder" gives "E". At most two letters, always capitals. */
export function initialsOf(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}
