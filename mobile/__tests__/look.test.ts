// CC-803: the app's colours are the website's, every pair of text and background is readable, and CC-805's list of
// website pages is true.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { onFill, ROLE, themes, type Token } from "../src/ui/tokens";
import { DOSE_WORD } from "../src/screens/medicineWords";
import { WEB_ONLY, WEBSITE } from "../src/webOnly";

const web = (p: string) => readFileSync(resolve(__dirname, "../../src", p), "utf8");

/** The first value a style sheet gives a colour, in six digits. */
const cssColour = (css: string, name: string) => {
  const hex = new RegExp(`--${name}: (#[0-9a-fA-F]{3,6})\\b`).exec(css)?.[1].toLowerCase() ?? "";
  return hex.length === 4 ? `#${[...hex.slice(1)].map((h) => h + h).join("")}` : hex;
};
// dark.css darkens some colours further up for its high contrast setting; the everyday ones are its last full set.
const darkCss = web("dark.css").slice(web("dark.css").lastIndexOf("--canvas: #000000"));
it.each(Object.keys(themes.light) as Token[])("AC1: %s is the website's, light and dark", (t) => {
  expect(themes.light[t]).toBe(cssColour(web("styles.css"), t));
  expect(themes.dark[t]).toBe(cssColour(darkCss, t));
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe("AC6: text meets 4.5 to 1", () => {
  const SURFACES: Token[] = ["canvas", "paper"];
  const TEXT: Token[] = ["ink", "ink-2", "muted", "faint", "blue", "elder", "green", "red"];
  const pairs: [string, string, string][] = [];
  for (const mode of ["light", "dark"] as const) {
    const c = themes[mode];
    for (const s of SURFACES) for (const t of TEXT) pairs.push([`${mode}: ${t} on ${s}`, c[t], c[s]]);
    for (const w of Object.values(DOSE_WORD)) pairs.push([`${mode}: "${w.word}" badge`, c[w.tone], c[w.soft]]);
    for (const [who, r] of Object.entries(ROLE)) pairs.push([`${mode}: ${who}'s letter`, onFill[mode], c[r.fill]]);
    for (const t of ["blue", "elder", "green", "muted"] as const) if (t !== "muted") pairs.push([`${mode}: words on a ${t} button`, onFill[mode], c[t]]);
    pairs.push([`${mode}: words on a soft button`, c.ink, c.mist], [`${mode}: Demo data`, c["ink-2"], c.mist], [`${mode}: toast`, c.canvas, c.ink]);
  }
  it.each(pairs)("%s", (_, text, surface) => { expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5); });
});

describe("On the website for now", () => {
  const files = ["components/AppShell.tsx", "pages/elder/ElderHome.tsx", "components/chat.tsx", "components/safeWord.tsx", "components/scamPractice.tsx", ...[52, 53, 54, 55, 57, 58, 59, 61, 62, 65].map((n) => `components/s${n}Menu.ts`)];
  const source = files.map(web).join("\n");

  it("opens the public site, with nothing added to the address", () => { expect(WEBSITE).toBe("https://circlecare.sumanthbalijepalli.com/"); });
  it.each([...new Set([...WEB_ONLY.elder, ...WEB_ONLY.guardian])])("the website still has %s", (name) => { expect(source).toContain(name); });
  it("leaves out no page from Guardian's menu", () => {
    const shell = web("components/AppShell.tsx");
    const menu = shell.slice(shell.indexOf('persona === "guardian"\n      ? ['), shell.indexOf(': persona === "caregiver"'));
    const names = [...menu.matchAll(/to: "\/app\/guardian[^"]*", label: "([^"]+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(50);
    // Home and Medications are in the app.
    expect(names.filter((n) => !WEB_ONLY.guardian.includes(n))).toEqual(["Home", "Medications"]);
  });
});
