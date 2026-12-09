import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock } from "../data/selectors";
import { can } from "../data/policy";
import { verifyChain } from "../data/audit";
import {
  ELDER_CARD_TITLE, ELDER_EMPTY, NO_ONE_YET, QUIET_BUTTON, QUIET_SHOWN,
  addVisit, askForHoliday, elderWeek, freeDayNear, holidayState, lonelyHolidays, markHoliday, moveVisit, overlapNote, planDays,
  removeVisit, setQuietDay, undoQuietDay, unmarkHoliday, visitProblem,
} from "../data/visits";
import { claimHelp } from "../data/help";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { State } from "../data/types";

// Sprint 46 "Holiday visits" (CC-357 – CC-359), on the clearly labelled dummy profiles only. Pinned to noon.

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const day = (s: State, n: number) => ymd(addDays(clock(s), n));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
/** A circle with no planned visits, holidays or weekly calls, so each test sets up only what it checks. */
const clean = () => { const s = noon(); s.familyVisits = []; s.holidayDays = []; s.visitQuietDays = []; s.weeklyCalls = []; return s; };

describe("CC-357: one shared visit plan", () => {
  it("AC1: Guardian and a family member each add a visit; both see the same plan for the next four weeks", () => {
    const s = clean();
    expect(addVisit(s, GUARDIAN, { date: day(s, 3), start: "10:00", end: "11:00" })).not.toBeNull();
    expect(addVisit(s, FAMILY, { date: day(s, 10), start: "15:00", end: "17:00" })).not.toBeNull();
    const g = planDays(s, GUARDIAN), f = planDays(s, FAMILY);
    expect(g).toEqual(f);
    expect(g.map((d) => d.date)).toEqual([day(s, 3), day(s, 10)]);
    expect(visitProblem(s, { date: day(s, 28), start: "10:00", end: "11:00" })).toMatch(/next 4 weeks/);
    expect(visitProblem(s, { date: day(s, -1), start: "10:00", end: "11:00" })).toMatch(/today or a day ahead/);
    expect(visitProblem(s, { date: day(s, 1), start: "11:00", end: "10:00" })).toMatch(/end after/);
  });

  it("AC1: caregivers can't see or add to the plan, and the refusal is in the access log", () => {
    const s = clean();
    expect(can(s, CAREGIVER, "read", "visits")).toBe(false);
    expect(planDays(s, CAREGIVER)).toEqual([]);
    expect(addVisit(s, CAREGIVER, { date: day(s, 2), start: "10:00", end: "11:00" })).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
  });

  it("AC2: an overlapping visit still saves, with a gentle note naming who and a free day nearby", () => {
    const s = clean();
    addVisit(s, GUARDIAN, { date: day(s, 4), start: "10:00", end: "12:00" });
    const saved = addVisit(s, FAMILY, { date: day(s, 4), start: "11:00", end: "13:00" })!;
    expect(saved).not.toBeNull();
    expect(saved.overlap).toHaveLength(1);
    expect(saved.freeDay).toBe(day(s, 5));
    expect(overlapNote(s, saved)).toMatch(/^Guardian is also visiting then\. .+ is free, if that suits you better\.$/);
    expect(freeDayNear(s, day(s, 4))).toBe(day(s, 5));
  });

  it("AC3: moving or removing a visit shows for everyone; only its planner or Guardian can change it; the log keeps who and when", () => {
    const s = clean();
    const v = addVisit(s, FAMILY, { date: day(s, 2), start: "14:00", end: "15:00" })!.visit;
    expect(moveVisit(s, FAMILY, v.id, { date: day(s, 6), start: "09:00", end: "10:00" })).not.toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "updated", resource: "a visit to Elder" });
    expect(planDays(s, GUARDIAN)[0].date).toBe(day(s, 6));
    const g = addVisit(s, GUARDIAN, { date: day(s, 7), start: "09:00", end: "10:00" })!.visit;
    expect(moveVisit(s, FAMILY, g.id, { date: day(s, 8), start: "09:00", end: "10:00" })).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    expect(removeVisit(s, GUARDIAN, v.id)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "removed" });
    expect(planDays(s, FAMILY).map((d) => d.date)).toEqual([day(s, 7)]);
    expect(s.audit.every((a) => !/14:00|09:00/.test(a.resource))).toBe(true);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});

describe("CC-358: holidays with no one yet", () => {
  it("AC1: Guardian marks a holiday; with no visit, call or claimed help it shows No one yet", () => {
    const s = clean();
    expect(markHoliday(s, FAMILY, day(s, 12), "Christmas Day")).toBeNull();
    const h = markHoliday(s, GUARDIAN, day(s, 12), "Christmas Day")!;
    expect(holidayState(s, h)).toEqual({ kind: "none" });
    expect(NO_ONE_YET).toBe("No one yet");
    expect(lonelyHolidays(s).map((x) => x.id)).toEqual([h.id]);
    expect(planDays(s, FAMILY)[0]).toMatchObject({ date: day(s, 12), holiday: { label: "Christmas Day" }, holidayState: { kind: "none" } });
  });

  it("AC2: Ask the circle sends a help request for that day, and the day shows Asked", () => {
    const s = clean();
    const h = markHoliday(s, GUARDIAN, day(s, 12), "Christmas Day")!;
    expect(askForHoliday(s, FAMILY, h.id)).toBeNull();
    const r = askForHoliday(s, GUARDIAN, h.id)!;
    expect(r).toMatchObject({ kind: "visit", date: day(s, 12), holidayId: h.id, status: "open" });
    expect(r.title).toMatch(/^Visit Elder on /);
    expect(r.audience).toContain(FAMILY);
    expect(r.audience).not.toContain(GUARDIAN);
    expect(r.audience).not.toContain(CAREGIVER);
    expect(holidayState(s, h)).toEqual({ kind: "asked" });
    expect(askForHoliday(s, GUARDIAN, h.id)).toBeNull();
  });

  it("AC3: once someone claims it, or a visit is planned that day, the holiday is covered and names them", () => {
    const s = clean();
    const h = markHoliday(s, GUARDIAN, day(s, 12))!;
    const r = askForHoliday(s, GUARDIAN, h.id)!;
    claimHelp(s, FAMILY, r.id, r.rev);
    expect(holidayState(s, h)).toEqual({ kind: "covered", who: [FAMILY] });
    expect(lonelyHolidays(s)).toEqual([]);
    const h2 = markHoliday(s, GUARDIAN, day(s, 20))!;
    addVisit(s, FAMILY, { date: day(s, 20), start: "12:00", end: "14:00" });
    expect(holidayState(s, h2).kind).toBe("covered");
    expect(unmarkHoliday(s, GUARDIAN, h2.id)).toBe(true);
    expect(planDays(s, GUARDIAN).find((d) => d.date === day(s, 20))?.holiday).toBeUndefined();
  });
});

describe("CC-359: Elder's week and her quiet day", () => {
  it("AC1: Elder's card lists who is coming this week by name and day only, with an empty state", () => {
    const s = clean();
    expect(elderWeek(s).every((d) => !d.visitors.length)).toBe(true);
    expect(ELDER_CARD_TITLE).toBe("Visiting this week");
    expect(ELDER_EMPTY).toBe("No visits planned this week");
    addVisit(s, FAMILY, { date: day(s, 2), start: "14:00", end: "16:00" });
    addVisit(s, GUARDIAN, { date: day(s, 9), start: "14:00", end: "16:00" });
    const week = elderWeek(s);
    expect(week).toHaveLength(7);
    expect(week[2].visitors.map((v) => v.name)).toEqual(["Family member"]);
    expect(week.flatMap((d) => d.visitors)).toHaveLength(1);
  });

  it("AC2: I'd like a quiet day sends each visitor one kind note offering another day, and never says why", () => {
    const s = clean();
    addVisit(s, FAMILY, { date: day(s, 2), start: "14:00", end: "16:00" });
    expect(setQuietDay(s, FAMILY, day(s, 2))).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    const q = setQuietDay(s, ELDER, day(s, 2))!;
    expect(q).not.toBeNull();
    const notes = s.alerts.filter((a) => a.key?.startsWith(`visit-quiet-${q.id}`));
    expect(notes).toHaveLength(1);
    expect(notes[0].to).toEqual(["family"]);
    expect(notes[0].detail).toMatch(/^Elder would like a quiet day on .+\. Could you visit another day\? .+ is free\.$/);
    expect(notes[0].detail).not.toMatch(/tired|sick|unwell|because/i);
    expect(elderWeek(s)[2].quiet).toBe(true);
    expect(QUIET_BUTTON).toBe("I'd like a quiet day");
    expect(QUIET_SHOWN).toBe("Quiet day, your choice");
    expect(setQuietDay(s, ELDER, day(s, 9))).toBeNull();
  });

  it("AC3: Elder can undo it; the notes are withdrawn and the log keeps who and when", () => {
    const s = clean();
    addVisit(s, FAMILY, { date: day(s, 2), start: "14:00", end: "16:00" });
    const q = setQuietDay(s, ELDER, day(s, 2))!;
    expect(undoQuietDay(s, ELDER, day(s, 2))).toBe(true);
    expect(s.alerts.some((a) => a.key?.startsWith(`visit-quiet-${q.id}`))).toBe(false);
    expect(elderWeek(s)[2].quiet).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "updated" });
  });

  it("AC4: the card is at least 20px everywhere, and the browser suite checks it at 200% text", () => {
    const css = read("src/components/sprint46.css");
    for (const rule of css.match(/\.vp-elder[^{]*\{[^}]*font-size:[^}]*\}/g) ?? []) expect(rule).toMatch(/font-size: max\((2[0-9])px/);
    expect(read("tests/e2e/sprint46.py")).toMatch(/200%|textScale|text_size/);
  });
});

describe("Sprint 46 data rules", () => {
  it("the demo has labelled dummy visits, a holiday and three standing jobs", () => {
    const s = noon();
    expect(s.familyVisits?.every((v) => v.demo)).toBe(true);
    expect(s.holidayDays?.length).toBe(1);
    expect(s.standingJobs?.map((j) => j.id)).toEqual(["job-eyes", "job-pharmacy", "job-post"]);
  });
});
