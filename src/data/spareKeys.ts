import type { State } from "./types";
import { audit, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";

// Sprint 52: who has a spare key (CC-507) and who can see that (CC-508).
// CC-507: Elder ticks who in the circle holds a spare key to her home. The page shows when she last changed it and
// says plainly that door codes and alarm codes are never stored here.
// CC-508: Guardian sees the list by default; Elder may let others see it too, and each holder sees that they're on it.
// Everyone else sees nothing at all. Every change is in the log.

export const NO_CODES = "Door codes and alarm codes are never stored here.";
export const NOBODY = "No one has a spare key yet.";

const active = (s: State) => new Set(s.members.filter((m) => m.status === "active" && m.role !== "elder").map((m) => m.id));

export const keyCandidates = (s: State) => s.members.filter((m) => m.status === "active" && m.role !== "elder");

/** Who may see the list besides Elder: active guardians, the people she picked, and holders (their own line). */
export function keyViewers(s: State) {
  const ok = active(s);
  const guardians = s.members.filter((m) => m.role === "guardian" && m.status === "active").map((m) => m.id);
  return [...new Set([...guardians, ...(s.settings.keysTo ?? [])])].filter((id) => ok.has(id));
}

export type KeysView = { holders: string[]; updatedBy?: string; updatedAt?: string } | { mine: true; updatedAt?: string } | null;

export function keysFor(s: State, viewer: string): KeysView {
  if (!can(s, viewer, "read", "spareKeys")) return null;
  const k = s.spareKeys;
  const holders = (k?.holders ?? []).filter((id) => active(s).has(id));
  if (roleOf(s, viewer) === "elder" || keyViewers(s).includes(viewer)) return { holders, updatedBy: k?.updatedBy, updatedAt: k?.updatedAt };
  if (holders.includes(viewer)) return { mine: true, updatedAt: k?.updatedAt };
  return null;
}

/** CC-507: Elder sets who holds a key. */
export function setHolders(s: State, by: string, ids: string[]) {
  if (!allowed(s, by, "write", "spareKeys")) return false;
  const ok = active(s);
  s.spareKeys = { holders: [...new Set(ids)].filter((id) => ok.has(id)), updatedBy: by, updatedAt: clock(s).toISOString() };
  audit(s, by, "updated", "who holds a spare key");
  return true;
}

/** CC-508: Elder sets who else may see the list. Guardian always can. */
export function setKeysTo(s: State, by: string, ids: string[]) {
  if (!allowed(s, by, "write", "spareKeys")) return false;
  const ok = active(s);
  s.settings = { ...s.settings, keysTo: [...new Set(ids)].filter((id) => ok.has(id)) };
  audit(s, by, "updated", "who sees the spare key list");
  return true;
}
