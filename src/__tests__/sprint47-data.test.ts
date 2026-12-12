import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock } from "../data/selectors";
import { can } from "../data/policy";
import { verifyChain } from "../data/audit";
import { READY_NOTES, THANKS_MAX, canThank, helperOf, isThanked, myThanks, sendThanks, taskRef, thanksProblem } from "../data/thanks";
import { CHECKIN_ITEMS, addCheckin, canReadCheckin, checkinsFor, decideCheckin, runCheckinDefaults, setCheckinsToLegalGuardian, viewCheckin, visitsToCheckIn } from "../data/visitCheckins";
import { PHARMACY_DIRECTORY, clearPharmacy, manualProblem, searchPharmacies, setPharmacy } from "../data/pharmacies";
import { NOT_SET, clearHelpProfile, freeLabel, profileOf, saveHelpProfile, skillsLabel } from "../data/helpProfile";
import { UNDO_MS, logTime, minutesLabel, myWeek, myWeekTotals, undoTime } from "../data/coordinationTime";
import { LOG_EMPTY, disclosureLog, recordDisclosure } from "../data/disclosures";
import { DEMO_CODES, DEMO_KEY, SNOOZE_DAYS, showOffer, snoozeOffer, turnOnTwoStep } from "../data/twoStepOffer";
import { minutesOfDay, toMin } from "../lib/time";
import type { State } from "../data/types";

// Sprint 47 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const later = (s: State, minutes: number) => { s.clockOffsetMin += minutes; evaluate(s); };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];

describe("CC-386: say thanks for finished help", () => {
  it("AC1: Elder or Guardian thanks whoever finished a help request or a task, with a ready note or her own words", () => {
    const s = noon();
    expect(helperOf(s, "help", "help-groceries")).toBe(FAMILY);
    expect(canThank(s, GUARDIAN, "help", "help-groceries")).toBe(true);
    expect(READY_NOTES).toHaveLength(3);
    const t = sendThanks(s, GUARDIAN, "help", "help-groceries", READY_NOTES[1]);
    expect(t?.to).toBe(FAMILY);
    const log = s.taskLogs.find((l) => l.by === CAREGIVER)!;
    expect(sendThanks(s, ELDER, "task", taskRef(log.taskId, log.date), "Thank you for helping me this morning.")?.to).toBe(CAREGIVER);
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("AC2: own words up to 140 characters; nothing at all or longer is refused", () => {
    expect(thanksProblem("")).toMatch(/Pick a note/);
    expect(thanksProblem("x".repeat(THANKS_MAX + 1))).toMatch(/140/);
    expect(thanksProblem("x".repeat(THANKS_MAX))).toBeNull();
    const s = noon();
    expect(sendThanks(s, GUARDIAN, "help", "help-groceries", "x".repeat(141))).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
  });

  it("AC3: only the helper gets the note in the app; the lock-screen title names nothing", () => {
    const s = noon();
    sendThanks(s, GUARDIAN, "help", "help-groceries", "Thanks for the soup run!");
    const alert = s.alerts.find((a) => a.key?.startsWith("thanks-"))!;
    expect(alert.to).toEqual(["family"]);
    expect(alert.title).toBe("Someone said thank you");
    expect(alert.detail).not.toContain("soup");
    expect(isThanked(s, "help", "help-groceries")).toBe(true);
    expect(myThanks(s, CAREGIVER)).toEqual([]);
  });

  it("AC4: no second note from the same sender, and nobody thanks themselves or unfinished help", () => {
    const s = noon();
    expect(canThank(s, ELDER, "help", "help-groceries")).toBe(false); // the demo already has Elder's note
    expect(sendThanks(s, ELDER, "help", "help-groceries", READY_NOTES[0])).toBeNull();
    expect(canThank(s, FAMILY, "help", "help-groceries")).toBe(false); // family can't send thanks
    expect(canThank(s, GUARDIAN, "help", "help-company")).toBe(false); // still open
    sendThanks(s, GUARDIAN, "help", "help-groceries", READY_NOTES[0]);
    expect(sendThanks(s, GUARDIAN, "help", "help-groceries", READY_NOTES[2])).toBeNull();
  });
});

describe("CC-387: My thanks", () => {
  it("AC1: newest first, with who sent it and when; only its owner sees it; empty for others", () => {
    const s = noon();
    later(s, 5);
    sendThanks(s, GUARDIAN, "help", "help-groceries", READY_NOTES[2]);
    const mine = myThanks(s, FAMILY);
    expect(mine.map((t) => t.from)).toEqual([GUARDIAN, ELDER]);
    expect(mine[0].at > mine[1].at).toBe(true);
    expect(myThanks(s, GUARDIAN)).toEqual([]);
  });
});

describe("CC-364: visit check-in", () => {
  it("AC1: after a visit ends its visitor can add a check-in; five optional items; not before it ends", () => {
    const s = noon();
    expect(CHECKIN_ITEMS.map((i) => i.key)).toEqual(["meals", "medicines", "mail", "upkeep", "mood"]);
    expect(visitsToCheckIn(s, FAMILY).map((v) => v.id)).toEqual(["visit-family-past"]);
    expect(addCheckin(s, FAMILY, "visit-family", { meals: { status: "fine" } })).toBeNull(); // still ahead
    expect(addCheckin(s, FAMILY, "visit-family-past", {})).toBeNull(); // nothing answered
    const c = addCheckin(s, FAMILY, "visit-family-past", { meals: { status: "fine" }, mood: { status: "noticed", note: "Quieter than usual." } });
    expect(c?.items.mood?.note).toBe("Quieter than usual.");
    expect(visitsToCheckIn(s, FAMILY)).toEqual([]);
    expect(addCheckin(s, GUARDIAN, "visit-family-past", { meals: { status: "fine" } })).toBeNull(); // not their visit
  });

  it("AC2: nobody but Elder and its writer sees it until Elder decides", () => {
    const s = noon();
    const c = addCheckin(s, FAMILY, "visit-family-past", { mail: { status: "fine" } })!;
    expect(canReadCheckin(s, ELDER, c)).toBe(true);
    expect(canReadCheckin(s, FAMILY, c)).toBe(true);
    expect(canReadCheckin(s, GUARDIAN, c)).toBe(false);
    expect(canReadCheckin(s, CAREGIVER, c)).toBe(false);
    expect(s.alerts.find((a) => a.key === `vc-${c.id}`)?.to).toEqual(["elder"]);
  });
});

describe("CC-365: Elder decides who sees a check-in", () => {
  it("AC1: Share with Guardian, Share with… or Keep private", () => {
    const s = noon();
    expect(decideCheckin(s, ELDER, "vc-demo", "people", [CAREGIVER])).toBe(true);
    expect(checkinsFor(s, CAREGIVER).map((c) => c.id)).toEqual(["vc-demo"]);
    expect(decideCheckin(s, ELDER, "vc-demo", "private")).toBe(true);
    expect(checkinsFor(s, CAREGIVER)).toEqual([]);
    expect(decideCheckin(s, GUARDIAN, "vc-demo", "guardian")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });

  it("AC2: after 3 days with no choice it stays private, with one reminder", () => {
    const s = noon();
    const c = addCheckin(s, FAMILY, "visit-family-past", { mail: { status: "fine" } })!;
    later(s, 3 * 24 * 60 + 1);
    runCheckinDefaults(s);
    const kept = s.visitCheckins!.find((x) => x.id === c.id)!;
    expect(kept.decision).toBe("private");
    expect(kept.defaultedAt).toBeTruthy();
    expect(s.alerts.filter((a) => a.key === `vc-default-${c.id}`)).toHaveLength(1);
  });

  it("AC3: a Guardian with verified legal authority sees it after Elder opens it, only when Elder allows it", () => {
    const s = noon();
    const c = () => s.visitCheckins!.find((x) => x.id === "vc-demo")!;
    // The demo check-in is Guardian's own, so use a family check-in.
    const fam = addCheckin(s, FAMILY, "visit-family-past", { meals: { status: "fine" } })!;
    const f = () => s.visitCheckins!.find((x) => x.id === fam.id)!;
    expect(setCheckinsToLegalGuardian(s, GUARDIAN, true)).toBe(false);
    expect(setCheckinsToLegalGuardian(s, ELDER, true)).toBe(true);
    expect(canReadCheckin(s, GUARDIAN, f())).toBe(false); // Elder hasn't opened it
    viewCheckin(s, ELDER, fam.id);
    expect(canReadCheckin(s, GUARDIAN, f())).toBe(true);
    decideCheckin(s, ELDER, fam.id, "private");
    expect(canReadCheckin(s, GUARDIAN, f())).toBe(false);
    expect(c().by).toBe(GUARDIAN);
  });

  it("AC4: every view is logged with who and when, and nothing of what it says", () => {
    const s = noon();
    viewCheckin(s, ELDER, "vc-demo");
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "viewed", resource: "a visit check-in" });
    expect(s.visitCheckins![0].views).toHaveLength(1);
    expect(viewCheckin(s, CAREGIVER, "vc-demo")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(JSON.stringify(s.audit)).not.toContain("porch");
  });
});

describe("CC-107: a medicine's pharmacy", () => {
  it("AC1: search the dummy directory by name or street", () => {
    expect(searchPharmacies("harbor").map((p) => p.id)).toEqual(["ph-harbor"]);
    expect(searchPharmacies("larkin").map((p) => p.id).sort()).toEqual(["ph-fogcity", "ph-lark"]);
    expect(searchPharmacies("l")).toEqual([]);
    expect(PHARMACY_DIRECTORY.every((p) => p.phone.startsWith("(555) 010-"))).toBe(true);
  });

  it("AC2: pick one or type a name and phone; it shows on the medicine card and in refill reminders", () => {
    const s = noon();
    const med = s.meds[0];
    expect(setPharmacy(s, GUARDIAN, med.id, { id: "ph-maple" })).toBe(true);
    expect(s.meds[0].pharmacyLink?.name).toBe("Maple Row Pharmacy");
    expect(s.meds[0].supply?.pharmacy).toBe("Maple Row Pharmacy");
    expect(manualProblem("", "555")).toMatch(/name/);
    expect(manualProblem("Corner Drugs", "abc")).toMatch(/phone/);
    expect(setPharmacy(s, ELDER, med.id, { name: "Corner Drugs", phone: "(555) 010-9999" })).toBe(true);
    expect(s.meds[0].pharmacyLink).toMatchObject({ name: "Corner Drugs", phone: "(555) 010-9999" });
    expect(setPharmacy(s, FAMILY, med.id, { id: "ph-oak" })).toBe(false);
    expect(clearPharmacy(s, GUARDIAN, med.id)).toBe(true);
    expect(s.meds[0].pharmacyLink).toBeUndefined();
  });
});

describe("CC-391: help profile", () => {
  it("AC1: fixed skills and free times, shown to the circle, Not set when empty, clearable, notifies nobody", () => {
    const s = noon();
    expect(skillsLabel(profileOf(s, CAREGIVER))).toBe(NOT_SET);
    const alerts = s.alerts.length;
    expect(saveHelpProfile(s, CAREGIVER, ["company", "meals", "bogus" as never], ["mon-morning", "mon-evening", "xyz"])).toBe(true);
    expect(skillsLabel(profileOf(s, CAREGIVER))).toBe("Meals, Company");
    expect(freeLabel(profileOf(s, CAREGIVER))).toBe("Mon morning and evening");
    expect(s.alerts.length).toBe(alerts);
    expect(can(s, ELDER, "read", "helpProfile")).toBe(true);
    expect(clearHelpProfile(s, CAREGIVER)).toBe(true);
    expect(freeLabel(profileOf(s, CAREGIVER))).toBe(NOT_SET);
    expect(saveHelpProfile(s, ELDER, ["driving"], [])).toBe(false);
  });
});

describe("CC-367: coordination time", () => {
  it("AC1: 15, 30, 60 or 90 minutes on a task or a call, with what kind", () => {
    const s = noon();
    const call = s.calls[0];
    expect(logTime(s, GUARDIAN, 30, "calls", { kind: "call", id: call.id })).not.toBeNull();
    expect(logTime(s, FAMILY, 15, "refills", { kind: "task", id: s.tasks[0].id })).not.toBeNull();
    expect(logTime(s, GUARDIAN, 45, "calls", { kind: "call", id: call.id })).toBeNull();
    expect(logTime(s, CAREGIVER, 15, "calls", { kind: "call", id: call.id })).toBeNull();
  });

  it("AC2: Undo works for 10 seconds, only for its owner", () => {
    const s = noon();
    const e = logTime(s, GUARDIAN, 60, "scheduling", { kind: "task", id: s.tasks[0].id })!;
    expect(undoTime(s, FAMILY, e.id)).toBe(false);
    expect(undoTime(s, GUARDIAN, e.id)).toBe(true);
    const e2 = logTime(s, GUARDIAN, 60, "scheduling", { kind: "task", id: s.tasks[0].id })!;
    s.clockOffsetMin += UNDO_MS / 60000 + 0.1;
    expect(undoTime(s, GUARDIAN, e2.id)).toBe(false);
  });

  it("AC3: My week totals by kind, own entries only, minutes and no money", () => {
    const s = noon();
    logTime(s, GUARDIAN, 30, "calls", { kind: "call", id: s.calls[0].id });
    logTime(s, GUARDIAN, 90, "calls", { kind: "call", id: s.calls[0].id });
    logTime(s, FAMILY, 60, "other", { kind: "task", id: s.tasks[0].id });
    expect(myWeekTotals(s, GUARDIAN)).toEqual({ byKind: { calls: 120, scheduling: 0, refills: 0, other: 0 }, total: 120 });
    expect(myWeek(s, FAMILY)).toHaveLength(1);
    expect(minutesLabel(120)).toBe("2 hr");
    expect(minutesLabel(90)).toBe("1 hr 30 min");
    expect(JSON.stringify(s.coordTime)).not.toMatch(/\$|rate|pay/i);
  });
});

describe("CC-352: copies that left Circle Care", () => {
  it("AC1: a download and an emergency card print or share are each recorded, with who it was for", () => {
    const s = noon();
    expect(disclosureLog(s, ELDER)).toEqual([]);
    expect(LOG_EMPTY).toMatch(/Nothing has left/);
    recordDisclosure(s, GUARDIAN, "download", "self");
    later(s, 1);
    recordDisclosure(s, ELDER, "card-print", "doctor");
    later(s, 1);
    recordDisclosure(s, ELDER, "card-share", "responders");
    expect(disclosureLog(s, ELDER).map((d) => d.kind)).toEqual(["card-share", "card-print", "download"]);
    expect(recordDisclosure(s, FAMILY, "download", "self")).toBeNull(); // family can't export
  });

  it("AC2: only Elder reads the list; others get nothing and the refusal is logged", () => {
    const s = noon();
    recordDisclosure(s, ELDER, "card-print", "family");
    expect(disclosureLog(s, GUARDIAN)).toEqual([]);
    expect(lastAudit(s).action).toBe("denied");
  });
});

describe("CC-379: two-step sign-in offer", () => {
  it("AC1: shows on Elder's home; Not now hides it for a week; Turn on hides it for good; demo values only", () => {
    const s = noon();
    expect(showOffer(s)).toBe(true);
    expect(snoozeOffer(s, GUARDIAN)).toBe(false);
    snoozeOffer(s, ELDER);
    expect(showOffer(s)).toBe(false);
    s.clockOffsetMin += SNOOZE_DAYS * 24 * 60;
    expect(showOffer(s)).toBe(true);
    turnOnTwoStep(s, ELDER);
    expect(showOffer(s)).toBe(false);
    expect(DEMO_KEY).toMatch(/DEMO/);
    expect(DEMO_CODES.every((c) => c.startsWith("demo-"))).toBe(true);
  });
});

describe("CC-380 nightly reset follows the server's reset time", () => {
  it("starts fresh only when the copy is older than the reset the server reported", async () => {
    const { resetSince } = await import("../lib/demoReset");
    expect(resetSince("2026-12-11T10:00:00.000Z", "2026-12-12T11:00:00.000Z")).toBe(true);
    expect(resetSince("2026-12-12T12:00:00.000Z", "2026-12-12T11:00:00.000Z")).toBe(false);
  });
  it("never resets when no public demo reset was reported (the page clock alone can't wipe the demo)", async () => {
    const { resetSince } = await import("../lib/demoReset");
    expect(resetSince("2026-12-01T10:00:00.000Z", undefined)).toBe(false);
    expect(resetSince(undefined, "2026-12-12T11:00:00.000Z")).toBe(false);
  });
});
