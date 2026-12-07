// Sprint 42, CC-328: the closing ring is one shared component. These checks draw it the way each screen does
// and fail if a ring loses its round caps, its glow, its sentence for screen readers or its reduced-motion rule.
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ClosingRing, RingArcs, ringGeometry, RING_COLORS } from "../components/ring";
import { Ring } from "../components/ui";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const arcsIn = (html: string) => (html.match(/<circle[^>]*stroke-dasharray/g) ?? []).length;

describe("CC-328 one shared closing ring", () => {
  it("splits the ring into segments with gaps, and a single ring has none", () => {
    expect(ringGeometry(4)).toEqual({ n: 4, gap: 11.5, seg: 78.5 });
    expect(ringGeometry(1)).toEqual({ n: 1, gap: 0, seg: 360 });
    const nine = ringGeometry(9);
    expect(nine.gap).toBeGreaterThan(0);
    expect(nine.gap + nine.seg).toBeCloseTo(40, 5);
  });

  it("draws closed segments, part of the next one and nothing after it", () => {
    const html = renderToStaticMarkup(createElement(RingArcs, { total: 9, done: 7, partial: 0.5, size: 120, stroke: 12 }));
    expect(arcsIn(html)).toBe(8);
    expect(html).toContain('stroke-linecap="round"');
    const none = renderToStaticMarkup(createElement(RingArcs, { total: 5, done: 0, size: 60, stroke: 8 }));
    expect(arcsIn(none)).toBe(0);
  });

  it("draws the glow as a blurred copy of the arcs, like the homepage hero", () => {
    const html = renderToStaticMarkup(createElement(RingArcs, { total: 4, done: 3, partial: 0.62, size: 200, stroke: 20, glow: true }));
    expect(html).toContain('class="dr-glow"');
    expect(arcsIn(html)).toBe(8);
    for (const c of RING_COLORS) expect(html).toContain(c);
  });

  it("is read out as one sentence, with the drawing hidden from screen readers", () => {
    const html = renderToStaticMarkup(createElement(ClosingRing, { total: 9, done: 7, size: 120, stroke: 12, label: "7 of 9 moments closed today" }, "7"));
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="7 of 9 moments closed today"');
    expect(html).toContain('<svg class="dr cr-svg"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain('data-ring="7/9"');
  });

  it("keeps a control in the middle reachable when the ring holds one", () => {
    const html = renderToStaticMarkup(createElement(ClosingRing, { total: 6, done: 2, size: 200, stroke: 16, label: "2 of 6 parts of your day done", interactive: true }, createElement("button", null, "I'm OK")));
    expect(html).toContain('role="group"');
    expect(html).not.toMatch(/cr-center" aria-hidden="true"/);
  });

  it("the older single Ring now draws through the shared ring", () => {
    const html = renderToStaticMarkup(createElement(Ring, { value: 0.5, size: 52, stroke: 7, label: "3 of 6 doses given" }, "3/6"));
    expect(html).toContain('class="dr cr-svg"');
    expect(html).toContain('aria-label="3 of 6 doses given"');
    expect(arcsIn(html)).toBe(1);
  });

  it("appears without animation when the phone asks for reduced motion", () => {
    const css = read("src/components/ring.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\.cr-svg circle[^{]*\{\s*animation:\s*none/);
  });

  it("the homepage hero draws its day ring with the same component", () => {
    const landing = read("src/pages/Landing.tsx");
    expect(landing).toContain('import { RingArcs } from "../components/ring"');
    expect(landing).toMatch(/<RingArcs total=\{4\}/);
  });
});
