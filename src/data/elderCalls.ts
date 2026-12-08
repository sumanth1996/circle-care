import type { Member, State } from "./types";
import { activeAway } from "./away";
import type { Callable } from "../lib/voice";

// Sprint 41: who is on Elder's call screen (CC-69), shared by the call screen, her voice calls (CC-137) and her weekly
// calls (CC-141). Up to three people: the one she asked for first, then whoever covers while Guardian is away (CC-231),
// then her favorites in the circle's order. Only active members, never Elder herself.

export const CALL_SCREEN_MAX = 3;

/** CC-137 AC4: what Elder sees and hears when her voice call didn't match anyone on her call screen. */
export const DIDNT_CATCH = "I didn't catch that. Tap who you'd like to call.";

export function callList(s: State, first?: string | null): Member[] {
  const cover = activeAway(s)?.backupId;
  const all = s.members.filter((m) => m.status === "active" && m.role !== "elder" && (m.favorite || m.id === cover || m.id === first));
  const rank = (m: Member) => (m.id === first ? 0 : m.id === cover ? 1 : 2);
  return [...all].sort((a, b) => rank(a) - rank(b)).slice(0, CALL_SCREEN_MAX);
}

/** The names Elder might say for someone: "Family member", their full name, and how they're related ("Grandson"). */
export const callNames = (m: Member): Callable => ({ id: m.id, names: [m.short, m.name, m.relation.split(" · ")[0]] });

/** The phone link for a dummy number. */
export const telOf = (m: Pick<Member, "phone">) => `tel:${m.phone.replace(/[^+\d]/g, "")}`;
