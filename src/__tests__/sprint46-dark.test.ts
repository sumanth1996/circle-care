// Sprint 46, CC-339: dark mode that follows the phone. The browser suite (tests/e2e/darkmode.py) checks every screen
// with axe; these checks keep the token sheet and the generated stylesheet honest without a browser.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { build, DARK_TOKENS, darkRgb, mapValue, OUT, paints, SOS_RED, SOS_RE } from "../../scripts/build-dark-css.mjs";
import { contrast, rgbOf } from "../components/tones";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const rgb = (hex: string) => rgbOf(hex)!;
const tok = (name: keyof typeof DARK_TOKENS) => rgb(DARK_TOKENS[name]);

describe("CC-339 dark mode", () => {
  it("src/dark.css is up to date with the stylesheets (run npm run dark:css)", () => {
    expect(readFileSync(OUT, "utf8")).toBe(build());
  });

  it("AC1: uses the mockup's dark tokens behind prefers-color-scheme", () => {
    expect(DARK_TOKENS["--canvas"]).toBe("#000000");
    expect(DARK_TOKENS["--paper"]).toBe("#1c1c1e");
    expect(DARK_TOKENS["--ink"]).toBe("#f5f5f7");
    expect(DARK_TOKENS["--muted"]).toBe("#a1a1a6");
    expect(DARK_TOKENS["--blue"]).toBe("#4da3ff");
    expect(DARK_TOKENS["--red"]).toBe("#ff6961"); // red text; SOS keeps its own red (AC3)
    const css = read("src/dark.css");
    expect(css).toMatch(/^@media screen and \(prefers-color-scheme: dark\) \{/m);
    expect(css).toMatch(/color-scheme: dark/);
    // Every token the light sheet defines has a dark value, so nothing stays light by accident.
    const root = read("src/styles.css").match(/:root \{([\s\S]*?)\n\}/)![1];
    const colourTokens = [...root.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{3,8});/gi)].map((m) => m[1]);
    expect(colourTokens.length).toBeGreaterThan(20);
    for (const t of colourTokens) expect(DARK_TOKENS, t).toHaveProperty(t);
  });

  it("dark.css loads last, after styles.css", () => {
    expect(read("src/main.tsx")).toMatch(/import "\.\/styles\.css";\n(?:\/\/.*\n)?import "\.\/dark\.css";/);
  });

  it("AC2: text tokens keep 4.5:1 on the dark canvas, surface and mist", () => {
    const grounds = ["--canvas", "--paper", "--mist"] as const;
    const texts = ["--ink", "--ink-2", "--muted", "--faint", "--blue", "--elder", "--care", "--guard", "--green", "--red", "--warn-ink", "--warn-ink-2"] as const;
    for (const g of grounds) for (const t of texts) expect(contrast(tok(t), tok(g)), `${t} on ${g}`).toBeGreaterThanOrEqual(4.5);
    // Each colour on its own soft tint, as in chips and badges.
    for (const [t, s] of [["--blue", "--blue-soft"], ["--elder", "--elder-soft"], ["--care", "--care-soft"], ["--guard", "--guard-soft"], ["--green", "--green-soft"], ["--red", "--red-soft"]] as const) {
      expect(contrast(tok(t), tok(s)), `${t} on ${s}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tok("--ink"), tok(s)), `--ink on ${s}`).toBeGreaterThanOrEqual(4.5);
    }
    // A primary button: white text in light mode becomes the dark surface on the light action blue (mockup: dark text).
    expect([...darkRgb(rgb("#ffffff"))]).toEqual(rgb("#1c1c1e"));
    expect(contrast(tok("--paper"), tok("--blue"))).toBeGreaterThanOrEqual(4.5);
  });

  it("maps light colours to their dark partners and keeps shadows dark", () => {
    expect([...darkRgb(rgb("#1d1d1f"))]).toEqual(rgb("#f5f5f7"));
    expect([...darkRgb(rgb("#fbfbfd"))]).toEqual(rgb("#000000"));
    expect(mapValue("1px solid #e8e8ed", "border")).toBe("1px solid #38383a");
    expect(mapValue("rgba(255, 255, 255, 0.9)", "background")).toBe("rgba(28, 28, 30, 0.9)");
    // A light tint turns dark, keeping its hue; dark text turns light.
    const tint = darkRgb(rgb("#e8f1fd"));
    expect(Math.max(...tint)).toBeLessThan(90);
    expect(tint[2]).toBeGreaterThan(tint[0]);
    expect(Math.min(...darkRgb(rgb("#0b4a8f")))).toBeGreaterThan(120);
    // Black shadows stay black; a coloured glow gets stronger (24% in light, 40% in dark).
    expect(mapValue("0 8px 24px rgba(0, 0, 0, 0.05)", "box-shadow")).toBe("0 8px 24px rgba(0, 0, 0, 0.05)");
    expect(mapValue("0 0 12px rgba(75, 141, 246, 0.24)", "box-shadow")).toBe("0 0 12px rgba(75, 141, 246, 0.401)");
  });

  it("copies whole shorthand families, so the cascade works out as it does in light mode", () => {
    for (const p of ["color", "background", "background-size", "border", "border-top-color", "border-width", "outline-offset", "box-shadow", "fill", "--k"]) expect(paints(p), p).toBe(true);
    for (const p of ["border-radius", "border-collapse", "padding", "font-size", "transform"]) expect(paints(p), p).toBe(false);
  });

  it("AC3: SOS stays the light red with white text, at 4.5:1, and glows", () => {
    expect(contrast(rgb(SOS_RED), rgb("#ffffff"))).toBeGreaterThanOrEqual(4.5);
    for (const sel of [".eh-sos", ".hold", ".sos-bar", ".btn.danger"]) expect(SOS_RE.test(sel), sel).toBe(true);
    for (const sel of [".home-sos", ".btn.danger-soft", ".danger-text"]) expect(SOS_RE.test(sel), sel).toBe(false);
    const css = read("src/dark.css");
    expect(css).toMatch(/\.eh-sos, \.hold, \.sos-bar, \.home-sos-ic, \.btn\.danger \{ background: #d70015; color: #ffffff; \}/);
    expect(css).toMatch(/\.eh-sos \{ box-shadow: [^}]*rgba\(255, 69, 58/);
  });

  it("AC2: screens no longer hard-code light-only text colours inline", () => {
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== "__tests__") walk(p); } else if (p.endsWith(".tsx")) files.push(p); });
    walk(join(ROOT, "src"));
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/"#9a6700"|"#9a4f00"|%, #fff\)`/);
    }
  });

  it("is documented and in the browser suite", () => {
    expect(read(".github/workflows/browser-tests.yml")).toMatch(/- name: Dark mode \(darkmode\.py\)\n\s+if: .*\n\s+run: python tests\/e2e\/retry\.py tests\/e2e\/darkmode\.py/);
    expect(read("docs/wiki/features/dark-mode.md")).toMatch(/CC-339/);
  });
});
