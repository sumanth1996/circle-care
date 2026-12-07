import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

/* Sprint 44 (CC-354, CC-355): the Circle Care logo, unchanged, that moves and glows like the Sprint 42 icons.
   - intro (the default): when the logo appears the ring draws itself from the top, the three circle dots travel along
     it into their places one after another, the centre dot blooms, and each dot glows in its own colour. A logo that
     starts out of view (the website footer) waits and plays a turn of the circle when it scrolls into view.
   - Hovering or keyboard-focusing the link or button it sits in, or hovering the logo, turns the circle once again.
   - loop: while a screen downloads, the dots keep circling and the centre breathes (a loader is the one place it loops).
   - calm: the privacy cover. It starts as the whole logo and only breathes, so an app switcher never shows half of it.
   Nothing moves when the phone asks for reduced motion; the glow stays. The motion is plain CSS in logo-motion.css. */

export type LogoMotion = "intro" | "loop" | "calm";

const RING = { r: 18, stroke: "#DCE6FB" };
const CORE = { r: 8.5, fill: "#FF9F0A" };
const MEMBERS = [
  { cx: 32, cy: 14, fill: "#5E5CE6" },
  { cx: 47.6, cy: 41, fill: "#30B0C7" },
  { cx: 16.4, cy: 41, fill: "#0071E3" },
];
/** How long the intro and the turn take, so the logo can settle back to rest (and a hover-out doesn't replay it). */
export const LOGO_PLAY_MS = 1800;

type Play = "intro" | "greet" | "rest";

export function Logo({ size = 28, motion = "intro" }: { size?: number; motion?: LogoMotion }) {
  const ref = useRef<SVGSVGElement>(null);
  const glow = `cc-glow-${useId().replace(/[^\w-]/g, "")}`;
  const [play, setPlay] = useState<Play>(motion === "intro" ? "intro" : "rest");

  // A logo out of view when the page opens (the footer) skips the intro, then turns once when it scrolls into view.
  useEffect(() => {
    const el = ref.current;
    if (motion !== "intro" || !el || typeof IntersectionObserver === "undefined") return;
    let first = true;
    const io = new IntersectionObserver((entries) => {
      const seen = entries.some((e) => e.isIntersecting);
      if (first) {
        first = false;
        if (seen) io.disconnect();
        else setPlay("rest");
        return;
      }
      if (seen) {
        setPlay("greet");
        io.disconnect();
      }
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [motion]);

  useEffect(() => {
    if (play === "rest") return;
    const t = window.setTimeout(() => setPlay("rest"), LOGO_PLAY_MS);
    return () => window.clearTimeout(t);
  }, [play]);

  const halo = { filter: `url(#${glow})`, opacity: 0.4 };
  return (
    <svg
      ref={ref}
      className="cc-logo"
      data-logo-motion={motion}
      data-logo-play={motion === "intro" && play !== "rest" ? play : undefined}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      style={{ flex: "none", overflow: "visible" }}
    >
      <defs>
        <filter id={glow} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      <circle className="cc-ring" cx="32" cy="32" r={RING.r} fill="none" stroke={RING.stroke} strokeWidth="3.5" transform="rotate(-90 32 32)" />
      <g className="cc-core">
        <circle className="cc-halo" cx="32" cy="32" r={CORE.r + 1.5} fill={CORE.fill} {...halo} />
        <circle cx="32" cy="32" r={CORE.r} fill={CORE.fill} />
      </g>
      {MEMBERS.map((m, i) => (
        <g key={m.fill} className="cc-seat" style={{ "--i": i } as CSSProperties}>
          <g className="cc-dot">
            <circle className="cc-halo" cx={m.cx} cy={m.cy} r="6.5" fill={m.fill} {...halo} />
            <circle cx={m.cx} cy={m.cy} r="5" fill={m.fill} />
          </g>
        </g>
      ))}
    </svg>
  );
}
