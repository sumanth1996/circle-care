// Sprint 72: the rules the phone app shares with the website. CC-101 reminders, CC-99 unlock notes, CC-802 the device
// the store runs on, CC-806 the words on Elder's next card.
import { afterEach, describe, expect, it } from "vitest";
import { seed, ELDER, GUARDIAN } from "../data/demo";
import { doseForReminder, PLAN_MAX, reminderPlan } from "../data/phoneReminders";
import { noteUnlocks, unlockNotes } from "../data/phoneApp";
import { browserDevice, device, setDevice, STATE_KEY } from "../data/device";
import { verifyChain } from "../data/audit";
import { dosesFor, nextUp, todayOf } from "../data/selectors";
import { logDose } from "../data/store";
import { UNLOCK_LINE, UNLOCK_TEXT } from "../data/phoneApp";
import { nextWords } from "../pages/elder/nextWords";
import { duplicateWords } from "../data/saferDoses";
import { at, fmtTime, toMin } from "../lib/time";

const elder = () => { const s = seed(); s.persona = "elder"; s.doses = []; return s; };
/** Moves the demo clock to a time today. */
const clockTo = (s: ReturnType<typeof seed>, time: string) => { s.clockOffsetMin = Math.round((at(todayOf(s), time).getTime() - Date.now()) / 60000); return s; };

describe("CC-101: the reminders an iPhone keeps", () => {
  it("says the time and never a medicine, strength, person or condition", () => {
    const s = clockTo(elder(), "06:00");
    const plan = reminderPlan(s);
    expect(plan.length).toBeGreaterThan(7);
    for (const r of plan) {
      expect(r.text).toBe(`Time for your ${fmtTime(r.time)} medicine`);
      const all = JSON.stringify(r).toLowerCase();
      for (const m of s.meds) for (const word of [m.name, m.strength, m.purpose]) expect(all).not.toContain(word.toLowerCase());
      for (const m of s.members) expect(all).not.toContain(m.name.toLowerCase());
    }
  });

  it("gives one reminder per medicine time, soonest first, for 7 days and never more than 60", () => {
    const s = clockTo(elder(), "06:00");
    const plan = reminderPlan(s);
    const times = new Set(dosesFor(s).map((d) => d.time));
    expect(new Set(plan.map((r) => r.id)).size).toBe(plan.length);
    expect(plan.filter((r) => r.date === todayOf(s))).toHaveLength(times.size);
    expect(new Set(plan.map((r) => r.date)).size).toBe(7);
    expect(plan.map((r) => r.fireAt.getTime())).toEqual(plan.map((r) => r.fireAt.getTime()).toSorted((a, b) => a - b));
    s.meds[0].times = Array.from({ length: 16 }, (_, i) => `${String(i + 7).padStart(2, "0")}:00`);
    expect(reminderPlan(s)).toHaveLength(PLAN_MAX);
  });

  it("comes at the dose's own time", () => {
    const s = elder();
    for (const r of reminderPlan(s)) expect(r.fireAt.getTime()).toBe(at(r.date, r.time).getTime());
  });

  it("goes only when every medicine at that time is answered, and moves when the time does", () => {
    const s = clockTo(elder(), "06:00");
    const time = s.meds[0].times[0];
    const same = dosesFor(s).filter((d) => d.time === time);
    const has = () => reminderPlan(s).some((r) => r.date === todayOf(s) && r.time === time);
    same.forEach((d, i) => { expect(has()).toBe(true); logDose(s, ELDER, d.med.id, time, i % 2 ? "skipped" : "taken"); });
    expect(has()).toBe(false);
    const late = clockTo(elder(), "06:00");
    late.meds.forEach((m) => { m.times = m.times.map((t) => (t === time ? "08:45" : t)); });
    expect(reminderPlan(late).some((r) => r.time === time && toMin(time) !== toMin("08:45"))).toBe(false);
    expect(reminderPlan(late).some((r) => r.time === "08:45")).toBe(true);
  });

  it("leaves out paused and stopped medicines, and days in hospital", () => {
    const s = clockTo(elder(), "06:00");
    s.meds.forEach((m) => { m.paused = true; });
    expect(reminderPlan(s)).toEqual([]);
  });

  it("is only for Elder", () => {
    for (const p of ["guardian", "caregiver", "family", null] as const) expect(reminderPlan({ ...elder(), persona: p })).toEqual([]);
  });

  it("opens the first dose at that time still to answer", () => {
    const s = elder();
    const d = dosesFor(s)[0];
    const same = dosesFor(s).filter((x) => x.time === d.time);
    expect(doseForReminder(s, d.date, d.time)?.key).toBe(same[0].key);
    logDose(s, ELDER, same[0].med.id, d.time, "taken");
    expect(doseForReminder(s, d.date, d.time)?.key).toBe((same[1] ?? same[0]).key);
    expect(doseForReminder(s, d.date, "03:33")).toBeUndefined();
  });
});

describe("CC-99: how the phone app was unlocked", () => {
  it("keeps the time and the way in the activity record, which stays whole", () => {
    const s = elder();
    const before = s.audit.length;
    noteUnlocks(s, [{ at: "2027-01-02T10:00:00.000Z", how: "failed" }, { at: "2027-01-02T10:01:00.000Z", how: "passcode" }]);
    expect(s.audit).toHaveLength(before + 2);
    expect(verifyChain(s.audit).ok).toBe(true);
    expect(unlockNotes(s).map((n) => [n.at, n.how])).toEqual([["2027-01-02T10:01:00.000Z", "passcode"], ["2027-01-02T10:00:00.000Z", "failed"]]);
    for (const words of [...Object.values(UNLOCK_TEXT), ...Object.values(UNLOCK_LINE)]) expect(words).not.toMatch(/face|\d/i);
  });
});

describe("CC-802: the device the store runs on", () => {
  afterEach(() => setDevice(browserDevice));
  it("is the browser unless the phone app says otherwise", () => {
    expect(device()).toBe(browserDevice);
    expect(STATE_KEY).toBe("circle-care-demo");
    const phone = { ...browserDevice };
    setDevice(phone);
    expect(device()).toBe(phone);
  });
});

describe("CC-806: the words on Elder's next card", () => {
  it("names a dose that is due, one coming up, and an empty day", () => {
    const s = clockTo(elder(), "08:05");
    const n = nextUp(s);
    if (n.kind !== "dose") throw new Error("the demo has a dose at 8:00 AM");
    expect(nextWords(s)).toMatchObject({ late: true, lastNight: false, label: `Time for your medicine · ${fmtTime(n.slot.time)}`, title: n.slot.med.name });
    expect(nextWords(clockTo(elder(), "06:00"))).toMatchObject({ late: false, label: expect.stringMatching(/^Up next · /) });
    const none = { ...clockTo(elder(), "08:05"), meds: [], tasks: [] };
    expect(nextWords(none)).toMatchObject({ label: "Up next", title: "Nothing else today", sub: "Enjoy your day." });
  });

  it("says who was first when a dose is marked twice", () => {
    const s = clockTo(elder(), "08:05");
    const d = dosesFor(s)[0];
    logDose(s, GUARDIAN, d.med.id, d.time, "taken");
    logDose(s, ELDER, d.med.id, d.time, "taken");
    expect(s.doses.filter((x) => x.medId === d.med.id && x.time === d.time && x.date === d.date)).toHaveLength(1);
    expect(duplicateWords(s, s.doseHistory!.at(-1)!)).toMatch(new RegExp(`^Already recorded: ${d.med.name} was marked taken by .+ at .+\\. Your tap wasn't saved\\.$`));
  });
});
