import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate, saveMedication, requestMedication } from "../data/store";
import { clock, todayOf, dosesFor } from "../data/selectors";
import {
  labelLine, copiedLine, hasLimits, canEditLimits, lastGivenLine, checkPrn, recordPrn, historyFor, historyText,
  canSeeHistory, askAtVisit, attachWaiting, visitQuestionText, nextVisit, waitingFor, limitsText, WARNING_TITLE,
  NO_LIMITS, POC_NOTE, HISTORY_DAYS,
} from "../data/asNeeded";
import { loadSaferDosesDemo, PRN_DEMO_MED, DEMO_LABEL } from "../data/saferDoses";
import { questionsFor, hideQuestion } from "../data/visitQuestions";
import { verifyChain } from "../data/audit";
import { addDays, minutesOfDay, toMin, uid, ymd } from "../lib/time";
import type { Medication, State } from "../data/types";

// Sprint 26 part 2 "Safer Doses": as-needed medicines (CC-241), recording a dose with label warnings (CC-242),
// one medicine's dose history (CC-245), "Ask at the next visit" (CC-247) and the demo scenario (CC-248).
// Times are pinned to noon so nothing crosses midnight. Everyone here is a fictional demo profile.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const later = (s: State, min: number) => { s.clockOffsetMin += min; evaluate(s); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };

const prnMed = (limits: { minHours?: number; max24h?: number } = { minHours: 4, max24h: 3 }): Medication => ({
  id: "med-test-prn", name: "Acetaminophen", strength: "500 mg", dose: "1 tablet", times: ["08:00"], instructions: "For pain",
  prescriber: "Dr. Demo", purpose: "Pain", critical: false, paused: false, pill: { color: "#FFFFFF", shape: "oval" }, history: [],
  prn: { ...limits, by: "", at: "" },
});

/** Guardian adds the as-needed medicine; returns it. */
function withPrn(s: State, limits?: { minHours?: number; max24h?: number }) {
  expect(saveMedication(s, GUARDIAN, prnMed(limits), true)).toBe(true);
  return s.meds.find((m) => m.id === "med-test-prn")!;
}

/** Caregiver checked in today (and on the days given, counted back from today). */
function caregiverWorked(s: State, daysAgo: number[] = []) {
  const today = todayOf(s);
  s.visits = [
    { id: uid("visit"), shiftId: s.shifts[0].id, caregiverId: CAREGIVER, date: today, checkIn: clock(s).toISOString() },
    ...daysAgo.map((d) => ({ id: uid("visit"), shiftId: s.shifts[0].id, caregiverId: CAREGIVER, date: ymd(addDays(clock(s), -d)), checkIn: clock(s).toISOString(), checkOut: clock(s).toISOString() })),
  ];
}

describe("as-needed medicines with the label's limits (CC-241)", () => {
  it("adds an as-needed medicine with no times or reminders, recorded and approved like any change", () => {
    const s = noon();
    const m = withPrn(s);
    expect(m.times).toEqual([]);
    expect(m.prn).toMatchObject({ minHours: 4, max24h: 3, by: GUARDIAN });
    expect(m.history[0]).toMatchObject({ by: GUARDIAN, change: "Added as needed" });
    expect(s.approvals.at(-1)).toMatchObject({ kind: "med-change", title: "Added Acetaminophen", status: "approved" });
    expect(s.audit.at(-1)).toMatchObject({ actorId: GUARDIAN, action: "created", resource: expect.stringMatching(/^medication \[med:[^\]]+\]$/) }); // CC-350: by reference
    expect(dosesFor(s).some((d) => d.med.id === m.id)).toBe(false);
    later(s, 600);
    expect((s.reminders ?? []).some((r) => r.key.startsWith(`${m.id}@`))).toBe(false);
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("says what the label says, and who copied it", () => {
    const s = noon();
    const m = withPrn(s);
    expect(labelLine(m)).toBe("As needed. The label says: at least 4 hours apart, no more than 3 in 24 hours.");
    expect(copiedLine(s, m)).toBe("Copied from the label by Guardian. If you're not sure, ask Elder's pharmacist.");
    expect(POC_NOTE).toContain("Dummy profile (demo)");
    expect(POC_NOTE).toContain("pharmacist");
  });

  it("with blank limits says so and never warns", () => {
    const s = noon();
    const m = withPrn(s, {});
    expect(hasLimits(m)).toBe(false);
    expect(NO_LIMITS).toBe("Label limits not entered. Circle Care won't warn about timing for this medicine.");
    for (let i = 0; i < 5; i++) { recordPrn(s, GUARDIAN, m.id); later(s, 10); }
    expect(s.prnDoses.filter((d) => d.medId === m.id)).toHaveLength(5);
    expect(s.prnDoses.every((d) => !d.warnings)).toBe(true);
    expect(checkPrn(s, m.id)).toMatchObject({ tooSoon: false, overMax: false });
  });

  it("records a change to the limits, with who made it, as an approved change", () => {
    const s = noon();
    const m = withPrn(s);
    later(s, 60);
    expect(saveMedication(s, ELDER, { ...structuredClone(m), prn: { ...m.prn!, minHours: 6 } }, false)).toBe(true);
    const after = s.meds.find((x) => x.id === m.id)!;
    expect(after.prn).toMatchObject({ minHours: 6, max24h: 3, by: ELDER });
    expect(after.history.at(-1)).toMatchObject({ by: ELDER, change: "label limits: at least 6 hours apart, no more than 3 in 24 hours" });
    expect(limitsText(after)).toBe("at least 6 hours apart, no more than 3 in 24 hours");
    expect(s.approvals.at(-1)).toMatchObject({ title: "Updated Acetaminophen", status: "approved" });
  });

  it("lets only Elder or Guardian change the limits: Caregiver and Family member can't, and a request keeps them", () => {
    const s = noon();
    const m = withPrn(s);
    caregiverWorked(s);
    expect(canEditLimits(s, GUARDIAN)).toBe(true);
    expect(canEditLimits(s, ELDER)).toBe(true);
    expect(canEditLimits(s, CAREGIVER)).toBe(false);
    expect(canEditLimits(s, FAMILY)).toBe(false);
    expect(saveMedication(s, CAREGIVER, { ...m, prn: { ...m.prn!, minHours: 1 } }, false)).toBe(false);
    expect(s.audit.at(-1)).toMatchObject({ actorId: CAREGIVER, action: "denied" });
    expect(requestMedication(s, CAREGIVER, { ...m, dose: "2 tablets", prn: { ...m.prn!, minHours: 1, max24h: 8 } }, "Pain is worse")).toBe(true);
    const payload = s.approvals.at(-1)!.payload!.med as Medication;
    expect(payload.prn).toEqual(m.prn);
    expect(payload.times).toEqual([]);
    expect(s.meds.find((x) => x.id === m.id)!.prn!.minHours).toBe(4);
  });
});

describe("recording an as-needed dose with label warnings (CC-242)", () => {
  it("shows when it was last given and by whom, never a next time", () => {
    const s = noon();
    const m = withPrn(s);
    caregiverWorked(s);
    expect(lastGivenLine(s, m.id)).toBe("Not given yet");
    at(s, "14:10");
    recordPrn(s, CAREGIVER, m.id);
    expect(lastGivenLine(s, m.id)).toBe("Last given at 2:10 PM by Caregiver");
    expect(lastGivenLine(s, m.id)).not.toMatch(/next/i);
    s.prnDoses[0].at = new Date(clock(s).getTime() - 24 * 3600000).toISOString();
    expect(lastGivenLine(s, m.id)).toBe("Last given yesterday at 2:10 PM by Caregiver");
    const old = addDays(clock(s), -3);
    s.prnDoses[0].at = old.toISOString();
    expect(lastGivenLine(s, m.id)).toBe(`Last given on ${old.toLocaleDateString("en-US", { month: "short", day: "numeric" })} at 2:10 PM by Caregiver`);
  });

  it("warns when it's sooner than the label says, saves it anyway and tells Guardian urgently", () => {
    const s = noon();
    const m = withPrn(s);
    caregiverWorked(s);
    recordPrn(s, CAREGIVER, m.id);
    later(s, 120);
    const c = checkPrn(s, m.id);
    expect(c.tooSoon).toBe(true);
    const d = recordPrn(s, FAMILY, m.id)!;
    expect(d).toBeTruthy();
    expect(d.warnings).toEqual(["too-soon"]);
    expect(s.prnDoses).toHaveLength(2);
    const alert = s.alerts.find((a) => a.key === `prn-warn-${d.id}`)!;
    expect(alert).toMatchObject({ to: ["guardian"], urgent: true, title: WARNING_TITLE });
    expect(alert.title).toBe("Circle Care needs your attention");
    expect(alert.title).not.toContain("Acetaminophen");
    expect(alert.detail).toContain("Acetaminophen");
    expect(alert.detail).toContain("The label says at least 4 hours apart.");
    expect(s.audit.at(-1)!.resource).toContain("sooner than the label says");
  });

  it("reaches Guardian in quiet hours", () => {
    const s = noon();
    const m = withPrn(s);
    s.settings.quietHours = { on: true, start: "22:00", end: "07:00" };
    at(s, "23:00");
    recordPrn(s, ELDER, m.id);
    later(s, 30);
    const d = recordPrn(s, ELDER, m.id)!;
    const alert = s.alerts.find((a) => a.key === `prn-warn-${d.id}`)!;
    expect(alert.held).toBeUndefined();
  });

  it("warns at more than the label's most in 24 hours, counting only the last 24 hours", () => {
    const s = noon();
    const m = withPrn(s, { max24h: 2 });
    recordPrn(s, ELDER, m.id);
    s.prnDoses[0].at = new Date(clock(s).getTime() - 25 * 3600000).toISOString();
    recordPrn(s, ELDER, m.id);
    later(s, 60);
    expect(checkPrn(s, m.id)).toMatchObject({ in24: 1, overMax: false });
    recordPrn(s, ELDER, m.id);
    later(s, 60);
    expect(checkPrn(s, m.id)).toMatchObject({ in24: 2, overMax: true });
    const d = recordPrn(s, ELDER, m.id)!;
    expect(d.warnings).toEqual(["over-max"]);
    expect(s.alerts.some((a) => a.key === `prn-warn-${d.id}` && a.urgent)).toBe(true);
  });

  it("doesn't alert Guardian about a dose she recorded herself", () => {
    const s = noon();
    const m = withPrn(s);
    recordPrn(s, GUARDIAN, m.id);
    later(s, 10);
    const d = recordPrn(s, GUARDIAN, m.id)!;
    expect(d.warnings).toEqual(["too-soon"]);
    expect(s.alerts.some((a) => a.key === `prn-warn-${d.id}`)).toBe(false);
  });

  it("lets Caregiver record only on shift, and nothing for a stopped or paused medicine", () => {
    const s = noon();
    const m = withPrn(s);
    s.visits = [];
    expect(recordPrn(s, CAREGIVER, m.id)).toBeNull();
    caregiverWorked(s);
    expect(recordPrn(s, CAREGIVER, m.id)).toBeTruthy();
    m.paused = true;
    expect(recordPrn(s, GUARDIAN, m.id)).toBeNull();
    expect(recordPrn(s, GUARDIAN, "med-lisinopril")).toBeNull();
  });
});

describe("one medicine's dose history (CC-245)", () => {
  it("lists the last 14 days, newest first: taken, late, skipped, declined, missed and undone, with when and who", () => {
    const s = noon();
    const today = todayOf(s);
    const from = ymd(addDays(clock(s), -(HISTORY_DAYS - 1)));
    // An undone mark, a late dose and a missed one, on Metformin.
    s.doseHistory.push({ id: "de-u", kind: "undone", medId: "med-metformin", date: today, time: "08:00", status: "taken", firstBy: ELDER, by: ELDER, markedAt: clock(s).toISOString(), at: clock(s).toISOString() });
    const y = ymd(addDays(clock(s), -1));
    const late = s.doses.find((d) => d.medId === "med-metformin" && d.date === y && d.time === "08:00")!;
    late.at = new Date(new Date(`${y}T08:00:00`).getTime() + 95 * 60000).toISOString();
    s.doses = s.doses.filter((d) => !(d.medId === "med-metformin" && d.date === y && d.time === "18:00"));
    const rows = historyFor(s, GUARDIAN, "med-metformin");
    const kinds = new Set(rows.map((r) => r.kind));
    for (const k of ["taken", "late", "skipped", "missed", "undone"] as const) expect(kinds.has(k)).toBe(true);
    expect(rows.every((r) => r.date >= from && r.date <= today)).toBe(true);
    expect([...rows].sort((a, b) => b.at.localeCompare(a.at))).toEqual(rows);
    const missed = rows.find((r) => r.kind === "missed" && r.date === y)!;
    expect(historyText(s, missed)).toBe("Missed (due at 6:00 PM)");
    const lateRow = rows.find((r) => r.kind === "late")!;
    expect(historyText(s, lateRow)).toBe("Taken late at 9:35 AM by Caregiver (due 8:00 AM)");
    const skipped = rows.find((r) => r.kind === "skipped")!;
    expect(skipped.note).toBe("Out at a family dinner");
    expect(historyFor(s, GUARDIAN, "med-atorvastatin").some((r) => r.kind === "refused" && historyText(s, r).startsWith("Declined at"))).toBe(true);
    // Nothing is called missed before records began.
    const first = s.doses.reduce((min, d) => (d.date < min ? d.date : min), today);
    expect(rows.filter((r) => r.kind === "missed").every((r) => r.date >= first)).toBe(true);
  });

  it("shows as-needed doses with when, who and any warning", () => {
    const s = noon();
    const m = withPrn(s);
    recordPrn(s, ELDER, m.id);
    later(s, 30);
    recordPrn(s, FAMILY, m.id);
    const rows = historyFor(s, GUARDIAN, m.id);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ kind: "as-needed", by: FAMILY, note: "Sooner than the label says" });
    expect(historyText(s, rows[0])).toMatch(/^Taken \(as needed\) at \d{1,2}:\d\d [AP]M by Family member$/);
    expect(rows[1].note).toBeUndefined();
  });

  it("shows Caregiver only the days she worked, and nothing off shift", () => {
    const s = noon();
    caregiverWorked(s, [2]);
    const days = new Set(historyFor(s, CAREGIVER, "med-metformin").map((r) => r.date));
    expect([...days].sort()).toEqual([ymd(addDays(clock(s), -2)), todayOf(s)].sort());
    s.visits = s.visits.map((v) => ({ ...v, checkOut: clock(s).toISOString() }));
    expect(canSeeHistory(s, CAREGIVER)).toBe(false);
    expect(historyFor(s, CAREGIVER, "med-metformin")).toEqual([]);
  });

  it("gives Family member no history without medicine access", () => {
    const s = noon();
    expect(historyFor(s, FAMILY, "med-metformin").length).toBeGreaterThan(0);
    s.settings.sharingPaused = true;
    expect(canSeeHistory(s, FAMILY)).toBe(false);
    expect(historyFor(s, FAMILY, "med-metformin")).toEqual([]);
    expect(historyFor(s, GUARDIAN, "med-metformin").length).toBeGreaterThan(0);
  });
});

describe("ask at the next visit (CC-247)", () => {
  function warned(s: State) {
    const m = withPrn(s);
    recordPrn(s, ELDER, m.id);
    later(s, 60);
    return recordPrn(s, FAMILY, m.id)!;
  }

  it("adds the warning to the next visit's shared list, naming the date and what happened but not the medicine", () => {
    const s = noon();
    const d = warned(s);
    const visit = nextVisit(s, GUARDIAN)!;
    expect(["doctor", "review"]).toContain(visit.kind);
    expect(askAtVisit(s, GUARDIAN, d.id)).toMatchObject({ ok: true, appt: { id: visit.id } });
    const q = questionsFor(s, GUARDIAN, visit.id).at(-1)!;
    expect(q.text).toBe(visitQuestionText(d));
    expect(q.text).toMatch(/^On [A-Z][a-z]{2} \d{1,2} at \d{1,2}:\d\d [AP]M, Elder had an as-needed medicine sooner than its label says\./);
    expect(q.text).not.toContain("Acetaminophen");
    expect(q.by).toBe(GUARDIAN);
    expect(s.prnDoses.find((x) => x.id === d.id)).toMatchObject({ askedBy: GUARDIAN });
    // Once only.
    expect(askAtVisit(s, GUARDIAN, d.id)).toEqual({ ok: false });
    // A dose with no warning has nothing to ask.
    expect(askAtVisit(s, GUARDIAN, s.prnDoses[0].id)).toEqual({ ok: false });
    // Everyone on the list sees it; if Elder hides it, only she and Guardian do.
    expect(questionsFor(s, FAMILY, visit.id).some((x) => x.id === q.id)).toBe(true);
    expect(hideQuestion(s, ELDER, visit.id, q.id, true)).toBe(true);
    expect(questionsFor(s, FAMILY, visit.id).some((x) => x.id === q.id)).toBe(false);
    expect(questionsFor(s, GUARDIAN, visit.id).some((x) => x.id === q.id)).toBe(true);
    expect(questionsFor(s, ELDER, visit.id).some((x) => x.id === q.id)).toBe(true);
  });

  it("with no visit booked, the question waits and joins the next visit booked", () => {
    const s = noon();
    const d = warned(s);
    for (const a of s.appointments) if (a.kind === "doctor" || a.kind === "review") a.status = "cancelled";
    expect(nextVisit(s, GUARDIAN)).toBeUndefined();
    expect(askAtVisit(s, GUARDIAN, d.id)).toEqual({ ok: true, waiting: true });
    expect(waitingFor(s, GUARDIAN)).toHaveLength(1);
    expect(waitingFor(s, ELDER)).toHaveLength(1);
    evaluate(s);
    expect(s.waitingQuestions).toHaveLength(1);
    const booked = { ...s.appointments.find((a) => a.kind === "doctor")!, id: "appt-new", date: ymd(addDays(clock(s), 5)), status: "scheduled" as const, questions: undefined };
    s.appointments.push(booked);
    evaluate(s);
    expect(s.waitingQuestions).toEqual([]);
    expect(questionsFor(s, GUARDIAN, "appt-new").some((q) => q.text === visitQuestionText(d))).toBe(true);
  });

  it("lets only people who can see the medicine's history ask", () => {
    const s = noon();
    const d = warned(s);
    s.settings.sharingPaused = true;
    expect(askAtVisit(s, FAMILY, d.id)).toEqual({ ok: false });
    attachWaiting(s);
    expect(s.prnDoses.find((x) => x.id === d.id)!.askedAt).toBeUndefined();
  });
});

describe("the Safer Doses demo scenario, part 2 (CC-248)", () => {
  it("adds a labelled as-needed medicine, three doses and one warning, all marked as dummy data", () => {
    const s = noon();
    loadSaferDosesDemo(s);
    evaluate(s);
    const m = s.meds.find((x) => x.id === PRN_DEMO_MED)!;
    expect(m.prn).toMatchObject({ minHours: 4, max24h: 3, demo: true });
    expect(m.prescriber).toContain("(demo)");
    const doses = s.prnDoses.filter((d) => d.medId === PRN_DEMO_MED);
    expect(doses).toHaveLength(3);
    expect(doses.every((d) => d.demo)).toBe(true);
    expect(doses.filter((d) => d.warnings?.length)).toHaveLength(1);
    const alert = s.alerts.find((a) => a.key === "prn-warn-prn-demo-3")!;
    expect(alert.title).toBe(WARNING_TITLE);
    expect(alert.detail).toContain(DEMO_LABEL);
    expect(historyFor(s, GUARDIAN, PRN_DEMO_MED).filter((r) => r.kind === "as-needed")).toHaveLength(3);
    // Loading it twice gives the same story.
    loadSaferDosesDemo(s);
    expect(s.meds.filter((x) => x.id === PRN_DEMO_MED)).toHaveLength(1);
    expect(s.prnDoses.filter((d) => d.demo)).toHaveLength(3);
    expect(s.alerts.filter((a) => a.key === "prn-warn-prn-demo-3")).toHaveLength(1);
  });
});
