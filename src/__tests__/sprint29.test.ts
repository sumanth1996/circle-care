import { describe, it, expect, vi, afterEach } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf, todayVisit } from "../data/selectors";
import { can } from "../data/policy";
import { verifyChain } from "../data/audit";
import { phiHint } from "../data/everyday";
import { canSeeQuestions, questionsFor } from "../data/visitQuestions";
import {
  CHANGE_AREAS, DEMO_LABEL, FOOTER, NOT_SHARING, OTHER_PROBLEM, PICK_PROBLEM, RECAP_DETAIL, SETTLED_KEEP_DAYS, alreadyAsked,
  askChangeAtVisit, canSeeChanges, canSettle, changeCandidates, changeCounts, changeLine, changeNotesFor, changePeople,
  changeProblem, changeTag, emptyLine, handoffChange, linkHandoff, loadNoticedChangeDemo, myChangeNotes, nextVisitFor,
  noteAfterVisit, noteAtHandoff, recapChanges, settleChange, settledFor, settledLine, setChangeNotesTo, visitText, visitsToNote,
} from "../data/changeNotes";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { ChangeArea, ChangeNote, HelpRequest, State } from "../data/types";

// Sprint 29: Noticed a Change (CC-257 – CC-263). Each test is Given / When / Then. Times are pinned to noon PT.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const later = (s: State, days: number, time = "12:00") => { s.clockOffsetMin += days * 24 * 60; at(s, time); evaluate(s); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const day = (s: State, n: number) => ymd(addDays(clock(s), -n));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
afterEach(() => { vi.useRealTimers(); });
/** Caregiver checks in today, so she's on shift. */
const onShift = (s: State) => {
  const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === todayOf(s));
  if (v) { v.checkIn = clock(s).toISOString(); v.checkOut = undefined; }
  else s.visits.push({ id: "v-test", shiftId: s.shifts.find((x) => x.caregiverId === CAREGIVER)!.id, caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() });
  return s;
};
const offShift = (s: State) => { s.visits = s.visits.filter((x) => !(x.caregiverId === CAREGIVER && x.date === todayOf(s))); return s; };
/** Elder has added Family member to her list, keeping Guardian and Caregiver. */
const withFamily = (s: State) => { setChangeNotesTo(s, ELDER, [GUARDIAN, CAREGIVER, FAMILY]); return s; };
/** A note someone made some days ago, straight into state, for counting. */
const noted = (s: State, by: string, daysAgo: number, areas: ChangeArea[], extra: Partial<ChangeNote> = {}): ChangeNote => {
  const n: ChangeNote = { id: `chg-t-${(s.changeNotes ?? []).length}`, by, at: `${day(s, daysAgo)}T13:00:00`, date: day(s, daysAgo), areas, ...extra };
  s.changeNotes = [...(s.changeNotes ?? []), n];
  return n;
};
/** A visit Family member took from the Help board, on a day some days ago. */
const familyVisit = (s: State, daysAgo: number, status: "claimed" | "done" = "done", time = "09:00", who = FAMILY): HelpRequest => {
  const r: HelpRequest = {
    id: `help-t-${daysAgo}-${who}`, kind: "visit", note: "Sit with Elder.", date: day(s, daysAgo), time, audience: [FAMILY], by: GUARDIAN,
    at: clock(s).toISOString(), status, claimedBy: who, rev: 1, history: [], ...(status === "done" ? { doneBy: who, closedAt: clock(s).toISOString() } : {}),
  };
  s.help.push(r);
  return r;
};
/** The counting example from CC-259: eating on 3 days, by Caregiver on 2 and Family member on 1, and one sleeping note. */
const week = () => {
  const s = withFamily(onShift(noon()));
  noted(s, CAREGIVER, 5, ["eating"]);
  noted(s, FAMILY, 4, ["eating"]);
  noted(s, CAREGIVER, 1, ["eating", "sleeping"]);
  return s;
};
const BANNED = /\b(risk|decline|declining|symptom|symptoms|worse|worsening|trend|trending|up|down|better|increase|decrease)\b|[↑↓↗↘]/i;

/* ---------------- CC-258 first: Elder decides who sees change notes ---------------- */

describe("Elder decides who sees change notes (CC-258)", () => {
  it("Given her Privacy Center, When it opens, Then the default is Guardian and the caregiver on shift, and she can add family", () => {
    const s = onShift(noon());
    expect(changePeople(s)).toEqual([GUARDIAN, CAREGIVER]);
    expect(canSeeChanges(s, GUARDIAN)).toBe(true);
    expect(canSeeChanges(s, CAREGIVER)).toBe(true);
    expect(canSeeChanges(s, FAMILY)).toBe(false);
    expect(changeCandidates(s).map((m) => m.id)).toContain(FAMILY);
    expect(setChangeNotesTo(s, ELDER, [GUARDIAN, CAREGIVER, FAMILY])).toBe(true);
    expect(canSeeChanges(s, FAMILY)).toBe(true);
  });

  it("Given a paid caregiver on the list, When she is off shift, Then she sees nothing", () => {
    const s = offShift(noon());
    expect(can(s, CAREGIVER, "read", "changes")).toBe(false);
    expect(changeNotesFor(s, CAREGIVER)).toEqual([]);
  });

  it("Given Family member is off the list, When he uses the app, Then he never sees change notes, including in the recap", () => {
    const s = week();
    setChangeNotesTo(s, ELDER, [GUARDIAN, CAREGIVER]);
    familyVisit(s, 0);
    expect(changeNotesFor(s, FAMILY)).toEqual([]);
    expect(myChangeNotes(s, FAMILY)).toEqual([]);
    expect(changeCounts(s, FAMILY)).toBeNull();
    expect(recapChanges(s, FAMILY)).toEqual([]);
    expect(visitsToNote(s, FAMILY)).toEqual([]);
    expect(noteAfterVisit(s, FAMILY, `help-t-0-${FAMILY}`, { areas: ["eating"] })).toBeNull();
  });

  it("Given 'Notes about me', When Elder opens it, Then she reads every note, whoever is on her list", () => {
    const s = week();
    setChangeNotesTo(s, ELDER, []);
    expect(changeNotesFor(s, ELDER)).toHaveLength(3);
    expect(changeNotesFor(s, GUARDIAN)).toEqual([]);
  });

  it("Given Elder changes the choice, When it's saved, Then it's audited and Guardian is told what changed", () => {
    const s = onShift(noon());
    // Two changes in the same instant must each tell Guardian (CI runs fast enough to hit this).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date());
    setChangeNotesTo(s, ELDER, [GUARDIAN, CAREGIVER, FAMILY]);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "updated", resource: "who sees change notes" });
    const told = s.alerts.find((a) => a.key?.startsWith("changes-list-"));
    expect(told?.to).toEqual(["guardian"]);
    expect(told?.detail).toBe("Elder started sharing change notes with Family member.");
    setChangeNotesTo(s, ELDER, [CAREGIVER, FAMILY]);
    expect(s.alerts.filter((a) => a.key?.startsWith("changes-list-")).some((a) => a.detail === "Elder stopped sharing change notes with you.")).toBe(true);
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("Given Guardian tries to change the list, When she saves, Then it's refused and audited", () => {
    const s = noon();
    expect(setChangeNotesTo(s, GUARDIAN, [GUARDIAN, FAMILY])).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "change who sees change notes" });
    expect(canSeeChanges(s, FAMILY)).toBe(false);
  });

  it("Given Elder pauses sharing, When it's paused, Then change notes pause for Guardian, Family member and Caregiver too", () => {
    const s = week();
    s.settings.sharingPaused = true;
    for (const id of [GUARDIAN, FAMILY, CAREGIVER]) expect(canSeeChanges(s, id), id).toBe(false);
    expect(changeCounts(s, GUARDIAN)).toBeNull();
    expect(noteAtHandoff(s, CAREGIVER, { areas: ["mood"] })).toBeNull();
    expect(changeNotesFor(s, ELDER)).toHaveLength(3);
  });
});

/* ---------------- CC-257: note a change at the hand-off ---------------- */

describe("Note a change at the hand-off (CC-257)", () => {
  it("Given Caregiver writes her hand-off, When she taps Noticed a change, Then she can pick areas and add a short note", () => {
    const s = onShift(noon());
    const alerts = s.alerts.length;
    const n = noteAtHandoff(s, CAREGIVER, { areas: ["mood", "eating"], note: "  Left half of her lunch. " })!;
    expect(n).toMatchObject({ by: CAREGIVER, date: todayOf(s), areas: ["eating", "mood"], note: "Left half of her lunch.", visitId: todayVisit(s, CAREGIVER)!.id });
    expect(changeLine(n)).toBe("Noticed a change: Eating, Mood");
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "created", resource: "a change note" });
    // CC-259 criterion 3: a note never alerts anyone.
    evaluate(s);
    expect(s.alerts.length).toBe(alerts);
  });

  it("Given Nothing new, When she taps it, Then that's recorded too, once per visit", () => {
    const s = onShift(noon());
    const n = noteAtHandoff(s, CAREGIVER, { nothingNew: true, areas: [] })!;
    expect(n.nothingNew).toBe(true);
    expect(n.areas).toEqual([]);
    expect(changeLine(n)).toBe("Nothing new noticed");
    expect(lastAudit(s).resource).toBe("a change check (nothing new)");
    expect(noteAtHandoff(s, CAREGIVER, { areas: ["eating"] })).toBeNull();
  });

  it("Given a change with nothing picked, When saved, Then it asks for an area, and Something else needs a note", () => {
    expect(changeProblem({ areas: [] })).toBe(PICK_PROBLEM);
    expect(changeProblem({ areas: ["other"] })).toBe(OTHER_PROBLEM);
    expect(changeProblem({ areas: ["other"], note: "Wore her coat indoors." })).toBeNull();
    expect(changeProblem({ areas: ["eating"], note: "x".repeat(201) })).toMatch(/200 characters/);
    expect(changeProblem({ nothingNew: true, areas: [] })).toBeNull();
  });

  it("Given the next caregiver opens the hand-off, When it loads, Then the change shows at the top", () => {
    const s = onShift(noon());
    const n = noteAtHandoff(s, CAREGIVER, { areas: ["sleeping"], note: "Up very early." })!;
    linkHandoff(s, n.id, "ho-test");
    expect(handoffChange(s, CAREGIVER, "ho-test")?.id).toBe(n.id);
    // Someone Elder hasn't added sees nothing on a hand-off.
    expect(handoffChange(s, FAMILY, "ho-test")).toBeUndefined();
  });

  it("Given a note names a medicine or condition, When saved, Then the health-detail hint has something to show first", () => {
    const s = noon();
    const med = s.meds[0].name;
    expect(phiHint(s, `Didn't want her ${med} this morning`).length).toBeGreaterThan(0);
    expect(phiHint(s, "Left half of her lunch.")).toEqual([]);
    // The hand-off and visit screens run this check before saving (src/components/changes.tsx, useChangeHint).
  });

  it("Given anyone choosing an area, When the list shows, Then it offers everyday words, never a diagnosis", () => {
    expect(CHANGE_AREAS.map((a) => a.label)).toEqual(["Eating", "Sleeping", "Getting around", "Mood", "Memory or confusion", "Something else"]);
    const words = CHANGE_AREAS.map((a) => `${a.label} ${a.word}`).join(" ");
    expect(words).not.toMatch(/dementia|alzheimer|depress|delirium|insomnia|malnutrition|anorexia|fall risk|cognitive|impair|disorder|syndrome|diagnos/i);
  });

  it("Given Family member after his own visit, When he opens it, Then he can note a change the same way, and only for his own visit", () => {
    const s = withFamily(noon());
    const mine = familyVisit(s, 1);
    const old = familyVisit(s, 3);
    const respites = familyVisit(s, 0, "done", "09:00", "m-respite");
    expect(visitsToNote(s, FAMILY).map((r) => r.id)).toEqual([mine.id]);
    expect(noteAfterVisit(s, FAMILY, respites.id, { areas: ["eating"] })).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied", resource: "note a change for a visit that isn't theirs" });
    expect(noteAfterVisit(s, FAMILY, old.id, { areas: ["eating"] })).toBeNull();
    const n = noteAfterVisit(s, FAMILY, mine.id, { areas: ["eating"], note: "Didn't want dinner." })!;
    expect(n).toMatchObject({ by: FAMILY, helpId: mine.id, areas: ["eating"] });
    expect(visitsToNote(s, FAMILY)).toEqual([]);
    expect(noteAfterVisit(s, FAMILY, mine.id, { nothingNew: true, areas: [] })).toBeNull();
  });

  it("Given a visit Family member claimed for later today, When it hasn't started, Then he isn't asked yet", () => {
    const s = withFamily(noon());
    familyVisit(s, 0, "claimed", "16:00");
    expect(visitsToNote(s, FAMILY)).toEqual([]);
    at(s, "16:30");
    expect(visitsToNote(s, FAMILY)).toHaveLength(1);
  });

  it("Given Guardian, When she tries to write a note, Then only caregivers and family can note a change", () => {
    const s = noon();
    expect(noteAtHandoff(s, GUARDIAN, { areas: ["eating"] })).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
    expect(can(s, GUARDIAN, "write", "changes")).toBe(false);
  });
});

/* ---------------- CC-259: plain counts ---------------- */

describe("Guardian sees this week's change notes as plain counts (CC-259)", () => {
  it("Given notes this week, When Guardian opens Health, Then she sees days and who noted them, for this week or the last 2", () => {
    const s = week();
    const counts = changeCounts(s, GUARDIAN, 7)!;
    expect(counts.map((c) => c.line)).toEqual(["Eating: noticed on 3 days", "Sleeping: noticed on 1 day"]);
    expect(counts[0].byLine).toBe("Noted by Caregiver (2 days) and Family member (1 day)");
    noted(s, CAREGIVER, 10, ["eating"]);
    expect(changeCounts(s, GUARDIAN, 7)![0].line).toBe("Eating: noticed on 3 days");
    expect(changeCounts(s, GUARDIAN, 14)![0]).toMatchObject({ line: "Eating: noticed on 4 days", byLine: "Noted by Caregiver (3 days) and Family member (1 day)" });
  });

  it("Given the counts, When they show, Then no trend or alarm words, nothing compared, and the footer as written", () => {
    const s = week();
    const text = changeCounts(s, GUARDIAN)!.flatMap((c) => [c.line, c.byLine]).join(" ");
    expect(text).not.toMatch(BANNED);
    expect(FOOTER).toBe("These are notes from Elder's circle, not a medical check. If you're worried, call Elder's doctor's office. In an emergency, call 911.");
    expect(`${FOOTER} ${NOT_SHARING} ${emptyLine(7)} ${emptyLine(14)}`).not.toMatch(BANNED);
  });

  it("Given 'Nothing new' and settled notes, When counting, Then neither counts", () => {
    const s = week();
    noted(s, CAREGIVER, 2, [], { nothingNew: true });
    noted(s, CAREGIVER, 2, ["mood"], { settledAt: clock(s).toISOString(), settledBy: GUARDIAN });
    expect(changeCounts(s, GUARDIAN)!.map((c) => c.area)).toEqual(["eating", "sleeping"]);
  });

  it("Given any count, When it changes, Then no alert or push is sent", () => {
    const s = week();
    // The hour moved on below can cross a dose time. Whether that dose is still open depends on the real time of
    // day the demo was seeded, so dose reminders are paused here: this test is only about change notes.
    for (const m of s.meds) m.paused = true;
    evaluate(s);
    const before = s.alerts.length;
    noteAtHandoff(s, CAREGIVER, { areas: ["eating"] });
    later(s, 0, "13:00");
    expect(s.alerts.length).toBe(before);
  });

  it("Given Elder took Guardian off the list, When Guardian opens Health, Then the counts are hidden with the set line", () => {
    const s = week();
    setChangeNotesTo(s, ELDER, [CAREGIVER]);
    expect(changeCounts(s, GUARDIAN)).toBeNull();
    expect(NOT_SHARING).toBe("Elder isn't sharing change notes with you right now.");
  });

  it("Given no changes in the period, When Guardian opens Health, Then she sees the empty line", () => {
    const s = noon();
    expect(changeCounts(s, GUARDIAN, 7)).toEqual([]);
    expect(emptyLine(7)).toBe("No changes noticed this week.");
    expect(emptyLine(14)).toBe("No changes noticed in the last 2 weeks.");
  });
});

/* ---------------- CC-260: take it to the next visit ---------------- */

describe("Take a noticed change to the next doctor visit (CC-260)", () => {
  it("Given a change line, When Guardian taps Ask at the visit, Then a plain question joins the next visit's list, once", () => {
    const s = week();
    const appt = nextVisitFor(s, GUARDIAN);
    expect(appt, "the demo circle has a visit booked").toBeDefined();
    const c = changeCounts(s, GUARDIAN)!.find((x) => x.area === "eating")!;
    const text = visitText(c);
    expect(text).toMatch(/^Caregiver and Family member noticed a change in eating on 3 days \(\w{3} \d{1,2} to (\w{3} )?\d{1,2}\)\.$/);
    expect(text).not.toMatch(/Elder|dementia|depress/i);
    expect(askChangeAtVisit(s, GUARDIAN, "eating")).toMatchObject({ ok: true, appt: { id: appt!.id } });
    expect(questionsFor(s, GUARDIAN, appt!.id).some((q) => q.text === text)).toBe(true);
    expect(alreadyAsked(s, GUARDIAN, c)).toBe(true);
    expect(askChangeAtVisit(s, GUARDIAN, "eating")).toEqual({ ok: false, already: true });
  });

  it("Given no visit is booked, When she taps it, Then it waits to join the next one (CC-247)", () => {
    const s = week();
    s.appointments = s.appointments.map((a) => ({ ...a, status: "cancelled" as const }));
    expect(nextVisitFor(s, GUARDIAN)).toBeUndefined();
    expect(askChangeAtVisit(s, GUARDIAN, "sleeping")).toEqual({ ok: true, waiting: true });
    expect(s.waitingQuestions?.some((q) => q.text.startsWith("Caregiver noticed a change in sleeping on 1 day"))).toBe(true);
  });

  it("Given the question list's visibility rules, When others open it, Then CC-217 rules apply", () => {
    const s = week();
    askChangeAtVisit(s, GUARDIAN, "eating");
    expect(canSeeQuestions(offShift(s), CAREGIVER)).toBe(false);
    expect(canSeeQuestions(s, ELDER)).toBe(true);
  });
});

/* ---------------- CC-261: settled ---------------- */

describe("Mark a noticed change as settled (CC-261)", () => {
  it("Given a note, When Guardian taps Settled with a reason, Then it leaves this week's counts", () => {
    const s = week();
    const n = s.changeNotes!.find((x) => x.areas.includes("sleeping"))!;
    expect(canSettle(s, GUARDIAN, n)).toBe(true);
    expect(settleChange(s, GUARDIAN, n.id, " She's sleeping fine again. ")).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "updated", resource: "a change note (settled)" });
    expect(changeCounts(s, GUARDIAN)!.map((c) => c.line)).toEqual(["Eating: noticed on 2 days"]);
    expect(settledLine(s, n)).toMatch(/^Settled by Guardian on \w{3} \d{1,2}: She's sleeping fine again\.$/);
  });

  it("Given the person who wrote it, When they tap Settled, Then it settles, with no reason needed", () => {
    const s = week();
    const n = s.changeNotes!.find((x) => x.by === FAMILY)!;
    expect(canSettle(s, FAMILY, n)).toBe(true);
    expect(settleChange(s, FAMILY, n.id)).toBe(true);
    expect(n.settledWhy).toBeUndefined();
  });

  it("Given anyone else, When they open it, Then Settled is not offered", () => {
    const s = week();
    const n = s.changeNotes!.find((x) => x.by === CAREGIVER)!;
    expect(canSettle(s, FAMILY, n)).toBe(false);
    expect(canSettle(s, ELDER, n)).toBe(false);
    expect(settleChange(s, FAMILY, n.id)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied", resource: "mark a change note settled" });
  });

  it("Given a settled note, When anyone allowed opens history, Then it shows for 90 days, then is removed", () => {
    const s = week();
    const n = s.changeNotes!.find((x) => x.areas.includes("sleeping"))!;
    settleChange(s, GUARDIAN, n.id);
    expect(settledFor(s, GUARDIAN).map((x) => x.id)).toEqual([n.id]);
    later(s, SETTLED_KEEP_DAYS - 1);
    expect(s.changeNotes!.some((x) => x.id === n.id)).toBe(true);
    later(s, 2);
    expect(s.changeNotes!.some((x) => x.id === n.id)).toBe(false);
    expect(s.audit.some((e) => e.actorId === "system" && e.resource === "settled change notes (90 days after settling)")).toBe(true);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});

/* ---------------- CC-262: the evening recap ---------------- */

describe("Change notes in the evening recap (CC-262)", () => {
  it("Given a change noted today, When the recap is built, Then it has one line per person", () => {
    const s = withFamily(onShift(noon()));
    noteAtHandoff(s, CAREGIVER, { areas: ["eating"] });
    expect(recapChanges(s, GUARDIAN)).toEqual(["Caregiver noticed a change today: eating"]);
    expect(recapChanges(s, CAREGIVER)).toEqual(["You noticed a change today: eating"]);
  });

  it("Given someone Elder hasn't allowed, When they get the recap, Then the line is left out", () => {
    const s = onShift(noon());
    noteAtHandoff(s, CAREGIVER, { areas: ["eating"] });
    expect(recapChanges(s, FAMILY)).toEqual([]);
    setChangeNotesTo(s, ELDER, [CAREGIVER]);
    expect(recapChanges(s, GUARDIAN)).toEqual([]);
  });

  it("Given the 7 PM notice on a lock screen, When it shows, Then it never names the change", () => {
    const s = onShift(noon());
    noteAtHandoff(s, CAREGIVER, { areas: ["eating", "memory"], note: "Asked twice what day it was." });
    later(s, 0, "19:05");
    const recap = s.alerts.find((a) => a.key === `recap-${todayOf(s)}`);
    expect(recap?.detail).toBe(RECAP_DETAIL);
    for (const a of s.alerts) expect(`${a.title} ${a.detail}`).not.toMatch(/eating|memory|confusion|noticed a change|asked twice/i);
  });
});

/* ---------------- CC-263: the demo ---------------- */

describe("Noticed a Change demo scenario (CC-263)", () => {
  it("Given demo mode, When the scenario loads, Then every note is marked as a dummy profile", () => {
    const s = noon();
    loadNoticedChangeDemo(s);
    expect(s.demoScenario).toBe("noticed-change");
    expect(s.changeNotes!.length).toBeGreaterThanOrEqual(6);
    for (const n of s.changeNotes!) expect(changeTag(n)).toBe(DEMO_LABEL);
    expect(DEMO_LABEL).toBe("Dummy profile (demo)");
  });

  it("Given the scenario, When the guardian opens Health, Then counts, one settled note and one visit question are there", () => {
    const s = noon();
    loadNoticedChangeDemo(s);
    const counts = changeCounts(s, GUARDIAN)!;
    expect(counts.find((c) => c.area === "eating")).toMatchObject({ line: "Eating: noticed on 3 days", byLine: "Noted by Caregiver (2 days) and Family member (1 day)" });
    expect(settledFor(s, GUARDIAN)).toHaveLength(1);
    expect(alreadyAsked(s, GUARDIAN, counts.find((c) => c.area === "eating")!)).toBe(true);
    // Family member visited today and hasn't said yet what he noticed.
    expect(visitsToNote(s, FAMILY)).toHaveLength(1);
  });

  it("Given the scenario loads twice, When it reloads, Then nothing is doubled", () => {
    const s = noon();
    loadNoticedChangeDemo(s);
    const first = { notes: s.changeNotes!.length, help: s.help.length, waiting: s.waitingQuestions?.length ?? 0 };
    loadNoticedChangeDemo(s);
    expect({ notes: s.changeNotes!.length, help: s.help.length, waiting: s.waitingQuestions?.length ?? 0 }).toEqual(first);
    const appt = nextVisitFor(s, GUARDIAN);
    if (appt) expect(questionsFor(s, GUARDIAN, appt.id).filter((q) => q.text.includes("noticed a change in eating"))).toHaveLength(1);
  });

  it("Given Family member was removed in the demo, When he opens the app, Then he sees no notes", () => {
    const s = noon();
    loadNoticedChangeDemo(s);
    setChangeNotesTo(s, ELDER, [GUARDIAN, CAREGIVER]);
    expect(changeNotesFor(s, FAMILY)).toEqual([]);
    expect(visitsToNote(s, FAMILY)).toEqual([]);
  });
});
