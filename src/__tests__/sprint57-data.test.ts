// Sprint 57 data rules, on the clearly labelled dummy profiles only: everyday aids (CC-505, CC-506), where papers are
// kept (CC-528, CC-529), past recaps (CC-526, CC-527), examples on empty screens (CC-536) and "Is this for me?" (CC-534,
// CC-535). Pinned to noon, Pacific wall time as the app keeps it.
import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import { can } from "../data/policy";
import * as daily from "../data/dailyAids";
import * as papers from "../data/papers";
import * as past from "../data/pastRecaps";
import { questionsFor } from "../data/visitQuestions";
import { quietNow, releaseCalmNotes } from "../data/calmAlerts";
import { EXAMPLES, EXAMPLE_TAG } from "../data/examples";
import { FOR_ME, WEEK_STORIES, DEMO_LABEL, demoLink, isDemoRole, matchRole } from "../data/forMe";
import type { State } from "../data/types";

const at = (s: State, time: string) => {
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const noon = () => at(seed(), "12:00");
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const aidNotes = (s: State) => s.alerts.filter((a) => a.key?.includes("aid-"));

describe("CC-505: everyday aids and where they're kept", () => {
  it("an aid added by anyone in the circle lists for the circle", () => {
    const s = noon();
    const a = daily.addAid(s, FAMILY, { name: "Spare glasses", where: "Kitchen windowsill" })!;
    expect(a).toBeTruthy();
    for (const id of [ELDER, GUARDIAN, FAMILY]) expect(daily.aidsFor(s, id).map((x) => x.id)).toContain(a.id);
  });
  it("a name and where it's kept are both needed, within their lengths", () => {
    expect(daily.aidProblem({ name: "", where: "Hall" })).toBeTruthy();
    expect(daily.aidProblem({ name: "Cane", where: " " })).toBeTruthy();
    expect(daily.aidProblem({ name: "x".repeat(daily.NAME_MAX + 1), where: "Hall" })).toBeTruthy();
    expect(daily.aidProblem({ name: "Cane", where: "Hall" })).toBeNull();
  });
  it("when Elder hides an aid, only Elder and Guardian see it", () => {
    const s = noon();
    const a = daily.addAid(s, GUARDIAN, { name: "Hearing aid batteries", where: "Hall drawer" })!;
    expect(daily.setAidHidden(s, ELDER, a.id, true)).toBe(true);
    expect(daily.aidsFor(s, ELDER).some((x) => x.id === a.id)).toBe(true);
    expect(daily.aidsFor(s, GUARDIAN).some((x) => x.id === a.id)).toBe(true);
    expect(daily.aidsFor(s, FAMILY).some((x) => x.id === a.id)).toBe(false);
    expect(daily.aidsFor(s, CAREGIVER).some((x) => x.id === a.id)).toBe(false);
  });
  it("only Elder can hide an aid, and a refusal is audited", () => {
    const s = noon();
    const a = daily.addAid(s, ELDER, { name: "Cane", where: "By the door" })!;
    expect(daily.setAidHidden(s, GUARDIAN, a.id, true)).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });
});

describe("CC-506: a reminder every N days", () => {
  const due = () => {
    const s = noon();
    const a = daily.addAid(s, GUARDIAN, { name: "Hearing aids", where: "Charging case" })!;
    expect(daily.setAidReminder(s, GUARDIAN, a.id, 7, FAMILY)).toBe(true);
    return { s, a };
  };
  it("sends one calm note on its day to the person picked, with where it's kept", () => {
    const { s, a } = due();
    evaluate(s); evaluate(s);
    const notes = aidNotes(s).filter((n) => n.key?.includes(a.id));
    expect(notes).toHaveLength(1);
    expect(notes[0].to).toEqual(["family"]);
    expect(notes[0].severity).toBe("info");
    expect(notes[0].detail).toBe(daily.reminderText(a));
  });
  it("Done sets the next reminder N days from today, and nothing more goes until then", () => {
    const { s, a } = due();
    evaluate(s);
    expect(daily.aidDone(s, FAMILY, a.id)).toBe(true);
    expect(s.dailyAids!.find((x) => x.id === a.id)!.nextOn).toBe(day(s, 7));
    const before = aidNotes(s).length;
    evaluate(s);
    expect(aidNotes(s).length).toBe(before);
  });
  it("waits in quiet hours and goes when they end", () => {
    const s = at(seed(), "23:00");
    expect(quietNow(s)).toBe(true);
    const a = daily.addAid(s, GUARDIAN, { name: "Glasses", where: "Bedside" })!;
    daily.setAidReminder(s, GUARDIAN, a.id, 3, FAMILY);
    evaluate(s);
    const note = aidNotes(s).find((n) => n.key?.includes(a.id))!;
    expect(note.held).toContain("family");
    at(s, "09:00");
    releaseCalmNotes(s);
    expect(aidNotes(s).find((n) => n.key?.includes(a.id))!.held ?? []).not.toContain("family");
  });
  it("only someone who can see the aid can get its reminder, and 0 turns it off", () => {
    const s = noon();
    const a = daily.addAid(s, ELDER, { name: "Cane", where: "Door" })!;
    daily.setAidHidden(s, ELDER, a.id, true);
    expect(daily.setAidReminder(s, ELDER, a.id, 7, FAMILY)).toBe(false);
    expect(daily.setAidReminder(s, ELDER, a.id, 7, GUARDIAN)).toBe(true);
    expect(daily.setAidReminder(s, ELDER, a.id, 0, "")).toBe(true);
    expect(s.dailyAids!.find((x) => x.id === a.id)!.remindEvery).toBeUndefined();
    expect(daily.setAidReminder(s, ELDER, a.id, daily.EVERY_MAX + 1, GUARDIAN)).toBe(false);
  });
});

describe("CC-528: where important papers are kept", () => {
  it("takes a paper type from a short list and where it's kept, with no upload", () => {
    expect(papers.PAPER_KINDS.length).toBeLessThanOrEqual(8);
    const s = noon();
    const p = papers.addPlace(s, ELDER, "id", "Grey folder, desk drawer")!;
    expect(p.kind).toBe("id");
    expect(Object.keys(p)).not.toContain("file");
  });
  it("a long number gets the note, and the form keeps only the place", () => {
    expect(papers.looksLikeNumber("Policy 1234 5678 9012")).toBe(true);
    expect(papers.looksLikeNumber("Second drawer, blue folder")).toBe(false);
    expect(papers.NUMBER_NOTE).toMatch(/don't store numbers/);
  });
  it("only Elder and Guardian write; the others read", () => {
    const s = noon();
    expect(papers.addPlace(s, FAMILY, "will", "Safe")).toBeNull();
    expect(can(s, FAMILY, "read", "papers")).toBe(true);
    expect(can(s, CAREGIVER, "write", "papers")).toBe(false);
  });
});

describe("CC-529: who sees where a paper is kept", () => {
  it("is Only Guardian by default", () => {
    const s = noon();
    const p = papers.addPlace(s, GUARDIAN, "poa", "Office safe")!;
    expect(p.audience).toBe("guardian");
    expect(papers.papersFor(s, FAMILY).some((x) => x.id === p.id)).toBe(false);
    expect(papers.papersFor(s, ELDER).some((x) => x.id === p.id)).toBe(true);
  });
  it("Whole circle shows it to everyone", () => {
    const s = noon();
    const p = papers.addPlace(s, GUARDIAN, "house", "Kitchen binder")!;
    papers.setAudience(s, GUARDIAN, p.id, "circle");
    for (const id of [FAMILY, CAREGIVER]) expect(papers.papersFor(s, id).some((x) => x.id === p.id)).toBe(true);
  });
  it("Elder's choice wins: once she picks, Guardian can't change it", () => {
    const s = noon();
    const p = papers.addPlace(s, GUARDIAN, "insurance", "Wallet")!;
    expect(papers.setAudience(s, ELDER, p.id, "circle")).toBe(true);
    expect(papers.setAudience(s, GUARDIAN, p.id, "guardian")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(s.papers!.find((x) => x.id === p.id)!.audience).toBe("circle");
  });
});

describe("CC-526: past evening recaps", () => {
  it("Guardian picks a day in the last 30 days and sees its recap", () => {
    const s = noon();
    expect(past.pickableDates(s)).toHaveLength(past.KEEP_DAYS + 1);
    const r = past.recapOn(s, GUARDIAN, day(s, -1));
    expect(r?.headline).toBeTruthy();
  });
  it("a day with nothing kept says No recap for this day", () => {
    const s = noon();
    expect(past.recapOn(s, GUARDIAN, day(s, -4))).toBeNull();
    expect(past.NONE).toBe("No recap for this day");
  });
  it("nobody else reads past recaps, and days past 30 aren't shown", () => {
    const s = noon();
    for (const id of [ELDER, FAMILY, CAREGIVER]) expect(past.recapOn(s, id, day(s, -1))).toBeNull();
    expect(past.recapOn(s, GUARDIAN, day(s, -31))).toBeNull();
  });
  it("follows today's sharing: when Elder stops sharing, her feeling is hidden on past days too", () => {
    const s = noon();
    expect(past.recapOn(s, GUARDIAN, day(s, -1))!.log).toBeTruthy();
    s.settings.dailyLog.shareWithGuardian = false;
    expect(past.recapOn(s, GUARDIAN, day(s, -1))!.log).toBeUndefined();
    expect(past.wellbeingHidden(s, day(s, -1))).toBe(true);
  });
  it("keeps tonight's recap once after 7 PM, and drops days older than 30", () => {
    const s = noon();
    s.recapHistory!.push({ date: day(s, -40), headline: "old", doses: { taken: 0, total: 0 }, tasks: { done: 0, total: 0 }, visits: 0 });
    at(s, "19:30");
    at(s, "20:00");
    expect(s.recapHistory!.filter((r) => r.date === todayOf(s))).toHaveLength(1);
    expect(s.recapHistory!.some((r) => r.date === day(s, -40))).toBe(false);
  });
});

describe("CC-527: Add to visit prep", () => {
  it("adds a link to the next appointment's list that only Elder and Guardian see", () => {
    const s = noon();
    const appt = past.visitFor(s, GUARDIAN);
    expect(appt).toBeTruthy();
    expect(past.addRecapToVisit(s, GUARDIAN, day(s, -1)).ok).toBe(true);
    const q = questionsFor(s, GUARDIAN, appt!.id).find((x) => x.recapDate === day(s, -1))!;
    expect(q.text).toBe(past.linkText(day(s, -1)));
    expect(q.hidden).toBe(true);
    expect(questionsFor(s, FAMILY, appt!.id).some((x) => x.recapDate)).toBe(false);
    expect(past.addRecapToVisit(s, GUARDIAN, day(s, -1)).already).toBe(true);
  });
  it("with no appointment coming up, nothing is added", () => {
    const s = noon();
    s.appointments = [];
    expect(past.visitFor(s, GUARDIAN)).toBeFalsy();
    expect(past.addRecapToVisit(s, GUARDIAN, day(s, -1))).toEqual({ ok: false, noVisit: true });
  });
});

describe("CC-536: examples on Guardian's empty screens", () => {
  it("each list has a purpose line and fixed examples, marked Example", () => {
    for (const k of ["tasks", "notes", "calendar", "contacts"] as const) {
      expect(EXAMPLES[k].purpose.length).toBeGreaterThan(10);
      expect(EXAMPLES[k].items.length).toBeGreaterThan(0);
    }
    expect(EXAMPLE_TAG).toBe("Example");
  });
});

describe("CC-534, CC-535: Is this for me? and a week with Circle Care", () => {
  it("asks three questions with three answers each", () => {
    expect(FOR_ME).toHaveLength(3);
    for (const q of FOR_ME) expect(q.answers).toHaveLength(3);
  });
  it("matches answers to a demo role", () => {
    expect(matchRole([0, 0, 0])).toBe("elder");
    expect(matchRole([1, 0, 1])).toBe("guardian");
    expect(matchRole([1, 1, 2])).toBe("family");
    expect(matchRole([2, 2, 2])).toBe("caregiver");
    expect(demoLink("guardian")).toBe("/app?role=guardian");
    expect(isDemoRole("guardian")).toBe(true);
    expect(isDemoRole("admin")).toBe(false);
  });
  it("three stories, one per role, labelled as dummy profile demos with role names only", () => {
    expect(WEEK_STORIES.map((w) => w.role)).toEqual(["elder", "guardian", "caregiver"]);
    expect(DEMO_LABEL).toBe("Dummy profile demo");
    for (const w of WEEK_STORIES) for (const d of w.days) expect(d.text).not.toMatch(/["“”★]|\b\d(\.\d)? stars?\b/);
  });
});
