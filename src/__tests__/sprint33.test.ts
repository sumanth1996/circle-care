import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
// The demo seed reads the real time of day, so the real clock is frozen at 7 AM on Monday Jan 11, 2027: the seed has
// no check-in yet today, and every run sees the same day. Tests then move the demo clock (clockOffsetMin) to the minute.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 11, 7, 0));
});
afterEach(() => { vi.useRealTimers(); });
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { checkinToday, clock, todayOf } from "../data/selectors";
import { can, MATRIX } from "../data/policy";
import {
  ALL_CLEAR, CALL_ME_DETAIL, CALL_ME_TITLE, SCRIPT, SIM_LABEL, NUMBER_ERROR, outcomeText,
  answer, callView, demoFailNext, demoRing, elderSaysNo, elderSaysYes, fullNumber, hangUp, latestTime, liveCall, maskNumber,
  parseDummyNumber, press, recordCheckin, removeCall, runCalls, setUpCall, timeFits, todays, turnOff, waitingForElder,
} from "../data/checkinCalls";
import { fromMin, minutesOfDay, toMin } from "../lib/time";
import type { State } from "../data/types";

// Sprint 33: Phone Check-in (CC-285 – CC-287). Dummy profiles and dummy numbers only; nothing is ever dialled.

const NUMBER = "(415) 555-0142";
/** Move the demo clock to a time today. */
const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
/** Step the clock a minute at a time to `time`, running the calls each minute (as the app's 15-second tick does). */
const runTo = (s: State, time: string, step: (s: State) => void = runCalls) => {
  for (let m = minutesOfDay(clock(s)) + 1; m <= toMin(time); m++) { at(s, fromMin(m)); step(s); }
};
const fresh = () => { const s = seed(); at(s, "07:00"); return s; };
/** Elder sets up her own 8:30 call: saving is her yes. */
const withCalls = (time = "08:30") => { const s = fresh(); expect(setUpCall(s, ELDER, { number: NUMBER, time }).ok).toBe(true); return s; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const guardianAlerts = (s: State) => s.alerts.filter((a) => a.to.includes("guardian"));

/* ---------------- CC-285: setting up the call, and Elder's yes ---------------- */

describe("Daily check-in call setup (CC-285)", () => {
  it("is its own resource: Elder and Guardian set it up, family sees it, and only Elder and Guardian see the number", () => {
    expect(MATRIX.checkinCall).toEqual({ read: ["elder", "guardian", "family"], write: ["elder", "guardian"] });
    expect(MATRIX["checkinCall.number"]).toEqual({ read: ["elder", "guardian"], write: ["elder", "guardian"] });
    const s = fresh();
    expect(can(s, CAREGIVER, "read", "checkinCall")).toBe(false);
    expect(can(s, FAMILY, "write", "checkinCall")).toBe(false);
  });

  it("AC1: Given Guardian sets up a daily call at 8:30 AM inside Elder's window, When it is saved, Then no call goes out until Elder says yes herself", () => {
    const s = fresh();
    const r = setUpCall(s, GUARDIAN, { number: NUMBER, time: "08:30" });
    expect(r.ok).toBe(true);
    expect(s.checkinCall).toMatchObject({ number: NUMBER, time: "08:30", setBy: GUARDIAN, on: false });
    expect(s.checkinCall!.consentAt).toBeUndefined();
    expect(waitingForElder(s)).toBe(true);
    runTo(s, "09:30");
    expect(todays(s)).toEqual([]);
    // Guardian can't say yes for her.
    expect(elderSaysYes(s, GUARDIAN)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "turn on Elder's check-in calls" });
    expect(s.checkinCall!.on).toBe(false);
  });

  it("AC1: When Elder says yes herself, Then the calls start, and her yes is recorded as hers", () => {
    const s = fresh();
    setUpCall(s, GUARDIAN, { number: NUMBER, time: "08:30" });
    expect(elderSaysYes(s, ELDER)).toBe(true);
    expect(s.checkinCall).toMatchObject({ on: true, consentBy: ELDER });
    expect(waitingForElder(s)).toBe(false);
    runTo(s, "08:29");
    expect(todays(s)).toEqual([]);
    runTo(s, "08:30");
    expect(todays(s)).toHaveLength(1);
    expect(liveCall(s)).toMatchObject({ attempt: 1 });
  });

  it("AC1: When Elder sets it up herself, saving it is her yes", () => {
    const s = withCalls();
    expect(s.checkinCall).toMatchObject({ on: true, consentBy: ELDER, setBy: ELDER });
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, resource: "her daily check-in call (said yes)" });
  });

  it("AC1: Elder can say no thanks, and nothing rings", () => {
    const s = fresh();
    setUpCall(s, GUARDIAN, { number: NUMBER, time: "08:30" });
    expect(elderSaysNo(s, ELDER)).toBe(true);
    expect(waitingForElder(s)).toBe(false);
    expect(callView(s, GUARDIAN)).toMatchObject({ on: false, declined: true });
    runTo(s, "09:30");
    expect(todays(s)).toEqual([]);
  });

  it("AC1: a change by Guardian after Elder's yes waits for her yes again", () => {
    const s = withCalls();
    expect(setUpCall(s, GUARDIAN, { number: "555-0150", time: "08:45" }).ok).toBe(true);
    expect(s.checkinCall).toMatchObject({ number: "555-0150", time: "08:45", on: false });
    expect(waitingForElder(s)).toBe(true);
  });

  it("AC1: the call and its retry must both be inside the check-in window (8 to 10 AM in the demo)", () => {
    const s = fresh();
    expect(timeFits(s, "08:00")).toBe(true);
    expect(timeFits(s, "08:30")).toBe(true);
    expect(timeFits(s, "09:44")).toBe(true);
    expect(latestTime(s)).toBe("09:44");
    expect(timeFits(s, "09:45")).toBe(false);
    expect(timeFits(s, "07:59")).toBe(false);
    expect(timeFits(s, "10:30")).toBe(false);
    expect(setUpCall(s, GUARDIAN, { number: NUMBER, time: "10:30" })).toEqual({ ok: false, error: "time" });
    expect(s.checkinCall).toBeUndefined();
  });

  it("only Elder and Guardian can set it up", () => {
    const s = fresh();
    expect(setUpCall(s, FAMILY, { number: NUMBER, time: "08:30" })).toEqual({ ok: false, error: "denied" });
    expect(setUpCall(s, CAREGIVER, { number: NUMBER, time: "08:30" })).toEqual({ ok: false, error: "denied" });
    expect(s.checkinCall).toBeUndefined();
  });

  it("AC2: Given calls are on, When Elder says stop on a call (presses 9), Then calls stop the same day and stay off", () => {
    const s = withCalls();
    runTo(s, "08:30");
    const a = liveCall(s)!;
    expect(answer(s, ELDER, a.id)).toBe(true);
    expect(press(s, ELDER, a.id, "9")).toBe(SCRIPT.stop);
    expect(a.outcome).toBe("stop");
    expect(s.checkinCall).toMatchObject({ on: false, offBy: ELDER, offHow: "call" });
    expect(s.checkinCall!.consentAt).toBeUndefined();
    runTo(s, "09:59");
    expect(todays(s)).toHaveLength(1);
    // The next day too: only Elder turns them on again.
    s.clockOffsetMin += 1440;
    at(s, "07:00");
    runTo(s, "09:00");
    expect(todays(s)).toEqual([]);
    expect(waitingForElder(s)).toBe(false);
  });

  it("AC2: When Elder turns them off in the app, Then no call goes out that day", () => {
    const s = withCalls();
    at(s, "08:10");
    expect(turnOff(s, ELDER, "app")).toBe(true);
    expect(s.checkinCall).toMatchObject({ on: false, offBy: ELDER, offHow: "app" });
    runTo(s, "09:59");
    expect(todays(s)).toEqual([]);
  });

  it("AC2: turning them off stops a call that is ringing right then; Guardian can turn them off too", () => {
    const s = withCalls();
    runTo(s, "08:30");
    const a = liveCall(s)!;
    expect(turnOff(s, GUARDIAN, "app")).toBe(true);
    expect(a.outcome).toBe("cancelled");
    expect(liveCall(s)).toBeUndefined();
    runTo(s, "09:59");
    expect(todays(s)).toHaveLength(1);
    // Family can't turn them off, and Guardian can't on a call.
    const t = withCalls();
    expect(turnOff(t, FAMILY, "app")).toBe(false);
    expect(turnOff(t, GUARDIAN, "call")).toBe(false);
    expect(t.checkinCall!.on).toBe(true);
  });

  it("AC3: Given the number is stored, When it is shown in lists, Then it is masked; only Elder and Guardian see it in full", () => {
    const s = withCalls();
    expect(maskNumber(NUMBER)).toBe("(•••) •••-••42");
    expect(maskNumber("555-0142")).toBe("•••-••42");
    for (const who of [ELDER, GUARDIAN, FAMILY]) expect(callView(s, who)!.number).toBe("(•••) •••-••42");
    expect(fullNumber(s, ELDER)).toBe(NUMBER);
    expect(fullNumber(s, GUARDIAN)).toBe(NUMBER);
    expect(fullNumber(s, FAMILY)).toBeNull();
    expect(fullNumber(s, CAREGIVER)).toBeNull();
    expect(callView(s, CAREGIVER)).toBeNull();
  });

  it("AC3: whether Elder answered is for Elder and Guardian only", () => {
    const s = withCalls();
    runTo(s, "08:33");
    expect(callView(s, GUARDIAN)!.today).toHaveLength(1);
    expect(callView(s, ELDER)!.today).toHaveLength(1);
    expect(callView(s, FAMILY)!.today).toEqual([]);
  });

  it("AC4: Given the POC, When a number is entered, Then only labelled dummy numbers 555-0100 to 555-0199 are accepted", () => {
    for (const ok of ["555-0100", "555-0199", "5550142", "(415) 555-0142", "415.555.0142", "+1 415 555 0142", "1-415-555-0142"]) {
      expect(parseDummyNumber(ok), ok).not.toBeNull();
    }
    expect(parseDummyNumber("+1 415 555 0142")).toBe("(415) 555-0142");
    expect(parseDummyNumber("5550142")).toBe("555-0142");
    for (const bad of ["555-0099", "555-0200", "415-555-1234", "(415) 867-5309", "555-01AB", "", "555-0142 ext 2", "44 20 555 0142"]) {
      expect(parseDummyNumber(bad), bad).toBeNull();
    }
    const s = fresh();
    expect(setUpCall(s, ELDER, { number: "(415) 867-5309", time: "08:30" })).toEqual({ ok: false, error: "number" });
    expect(NUMBER_ERROR).toContain("555-0100 to 555-0199");
    expect(NUMBER_ERROR).toContain("Nothing is ever dialled");
  });

  it("AC4: nothing is ever dialled: the calls only add records in the app, and no code reaches a phone or the network", () => {
    for (const file of ["../data/checkinCalls.ts", "../components/checkinCalls.tsx"]) {
      const src = readFileSync(resolve(__dirname, file), "utf8");
      expect(src, file).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|tel:|twilio|navigator\./i);
    }
  });

  it("can be removed altogether, which stops a ringing call", () => {
    const s = withCalls();
    runTo(s, "08:30");
    const a = liveCall(s)!;
    expect(removeCall(s, FAMILY)).toBe(false);
    expect(removeCall(s, GUARDIAN)).toBe(true);
    expect(s.checkinCall).toBeUndefined();
    expect(a.outcome).toBe("cancelled");
  });
});

/* ---------------- CC-286: the call ---------------- */

describe("The check-in call (CC-286)", () => {
  it("AC1: Given the 8:30 call, When Elder presses 1, Then her check-in is recorded as fine, the same as the app check-in", () => {
    const s = withCalls();
    runTo(s, "08:30");
    const a = liveCall(s)!;
    at(s, "08:31");
    expect(press(s, ELDER, a.id, "1")).toBe(SCRIPT.fine);
    expect(a.outcome).toBe("fine");
    const c = checkinToday(s)!;
    expect(c).toMatchObject({ date: todayOf(s), via: "call" });
    expect(c.at).toBe(clock(s).toISOString());
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, resource: "her daily check-in (by phone)" });
    // The same as the app's: no missed check-in prompt or alert when the window closes, and no retry.
    runTo(s, "10:30", (x) => evaluate(x));
    expect(s.alerts.filter((x) => x.key?.startsWith("checkin-"))).toEqual([]);
    expect(todays(s)).toHaveLength(1);
    // Nobody missed a call, so there's no all-clear either.
    expect(s.alerts.some((x) => x.key === `call-clear-${todayOf(s)}`)).toBe(false);
  });

  it("AC1: a check-in by phone and one in the app make the same record", () => {
    const app = fresh();
    at(app, "08:31");
    recordCheckin(app, "app", "😊");
    const phone = withCalls();
    runTo(phone, "08:30");
    at(phone, "08:31");
    press(phone, ELDER, liveCall(phone)!.id, "1");
    const { via, ...rest } = checkinToday(phone)!;
    expect(via).toBe("call");
    expect(Object.keys(rest).sort()).toEqual(["at", "date"]);
    expect(checkinToday(app)).toMatchObject({ date: rest.date, at: rest.at, mood: "😊" });
    expect(checkinToday(app)!.via).toBeUndefined();
  });

  it("AC2: Given the call, When Elder presses 2, Then Guardian gets a new alert \"Elder asked you to call\"", () => {
    const s = withCalls();
    runTo(s, "08:30");
    const a = liveCall(s)!;
    expect(press(s, ELDER, a.id, "2")).toBe(SCRIPT.callMe);
    expect(a.outcome).toBe("callMe");
    const al = s.alerts.find((x) => x.key === `call-me-${a.id}`)!;
    expect(al).toMatchObject({ to: ["guardian"], title: CALL_ME_TITLE, detail: CALL_ME_DETAIL, link: "/app/guardian/check-in-call" });
    expect(CALL_ME_TITLE).toBe("Elder asked you to call");
    // It isn't a check-in, and once she has answered there's no retry.
    expect(checkinToday(s)).toBeUndefined();
    runTo(s, "09:00");
    expect(todays(s)).toHaveLength(1);
  });

  it("AC2: any other key changes nothing; the call says the keys again", () => {
    const s = withCalls();
    runTo(s, "08:30");
    const a = liveCall(s)!;
    expect(press(s, ELDER, a.id, "5")).toBe(SCRIPT.keys);
    expect(press(s, ELDER, a.id, "#")).toBe(SCRIPT.keys);
    expect(a.outcome).toBeUndefined();
    expect(a.answeredAt).toBeDefined();
  });

  it("AC3: Given any call, When it speaks, Then it names no medicine, reading or condition", () => {
    const s = fresh();
    const lines = [...Object.values(SCRIPT), SIM_LABEL, CALL_ME_TITLE, CALL_ME_DETAIL, ALL_CLEAR, ...Object.values(outcomeText)].join(" ").toLowerCase();
    const banned = [
      "medicine", "medication", "dose", "pill", "tablet", "prescription", "refill",
      "reading", "blood", "pressure", "sugar", "glucose", "heart", "pulse", "oxygen", "weight", "temperature", "vital",
      "condition", "diagnos", "illness", "symptom", "pain", "doctor", "hospital",
      ...s.meds.flatMap((m) => [m.name, m.name.split(" ")[0]]).map((x) => x.toLowerCase()),
    ];
    for (const w of banned) expect(lines, w).not.toContain(w);
  });

  it("AC4: the call is simulated and labelled, and only Elder answers or presses keys on it", () => {
    expect(SIM_LABEL).toBe("Simulated call, no phone is dialled");
    const s = withCalls();
    runTo(s, "08:30");
    const a = liveCall(s)!;
    expect(answer(s, GUARDIAN, a.id)).toBe(false);
    expect(press(s, GUARDIAN, a.id, "1")).toBeNull();
    expect(press(s, FAMILY, a.id, "2")).toBeNull();
    expect(hangUp(s, GUARDIAN, a.id)).toBe(false);
    expect(a.outcome).toBeUndefined();
    expect(checkinToday(s)).toBeUndefined();
  });

  it("AC4: a presenter can ring the demo call now, and it is marked as a demo", () => {
    const s = withCalls();
    at(s, "07:10");
    expect(demoRing(s, FAMILY)).toBeNull();
    const a = demoRing(s, GUARDIAN)!;
    expect(a).toMatchObject({ attempt: 1, demo: true });
    expect(demoRing(s, GUARDIAN)).toBeNull(); // one call at a time
  });
});

/* ---------------- CC-287: missed and failed calls ---------------- */

describe("Missed and failed check-in calls (CC-287)", () => {
  it("AC1: Given calls at 8:30 and 8:45 go unanswered, When the window closes, Then Guardian gets the usual missed check-in alert at the usual time, with no earlier or extra alert", () => {
    const tick = (x: State) => evaluate(x);
    // The same morning twice: with calls Elder doesn't answer, and with no calls at all.
    const called = withCalls();
    const plain = fresh();
    runTo(called, "10:30", tick);
    runTo(plain, "10:30", tick);
    const calls = todays(called);
    expect(calls.map((a) => [a.attempt, new Date(a.at).toTimeString().slice(0, 5), a.outcome])).toEqual([[1, "08:30", "unanswered"], [2, "08:45", "unanswered"]]);
    const shape = (s: State) => guardianAlerts(s).map((a) => ({ key: a.key, at: a.at, title: a.title, detail: a.detail }));
    expect(shape(called)).toEqual(shape(plain));
    const missed = called.alerts.find((a) => a.key === `checkin-${todayOf(called)}`)!;
    expect(new Date(missed.at).toTimeString().slice(0, 5)).toBe("10:16");
    expect(missed.to).toEqual(["guardian"]);
    // The unanswered calls are in the audit history, by the system.
    expect(called.audit.filter((e) => e.resource === "a check-in call went unanswered").map((e) => e.actorId)).toEqual(["system", "system"]);
  });

  it("AC1: the retry rings once, 15 minutes after the first call, only when the first went unanswered", () => {
    const s = withCalls();
    runTo(s, "08:31");
    expect(liveCall(s)).toMatchObject({ attempt: 1 });
    runTo(s, "08:32");
    expect(todays(s)[0].outcome).toBe("unanswered");
    runTo(s, "08:44");
    expect(todays(s)).toHaveLength(1);
    runTo(s, "08:45");
    expect(liveCall(s)).toMatchObject({ attempt: 2 });
    runTo(s, "09:59");
    expect(todays(s)).toHaveLength(2);
  });

  it("AC1: hanging up, or answering and pressing nothing, counts as unanswered and the retry still goes", () => {
    const s = withCalls();
    runTo(s, "08:30");
    expect(hangUp(s, ELDER, liveCall(s)!.id)).toBe(true);
    expect(todays(s)[0].outcome).toBe("unanswered");
    runTo(s, "08:45");
    const b = liveCall(s)!;
    expect(b.attempt).toBe(2);
    answer(s, ELDER, b.id);
    runTo(s, "08:49");
    expect(b.outcome).toBeUndefined();
    runTo(s, "08:50");
    expect(b.outcome).toBe("unanswered");
  });

  it("AC2: Given Elder checks in in the app after a missed call, Then Guardian gets the all-clear and no more calls go out that day", () => {
    const s = withCalls();
    runTo(s, "08:33");
    expect(todays(s)[0].outcome).toBe("unanswered");
    recordCheckin(s, "app");
    const clear = s.alerts.find((a) => a.key === `call-clear-${todayOf(s)}`)!;
    expect(clear).toMatchObject({ to: ["guardian"], detail: ALL_CLEAR });
    runTo(s, "10:30", (x) => evaluate(x));
    expect(todays(s)).toHaveLength(1);
    expect(s.alerts.filter((a) => a.key?.startsWith("checkin-"))).toEqual([]);
    expect(s.alerts.filter((a) => a.key === `call-clear-${todayOf(s)}`)).toHaveLength(1);
  });

  it("AC2: a check-in in the app while the retry rings stops it, and sends the all-clear", () => {
    const s = withCalls();
    runTo(s, "08:45");
    const b = liveCall(s)!;
    recordCheckin(s, "app");
    expect(b.outcome).toBe("cancelled");
    expect(s.alerts.some((a) => a.key === `call-clear-${todayOf(s)}` && a.detail === ALL_CLEAR)).toBe(true);
  });

  it("AC2: a check-in before any call means no calls that day and no all-clear", () => {
    const s = withCalls();
    at(s, "08:05");
    recordCheckin(s, "app");
    runTo(s, "09:59");
    expect(todays(s)).toEqual([]);
    expect(s.alerts.some((a) => a.key?.startsWith("call-clear-"))).toBe(false);
  });

  it("AC3: Given a call fails to connect, Then it counts as unanswered and is in the audit history", () => {
    const s = withCalls();
    expect(demoFailNext(s, FAMILY)).toBe(false);
    expect(demoFailNext(s, GUARDIAN)).toBe(true);
    runTo(s, "08:30");
    const [a] = todays(s);
    expect(a.outcome).toBe("failed");
    expect(liveCall(s)).toBeUndefined();
    expect(s.audit.some((e) => e.actorId === "system" && e.resource === "a check-in call couldn't connect (counted as unanswered)")).toBe(true);
    // Counted as unanswered: the retry goes, and a check-in after it sends the all-clear.
    runTo(s, "08:45");
    expect(liveCall(s)).toMatchObject({ attempt: 2 });
    recordCheckin(s, "app");
    expect(s.alerts.some((a) => a.key === `call-clear-${todayOf(s)}`)).toBe(true);
  });

  it("no call on a resting or away day", () => {
    const s = withCalls();
    s.quietDays = [{ id: "q-test", kind: "resting", from: todayOf(s), until: todayOf(s), by: ELDER, at: clock(s).toISOString() }];
    runTo(s, "09:59");
    expect(todays(s)).toEqual([]);
  });

  it("a call that the app wasn't open for isn't made late", () => {
    const s = withCalls();
    at(s, "08:50");
    runCalls(s);
    expect(todays(s)).toEqual([]);
  });
});
