import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
// The demo seed reads the real time of day, and the store stamps times from the real clock plus the demo offset, so a
// test that compares a saved time with clock(s) could be a millisecond out. The real clock is frozen at 2 PM on
// Monday Jan 11, 2027, so every run sees the same seed, the same months and the same times.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 11, 14, 0));
});
afterEach(() => { vi.useRealTimers(); });
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { applySettings, evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { can, MATRIX } from "../data/policy";
import { claimHelp, finishHelp, helpBoard, helpView } from "../data/help";
import {
  COST_MAX_CENTS, LOW_TITLE, MASKED, NAMES_HEADING, PICKUP_BUTTON, PICKUP_TITLE, SHARE_READY,
  addCost, addPickupCost, addSupply, askPickup, canAddPickupCost, canAskPickup, canFlag, canSeeSupplyNames, flagLow, lowCount,
  markRestocked, money, monthLabel, monthSpend, openPickup, parseCost, pickupCandidates, removeSupply, setSupplyNamesTo,
  showsSupplies, sorted, spendMonths, suppliesOf, supplyNamesPeople, supplyView,
} from "../data/careSupplies";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { CareSupply, State } from "../data/types";

// Sprint 40: Shared Care Supplies (CC-322 – CC-324). Dummy profiles only. Times are pinned to noon unless a test says otherwise.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
/** Elder hasn't chosen who sees the names yet (the demo has chosen Guardian and Caregiver). */
const fresh = () => { const s = noon(); delete s.settings.careSupplyNamesTo; return s; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const keyed = (s: State, prefix: string) => s.alerts.filter((a) => a.key?.startsWith(prefix));
const item = (s: State, name: string) => suppliesOf(s).find((x) => x.name === name) as CareSupply;
/** Caregiver checks in today, so she's on shift. */
const onShift = (s: State) => {
  const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === todayOf(s));
  if (v) { v.checkIn = clock(s).toISOString(); v.checkOut = undefined; }
  else s.visits.push({ id: "v-test", shiftId: s.shifts.find((x) => x.caregiverId === CAREGIVER)!.id, caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() });
  return s;
};
const offShift = (s: State) => { s.visits = s.visits.filter((x) => !(x.caregiverId === CAREGIVER && x.date === todayOf(s))); return s; };
/** Every place an item name must never reach: alerts, help request titles and the audit log. */
const leaks = (s: State, name: string) => [
  ...s.alerts.filter((a) => `${a.title} ${a.detail ?? ""}`.toLowerCase().includes(name.toLowerCase())).map((a) => `alert ${a.key}`),
  ...(s.help ?? []).filter((r) => (r.title ?? "").toLowerCase().includes(name.toLowerCase())).map((r) => `help ${r.id}`),
  ...s.audit.filter((e) => e.resource.toLowerCase().includes(name.toLowerCase())).map((e) => `audit ${e.resource}`),
];

/* ---------------- CC-322: the shared list ---------------- */

describe("Shared care supplies list (CC-322)", () => {
  it("is its own resource, separate from medicine supply: Elder and Guardian write, everyone reads, a caregiver only on shift", () => {
    expect(MATRIX.careSupplies).toEqual({ read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian"], respond: ["elder", "guardian", "family", "pro@shift"] });
    expect(MATRIX.supply).toBeDefined();
    expect(NAMES_HEADING).toBe("Care supply names");
    expect(MASKED).toBe("Care supplies");
  });

  it("AC2: Given Elder hasn't chosen yet, When the list is first used, Then only Elder and Guardian see item names", () => {
    const s = onShift(fresh());
    expect(supplyNamesPeople(s)).toEqual([GUARDIAN]);
    for (const who of [ELDER, GUARDIAN]) {
      const v = supplyView(s, who)!;
      expect(v.names).toBe(true);
      if (v.names) expect(v.items.map((x) => x.name)).toContain("Pads");
    }
    for (const who of [FAMILY, CAREGIVER]) {
      const v = supplyView(s, who)!;
      expect(v).toEqual({ names: false, low: 1, total: 3 });
      expect(JSON.stringify(v)).not.toMatch(/Pads|gloves|Wipes/i);
      expect(canSeeSupplyNames(s, who)).toBe(false);
      expect(canFlag(s, who)).toBe(false);
    }
  });

  it("AC1: Given Caregiver marks pads as running low, Then the people Elder picked see the name, and everyone else sees only \"Care supplies\"", () => {
    const s = onShift(fresh());
    expect(setSupplyNamesTo(s, ELDER, [GUARDIAN, CAREGIVER])).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "updated", resource: "who sees the names of her care supplies" });
    expect(flagLow(s, CAREGIVER, item(s, "Pads").id)).toBe(true);
    for (const who of [ELDER, GUARDIAN, CAREGIVER]) {
      const v = supplyView(s, who)!;
      expect(v.names && v.items.find((x) => x.name === "Pads")?.low).toBe(true);
    }
    const family = supplyView(s, FAMILY)!;
    expect(family).toEqual({ names: false, low: 2, total: 3 });
    expect(lowCount(s, FAMILY)).toBe(2);
    expect(lowCount(s, GUARDIAN)).toBe(2);
    // Family member can't flag an item he can't see, and the refusal is audited.
    expect(flagLow(s, FAMILY, item(s, "Disposable gloves").id)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    expect(item(s, "Disposable gloves").low).toBe(false);
  });

  it("only Elder chooses who sees the names, never through settings, and only active circle members can be picked", () => {
    const s = fresh();
    expect(setSupplyNamesTo(s, GUARDIAN, [GUARDIAN, FAMILY])).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "change who sees the names of Elder's care supplies" });
    applySettings(s, GUARDIAN, { careSupplyNamesTo: [FAMILY] });
    applySettings(s, ELDER, { careSupplyNamesTo: [FAMILY] });
    expect(s.settings.careSupplyNamesTo).toBeUndefined();
    setSupplyNamesTo(s, ELDER, [FAMILY, "m-respite", "nobody", ELDER]);
    expect(s.settings.careSupplyNamesTo).toEqual([FAMILY]);
    // Elder can take Guardian off too; then Guardian sees only "Care supplies".
    expect(canSeeSupplyNames(s, GUARDIAN)).toBe(false);
    expect(supplyView(s, GUARDIAN)!.names).toBe(false);
    expect(canSeeSupplyNames(s, ELDER)).toBe(true);
  });

  it("AC3: Given items are flagged low, When Guardian opens the list, Then low items show first, oldest flag on top, with who flagged them and when", () => {
    const s = onShift(noon());
    const v = supplyView(s, GUARDIAN)!;
    expect(v.names).toBe(true);
    if (!v.names) return;
    expect(v.items.map((x) => x.name)).toEqual(["Wipes", "Disposable gloves", "Pads"]);
    expect(v.items[0]).toMatchObject({ low: true, lowBy: CAREGIVER });
    expect(ymd(new Date(v.items[0].lowAt!))).toBe(ymd(addDays(clock(s), -1)));
    at(s, "12:30");
    flagLow(s, CAREGIVER, item(s, "Pads").id);
    expect(sorted(suppliesOf(s)).map((x) => x.name)).toEqual(["Wipes", "Pads", "Disposable gloves"]);
    expect(item(s, "Pads")).toMatchObject({ lowBy: CAREGIVER, lowAt: clock(s).toISOString() });
  });

  it("AC4: Given a notification is sent, Then it names no item, only \"Care supplies running low\"", () => {
    const s = onShift(noon());
    flagLow(s, CAREGIVER, item(s, "Pads").id);
    const [a, ...rest] = keyed(s, "supplies-low-");
    expect(rest).toHaveLength(0);
    expect(a).toMatchObject({ to: ["guardian"], severity: "info", title: LOW_TITLE, link: "/app/guardian/supplies" });
    expect(LOW_TITLE).toBe("Care supplies running low");
    expect(a.detail).toBe("Caregiver flagged care supplies as running low. Open the list to see what.");
    expect(leaks(s, "Pads")).toEqual([]);
    // Guardian flagging it herself isn't told about it.
    markRestocked(s, GUARDIAN, item(s, "Pads").id);
    flagLow(s, GUARDIAN, item(s, "Pads").id);
    expect(keyed(s, "supplies-low-")).toHaveLength(1);
  });

  it("AC5: Given a paid caregiver, Then they see and flag items only while on shift", () => {
    const s = offShift(noon());
    expect(supplyView(s, CAREGIVER)).toBeNull();
    expect(showsSupplies(s, CAREGIVER)).toBe(false);
    expect(flagLow(s, CAREGIVER, item(s, "Pads").id)).toBe(false);
    expect(item(s, "Pads").low).toBe(false);
    onShift(s);
    expect(showsSupplies(s, CAREGIVER)).toBe(true);
    expect(supplyView(s, CAREGIVER)!.names).toBe(true);
    expect(flagLow(s, CAREGIVER, item(s, "Pads").id)).toBe(true);
  });

  it("Elder and Guardian add and remove items; no duplicates; nobody else can; the audit log never names one", () => {
    const s = onShift(noon());
    expect(addSupply(s, GUARDIAN, "  Barrier   cream ")).toMatchObject({ name: "Barrier cream", low: false, by: GUARDIAN });
    expect(addSupply(s, ELDER, "barrier cream")).toBeNull();
    expect(addSupply(s, ELDER, "x".repeat(41))).toBeNull();
    expect(addSupply(s, ELDER, "Bed pads")).not.toBeNull();
    expect(addSupply(s, FAMILY, "Mouthwash")).toBeNull();
    expect(addSupply(s, CAREGIVER, "Mouthwash")).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "denied" });
    expect(removeSupply(s, FAMILY, item(s, "Bed pads").id)).toBe(false);
    expect(removeSupply(s, ELDER, item(s, "Bed pads").id)).toBe(true);
    expect(suppliesOf(s).map((x) => x.name)).not.toContain("Bed pads");
    expect(leaks(s, "cream")).toEqual([]);
    expect(leaks(s, "Bed pads")).toEqual([]);
  });

  it("follows Pause sharing: family loses the list, Guardian keeps it", () => {
    const s = noon();
    applySettings(s, ELDER, { sharingPaused: true });
    expect(supplyView(s, FAMILY)).toBeNull();
    expect(supplyView(s, GUARDIAN)!.names).toBe(true);
  });

  it("marks an item restocked by hand, for people who see the names", () => {
    const s = onShift(noon());
    expect(markRestocked(s, FAMILY, item(s, "Wipes").id)).toBe(false);
    expect(markRestocked(s, CAREGIVER, item(s, "Wipes").id)).toBe(true);
    expect(item(s, "Wipes")).toMatchObject({ low: false, lowBy: undefined, restockedBy: CAREGIVER, restockedAt: clock(s).toISOString() });
  });
});

/* ---------------- CC-323: ask someone to pick it up ---------------- */

describe("Turn a low supply into a help request (CC-323)", () => {
  it("AC1: Guardian's request goes to the people she picks, titled \"Pick up care supplies\" for anyone not allowed item names", () => {
    const s = onShift(noon());
    expect(PICKUP_BUTTON).toBe("Ask someone to pick it up");
    expect(canAskPickup(s, GUARDIAN)).toBe(true);
    expect(canAskPickup(s, FAMILY)).toBe(false);
    expect(pickupCandidates(s).map(({ m, seesName }) => [m.id, seesName])).toEqual(expect.arrayContaining([[FAMILY, false], [CAREGIVER, true]]));
    const wipes = item(s, "Wipes");
    const r = askPickup(s, GUARDIAN, wipes.id, [FAMILY, CAREGIVER, ELDER, "nobody"])!;
    expect(r).toMatchObject({ kind: "groceries", title: PICKUP_TITLE, date: todayOf(s), anyTime: true, supplyId: wipes.id, audience: [FAMILY, CAREGIVER], status: "open" });
    expect(PICKUP_TITLE).toBe("Pick up care supplies");
    expect(wipes.helpId).toBe(r.id);
    expect(openPickup(s, wipes)?.id).toBe(r.id);
    // Each person sees it by what they're allowed to see.
    expect(helpView(s, FAMILY, r).title).toBe("Pick up care supplies");
    expect(helpView(s, CAREGIVER, r).title).toBe("Pick up wipes");
    expect(helpView(s, GUARDIAN, r).title).toBe("Pick up wipes");
    expect(helpBoard(s, FAMILY).map((x) => x.id)).toContain(r.id);
    // The new-request alert uses the safe title only.
    const a = keyed(s, `help-new-${r.id}`)[0];
    expect(a.detail).toContain("Pick up care supplies");
    expect(leaks(s, "Wipes")).toEqual([]);
    // Off shift, Caregiver sees the safe title too.
    offShift(s);
    expect(helpView(s, CAREGIVER, r).title).toBe("Pick up care supplies");
  });

  it("isn't offered for an item that isn't low, nor by anyone but Guardian, nor with nobody picked", () => {
    const s = onShift(noon());
    expect(askPickup(s, GUARDIAN, item(s, "Pads").id, [FAMILY])).toBeNull();
    expect(askPickup(s, FAMILY, item(s, "Wipes").id, [FAMILY])).toBeNull();
    expect(askPickup(s, CAREGIVER, item(s, "Wipes").id, [FAMILY])).toBeNull();
    expect(askPickup(s, GUARDIAN, item(s, "Wipes").id, [])).toBeNull();
    expect(s.help?.some((r) => r.supplyId)).toBe(false);
  });

  it("AC2: Given Family member claims it and marks it done, Then the item is no longer low, and he can add what it cost, which only Elder and Guardian see", () => {
    const s = onShift(noon());
    const r = askPickup(s, GUARDIAN, item(s, "Wipes").id, [FAMILY])!;
    expect(claimHelp(s, FAMILY, r.id, r.rev).ok).toBe(true);
    expect(canAddPickupCost(s, FAMILY, r)).toBe(false);
    expect(finishHelp(s, FAMILY, r.id)).toBe(true);
    expect(item(s, "Wipes")).toMatchObject({ low: false, lowBy: undefined, lowAt: undefined, restockedBy: FAMILY, restockedAt: r.closedAt });
    expect(openPickup(s, item(s, "Wipes"))).toBeUndefined();
    // The cost: once, by the person who did it (or Elder or Guardian), never by someone else.
    expect(canAddPickupCost(s, FAMILY, r)).toBe(true);
    expect(canAddPickupCost(s, CAREGIVER, r)).toBe(false);
    expect(addPickupCost(s, CAREGIVER, r.id, 999)).toBeNull();
    expect(addPickupCost(s, FAMILY, r.id, 1349)).toMatchObject({ supplyId: item(s, "Wipes").id, cents: 1349, helpId: r.id, by: FAMILY, month: todayOf(s).slice(0, 7) });
    expect(canAddPickupCost(s, FAMILY, r)).toBe(false);
    expect(addPickupCost(s, FAMILY, r.id, 100)).toBeNull();
    // Only Elder and Guardian see it.
    expect(monthSpend(s, FAMILY, todayOf(s).slice(0, 7))).toBeNull();
    const g = monthSpend(s, GUARDIAN, todayOf(s).slice(0, 7))!;
    expect(g.items.find((x) => x.name === "Wipes")?.cents).toBe(1349);
    expect(monthSpend(s, ELDER, todayOf(s).slice(0, 7))!.total).toBe(g.total);
    expect(leaks(s, "Wipes")).toEqual([]);
  });

  it("doesn't take a cost for a request more than 30 days old, or one that isn't a pick-up", () => {
    const s = onShift(noon());
    const r = askPickup(s, GUARDIAN, item(s, "Wipes").id, [FAMILY])!;
    claimHelp(s, FAMILY, r.id, r.rev);
    finishHelp(s, FAMILY, r.id);
    r.closedAt = addDays(clock(s), -31).toISOString();
    expect(canAddPickupCost(s, FAMILY, r)).toBe(false);
    expect(canAddPickupCost(s, FAMILY, { ...r, supplyId: undefined, closedAt: clock(s).toISOString() })).toBe(false);
  });

  it("AC3: Given an item already has an open restock request, When someone flags it low again, Then no second request is made", () => {
    const s = onShift(noon());
    const wipes = item(s, "Wipes");
    const r = askPickup(s, GUARDIAN, wipes.id, [FAMILY])!;
    expect(askPickup(s, GUARDIAN, wipes.id, [CAREGIVER])).toBeNull();
    // Restocked by hand, then flagged again while the pick-up is still open: still one request.
    markRestocked(s, CAREGIVER, wipes.id);
    expect(flagLow(s, CAREGIVER, wipes.id)).toBe(true);
    expect(askPickup(s, GUARDIAN, wipes.id, [CAREGIVER])).toBeNull();
    // Taken by Family member, it's still open.
    claimHelp(s, FAMILY, r.id, r.rev);
    expect(askPickup(s, GUARDIAN, wipes.id, [CAREGIVER])).toBeNull();
    expect((s.help ?? []).filter((x) => x.supplyId === wipes.id)).toHaveLength(1);
    // Once it's done, a new low flag can get a new request.
    finishHelp(s, FAMILY, r.id);
    flagLow(s, CAREGIVER, wipes.id);
    expect(askPickup(s, GUARDIAN, wipes.id, [FAMILY])).not.toBeNull();
    expect((s.help ?? []).filter((x) => x.supplyId === wipes.id)).toHaveLength(2);
  });
});

/* ---------------- CC-324: the month view ---------------- */

describe("Monthly care supplies spend (CC-324)", () => {
  it("AC1: Given restocks logged with a cost, When Guardian opens the month view, Then she sees the month's total and each item's cost", () => {
    const s = noon();
    const months = spendMonths(s);
    const thisMonth = todayOf(s).slice(0, 7);
    expect(months[0]).toBe(thisMonth);
    expect(months).toHaveLength(2);
    const last = monthSpend(s, GUARDIAN, months[1])!;
    expect(last).toMatchObject({ total: 2499 + 1150 });
    expect(last.items).toEqual([
      { supplyId: item(s, "Disposable gloves").id, name: "Disposable gloves", cents: 1150 },
      { supplyId: item(s, "Pads").id, name: "Pads", cents: 2499 },
    ]);
    expect(money(last.total)).toBe("$36.49");
    expect(monthSpend(s, GUARDIAN, thisMonth)).toMatchObject({ total: 875, items: [{ name: "Disposable gloves", cents: 875 }] });
    expect(monthLabel("2027-06")).toBe("June 2027");
  });

  it("AC2: Given a family member or caregiver, Then they never see costs; only Elder and Guardian do", () => {
    const s = onShift(noon());
    expect(MATRIX["careSupplies.cost"].read).toEqual(["elder", "guardian"]);
    for (const who of [FAMILY, CAREGIVER]) {
      expect(can(s, who, "read", "careSupplies.cost")).toBe(false);
      for (const m of spendMonths(s)) expect(monthSpend(s, who, m)).toBeNull();
    }
    expect(monthSpend(s, ELDER, spendMonths(s)[1])!.total).toBe(3649);
  });

  it("AC3: the Share button stays hidden until cost sharing (CC-169) is built", () => {
    expect(SHARE_READY).toBe(false);
  });

  it("Elder and Guardian add a cost for this month; nobody else can; amounts are checked", () => {
    const s = onShift(noon());
    const pads = item(s, "Pads").id;
    expect(addCost(s, GUARDIAN, pads, 1999)).toMatchObject({ month: todayOf(s).slice(0, 7), cents: 1999 });
    expect(addCost(s, ELDER, pads, 1)).not.toBeNull();
    expect(addCost(s, FAMILY, pads, 500)).toBeNull();
    expect(addCost(s, CAREGIVER, pads, 500)).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "denied", resource: "write careSupplies.cost" });
    expect(addCost(s, GUARDIAN, pads, 0)).toBeNull();
    expect(addCost(s, GUARDIAN, pads, COST_MAX_CENTS + 1)).toBeNull();
    expect(addCost(s, GUARDIAN, "nope", 100)).toBeNull();
    expect(monthSpend(s, GUARDIAN, todayOf(s).slice(0, 7))!.total).toBe(875 + 1999 + 1);
    expect(parseCost("12.50")).toBe(1250);
    expect(parseCost("$12")).toBe(1200);
    expect(parseCost("1,000")).toBe(100000);
    expect(parseCost("1,000.01")).toBeNull();
    expect(parseCost("12.345")).toBeNull();
    expect(parseCost("0")).toBeNull();
    expect(parseCost("abc")).toBeNull();
  });

  it("keeps a removed item's name in past months, and shows one \"Care supplies\" line to a guardian Elder took off the names", () => {
    const s = noon();
    const last = spendMonths(s)[1];
    removeSupply(s, GUARDIAN, item(s, "Pads").id);
    expect(monthSpend(s, GUARDIAN, last)!.items.map((x) => x.name)).toContain("Pads");
    setSupplyNamesTo(s, ELDER, [CAREGIVER]);
    expect(monthSpend(s, GUARDIAN, last)).toEqual({ month: last, total: 3649, items: [{ supplyId: "", name: MASKED, cents: 3649 }] });
    expect(monthSpend(s, ELDER, last)!.items).toHaveLength(2);
  });
});

describe("Sprint 40 demo (dummy data)", () => {
  it("has three care supplies with opaque ids, wipes flagged by Caregiver, and Elder's choice of Guardian and Caregiver", () => {
    const s = noon();
    expect(suppliesOf(s).map((x) => x.name).sort()).toEqual(["Disposable gloves", "Pads", "Wipes"]);
    for (const x of [...(s.careSupplies ?? []), ...(s.supplyCosts ?? [])]) expect(x.id).toMatch(/^(cs|sc)-demo-\d$/);
    expect(item(s, "Wipes")).toMatchObject({ low: true, lowBy: CAREGIVER });
    expect(s.settings.careSupplyNamesTo).toEqual([GUARDIAN, CAREGIVER]);
    expect(leaks(s, "Wipes")).toEqual([]);
  });
});
