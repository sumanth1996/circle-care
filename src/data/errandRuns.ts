import type { ErrandItem, ErrandPlace, ErrandRun, State } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, canSeeSupplyNames } from "./policy";
import { clock, nameOf, personaOf, todayOf } from "./selectors";
import { suppliesOf } from "./careSupplies";
import { hm, toMin, uid } from "../lib/time";

// Sprint 52: I'm going out, anything to pick up? (CC-515) and the list itself (CC-516).
// CC-515: anyone in the circle says they're going to the pharmacy, the grocery store, the hardware store or somewhere
// else, and until when they'll take requests. After that time the run closes by itself. No prices or addresses.
// CC-516: people add things in a few words, or pick from Elder's care supplies (named only to people who may see
// those names). The runner ticks each one Picked up. What's on the list never goes into the log or an alert.

export const PLACE_LABEL: Record<ErrandPlace, string> = { pharmacy: "Pharmacy", grocery: "Grocery store", hardware: "Hardware store", other: "Somewhere else" };
export const ITEM_MAX = 60;
export const MAX_ITEMS = 20;
export const CLOSED = "This run has closed.";
export const NONE = "No one is going out right now.";
export const SUPPLY_MASKED = "A care supply";

const runs = (s: State) => s.errands ?? [];
const nowMin = (s: State) => toMin(hm(clock(s)));

export const isOpen = (s: State, r: ErrandRun) => !r.closedAt && r.date === todayOf(s) && toMin(r.until) > nowMin(s);

/** Open runs first (soonest closing on top), then today's closed ones. */
export function runsFor(s: State, viewer: string): ErrandRun[] {
  if (!can(s, viewer, "read", "errands")) return [];
  const today = runs(s).filter((r) => r.date === todayOf(s));
  return [...today.filter((r) => isOpen(s, r)).sort((a, b) => a.until.localeCompare(b.until)), ...today.filter((r) => !isOpen(s, r))];
}

export function itemProblem(text: string) {
  const t = text.trim();
  if (!t) return "Write what to pick up.";
  if (t.length > ITEM_MAX) return `Keep it to ${ITEM_MAX} characters.`;
  if (/[$£€]\s*\d|\d+\.\d{2}\b/.test(t)) return "Leave prices off the list.";
  if (/\b\d{1,5}\s+\w+\s+(street|st|road|rd|avenue|ave|lane|ln|drive|dr|blvd|way)\b/i.test(t)) return "Leave addresses off the list.";
  return null;
}

/** CC-515: start a run. One open run per person. */
export function startRun(s: State, by: string, place: ErrandPlace, until: string): ErrandRun | null {
  if (!allowed(s, by, "write", "errands") || !(place in PLACE_LABEL)) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(until) || toMin(until) <= nowMin(s)) return null;
  if (runs(s).some((r) => r.by === by && isOpen(s, r))) return null;
  const r: ErrandRun = { id: uid("run"), place, until, date: todayOf(s), by, at: clock(s).toISOString(), items: [] };
  (s.errands ??= []).push(r);
  audit(s, by, "created", "an errand run");
  const to = s.members.filter((m) => m.status === "active" && m.id !== by).map((m) => personaOf(m.id)).filter((p): p is NonNullable<typeof p> => !!p);
  if (to.length) pushAlert(s, { key: `errand-${r.id}`, to, severity: "info", title: `${nameOf(s, by)} is going out`, detail: "Add anything you'd like picked up.", link: "/app/errands" });
  return r;
}

const openRun = (s: State, id: string) => runs(s).find((r) => r.id === id && isOpen(s, r));

/** CC-516: add one thing, in a few words or from the care supplies. */
export function addItem(s: State, by: string, runId: string, input: { text?: string; supplyId?: string }): ErrandItem | null {
  const r = openRun(s, runId);
  if (!r || !allowed(s, by, "write", "errands") || r.items.length >= MAX_ITEMS) return null;
  let text = input.text ?? "";
  if (input.supplyId) {
    const sup = canSeeSupplyNames(s, by) ? suppliesOf(s).find((x) => x.id === input.supplyId) : undefined;
    if (!sup) return null;
    text = sup.name;
  }
  if (itemProblem(text)) return null;
  const it: ErrandItem = { id: uid("eri"), text: text.trim(), supplyId: input.supplyId, by, at: clock(s).toISOString() };
  r.items.push(it);
  audit(s, by, "updated", "an errand run (item added)");
  return it;
}

/** How an item reads for this viewer: a care supply's name only to those who may see it. */
export const itemText = (s: State, viewer: string, it: ErrandItem) => (it.supplyId && !canSeeSupplyNames(s, viewer) && it.by !== viewer ? SUPPLY_MASKED : it.text);

/** CC-516: the runner ticks an item picked up (or not). */
export function togglePicked(s: State, by: string, runId: string, itemId: string) {
  const r = runs(s).find((x) => x.id === runId && x.date === todayOf(s));
  const it = r?.items.find((x) => x.id === itemId);
  if (!r || !it || r.by !== by || !allowed(s, by, "write", "errands")) return false;
  if (it.pickedAt) { it.pickedAt = undefined; it.pickedBy = undefined; } else { it.pickedAt = clock(s).toISOString(); it.pickedBy = by; }
  audit(s, by, "updated", "an errand run (item ticked)");
  return true;
}

export function closeRun(s: State, by: string, id: string) {
  const r = openRun(s, id);
  if (!r || r.by !== by) return false;
  r.closedAt = clock(s).toISOString(); r.closedBy = by;
  audit(s, by, "updated", "an errand run (closed)");
  return true;
}

export const supplyChoices = (s: State, viewer: string) => (canSeeSupplyNames(s, viewer) ? suppliesOf(s) : []);
