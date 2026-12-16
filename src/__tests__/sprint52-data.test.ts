import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { minutesOfDay, toMin, ymd, addDays } from "../lib/time";
import * as exit from "../data/circleExit";
import * as feeds from "../data/calendarFeed";
import * as vac from "../data/vaccines";
import * as ud from "../data/usualDay";
import * as ms from "../data/mealsSleep";
import * as sc from "../data/secondCheck";
import * as vn from "../data/voiceNotes";
import * as chart from "../data/medChart";
import * as stay from "../data/hospitalStay";
import * as falls from "../data/fallLog";
import * as keys from "../data/spareKeys";
import * as paste from "../data/pasteAppointment";
import * as swaps from "../data/visitSwaps";
import * as errands from "../data/errandRuns";
import type { State } from "../data/types";

// Sprint 52 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const noon = () => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const TOKEN = "a".repeat(48);

/* ---------------- CC-437, CC-438: leaving the circle ---------------- */

describe("CC-437: leaving the circle", () => {
  it("lets family and caregivers leave, never Elder or Guardian", () => {
    const s = noon();
    expect(exit.canLeave(s, FAMILY)).toBe(true);
    expect(exit.canLeave(s, CAREGIVER)).toBe(true);
    expect(exit.canLeave(s, ELDER)).toBe(false);
    expect(exit.canLeave(s, GUARDIAN)).toBe(false);
    expect(exit.leaveCircle(s, GUARDIAN)).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
  });

  it("ends access at once and hands back what they had, with one card for Guardian", () => {
    const s = noon();
    feeds.turnOnFeed(s, FAMILY, TOKEN);
    const e = exit.leaveCircle(s, FAMILY)!;
    expect(e).toMatchObject({ memberId: FAMILY, how: "left", by: FAMILY });
    expect(s.members.find((m) => m.id === FAMILY)!.status).toBe("revoked");
    expect(s.settings.escalation).not.toContain(FAMILY);
    expect(feeds.feedOn(s, FAMILY)).toBe(false);
    expect((s.standingJobs ?? []).filter((j) => j.ownerId === FAMILY)).toEqual([]);
    expect(e.items.length).toBeGreaterThan(0);
    expect(exit.handBacks(s, GUARDIAN).map((x) => x.id)).toEqual([e.id]);
    expect(exit.handBacks(s, ELDER)).toEqual([]);
    expect(s.alerts.some((a) => a.to.includes("guardian") && /left the circle/.test(a.detail))).toBe(true);
    // Elder sees who and when, never why.
    expect(exit.exitLog(s, ELDER)[0]).toMatchObject({ memberId: FAMILY, how: "left" });
    expect(exit.exitLog(s, CAREGIVER)).toEqual([]);
    expect(exit.closeHandBack(s, GUARDIAN, e.id)).toBe(true);
    expect(exit.handBacks(s, GUARDIAN)).toEqual([]);
  });

  it("keeps the leave sheet's words calm, with staying as the other choice", () => {
    expect(exit.LEAVE_TITLE).toMatch(/Leave/);
    expect(exit.STAY).toBe("Stay in the circle");
    expect(exit.LEAVE_BODY).not.toMatch(/!/);
  });
});

describe("CC-438: removing someone", () => {
  it("only Guardian or Elder removes, and what they owned goes to Guardian", () => {
    const s = noon();
    expect(exit.removeMember(s, CAREGIVER, FAMILY)).toBeNull();
    const e = exit.removeMember(s, GUARDIAN, FAMILY)!;
    expect(e.how).toBe("removed");
    const owned = e.items.filter((i) => i.kind === "job").map((i) => i.id);
    for (const id of owned) expect(s.standingJobs!.find((j) => j.id === id)!.ownerId).toBe(GUARDIAN);
    expect(s.alerts.some((a) => a.to.includes("elder") && /removed/.test(a.detail))).toBe(true);
    // Elder and Guardian can't be removed.
    expect(exit.removeMember(s, GUARDIAN, ELDER)).toBeNull();
  });
});

/* ---------------- CC-389: reset link and feed activity ---------------- */

describe("CC-389: reset a feed link and see the activity", () => {
  it("logs made, reset and off, never the link", () => {
    const s = noon();
    feeds.turnOnFeed(s, FAMILY, TOKEN);
    feeds.turnOnFeed(s, FAMILY, "b".repeat(48));
    feeds.turnOffFeed(s, FAMILY);
    expect(feeds.feedActivity(s, FAMILY).map((e) => e.what)).toEqual(["off", "reset", "created"]);
    expect(JSON.stringify(s.feedLog)).not.toContain(TOKEN);
    expect(feeds.RESET_LABEL).toBe("Reset link");
  });

  it("each person sees their own; Guardian sees everyone's", () => {
    const s = noon();
    feeds.turnOnFeed(s, FAMILY, TOKEN);
    feeds.turnOnFeed(s, GUARDIAN, "c".repeat(48));
    expect(feeds.feedActivity(s, FAMILY).every((e) => e.memberId === FAMILY)).toBe(true);
    expect(new Set(feeds.feedActivity(s, GUARDIAN).map((e) => e.memberId))).toEqual(new Set([FAMILY, GUARDIAN]));
  });
});

/* ---------------- CC-439, CC-440: vaccines ---------------- */

describe("CC-439: Elder's vaccine record", () => {
  it("Elder and Guardian write; the list is Guardian only until Elder picks", () => {
    const s = noon();
    expect(vac.saveVaccine(s, FAMILY, { name: "Flu", givenOn: day(s, -30) })).toBeNull();
    const v = vac.saveVaccine(s, ELDER, { name: "Flu", givenOn: day(s, -30), dueOn: day(s, 335), place: "Pharmacy" })!;
    expect(v).toMatchObject({ name: "Flu", by: ELDER });
    expect(vac.vaccineList(s, GUARDIAN)).toHaveLength(1);
    expect(vac.vaccineList(s, FAMILY)).toEqual([]);
    expect(vac.vaccineList(s, CAREGIVER)).toEqual([]);
    expect(vac.setVaccinesTo(s, GUARDIAN, [FAMILY])).toBe(false);
    expect(vac.setVaccinesTo(s, ELDER, [FAMILY])).toBe(true);
    expect(vac.vaccineList(s, FAMILY)).toHaveLength(1);
    expect(vac.vaccineList(s, CAREGIVER)).toEqual([]);
  });

  it("checks the dates and says plainly it isn't advice", () => {
    const s = noon();
    expect(vac.vaccineProblem(s, { name: "", givenOn: day(s, -1) })).toMatch(/name/);
    expect(vac.vaccineProblem(s, { name: "Flu", givenOn: day(s, 2) })).toMatch(/future/);
    expect(vac.vaccineProblem(s, { name: "Flu", givenOn: day(s, -1), dueOn: day(s, -2) })).toMatch(/after/);
    expect(vac.NOT_ADVICE).toMatch(/not a medical record and not medical advice/);
  });
});

describe("CC-440: one calm note before a vaccine is due", () => {
  it("notes once, 14 days ahead, without naming the vaccine, and adds Book a visit once", () => {
    const s = noon();
    const v = vac.saveVaccine(s, GUARDIAN, { name: "Shingles", givenOn: day(s, -200), dueOn: day(s, 10) })!;
    const far = vac.saveVaccine(s, GUARDIAN, { name: "Tetanus", givenOn: day(s, -200), dueOn: day(s, 40) })!;
    vac.runVaccineNotes(s);
    vac.runVaccineNotes(s);
    const notes = s.alerts.filter((a) => a.key?.startsWith("vaccine-due-"));
    expect(notes).toHaveLength(1);
    expect(notes[0].detail).not.toMatch(/Shingles/);
    expect(notes[0].to).toEqual(expect.arrayContaining(["elder", "guardian"]));
    expect(far.notedAt).toBeUndefined();
    const t = vac.addBookingTask(s, GUARDIAN, v.id)!;
    expect(s.tasks.find((x) => x.id === t)).toMatchObject({ title: vac.BOOK_TASK, recurrence: "once" });
    expect(vac.addBookingTask(s, GUARDIAN, v.id)).toBeNull();
    expect(vac.addBookingTask(s, FAMILY, v.id)).toBeNull();
  });
});

/* ---------------- CC-443, CC-444: my usual day ---------------- */

describe("CC-443, CC-444: my usual day", () => {
  it("only Elder writes, each line starts as Only me, and only shared lines show to others", () => {
    const s = noon();
    expect(ud.saveLine(s, GUARDIAN, { time: "07:30", text: "Tea" })).toBeNull();
    const a = ud.saveLine(s, ELDER, { time: "09:00", text: "Tea in the blue mug, then the crossword" })!;
    const b = ud.saveLine(s, ELDER, { time: "19:00", text: "Phone my sister" })!;
    expect(a.shared).toBe(false);
    expect(ud.sharedDay(s, CAREGIVER)).toEqual([]);
    expect(ud.shareLine(s, ELDER, a.id, true)).toBe(true);
    const seen = ud.sharedDay(s, CAREGIVER);
    expect(seen.map((x) => x.entry.id)).toEqual([a.id]);
    expect(ud.myDay(s, ELDER).map((x) => x.id)).toEqual([a.id, b.id]);
    expect(ud.myDay(s, GUARDIAN)).toEqual([]);
    expect(ud.sharedDay(s, ELDER)).toEqual([]);
    expect(ud.lineProblem({ time: "25:00", text: "x" })).toBeTruthy();
    expect(ud.lineProblem({ time: "09:00", text: "x".repeat(ud.TEXT_MAX + 1) })).toBeTruthy();
  });

  it("only marks lines in a caregiver's shift for caregivers", () => {
    const s = noon();
    const a = ud.saveLine(s, ELDER, { time: "09:00", text: "Breakfast" })!;
    ud.shareLine(s, ELDER, a.id, true);
    expect(ud.sharedDay(s, FAMILY)[0].inShift).toBe(false);
  });
});

/* ---------------- CC-479, CC-480, CC-517, CC-518: meals and sleep ---------------- */

describe("CC-479, CC-480: meals and drinks", () => {
  it("logs one entry a meal a day; a second log replaces the first", () => {
    const s = noon();
    expect(ms.logMeal(s, FAMILY, { meal: "breakfast", amount: "most" })).toBeNull();
    ms.logMeal(s, GUARDIAN, { meal: "breakfast", amount: "some", cups: 2 });
    ms.logMeal(s, GUARDIAN, { meal: "breakfast", amount: "most", cups: 40 });
    const today = (s.meals ?? []).filter((m) => m.date === todayOf(s) && m.meal === "breakfast");
    expect(today).toHaveLength(1);
    expect(today[0]).toMatchObject({ amount: "most", cups: ms.CUPS_MAX });
    expect(ms.logMeal(s, GUARDIAN, { date: day(s, 1), meal: "lunch", amount: "some" })).toBeNull();
  });

  it("sharing is Elder's choice, and turning it on never shows what came before", () => {
    const s = noon();
    ms.logMeal(s, GUARDIAN, { meal: "lunch", amount: "some" });
    const cell = (viewer: string) => ms.mealWeek(s, viewer)[6].meals.find((m) => m.meal === "lunch")!.entry;
    expect(cell(ELDER)).not.toBeNull();
    expect(cell(GUARDIAN)).not.toBeNull();
    expect(cell(FAMILY)).toBeNull();
    expect(ms.setSharing(s, GUARDIAN, "meals", true)).toBe(false);
    s.clockOffsetMin += 1;
    expect(ms.setSharing(s, ELDER, "meals", true)).toBe(true);
    expect(cell(FAMILY)).toBeNull();
    s.clockOffsetMin += 60;
    ms.logMeal(s, GUARDIAN, { meal: "lunch", amount: "most" });
    expect(cell(FAMILY)).toMatchObject({ amount: "most" });
    // A week, 7 days by 3 meals, with "Not logged" (null) where nobody wrote anything.
    const week = ms.mealWeek(s, ELDER);
    expect(week).toHaveLength(7);
    expect(week[0].meals).toHaveLength(3);
    expect(week[0].meals.every((m) => m.entry === null)).toBe(true);
    expect(ms.NOT_LOGGED).toBe("Not logged");
  });
});

describe("CC-517, CC-518: sleep", () => {
  it("logs sleep with its own sharing, and Guardian can ask about it at the next visit once", () => {
    const s = noon();
    ms.logSleep(s, GUARDIAN, { quality: "poorly", naps: 2 });
    ms.logSleep(s, GUARDIAN, { date: day(s, -1), quality: "well" });
    expect(ms.sleepStrip(s, GUARDIAN)).toHaveLength(14);
    expect(ms.sleepSummary(s, GUARDIAN)).toEqual({ logged: 2, poorly: 1 });
    expect(ms.sleepStrip(s, FAMILY).every((d) => d.entry === null)).toBe(true);
    const text = ms.sleepVisitText(s, GUARDIAN);
    expect(text).toMatch(/1 of 2/);
    expect(ms.addToVisitPrep(s, GUARDIAN, text).ok).toBe(true);
    expect(ms.addToVisitPrep(s, GUARDIAN, text)).toMatchObject({ ok: false, already: true });
    expect(ms.addToVisitPrep(s, FAMILY, text).ok).toBe(false);
  });
});

/* ---------------- CC-483: second check on dose changes ---------------- */

describe("CC-483: a second check on dose changes", () => {
  it("holds a dose change until a different person confirms it", () => {
    const s = noon();
    const med = s.meds.find((m) => !m.prn)!;
    expect(sc.wouldHold(s, { ...med, dose: "2 tablets" }, false)).toBe(false);
    expect(sc.setSecondCheck(s, FAMILY, true)).toBe(false);
    expect(sc.setSecondCheck(s, GUARDIAN, true)).toBe(true);
    const changed = { ...med, dose: "2 tablets" };
    expect(sc.wouldHold(s, changed, false)).toBe(true);
    expect(sc.wouldHold(s, changed, true)).toBe(false);
    expect(sc.holdIfNeeded(s, GUARDIAN, changed, false)).toBe(true);
    expect(s.meds.find((m) => m.id === med.id)!.dose).toBe(med.dose);
    const p = sc.waitingFor(s, med.id)!;
    expect(p).toMatchObject({ dose: "2 tablets", beforeDose: med.dose, by: GUARDIAN, status: "waiting" });
    expect(sc.toCheck(s, GUARDIAN)).toEqual([]);
    expect(sc.toCheck(s, ELDER).map((x) => x.id)).toEqual([p.id]);
    expect(sc.confirmChange(s, GUARDIAN, p.id)).toBe(false);
    expect(sc.confirmChange(s, ELDER, p.id)).toBe(true);
    expect(s.meds.find((m) => m.id === med.id)!.dose).toBe("2 tablets");
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "approved" });
  });

  it("a mismatch changes nothing and tells the person who made it once", () => {
    const s = noon();
    const med = s.meds.find((m) => !m.prn)!;
    sc.setSecondCheck(s, ELDER, true);
    sc.holdIfNeeded(s, ELDER, { ...med, times: ["09:30"] }, false);
    const p = sc.waitingFor(s, med.id)!;
    expect(sc.flagMismatch(s, GUARDIAN, p.id)).toBe(true);
    expect(s.meds.find((m) => m.id === med.id)!.times).toEqual(med.times);
    expect(s.alerts.filter((a) => a.key === `second-check-no-${p.id}`)).toHaveLength(1);
    expect(sc.CHECK_HINT.length).toBeGreaterThan(10);
  });

  it("the person who made it can withdraw it", () => {
    const s = noon();
    const med = s.meds.find((m) => !m.prn)!;
    sc.setSecondCheck(s, GUARDIAN, true);
    sc.holdIfNeeded(s, GUARDIAN, { ...med, dose: "half a tablet" }, false);
    const p = sc.waitingFor(s, med.id)!;
    expect(sc.withdrawChange(s, ELDER, p.id)).toBe(false);
    expect(sc.withdrawChange(s, GUARDIAN, p.id)).toBe(true);
    expect(sc.waitingFor(s, med.id)).toBeUndefined();
  });
});

/* ---------------- CC-491, CC-492: voice notes ---------------- */

describe("CC-491, CC-492: voice notes", () => {
  it("up to 60 seconds, for everyone or one person, with a typed note as the fallback", () => {
    const s = noon();
    expect(vn.noteProblem(s, { kind: "voice", to: vn.EVERYONE, seconds: 61 })).toMatch(/60/);
    expect(vn.noteProblem(s, { kind: "text", to: vn.EVERYONE, text: "" })).toBeTruthy();
    const all = vn.addNote(s, FAMILY, { kind: "voice", to: vn.EVERYONE, seconds: 12 })!;
    const one = vn.addNote(s, FAMILY, { kind: "text", to: GUARDIAN, text: "Running late, back by 5" })!;
    expect(vn.notesFor(s, CAREGIVER).map((n) => n.id)).toEqual([all.id]);
    expect(vn.notesFor(s, GUARDIAN).map((n) => n.id).sort()).toEqual([all.id, one.id].sort());
    expect(vn.unheard(s, ELDER)).toBe(1);
    expect(vn.markListened(s, ELDER, all.id)).toBe(true);
    expect(vn.unheard(s, ELDER)).toBe(0);
    // The record keeps who, when, how long and who it's for; never the sound.
    expect(Object.keys(all).sort()).toEqual(["at", "by", "id", "kind", "listenedBy", "seconds", "to"]);
    expect(vn.SPEEDS).toEqual([0.75, 1, 1.5]);
  });

  it("replies go back to the sender, and only Elder deletes for everyone", () => {
    const s = noon();
    const one = vn.addNote(s, FAMILY, { kind: "text", to: GUARDIAN, text: "Hello" })!;
    const reply = vn.addNote(s, GUARDIAN, { kind: "text", to: vn.EVERYONE, text: "Hi back", replyTo: one.id })!;
    expect(reply.to).toBe(FAMILY);
    const all = vn.addNote(s, FAMILY, { kind: "voice", to: vn.EVERYONE, seconds: 5 })!;
    expect(vn.deleteNote(s, GUARDIAN, all.id)).toBeNull();
    expect(vn.deleteNote(s, ELDER, all.id)).toBe(all.id);
    expect(s.voiceNotes!.find((n) => n.id === all.id)!.deletedBy).toBe(ELDER);
  });
});

/* ---------------- CC-495, CC-496: medicine chart ---------------- */

describe("CC-495, CC-496: the medicine chart", () => {
  it("has a row for each medicine time, Monday to Sunday", () => {
    const s = noon();
    const rows = chart.chartRows(s);
    expect(rows.length).toBe(s.meds.filter((m) => !m.paused && !m.stopped && !m.prn).reduce((n, m) => n + m.times.length, 0));
    expect([...rows.map((r) => r.time)]).toEqual([...rows.map((r) => r.time)].sort());
    const week = chart.weekDays(s);
    expect(week).toHaveLength(7);
    expect(new Date(`${week[0]}T12:00:00`).getDay()).toBe(1);
    expect(chart.FOOTER).toMatch(/not advice/);
  });

  it("Elder prints any time; others ask once for the week and print only after Allow", () => {
    const s = noon();
    expect(chart.mayPrint(s, ELDER)).toBe(true);
    expect(chart.mayPrint(s, FAMILY)).toBe(false);
    expect(chart.recordPrint(s, FAMILY)).toBe(false);
    const a = chart.askToPrint(s, FAMILY)!;
    expect(chart.askToPrint(s, FAMILY)).toBeNull();
    expect(chart.openAsks(s, ELDER).map((x) => x.id)).toEqual([a.id]);
    expect(chart.answerAsk(s, GUARDIAN, a.id, "allow")).toBe(false);
    expect(chart.answerAsk(s, ELDER, a.id, "allow")).toBe(true);
    expect(chart.mayPrint(s, FAMILY)).toBe(true);
    expect(chart.recordPrint(s, FAMILY)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "exported" });
  });
});

/* ---------------- CC-501, CC-502: hospital stay ---------------- */

describe("CC-501, CC-502: a hospital stay", () => {
  it("only Guardian starts one, reminders pause while it runs, and it ends cleanly", () => {
    const s = noon();
    expect(stay.startStay(s, FAMILY, { startedOn: todayOf(s) })).toBeNull();
    expect(stay.startStay(s, GUARDIAN, { startedOn: day(s, 1) })).toBeNull();
    const h = stay.startStay(s, GUARDIAN, { startedOn: todayOf(s), ward: "Ward 4", reason: "Chest infection", visiting: "Afternoons, two at a time" })!;
    expect(h).toBeTruthy();
    expect(stay.pausedNow(s)).toBe(true);
    expect(stay.pausedSlot(s, todayOf(s), "18:00")).toBe(true);
    expect(stay.pausedSlot(s, day(s, -1), "18:00")).toBe(false);
    expect(stay.endStay(s, FAMILY)).toBe(false);
    expect(stay.endStay(s, GUARDIAN)).toBe(true);
    expect(stay.currentStay(s)).toBeUndefined();
    expect(stay.SOS_NOTE).toMatch(/SOS still works/);
  });

  it("everyone sees the start and visiting; the ward and reason only those Elder allows", () => {
    const s = noon();
    stay.startStay(s, GUARDIAN, { startedOn: todayOf(s), ward: "Ward 4", reason: "Chest infection", visiting: "Afternoons" });
    expect(stay.banner(s, FAMILY)).toEqual({ startedOn: todayOf(s), visiting: "Afternoons", ward: undefined, reason: undefined });
    expect(stay.banner(s, GUARDIAN)).toMatchObject({ ward: "Ward 4" });
    expect(stay.banner(s, ELDER)).toMatchObject({ reason: "Chest infection" });
    expect(stay.setDetailsTo(s, GUARDIAN, [FAMILY])).toBe(false);
    expect(stay.setDetailsTo(s, ELDER, [FAMILY])).toBe(true);
    expect(stay.banner(s, FAMILY)).toMatchObject({ ward: "Ward 4" });
    expect(stay.banner(s, CAREGIVER)!.ward).toBeUndefined();
  });
});

/* ---------------- CC-503, CC-504: falls ---------------- */

describe("CC-503, CC-504: falls", () => {
  it("anyone writes one down, nobody is alerted, and only Elder and Guardian see the list", () => {
    const s = noon();
    const before = s.alerts.length;
    const f = falls.recordFall(s, CAREGIVER, { date: todayOf(s), time: "09:15", place: "Kitchen", told: "Guardian, by phone" })!;
    expect(f).toBeTruthy();
    expect(s.alerts.length).toBe(before);
    expect(falls.fallList(s, GUARDIAN).map((x) => x.id)).toEqual([f.id]);
    expect(falls.fallList(s, ELDER)).toHaveLength(1);
    expect(falls.fallList(s, CAREGIVER)).toEqual([]);
    expect(falls.fallList(s, FAMILY)).toEqual([]);
    expect(falls.fallProblem(s, { date: day(s, 1), time: "09:00", place: "x", told: "" })).toMatch(/future/);
    expect(falls.HURT).toBe("If someone is hurt, call emergency services.");
  });

  it("Guardian puts one fall on the next visit's questions", () => {
    const s = noon();
    const f = falls.recordFall(s, FAMILY, { date: todayOf(s), time: "08:00", place: "Hall", told: "" })!;
    expect(falls.askAtVisit(s, ELDER, f.id).ok).toBe(false);
    expect(falls.askAtVisit(s, GUARDIAN, f.id).ok).toBe(true);
    expect(s.falls!.find((x) => x.id === f.id)!.askedAt).toBeTruthy();
  });
});

/* ---------------- CC-507, CC-508: spare keys ---------------- */

describe("CC-507, CC-508: who holds a spare key", () => {
  it("only Elder sets it; Guardian sees the list; a holder sees only their own line", () => {
    const s = noon();
    expect(keys.setHolders(s, GUARDIAN, [FAMILY])).toBe(false);
    expect(keys.setHolders(s, ELDER, [FAMILY])).toBe(true);
    expect(keys.keysFor(s, GUARDIAN)).toMatchObject({ holders: [FAMILY], updatedBy: ELDER });
    expect(keys.keysFor(s, FAMILY)).toMatchObject({ mine: true });
    expect(keys.keysFor(s, CAREGIVER)).toBeNull();
    expect(keys.setKeysTo(s, ELDER, [CAREGIVER])).toBe(true);
    expect(keys.keysFor(s, CAREGIVER)).toMatchObject({ holders: [FAMILY] });
    expect(keys.NO_CODES).toMatch(/never stored/);
    expect(JSON.stringify(s.spareKeys)).not.toMatch(/code/i);
  });
});

/* ---------------- CC-509, CC-510: paste an appointment ---------------- */

describe("CC-509, CC-510: paste an appointment", () => {
  it("reads the date, time, who and where, and says how sure it is", () => {
    const p = paste.parseAppointment("Your appointment with Dr. Okafor is on Jan 8, 2027 at 2:30 pm at Riverside Family Clinic.", "2026-12-16");
    expect(p.date).toEqual({ value: "2027-01-08", confidence: "sure" });
    expect(p.time).toEqual({ value: "14:30", confidence: "sure" });
    expect(p.provider?.value).toBe("Dr. Okafor");
    expect(p.location?.value).toMatch(/Riverside Family Clinic/);
  });

  it("asks to check what it can't be sure of, and says when it read nothing", () => {
    const p = paste.parseAppointment("See you 1/9 at 10:15", "2026-12-16");
    expect(p.date).toEqual({ value: "2027-01-09", confidence: "check" });
    expect(p.time).toEqual({ value: "10:15", confidence: "check" });
    expect(p.provider).toBeUndefined();
    expect(paste.readNothing(paste.parseAppointment("Thanks, see you soon!", "2026-12-16"))).toBe(true);
    expect(paste.PLEASE_CHECK).toBe("Please check");
    expect(paste.PASTE_HINT).toMatch(/isn't saved/);
  });
});

/* ---------------- CC-513, CC-514: ask someone to take a visit ---------------- */

describe("CC-513, CC-514: swap a visit", () => {
  const futureVisit = (s: State) => (s.familyVisits ?? []).find((v) => v.by === FAMILY && v.date >= todayOf(s) && !v.removedAt)!;

  it("only the planner asks, once a visit, and the first to accept takes it", () => {
    const s = noon();
    const v = futureVisit(s);
    expect(swaps.askSwap(s, GUARDIAN, v.id, swaps.ANYONE)).toBeNull();
    const w = swaps.askSwap(s, FAMILY, v.id, swaps.ANYONE)!;
    expect(w.status).toBe("open");
    expect(swaps.askSwap(s, FAMILY, v.id, GUARDIAN)).toBeNull();
    expect(swaps.asksFor(s, GUARDIAN).map((x) => x.swap.id)).toEqual([w.id]);
    expect(swaps.asksFor(s, FAMILY)).toEqual([]);
    // An ask to anyone can't be declined, only left.
    expect(swaps.declineSwap(s, GUARDIAN, w.id)).toBe(false);
    expect(swaps.acceptSwap(s, GUARDIAN, w.id)).toBe(true);
    expect(s.familyVisits!.find((x) => x.id === v.id)!.by).toBe(GUARDIAN);
    expect(swaps.acceptSwap(s, CAREGIVER, w.id)).toBe(false);
    expect(s.alerts.some((a) => a.key === `swap-accepted-${w.id}`)).toBe(true);
  });

  it("someone asked directly can decline, and the asker can withdraw", () => {
    const s = noon();
    const v = futureVisit(s);
    const w = swaps.askSwap(s, FAMILY, v.id, GUARDIAN)!;
    expect(swaps.declineSwap(s, GUARDIAN, w.id)).toBe(true);
    expect(s.familyVisits!.find((x) => x.id === v.id)!.by).toBe(FAMILY);
    const w2 = swaps.askSwap(s, FAMILY, v.id, GUARDIAN)!;
    expect(swaps.withdrawSwap(s, GUARDIAN, w2.id)).toBe(false);
    expect(swaps.withdrawSwap(s, FAMILY, w2.id)).toBe(true);
  });
});

/* ---------------- CC-515, CC-516: errand runs ---------------- */

describe("CC-515, CC-516: errand runs", () => {
  it("one open run a person, closing by itself, with no prices or addresses on the list", () => {
    const s = noon();
    expect(errands.startRun(s, FAMILY, "pharmacy", "11:00")).toBeNull();
    const r = errands.startRun(s, FAMILY, "grocery", "15:00")!;
    expect(errands.startRun(s, FAMILY, "pharmacy", "16:00")).toBeNull();
    expect(errands.addItem(s, GUARDIAN, r.id, { text: "Milk" })).toBeTruthy();
    expect(errands.itemProblem("Bread $3.50")).toMatch(/prices/);
    expect(errands.itemProblem("Parcel at 12 Oak Street")).toMatch(/addresses/);
    expect(errands.addItem(s, GUARDIAN, r.id, { text: "Bread $3.50" })).toBeNull();
    // Only the runner ticks.
    const it1 = r.items[0];
    expect(errands.togglePicked(s, GUARDIAN, r.id, it1.id)).toBe(false);
    expect(errands.togglePicked(s, FAMILY, r.id, it1.id)).toBe(true);
    // What's on the list never goes into the log.
    expect(JSON.stringify(s.audit)).not.toContain("Milk");
    s.clockOffsetMin += toMin("15:30") - minutesOfDay(clock(s));
    expect(errands.isOpen(s, r)).toBe(false);
    expect(errands.addItem(s, GUARDIAN, r.id, { text: "Eggs" })).toBeNull();
  });

  it("care supplies are named only to people who may see them", () => {
    const s = noon();
    const r = errands.startRun(s, CAREGIVER, "pharmacy", "13:30")!;
    const supplies = errands.supplyChoices(s, GUARDIAN);
    expect(supplies.length).toBeGreaterThan(0);
    const it1 = errands.addItem(s, GUARDIAN, r.id, { supplyId: supplies[0].id })!;
    expect(errands.itemText(s, GUARDIAN, it1)).toBe(supplies[0].name);
    for (const viewer of [FAMILY, CAREGIVER, ELDER]) {
      const t = errands.itemText(s, viewer, it1);
      expect([supplies[0].name, errands.SUPPLY_MASKED]).toContain(t);
      if (errands.supplyChoices(s, viewer).length === 0) expect(t).toBe(errands.SUPPLY_MASKED);
    }
  });
});
