import type { FamilyVisit, State, VisitSwap } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, nameOf, personaOf, todayOf } from "./selectors";
import { liveVisits, visitWhen } from "./visits";
import { uid } from "../lib/time";

// Sprint 52: ask someone to take your visit (CC-513) and answering that ask (CC-514).
// CC-513: whoever planned a visit to Elder can ask one person, or anyone in the circle, to take it. One open ask per
// visit. The people asked get one calm note.
// CC-514: the first person to accept becomes the visitor; the visit keeps its day and time, and the asker hears once.
// Someone asked directly can decline; the asker hears once. An ask to anyone just stays open until someone accepts,
// the visit passes, or the asker withdraws it.

export const ANYONE = "anyone";
export const ASK = "Ask someone to take it";
export const TAKE = "I'll take it";
export const DECLINE = "I can't this time";
export const WAITING = "Waiting for someone to take it";

const swaps = (s: State) => s.visitSwaps ?? [];
const visitOf = (s: State, id: string) => liveVisits(s).find((v) => v.id === id && v.date >= todayOf(s));

export const openSwapFor = (s: State, visitId: string) => swaps(s).find((w) => w.visitId === visitId && w.status === "open" && !!visitOf(s, w.visitId));

export const swapCandidates = (s: State, by: string) =>
  s.members.filter((m) => m.status === "active" && m.id !== by && m.role !== "elder" && can(s, m.id, "write", "visits"));

/** CC-513: ask someone (or anyone) to take a visit you planned. */
export function askSwap(s: State, by: string, visitId: string, askedTo: string): VisitSwap | null {
  if (!allowed(s, by, "write", "visits")) return null;
  const v = visitOf(s, visitId);
  if (!v || v.by !== by || openSwapFor(s, visitId)) return null;
  const pool = swapCandidates(s, by).map((m) => m.id);
  if (askedTo !== ANYONE && !pool.includes(askedTo)) return null;
  const w: VisitSwap = { id: uid("swap"), visitId, askedTo, by, at: clock(s).toISOString(), status: "open" };
  (s.visitSwaps ??= []).push(w);
  audit(s, by, "created", "a request to take a visit to Elder");
  const to = (askedTo === ANYONE ? pool : [askedTo]).map(personaOf).filter((p): p is NonNullable<typeof p> => !!p);
  if (to.length) pushAlert(s, { key: `swap-${w.id}`, to, severity: "info", title: `${nameOf(s, by)} asked if someone can take their visit`, detail: visitWhen(v), link: "/app/visit-swaps" });
  return w;
}

/** Asks this viewer can answer: to them directly, or to anyone (not their own). */
export function asksFor(s: State, viewer: string): { swap: VisitSwap; visit: FamilyVisit }[] {
  if (!can(s, viewer, "write", "visits")) return [];
  return swaps(s)
    .filter((w) => w.status === "open" && w.by !== viewer && (w.askedTo === viewer || w.askedTo === ANYONE))
    .map((swap) => ({ swap, visit: visitOf(s, swap.visitId)! }))
    .filter((x) => !!x.visit);
}

export const myOpenAsks = (s: State, viewer: string) =>
  swaps(s).filter((w) => w.status === "open" && w.by === viewer).map((swap) => ({ swap, visit: visitOf(s, swap.visitId)! })).filter((x) => !!x.visit);

function tell(s: State, w: VisitSwap, title: string, v: FamilyVisit) {
  const p = personaOf(w.by);
  if (p) pushAlert(s, { key: `swap-${w.status}-${w.id}`, to: [p], severity: "info", title, detail: visitWhen(v), link: "/app/visit-swaps" });
}

/** CC-514: the first to accept takes the visit. */
export function acceptSwap(s: State, by: string, id: string) {
  const w = swaps(s).find((x) => x.id === id && x.status === "open");
  const v = w && visitOf(s, w.visitId);
  if (!w || !v || w.by === by || (w.askedTo !== ANYONE && w.askedTo !== by) || !allowed(s, by, "write", "visits")) return false;
  w.status = "accepted"; w.answeredBy = by; w.answeredAt = clock(s).toISOString();
  v.by = by; v.updatedAt = w.answeredAt;
  audit(s, by, "updated", "took over a visit to Elder");
  tell(s, w, `${nameOf(s, by)} will take your visit`, v);
  return true;
}

/** CC-514: someone asked directly says they can't. An ask to anyone can't be declined, only left. */
export function declineSwap(s: State, by: string, id: string) {
  const w = swaps(s).find((x) => x.id === id && x.status === "open" && x.askedTo === by);
  const v = w && visitOf(s, w.visitId);
  if (!w || !v) return false;
  w.status = "declined"; w.answeredBy = by; w.answeredAt = clock(s).toISOString();
  audit(s, by, "declined", "a request to take a visit to Elder");
  tell(s, w, `${nameOf(s, by)} can't take your visit this time`, v);
  return true;
}

export function withdrawSwap(s: State, by: string, id: string) {
  const w = swaps(s).find((x) => x.id === id && x.status === "open" && x.by === by);
  if (!w) return false;
  w.status = "withdrawn";
  audit(s, by, "removed", "a request to take a visit to Elder");
  return true;
}
