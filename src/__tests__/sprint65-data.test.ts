// Sprint 65 data rules, on the clearly labelled dummy profiles only: Leave by (CC-589, CC-590), the morning card
// (CC-591, CC-592), the rest check (CC-593, CC-594), the same name twice (CC-595, CC-596), food and moving notes
// (CC-587, CC-588, CC-597, CC-598), circle starters (CC-602, CC-603), a sitter link (CC-604, CC-605), Who looked this
// week (CC-606, CC-607) and a pasted hospital list (CC-609, CC-610).
import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { audit, evaluate } from "../data/store";
import { setAlertLevel } from "../data/alertLevels";
import { clock, dosesFor, todayOf } from "../data/selectors";
import { minutesOfDay, toMin, ymd, addDays } from "../lib/time";
import { leaveCircle, removeMember } from "../data/circleExit";
import { ridesFor } from "../data/rides";
import * as lb from "../data/leaveBy";
import * as mc from "../data/morningCard";
import * as rc from "../data/restCheck";
import * as sn from "../data/sameName";
import * as fn from "../data/foodNotes";
import * as mv from "../data/moveNotes";
import * as cs from "../data/circleStarters";
import * as sl from "../data/sitterLink";
import * as wl from "../data/whoLooked";
import * as pm from "../data/pasteMeds";
import type { Appointment, Medication, State } from "../data/types";

/** What a page adds to the access log as it opens (actions.logView). */
const logView = (s: State, by: string, page: string) => audit(s, by, "viewed", page);
/** The people here are in this computer's own time zone, so "07:30" is 7:30 for them wherever the tests run. */
const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const at = (time: string, prep?: (s: State) => void) => {
  const s = seed();
  for (const m of s.members) m.timeZone = HERE;
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  prep?.(s);
  evaluate(s);
  return s;
};
const later = (s: State, min: number) => { s.clockOffsetMin += min; evaluate(s); return s; };
const auditText = (s: State) => JSON.stringify(s.audit);
const alertText = (s: State) => JSON.stringify(s.alerts);
const offShift = (s: State) => { s.visits = s.visits.filter((v) => v.date !== todayOf(s)); return s; };
const onShift = (s: State) => { offShift(s).visits.push({ id: "v-test", shiftId: "s-caregiver", caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() } as never); return s; };

const visit = (s: State, over: Partial<Appointment> = {}): Appointment => {
  const a = { ...s.appointments[0], id: "ap-test", date: todayOf(s), time: "15:00", status: "scheduled", travelMin: 40, escortId: GUARDIAN, ride: undefined, leaveBySent: undefined, elderPrivate: undefined, title: "Eye check", ...over } as Appointment;
  s.appointments = [...s.appointments.filter((x) => x.id !== "ap-test"), a];
  return a;
};
const leaveAlerts = (s: State) => s.alerts.filter((a) => a.key?.startsWith("leave-by-ap-test"));

describe("CC-589: travel time and Leave by", () => {
  it("is the visit's time less the drive", () => {
    expect(lb.leaveByText({ date: "2026-12-28", time: "15:00", travelMin: 40 })).toBe("Leave by 2:20 PM");
    expect(lb.leaveByText({ date: "2026-12-28", time: "15:00", travelMin: 0 })).toBe("Leave by 3:00 PM");
    expect(lb.leaveByText({ date: "2026-12-28", time: "01:00", travelMin: 120 })).toBe("Leave by 11:00 PM, the evening before");
    expect(lb.leaveByText({ date: "2026-12-28", time: "15:00" })).toBeNull();
  });

  it("takes whole minutes from 0 to 240, or nothing", () => {
    expect(lb.readTravel("")).toEqual({});
    expect(lb.readTravel(" 40 ")).toEqual({ min: 40 });
    expect(lb.readTravel("0")).toEqual({ min: 0 });
    expect(lb.readTravel("240")).toEqual({ min: 240 });
    for (const bad of ["241", "-5", "1.5", "forty", "1e2"]) expect(lb.readTravel(bad), bad).toEqual({ problem: lb.TRAVEL_PROBLEM });
  });

  it("shows on the ride of whoever drives", () => {
    const s = at("09:00", (x) => { visit(x, { ride: { needed: true, by: FAMILY } as never, escortId: undefined }); });
    expect(ridesFor(s, FAMILY).find((r) => r.id === "ap-test")?.leaveBy).toBe("Leave by 2:20 PM");
    expect(lb.driverOf(s, s.appointments.find((a) => a.id === "ap-test")!)).toBe(FAMILY);
    expect(lb.driverOf(s, { escortId: ELDER } as never)).toBeUndefined();
  });
});

describe("CC-590: one quiet reminder for the driver", () => {
  it("goes out 15 minutes before, once, to the driver only, and says nothing about the visit", () => {
    const s = at("14:04", visit);
    expect(leaveAlerts(s).length).toBe(0);
    later(s, 1);
    expect(leaveAlerts(s).length).toBe(1);
    const a = leaveAlerts(s)[0];
    expect(a.to).toEqual(["guardian"]);
    expect(a.title).toBe("Reminder from Circle Care");
    expect(`${a.title} ${a.detail}`).not.toContain("Eye check");
    for (let i = 0; i < 4; i++) later(s, 3);
    evaluate(JSON.parse(JSON.stringify(s)) as State);
    expect(leaveAlerts(s).length).toBe(1);
  });

  it("goes again when the time moves, and never for a cancelled visit or after it's time to go", () => {
    const s = at("14:06", visit);
    expect(leaveAlerts(s).length).toBe(1);
    s.appointments.find((a) => a.id === "ap-test")!.time = "16:00";
    later(s, 60);
    expect(leaveAlerts(s).length).toBe(2);
    expect(leaveAlerts(at("14:06", (x) => { visit(x, { status: "cancelled" }); })).length).toBe(0);
    expect(leaveAlerts(at("14:30", visit)).length).toBe(0);
    expect(leaveAlerts(at("14:06", (x) => { visit(x, { travelMin: undefined }); })).length).toBe(0);
  });

  it("is listed without a banner in quiet hours, and in the Calm style", () => {
    const quiet = at("06:06", (x) => { visit(x, { time: "07:00" }); });
    expect(leaveAlerts(quiet)[0].silent).toBe(true);
    expect(leaveAlerts(at("14:06", (x) => { setAlertLevel(x, GUARDIAN, "calm"); visit(x); }))[0].silent).toBe(true);
    expect(leaveAlerts(at("14:06", (x) => { setAlertLevel(x, GUARDIAN, "every"); visit(x); }))[0].silent).toBeFalsy();
  });
});

describe("CC-591, CC-592: the morning card", () => {
  it("shows from 5 AM to noon with the day's doses, and the ring counts what's given", () => {
    expect(mc.morningCard(at("04:59"), GUARDIAN)).toBeNull();
    expect(mc.morningCard(at("12:00"), GUARDIAN)).toBeNull();
    const s = at("07:30");
    const c = mc.morningCard(s, GUARDIAN)!;
    expect(c.doses.length).toBe(dosesFor(s).length);
    expect(c.doses.map((d) => d.time)).toEqual([...c.doses.map((d) => d.time)].sort());
    expect(mc.ringLabel(c)).toBe(`${c.given} of ${c.doses.length} doses given today`);
    expect(mc.morningCard(s, ELDER)).toBeNull();
  });

  it("hides until the next day, for that person only", () => {
    const s = at("07:30");
    mc.hideMorning(s, GUARDIAN);
    expect(mc.morningCard(s, GUARDIAN)).toBeNull();
    expect(s.members.find((m) => m.id === FAMILY)?.morningHiddenOn).toBeUndefined();
    s.clockOffsetMin += 1440;
    expect(mc.morningCard(s, GUARDIAN)).not.toBeNull();
  });

  it("leaves out what someone may not see: a caregiver off shift gets no doses or tasks, and nobody but Guardian gets it while sharing is paused", () => {
    const s = at("07:30");
    offShift(s);
    const off = mc.morningCard(s, CAREGIVER);
    expect(off?.doses ?? []).toEqual([]);
    expect(off?.tasks.filter((t) => t.key.startsWith("t-")) ?? []).toEqual([]);
    onShift(s);
    expect(mc.morningCard(s, CAREGIVER)!.doses.length).toBeGreaterThan(0);
    s.settings.sharingPaused = true;
    expect(mc.morningCard(s, FAMILY)).toBeNull();
    expect(mc.morningCard(s, CAREGIVER)).toBeNull();
    expect(mc.morningCard(s, GUARDIAN)).not.toBeNull();
  });
});

describe("CC-593, CC-594: my rest check", () => {
  const dow = (s: State) => new Date(`${todayOf(s)}T12:00:00Z`).getUTCDay();
  it("is off until turned on, then asks once on the chosen day", () => {
    const s = at("10:00");
    expect(rc.cardShows(s, CAREGIVER)).toBe(false);
    rc.setCheck(s, CAREGIVER, true, (dow(s) + 1) % 7);
    expect(rc.cardShows(s, CAREGIVER)).toBe(false);
    rc.setCheck(s, CAREGIVER, true, dow(s));
    expect(rc.cardShows(s, CAREGIVER)).toBe(true);
    expect(rc.answer(s, CAREGIVER, "worn")).toBe(true);
    expect(rc.cardShows(s, CAREGIVER)).toBe(false);
    expect(rc.weeks(s, CAREGIVER).at(-1)?.level).toBe("worn");
    expect(rc.weeks(s, CAREGIVER).length).toBe(8);
  });

  it("is private: nobody else reads it, and no log line or alert says it's in use", () => {
    const s = at("10:00");
    const [log, alerts] = [auditText(s), alertText(s)];
    rc.setCheck(s, CAREGIVER, true, dow(s));
    rc.answer(s, CAREGIVER, "worn");
    expect(auditText(s)).toBe(log);
    expect(alertText(s)).toBe(alerts);
    for (const other of [GUARDIAN, FAMILY, ELDER]) { expect(rc.myCheck(s, other)).toBeUndefined(); expect(rc.weeks(s, other)).toEqual([]); }
    expect(rc.setCheck(s, ELDER, true, 0)).toBe(false);
  });

  it("deletes the answers when asked, and everything when the person leaves", () => {
    const s = at("10:00");
    rc.setCheck(s, FAMILY, true, dow(s)); rc.answer(s, FAMILY, "okay");
    rc.deleteAnswers(s, FAMILY);
    expect(rc.myCheck(s, FAMILY)).toMatchObject({ on: true, answers: [] });
    leaveCircle(s, FAMILY);
    expect(s.restChecks).toEqual([]);
  });

  it("offers cover where each person already asks for it", () => {
    const s = at("10:00");
    expect(rc.coverPath(s, GUARDIAN)).toBe("/app/guardian/breaks");
    expect(rc.coverPath(s, CAREGIVER)).toBe("/app/caregiver/schedule");
    expect(rc.coverPath(s, FAMILY)).toBe("/app/family/visit-swaps");
  });
});

describe("CC-595, CC-596: the same name twice", () => {
  const copyOf = (m: Medication, over: Partial<Medication> = {}): Medication => ({ ...structuredClone(m), id: "med-twin", strength: "40 mg", history: [], ...over });
  it("finds an active entry with the same name, whatever the case or spacing", () => {
    const s = at("10:00");
    const m = s.meds.find((x) => !x.stopped)!;
    expect(sn.sameNameMatch(s, `  ${m.name.toUpperCase()} `)?.id).toBe(m.id);
    expect(sn.sameNameMatch(s, m.name, m.id)).toBeUndefined();
    expect(sn.sameNameMatch(s, "Nothing like it")).toBeUndefined();
    m.stopped = { at: clock(s).toISOString(), by: GUARDIAN } as never;
    expect(sn.sameNameMatch(s, m.name)).toBeUndefined();
  });

  it("keeps both only with a reason, shows it on both, and puts it in both histories", () => {
    const s = at("10:00");
    const m = s.meds.find((x) => !x.stopped)!;
    expect(sn.keepBoth(s, GUARDIAN, copyOf(m), "  ")).toBe(false);
    expect(s.meds.some((x) => x.id === "med-twin")).toBe(false);
    expect(sn.keepBoth(s, GUARDIAN, copyOf(m), "Different strength")).toBe(true);
    const added = s.meds.find((x) => x.id === "med-twin")!;
    for (const x of [m, added]) {
      expect(sn.sameNameNote(s, GUARDIAN, x)).toBe("Different strength");
      expect(x.history.at(-1)?.change).toBe("Same name kept twice: Different strength");
      expect(x.history.at(-1)?.by).toBe(GUARDIAN);
    }
    added.stopped = { at: clock(s).toISOString(), by: GUARDIAN } as never;
    expect(sn.sameNameNote(s, GUARDIAN, m)).toBeNull();
    expect(auditText(s)).not.toContain("Different strength");
  });
});

describe("CC-587, CC-588: food notes", () => {
  it("are Elder's alone until she picks who sees each, and never in the log", () => {
    const s = at("10:00");
    const n = fn.addFood(s, ELDER, "allergy", "  Kiwi   fruit ")!;
    expect(n.text).toBe("Kiwi fruit");
    for (const p of [GUARDIAN, FAMILY]) expect(fn.visibleNotes(s, p).some((x) => x.id === n.id)).toBe(false);
    fn.shareFood(s, ELDER, n.id, [FAMILY, "stranger"]);
    expect(n.sharedWith).toEqual([FAMILY]);
    expect(fn.visibleNotes(s, FAMILY).some((x) => x.id === n.id)).toBe(true);
    expect(fn.shareFood(s, GUARDIAN, n.id, [GUARDIAN])).toBe(false);
    expect(fn.removeFood(s, GUARDIAN, n.id)).toBe(false);
    expect(auditText(s)).not.toContain("Kiwi");
    expect(fn.addFood(s, FAMILY, "like", "Cake")).toBeNull();
  });

  it("asks for a kind and up to 60 characters", () => {
    const s = at("10:00");
    expect(fn.noteProblem(s, "", "Kiwi")).toBeTruthy();
    expect(fn.noteProblem(s, "like", " ")).toBeTruthy();
    expect(fn.noteProblem(s, "like", "x".repeat(61))).toBeTruthy();
    expect(fn.noteProblem(s, "like", "x".repeat(60))).toBeNull();
  });

  it("shows Elder what Guardian changed until she has looked", () => {
    const s = at("10:00");
    const n = s.foodNotes!.find((x) => x.sharedWith.includes(GUARDIAN))!;
    const was = n.text;
    s.aboutMe.guardianCanEdit = true;
    expect(fn.editFood(s, GUARDIAN, n.id, n.kind, "Walnuts and pecans")).toBe(true);
    expect(fn.changedForElder(s).map((x) => x.id)).toEqual([n.id]);
    expect(n.before).toContain(was);
    expect(alertText(s)).not.toContain("pecans");
    fn.seenFood(s, ELDER);
    expect(fn.changedForElder(s)).toEqual([]);
  });

  it("puts shared allergies on the runner's own grocery list, and stops at once when sharing is paused", () => {
    const s = at("10:00");
    const r = { by: FAMILY, place: "grocery" as const };
    expect(fn.runNotes(s, FAMILY, r)!.allergies.map((n) => n.text)).toEqual(["Walnuts"]);
    expect(fn.runNotes(s, GUARDIAN, r)).toBeNull();
    expect(fn.runNotes(s, FAMILY, { by: FAMILY, place: "pharmacy" as never })).toBeNull();
    offShift(s);
    expect(fn.visibleNotes(s, CAREGIVER)).toEqual([]);
    onShift(s);
    expect(fn.visibleNotes(s, CAREGIVER).length).toBeGreaterThan(0);
    s.settings.sharingPaused = true;
    expect(fn.runNotes(s, FAMILY, r)).toBeNull();
    expect(fn.visibleNotes(s, CAREGIVER)).toEqual([]);
  });

  it("drops someone who is removed from the circle", () => {
    const s = at("10:00");
    removeMember(s, GUARDIAN, FAMILY);
    expect(s.foodNotes!.some((n) => n.sharedWith.includes(FAMILY))).toBe(false);
    expect(s.moveNotes!.some((n) => n.sharedWith.includes(FAMILY))).toBe(false);
  });
});

describe("CC-597, CC-598: How to help me move", () => {
  it("holds Guardian's words until Elder says they look right", () => {
    const s = at("10:00", (x) => { x.aboutMe.guardianCanEdit = true; });
    onShift(s);
    expect(mv.saveMove(s, GUARDIAN, "walking", "Walk on my left side")).toBe(true);
    expect(mv.moveView(s, ELDER).find((v) => v.key === "walking")?.draft?.text).toBe("Walk on my left side");
    expect(mv.moveView(s, FAMILY).some((v) => v.key === "walking")).toBe(false);
    expect(mv.answerDraft(s, GUARDIAN, "walking", true)).toBe(false);
    expect(mv.answerDraft(s, ELDER, "walking", true)).toBe(true);
    expect(mv.helperMoves(s, CAREGIVER).some((n) => n.key === "walking")).toBe(false);
    mv.shareMove(s, ELDER, "walking", [CAREGIVER]);
    expect(mv.helperMoves(s, CAREGIVER).find((n) => n.key === "walking")?.text).toBe("Walk on my left side");
    expect(auditText(s) + alertText(s)).not.toContain("left side");
  });

  it("keeps Elder's words to 160 characters, and hides them all while sharing is paused", () => {
    const s = at("10:00");
    onShift(s);
    mv.saveMove(s, ELDER, "car", "y".repeat(200));
    expect(s.moveNotes!.find((n) => n.key === "car")!.text.length).toBe(160);
    expect(mv.moveView(s, GUARDIAN).find((v) => v.key === "car")?.note).toBeUndefined();
    expect(mv.helperMoves(s, CAREGIVER).length).toBeGreaterThan(0);
    s.settings.sharingPaused = true;
    expect(mv.helperMoves(s, CAREGIVER)).toEqual([]);
    expect(mv.moveView(s, FAMILY).filter((v) => v.note)).toEqual([]);
  });
});

describe("CC-602: circle starters", () => {
  it("has three, each with tasks and standing jobs in plain words, and no names, prices or medical advice", () => {
    expect(cs.STARTERS.length).toBe(3);
    for (const st of cs.STARTERS) {
      expect(st.items.some((i) => i.kind === "task")).toBe(true);
      expect(st.items.some((i) => i.kind === "job")).toBe(true);
      expect(new Set(st.items.map((i) => i.id)).size).toBe(st.items.length);
      expect(JSON.stringify(st)).not.toMatch(/\$|\bmg\b|\bdose\b|—/i);
    }
  });

  it("adds only what was ticked, with no owner, and never twice", () => {
    const s = at("10:00");
    const st = cs.STARTERS[0];
    const task = st.items.find((i) => i.kind === "task")!;
    const job = st.items.find((i) => i.kind === "job")!;
    const [help, jobs] = [s.help!.length, (s.standingJobs ?? []).length];
    expect(cs.addStarter(s, GUARDIAN, st.key, [task.id, job.id])).toEqual({ tasks: 1, jobs: 1 });
    expect(s.help!.length).toBe(help + 1);
    expect(s.standingJobs!.length).toBe(jobs + 1);
    const made = s.help!.find((r) => r.title === task.title)!;
    expect(made.status).toBe("open");
    expect(made.claimedBy).toBeUndefined();
    expect(cs.alreadyAdded(s, task) && cs.alreadyAdded(s, job)).toBe(true);
    expect(cs.addStarter(s, GUARDIAN, st.key, [task.id, job.id])).toEqual({ tasks: 0, jobs: 0 });
    expect(cs.addStarter(s, FAMILY, st.key, st.items.map((i) => i.id))).toEqual({ tasks: 0, jobs: 0 });
    expect(cs.addedLine({ tasks: 1, jobs: 2 })).toBe("Added 1 task and 2 standing jobs");
  });
});

describe("CC-604, CC-605: a sitter link", () => {
  const agreed = (days = 3, extra = {}) => { const s = at("10:00"); const l = sl.askLink(s, GUARDIAN, days)!; sl.answerLink(s, ELDER, l.id, true, extra); return { s, l: s.sitterLinks!.find((x) => x.id === l.id)! }; };

  it("opens only after Elder's yes, and only she can say it", () => {
    const s = at("10:00");
    expect(sl.askLink(s, FAMILY, 3)).toBeNull();
    for (const bad of [0, 8, 1.5]) expect(sl.askLink(s, GUARDIAN, bad)).toBeNull();
    const l = sl.askLink(s, GUARDIAN, 3)!;
    expect(l.code).toMatch(/^[0-9a-f]{32}$/);
    expect(sl.sitterView(s, l.code)).toEqual({ state: "ended" });
    expect(sl.answerLink(s, GUARDIAN, l.id, true)).toBe(false);
    expect(sl.answerLink(s, ELDER, l.id, true)).toBe(true);
    expect(sl.sitterView(s, l.code).state).toBe("open");
    expect(auditText(s) + alertText(s)).not.toContain(l.code);
  });

  it("shows roles, tasks and phones, and medicines or notes only if Elder adds them", () => {
    const { s, l } = agreed();
    const week = sl.weekFor(s, l);
    expect(week.days.length).toBeGreaterThanOrEqual(3);
    expect(week.days.every((d) => d.meds.length === 0)).toBe(true);
    expect(week.notes).toEqual([]);
    expect(week.contacts.length).toBeGreaterThan(0);
    const all = JSON.stringify(week);
    for (const m of s.meds) expect(all).not.toContain(m.name);
    for (const a of s.appointments) expect(all).not.toContain(a.title);
    expect(sl.setExtra(s, GUARDIAN, l.id, { meds: true })).toBe(false);
    sl.setExtra(s, ELDER, l.id, { meds: true });
    expect(sl.weekFor(s, l).days.some((d) => d.meds.length > 0)).toBe(true);
  });

  it("ends at its time, when either of them ends it, or while sharing is paused, and an unknown code looks the same as an ended one", () => {
    const { s, l } = agreed(1);
    s.settings.sharingPaused = true;
    expect(sl.sitterView(s, l.code)).toEqual({ state: "paused" });
    s.settings.sharingPaused = false;
    s.clockOffsetMin += 1440;
    expect(sl.sitterView(s, l.code)).toEqual({ state: "ended" });
    expect(sl.sitterView(s, "nope")).toEqual({ state: "ended" });
    const two = agreed();
    expect(sl.endLink(two.s, FAMILY, two.l.id)).toBe(false);
    expect(sl.endLink(two.s, GUARDIAN, two.l.id)).toBe(true);
    expect(sl.sitterView(two.s, two.l.code)).toEqual({ state: "ended" });
  });

  it("lists each opening once, not each reload, and logs it without the code", () => {
    const { s, l } = agreed();
    expect(sl.openedLink(s, l.code)).toBe(true);
    expect(sl.openedLink(s, l.code)).toBe(false);
    s.clockOffsetMin += 6;
    expect(sl.openedLink(s, l.code)).toBe(true);
    expect(l.opens.length).toBe(2);
    expect(sl.openedLink(s, "nope")).toBe(false);
    expect(auditText(s)).not.toContain(l.code);
  });
});

describe("CC-606, CC-607: who looked this week", () => {
  const looked = () => { const s = at("10:00"); s.audit = []; logView(s, FAMILY, "medications"); logView(s, FAMILY, "today's doses"); logView(s, GUARDIAN, "contacts"); logView(s, ELDER, "medications"); return s; };

  it("is one plain line for each person, day and part, by role, and only for Elder", () => {
    const s = looked();
    expect(wl.whoLooked(s, ELDER).map((l) => l.text)).toEqual(["Family member opened your medicines today", "Guardian opened your contacts today"]);
    for (const p of [GUARDIAN, FAMILY, CAREGIVER]) expect(wl.whoLooked(s, p)).toEqual([]);
    expect(wl.readAloudText(wl.whoLooked(s, ELDER))).toMatch(/^Who looked this week\. Family member/);
    s.clockOffsetMin += 7 * 1440;
    expect(wl.whoLooked(s, ELDER)).toEqual([]);
    expect(wl.readAloudText([])).toBe(wl.NOBODY);
  });

  it("asks Guardian once, calmly, and doesn't tell the person in the line", () => {
    const s = looked();
    const before = s.alerts.length;
    const today = ymd(clock(s));
    expect(wl.askAboutView(s, FAMILY, FAMILY, today, "medicines")).toBe(false);
    expect(wl.askAboutView(s, ELDER, FAMILY, today, "medicines")).toBe(true);
    expect(wl.askAboutView(s, ELDER, FAMILY, today, "medicines")).toBe(false);
    expect(wl.askAboutView(s, ELDER, FAMILY, ymd(addDays(clock(s), -1)), "notes")).toBe(false);
    expect(s.alerts.length).toBe(before + 1);
    const a = s.alerts.find((x) => x.key?.startsWith("view-ask"))!;
    expect(a.to).toEqual(["guardian"]);
    expect(a.severity).toBe("info");
    expect(wl.whoLooked(s, ELDER)[0].asked).toBe(true);
  });
});

describe("CC-609, CC-610: a pasted hospital list", () => {
  const rows = (t: string) => pm.parseMedList(t);
  it("reads a plain line and never guesses a time", () => {
    const [a, b] = rows("1. Lisinopril 20 mg, 1 tablet at 8:00 AM\n- Metformin 500 mg, 1 tablet, twice a day");
    expect(a).toMatchObject({ read: true, med: { name: "Lisinopril", strength: "20 mg", dose: "1 tablet", times: ["08:00"], status: "take" } });
    expect(pm.rowProblem(a)).toBeNull();
    expect(b).toMatchObject({ read: true, med: { name: "Metformin", times: [] } });
    expect(pm.rowProblem(b)).toBe(pm.NO_TIMES);
  });

  it("shows a line it can't be sure of as written, with the reason, instead of filling it in", () => {
    for (const t of ["Tylenol 500 mg, 1 tablet as needed", "Prednisone 10 mg 2 tablets for 3 days then 1 tablet", "Warfarin 2-5 mg daily", "Vitamin D once a day", "Aspirin 81 mg, 1 tablet every other day", "Lisinopril 10 mg or 20 mg, 1 tablet", "Do not take Ibuprofen 200 mg, 1 tablet", "Follow-up visit in two weeks", "Take 1 tablet of Zocor 20 mg"]) {
      const [r] = rows(t);
      expect(r.read, t).toBe(false);
      expect(r.line).toBe(t);
      expect(pm.rowProblem(r)).toBe(pm.NOT_READ);
    }
    const under = rows("Stop taking:\nLisinopril 20 mg, 1 tablet at 8:00 AM");
    expect(under[1].read).toBe(false);
  });

  it("goes on only when every line is handled", () => {
    let r = rows(pm.SAMPLE_LIST);
    expect(r.length).toBe(6);
    expect(pm.canContinue(r, 20)).toBe(false);
    r = r.map((x) => (pm.rowProblem(x) ? { ...x, skipped: true } : x));
    expect(pm.canContinue(r, 20)).toBe(true);
    expect(pm.canContinue(r, 1)).toBe(false);
    expect(pm.medsOf(r).map((m) => [m.name, m.status])).toEqual([["Lisinopril", "take"], ["Amoxicillin", "take"], ["Atorvastatin", "stop"]]);
    expect(pm.canContinue(r.map((x) => ({ ...x, skipped: true })), 20)).toBe(false);
  });

  it("reads clock times only", () => {
    expect(pm.readTimes("at 8 AM, 12:30 pm and 20:00")).toEqual(["08:00", "12:30", "20:00"]);
    expect(pm.readTimes("8 in the morning, 500 mg")).toEqual([]);
    expect(pm.readTimes("12 AM and 12 PM")).toEqual(["00:00", "12:00"]);
  });
});
