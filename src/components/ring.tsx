import type { CSSProperties, ReactNode } from "react";
import "./ring.css";

/* CC-328 (Sprint 42): the closing ring as one shared component.
   The website hero drew the day as a ring of arcs with round caps and a soft glow. Every screen that shows progress
   now draws it the same way: Guardian home, the setup checklist, Caregiver's shift bar, the demo tour, the weekly
   digest and the homepage itself. A ring is read out as one plain sentence ("7 of 9 moments closed today"), and it
   appears without animation when the phone asks for reduced motion. */

/** The four colours of the day ring on the homepage, in order: morning I'm OK, doses, the caregiver visit, the evening recap. */
export const RING_COLORS = ["#FF9F6B", "#2BB59A", "#4F8DFF", "#8B7BF5"];
export const RING_TRACK = "var(--ring-track, #E7E7EE)";

export type RingArcsProps = {
  /** How many segments the ring has. One segment is a plain progress ring with no gap. */
  total: number;
  /** Segments that are fully closed, counted from the top. */
  done: number;
  /** 0 to 1: how much of the next segment is filled. */
  partial?: number;
  size: number;
  stroke: number;
  glow?: boolean;
  /** One colour per segment. Defaults to the day-ring colours, repeated. */
  colors?: string[];
  track?: string;
  className?: string;
};

/** Segment length and gap in degrees for a ring of `total` segments. The gap shrinks as segments get shorter. */
export function ringGeometry(total: number) {
  const n = Math.max(1, Math.round(total));
  if (n === 1) return { n, gap: 0, seg: 360 };
  const each = 360 / n;
  const gap = Math.min(11.5, each * 0.28);
  return { n, gap, seg: each - gap };
}

/** The ring's SVG. Decorative on its own: the sentence lives on the wrapper (see ClosingRing). */
export function RingArcs({ total, done, partial = 0, size, stroke, glow = false, colors = RING_COLORS, track = RING_TRACK, className = "dr" }: RingArcsProps) {
  const c = size / 2;
  const r = c - stroke / 2 - 2;
  const { n, gap, seg } = ringGeometry(total);
  const each = 360 / n;
  const closed = Math.max(0, Math.min(n, Math.floor(done)));
  const part = Math.max(0, Math.min(1, partial));
  const arcs = Array.from({ length: n }, (_, i) => {
    const len = i < closed ? seg : i === closed ? seg * part : 0;
    // A full single-segment ring is drawn as a whole circle, so the round caps don't meet in a bump.
    const dash = n === 1 && len >= 360 ? "360 0" : `${len} ${360 - len}`;
    return len > 0 ? (
      <circle key={i} cx={c} cy={c} r={r} pathLength={360} style={{ stroke: colors[i % colors.length] }} strokeDasharray={dash} transform={`rotate(${-90 + gap / 2 + i * each} ${c} ${c})`} />
    ) : null;
  });
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={c} cy={c} r={r} fill="none" style={{ stroke: track }} strokeWidth={stroke} opacity={0.75} />
      {glow && <g className="dr-glow" fill="none" strokeWidth={stroke} strokeLinecap="round">{arcs}</g>}
      <g fill="none" strokeWidth={stroke} strokeLinecap="round">{arcs}</g>
    </svg>
  );
}

/** "7 of 9 moments closed today". Used when a screen gives no sentence of its own. */
export function ringSentence(done: number, total: number, noun = "steps", tail = "done") {
  return `${done} of ${total} ${noun} ${tail}`;
}

export type ClosingRingProps = Omit<RingArcsProps, "className"> & {
  /** The sentence a screen reader hears, such as "7 of 9 moments closed today". */
  label: string;
  /** Shown in the middle of the ring (a count, a button). Hidden from screen readers unless `interactive`. */
  children?: ReactNode;
  /** Set when the middle holds a control (Elder's I'm OK button), so it stays reachable. */
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
};

/** The closing ring: segments with round caps and the hero's soft glow, read out as one sentence. */
export function ClosingRing({ label, children, interactive = false, className = "", style, ...arcs }: ClosingRingProps) {
  const { size } = arcs;
  return (
    <div className={`cr ${className}`} style={{ width: size, height: size, ...style }} role={interactive ? "group" : "img"} aria-label={label} data-ring={`${Math.floor(arcs.done)}/${arcs.total}`}>
      <RingArcs {...arcs} className="dr cr-svg" />
      {children != null && <div className="cr-center" aria-hidden={interactive ? undefined : true}>{children}</div>}
    </div>
  );
}
