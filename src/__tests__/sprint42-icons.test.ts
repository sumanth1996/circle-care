// Sprint 42, CC-340: icons move on their own and glow softly in their colour. Each icon plays a motion of its own
// kind (a bell swings, a heart beats, a pill tips), again on hover or focus, urgent icons keep a slow pulse, and
// nothing moves when the phone asks for reduced motion. Only transform moves, so contrast never changes.
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Bell, HeartPulse, Pill, Sun, Siren, CalendarX2, Lamp } from "lucide-react";
import { motionFor, LOOPS, type IconMotion } from "../components/iconMotion";
import { IconTile, MotionIcon } from "../components/ui";

const CSS = readFileSync(resolve(__dirname, "../components/icon-motion.css"), "utf8");
const KINDS: IconMotion[] = ["swing", "beat", "tip", "turn", "hop", "pop", "bob", "drop", "pulse", "rise"];

describe("CC-340 each icon moves in its own way", () => {
  it("picks a motion from the icon itself, and lets anything else rise into place", () => {
    expect(motionFor(Bell)).toBe("swing");
    expect(motionFor(HeartPulse)).toBe("beat");
    expect(motionFor(Pill)).toBe("tip");
    expect(motionFor(Sun)).toBe("turn");
    expect(motionFor(CalendarX2)).toBe("drop");
    expect(motionFor(Siren)).toBe("pulse");
    expect(motionFor(Lamp)).toBe("rise");
    expect(LOOPS).toEqual(["pulse"]);
  });

  it("has a first and a replay keyframe for every kind, moving only transform", () => {
    for (const k of KINDS) {
      expect(CSS, k).toContain(`[data-motion="${k}"] { --ic-once: ic-${k}; --ic-again: ic-${k}-again; }`);
      for (const name of [`ic-${k}`, `ic-${k}-again`]) {
        const body = CSS.match(new RegExp(`@keyframes ${name} \\{(.*)\\}\\s*$`, "m"))?.[1] ?? "";
        expect(body, name).toContain("transform");
        expect(body, name).not.toMatch(/opacity|color|filter/);
      }
    }
    // Hover or focus on the row or button plays it again.
    expect(CSS).toMatch(/:is\(:hover, :focus-visible\) :is\(\[data-motion\] svg, svg\.ic-motion\) \{ animation-name: var\(--ic-again\); \}/);
  });

  it("glows in the icon's colour, and stops moving for reduced motion", () => {
    expect(CSS).toMatch(/drop-shadow\(0 0 3px color-mix\(in srgb, currentColor 42%, transparent\)\)/);
    const reduced = CSS.slice(CSS.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\[data-motion\] svg, svg\.ic-motion[^{]*\{ animation: none !important; \}/);
  });

  it("marks tiles and bare icons with their motion and colour", () => {
    const tile = renderToStaticMarkup(createElement(IconTile, { icon: Bell, color: "var(--guard)" }));
    expect(tile).toContain('data-motion="swing"');
    expect(tile).toContain("--ic:var(--guard)");
    const bare = renderToStaticMarkup(createElement(MotionIcon, { icon: HeartPulse }));
    expect(bare).toMatch(/<svg[^>]*class="lucide lucide-heart-pulse ic-motion"[^>]*data-motion="beat"|<svg[^>]*data-motion="beat"[^>]*class="[^"]*ic-motion/);
    expect(bare).toContain('aria-hidden="true"');
  });
});
