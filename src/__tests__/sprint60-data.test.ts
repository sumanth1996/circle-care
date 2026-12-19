// Sprint 60 data rules, on the clearly labelled dummy profiles only: running late (CC-557) and Elder's home showing the
// new time (CC-558), how long a visitor can stay (CC-561) and the leaving-soon note (CC-562), waiting on someone (CC-559)
// with a check-back day (CC-560), Quick add (CC-565, CC-566) and adding Circle Care to a home screen (CC-569, CC-570).
// Pinned to wall times, Pacific as the app keeps it.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { MATRIX } from "../data/policy";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import { postHelp, claimHelp } from "../data/help";
import * as vtm from "../data/visitTimes";
import * as hw from "../data/helpWaiting";
import * as qa from "../data/quickAdd";
import * as hs from "../data/homeScreen";
import type { State } from "../data/types";

const at = (s: State, time: string) => {
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const later = (s: State, days: number) => { s.clockOffsetMin += days * 1440; evaluate(s); return s; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const calm = (s: State, key: string) => s.alerts.filter((a) => a.key === `calm-late-${key}`);

/** Today, at noon, with no seeded visits or help, and Family member's visit at 3:00 PM to 5:00 PM. */
function withVisit(time = "12:00") {
  const s = at(seed(), time);
  s.familyVisits = [{ id: "fv-t", by: FAMILY, date: todayOf(s), start: "15:00", end: "17:00", at: clock(s).toISOString() }];
  s.help = [];
  return s;
}
/** "A visit" request Guardian posts for Caregiver, which Caregiver takes. */
function caregiverVisit(s: State, time = "15:00") {
  const r = postHelp(s, GUARDIAN, { kind: "visit", note: "", date: todayOf(s), time, audience: [CAREGIVER] })!;
  expect(claimHelp(s, CAREGIVER, r.id, r.rev)).toEqual({ ok: true });
  return `hr:${r.id}`;
}
const FV = "fv:fv-t";

describe("Sprint 60 permissions", () => {
  it("adds visitTimes: written by the circle (their own visit only), read by Elder too", () => {
    expect(MATRIX.visitTimes).toEqual({ read: ["elder", "guardian", "family", "pro"], write: ["guardian", "family", "pro"] });
  });
  it("keeps money and legal words out of the new screens", () => {
    const src = ["src/components/s60Widgets.tsx", "src/components/homeScreenSheet.tsx", "src/data/visitTimes.ts", "src/data/helpWaiting.ts", "src/data/quickAdd.ts", "src/data/homeScreen.ts"]
      .map(read).join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const w of [/\blegal\b/i, /\bHIPAA\b/, /\bprice\b/i, /\bpay\b/i, /\$\d/, /\bapp store\b/i]) expect(src).not.toMatch(w);
  });
});

/* ---------------- CC-557 ---------------- */

describe("CC-557: tell the circle I'm running late", () => {
  it("updates the arrival time and sends the circle one calm note with the new time only", () => {
    const s = withVisit();
    expect(vtm.setLate(s, FAMILY, FV, 30)).toEqual({ until: "15:30", noted: true });
    expect(s.familyVisits![0].late).toMatchObject({ until: "15:30", was: "15:00", by: FAMILY });
    const notes = calm(s, FV);
    expect(notes).toHaveLength(1);
    expect(notes[0].detail).toBe("Family member is now coming at 3:30 PM.");
    expect(notes[0].severity).toBe("info");
    expect(notes[0].urgent).toBeFalsy();
    // Guardian can see the visit plan; the visitor and Elder aren't sent it.
    expect(notes[0].to).toEqual(["guardian"]);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "updated", resource: "a visit's arrival time (running late)" });
  });

  it("replaces the time when picked again, from the planned time, with no extra note", () => {
    const s = withVisit();
    vtm.setLate(s, FAMILY, FV, 15);
    expect(vtm.setLate(s, FAMILY, FV, 60)).toEqual({ until: "16:00", noted: false });
    expect(s.familyVisits![0].late).toMatchObject({ until: "16:00", was: "15:00" });
    expect(calm(s, FV)).toHaveLength(1);
    expect(calm(s, FV)[0].detail).toBe("Family member is now coming at 4:00 PM.");
  });

  it("holds the note in quiet hours, like every calm note", () => {
    const s = withVisit("06:00");
    s.familyVisits![0].start = "06:30";
    vtm.setLate(s, FAMILY, FV, 15);
    expect(calm(s, FV)[0].held).toEqual(["guardian"]);
  });

  it("goes to the people who can see a visit request a caregiver took", () => {
    const s = withVisit();
    const key = caregiverVisit(s);
    expect(vtm.setLate(s, CAREGIVER, key, 15)).toEqual({ until: "15:15", noted: true });
    expect(calm(s, key)[0]).toMatchObject({ to: ["guardian"], detail: "Caregiver is now coming at 3:15 PM." });
  });

  it("lets only the member who has the visit set it, on its day, before arriving; refusals are audited", () => {
    const s = withVisit();
    expect(vtm.setLate(s, GUARDIAN, FV, 15)).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
    expect(vtm.setLate(s, CAREGIVER, FV, 15)).toBeNull();
    expect(vtm.setLate(s, FAMILY, FV, 45)).toBeNull();
    s.familyVisits![0].date = day(s, 1);
    expect(vtm.setLate(s, FAMILY, FV, 15)).toBeNull();
    s.familyVisits![0].date = todayOf(s);
    expect(vtm.markArrived(s, FAMILY, FV)).toBe(true);
    expect(vtm.setLate(s, FAMILY, FV, 15)).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied", resource: "set a visit's new arrival time" });
    expect(s.familyVisits![0].late).toBeUndefined();
  });

  it("refuses a time past midnight and a visit that was removed", () => {
    const s = withVisit();
    s.familyVisits![0].start = "23:30";
    expect(vtm.setLate(s, FAMILY, FV, 60)).toBeNull();
    s.familyVisits![0].removedAt = clock(s).toISOString();
    expect(vtm.setLate(s, FAMILY, FV, 15)).toBeNull();
    expect(vtm.visitTarget(s, "xx:nope")).toBeNull();
  });
});

/* ---------------- CC-558 ---------------- */

describe("CC-558: Elder's home shows the new arrival time", () => {
  it("shows the visitor's role, the new time and the old one, until they arrive", () => {
    const s = withVisit();
    expect(vtm.arrivalNotes(s, ELDER)).toEqual([]);
    vtm.setLate(s, FAMILY, FV, 30);
    const [n] = vtm.arrivalNotes(s, ELDER);
    expect(n).toMatchObject({ role: "Family member", until: "15:30", was: "15:00" });
    expect(vtm.arrivalLine(n)).toBe("Family member is coming at 3:30 PM");
    vtm.markArrived(s, FAMILY, FV);
    expect(vtm.arrivalNotes(s, ELDER)).toEqual([]);
  });

  it("names a caregiver by role, and shows nothing for another day", () => {
    const s = withVisit();
    const key = caregiverVisit(s);
    vtm.setLate(s, CAREGIVER, key, 30);
    expect(vtm.arrivalNotes(s, ELDER).map(vtm.arrivalLine)).toEqual(["Caregiver is coming at 3:30 PM"]);
    later(s, 1);
    expect(vtm.arrivalNotes(s, ELDER)).toEqual([]);
  });

  it("is read only by people with visitTimes read", () => {
    const s = withVisit();
    vtm.setLate(s, FAMILY, FV, 30);
    s.members = s.members.map((m) => (m.id === ELDER ? { ...m, status: "revoked" } : m));
    expect(vtm.arrivalNotes(s, ELDER)).toEqual([]);
  });
});

/* ---------------- CC-561 ---------------- */

describe("CC-561: how long I can stay", () => {
  it("shows when I'll leave, from the arrival time, and nothing for Not sure", () => {
    const s = withVisit();
    expect(vtm.setStay(s, FAMILY, FV, 60)).toBe(true);
    const t = vtm.visitTarget(s, FV)!;
    expect(vtm.leaveTime(t)).toBe("16:00");
    expect(vtm.leaveLine("16:00")).toBe("You'll leave around 4:00 PM");
    vtm.setLate(s, FAMILY, FV, 30);
    expect(vtm.leaveTime(vtm.visitTarget(s, FV)!)).toBe("16:30");
    expect(vtm.setStay(s, FAMILY, FV, null)).toBe(true);
    expect(s.familyVisits![0].stay).toMatchObject({ min: null, by: FAMILY });
    expect(vtm.leaveTime(vtm.visitTarget(s, FV)!)).toBeUndefined();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "updated", resource: "how long they can stay at a visit" });
  });

  it("counts from when they arrived, once they have", () => {
    const s = withVisit("15:10");
    vtm.setStay(s, FAMILY, FV, 120);
    vtm.markArrived(s, FAMILY, FV);
    expect(vtm.leaveTime(vtm.visitTarget(s, FV)!)).toBe("17:10");
  });

  it("lets only the member who has the visit set it, from the four choices; refusals are audited", () => {
    const s = withVisit();
    expect(vtm.setStay(s, GUARDIAN, FV, 30)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "set how long they can stay at a visit" });
    expect(vtm.setStay(s, FAMILY, FV, 45)).toBe(false);
    expect(s.familyVisits![0].stay).toBeUndefined();
    expect(vtm.STAY_CHOICES.map((c) => c.label)).toEqual(["30 min", "1 hour", "2 hours", "Not sure"]);
  });

  it("marks arrived and left only on the day, in order", () => {
    const s = withVisit();
    expect(vtm.markLeft(s, FAMILY, FV)).toBe(false);
    expect(vtm.markArrived(s, GUARDIAN, FV)).toBe(false);
    expect(vtm.markArrived(s, FAMILY, FV)).toBe(true);
    expect(vtm.markArrived(s, FAMILY, FV)).toBe(false);
    expect(vtm.markLeft(s, FAMILY, FV)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "updated", resource: "a visit (left)" });
  });
});

/* ---------------- CC-562 ---------------- */

describe("CC-562: the leaving-soon note on Elder's home", () => {
  const leaving = (time: string, prep?: (s: State) => void) => {
    const s = withVisit("12:00");
    vtm.setStay(s, FAMILY, FV, 60); // 3:00 PM to 4:00 PM
    prep?.(s);
    at(s, time);
    return vtm.leavingNotes(s, ELDER);
  };
  it("shows in the last 15 minutes, with the minutes left", () => {
    expect(leaving("15:44")).toEqual([]);
    const [n] = leaving("15:45");
    expect(n).toMatchObject({ role: "Family member", leave: "16:00", left: 15 });
    expect(vtm.leavingLine(n)).toBe("Family member leaves at 4:00 PM");
    expect(leaving("15:58")[0].left).toBe(2);
    expect(leaving("16:00")).toEqual([]);
  });
  it("shows nothing with no length, or once the visitor has left", () => {
    expect(leaving("15:50", (s) => vtm.setStay(s, FAMILY, FV, null))).toEqual([]);
    expect(leaving("15:50", (s) => { at(s, "15:01"); vtm.markArrived(s, FAMILY, FV); at(s, "15:20"); vtm.markLeft(s, FAMILY, FV); })).toEqual([]);
  });
  it("waits for the visit to start", () => {
    const s = withVisit("12:00");
    vtm.setStay(s, FAMILY, FV, 30);
    vtm.setLate(s, FAMILY, FV, 60); // now 4:00 PM to 4:30 PM
    at(s, "15:20");
    expect(vtm.leavingNotes(s, ELDER)).toEqual([]);
    at(s, "16:20");
    expect(vtm.leavingNotes(s, ELDER)).toHaveLength(1);
  });
});

/* ---------------- CC-559, CC-560 ---------------- */

describe("CC-559: mark a task as waiting on someone", () => {
  const task = (s: State, date: string, time = "09:00") => postHelp(s, GUARDIAN, { kind: "groceries", note: "", date, time, audience: [FAMILY] })!;

  it("shows Waiting on, leaves the overdue list, and Back to open returns it with its due date", () => {
    const s = withVisit();
    const r = task(s, day(s, -1));
    expect(hw.isOverdue(s, r)).toBe(true);
    expect(hw.overdueHelp(s, GUARDIAN).map((x) => x.id)).toEqual([r.id]);
    expect(hw.setWaiting(s, GUARDIAN, r.id, "  Pharmacy ")).toBe(true);
    expect(hw.waitingLine(r)).toBe("Waiting on Pharmacy");
    expect(hw.isOverdue(s, r)).toBe(false);
    expect(hw.overdueHelp(s, GUARDIAN)).toEqual([]);
    expect(hw.waitingHelp(s, FAMILY).map((x) => x.id)).toEqual([r.id]);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "updated", resource: "a help request (waiting on someone)" });
    expect(hw.waitingSince(r, "Guardian")).toMatch(/^Set by Guardian, \w{3}, \w{3} \d{1,2} at 12:00 PM$/);
    expect(hw.backToOpen(s, GUARDIAN, r.id)).toBe(true);
    expect(r.waiting).toBeUndefined();
    expect(r.date).toBe(day(s, -1));
    expect(hw.isOverdue(s, r)).toBe(true);
    expect(r.history.map((h) => h.change)).toEqual(["Posted", "Waiting on Pharmacy", "Back to open"]);
  });

  it("is Guardian's alone, for an open task, with 1 to 60 characters; refusals are audited", () => {
    const s = withVisit();
    const r = task(s, day(s, 1));
    expect(hw.setWaiting(s, FAMILY, r.id, "Pharmacy")).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    expect(hw.setWaiting(s, GUARDIAN, r.id, "   ")).toBe(false);
    expect(hw.setWaiting(s, GUARDIAN, r.id, "x".repeat(61))).toBe(false);
    expect(hw.setWaiting(s, GUARDIAN, r.id, "x".repeat(60))).toBe(true);
    expect(hw.backToOpen(s, FAMILY, r.id)).toBe(false);
    claimHelp(s, FAMILY, r.id, r.rev);
    expect(hw.isWaiting(r)).toBe(false);
    expect(hw.setWaiting(s, GUARDIAN, r.id, "Pharmacy")).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "mark a help request as waiting" });
  });
});

describe("CC-560: a check-back day for a waiting task", () => {
  const waiting = (checkBack?: (s: State) => string) => {
    const s = withVisit();
    const r = postHelp(s, GUARDIAN, { kind: "other", note: "Dummy profile errand", date: day(s, 1), time: "09:00", audience: [FAMILY] })!;
    expect(hw.setWaiting(s, GUARDIAN, r.id, "Pharmacy", checkBack?.(s))).toBe(true);
    return { s, r };
  };

  it("on that day (Pacific), puts it back on the owner's list with Check back today", () => {
    const { s, r } = waiting((x) => day(x, 2));
    expect(r.waiting!.checkBack).toBe(day(s, 2));
    expect(hw.backOnMyList(s, GUARDIAN, r)).toBe(false);
    later(s, 1);
    expect(hw.checkBackDue(s, r)).toBe(false);
    at(s, "23:59");
    expect(hw.checkBackDue(s, r)).toBe(false);
    at(s, "00:00");
    later(s, 1);
    expect(hw.checkBackDue(s, r)).toBe(true);
    expect(hw.backOnMyList(s, GUARDIAN, r)).toBe(true);
    expect(hw.backOnMyList(s, FAMILY, r)).toBe(false);
    expect(hw.waitingHelp(s, GUARDIAN)).toEqual([]);
    expect(hw.waitingHelp(s, FAMILY).map((x) => x.id)).toEqual([r.id]);
  });

  it("refuses a check-back day in the past", () => {
    const s = withVisit();
    const r = postHelp(s, GUARDIAN, { kind: "ride", note: "", date: day(s, 1), time: "09:00", audience: [FAMILY] })!;
    expect(hw.setWaiting(s, GUARDIAN, r.id, "Pharmacy", day(s, -1))).toBe(false);
    expect(hw.setWaiting(s, GUARDIAN, r.id, "Pharmacy", "soon")).toBe(false);
  });

  it("with no day, asks only the owner Still waiting? after 7 days; yes asks again 7 days later", () => {
    const { s, r } = waiting();
    later(s, 6);
    expect(hw.stillWaiting(s, GUARDIAN, r)).toBe(false);
    later(s, 1);
    expect(hw.stillWaiting(s, GUARDIAN, r)).toBe(true);
    expect(hw.stillWaiting(s, FAMILY, r)).toBe(false);
    expect(hw.stillWaiting(s, ELDER, r)).toBe(false);
    expect(hw.keepWaiting(s, FAMILY, r.id)).toBe(false);
    expect(hw.keepWaiting(s, GUARDIAN, r.id)).toBe(true);
    expect(hw.stillWaiting(s, GUARDIAN, r)).toBe(false);
    later(s, 7);
    expect(hw.stillWaiting(s, GUARDIAN, r)).toBe(true);
  });

  it("never asks Still waiting? when a check-back day is set", () => {
    const { s, r } = waiting((x) => day(x, 20));
    later(s, 10);
    expect(hw.stillWaiting(s, GUARDIAN, r)).toBe(false);
  });
});

/* ---------------- CC-565, CC-566 ---------------- */

describe("CC-565: quick add reads one line", () => {
  // Thursday, December 17, 2026.
  const TODAY = "2026-12-17";
  const PEOPLE: qa.QuickPerson[] = [{ id: GUARDIAN, name: "Guardian" }, { id: FAMILY, name: "Family member" }, { id: CAREGIVER, name: "Caregiver" }];
  const parse = (line: string) => qa.parseQuickAdd(line, TODAY, PEOPLE);

  it("fills the title, date, time and person", () => {
    expect(parse("Pick up prescription Tue 3pm @Caregiver")).toEqual({ title: "Pick up prescription", date: "2026-12-22", time: "15:00", who: CAREGIVER, kind: "other" });
    expect(parse("Pick up groceries tomorrow 9am @Family member")).toEqual({ title: "Pick up groceries", date: "2026-12-18", time: "09:00", who: FAMILY, kind: "groceries" });
    expect(parse("@guardian ride to the library on Saturday at 10:30am")).toMatchObject({ title: "ride to the library", date: "2026-12-19", time: "10:30", who: GUARDIAN, kind: "ride" });
  });

  it("reads today, a weekday that is today, dates and 24-hour times", () => {
    expect(parse("Call the plumber today 16:45")).toMatchObject({ title: "Call the plumber", date: TODAY, time: "16:45", kind: "phone" });
    expect(parse("Visit Thu noon")).toMatchObject({ date: TODAY, time: "12:00", kind: "visit" });
    expect(parse("Bring flowers 12/24 at 2:30 pm")).toMatchObject({ title: "Bring flowers", date: "2026-12-24", time: "14:30" });
    expect(parse("Bring flowers Jan 3")).toMatchObject({ title: "Bring flowers", date: "2027-01-03" });
    expect(parse("Water the plants 2/30")).toMatchObject({ title: "Water the plants 2/30" });
  });

  it("fills only the title when there's no date or name", () => {
    expect(parse("Water the plants")).toEqual({ title: "Water the plants", kind: "other" });
    expect(parse("")).toEqual({ title: "" });
  });

  it("keeps an @name that matches no one as plain text", () => {
    expect(parse("Lunch with @Bob tomorrow")).toEqual({ title: "Lunch with @Bob", date: "2026-12-18", kind: "other" });
    expect(parse("Walk with @Family")).toMatchObject({ title: "Walk with", who: FAMILY, kind: "company" });
    expect(parse("Email someone@caregiver.example")).toMatchObject({ title: "Email someone@caregiver.example" });
    expect(parse("Lunch @Caregiver")).toMatchObject({ who: CAREGIVER });
    expect(qa.parseQuickAdd("Lunch @Caregiver", TODAY, [])).toMatchObject({ title: "Lunch @Caregiver" });
  });

  it("gives the next date for each weekday", () => {
    expect(qa.nextWeekday(TODAY, 4)).toBe(TODAY);
    expect(qa.nextWeekday(TODAY, 3)).toBe("2026-12-23");
    expect(qa.nextWeekday(TODAY, 0)).toBe("2026-12-20");
  });

  it("saves nothing: postHelp keeps a title and lets a titled task need no note", () => {
    const s = withVisit();
    const r = postHelp(s, GUARDIAN, { kind: "other", note: "", date: day(s, 1), time: "10:00", audience: [FAMILY], title: "  Pick up   the mail " })!;
    expect(r.title).toBe("Pick up the mail");
    expect(postHelp(s, GUARDIAN, { kind: "other", note: "", date: day(s, 1), time: "10:00", audience: [FAMILY] })).toBeNull();
    expect(read("src/data/quickAdd.ts")).not.toMatch(/from "\.\/store"|actions\.|audit\(/);
  });
});

describe("CC-566: quick add hints and member suggestions", () => {
  const PEOPLE: qa.QuickPerson[] = [{ id: GUARDIAN, name: "Guardian" }, { id: FAMILY, name: "Family member" }, { id: CAREGIVER, name: "Caregiver" }];
  it("hints with example words", () => {
    for (const w of qa.QUICK_HINT_WORDS) expect(qa.QUICK_HINT).toContain(w);
  });
  it("lists the members whose name starts with what's typed after @", () => {
    expect(qa.suggest("Pick up @", PEOPLE).map((p) => p.name)).toEqual(["Guardian", "Family member", "Caregiver"]);
    expect(qa.suggest("Pick up @ca", PEOPLE).map((p) => p.name)).toEqual(["Caregiver"]);
    expect(qa.suggest("Pick up @family m", PEOPLE).map((p) => p.name)).toEqual(["Family member"]);
    expect(qa.suggest("Pick up @zed", PEOPLE)).toEqual([]);
    expect(qa.suggest("Pick up groceries", PEOPLE)).toEqual([]);
    expect(qa.suggest("Pick up @Caregiver ", PEOPLE)).toEqual([]);
    expect(qa.suggest("mail@ca", PEOPLE)).toEqual([]);
  });
  it("puts the whole name in place of what was typed", () => {
    expect(qa.pickSuggestion("Pick up @ca", PEOPLE[2])).toBe("Pick up @Caregiver ");
    expect(qa.pickSuggestion("Pick up", PEOPLE[2])).toBe("Pick up");
  });
});

/* ---------------- CC-569, CC-570 ---------------- */

describe("CC-569, CC-570: add to home screen", () => {
  it("picks the steps from the browser, iPhone unless it's Android", () => {
    expect(hs.phoneKind("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari")).toBe("ios");
    expect(hs.phoneKind("Mozilla/5.0 (Linux; Android 15; Pixel) Chrome/140")).toBe("android");
    expect(hs.STEPS.ios[2]).toBe("Scroll down and tap Add to Home Screen.");
    expect(hs.STEPS.android).toHaveLength(5);
  });
  it("knows when it was opened from the home screen", () => {
    expect(hs.isStandalone(undefined)).toBe(false);
    expect(hs.isStandalone({ matchMedia: () => ({ matches: true }) })).toBe(true);
    expect(hs.isStandalone({ matchMedia: () => ({ matches: false }), navigator: { standalone: true } })).toBe(true);
    expect(hs.isStandalone({ matchMedia: () => { throw new Error("no"); }, navigator: {} })).toBe(false);
  });
  it("shows the card after the first sign-in on a phone, until Not now on this device", () => {
    const s = seed();
    expect(hs.firstSignIn(s, GUARDIAN)).toBe(false);
    s.audit.push({ id: "a1", at: clock(s).toISOString(), actorId: GUARDIAN, action: "signed in", resource: "Circle Care" });
    expect(hs.firstSignIn(s, GUARDIAN)).toBe(true);
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } };
    expect(hs.saidNotNow(store, GUARDIAN)).toBe(false);
    hs.sayNotNow(store, GUARDIAN);
    expect(hs.saidNotNow(store, GUARDIAN)).toBe(true);
    expect(hs.saidNotNow(store, ELDER)).toBe(false);
    expect(hs.showPrompt({ first: true, phone: true, standalone: false, notNow: false })).toBe(true);
    expect(hs.showPrompt({ first: true, phone: false, standalone: false, notNow: false })).toBe(false);
    expect(hs.showPrompt({ first: true, phone: true, standalone: true, notNow: false })).toBe(false);
    expect(hs.showPrompt({ first: true, phone: true, standalone: false, notNow: true })).toBe(false);
    s.audit.push({ id: "a2", at: clock(s).toISOString(), actorId: GUARDIAN, action: "signed in", resource: "Circle Care" });
    expect(hs.firstSignIn(s, GUARDIAN)).toBe(false);
  });
  it("keeps quiet when the device won't store anything", () => {
    const broken = { getItem: () => { throw new Error("private"); }, setItem: () => { throw new Error("private"); } };
    expect(hs.saidNotNow(broken, GUARDIAN)).toBe(false);
    expect(() => hs.sayNotNow(broken, GUARDIAN)).not.toThrow();
  });
});
