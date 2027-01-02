// The closing ring's colours and segment lengths (CC-328), apart from the drawing, so the phone app draws the same ring
// (Sprint 72, CC-803).

/** The four colours of the day ring on the homepage, in order: morning I'm OK, doses, the caregiver visit, the evening recap. */
export const RING_COLORS = ["#FF9F6B", "#2BB59A", "#4F8DFF", "#8B7BF5"];

/** Segment length and gap in degrees for a ring of `total` segments. The gap shrinks as segments get shorter. */
export function ringGeometry(total: number) {
  const n = Math.max(1, Math.round(total));
  if (n === 1) return { n, gap: 0, seg: 360 };
  const each = 360 / n;
  const gap = Math.min(11.5, each * 0.28);
  return { n, gap, seg: each - gap };
}
