import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate, pushAlert } from "../data/store";
import { alertsFor, clock, todayOf } from "../data/selectors";
import * as cb from "../data/callRequests";
import * as pl from "../data/pillLook";
import * as rd from "../data/rides";
import * as gl from "../data/elderGlance";
import * as dg from "../data/digest";
import { minutesOfDay, toMin, ymd, addDays } from "../lib/time";
import { hashFromPath } from "../lib/hashFromPath";
import type { State } from "../data/types";

// Sprint 50 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const hours = (s: State, h: number) => { s.clockOffsetMin += h * 60; };
const later = (s: State, days: number) => ymd(addDays(clock(s), days));

/* ---------------- CC-457, CC-458: please call me ---------------- */

describe("CC-457: Elder asks someone to call", () => {
  it("AC1: sends one calm note to the person picked, nothing to anyone else", () => {
    const s = noon();
    const before = s.alerts.length;
    const r = cb.requestCall(s, ELDER, FAMILY)!;
    expect(r).toBeTruthy();
    const added = s.alerts.slice(before);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ to: ["family"], severity: "info", title: cb.CALL_NOTE_TITLE, detail: cb.CALL_NOTE_TEXT });
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "created" });
  });

  it("AC2: never sounds or reads like SOS", () => {
    const s = noon();
    cb.requestCall(s, ELDER, GUARDIAN);
    const note = s.alerts.find((a) => a.key?.startsWith("call-request-"))!;
    expect(note.severity).toBe("info");
    expect(`${note.title} ${note.detail}`).not.toMatch(/sos|emergency|urgent|alarm|help now/i);
  });

  it("AC3: asking the same person twice changes nothing; only Elder may ask, only people in the app", () => {
    const s = noon();
    const a = cb.requestCall(s, ELDER, CAREGIVER)!;
    const n = s.alerts.length;
    expect(cb.requestCall(s, ELDER, CAREGIVER)!.id).toBe(a.id);
    expect(s.alerts.length).toBe(n);
    expect(cb.requestCall(s, GUARDIAN, FAMILY)).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    expect(cb.requestCall(s, ELDER, ELDER)).toBeNull();
    expect(cb.callablePeople(s).map((m) => m.id)).not.toContain(ELDER);
  });

  it("AC4: in quiet hours the note waits like any other calm note", () => {
    const s = noon();
    const hhmm = (m: number) => `${String(Math.floor(((m + 1440) % 1440) / 60)).padStart(2, "0")}:${String(((m + 1440) % 1440) % 60).padStart(2, "0")}`;
    const now = minutesOfDay(clock(s));
    s.settings.quietHours = { on: true, start: hhmm(now - 30), end: hhmm(now + 60) };
    cb.requestCall(s, ELDER, GUARDIAN);
    const note = s.alerts.find((a) => a.key?.startsWith("call-request-"))!;
    expect(note.severity).toBe("info");
    expect(alertsFor(s, "guardian").some((a) => a.id === note.id && a.severity === "critical")).toBe(false);
  });
});

describe("CC-458: closing the loop on a call", () => {
  it("AC1: I called closes it, Elder sees Called back, and it's logged", () => {
    const s = noon();
    const r = cb.requestCall(s, ELDER, FAMILY)!;
    expect(cb.requestsFor(s, FAMILY).map((x) => x.id)).toEqual([r.id]);
    expect(cb.markCalled(s, FAMILY, r.id)).toBe(true);
    expect(cb.openRequests(s)).toHaveLength(0);
    expect(cb.elderCallLines(s)[0]).toMatchObject({ id: r.id, state: "called" });
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "updated" });
    expect(s.alerts.find((a) => a.key === `call-request-${r.id}`)!.read).toContain("family");
  });

  it("AC2: someone else can't mark it; Guardian can", () => {
    const s = noon();
    const r = cb.requestCall(s, ELDER, FAMILY)!;
    expect(cb.markCalled(s, CAREGIVER, r.id)).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(cb.requestsFor(s, GUARDIAN).map((x) => x.id)).toContain(r.id);
    expect(cb.markCalled(s, GUARDIAN, r.id)).toBe(true);
  });

  it("AC3: after 24 hours Elder is offered to ask someone else, and the request moves", () => {
    const s = noon();
    const r = cb.requestCall(s, ELDER, FAMILY)!;
    expect(cb.askSomeoneElse(s, ELDER, r.id, GUARDIAN)).toBeNull();
    hours(s, 25);
    expect(cb.elderCallLines(s)[0].state).toBe("stale");
    const next = cb.askSomeoneElse(s, ELDER, r.id, GUARDIAN)!;
    expect(next.to).toBe(GUARDIAN);
    expect(cb.elderCallLines(s).map((l) => l.id)).toEqual([next.id]);
  });
});

/* ---------------- CC-459, CC-460: what a pill looks like ---------------- */

describe("CC-459: recording what a pill looks like", () => {
  it("AC1: colour, shape and a marking of up to 20 characters, each optional, logged", () => {
    const s = noon();
    expect(pl.setLook(s, GUARDIAN, "med-metformin", { colour: "white", shape: "oval", marking: "  500   MG   and a lot more text here " })).toBe(true);
    const look = s.meds.find((m) => m.id === "med-metformin")!.look!;
    expect(look).toMatchObject({ colour: "white", shape: "oval", by: GUARDIAN });
    expect(look.marking!.length).toBeLessThanOrEqual(pl.MARKING_MAX);
    expect(look.marking!.startsWith("500 MG and")).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "updated" });
    expect(pl.setLook(s, GUARDIAN, "med-metformin", { shape: "capsule" })).toBe(true);
    expect(s.meds.find((m) => m.id === "med-metformin")!.look).toMatchObject({ shape: "capsule" });
    expect(s.meds.find((m) => m.id === "med-metformin")!.look!.colour).toBeUndefined();
  });

  it("AC2: the form says it's for recognition only", () => {
    expect(pl.LOOK_HINT).toBe("For recognition only, check the label.");
  });

  it("AC3: only someone who may see the medicine sees the look; Family can't record one", () => {
    const s = noon();
    const med = s.meds.find((m) => m.id === "med-lisinopril")!;
    expect(pl.lookFor(s, GUARDIAN, med)).toBeTruthy();
    expect(pl.setLook(s, FAMILY, "med-lisinopril", { colour: "red" })).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });

  it("clearing every field removes the look", () => {
    const s = noon();
    expect(pl.setLook(s, GUARDIAN, "med-lisinopril", {})).toBe(true);
    expect(s.meds.find((m) => m.id === "med-lisinopril")!.look).toBeUndefined();
    expect(lastAudit(s).action).toBe("removed");
  });
});

describe("CC-460: the words for the chip and Read aloud", () => {
  it("names colour, shape and marking; nothing when there's no look", () => {
    expect(pl.lookWords({ colour: "orange", shape: "round", marking: "L 10" })).toBe("orange round pill, marked L 10");
    expect(pl.lookWords({ shape: "capsule" })).toBe("capsule");
    expect(pl.lookWords({ marking: "M 5" })).toBe("a pill, marked M 5");
    expect(pl.lookWords(undefined)).toBe("");
    expect(pl.hasLook({})).toBe(false);
  });

  it("every swatch has a darker outline so a pale pill shows on a pale card", () => {
    for (const c of pl.COLOURS) expect(c.edge.toLowerCase()).not.toBe(c.fill.toLowerCase());
  });

  it("the demo's Lisinopril has a look; the others don't, so their reminder is unchanged", () => {
    const s = noon();
    expect(pl.hasLook(s.meds.find((m) => m.id === "med-lisinopril")!.look)).toBe(true);
    expect(s.meds.filter((m) => m.id !== "med-lisinopril").every((m) => !m.look)).toBe(true);
  });
});

/* ---------------- CC-461, CC-462: rides ---------------- */

const rideAppt = (s: State) => {
  const a = s.appointments.find((x) => x.status === "scheduled" && x.date > todayOf(s) && !x.ride && x.kind === "lab")!;
  rd.setRideNeeded(s, GUARDIAN, a.id, true);
  return a;
};

describe("CC-461: I'll drive", () => {
  it("AC1: I'll drive puts the driver's role on it and marks it covered", () => {
    const s = noon();
    const a = rideAppt(s);
    expect(rd.claimRide(s, FAMILY, a.id)).toBe(true);
    const v = rd.ridesFor(s, GUARDIAN).find((x) => x.id === a.id)!;
    expect(v).toMatchObject({ covered: true, driver: "Family member" });
    expect(rd.RIDE_COVERED).toBe("Ride covered");
    expect(rd.claimRide(s, CAREGIVER, a.id)).toBe(false);
  });

  it("AC2: Can't make it puts it back to Ride needed and tells Guardian once", () => {
    const s = noon();
    const a = rideAppt(s);
    rd.claimRide(s, FAMILY, a.id);
    const before = s.alerts.length;
    expect(rd.releaseRide(s, FAMILY, a.id)).toBe(true);
    expect(a.ride).toMatchObject({ needed: true });
    expect(a.ride!.by).toBeUndefined();
    const told = s.alerts.slice(before).filter((x) => x.to.includes("guardian"));
    expect(told).toHaveLength(1);
    expect(told[0].severity).toBe("info");
    expect(rd.releaseRide(s, FAMILY, a.id)).toBe(false);
  });

  it("AC3: others see the time and place only, not what the visit is", () => {
    const s = noon();
    const a = rideAppt(s);
    const fam = rd.ridesFor(s, FAMILY).find((x) => x.id === a.id)!;
    expect(fam.title).toBeUndefined();
    expect(fam).toMatchObject({ date: a.date, time: a.time, location: a.location });
    expect(rd.ridesFor(s, GUARDIAN).find((x) => x.id === a.id)!.title).toBe(a.title);
    expect(rd.ridesFor(s, ELDER).find((x) => x.id === a.id)!.title).toBe(a.title);
  });

  it("only Elder and Guardian say a ride is needed; Elder never drives", () => {
    const s = noon();
    const a = s.appointments.find((x) => x.status === "scheduled" && x.date > todayOf(s) && !x.ride)!;
    expect(rd.setRideNeeded(s, FAMILY, a.id, true)).toBe(false);
    expect(rd.setRideNeeded(s, ELDER, a.id, true)).toBe(true);
    expect(rd.claimRide(s, ELDER, a.id)).toBe(false);
  });
});

describe("CC-462: nobody has said they'll drive", () => {
  it("AC1: two days ahead, Guardian gets one calm note; once only", () => {
    const s = noon();
    const a = s.appointments.find((x) => x.status === "scheduled" && x.date === later(s, 2))!;
    rd.setRideNeeded(s, GUARDIAN, a.id, true);
    evaluate(s);
    evaluate(s);
    const notes = s.alerts.filter((x) => x.key === `ride-uncovered-${a.id}`);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ to: ["guardian"], severity: "info", title: rd.NOTICE_TITLE });
    expect(`${notes[0].title} ${notes[0].detail}`).not.toMatch(/\$|cost|pay|insur/i);
  });

  it("AC2: a covered ride sends no note", () => {
    const s = noon();
    const a = s.appointments.find((x) => x.status === "scheduled" && x.date === later(s, 2))!;
    rd.setRideNeeded(s, GUARDIAN, a.id, true);
    rd.claimRide(s, CAREGIVER, a.id);
    evaluate(s);
    expect(s.alerts.some((x) => x.key === `ride-uncovered-${a.id}`)).toBe(false);
  });

  it("the demo's cholesterol panel needs a ride, too far ahead for a note", () => {
    const s = noon();
    const a = s.appointments.find((x) => x.title === "Cholesterol panel")!;
    expect(a.ride).toEqual({ needed: true });
    expect(s.alerts.some((x) => x.key === `ride-uncovered-${a.id}`)).toBe(false);
  });
});

/* ---------------- CC-463, CC-471: Elder's home at a glance ---------------- */

describe("CC-463: the day in words", () => {
  it("names the part of the day", () => {
    expect(gl.partOfDay(8 * 60)).toBe("morning");
    expect(gl.partOfDay(13 * 60)).toBe("afternoon");
    expect(gl.partOfDay(18 * 60)).toBe("evening");
    expect(gl.partOfDay(23 * 60)).toBe("night");
    expect(gl.partOfDay(2 * 60)).toBe("night");
  });

  it("reads like Sunday afternoon, December 13, in Elder's time zone", () => {
    const s = noon();
    s.members.find((m) => m.id === ELDER)!.timeZone = "America/Los_Angeles";
    const w = gl.elderClockWords(s, new Date("2026-12-13T22:00:00Z"));
    expect(w.text).toBe("Sunday afternoon, December 13");
    s.members.find((m) => m.id === ELDER)!.timeZone = "America/New_York";
    expect(gl.elderClockWords(s, new Date("2026-12-13T22:00:00Z")).text).toBe("Sunday evening, December 13");
  });
});

describe("CC-471: when the next visit is", () => {
  it("says who and how many days, and skips cancelled ones; nothing when none is planned", () => {
    const s = noon();
    s.familyVisits = [];
    expect(gl.nextVisit(s)).toBeNull();
    const d3 = later(s, 3);
    const weekday = new Date(`${d3}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
    s.familyVisits = [
      { id: "fv-gone", by: GUARDIAN, date: later(s, 1), start: "10:00", end: "11:00", at: clock(s).toISOString(), removedAt: clock(s).toISOString() },
      { id: "fv-1", by: FAMILY, date: d3, start: "14:00", end: "16:00", at: clock(s).toISOString() },
    ];
    expect(gl.nextVisit(s)!.text).toBe(`Family member visits in 3 days, ${weekday}`);
    s.familyVisits.push({ id: "fv-2", by: GUARDIAN, date: later(s, 1), start: "09:00", end: "10:00", at: clock(s).toISOString() });
    expect(gl.nextVisit(s)!.text).toBe("Legal guardian visits tomorrow");
  });
});

/* ---------------- CC-446: waiting for my summary ---------------- */

describe("CC-446: what is waiting for my summary", () => {
  it("AC1: newest first under 'Waiting for your 6 PM summary'; no heading for Right away", () => {
    const s = noon();
    expect(dg.waitingHeading(s, "guardian")).toBeNull();
    s.settings.quietHours.on = false;
    dg.setCadence(s, GUARDIAN, "daily");
    pushAlert(s, { key: "w1", to: ["guardian"], severity: "info", title: "Task done", detail: "Walk" });
    hours(s, 0.1);
    pushAlert(s, { key: "w2", to: ["guardian"], severity: "info", title: "Task done", detail: "Lunch" });
    expect(dg.waitingNewest(s, "guardian").map((a) => a.key)).toEqual(["w2", "w1"]);
    expect(dg.waitingHeading(s, "guardian")).toBe("Waiting for your 6 PM summary");
  });

  it("AC2: Read now takes it out of the summary, so it isn't repeated", () => {
    const s = noon();
    s.settings.quietHours.on = false;
    dg.setCadence(s, GUARDIAN, "daily");
    pushAlert(s, { key: "w1", to: ["guardian"], severity: "info", title: "Task done", detail: "Walk" });
    const a = dg.waitingFor(s, "guardian")[0];
    expect(dg.readEarly(s, GUARDIAN, a.id)).toBe(true);
    expect(dg.waitingFor(s, "guardian")).toHaveLength(0);
    expect(a.read).toContain("guardian");
    expect(dg.readEarly(s, GUARDIAN, a.id)).toBe(false);
  });

  it("AC3: urgent alerts never wait", () => {
    const s = noon();
    dg.setCadence(s, GUARDIAN, "daily");
    pushAlert(s, { key: "sos-x", to: ["guardian"], severity: "critical", title: "SOS", detail: "" });
    expect(dg.waitingFor(s, "guardian").some((a) => a.key === "sos-x")).toBe(false);
  });
});

/* ---------------- CC-467, CC-469: the website ---------------- */

describe("CC-467: a typed address shows the right page", () => {
  it("moves the path behind the #, keeps the search, and leaves / and hash links alone", () => {
    expect(hashFromPath("/", "", "")).toBeNull();
    expect(hashFromPath("/index.html", "", "")).toBeNull();
    expect(hashFromPath("/", "", "#/features")).toBeNull();
    expect(hashFromPath("/features", "", "")).toBe("/#/features");
    expect(hashFromPath("/no-such-page/", "?a=1", "")).toBe("/#/no-such-page?a=1");
  });
});

describe("CC-469: What's new", () => {
  it("is built from docs/wiki/whats-new.md, newest first, 3 to 5 plain lines a sprint", async () => {
    // @ts-expect-error a plain .mjs build script with no types
    const wn = await import("../../scripts/whats-new.mjs");
    const built = wn.build();
    expect(read("src/data/whats-new.json")).toBe(built);
    const entries = JSON.parse(built) as { sprint: number; notes: string[] }[];
    expect(entries[0].sprint).toBeGreaterThanOrEqual(50); // Sprint 51 and later go on top
    expect(entries.map((e) => e.sprint)).toEqual([...entries.map((e) => e.sprint)].sort((a, b) => b - a));
    for (const e of entries) {
      expect(e.notes.length).toBeGreaterThanOrEqual(3);
      expect(e.notes.length).toBeLessThanOrEqual(5);
    }
  });

  it("stops the build for a person's name or a claim", async () => {
    // @ts-expect-error a plain .mjs build script with no types
    const wn = await import("../../scripts/whats-new.mjs");
    const bad = wn.parse("## Sprint 9 · Jan 1, 2027\n- Grace's reminders are louder.\n- Now HIPAA compliant.\n- Plans from $5.");
    const found = wn.problems(bad) as string[];
    for (const line of ["Grace", "HIPAA", "$5"]) expect(found.some((p) => p.includes(line)), line).toBe(true);
  });
});
