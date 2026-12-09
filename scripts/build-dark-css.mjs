#!/usr/bin/env node
// Sprint 46, CC-339: dark mode that follows the phone.
//
// Writes src/dark.css from the app's own stylesheets, so dark mode never drifts from the light design:
//
// 1. Every declaration that paints a colour (color, background, border, outline, shadows, fill, stroke, custom
//    properties and the longhands their shorthands reset) is copied, in the same order the app loads its stylesheets,
//    inside `@media screen and (prefers-color-scheme: dark)`. Because every such declaration is copied, and in the same
//    order, the cascade between them works out exactly as it does in light mode; only the colours change.
// 2. The colour tokens on :root take the values from the dark mode token sheet (the mockup's "Dark mode that follows
//    the phone" artboard). Any other colour is mapped by turning its lightness over in OKLab, keeping its hue, so a
//    light tint becomes a dark tint and dark text becomes light text.
// 3. SOS stays red: in a rule for an SOS or emergency control, colours are kept as they are in light mode and the red
//    token is pinned to the light red, so white text keeps more than 4.5:1 and SOS stays the strongest button.
// 4. A few hand-tuned lines follow (the ring glow, SOS glow, icon tiles drawn with inline styles).
//
// Run `npm run dark:css` after changing a stylesheet. src/__tests__/sprint46-dark.test.ts fails when src/dark.css is
// out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = join(ROOT, "src", "dark.css");

/** The dark mode token sheet (CC-339). Background, surface, text, secondary text, action and SOS come straight from
 *  the mockup; the role colours and their soft tints are chosen to keep 4.5:1 for text on the dark surface. */
export const DARK_TOKENS = {
  "--canvas": "#000000",
  "--paper": "#1c1c1e",
  "--mist": "#2c2c2e",
  "--line": "#38383a",
  "--ink": "#f5f5f7",
  "--ink-2": "#d1d1d6",
  "--muted": "#a1a1a6",
  "--faint": "#98989d",
  "--blue": "#4da3ff",
  "--blue-soft": "#0f2a47",
  "--elder": "#ff9f45",
  "--elder-soft": "#3a2410",
  "--care": "#4cc6d9",
  "--care-soft": "#0e2f35",
  "--guard": "#a3a1ff",
  "--guard-soft": "#26254a",
  "--green": "#30d158",
  "--green-soft": "#0f2e19",
  "--yellow-soft": "#3a3010",
  "--red": "#ff6961",
  "--red-soft": "#3d1414",
  "--warn-ink": "#f5c451",
  "--warn-ink-2": "#ffb067",
  "--ok-ink": "#30d158",
  "--ring-track": "#3a3a3c",
  "--chart-surface": "#1c1c1e",
  "--chart-grid": "#38383a",
  "--chart-axis": "#98989d",
  "--chart-band": "#2c2c2e",
  "--chart-ref": "#636366",
  "--shadow-soft": "0 1px 2px rgba(0, 0, 0, 0.5), 0 8px 24px rgba(0, 0, 0, 0.4)",
  "--shadow-lift": "0 2px 6px rgba(0, 0, 0, 0.5), 0 24px 48px rgba(0, 0, 0, 0.55)",
};

/** The light red that SOS keeps in dark mode: white on it is 5.4:1. Red text in dark mode uses --red, #ff6961: the
 *  mockup's #FF453A is 4.1:1 on the mist grey, under 4.5:1. */
export const SOS_RED = "#d70015";

/** Exact matches for the light tokens' literal values, so a hard-coded #fff or #1d1d1f lands on the same dark token. */
const EXACT = {
  "#fbfbfd": "#000000",
  "#ffffff": "#1c1c1e",
  "#f5f5f7": "#2c2c2e",
  "#e8e8ed": "#38383a",
  "#1d1d1f": "#f5f5f7",
  "#424245": "#d1d1d6",
  "#636366": "#a1a1a6",
  "#6e6e73": "#98989d",
  "#0066cc": "#4da3ff",
  "#000000": "#ffffff",
  // Status text literals land on the same dark tokens, so badges and warnings stay readable on their soft tints.
  "#d70015": "#ff6961",
  "#9a6700": "#f5c451",
  "#9a4f00": "#ffb067",
  "#1a7f37": "#30d158",
};

// ---------- Colour maths ----------

const NAMED = { white: "#ffffff", black: "#000000" };
const toLin = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const fromLin = (c) => { const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; return Math.round(Math.max(0, Math.min(1, s)) * 255); };

function rgbToOklab([r, g, b]) {
  const [lr, lg, lb] = [toLin(r), toLin(g), toLin(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function oklabToLin([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

const hex2 = (n) => n.toString(16).padStart(2, "0");
const toHex = ([r, g, b]) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/** A light-mode colour's dark-mode partner: lightness turned over in OKLab, hue kept, chroma eased into gamut. */
export function darkRgb(rgb) {
  const exact = EXACT[toHex(rgb)];
  if (exact) return parseHex(exact);
  const [L, a, b] = rgbToOklab(rgb);
  const L2 = Math.max(0.14, Math.min(0.97, 1.19 - L));
  for (let k = 1; k >= 0; k -= 0.05) {
    const lin = oklabToLin([L2, a * k, b * k]);
    if (lin.every((c) => c >= -0.001 && c <= 1.001)) return lin.map(fromLin);
  }
  return oklabToLin([L2, 0, 0]).map(fromLin);
}

function parseHex(h) {
  let s = h.slice(1);
  if (s.length === 3 || s.length === 4) s = s.split("").map((c) => c + c).join("");
  const n = [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
  const a = s.length === 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1;
  return Object.assign(n, { alpha: a });
}

const COLOUR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+(?:\s*[,/]\s*[\d.]+%?)?\s*\)|\b(?:white|black)\b/g;

function parseColour(tok) {
  const t = tok.toLowerCase();
  if (NAMED[t]) return parseHex(NAMED[t]);
  if (t.startsWith("#")) return [3, 4, 6, 8].includes(t.length - 1) ? parseHex(t) : null;
  const n = t.match(/[\d.]+%?/g).map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : parseFloat(x)));
  return Object.assign(n.slice(0, 3).map(Math.round), { alpha: n.length > 3 ? n[3] : 1 });
}

const fmt = (rgb, alpha) => (alpha >= 1 ? toHex(rgb) : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${+alpha.toFixed(3)})`);
const isNeutralDark = (rgb) => Math.max(...rgb) < 60 && Math.max(...rgb) - Math.min(...rgb) < 12;
const isNeutralLight = (rgb) => Math.min(...rgb) > 200 && Math.max(...rgb) - Math.min(...rgb) < 16;

/** Maps every colour in a declaration's value. Shadows keep black as black and glow 1.67 times as strong (the token
 *  sheet's ring glow: 24% in light, 40% in dark). */
export function mapValue(value, prop) {
  const shadow = /shadow|^filter$/.test(prop);
  return value.replace(COLOUR_RE, (tok) => {
    const c = parseColour(tok);
    if (!c) return tok;
    if (shadow) {
      if (isNeutralDark(c)) return tok;
      // A solid ring or a near-white highlight matches the surface: it turns over like any colour. A soft coloured
      // glow keeps its colour and gets stronger.
      if (c.alpha >= 1 || isNeutralLight(c)) return fmt(darkRgb(c), c.alpha);
      return fmt(c, Math.min(1, c.alpha * 1.67));
    }
    return fmt(darkRgb(c), c.alpha);
  });
}

// ---------- Which declarations to copy ----------

/** Properties that paint colour, plus every longhand their shorthands reset, so the copied cascade stays exact. */
export function paints(prop) {
  if (prop.startsWith("--")) return true;
  if (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-(color|width|style))?$/.test(prop)) return true;
  if (/^border-image/.test(prop)) return true;
  return /^(color|background(-.+)?|outline(-.+)?|box-shadow|text-shadow|filter|fill|stroke|stop-color|caret-color|accent-color|text-decoration(-.+)?|-webkit-text-fill-color|column-rule(-.+)?|scrollbar-color)$/.test(prop);
}

/** Rules for SOS and emergency controls: red stays the light red, white stays white. */
export const SOS_RE = /\.(?:eh-sos|sos-bar|sos-cta|sos-time|ph-sos|hp-sos|home-sos-ic|home-sos-tag|hold|btn\.danger)(?![-\w])/;

// ---------- The stylesheets, in the order the app loads them ----------

export function stylesheetOrder() {
  const app = readFileSync(join(ROOT, "src", "appStyles.ts"), "utf8");
  const files = [...app.matchAll(/^import "\.\/(.+?\.css)";/gm)].map((m) => join(ROOT, "src", m[1]));
  return [...files, join(ROOT, "src", "styles.css")];
}

/** Shorthands and their longhands share a family: if any member changes colour, the whole family is copied. */
export function family(prop) {
  if (prop.startsWith("--")) return prop;
  const m = prop.match(/^(background|border|outline|text-decoration|column-rule)\b/);
  return m ? m[1] : prop;
}

function darkValue(rule, d, sos) {
  if (rule.selector === ":root" && DARK_TOKENS[d.prop]) return DARK_TOKENS[d.prop];
  if (sos) return d.value.replace(/var\(--red\)/g, SOS_RED);
  return mapValue(d.value, d.prop);
}

function copyRule(rule, sos, families) {
  const out = postcss.rule({ selector: rule.selector, raws: { before: "\n  ", between: " ", semicolon: true } });
  rule.each((d) => {
    if (d.type !== "decl" || !paints(d.prop) || !families.has(family(d.prop))) return;
    out.append(postcss.decl({ prop: d.prop, value: darkValue(rule, d, sos), important: d.important, raws: { before: " ", between: ": " } }));
  });
  if (out.nodes.length) out.raws.after = " ";
  return out.nodes.length ? out : null;
}

/** Pass one: the families whose colour changes anywhere. Only those are copied; copying a family whose every value
 *  stays the same would change nothing. */
function changedFamilies(sheets) {
  const changed = new Set(Object.keys(DARK_TOKENS));
  for (const sheet of sheets) {
    sheet.walkRules((rule) => {
      if (rule.parent && rule.parent.type === "atrule" && /keyframes/.test(rule.parent.name)) return;
      const sos = SOS_RE.test(rule.selector);
      rule.each((d) => {
        if (d.type === "decl" && paints(d.prop) && darkValue(rule, d, sos) !== d.value) changed.add(family(d.prop));
      });
    });
  }
  return changed;
}

function copyKeyframes(at) {
  let changed = false;
  const copy = at.clone();
  copy.walkDecls((d) => {
    const v = mapValue(d.value, d.prop);
    if (v !== d.value) { d.value = v; changed = true; }
  });
  return changed ? copy : null;
}

/** Copies a container (a stylesheet or an @media/@supports block) into `target`. */
function copyInto(container, target, families) {
  container.each((node) => {
    if (node.type === "rule") {
      const r = copyRule(node, SOS_RE.test(node.selector), families);
      if (r) target.append(r);
    } else if (node.type === "atrule") {
      if (node.name === "keyframes" || node.name === "-webkit-keyframes") {
        const k = copyKeyframes(node);
        if (k) { k.raws.before = "\n  "; target.append(k); }
      } else if (node.name === "media" || node.name === "supports" || node.name === "container") {
        if (node.name === "media" && /\bprint\b/.test(node.params) && !/\bscreen\b/.test(node.params)) return;
        const inner = postcss.atRule({ name: node.name, params: node.params, raws: { before: "\n  ", afterName: " ", between: " " } });
        copyInto(node, inner, families);
        if (inner.nodes && inner.nodes.length) target.append(inner);
      }
    }
  });
}

const TUNED = `
/* ---------- Hand-tuned for dark (CC-339) ---------- */
:root { color-scheme: dark; }
:root {
${Object.entries(DARK_TOKENS).map(([k, v]) => `  ${k}: ${v};`).join("\n")}
}
/* AC3: SOS stays red and the strongest control on the screen: the light red, white text, and a red glow. */
.eh-sos, .hold, .sos-bar, .home-sos-ic, .btn.danger { background: ${SOS_RED}; color: #ffffff; }
.eh-sos { box-shadow: 0 0 0 2px rgba(255, 69, 58, 0.55), 0 10px 32px rgba(255, 69, 58, 0.45); }
.hold { box-shadow: 0 0 0 14px var(--red-soft), 0 0 0 16px rgba(255, 69, 58, 0.4), 0 24px 60px rgba(255, 69, 58, 0.45); }
/* The ring's glow is brighter on black (token sheet: 24% in light, 40% in dark). */
.cr .dr-glow { opacity: 0.8; }
/* Icon tiles and empty states set their ink inline for a white tint; on a dark tint the plain colour reads well. */
.icon-tile, .empty-state-icon { color: var(--ic) !important; }
/* The Calendar's kinds set a light tint inline; on dark it becomes a dark tint of the same colour. */
[style*="--ks"] { --ks: color-mix(in srgb, var(--k) 18%, var(--paper)) !important; }
/* The homepage hero is kept exactly as it was (CC-334): its two initials keep their colour and white letters. */
.home-toast .av { color: #ffffff; }
/* The homepage's fourth time colour. */
:root { --home-blue: #6ea8ff; }
`;

export function build() {
  const files = stylesheetOrder();
  const sheets = files.map((file) => postcss.parse(readFileSync(file, "utf8"), { from: file }));
  const families = changedFamilies(sheets);
  const media = postcss.atRule({ name: "media", params: "screen and (prefers-color-scheme: dark)", nodes: [] });
  sheets.forEach((sheet, i) => {
    const before = media.nodes.length;
    copyInto(sheet, media, families);
    if (media.nodes.length > before) media.nodes[before].raws.before = `\n\n  /* ${relative(ROOT, files[i])} */\n  `;
  });
  const tuned = postcss.parse(TUNED);
  tuned.each((n) => {
    n.raws.before = n.type === "comment" ? "\n\n  " : "\n  ";
    if (n.type === "rule" && n.nodes.length > 3) { n.walkDecls((d) => { d.raws.before = "\n    "; }); n.raws.after = "\n  "; }
  });
  media.append(tuned.nodes);
  media.raws.after = "\n";
  const header = `/* GENERATED by scripts/build-dark-css.mjs (CC-339). Do not edit by hand: change a stylesheet and run
   npm run dark:css. Dark mode follows the phone's setting (prefers-color-scheme). */\n`;
  return header + postcss.root({ nodes: [media] }).toResult().css + "\n";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(OUT, build());
  console.log(`Wrote ${relative(ROOT, OUT)}`);
}
