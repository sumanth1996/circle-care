// Sprint 44 Living Logo. CC-354: the logo, unchanged, moves and glows wherever it shows, again on hover or focus, and
// a logo out of view plays when it scrolls in. CC-355: it keeps circling while a screen downloads, and the privacy
// cover only breathes. CC-356: the tab icon turns once where a browser plays it and rests as the logo it always was.
// The browser checks are in tests/e2e/sprint44_logo.py; these are the rules underneath, read from the source.
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { Logo, LOGO_PLAY_MS } from "../components/Logo";
import { RouteWait } from "../components/lazyRoutes";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const CSS = read("src/components/logo-motion.css");
const sources = (dir: string): string[] =>
  readdirSync(resolve(ROOT, dir)).flatMap((n) => {
    const p = join(resolve(ROOT, dir), n);
    const r = relative(ROOT, p).split("\\").join("/");
    return statSync(p).isDirectory() ? (n === "__tests__" ? [] : sources(r)) : /\.tsx$/.test(n) ? [r] : [];
  });

describe("CC-354 the logo stays the same mark", () => {
  const html = renderToStaticMarkup(createElement(Logo, { size: 56 }));

  it("draws the same ring, centre dot and three circle dots in the same colours", () => {
    expect(html).toContain('viewBox="0 0 64 64"');
    expect(html).toMatch(/<circle class="cc-ring" cx="32" cy="32" r="18" fill="none" stroke="#DCE6FB" stroke-width="3.5"/);
    expect(html).toMatch(/<circle cx="32" cy="32" r="8.5" fill="#FF9F0A"\s*\/?>/);
    expect(html).toMatch(/<circle cx="32" cy="14" r="5" fill="#5E5CE6"\s*\/?>/);
    expect(html).toMatch(/<circle cx="47.6" cy="41" r="5" fill="#30B0C7"\s*\/?>/);
    expect(html).toMatch(/<circle cx="16.4" cy="41" r="5" fill="#0071E3"\s*\/?>/);
    expect(html).toMatch(/^<svg class="cc-logo"[^>]*width="56" height="56"[^>]*aria-hidden="true"/);
  });

  it("gives each dot a soft glow in its own colour, with a filter of its own on every logo", () => {
    expect(html.match(/class="cc-halo"/g)).toHaveLength(4);
    const two = renderToStaticMarkup(createElement("div", null, createElement(Logo), createElement(Logo)));
    const ids = [...two.matchAll(/<filter id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(two).toContain(`filter="url(#${id})"`);
  });

  it("plays its intro when it appears, and settles before a hover-out could replay it", () => {
    expect(html).toContain('data-logo-motion="intro"');
    expect(html).toContain('data-logo-play="intro"');
    expect(LOGO_PLAY_MS).toBeGreaterThanOrEqual(1500);
    expect(LOGO_PLAY_MS).toBeLessThanOrEqual(2000);
    expect(read("src/components/Logo.tsx")).toMatch(/new IntersectionObserver\(/);
  });
});

describe("CC-354 each part moves on its own", () => {
  it("draws the ring, gathers the dots one after another, blooms the centre and flares the glow", () => {
    expect(CSS).toMatch(/\[data-logo-play="intro"\] \.cc-ring \{ stroke-dasharray: 113\.1; animation: cc-draw /);
    expect(CSS).toMatch(/\[data-logo-play="intro"\] \.cc-seat \{ animation: cc-gather [^}]*calc\(0\.15s \+ var\(--i\) \* 0\.12s\)/);
    expect(CSS).toMatch(/\[data-logo-play="intro"\] \.cc-core \{ animation: cc-bloom /);
    expect(CSS).toMatch(/\[data-logo-play="intro"\] \.cc-seat \.cc-halo \{ animation: cc-flare /);
    // The dots each travel around the logo's centre, not their own.
    expect(CSS).toMatch(/\.cc-logo \.cc-seat \{ transform-box: view-box; transform-origin: 50% 50%; \}/);
  });

  it("turns the circle again on hover or keyboard focus of its link or button, with copies of the keyframes", () => {
    expect(CSS).toMatch(/:is\(a, button\):is\(:hover, :focus-visible\) \.cc-logo\[data-logo-motion="intro"\] \.cc-seat,\n\.cc-logo\[data-logo-motion="intro"\]:hover \.cc-seat \{ animation: cc-turn-again /);
    for (const k of ["turn", "swell", "beat", "flare"]) {
      const once = CSS.match(new RegExp(`@keyframes cc-${k} \\{(.*)\\}\\s*$`, "m"))?.[1];
      const again = CSS.match(new RegExp(`@keyframes cc-${k}-again \\{(.*)\\}\\s*$`, "m"))?.[1];
      expect(once, k).toBeTruthy();
      expect(again, k).toBe(once);
    }
  });

  it("moves only transform, opacity and the ring's dash, so its size and place never change", () => {
    for (const [, name, body] of CSS.matchAll(/@keyframes ([\w-]+) \{(.*)\}\s*$/gm)) {
      expect(body, name).not.toMatch(/width|height|margin|top|left|fill|color|stroke:/);
    }
  });

  it("only loops where a page is waiting, and stops moving for reduced motion", () => {
    const loops = CSS.split("\n").filter((l) => /infinite/.test(l));
    expect(loops.length).toBeGreaterThan(0);
    for (const l of loops) expect(l).toMatch(/^\.cc-logo\[data-logo-motion="(loop|calm)"\]/);
    expect(CSS.slice(CSS.indexOf("@media (prefers-reduced-motion: reduce)"))).toMatch(/\.cc-logo \* \{ animation: none !important; \}/);
  });

  it("is loaded with the first page", () => {
    expect(read("src/appStyles.ts")).toMatch(/\nimport "\.\/components\/logo-motion\.css";\n$/);
  });
});

describe("CC-355 the logo while a page waits", () => {
  it("keeps circling on the download wait", () => {
    const html = renderToStaticMarkup(createElement(RouteWait));
    expect(html).toContain('data-logo-motion="loop"');
    expect(html).not.toContain("data-logo-play");
  });

  it("only breathes on the privacy cover, starting as the whole logo", () => {
    expect(read("src/components/Extras.tsx")).toContain('<div className="privacy-shield" aria-hidden="true"><Logo size={64} motion="calm" /></div>');
    const html = renderToStaticMarkup(createElement(Logo, { motion: "calm" }));
    expect(html).not.toContain("data-logo-play");
    expect(CSS).not.toMatch(/\[data-logo-motion="calm"\] \.cc-(ring|seat)/);
  });

  it("plays once everywhere else: every other screen uses the logo as it comes", () => {
    const uses = sources("src").flatMap((f) => [...read(f).matchAll(/<Logo\b[^>]*\/>/g)].map((m) => `${f}: ${m[0]}`));
    expect(uses.length).toBeGreaterThanOrEqual(17);
    const special = uses.filter((u) => /motion=/.test(u)).sort();
    expect(special).toEqual([
      'src/components/Extras.tsx: <Logo size={64} motion="calm" />',
      'src/components/lazyRoutes.tsx: <Logo size={40} motion="loop" />',
    ]);
  });
});

describe("CC-356 the tab icon", () => {
  const svg = read("public/icon.svg");

  it("rests as the logo it always was", () => {
    expect(svg).toContain('<rect width="512" height="512" rx="112" fill="url(#bg)"/>');
    expect(svg).toContain('<circle cx="256" cy="256" r="132" fill="none" stroke="#DCE6FB" stroke-width="22"/>');
    expect(svg).toContain('<circle cx="256" cy="256" r="58" fill="#FF9F0A"/>');
    expect(svg).toContain('<circle cx="256" cy="124" r="34" fill="#5E5CE6"/>');
    expect(svg).toContain('<circle cx="370" cy="322" r="34" fill="#30B0C7"/>');
    expect(svg).toContain('<circle cx="142" cy="322" r="34" fill="#0071E3"/>');
    // The glow is hidden at rest, so a still picture of the icon shows no glow.
    expect(svg.match(/class="halo"[^>]*opacity="0"/g)).toHaveLength(4);
  });

  it("turns once, never loops, and stays still for reduced motion", () => {
    expect(svg).toMatch(/\.seat \{[^}]*animation: turn /);
    expect(svg).not.toContain("infinite");
    expect(svg).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \* \{ animation: none !important; \} \}/);
  });
});
