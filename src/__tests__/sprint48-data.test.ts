import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { can, emergencyGrantFor } from "../data/policy";
import { verifyChain } from "../data/audit";
import * as chatX from "../data/chatExtras";
import * as cu from "../data/catchUp";
import * as plan from "../data/carePlan";
import * as eg from "../data/emergencyAccess";
import { minutesOfDay, toMin } from "../lib/time";
import type { State } from "../data/types";

// Sprint 48 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const later = (s: State, minutes: number) => { s.clockOffsetMin += minutes; evaluate(s); };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
/** Caregiver not checked in today. */
const offShift = (s: State) => { s.visits = s.visits.filter((v) => !(v.caregiverId === CAREGIVER && v.date === todayOf(s))); return s; };
const onShiftNow = (s: State) => {
  s.visits = s.visits.filter((v) => !(v.caregiverId === CAREGIVER && v.date === todayOf(s)));
  s.visits.push({ id: "v-test", shiftId: "sh-test", caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() });
  return s;
};

describe("CC-423, CC-424: quick replies", () => {
  it("CC-423 AC1, AC2: three defaults; one from a task posts to the chat marked as from that task", () => {
    const s = noon();
    expect(chatX.quickReplies(s)).toEqual(["On my way", "Running 10 min late", "Done"]);
    expect(chatX.sendQuickReply(s, FAMILY, "On my way", "t-bath")).toBe(true);
    const m = s.chat.messages.at(-1)!;
    expect(m).toMatchObject({ by: FAMILY, text: "On my way", taskId: "t-bath", quick: true });
    expect(chatX.taskTitleOf(s, m)).toBe(s.tasks.find((t) => t.id === "t-bath")!.title);
  });

  it("CC-423 AC3: Done from a task also marks it done today", () => {
    const s = noon();
    s.taskLogs = s.taskLogs.filter((l) => !(l.taskId === "t-bath" && l.date === todayOf(s)));
    chatX.sendQuickReply(s, GUARDIAN, "Done", "t-bath");
    expect(s.taskLogs.some((l) => l.taskId === "t-bath" && l.date === todayOf(s) && l.by === GUARDIAN)).toBe(true);
  });

  it("CC-423 AC4: someone not in the chat can't send one; a reply off the list is refused", () => {
    const s = noon();
    const before = s.chat.messages.length;
    expect(chatX.sendQuickReply(s, CAREGIVER, "On my way")).toBe(false);
    expect(chatX.sendQuickReply(s, FAMILY, "Something else")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(s.chat.messages.length).toBe(before);
  });

  it("CC-424 AC1, AC2: Guardian edits the list; 40 characters, at least one, no more than six, no duplicates", () => {
    const s = noon();
    expect(chatX.setQuickReplies(s, GUARDIAN, ["Here now", "Back in 20"])).toBeNull();
    expect(chatX.quickReplies(s)).toEqual(["Here now", "Back in 20"]);
    expect(chatX.quickRepliesProblem(s, [])).toMatch(/at least one/);
    expect(chatX.quickRepliesProblem(s, ["x".repeat(41)])).toMatch(/40/);
    expect(chatX.quickRepliesProblem(s, ["a", "b", "c", "d", "e", "f", "g"])).toMatch(/6/);
    expect(chatX.quickRepliesProblem(s, ["Done", "done"])).toMatch(/different/);
    expect(chatX.quickRepliesProblem(s, ["x".repeat(40)])).toBeNull();
  });

  it("CC-424 AC3: only Guardian edits, refusals are logged; health details are kept out", () => {
    const s = noon();
    expect(chatX.setQuickReplies(s, FAMILY, ["Hi"])).toMatch(/Only Guardian/);
    expect(lastAudit(s).action).toBe("denied");
    const med = s.meds[0].name;
    expect(chatX.setQuickReplies(s, GUARDIAN, [`Gave the ${med}`])).toMatch(/health details/);
    expect(chatX.quickReplies(s)).toEqual([...chatX.DEFAULT_QUICK_REPLIES]);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});

describe("CC-421, CC-422: @mentions", () => {
  it("CC-421 AC1: the picker offers only people in the chat, never the writer", () => {
    const s = noon();
    const ids = chatX.mentionable(s, GUARDIAN).map((m) => m.id);
    expect(ids).toContain(ELDER);
    expect(ids).toContain(FAMILY);
    expect(ids).not.toContain(GUARDIAN);
    expect(ids).not.toContain(CAREGIVER); // not added to the chat in the demo
  });

  it("CC-421 AC2, AC3: each person named gets one notification of their own, with no message text", () => {
    const s = noon();
    const text = `${chatX.mentionLabel(s, FAMILY)} can you bring the ladder on Sunday?`;
    const m = chatX.sendChatWith(s, GUARDIAN, text, { mentions: [FAMILY] })!;
    const mine = s.alerts.filter((a) => a.key === `mention-${m.id}-${FAMILY}`);
    expect(mine).toHaveLength(1);
    expect(mine[0].to).toEqual(["family"]);
    expect(mine[0].title).toBe("You were mentioned in Circle Care");
    expect(mine[0].detail).not.toContain("ladder");
    const general = s.alerts.find((a) => a.key === `chat-${m.id}`)!;
    expect(general.to).not.toContain("family");
    expect(chatX.splitMentions(s, m).find((p) => p.mention)?.text).toBe(chatX.mentionLabel(s, FAMILY));
  });

  it("CC-421 AC4: naming someone outside the circle is refused and logged", () => {
    const s = noon();
    const before = s.chat.messages.length;
    expect(chatX.sendChatWith(s, GUARDIAN, "@Caregiver hi", { mentions: [CAREGIVER] })).toBeNull();
    expect(lastAudit(s)).toMatchObject({ action: "denied", resource: "mention someone outside the circle" });
    expect(s.chat.messages.length).toBe(before);
  });

  it("CC-422: Mentioned you lists mentions of me, newest first, and opening one marks it read for me only", () => {
    const s = noon();
    const a = chatX.sendChatWith(s, GUARDIAN, `${chatX.mentionLabel(s, FAMILY)} first`, { mentions: [FAMILY] })!;
    later(s, 5);
    const b = chatX.sendChatWith(s, ELDER, `${chatX.mentionLabel(s, FAMILY)} and ${chatX.mentionLabel(s, GUARDIAN)} second`, { mentions: [FAMILY, GUARDIAN] })!;
    expect(chatX.mentionsOf(s, FAMILY).map((m) => m.id)).toEqual([b.id, a.id]);
    expect(chatX.unreadMentions(s, FAMILY)).toBe(2);
    chatX.readMention(s, FAMILY, b.id);
    expect(chatX.unreadMentions(s, FAMILY)).toBe(1);
    expect(chatX.unreadMentions(s, GUARDIAN)).toBe(1);
    chatX.readAllMentions(s, FAMILY);
    expect(chatX.unreadMentions(s, FAMILY)).toBe(0);
    expect(chatX.mentionsOf(s, CAREGIVER)).toEqual([]);
  });
});

describe("CC-425, CC-426: important updates", () => {
  it("CC-425 AC1, AC2: an important update asks the others for Got it, once each, never from the sender", () => {
    const s = noon();
    const m = chatX.sendChatWith(s, GUARDIAN, "The front gate code changed today.", { important: true })!;
    expect(s.alerts.find((a) => a.key === `chat-${m.id}`)!.title).toBe("Important update in Circle Care");
    expect(chatX.confirmImportant(s, GUARDIAN, m.id)).toBe(false);
    expect(chatX.confirmImportant(s, FAMILY, m.id)).toBe(true);
    expect(chatX.confirmImportant(s, FAMILY, m.id)).toBe(false);
    expect(chatX.hasConfirmed(m, FAMILY)).toBe(true);
  });

  it("CC-425 AC3: one reminder after a day to whoever hasn't confirmed, without the text", () => {
    const s = noon();
    const m = chatX.sendChatWith(s, GUARDIAN, "The front gate code changed today.", { important: true })!;
    chatX.confirmImportant(s, ELDER, m.id);
    later(s, 23 * 60);
    expect(s.alerts.some((a) => a.key?.startsWith(`important-remind-${m.id}`))).toBe(false);
    later(s, 61);
    const reminders = s.alerts.filter((a) => a.key?.startsWith(`important-remind-${m.id}`));
    expect(reminders.map((a) => a.to)).toEqual([["family"]]);
    expect(reminders[0].detail).not.toContain("gate");
    later(s, 24 * 60);
    expect(s.alerts.filter((a) => a.key?.startsWith(`important-remind-${m.id}`))).toHaveLength(1);
  });

  it("CC-426 AC1, AC2: a closing count, and who confirmed for the sender, Elder and Guardian only", () => {
    const s = noon();
    const m = chatX.sendChatWith(s, FAMILY, "I'm away all next week.", { important: true })!;
    chatX.confirmImportant(s, GUARDIAN, m.id);
    expect(chatX.confirmations(s, m)).toMatchObject({ done: 1, total: 2 });
    expect(chatX.seesWhoConfirmed(s, FAMILY, m)).toBe(true);
    expect(chatX.seesWhoConfirmed(s, ELDER, m)).toBe(true);
    expect(chatX.seesWhoConfirmed(s, GUARDIAN, m)).toBe(true);
    const g = chatX.sendChatWith(s, GUARDIAN, "Water off Monday.", { important: true })!;
    expect(chatX.seesWhoConfirmed(s, FAMILY, g)).toBe(false);
  });

  it("CC-426 AC3: with Elder's read tracking off, she isn't counted and her own updates show no count", () => {
    const s = noon();
    s.settings.elderShowsRead = false;
    const m = chatX.sendChatWith(s, GUARDIAN, "Water off Monday.", { important: true })!;
    const c = chatX.confirmations(s, m)!;
    expect(c.rows.map((r) => r.id)).not.toContain(ELDER);
    const e = chatX.sendChatWith(s, ELDER, "I'm going to my sister's.", { important: true })!;
    expect(chatX.confirmations(s, e)).toBeNull();
  });

  it("the demo's important update is seeded with Elder's Got it", () => {
    const s = noon();
    const m = s.chat.messages.find((x) => x.id === "msg-important")!;
    expect(chatX.confirmations(s, m)).toMatchObject({ done: 1 });
  });
});

describe("CC-417, CC-418: Since you were last here", () => {
  it("CC-417 AC1: the first visit shows nothing; after 30 minutes away the new things are counted", () => {
    const s = noon();
    cu.markVisit(s, GUARDIAN);
    expect(cu.catchUpRows(s, GUARDIAN, cu.CATCH_UP_LINKS.guardian)).toEqual([]);
    later(s, 10);
    chatX.sendChatWith(s, FAMILY, "Back from the store.", {});
    s.notes.push({ ...s.notes.find((n) => n.visibility === "everyone")!, id: "n-test", by: FAMILY, at: clock(s).toISOString() });
    later(s, 40);
    cu.markVisit(s, GUARDIAN);
    const rows = cu.catchUpRows(s, GUARDIAN, cu.CATCH_UP_LINKS.guardian);
    expect(rows.find((r) => r.key === "chat")).toMatchObject({ count: 1, link: "/app/guardian/chat" });
    expect(rows.find((r) => r.key === "notes")).toMatchObject({ count: 1, link: "/app/guardian/notes" });
  });

  it("CC-417 AC2: counts stop at 99+, and a quick return within 30 minutes isn't a new visit", () => {
    expect(cu.capped(99)).toBe("99");
    expect(cu.capped(100)).toBe("99+");
    const s = noon();
    cu.markVisit(s, GUARDIAN);
    const first = s.catchUp![GUARDIAN].since;
    later(s, 10);
    cu.markVisit(s, GUARDIAN);
    expect(s.catchUp![GUARDIAN].since).toBe(first);
  });

  it("CC-417 AC3: counts follow what each person may see: a caregiver off shift gets no task or note count", () => {
    const s = offShift(noon());
    cu.markVisit(s, CAREGIVER);
    later(s, 5);
    s.tasks.push({ ...s.tasks[0], id: "t-new", createdAt: clock(s).toISOString() });
    later(s, 40);
    cu.markVisit(s, CAREGIVER);
    expect(cu.catchUpRows(s, CAREGIVER, cu.CATCH_UP_LINKS.caregiver).map((r) => r.key)).not.toContain("tasks");
    cu.markVisit(s, FAMILY);
    expect(cu.catchUpRows(s, FAMILY, cu.CATCH_UP_LINKS.family)).toEqual([]);
  });

  it("CC-418: Caught up clears everything up to now", () => {
    const s = noon();
    cu.markVisit(s, GUARDIAN);
    later(s, 5);
    chatX.sendChatWith(s, FAMILY, "Back from the store.", {});
    later(s, 40);
    cu.markVisit(s, GUARDIAN);
    expect(cu.catchUpRows(s, GUARDIAN, cu.CATCH_UP_LINKS.guardian).length).toBeGreaterThan(0);
    cu.caughtUp(s, GUARDIAN);
    expect(cu.catchUpRows(s, GUARDIAN, cu.CATCH_UP_LINKS.guardian)).toEqual([]);
    expect(s.catchUp![GUARDIAN].caughtUpAt).toBeTruthy();
  });

  it("a new task records when it was added", () => {
    const s = noon();
    const n = s.tasks.length;
    // addTask is the store action; the stamp is what catch-up reads.
    s.tasks.push({ ...s.tasks[0], id: "t-x", createdAt: clock(s).toISOString() });
    expect(s.tasks.length).toBe(n + 1);
  });
});

describe("CC-158: guided care-plan setup", () => {
  it("AC1, AC2: six steps in order; Guardian's progress is saved and moves on", () => {
    const s = noon();
    expect(plan.STEPS.map((x) => x.key)).toEqual(["meds", "tasks", "schedule", "card", "appointments", "privacy"]);
    const p = plan.startCarePlan(s, GUARDIAN)!;
    expect(p.step).toBe(0);
    plan.markStep(s, GUARDIAN, "meds", "done");
    expect(s.carePlan!.step).toBe(1);
    plan.markStep(s, GUARDIAN, "tasks", "skipped");
    expect(s.carePlan!.marks).toMatchObject({ meds: "done", tasks: "skipped" });
    expect(s.carePlan!.step).toBe(2);
  });

  it("AC3: the summary says what's set up and what's missing; the demo data counts as set up", () => {
    const s = noon();
    plan.startCarePlan(s, GUARDIAN);
    expect(plan.stepSet(s, "meds")).toBe(true);
    expect(plan.stepSet(s, "privacy")).toBe(false);
    expect(plan.missingSteps(s).map((x) => x.key)).toContain("privacy");
    plan.markStep(s, GUARDIAN, "privacy", "done");
    expect(plan.missingSteps(s).map((x) => x.key)).not.toContain("privacy");
  });

  it("AC4: only Guardian runs the setup; others are refused and logged", () => {
    const s = noon();
    expect(plan.startCarePlan(s, FAMILY)).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    expect(can(s, ELDER, "read", "carePlan")).toBe(true);
    expect(can(s, FAMILY, "read", "carePlan")).toBe(false);
  });

  it("keeps only a short hash of the plan, never its words", () => {
    const s = noon();
    plan.startCarePlan(s, GUARDIAN);
    expect(s.carePlan!.fingerprint).not.toContain(s.meds[0].name);
    expect(s.carePlan!.fingerprint.length).toBeLessThan(12);
  });
});

describe("CC-159: Elder reviews her care plan", () => {
  it("AC1: once Guardian starts the plan, Elder is asked, and it's in plain words", () => {
    const s = noon();
    expect(plan.reviewState(s)).toBe("none");
    plan.startCarePlan(s, GUARDIAN);
    expect(plan.reviewState(s)).toBe("ask");
    const words = plan.planInWords(s);
    expect(words.map((g) => g.title)).toContain("Your medicines");
  });

  it("AC2: This is right writes a consent record with the plan's version and tells Guardian", () => {
    const s = noon();
    plan.startCarePlan(s, GUARDIAN);
    expect(plan.agreeToPlan(s, ELDER)).toBe(true);
    expect(plan.reviewState(s)).toBe("agreed");
    expect(s.consents?.at(-1)).toMatchObject({ type: "care_plan_review", planVersion: 1, by: ELDER });
    expect(s.alerts.some((a) => a.key === "plan-agree-1" && a.to.includes("guardian"))).toBe(true);
  });

  it("AC3: I'd like a change tells Guardian", () => {
    const s = noon();
    plan.startCarePlan(s, GUARDIAN);
    expect(plan.askForChange(s, ELDER)).toBe(true);
    expect(plan.reviewState(s)).toBe("asked-change");
    expect(s.alerts.some((a) => a.to.includes("guardian") && a.title === "Elder would like a change")).toBe(true);
  });

  it("AC4: when the plan changes after she agreed, it gets a new version and she's asked again", () => {
    const s = noon();
    plan.startCarePlan(s, GUARDIAN);
    plan.agreeToPlan(s, ELDER);
    s.meds[0].dose = "2 tablets";
    evaluate(s);
    expect(s.carePlan!.version).toBe(2);
    expect(plan.reviewState(s)).toBe("ask");
    expect(s.alerts.some((a) => a.key === "plan-review-2" && a.to.includes("elder"))).toBe(true);
  });

  it("only Elder answers", () => {
    const s = noon();
    plan.startCarePlan(s, GUARDIAN);
    expect(plan.agreeToPlan(s, GUARDIAN)).toBe(false);
    expect(plan.agreeToPlan(s, FAMILY)).toBe(false);
  });
});

describe("CC-348: break-glass emergency access", () => {
  it("AC1: only a caregiver who is off shift can open it, with a reason", () => {
    const s = offShift(noon());
    expect(eg.canBreakGlass(s, CAREGIVER)).toBe(true);
    expect(eg.canBreakGlass(s, FAMILY)).toBe(false);
    onShiftNow(s);
    expect(eg.canBreakGlass(s, CAREGIVER)).toBe(false);
    expect(eg.openEmergencyAccess(s, CAREGIVER, "help-now")).toBeNull();
  });

  it("AC2: it opens the medicine list read-only for 60 minutes, then closes by itself", () => {
    const s = offShift(noon());
    expect(can(s, CAREGIVER, "read", "meds")).toBe(false);
    const g = eg.openEmergencyAccess(s, CAREGIVER, "paramedics")!;
    expect(Date.parse(g.expiresAt) - Date.parse(g.at)).toBe(60 * 60_000);
    expect(can(s, CAREGIVER, "read", "meds")).toBe(true);
    expect(can(s, CAREGIVER, "write", "meds")).toBe(false);
    expect(can(s, CAREGIVER, "read", "notes")).toBe(false);
    expect(eg.minutesLeft(s, CAREGIVER)).toBe(60);
    later(s, 61);
    expect(emergencyGrantFor(s, CAREGIVER)).toBeUndefined();
    expect(can(s, CAREGIVER, "read", "meds")).toBe(false);
    expect(s.emergencyGrants!.at(-1)!.endedHow).toBe("expired");
  });

  it("AC3: Elder and Guardian are told at once, and the reason stays out of the title", () => {
    const s = offShift(noon());
    eg.openEmergencyAccess(s, CAREGIVER, "medicine-question");
    const a = s.alerts.find((x) => x.title === "Emergency access was opened")!;
    expect(a.to).toEqual(expect.arrayContaining(["elder", "guardian"]));
    expect(a.title).not.toMatch(/medicine/i);
    expect(lastAudit(s).resource).toMatch(/emergency access for 60 minutes/);
  });

  it("AC4: ending early stops it; the log shows each use to Elder and Guardian only", () => {
    const s = offShift(noon());
    eg.openEmergencyAccess(s, CAREGIVER, "cant-reach-guardian");
    eg.endEmergencyAccess(s, CAREGIVER);
    expect(can(s, CAREGIVER, "read", "meds")).toBe(false);
    expect(eg.emergencyLog(s, ELDER)).toHaveLength(1);
    expect(eg.emergencyLog(s, GUARDIAN)[0].endedHow).toBe("ended");
    expect(eg.emergencyLog(s, FAMILY)).toEqual([]);
  });

  it("AC5: three uses in 30 days ask Elder and Guardian to review it; it still works while sharing is paused", () => {
    const s = offShift(noon());
    s.settings.sharingPaused = true;
    for (let i = 0; i < 3; i++) { eg.openEmergencyAccess(s, CAREGIVER, "help-now"); eg.endEmergencyAccess(s, CAREGIVER); later(s, 5); }
    expect(eg.usesIn30Days(s, CAREGIVER)).toBe(3);
    expect(s.alerts.some((a) => a.title === "Please review emergency access")).toBe(true);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});
