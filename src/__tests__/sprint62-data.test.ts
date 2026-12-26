// Sprint 62: the rules behind "Want a reminder for this?" (CC-577), the Ask about reminders switch (CC-578), today's
// hand-off on one printed page (CC-579, CC-580) and the homepage's "See it" links (CC-574). Dummy profiles only.
// tests/e2e/sprint62.py checks the screens in a browser.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seed, GUARDIAN, FAMILY, CAREGIVER, ELDER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import type { Medication, State } from "../data/types";
import * as rem from "../data/itemReminders";
import * as hp from "../data/handoffPrint";
import { setAlertLevel } from "../data/alertLevels";
import { isSeeKey, rememberSee, rememberOpen, SEE_TARGETS, seePath, takeOpen } from "../lib/itemLink";

const at = (time = "12:00", prep?: (s: State) => void) => {
  const s = seed();
  prep?.(s);
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const newMed = (s: State, id = "med-new-demo"): Medication => {
  const m: Medication = { ...structuredClone(s.meds[0]), id, name: "Dummy medicine", times: ["18:00"] };
  delete m.reminderAsk;
  s.meds.push(m);
  return m;
};
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
/** Caregiver hasn't checked in today. The demo checks her in when it is built after her shift starts, by the real
 * clock, so a test that needs her off shift says so instead of depending on the time and day it runs (Sprint 63). */
const offShift = (s: State) => { for (const v of s.visits) if (v.caregiverId === CAREGIVER && v.date === todayOf(s)) delete v.checkIn; };

describe("CC-577: who is asked, once per new item", () => {
  it("asks only the roles that can add each kind, and never Elder", () => {
    const s = at();
    const med = newMed(s);
    expect(rem.canAsk(s, GUARDIAN, "med", med.id)).toBe(true);
    expect(rem.canAsk(s, ELDER, "med", med.id)).toBe(false);
    // Family and caregivers can only suggest a medicine change, so they aren't asked about one.
    expect(rem.canAsk(s, FAMILY, "med", med.id)).toBe(false);
    expect(rem.canAsk(s, CAREGIVER, "med", med.id)).toBe(false);
    // Help board tasks: only Guardian posts them, and only the person who posted one is asked.
    expect(rem.canAsk(s, GUARDIAN, "help", "help-ride")).toBe(true);
    expect(rem.canAsk(s, FAMILY, "help", "help-ride")).toBe(false);
    // Visits: whoever planned it (family or Guardian), not anyone else.
    expect(rem.canAsk(s, FAMILY, "visit", "visit-family")).toBe(true);
    expect(rem.canAsk(s, GUARDIAN, "visit", "visit-family")).toBe(false);
    expect(rem.canAsk(s, GUARDIAN, "visit", "visit-guardian")).toBe(true);
    expect(rem.canAsk(s, CAREGIVER, "visit", "visit-family")).toBe(false);
    expect(rem.canAsk(s, GUARDIAN, "visit", "no-such-visit")).toBe(false);
  });

  it("Not now changes nothing else, and the card never comes back for that item", () => {
    const s = at();
    const med = newMed(s);
    const before = JSON.stringify({ ...s, meds: s.meds.map((m) => ({ ...m, reminderAsk: undefined })) });
    expect(rem.declineReminder(s, GUARDIAN, "med", med.id)).toBe(true);
    expect(med.reminderAsk).toBe("declined");
    expect(rem.canAsk(s, GUARDIAN, "med", med.id)).toBe(false);
    expect(s.itemReminders ?? []).toEqual([]);
    expect(JSON.stringify({ ...s, meds: s.meds.map((m) => ({ ...m, reminderAsk: undefined })) })).toBe(before);
    // A second answer does nothing.
    expect(rem.declineReminder(s, GUARDIAN, "med", med.id)).toBe(false);
    expect(rem.setItemReminder(s, GUARDIAN, "med", med.id)).toBeNull();
  });

  it("Yes sets one reminder with the person's usual alert style and quiet hours, audited without the item's name", () => {
    const s = at();
    const med = newMed(s);
    setAlertLevel(s, GUARDIAN, "balanced");
    const r = rem.setItemReminder(s, GUARDIAN, "med", med.id)!;
    expect(r).toMatchObject({ kind: "med", itemId: med.id, by: GUARDIAN, style: "balanced", quiet: s.settings.quietHours });
    expect(r.quiet).not.toBe(s.settings.quietHours);
    expect(med.reminderAsk).toBe("set");
    expect(rem.remindersOf(s, GUARDIAN)).toEqual([r]);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created", resource: "a reminder for a medicine (Balanced)" });
    expect(lastAudit(s).resource).not.toContain("Dummy medicine");
    expect(rem.canAsk(s, GUARDIAN, "med", med.id)).toBe(false);
  });

  it("refuses someone who can't be asked, and writes the refusal to the log", () => {
    const s = at();
    const med = newMed(s);
    expect(rem.setItemReminder(s, FAMILY, "med", med.id)).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    expect(med.reminderAsk).toBeUndefined();
  });

  it("uses each person's own usual style: Guardian's alert level, anyone else's update choice", () => {
    const s = at();
    setAlertLevel(s, GUARDIAN, "every");
    expect(rem.styleFor(s, GUARDIAN)).toBe("every");
    s.members.find((m) => m.id === FAMILY)!.updatesCadence = "few";
    expect(rem.styleFor(s, FAMILY)).toBe("balanced");
    s.members.find((m) => m.id === FAMILY)!.updatesCadence = "daily";
    expect(rem.styleFor(s, FAMILY)).toBe("calm");
    delete s.members.find((m) => m.id === FAMILY)!.updatesCadence;
    expect(rem.styleFor(s, FAMILY)).toBe("calm");
    s.settings.quietHours = { on: true, start: "21:00", end: "07:00" };
    expect(rem.styleLine(s, FAMILY)).toMatch(/^Calm alerts, quiet from 9:00\sPM to 7:00\sAM\. You can change these in your settings\.$/);
  });

  it("the reminder arrives as an ordinary alert, an hour before, once a day, with no task or visit name", () => {
    const s = at("08:00");
    const ride = s.help!.find((r) => r.id === "help-ride")!;
    ride.date = todayOf(s);
    ride.time = "10:00";
    rem.setItemReminder(s, GUARDIAN, "help", ride.id);
    const count = () => s.alerts.filter((a) => a.key?.startsWith("rem-")).length;
    rem.runItemReminders(s);
    expect(count()).toBe(0);
    s.clockOffsetMin += 60; // 9:00, an hour before
    rem.runItemReminders(s);
    rem.runItemReminders(s);
    expect(count()).toBe(1);
    const a = s.alerts.find((x) => x.key?.startsWith("rem-"))!;
    expect(a).toMatchObject({ to: ["guardian"], severity: "info", title: "Reminder from Circle Care", detail: "You asked for a reminder about a Help board task." });
    expect(`${a.title} ${a.detail}`).not.toContain(ride.title ?? "Ride");
  });
});

describe("CC-578: the Ask about reminders switch", () => {
  it("off: new items save with no question; back on: the question returns for the next new item", () => {
    const s = at();
    expect(rem.asksReminders(s, GUARDIAN)).toBe(true);
    expect(rem.setAskReminders(s, GUARDIAN, false)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "updated", resource: "their settings (Ask about reminders: off)" });
    const first = newMed(s, "med-new-1");
    expect(rem.canAsk(s, GUARDIAN, "med", first.id)).toBe(false);
    rem.setAskReminders(s, GUARDIAN, true);
    expect(lastAudit(s).resource).toBe("their settings (Ask about reminders: on)");
    expect(s.members.find((m) => m.id === GUARDIAN)!.askReminders).toBeUndefined();
    const next = newMed(s, "med-new-2");
    expect(rem.canAsk(s, GUARDIAN, "med", next.id)).toBe(true);
  });

  it("is each person's own: turning it off for family doesn't change Guardian's", () => {
    const s = at();
    rem.setAskReminders(s, FAMILY, false);
    expect(rem.asksReminders(s, FAMILY)).toBe(false);
    expect(rem.asksReminders(s, GUARDIAN)).toBe(true);
    expect(rem.canAsk(s, FAMILY, "visit", "visit-family")).toBe(false);
  });
});

describe("CC-579, CC-580: today's hand-off, printed", () => {
  it("is for the people who read hand-offs, never Elder", () => {
    const s = at();
    expect(hp.handoffSheet(s, ELDER)).toBeNull();
    for (const id of [GUARDIAN, FAMILY, CAREGIVER]) expect(hp.handoffSheet(s, id), id).not.toBeNull();
  });

  it("carries the date, Demo data, who is next, the open tasks and what to know, in that order", () => {
    const s = at();
    const sh = hp.handoffSheet(s, GUARDIAN)!;
    expect(sh.date).toBe(todayOf(s));
    const lines = hp.sheetLines(sh);
    expect(lines.slice(0, 4)).toEqual([hp.PRINT_TITLE, sh.dateLabel, hp.DEMO_DATA, "Who is next"]);
    expect(lines.indexOf("Open tasks")).toBeLessThan(lines.indexOf("What to know"));
    expect(lines[4]).toBe(sh.next);
  });

  // Until Sprint 66 this looked only at the day the tests ran and didn't expect the family's Sunday shift, so it failed every
  // Saturday. Each day of the demo week is now pinned, with the one answer that is right for it at noon.
  it.each([
    ["Monday", 21, "Not covered yet, today from 5:00 PM to 8:00 PM"],
    ["Tuesday", 22, "Caregiver, tomorrow from 8:00 AM to 2:00 PM"],
    ["Wednesday", 23, "Not covered yet, today from 5:00 PM to 8:00 PM"],
    ["Thursday", 24, "Caregiver, tomorrow from 8:00 AM to 2:00 PM"],
    ["Friday", 25, "Not covered yet, today from 5:00 PM to 8:00 PM"],
    ["Saturday", 26, "Family member, tomorrow from 10:00 AM to 4:00 PM"],
    ["Sunday", 27, "Caregiver, tomorrow from 8:00 AM to 2:00 PM"],
  ])("names who is next on a %s", (day, date, next) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 11, date, 12, 0));
      const sh = hp.handoffSheet(at(), GUARDIAN)!;
      expect(sh.dateLabel).toMatch(new RegExp(`^${day}`));
      expect(sh.next).toBe(next);
    } finally { vi.useRealTimers(); }
  });

  it("follows Elder's sharing: a member she hides appointments from sees only Appointment and the time", () => {
    const s = at("08:00", (x) => { x.settings.stopShared = { ...(x.settings.stopShared ?? {}), [FAMILY]: ["appointments"] }; });
    const appt = s.appointments.find((a) => a.date === todayOf(s) && a.status === "scheduled")!;
    expect(appt).toBeDefined();
    const fam = hp.handoffSheet(s, FAMILY)!;
    const gua = hp.handoffSheet(s, GUARDIAN)!;
    expect(fam.know.some((l) => l.startsWith(`${hp.MASKED_APPT}, `))).toBe(true);
    expect(fam.know.join(" ")).not.toContain(appt.title);
    expect(gua.know.some((l) => l.startsWith(`${appt.title}, `))).toBe(true);
  });

  it("leaves out Elder's private visits for everyone, and today's tasks for a caregiver who isn't on shift", () => {
    const s = at("08:00", offShift);
    const appt = s.appointments.find((a) => a.date === todayOf(s) && a.status === "scheduled")!;
    appt.elderPrivate = true;
    for (const id of [GUARDIAN, FAMILY, CAREGIVER]) {
      const know = hp.handoffSheet(s, id)!.know.join(" ");
      expect(know, id).not.toContain(appt.title);
      expect(know, id).not.toMatch(/^Appointment,/);
    }
    const cg = hp.handoffSheet(s, CAREGIVER)!;
    expect(cg.tasks).toBeNull();
    expect(hp.sheetLines(cg)).toContain(hp.NOT_SHARED_TASKS);
  });

  it("logs who printed and when, with nothing from the page, and refuses Elder", () => {
    const s = at();
    expect(hp.recordPrint(s, FAMILY)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "exported", resource: "today's hand-off (printed)" });
    const sh = hp.handoffSheet(s, FAMILY)!;
    for (const line of [...(sh.tasks ?? []), ...sh.know, sh.next]) expect(lastAudit(s).resource).not.toContain(line);
    expect(hp.recordPrint(s, ELDER)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "denied" });
  });
});

describe("CC-574: See it signs in as the right dummy person, then opens the screen", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("knows only its three screens", () => {
    expect(Object.keys(SEE_TARGETS)).toEqual(["setup", "sharing", "ring"]);
    expect(seePath("ring")).toBe("/app/see/ring");
    expect(isSeeKey("setup")).toBe(true);
    expect(isSeeKey("toString")).toBe(false);
    expect(isSeeKey("../app")).toBe(false);
  });

  it("goes on to the screen after sign-in, only for the person it was meant for", () => {
    rememberSee("sharing", 1000);
    expect(takeOpen("elder", 2000)).toBe("/app/elder/privacy");
    rememberSee("setup", 1000);
    expect(takeOpen("elder", 2000)).toBeNull();
    rememberSee("setup", 1000);
    expect(takeOpen("guardian", 2000)).toBe("/app/guardian?see=setup");
    // Kept 30 minutes, as a shared link is.
    rememberSee("ring", 1000);
    expect(takeOpen("guardian", 1000 + 31 * 60_000)).toBeNull();
    // A shared item link still works as before.
    rememberOpen("/app/open/task/help-ride", 1000);
    expect(takeOpen("family", 2000)).toBe("/app/family/item/task/help-ride");
  });
});
