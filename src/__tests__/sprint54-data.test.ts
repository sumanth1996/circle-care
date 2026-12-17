import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER, RESPITE } from "../data/demo";
import { evaluate } from "../data/store";
import { clock } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import * as house from "../data/houseNotes";
import * as welcome from "../data/welcomeGuide";
import * as binder from "../data/careBinder";
import * as life from "../data/lifeStory";
import * as keys from "../data/keyReview";
import * as trends from "../data/checkinTrends";
import * as fit from "../data/helpFit";
import { editNote, restoreNoteVersion, historyFor } from "../data/revisions";
import type { State, VisitCheckin } from "../data/types";

// Sprint 54 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const noon = () => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const DAY = 86_400_000;
const ago = (s: State, days: number) => new Date(clock(s).getTime() - days * DAY).toISOString();

/* ---------------- CC-413, CC-414: house notes ---------------- */

describe("CC-413, CC-414: house notes", () => {
  it("groups notes by room and keeps Family-only notes away from paid caregivers", () => {
    const s = noon();
    const g = house.notesByRoom(s, GUARDIAN).flatMap((x) => x.notes.map((n) => n.id));
    expect(g).toContain("hn-demo-3");
    const c = house.notesByRoom(s, CAREGIVER).flatMap((x) => x.notes.map((n) => n.id));
    expect(c).not.toContain("hn-demo-3");
    expect(c).toContain("hn-demo-1");
    const f = house.notesByRoom(s, FAMILY).flatMap((x) => x.notes.map((n) => n.id));
    expect(f).toContain("hn-demo-3");
  });

  it("refuses codes and passwords and keeps the words out of the log", () => {
    const s = noon();
    expect(house.houseNoteProblem("Door code is 4821")).toBe(house.CODE_PROBLEM);
    expect(house.houseNoteProblem("   ")).toBeTruthy();
    expect(house.houseNoteProblem("x".repeat(house.TEXT_MAX + 1))).toBeTruthy();
    const n = house.addHouseNote(s, GUARDIAN, "kitchen", "Bins go out on Tuesday night.", "family");
    expect(n?.audience).toBe("family");
    expect(JSON.stringify(lastAudit(s))).not.toContain("Bins");
    expect(house.addHouseNote(s, GUARDIAN, "kitchen", "Wifi password: sunflower99")).toBeNull();
  });

  it("lets a writer edit and remove, and logs the removal as removed", () => {
    const s = noon();
    expect(house.editHouseNote(s, GUARDIAN, "hn-demo-1", { text: "The toaster lever sticks. Press gently.", audience: "family" })).toBe(true);
    expect(s.houseNotes!.find((n) => n.id === "hn-demo-1")?.audience).toBe("family");
    expect(house.removeHouseNote(s, GUARDIAN, "hn-demo-1")).toBe(true);
    expect(lastAudit(s).action).toBe("removed");
  });
});

/* ---------------- CC-415, CC-416: welcome guide ---------------- */

describe("CC-415, CC-416: the welcome guide", () => {
  it("is due once for a new Caregiver or Family member, never for Elder or Guardian", () => {
    const s = noon();
    const r = s.members.find((m) => m.id === RESPITE)!;
    r.status = "active";
    welcome.markGuideDue(r);
    expect(welcome.guideDue(s, RESPITE)).toBe(true);
    expect(welcome.finishGuide(s, RESPITE)).toBe(true);
    expect(welcome.guideDue(s, RESPITE)).toBe(false);
    expect(welcome.finishGuide(s, RESPITE)).toBe(false);
    const g = s.members.find((m) => m.id === GUARDIAN)!;
    welcome.markGuideDue(g);
    expect(g.guideDue).toBeUndefined();
  });

  it("builds every step from what the person can already see", () => {
    const s = noon();
    const c = welcome.guideFor(s, CAREGIVER);
    const f = welcome.guideFor(s, FAMILY);
    expect(c.people.length).toBeGreaterThan(0);
    expect(c.note).toBe(welcome.DEFAULT_WELCOME);
    for (const g of [c, f]) for (const h of g.help) expect(h.audience).toContain(g === c ? CAREGIVER : FAMILY);
  });

  it("lets only Guardian set the welcome note, plain and short", () => {
    const s = noon();
    expect(welcome.setWelcomeNote(s, FAMILY, "Hi")).toBe(false);
    expect(welcome.setWelcomeNote(s, GUARDIAN, "x".repeat(welcome.NOTE_MAX + 1))).toBe(false);
    expect(welcome.setWelcomeNote(s, GUARDIAN, "  Welcome,   and thank you. ")).toBe(true);
    expect(welcome.welcomeText(s)).toBe("Welcome, and thank you.");
    expect(welcome.setWelcomeNote(s, GUARDIAN, "")).toBe(true);
    expect(welcome.welcomeText(s)).toBe(welcome.DEFAULT_WELCOME);
  });
});

/* ---------------- CC-371: life story ---------------- */

describe("CC-371: life story", () => {
  it("hides a section from others until Elder approves it and picks who sees it", () => {
    const s = noon();
    const x = life.addLife(s, FAMILY, "Summer at the lake", "We rowed every morning.")!;
    expect(x.approvedAt).toBeUndefined();
    expect(life.lifeFor(s, GUARDIAN).some((y) => y.id === x.id)).toBe(false);
    expect(life.lifeFor(s, ELDER).some((y) => y.id === x.id)).toBe(true);
    expect(life.lifeFor(s, FAMILY).some((y) => y.id === x.id)).toBe(true);
    expect(life.approveLife(s, GUARDIAN, x.id, [GUARDIAN])).toBe(false);
    expect(life.approveLife(s, ELDER, x.id, [GUARDIAN, "nobody"])).toBe(true);
    expect(x.sharedWith).toEqual([GUARDIAN]);
    expect(life.lifeFor(s, GUARDIAN).some((y) => y.id === x.id)).toBe(true);
    expect(life.lifeFor(s, CAREGIVER).some((y) => y.id === x.id)).toBe(false);
  });

  it("lets the writer remove only before approval, Elder any time", () => {
    const s = noon();
    expect(life.removeLife(s, GUARDIAN, "ls-demo-2")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(life.removeLife(s, FAMILY, "ls-demo-2")).toBe(true);
    expect(life.removeLife(s, ELDER, "ls-demo-1")).toBe(true);
  });
});

/* ---------------- CC-393, CC-394: care binder ---------------- */

describe("CC-393, CC-394: the printable care binder", () => {
  it("prints only what Elder approved, and nothing before she chooses", () => {
    const s = noon();
    expect(binder.binderView(s, GUARDIAN)?.keys).toEqual([]);
    expect(binder.binderView(s, FAMILY)).toBeNull();
    expect(binder.askBinder(s, FAMILY)).toBe(false);
    expect(binder.askBinder(s, GUARDIAN)).toBe(true);
    expect(binder.answerBinder(s, GUARDIAN, "contacts", "approved")).toBe(false);
    expect(binder.answerBinder(s, ELDER, "contacts", "approved")).toBe(true);
    expect(binder.answerBinder(s, ELDER, "medicines", "left-out")).toBe(true);
    const v = binder.binderView(s, GUARDIAN)!;
    expect(v.keys).toEqual(["contacts"]);
    expect(v.medicines).toBeUndefined();
    expect(v.contacts!.every((c) => s.contacts!.find((x) => x.id === c.id)?.visibility === "everyone")).toBe(true);
    expect(binder.printBinder(s, GUARDIAN)).toBe(true);
    expect(lastAudit(s).action).toBe("exported");
  });
});

/* ---------------- CC-409, CC-410: key info review ---------------- */

describe("CC-409, CC-410: key info review", () => {
  it("shows the emergency card as due after 90 days, for Guardian only", () => {
    const s = noon();
    expect(keys.dueItems(s, GUARDIAN).map((x) => x.key)).toEqual(["emergencyCard"]);
    expect(keys.dueItems(s, FAMILY)).toEqual([]);
  });

  it("Still correct records today; Not now hides it for 30 days", () => {
    const s = noon();
    expect(keys.markStillCorrect(s, FAMILY, "emergencyCard")).toBe(false);
    expect(keys.markStillCorrect(s, GUARDIAN, "emergencyCard")).toBe(true);
    expect(keys.dueItems(s, GUARDIAN)).toEqual([]);
    expect(keys.checkedOn(s, "emergencyCard")).toBe(keys.fmtDatePT(clock(s)));
    s.keyReviews = [{ key: "emergencyCard", checkedAt: ago(s, 200) }];
    expect(keys.snoozeReview(s, GUARDIAN, "emergencyCard")).toBe(true);
    expect(keys.dueItems(s, GUARDIAN)).toEqual([]);
  });
});

/* ---------------- CC-366: visit trends ---------------- */

const checkin = (s: State, id: string, days: number, decision: VisitCheckin["decision"]): VisitCheckin => ({
  id, visitId: "visit-guardian-past", by: GUARDIAN, at: ago(s, days), sharedWith: [], views: [], decision,
  items: { mail: { status: "noticed", note: "Letters piling up." } },
} as VisitCheckin);

describe("CC-366: something noticed a few times lately", () => {
  it("needs three shared check-ins within 60 days, and goes away once asked", () => {
    const s = noon();
    s.visitCheckins = [checkin(s, "a", 5, "guardian"), checkin(s, "b", 20, "guardian")];
    expect(trends.trendsFor(s, GUARDIAN)).toEqual([]);
    s.visitCheckins.push(checkin(s, "c", 90, "guardian"));
    expect(trends.trendsFor(s, GUARDIAN)).toEqual([]);
    s.visitCheckins.push(checkin(s, "d", 30, "private"));
    expect(trends.trendsFor(s, GUARDIAN)).toEqual([]);
    s.visitCheckins.push(checkin(s, "e", 40, "guardian"));
    expect(trends.trendsFor(s, GUARDIAN).map((t) => t.item)).toEqual(["mail"]);
    if (trends.nextVisitFor(s, GUARDIAN)) {
      expect(trends.askAtNextVisit(s, GUARDIAN, "mail")).toBe(true);
      expect(trends.trendsFor(s, GUARDIAN)).toEqual([]);
    }
  });
});

/* ---------------- CC-392: who fits a help ask ---------------- */

describe("CC-392: good fit for a help ask", () => {
  it("lists people with the skill and a free slot that day first, and leaves out the asker", () => {
    const s = noon();
    const r = s.help.find((h) => h.id === "help-company")!;
    const list = fit.fitList(s, r);
    expect(list.some((x) => x.id === r.by)).toBe(false);
    const ride = { ...s.help.find((h) => h.id === "help-ride")!, date: "2026-12-19" };
    expect(fit.dayKey("2026-12-19")).toBe("sat");
    expect(fit.isGoodFit(s, FAMILY, ride)).toBe(true);
    expect(fit.fitList(s, ride)[0]).toEqual({ id: FAMILY, fit: true });
    expect(fit.isGoodFit(s, CAREGIVER, ride)).toBe(false);
  });
});

/* ---------------- CC-434: restore a note version ---------------- */

describe("CC-434: restore an earlier version of a note", () => {
  it("brings back the earlier words as a new edit, for someone who can edit the note", () => {
    const s = noon();
    const n = s.notes.find((x) => x.by === GUARDIAN)!;
    const was = n.text;
    expect(editNote(s, GUARDIAN, n.id, { text: "Changed words." })).toBeTruthy();
    const rev = historyFor(s, GUARDIAN, "note", n.id)[0];
    expect(restoreNoteVersion(s, CAREGIVER, rev.id)).toBe(false);
    expect(restoreNoteVersion(s, GUARDIAN, rev.id)).toBeTruthy();
    expect(n.text).toBe(was);
    expect(restoreNoteVersion(s, GUARDIAN, rev.id)).toBe(false);
  });
});
