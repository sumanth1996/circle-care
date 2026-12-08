import type { State, CareSupply, HelpRequest, Member, SupplyCost } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, canSeeSupplyNames, roleOf, supplyNamesPeople } from "./policy";
import { clock, nameOf, todayOf } from "./selectors";
import { addDays, at as atTime, uid } from "../lib/time";
import { ELDER } from "./demo";
import { announce, helpCandidates } from "./help";

// Sprint 40: Shared Care Supplies (CC-322 – CC-324). Separate from medicine supply (CC-121).
// CC-322: a shared list of care supplies, like pads and gloves. Anyone who sees the names flags one as running low;
// low items show first, with who flagged them and when. The names say what care Elder needs, so only Elder and the
// people she picks under "Care supply names" see them (Guardian by default); everyone else sees only "Care supplies".
// The notification and the audit log never name an item. A paid caregiver sees and flags only while on shift.
// CC-323: Guardian turns a low item into a help request, "Pick up care supplies", to the people she picks. Whoever
// finishes it restocks the item and can add what it cost.
// CC-324: Elder and Guardian see each month's spend, by item. Family and caregivers never see costs. The Share button
// stays hidden until cost sharing (CC-169) is built.

/* ---------------- Wording ---------------- */

export const NAMES_HEADING = "Care supply names";
export const MASKED = "Care supplies";
export const LOW_TITLE = "Care supplies running low";
export const PICKUP_TITLE = "Pick up care supplies";
export const PICKUP_BUTTON = "Ask someone to pick it up";
export const NAME_MAX = 40;
/** CC-323: a cost up to $1,000.00, in cents. */
export const COST_MAX_CENTS = 100000;
/** CC-324: whether the month view offers Share. Off until cost sharing (CC-169) is built. */
export const SHARE_READY = false;

const iso = (s: State) => clock(s).toISOString();
const monthOf = (isoOrDate: string) => isoOrDate.slice(0, 7);

/** The list as stored, without items that were taken off it. */
export const suppliesOf = (s: State) => (s.careSupplies ?? []).filter((x) => !x.removedAt);
const find = (s: State, id: string) => suppliesOf(s).find((x) => x.id === id);

/* ---------------- CC-322: who sees the names ---------------- */

/** Who Elder can let see the names: active guardians, family members and caregivers. */
export const nameCandidates = (s: State): Member[] =>
  s.members.filter((m) => m.status === "active" && !m.textOnly && (m.role === "guardian" || m.role === "family" || m.role === "pro"));

export { canSeeSupplyNames, supplyNamesPeople };

/** CC-322: Elder picks who sees the names (Privacy Center). Only she can, and the audit log says so without names. */
export function setSupplyNamesTo(s: State, by: string, ids: string[]) {
  if (by !== ELDER) { audit(s, by, "denied", "change who sees the names of Elder's care supplies"); return false; }
  if (!allowed(s, by, "read", "careSupplies")) return false;
  const ok = new Set(nameCandidates(s).map((m) => m.id));
  s.settings = { ...s.settings, careSupplyNamesTo: [...new Set(ids)].filter((id) => ok.has(id)) };
  audit(s, by, "updated", "who sees the names of her care supplies");
  return true;
}

/* ---------------- CC-322: the list ---------------- */

/** Low items first, the one flagged longest ago on top; then the rest, A to Z. */
export function sorted(list: CareSupply[]) {
  const low = list.filter((x) => x.low).sort((a, b) => (a.lowAt ?? "").localeCompare(b.lowAt ?? ""));
  const rest = list.filter((x) => !x.low).sort((a, b) => a.name.localeCompare(b.name));
  return [...low, ...rest];
}

export type SupplyView =
  | { names: true; items: CareSupply[] }
  | { names: false; low: number; total: number };

/**
 * CC-322 criteria 1 and 2: what one person sees. With names, each item, low ones first. Without, only "Care supplies"
 * and how many are running low. Nothing for someone who can't read the list (a caregiver off shift).
 */
export function supplyView(s: State, viewer: string): SupplyView | null {
  if (!can(s, viewer, "read", "careSupplies")) return null;
  const list = suppliesOf(s);
  if (canSeeSupplyNames(s, viewer)) return { names: true, items: sorted(list) };
  return { names: false, low: list.filter((x) => x.low).length, total: list.length };
}

/** Whether the list shows in someone's menu: anyone who can read it right now (a caregiver only on shift). */
export const showsSupplies = (s: State, viewer: string) => can(s, viewer, "read", "careSupplies");

/** How many items are running low, for a menu badge. Someone without the names still gets the count. */
export function lowCount(s: State, viewer: string) {
  const v = supplyView(s, viewer);
  return !v ? 0 : v.names ? v.items.filter((x) => x.low).length : v.low;
}

/** Elder and Guardian add items. The audit log never says which. */
export function addSupply(s: State, by: string, name: string): CareSupply | null {
  if (!allowed(s, by, "write", "careSupplies")) return null;
  const n = name.trim().replace(/\s+/g, " ");
  if (!n || n.length > NAME_MAX) return null;
  if (suppliesOf(s).some((x) => x.name.toLowerCase() === n.toLowerCase())) return null;
  const it: CareSupply = { id: uid("cs"), name: n, by, at: iso(s), low: false };
  s.careSupplies = [...(s.careSupplies ?? []), it];
  audit(s, by, "created", "a care supply");
  return it;
}

/** Elder and Guardian take an item off the list. Its costs stay, so the month view can still name it. */
export function removeSupply(s: State, by: string, id: string) {
  if (!allowed(s, by, "write", "careSupplies")) return false;
  const it = find(s, id);
  if (!it) return false;
  it.removedAt = iso(s);
  audit(s, by, "removed", "a care supply");
  return true;
}

/** Whether someone can flag items or mark them restocked: they see the names and may respond right now. */
export const canFlag = (s: State, by: string) => canSeeSupplyNames(s, by) && can(s, by, "respond", "careSupplies");

/**
 * CC-322: "Running low". Guardian is told "Care supplies running low", with no item, unless she flagged it herself.
 * A paid caregiver can flag only while on shift (the matrix's pro@shift).
 */
export function flagLow(s: State, by: string, id: string) {
  if (!canSeeSupplyNames(s, by)) { audit(s, by, "denied", "respond careSupplies"); return false; }
  if (!allowed(s, by, "respond", "careSupplies")) return false;
  const it = find(s, id);
  if (!it || it.low) return false;
  it.low = true;
  it.lowBy = by;
  it.lowAt = iso(s);
  audit(s, by, "updated", "a care supply (running low)");
  if (roleOf(s, by) !== "guardian") {
    pushAlert(s, { key: `supplies-low-${it.id}-${it.lowAt}`, to: ["guardian"], severity: "info", title: LOW_TITLE, detail: `${nameOf(s, by)} flagged care supplies as running low. Open the list to see what.`, link: "/app/guardian/supplies" });
  }
  return true;
}

/** Someone who sees the names marks an item restocked by hand. */
export function markRestocked(s: State, by: string, id: string) {
  if (!canSeeSupplyNames(s, by)) { audit(s, by, "denied", "respond careSupplies"); return false; }
  if (!allowed(s, by, "respond", "careSupplies")) return false;
  const it = find(s, id);
  if (!it || !it.low) return false;
  Object.assign(it, { low: false, lowBy: undefined, lowAt: undefined, restockedBy: by, restockedAt: iso(s) });
  audit(s, by, "updated", "a care supply (restocked)");
  return true;
}

/* ---------------- CC-323: ask someone to pick it up ---------------- */

/** The item's pick-up request while it's still open or taken. */
export function openPickup(s: State, it: CareSupply): HelpRequest | undefined {
  const r = it.helpId ? (s.help ?? []).find((x) => x.id === it.helpId) : undefined;
  return r && (r.status === "open" || r.status === "claimed") ? r : undefined;
}

/** Who Guardian can ask: the same people as any help request. Each one's line says whether they'd see the item. */
export function pickupCandidates(s: State) {
  return helpCandidates(s).map((m) => ({ m, seesName: supplyNamesPeople(s).includes(m.id) }));
}

/** Whether someone may ask for a pick-up: Guardian (help requests are hers to post), who sees the names. */
export const canAskPickup = (s: State, by: string) => can(s, by, "write", "help") && canSeeSupplyNames(s, by);

/**
 * CC-323: "Ask someone to pick it up" on a low item. It becomes a help request (CC-209) titled "Pick up care supplies",
 * for today, to the people Guardian picks. Each is told by its safe name. No second request while one is open or taken.
 */
export function askPickup(s: State, by: string, id: string, audienceIds: string[]): HelpRequest | null {
  if (!canSeeSupplyNames(s, by)) { audit(s, by, "denied", "write help"); return null; }
  if (!allowed(s, by, "write", "help")) return null;
  const it = find(s, id);
  if (!it || !it.low || openPickup(s, it)) return null;
  const ok = new Set(helpCandidates(s).map((m) => m.id));
  const audience = [...new Set(audienceIds)].filter((x) => ok.has(x));
  if (!audience.length) return null;
  const now = iso(s);
  const r: HelpRequest = {
    id: uid("help"), kind: "groceries", title: PICKUP_TITLE, note: "", date: todayOf(s), time: "12:00", anyTime: true, supplyId: it.id,
    audience, by, at: now, status: "open", rev: 1, history: [{ at: now, by, change: "Posted" }],
  };
  s.help = [...(s.help ?? []), r];
  it.helpId = r.id;
  audit(s, by, "created", "a help request");
  announce(s, r, `new-${r.id}`);
  return r;
}

/* ---------------- CC-323, CC-324: what it cost ---------------- */

/** Dollars and cents typed by a person, like "12.50" or "$12", to cents. Null when it isn't a price. */
export function parseCost(text: string): number | null {
  const t = text.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100);
  return cents > 0 && cents <= COST_MAX_CENTS ? cents : null;
}

export const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const costsOf = (s: State) => s.supplyCosts ?? [];

/**
 * CC-323 criterion 2: after a pick-up is done, the person who did it (or Elder or Guardian) can add what it cost, once.
 * Not for a request that's still open, or one finished more than 30 days ago.
 */
export function canAddPickupCost(s: State, viewer: string, r: HelpRequest) {
  if (!r.supplyId || r.status !== "done" || !r.closedAt) return false;
  if (costsOf(s).some((c) => c.helpId === r.id)) return false;
  if (new Date(r.closedAt).getTime() < addDays(clock(s), -30).getTime()) return false;
  if (!can(s, viewer, "write", "careSupplies.cost")) return false;
  const role = roleOf(s, viewer);
  return r.doneBy === viewer || role === "elder" || role === "guardian";
}

function pushCost(s: State, by: string, supplyId: string, cents: number, month: string, helpId?: string): SupplyCost {
  const c: SupplyCost = { id: uid("sc"), supplyId, cents, month, by, at: iso(s), ...(helpId ? { helpId } : {}) };
  s.supplyCosts = [...costsOf(s), c];
  audit(s, by, "created", "a care supply cost");
  return c;
}

/** CC-323: the cost of a finished pick-up. It counts in the month it was done. Family member never sees it again. */
export function addPickupCost(s: State, by: string, helpId: string, cents: number) {
  const r = (s.help ?? []).find((x) => x.id === helpId);
  if (!r || !canAddPickupCost(s, by, r)) { audit(s, by, "denied", "write careSupplies.cost"); return null; }
  if (!Number.isInteger(cents) || cents <= 0 || cents > COST_MAX_CENTS) return null;
  return pushCost(s, by, r.supplyId!, cents, monthOf(r.closedAt!), r.id);
}

/** CC-324: Elder or Guardian add a cost for an item they bought themselves. It counts in this month. */
export function addCost(s: State, by: string, supplyId: string, cents: number) {
  const role = roleOf(s, by);
  if (role !== "elder" && role !== "guardian") { audit(s, by, "denied", "write careSupplies.cost"); return null; }
  if (!allowed(s, by, "write", "careSupplies.cost")) return null;
  if (!find(s, supplyId) || !Number.isInteger(cents) || cents <= 0 || cents > COST_MAX_CENTS) return null;
  return pushCost(s, by, supplyId, cents, monthOf(todayOf(s)));
}

/* ---------------- CC-324: the month view ---------------- */

export type MonthSpend = { month: string; total: number; items: { supplyId: string; name: string; cents: number }[] };

/** Months with a cost, and this month, newest first. */
export function spendMonths(s: State) {
  return [...new Set([monthOf(todayOf(s)), ...costsOf(s).map((c) => c.month)])].sort().reverse();
}

/**
 * CC-324: one month's total and each item's cost, A to Z, for Elder and Guardian only. Someone who can't see the
 * names (Guardian, if Elder took her off) sees the total as one "Care supplies" line.
 */
export function monthSpend(s: State, viewer: string, month: string): MonthSpend | null {
  if (!can(s, viewer, "read", "careSupplies.cost")) return null;
  const list = costsOf(s).filter((c) => c.month === month);
  const total = list.reduce((n, c) => n + c.cents, 0);
  if (!canSeeSupplyNames(s, viewer)) return { month, total, items: total ? [{ supplyId: "", name: MASKED, cents: total }] : [] };
  const by = new Map<string, number>();
  for (const c of list) by.set(c.supplyId, (by.get(c.supplyId) ?? 0) + c.cents);
  const items = [...by.entries()].map(([supplyId, cents]) => ({ supplyId, cents, name: (s.careSupplies ?? []).find((x) => x.id === supplyId)?.name ?? "Removed item" }));
  return { month, total, items: items.sort((a, b) => a.name.localeCompare(b.name)) };
}

export const monthLabel = (month: string) => atTime(`${month}-01`, "12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });
