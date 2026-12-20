// Sprint 38, CC-315: disclaimers and photo credits are fine print, sized the way apple.com and Google size theirs
// (12px on a 16px line, secondary grey). On the homepage the rule `.home p` (17px) used to outrank `.small` and
// `.tiny`, so the footer disclaimer and photo credits showed at body size. These checks fail if a page style
// makes fine print large again. tests/e2e/sprint38.py measures the real sizes in the browser.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join, relative } from "node:path";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

function files(dir: string, ext: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p, ext));
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

type Rule = { file: string; selector: string; body: string };

/** Every rule in every stylesheet under src, rules inside @media included (they hold no braces of their own). */
// Sprint 46, CC-339: src/dark.css is generated from these sheets (colours only), so it is left out.
const RULES: Rule[] = files(resolve(ROOT, "src"), ".css").filter((p) => p !== resolve(ROOT, "src", "dark.css")).flatMap((p) => {
  const css = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) =>
    sel.split(",").map((s) => ({ file: relative(ROOT, p), selector: s.trim().replace(/\s+/g, " "), body })),
  );
});

const fontSize = (body: string) => body.match(/(?:^|;)\s*font-size:\s*([^;]+)/)?.[1].trim();

/** Classes on the elements that wrap fine print on the website, the homepage and the app's welcome screen. */
const WRAPPERS = new Set(["lp", "home", "home-large", "home-hero", "home-hero-copy", "lp-footer", "lp-wrap", "stack", "split", "pilot-form", "welcome", "welcome-foot"]);

describe("CC-315 the fine-print style", () => {
  it("is 12px on a 16px line in secondary grey, like apple.com and Google", () => {
    const base = RULES.filter((r) => r.selector === ".fine-print");
    expect(base, "styles.css defines .fine-print once").toHaveLength(1);
    expect(base[0].file).toBe("src/styles.css");
    expect(fontSize(base[0].body)).toBe("12px");
    const lh = Number(base[0].body.match(/line-height:\s*([\d.]+)\s*(?:;|$)/)?.[1]);
    expect(lh * 12).toBeGreaterThan(15.9);
    expect(lh * 12).toBeLessThan(16.1);
    expect(base[0].body).toMatch(/color:\s*var\(--faint\)/);
  });

  it("uses a grey that passes WCAG AA (4.5:1) on the light canvas and on white", () => {
    const vars = read("src/styles.css");
    const hex = (name: string) => vars.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))![1];
    const lum = (h: string) => {
      const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    for (const bg of [hex("canvas"), hex("paper")]) expect(ratio(hex("faint"), bg), bg).toBeGreaterThanOrEqual(4.5);
  });

  it("is never set larger than 12px, except by the homepage's Larger text toggle", () => {
    const sized = RULES.filter((r) => /\.fine-print\b/.test(r.selector) && fontSize(r.body));
    expect(sized.length).toBeGreaterThanOrEqual(2);
    for (const r of sized) {
      expect(fontSize(r.body), `${r.file}: ${r.selector}`).toMatch(/^(12px|calc\(12px \* var\(--hs\)\))$/);
      expect(r.body, `${r.file}: ${r.selector}`).not.toContain("!important");
    }
    const home = RULES.find((r) => r.selector === ".home .fine-print");
    expect(home?.file).toBe("src/pages/home.css");
    expect(fontSize(home!.body)).toBe("calc(12px * var(--hs))");
  });

  it("isn't overridden by a paragraph rule on a page that shows fine print", () => {
    // `.home p` is (0,1,1) and beats `.fine-print` (0,1,0), which is how the footer got 17px. Any rule like it on a
    // wrapper of fine print needs a matching `<wrapper> .fine-print` rule after it.
    const paragraphRules = RULES.filter((r) => fontSize(r.body) && /^(\.[\w-]+(?:\s+\.[\w-]+)*)\s+p$/.test(r.selector))
      .filter((r) => (r.selector.match(/\.[\w-]+/g) ?? []).every((c) => WRAPPERS.has(c.slice(1))));
    expect(paragraphRules.map((r) => r.selector)).toContain(".home p");
    for (const r of paragraphRules) {
      const fix = r.selector.replace(/\s+p$/, " .fine-print");
      expect(RULES.some((x) => x.selector === fix && fontSize(x.body)), `${r.file}: "${r.selector}" needs "${fix}"`).toBe(true);
    }
  });

  it("the old size hacks are gone", () => {
    // CC-334 moved the homepage hero's demo note (.home-demo-note) into the website footer (.foot-demo-note).
    const demoNote = RULES.filter((r) => r.selector === ".home-demo-note" || r.selector === ".foot-demo-note");
    for (const r of demoNote) expect(fontSize(r.body), "the demo note takes its size from .fine-print").toBeUndefined();
  });
});

describe("CC-315 every disclaimer and photo credit uses it", () => {
  it("the website footer's disclaimer and photo credits", () => {
    const site = read("src/components/Site.tsx");
    const footer = site.slice(site.indexOf("export function SiteFooter"), site.indexOf("export function SitePage"));
    expect(footer).toMatch(/<p className="fine-print foot-disclaimer"><b>Circle Care<\/b> is a product concept\./);
    // Sprint 62, CC-585: the line goes through t(), so the homepage can show it in Spanish.
    expect(footer).toMatch(/<p className="fine-print foot-credits">\s*\{t\("Photos from Unsplash/);
    expect(footer).not.toMatch(/className="(small|tiny)"/);
  });

  it("the website footer's demo note, the pilot form and the app's welcome screen", () => {
    // CC-334: the demo note moved from the homepage hero into the footer, so every website page says it once.
    // Sprint 62, CC-585: through t(), so the homepage can show it in Spanish; every other page stays English.
    expect(read("src/components/Site.tsx")).toContain('<p className="fine-print foot-demo-note">{t("Everyone shown is a fictional demo profile.")}</p>');
    expect(read("src/pages/Landing.tsx")).not.toContain("home-demo-note");
    expect(read("src/pages/site/Pilot.tsx")).toMatch(/<p className="fine-print">Demo: your answers stay in this browser\./);
    expect(read("src/pages/Welcome.tsx")).toMatch(/<p className="fine-print welcome-demo-note">.*Fictional demo data, stored only in this browser\.<\/p>/);
  });

  it("no fine print sets its own size inline", () => {
    for (const p of files(resolve(ROOT, "src"), ".tsx")) {
      const src = readFileSync(p, "utf8");
      for (const m of src.matchAll(/<p className="fine-print[^"]*"([^>]*)>/g)) expect(m[1], relative(ROOT, p)).not.toMatch(/fontSize/);
    }
  });

  it("leaves the safety notes that follow a person's own text size alone", () => {
    // The 911 note on Elder's SOS screen scales with Elder's text size setting, and the caution on Guardian's how-to
    // steps sits on the task itself. Neither is fine print.
    expect(read("src/pages/elder/ElderSos.tsx")).toContain("It is not a monitored emergency service");
    expect(read("src/pages/elder/ElderSos.tsx")).not.toContain("fine-print");
    expect(read("src/components/training.tsx")).not.toContain("fine-print");
  });
});
