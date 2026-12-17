import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf, nameOf } from "../data/selectors";
import { minutesOfDay, toMin, ymd, addDays } from "../lib/time";
import * as notices from "../data/announcements";
import * as goals from "../data/weeklyGoal";
import * as prefs from "../data/memberPrefs";
import * as bulk from "../data/bulkTasks";
import { cancelChatNotices, pinnerRole, pinnedLine } from "../data/circleMessages";
import { lastAnswers } from "../data/visitCheckins";
import { clearDrafts, draftKey } from "../lib/drafts";
import type { CareTask, ChatMessage, State } from "../data/types";

// Sprint 53 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const noon = () => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const oneOff = (s: State, id: string, assignee: string, date = todayOf(s)): CareTask => {
  const t = { id, title: `Task ${id}`, icon: "check", time: "15:00", recurrence: "once", assignee, date } as CareTask;
  s.tasks.push(t);
  return t;
};

/* ---------------- CC-530, CC-531: announcements ---------------- */

describe("CC-530, CC-531: announcements", () => {
  it("lets Elder and Guardian post, and everyone in the circle read", () => {
    const s = noon();
    expect(notices.canPost(s, GUARDIAN)).toBe(true);
    expect(notices.canPost(s, ELDER)).toBe(true);
    expect(notices.canPost(s, FAMILY)).toBe(false);
    expect(notices.canPost(s, CAREGIVER)).toBe(false);
    const a = notices.postNotice(s, GUARDIAN, "  Holiday  visiting ", "Visits end at 7 PM this week.");
    expect(a?.title).toBe("Holiday visiting");
    expect(notices.postNotice(s, FAMILY, "Hi", "")).toBeNull();
    for (const who of [ELDER, FAMILY, CAREGIVER]) expect(notices.board(s, who).current.map((n) => n.id)).toContain(a!.id);
  });

  it("checks the title and length", () => {
    expect(notices.noticeProblem("", "x")).toMatch(/title/);
    expect(notices.noticeProblem("x".repeat(81), "")).toMatch(/80/);
    expect(notices.noticeProblem("Ok", "y".repeat(501))).toMatch(/500/);
    expect(notices.noticeProblem("Ok", "")).toBeNull();
  });

  it("only the author edits, pins or archives, and refusals are audited", () => {
    const s = noon();
    const a = notices.postNotice(s, GUARDIAN, "Dinner", "Sunday at 5")!;
    expect(notices.editNotice(s, ELDER, a.id, "Changed", "")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(notices.editNotice(s, GUARDIAN, a.id, "Dinner moved", "Sunday at 6")).toBe(true);
    expect(a.editedAt).toBeTruthy();
    expect(notices.pinNotice(s, GUARDIAN, a.id, true)).toBe(true);
    expect(notices.archiveNotice(s, GUARDIAN, a.id)).toBe(true);
    expect(a.pinnedAt).toBeUndefined();
    expect(notices.pinNotice(s, GUARDIAN, a.id, true)).toBe(false);
    expect(notices.board(s, FAMILY).past.map((n) => n.id)).toEqual([a.id]);
    expect(notices.archiveNotice(s, GUARDIAN, a.id, false)).toBe(true);
    expect(notices.board(s, FAMILY).current.map((n) => n.id)).toContain(a.id);
  });

  it("shows pinned notices first, then the newest", () => {
    const s = noon();
    const a = notices.postNotice(s, GUARDIAN, "First", "")!;
    s.clockOffsetMin += 5;
    const b = notices.postNotice(s, GUARDIAN, "Second", "")!;
    expect(notices.board(s, ELDER).current.map((n) => n.id).slice(0, 2)).toEqual([b.id, a.id]);
    notices.pinNotice(s, GUARDIAN, a.id, true);
    expect(notices.board(s, ELDER).current[0].id).toBe(a.id);
  });
});

/* ---------------- CC-519, CC-520: weekly goal ---------------- */

describe("CC-519, CC-520: Elder's weekly goal", () => {
  it("only Elder sets it, and hiding keeps it to her", () => {
    const s = noon();
    expect(goals.setGoal(s, GUARDIAN, "Walk")).toBe(false);
    expect(goals.setGoal(s, ELDER, "  Walk to the  mailbox ")).toBe(true);
    expect(goals.goalFor(s, FAMILY)?.text).toBe("Walk to the mailbox");
    expect(goals.hideGoal(s, ELDER, true)).toBe(true);
    expect(goals.goalFor(s, FAMILY)).toBeNull();
    expect(goals.goalFor(s, ELDER)?.hidden).toBe(true);
    expect(goals.cheerGoal(s, FAMILY)).toBe(false);
  });

  it("takes one cheer per person and sends Elder no alert", () => {
    const s = noon();
    goals.setGoal(s, ELDER, "Call an old friend");
    const alerts = s.alerts.length;
    expect(goals.cheerGoal(s, FAMILY)).toBe(true);
    expect(goals.cheerGoal(s, FAMILY)).toBe(false);
    expect(goals.cheerGoal(s, ELDER)).toBe(false);
    expect(goals.cheerGoal(s, GUARDIAN)).toBe(true);
    expect(goals.currentGoal(s)!.cheers.map((c) => c.by)).toEqual([FAMILY, GUARDIAN]);
    expect(s.alerts.length).toBe(alerts);
  });

  it("closes last week's goal only once its week is over", () => {
    const s = noon();
    goals.setGoal(s, ELDER, "Water the plants");
    const g = goals.currentGoal(s)!;
    expect(goals.closeGoal(s, ELDER, g.id, "done")).toBe(false);
    g.week = goals.mondayOf(day(s, -7));
    expect(goals.goalToClose(s)?.id).toBe(g.id);
    expect(goals.closeGoal(s, GUARDIAN, g.id, "done")).toBe(false);
    expect(goals.closeGoal(s, ELDER, g.id, "let-go")).toBe(true);
    expect(g.outcome).toBe("let-go");
    expect(goals.goalToClose(s)).toBeUndefined();
  });

  it("checks the goal's words", () => {
    expect(goals.goalProblem(" ")).toMatch(/Pick/);
    expect(goals.goalProblem("x".repeat(81))).toMatch(/80/);
    expect(goals.goalProblem("Sit outside")).toBeNull();
  });
});

/* ---------------- CC-511, CC-512: preferred name ---------------- */

describe("CC-511, CC-512: preferred name", () => {
  it("each person sets their own, and nameOf uses it", () => {
    const s = noon();
    expect(prefs.setPreferredName(s, FAMILY, "Sam <b>", "sam")).toBe(true);
    expect(nameOf(s, FAMILY)).toBe("Sam b");
    expect(s.members.find((m) => m.id === FAMILY)?.soundsLike).toBe("sam");
    expect(prefs.setPreferredName(s, FAMILY, "")).toBe(true);
    expect(nameOf(s, FAMILY)).toBe(s.members.find((m) => m.id === FAMILY)!.short);
  });

  it("refuses a hint without a name and names that are too long", () => {
    expect(prefs.nameProblem("", "sam")).toMatch(/name first/);
    expect(prefs.nameProblem("x".repeat(41), "")).toMatch(/40/);
    const s = noon();
    expect(prefs.setPreferredName(s, FAMILY, "x".repeat(41))).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });
});

/* ---------------- CC-435, CC-470, CC-464: settings ---------------- */

describe("CC-435, CC-470, CC-464: shortcuts, What's new and the day clock", () => {
  it("turns shortcuts off and on for one person", () => {
    const s = noon();
    expect(prefs.shortcutsOn(s, GUARDIAN)).toBe(true);
    prefs.setShortcuts(s, GUARDIAN, false);
    expect(prefs.shortcutsOn(s, GUARDIAN)).toBe(false);
    expect(prefs.shortcutsOn(s, FAMILY)).toBe(true);
    prefs.setShortcuts(s, GUARDIAN, true);
    expect(prefs.shortcutsOn(s, GUARDIAN)).toBe(true);
  });

  it("shows the What's new badge until it is opened", () => {
    const s = noon();
    expect(prefs.hasNew(s, FAMILY, 53)).toBe(true);
    prefs.markWhatsNewSeen(s, FAMILY, 53);
    expect(prefs.hasNew(s, FAMILY, 53)).toBe(false);
    expect(prefs.hasNew(s, FAMILY, 54)).toBe(true);
  });

  it("only Elder turns her day clock off", () => {
    const s = noon();
    expect(prefs.dayClockOn(s)).toBe(true);
    expect(prefs.setDayClock(s, GUARDIAN, false)).toBe(false);
    expect(prefs.setDayClock(s, ELDER, false)).toBe(true);
    expect(prefs.dayClockOn(s)).toBe(false);
  });
});

/* ---------------- CC-452: move or hand over several tasks ---------------- */

describe("CC-452: moving and handing over several tasks", () => {
  it("moves one-off tasks together and tells the owner", () => {
    const s = noon();
    oneOff(s, "t-a", CAREGIVER); oneOff(s, "t-b", CAREGIVER);
    const before = s.alerts.length;
    const r = bulk.moveMany(s, GUARDIAN, ["t-a", "t-b"], day(s, 2));
    expect(r).toEqual({ moved: 2, failed: [] });
    expect(s.tasks.filter((t) => t.id === "t-a" || t.id === "t-b").map((t) => t.date)).toEqual([day(s, 2), day(s, 2)]);
    expect(s.alerts.length).toBeGreaterThan(before);
    expect(s.alerts[s.alerts.length - 1].title).toBe("Update from Circle Care");
  });

  it("changes nothing when any one task can't move", () => {
    const s = noon();
    oneOff(s, "t-a", CAREGIVER);
    const daily = s.tasks.find((t) => t.recurrence === "daily")!;
    const r = bulk.moveMany(s, GUARDIAN, ["t-a", daily.id], day(s, 1));
    expect(r.moved).toBe(0);
    expect(r.failed.map((f) => f.taskId)).toEqual([daily.id]);
    expect(s.tasks.find((t) => t.id === "t-a")!.date).toBe(todayOf(s));
    expect(bulk.checkMove(s, GUARDIAN, ["t-a"], day(s, -1)).failed[0].why).toMatch(/today or a later/);
  });

  it("hands tasks over all or nothing, and only for people who can change tasks", () => {
    const s = noon();
    oneOff(s, "t-a", CAREGIVER); oneOff(s, "t-b", FAMILY);
    expect(bulk.handOverMany(s, "m-nobody", ["t-a"], FAMILY).failed[0].why).toMatch(/can't change/);
    const blocked = bulk.handOverMany(s, GUARDIAN, ["t-a", "t-b"], FAMILY);
    expect(blocked.handed).toBe(0);
    expect(blocked.failed[0].why).toMatch(/Already with/);
    expect(bulk.handOverMany(s, GUARDIAN, ["t-a"], FAMILY)).toEqual({ handed: 1, failed: [] });
    expect(s.tasks.find((t) => t.id === "t-a")!.assignee).toBe(FAMILY);
  });
});

/* ---------------- CC-475, CC-476, CC-478: pins and take-back ---------------- */

describe("CC-476, CC-478: who pinned, and taking back a message", () => {
  it("says which role pinned a note", () => {
    const s = noon();
    const m = { id: "x", by: ELDER, text: "Hi", at: clock(s).toISOString(), pinnedAt: clock(s).toISOString(), pinnedBy: GUARDIAN } as unknown as ChatMessage;
    expect(pinnerRole(s, m)).toMatch(/Guardian/);
    expect(pinnedLine(s, m)).toMatch(/^Pinned by Guardian on /);
  });

  it("drops unread notices for a message that was taken back", () => {
    const s = noon();
    s.alerts.push({ id: "al-1", key: "chat-m1", read: [], at: clock(s).toISOString() } as unknown as State["alerts"][number]);
    s.alerts.push({ id: "al-2", key: "chat-m1", read: [FAMILY], at: clock(s).toISOString() } as unknown as State["alerts"][number]);
    s.alerts.push({ id: "al-3", key: "chat-m2", read: [], at: clock(s).toISOString() } as unknown as State["alerts"][number]);
    expect(cancelChatNotices(s, "m1")).toBe(1);
    expect(s.alerts.map((a) => a.id)).toEqual(expect.arrayContaining(["al-2", "al-3"]));
    expect(s.alerts.some((a) => a.id === "al-1")).toBe(false);
  });
});

/* ---------------- CC-474: Same as last visit ---------------- */

describe("CC-474: Same as last visit", () => {
  it("brings back only this visitor's own choices, never notes", () => {
    const s = noon();
    s.visitCheckins = [
      { id: "c1", visitId: "v1", by: FAMILY, at: "2026-12-01T10:00:00Z", items: { meals: { status: "noticed", note: "Skipped lunch" }, mood: { status: "fine" } } },
      { id: "c2", visitId: "v2", by: CAREGIVER, at: "2026-12-02T10:00:00Z", items: { mail: { status: "fine" } } },
    ] as State["visitCheckins"];
    expect(lastAnswers(s, FAMILY)).toEqual({ meals: { status: "noticed" }, mood: { status: "fine" } });
    expect(lastAnswers(s, GUARDIAN)).toBeNull();
  });
});

/* ---------------- CC-466: drafts ---------------- */

const memory = new Map<string, string>();
const sessionStorage = {
  get length() { return memory.size; },
  key: (i: number) => [...memory.keys()][i] ?? null,
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
};

describe("CC-466: drafts kept in this tab", () => {
  beforeEach(() => { sessionStorage.clear(); vi.stubGlobal("window", { sessionStorage }); });
  afterEach(() => vi.unstubAllGlobals());
  it("clears every draft, or every draft but one person's", () => {
    sessionStorage.setItem(draftKey(FAMILY, "note"), "a");
    sessionStorage.setItem(draftKey(GUARDIAN, "note"), "b");
    sessionStorage.setItem("other", "c");
    clearDrafts(FAMILY);
    expect(sessionStorage.getItem(draftKey(FAMILY, "note"))).toBe("a");
    expect(sessionStorage.getItem(draftKey(GUARDIAN, "note"))).toBeNull();
    clearDrafts();
    expect(sessionStorage.getItem(draftKey(FAMILY, "note"))).toBeNull();
    expect(sessionStorage.getItem("other")).toBe("c");
  });
});
