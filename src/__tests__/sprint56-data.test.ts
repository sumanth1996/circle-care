import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import * as sc from "../data/secondCheck";
import * as load from "../data/loadBoard";
import * as coord from "../data/coordinationTime";
import { createJob } from "../data/standingJobs";
import type { State } from "../data/types";

// Sprint 56 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const noon = () => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const later = (s: State, hours: number) => { s.clockOffsetMin += hours * 60; evaluate(s); };

/* ---------------- CC-484: who can confirm a dose change ---------------- */

describe("CC-484: Guardian picks who can confirm a dose change", () => {
  const held = (s: State, by = GUARDIAN) => {
    const med = s.meds.find((m) => !m.prn)!;
    sc.holdIfNeeded(s, by, { ...med, dose: "2 tablets" }, false);
    return sc.waitingFor(s, med.id)!;
  };

  it("AC1: with people picked, only they can confirm, and only they hear about it", () => {
    const s = noon();
    sc.setSecondCheck(s, GUARDIAN, true);
    expect(sc.setConfirmers(s, FAMILY, [FAMILY])).toBe(false);
    expect(sc.setConfirmers(s, GUARDIAN, [CAREGIVER])).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
    expect(sc.setConfirmers(s, GUARDIAN, [FAMILY])).toBe(true);
    expect(sc.picked(s)).toEqual([FAMILY]);
    const p = held(s);
    const alert = s.alerts.find((a) => a.key === `second-check-${p.id}`)!;
    expect(alert.to).toEqual(["family"]);
    expect(sc.toCheck(s, ELDER)).toEqual([]);
    expect(sc.confirmChange(s, ELDER, p.id)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "denied" });
    expect(sc.toCheck(s, FAMILY).map((x) => x.id)).toEqual([p.id]);
    expect(sc.confirmChange(s, FAMILY, p.id)).toBe(true);
    expect(s.meds.find((m) => m.id === p.medId)!.dose).toBe("2 tablets");
  });

  it("with nobody picked, any other Elder or Guardian confirms, as before; family can't", () => {
    const s = noon();
    sc.setSecondCheck(s, GUARDIAN, true);
    sc.setConfirmers(s, GUARDIAN, []);
    const p = held(s);
    expect(sc.canConfirm(s, FAMILY)).toBe(false);
    expect(sc.flagMismatch(s, FAMILY, p.id)).toBe(false);
    expect(sc.toCheck(s, ELDER).map((x) => x.id)).toEqual([p.id]);
  });

  it("AC3: the person who made the change is never offered Confirm, and a confirm by them is refused and logged", () => {
    const s = noon();
    sc.setSecondCheck(s, GUARDIAN, true);
    sc.setConfirmers(s, GUARDIAN, [GUARDIAN, FAMILY]);
    const p = held(s, GUARDIAN);
    expect(sc.toCheck(s, GUARDIAN)).toEqual([]);
    expect(sc.myWaiting(s, GUARDIAN).map((x) => x.id)).toEqual([p.id]);
    expect(sc.confirmChange(s, GUARDIAN, p.id)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
    expect(sc.waitingFor(s, p.medId)?.status).toBe("waiting");
  });

  it("AC2: a change still waiting after 24 hours reminds the person who made it, once", () => {
    const s = noon();
    sc.setSecondCheck(s, GUARDIAN, true);
    const p = held(s);
    later(s, 23);
    expect(s.alerts.some((a) => a.key === `second-check-remind-${p.id}`)).toBe(false);
    later(s, 2);
    const reminders = s.alerts.filter((a) => a.key === `second-check-remind-${p.id}`);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ to: ["guardian"], severity: "info", title: sc.REMINDER_TITLE });
    later(s, 30);
    expect(s.alerts.filter((a) => a.key === `second-check-remind-${p.id}`)).toHaveLength(1);
  });

  it("a confirmed or withdrawn change is never reminded", () => {
    const s = noon();
    sc.setSecondCheck(s, GUARDIAN, true);
    const p = held(s);
    sc.withdrawChange(s, GUARDIAN, p.id);
    later(s, 30);
    expect(s.alerts.some((a) => a.key === `second-check-remind-${p.id}`)).toBe(false);
  });

  it("a picked member who leaves the circle can no longer confirm", () => {
    const s = noon();
    sc.setSecondCheck(s, GUARDIAN, true);
    sc.setConfirmers(s, GUARDIAN, [FAMILY]);
    s.members.find((m) => m.id === FAMILY)!.status = "removed" as never;
    expect(sc.picked(s)).toEqual([]);
    expect(sc.confirmers(s)).toEqual(expect.arrayContaining([ELDER, GUARDIAN]));
  });
});

/* ---------------- CC-368: the weekly load board ---------------- */

describe("CC-368: the weekly load board", () => {
  const recurring = (s: State) => s.tasks.filter((t) => t.recurrence !== "once");

  it("empty state when nobody noted time this week; only Guardian sees it", () => {
    const s = noon();
    s.coordTime = [];
    expect(load.rows(s, GUARDIAN)).toEqual([]);
    expect(load.handOff(s, GUARDIAN)).toBeUndefined();
    expect(load.canSee(s, FAMILY)).toBe(false);
    expect(load.EMPTY).toMatch(/I spent time on this/);
  });

  it("AC1: a bar per member with their minutes by kind of work", () => {
    const s = noon();
    s.coordTime = [];
    const [a, b] = recurring(s);
    coord.logTime(s, GUARDIAN, 60, "calls", { kind: "task", id: a.id });
    coord.logTime(s, FAMILY, 60, "refills", { kind: "task", id: b.id });
    const rows = load.rows(s, GUARDIAN);
    expect(rows.map((r) => r.id).sort()).toEqual([FAMILY, GUARDIAN].sort());
    expect(rows.find((r) => r.id === GUARDIAN)!.byKind.calls).toBe(60);
    expect(rows.find((r) => r.id === FAMILY)!.byKind.refills).toBe(60);
    expect(load.rows(s, FAMILY)).toEqual([]);
    // 50% each: nobody is over 60%, so no suggestion.
    expect(load.handOff(s, GUARDIAN)).toBeUndefined();
  });

  it("AC2: over 60% with one person suggests the recurring task they spent the most time on", () => {
    const s = noon();
    s.coordTime = [];
    const [a, b] = recurring(s);
    coord.logTime(s, GUARDIAN, 90, "scheduling", { kind: "task", id: a.id });
    coord.logTime(s, GUARDIAN, 30, "calls", { kind: "task", id: b.id });
    coord.logTime(s, FAMILY, 30, "other", { kind: "task", id: b.id });
    const tip = load.handOff(s, GUARDIAN)!;
    expect(tip).toMatchObject({ memberId: GUARDIAN, taskId: a.id, taskTitle: a.title });
    expect(load.pct(tip.share)).toBe("80%");
  });

  it("doesn't suggest a task that is already a standing job", () => {
    const s = noon();
    s.coordTime = [];
    const [a] = recurring(s);
    coord.logTime(s, GUARDIAN, 90, "scheduling", { kind: "task", id: a.id });
    createJob(s, GUARDIAN, { title: a.title, repeat: "weekly", firstDue: "2099-01-01" });
    expect(load.handOff(s, GUARDIAN)?.taskId).not.toBe(a.id);
  });

  it("last week's minutes don't count", () => {
    const s = noon();
    s.coordTime = [];
    const [a] = recurring(s);
    const e = coord.logTime(s, GUARDIAN, 60, "calls", { kind: "task", id: a.id })!;
    e.at = new Date(clock(s).getTime() - 8 * 86_400_000).toISOString();
    expect(load.rows(s, GUARDIAN)).toEqual([]);
  });
});
