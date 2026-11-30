import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import {
  AHEAD_DAYS, COVERAGE_DAYS, PREVIEW_DAYS, SOON_DAYS, DEMO_CAREGIVER, DEMO_LABEL,
  createPattern, endPattern, previewPattern, patternProblem, ruleWorks, topUp, daysBetween,
  changeShift, previewSplit, applySwap, tasksOf, myShifts, doneShiftTask, movedLine,
  markUnavailable, unmarkUnavailable, unavailableFor, coverage, coverageGapCount, dayLine, postGap, askToCover, answerCover, askedOf,
  addTemplateItem, removeTemplateItem, moveTemplateItem, templateFor, comingToday, comingTodaySay, spokenTime,
  loadShiftPatternsDemo, personTag, type PatternInput,
} from "../data/rota";
import { verifyChain } from "../data/audit";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { RotaShift, State } from "../data/types";

// Sprint 28 "Shift Patterns & Coverage" (CC-264 – CC-271). Times are pinned to noon so nothing crosses midnight.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const day = (s: State, n: number) => ymd(addDays(clock(s), n));
const nextDays = (s: State, n: number) => Array.from({ length: n }, (_, i) => day(s, i));
const weekly = (s: State, over: Partial<PatternInput> = {}): PatternInput => ({
  rule: "weekly", days: [1, 3, 5], on: 0, off: 0, from: day(s, 1), start: "08:00", end: "12:00", type: "morning", caregiverId: CAREGIVER, ...over,
});
const shiftsOf = (s: State, patternId: string) => s.rota!.shifts.filter((x) => x.patternId === patternId).sort((a, b) => a.date.localeCompare(b.date));
const alertsTo = (s: State, p: string) => s.alerts.filter((a) => a.to.includes(p as never) && a.title === "You have a shift update in Circle Care");

describe("set a repeating rota (CC-264)", () => {
  it("lets Guardian save a weekly pattern and makes 8 weeks of shifts on the right days", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s))!;
    expect(p).toBeTruthy();
    const list = shiftsOf(s, p.id);
    expect(list.length).toBeGreaterThanOrEqual(23);
    expect(list.length).toBeLessThanOrEqual(25);
    for (const x of list) {
      expect([1, 3, 5]).toContain(new Date(`${x.date}T12:00:00`).getDay());
      expect(daysBetween(todayOf(s), x.date)).toBeLessThan(AHEAD_DAYS);
      expect(x).toMatchObject({ start: "08:00", end: "12:00", caregiverId: CAREGIVER, type: "morning" });
    }
    expect(s.audit.at(-1)).toMatchObject({ actorId: GUARDIAN, action: "created" });
    expect(alertsTo(s, "caregiver").length).toBe(1);
  });

  it("supports every other week and days on, days off", () => {
    const s = noon();
    const anchor = day(s, 1);
    const two = { rule: "biweekly" as const, days: [0, 1, 2, 3, 4, 5, 6], on: 0, off: 0, anchor };
    const firstWeek = nextDays(s, 30).filter((d) => ruleWorks(two, d));
    const weeks = new Set(firstWeek.map((d) => Math.floor((daysBetween(anchor, d) + new Date(`${anchor}T12:00:00`).getDay()) / 7)));
    for (const w of weeks) expect(w % 2).toBe(0);
    const onoff = { rule: "onoff" as const, days: [], on: 2, off: 1, anchor };
    expect([0, 1, 2, 3, 4, 5].map((i) => ruleWorks(onoff, day(s, 1 + i)))).toEqual([true, true, false, true, true, false]);
  });

  it("shows the next 6 weeks before saving, and nothing is saved by a preview", () => {
    const s = noon();
    const dates = previewPattern(s, weekly(s, { rule: "onoff", days: [], on: 2, off: 1 }));
    expect(dates.length).toBe(28);
    expect(daysBetween(day(s, 1), dates.at(-1)!)).toBeLessThan(PREVIEW_DAYS);
    expect(s.rota!.patterns.length).toBe(0);
  });

  it("refuses bad input and anyone but Guardian", () => {
    const s = noon();
    expect(patternProblem(s, weekly(s, { days: [] }))).toBe("Pick at least one day.");
    expect(patternProblem(s, weekly(s, { from: day(s, -1) }))).toBe("The start date can't be in the past.");
    expect(patternProblem(s, weekly(s, { start: "08:00", end: "08:00" }))).toBeTruthy();
    expect(patternProblem(s, weekly(s, { caregiverId: ELDER }))).toBeTruthy();
    for (const who of [CAREGIVER, FAMILY, ELDER]) {
      expect(createPattern(s, who, weekly(s))).toBeNull();
      expect(s.audit.at(-1)).toMatchObject({ actorId: who, action: "denied" });
    }
    expect(s.rota!.patterns.length).toBe(0);
  });

  it("keeps 8 weeks ahead as days pass, without making a shift twice", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6] }))!;
    const before = shiftsOf(s, p.id).length;
    topUp(s); topUp(s);
    expect(shiftsOf(s, p.id).length).toBe(before);
    s.clockOffsetMin += 7 * 1440;
    evaluate(s);
    const after = shiftsOf(s, p.id);
    expect(new Set(after.map((x) => x.date)).size).toBe(after.length);
    expect(after.at(-1)!.date).toBe(day(s, AHEAD_DAYS - 1));
  });

  it("ending a pattern removes its shifts after today and keeps today and the past", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6], from: todayOf(s) }))!;
    expect(endPattern(s, CAREGIVER, p.id)).toBe(false);
    expect(endPattern(s, GUARDIAN, p.id)).toBe(true);
    const left = shiftsOf(s, p.id);
    expect(left.map((x) => x.date)).toEqual([todayOf(s)]);
    expect(s.rota!.tasks.every((t) => left.some((x) => x.id === t.shiftId))).toBe(true);
    evaluate(s);
    expect(shiftsOf(s, p.id).length).toBe(1);
  });
});

describe("change one shift, or this and all after (CC-265)", () => {
  it("'Just this shift' changes one date and marks it changed", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s))!;
    const [a, b] = shiftsOf(s, p.id);
    expect(changeShift(s, GUARDIAN, a.id, "one", { start: "09:00", end: "13:00", caregiverId: FAMILY })).toBe(true);
    expect(a).toMatchObject({ start: "09:00", end: "13:00", caregiverId: FAMILY, changed: true, changedBy: GUARDIAN });
    expect(b).toMatchObject({ start: "08:00", caregiverId: CAREGIVER });
    expect(b.changed).toBeUndefined();
    expect(changeShift(s, CAREGIVER, b.id, "one", { start: "09:00", end: "13:00", caregiverId: CAREGIVER })).toBe(false);
  });

  it("'This and all after' splits the pattern and keeps one-off changes", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s))!;
    const list = shiftsOf(s, p.id);
    changeShift(s, GUARDIAN, list[4].id, "one", { start: "10:00", end: "11:00", caregiverId: CAREGIVER });
    const preview = previewSplit(s, list[2].id, { start: "07:00", end: "11:00", caregiverId: CAREGIVER });
    expect(preview.length).toBe(6);
    expect(preview[0].before).toContain("8:00");
    expect(preview[0].after).toContain("7:00");
    expect(preview[2].after).toContain("kept");
    expect(changeShift(s, GUARDIAN, list[2].id, "after", { start: "07:00", end: "11:00", caregiverId: CAREGIVER })).toBe(true);
    const old = s.rota!.patterns.find((x) => x.id === p.id)!;
    expect(old.until).toBe(day(s, daysBetween(todayOf(s), list[2].date) - 1));
    const next = s.rota!.patterns.find((x) => x.from === list[2].date)!;
    expect(next).toMatchObject({ start: "07:00", end: "11:00", rule: "weekly", anchor: old.anchor });
    expect(list[0].start).toBe("08:00");
    expect(list[1].start).toBe("08:00");
    expect(list[2].start).toBe("07:00");
    expect(list[3].start).toBe("07:00");
    expect(list[4]).toMatchObject({ start: "10:00", end: "11:00", changed: true });
    evaluate(s);
    const dates = s.rota!.shifts.filter((x) => x.patternId === p.id || x.patternId === next.id).map((x) => x.date);
    expect(new Set(dates).size).toBe(dates.length);
  });

  it("treats an approved swap on a rota shift as 'Just this shift'", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s))!;
    const [a, b] = shiftsOf(s, p.id);
    expect(applySwap(s, a.id, FAMILY)).toBe(true);
    expect(a).toMatchObject({ caregiverId: FAMILY, changed: true });
    expect(b.caregiverId).toBe(CAREGIVER);
  });
});

describe("tasks follow the shift (CC-266)", () => {
  it("moves open tasks with the shift, marks where they came from, and tells the earlier person once", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s))!;
    const a = shiftsOf(s, p.id)[0];
    const tasks = tasksOf(s, a.id);
    expect(tasks.map((t) => t.title)).toEqual(templateFor(s, "morning").map((t) => t.title));
    const before = alertsTo(s, "caregiver").length;
    changeShift(s, GUARDIAN, a.id, "one", { start: a.start, end: a.end, caregiverId: FAMILY });
    expect(tasksOf(s, a.id).every((t) => t.movedFrom === CAREGIVER)).toBe(true);
    expect(movedLine(s, tasksOf(s, a.id)[0])).toBe("Moved from Caregiver's shift");
    expect(myShifts(s, CAREGIVER).some((x) => x.shift.id === a.id)).toBe(false);
    expect(myShifts(s, FAMILY).map((x) => x.shift.id)).toContain(a.id);
    expect(alertsTo(s, "caregiver").length).toBe(before + 1);
    expect(alertsTo(s, "family").length).toBe(1);
    changeShift(s, GUARDIAN, a.id, "one", { start: a.start, end: a.end, caregiverId: CAREGIVER });
    expect(tasksOf(s, a.id).every((t) => !t.movedFrom)).toBe(true);
  });

  it("only the person on today's shift finishes its tasks, and done tasks keep who did them", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6], from: todayOf(s) }))!;
    const [today, tomorrow] = shiftsOf(s, p.id);
    const t = tasksOf(s, today.id)[0];
    expect(doneShiftTask(s, FAMILY, t.id, true)).toBe(false);
    expect(doneShiftTask(s, CAREGIVER, tasksOf(s, tomorrow.id)[0].id, true)).toBe(false);
    expect(doneShiftTask(s, CAREGIVER, t.id, true)).toBe(true);
    expect(t.doneBy).toBe(CAREGIVER);
    changeShift(s, GUARDIAN, today.id, "one", { start: today.start, end: today.end, caregiverId: FAMILY });
    expect(t.doneBy).toBe(CAREGIVER);
    expect(t.movedFrom).toBeUndefined();
    expect(tasksOf(s, today.id).filter((x) => !x.doneBy).every((x) => x.movedFrom === CAREGIVER)).toBe(true);
  });
});

describe("days a caregiver can't work (CC-267)", () => {
  it("uncovers their shifts on those days and tells Guardian without the reason", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s))!;
    const a = shiftsOf(s, p.id)[0];
    expect(markUnavailable(s, CAREGIVER, [a.date], "Doctor's appointment")).toBe(true);
    expect(a).toMatchObject({ caregiverId: null, unavailableBy: CAREGIVER });
    const alert = s.alerts.filter((x) => x.to.includes("guardian") && x.key?.startsWith("rota-unavailable")).at(-1)!;
    expect(alert.detail).toContain("Caregiver can't work");
    expect(alert.detail).not.toContain("Doctor");
    expect(JSON.stringify(s.audit)).not.toContain("Doctor");
    expect(unavailableFor(s, GUARDIAN)[0].reason).toBeUndefined();
    expect(unavailableFor(s, CAREGIVER)[0].reason).toBe("Doctor's appointment");
  });

  it("makes later shifts on those days uncovered too, and gives the shift back when the mark is removed", () => {
    const s = noon();
    const later = nextDays(s, 70).filter((d) => [1, 3, 5].includes(new Date(`${d}T12:00:00`).getDay())).at(-1)!;
    expect(markUnavailable(s, CAREGIVER, [later])).toBe(true);
    const p = createPattern(s, GUARDIAN, weekly(s))!;
    s.clockOffsetMin += 21 * 1440;
    evaluate(s);
    const made = shiftsOf(s, p.id).find((x) => x.date === later)!;
    expect(made).toMatchObject({ caregiverId: null, unavailableBy: CAREGIVER });
    const u = s.rota!.unavailable.find((x) => x.date === later)!;
    expect(unmarkUnavailable(s, FAMILY, u.id)).toBe(false);
    expect(unmarkUnavailable(s, CAREGIVER, u.id)).toBe(true);
    expect(made.caregiverId).toBe(CAREGIVER);
    expect(made.unavailableBy).toBeUndefined();
  });

  it("refuses Elder, Guardian and past days", () => {
    const s = noon();
    expect(markUnavailable(s, ELDER, [day(s, 1)])).toBe(false);
    expect(markUnavailable(s, GUARDIAN, [day(s, 1)])).toBe(false);
    expect(markUnavailable(s, CAREGIVER, [day(s, -1)])).toBe(false);
  });
});

describe("four weeks of coverage (CC-268)", () => {
  it("lists 28 days with gaps first, flags gaps inside 14 days, and reads each day as one line", () => {
    const s = noon();
    createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6] }));
    const p2 = createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6], start: "17:00", end: "20:00", type: "evening", caregiverId: null }))!;
    const cov = coverage(s);
    expect(cov.length).toBe(COVERAGE_DAYS);
    const d1 = cov[1];
    expect(d1.slots[0]).toMatchObject({ gap: true, soon: true });
    expect(d1.slots[1].gap).toBe(false);
    expect(cov[SOON_DAYS + 1].slots[0]).toMatchObject({ gap: true, soon: false });
    expect(coverageGapCount(s)).toBe(shiftsOf(s, p2.id).filter((x) => daysBetween(todayOf(s), x.date) < COVERAGE_DAYS).length);
    const line = dayLine(s, d1);
    expect(line).toMatch(/: 1 gap\. Evening, 5:00 PM to 8:00 PM, uncovered\. Morning, 8:00 AM to 12:00 PM, Caregiver\.$/);
  });

  it("says every shift is covered when there are no gaps", () => {
    const s = noon();
    createPattern(s, GUARDIAN, weekly(s));
    expect(coverageGapCount(s)).toBe(0);
  });

  it("posts a gap to the Help board, or asks one person who can say yes or no", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s, { caregiverId: null }))!;
    const [a, b] = shiftsOf(s, p.id);
    const req = postGap(s, GUARDIAN, a.id)!;
    expect(req).toMatchObject({ kind: "other", date: a.date, time: a.start });
    expect(a.helpId).toBe(req.id);
    expect(postGap(s, CAREGIVER, b.id)).toBeNull();
    expect(askToCover(s, CAREGIVER, b.id, FAMILY)).toBe(false);
    expect(askToCover(s, GUARDIAN, b.id, FAMILY)).toBe(true);
    expect(askedOf(s, FAMILY).map((x) => x.id)).toEqual([b.id]);
    expect(answerCover(s, CAREGIVER, b.id, true)).toBe(false);
    expect(answerCover(s, FAMILY, b.id, true)).toBe(true);
    expect(b).toMatchObject({ caregiverId: FAMILY, changed: true });
    expect(b.askedTo).toBeUndefined();
    expect(s.alerts.some((x) => x.to.includes("guardian") && x.detail.includes("Family member will cover"))).toBe(true);
  });

  it("a no leaves the gap and tells Guardian", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s, { caregiverId: null }))!;
    const [a] = shiftsOf(s, p.id);
    askToCover(s, GUARDIAN, a.id, CAREGIVER);
    expect(answerCover(s, CAREGIVER, a.id, false)).toBe(true);
    expect(a.caregiverId).toBeNull();
    expect(s.alerts.some((x) => x.to.includes("guardian") && x.detail.includes("Caregiver can't cover"))).toBe(true);
  });
});

describe("task lists for each shift type (CC-269)", () => {
  it("adds, moves and removes tasks, reaching shifts from tomorrow on but not today's", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6], from: todayOf(s) }))!;
    const [today, tomorrow] = shiftsOf(s, p.id);
    const before = tasksOf(s, today.id).map((t) => t.title);
    const item = addTemplateItem(s, GUARDIAN, "morning", "Water the plants")!;
    expect(tasksOf(s, tomorrow.id).map((t) => t.title)).toContain("Water the plants");
    expect(tasksOf(s, today.id).map((t) => t.title)).toEqual(before);
    expect(moveTemplateItem(s, GUARDIAN, item.id, -1)).toBe(true);
    expect(tasksOf(s, tomorrow.id).at(-2)!.title).toBe("Water the plants");
    expect(removeTemplateItem(s, GUARDIAN, item.id)).toBe(true);
    expect(tasksOf(s, tomorrow.id).map((t) => t.title)).not.toContain("Water the plants");
    expect(addTemplateItem(s, CAREGIVER, "morning", "Nope")).toBeNull();
  });

  it("a medicine task names no medicine or dose and points to the medicine schedule", () => {
    const s = noon();
    const item = addTemplateItem(s, GUARDIAN, "evening", "Metformin 500 mg", true)!;
    expect(item.title).toBe("Evening medicines (see the medicine schedule)");
    expect(item.medicines).toBe(true);
    for (const t of s.rota!.templates.filter((x) => x.medicines)) for (const m of s.meds) expect(t.title).not.toContain(m.name);
  });
});

describe("who is coming today, on Elder's home (CC-270)", () => {
  it("names the next person today from the rota, with a spoken line", () => {
    const s = noon();
    at(s, "07:00");
    createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6], from: todayOf(s), start: "09:00", end: "13:00" }));
    const c = comingToday(s)!;
    expect(c.kind).toBe("person");
    expect(comingTodaySay(c)).toBe("Caregiver is coming at 9 in the morning.");
  });

  it("says Guardian is arranging someone for an uncovered shift, never a blank", () => {
    const s = noon();
    at(s, "07:00");
    createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6], from: todayOf(s), start: "17:00", end: "20:00", type: "evening", caregiverId: null }));
    const c = comingToday(s)!;
    expect(c.kind).toBe("arranging");
    expect(comingTodaySay(c)).toBe("Guardian is arranging someone for 5 in the evening.");
  });

  it("says who is here now while a shift is on", () => {
    const s = noon();
    at(s, "10:00");
    createPattern(s, GUARDIAN, weekly(s, { days: [0, 1, 2, 3, 4, 5, 6], from: todayOf(s), start: "09:00", end: "13:00" }));
    expect(comingTodaySay(comingToday(s)!)).toBe("Caregiver is with you until 1 in the afternoon.");
  });

  it("falls back to the weekly schedule when there's no rota", () => {
    const s = noon();
    at(s, "07:00");
    const c = comingToday(s);
    const legacy = s.shifts.filter((x) => x.days.includes(clock(s).getDay()));
    if (legacy.length) expect(c).not.toBeNull();
  });

  it("speaks times the way people say them", () => {
    expect(spokenTime("09:00")).toBe("9 in the morning");
    expect(spokenTime("14:30")).toBe("2:30 in the afternoon");
    expect(spokenTime("12:00")).toBe("noon");
    expect(spokenTime("22:00")).toBe("10 at night");
  });
});

describe("Shift Patterns demo scenario (CC-271)", () => {
  it("loads Caregiver's mornings, Evening caregiver's evenings, one moved shift and exactly one gap, on labelled dummy profiles", () => {
    const s = noon();
    loadShiftPatternsDemo(s);
    expect(s.demoScenario).toBe("shift-patterns");
    const evening = s.members.find((m) => m.id === DEMO_CAREGIVER)!;
    expect(evening).toMatchObject({ name: "Evening caregiver", demo: true, status: "active" });
    expect(personTag(s, evening)).toBe(DEMO_LABEL);
    expect(personTag(s, s.members.find((m) => m.id === CAREGIVER))).toBe(DEMO_LABEL);
    expect(s.rota!.patterns.filter((p) => p.demo).length).toBe(2);
    expect(coverageGapCount(s)).toBe(1);
    const moved = myShifts(s, CAREGIVER, COVERAGE_DAYS).flatMap((x) => x.tasks).filter((t) => t.movedFrom === DEMO_CAREGIVER);
    expect(moved.length).toBeGreaterThan(0);
    expect(movedLine(s, moved[0])).toBe("Moved from Evening caregiver's shift");
    expect(s.audit.at(-1)!.resource).toContain("dummy profiles");
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("loads again without doubling anything", () => {
    const s = noon();
    loadShiftPatternsDemo(s);
    const shifts = s.rota!.shifts.length;
    loadShiftPatternsDemo(s);
    expect(s.rota!.shifts.length).toBe(shifts);
    expect(s.members.filter((m) => m.id === DEMO_CAREGIVER).length).toBe(1);
    expect(coverageGapCount(s)).toBe(1);
  });
});

describe("saved state", () => {
  it("opens a state saved before Sprint 28 (no rota) without errors", () => {
    const s = noon();
    delete (s as Partial<State>).rota;
    expect(() => evaluate(s)).not.toThrow();
    expect(coverage(s).length).toBe(COVERAGE_DAYS);
    expect(s.rota).toBeUndefined();
    expect(createPattern(s, GUARDIAN, weekly(s))).toBeTruthy();
  });

  it("keeps the audit chain valid through a full rota day", () => {
    const s = noon();
    const p = createPattern(s, GUARDIAN, weekly(s))!;
    const [a] = shiftsOf(s, p.id) as RotaShift[];
    markUnavailable(s, CAREGIVER, [a.date], "Private");
    askToCover(s, GUARDIAN, a.id, FAMILY);
    answerCover(s, FAMILY, a.id, true);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});
