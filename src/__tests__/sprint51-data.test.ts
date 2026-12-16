import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, tasksFor } from "../data/selectors";
import * as cm from "../data/calmMotion";
import * as rm from "../data/reachMe";
import * as rv from "../data/revisions";
import * as bt from "../data/bulkTasks";
import * as cl from "../data/checklists";
import { editChat, takeBack } from "../data/circleMessages";
import { minutesOfDay, toMin, ymd } from "../lib/time";
import type { State } from "../data/types";

// Sprint 51 data rules, on the clearly labelled dummy profiles only. Pinned to noon.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
/** The demo seeds today's log up to the real time, so the day is reset to how it reads at noon: tasks before 11:30 done. */
const atNoon = (s: State) => {
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  const today = ymd(clock(s));
  s.taskLogs = s.taskLogs.filter((l) => l.date !== today || toMin(s.tasks.find((t) => t.id === l.taskId)?.time ?? "00:00") <= toMin("11:30"));
  evaluate(s);
  return s;
};
const noon = () => atNoon(seed());
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
/** A task still open at noon today, whatever day the demo lands on. */
const openToday = (s: State) => tasksFor(s).filter((t) => !t.done).map((t) => t.task);

/* ---------------- CC-497, CC-498: calm motion ---------------- */

describe("CC-497: Full, Calm or Off for each person", () => {
  it("offers three picks with plain words", () => {
    expect(cm.MOTION_PICKS.map((p) => p.label)).toEqual(["Full", "Calm", "Off"]);
    for (const p of cm.MOTION_PICKS) expect(p.hint.length).toBeGreaterThan(10);
  });

  it("saves my own pick, logs it and never sets it for someone else", () => {
    const s = noon();
    expect(cm.setMotion(s, FAMILY, "off")).toBe(true);
    expect(s.members.find((m) => m.id === FAMILY)!.motion).toBe("off");
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "updated" });
    expect(s.members.find((m) => m.id === ELDER)!.motion).toBeUndefined();
    expect(cm.setMotion(s, FAMILY, "loud" as never)).toBe(false);
  });

  it("is Full by default and the CSS follows the pick on the page root", () => {
    expect(cm.effectiveMotion({ motion: undefined }, false)).toEqual({ motion: "full", from: "default" });
    expect(cm.effectiveMotion({ motion: "off" }, false)).toEqual({ motion: "off", from: "pick" });
    const css = read("src/components/calm-motion.css");
    expect(css).toMatch(/html\[data-calm="calm"\]/);
    expect(css).toMatch(/html\[data-calm="off"\][^{]*\{[^}]*animation: none !important/);
  });
});

describe("CC-498: the device's reduce-motion setting", () => {
  it("starts in Calm when the device asks, with a one-time note, and my pick wins", () => {
    expect(cm.effectiveMotion({ motion: undefined }, true)).toEqual({ motion: "calm", from: "device" });
    expect(cm.showMotionNote({ motion: undefined, motionNoteSeen: false }, true)).toBe(true);
    expect(cm.showMotionNote({ motion: undefined, motionNoteSeen: true }, true)).toBe(false);
    expect(cm.showMotionNote({ motion: undefined }, false)).toBe(false);
    expect(cm.effectiveMotion({ motion: "full" }, true)).toEqual({ motion: "full", from: "pick" });
  });

  it("lets a person who picks Full get it even when the device reduces motion", () => {
    expect(read("src/styles.css")).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*html:not\(\[data-calm="full"\]\)/);
  });
});

/* ---------------- CC-499, CC-500: best way to reach me ---------------- */

describe("CC-499: my best way and hours", () => {
  it("checks the way and the hours", () => {
    expect(rm.reachProblem({ way: "fax" as never, from: "09:00", until: "17:00" })).toBe("Pick chat, call or text.");
    expect(rm.reachProblem({ way: "text", from: "9", until: "17:00" })).toBe("Pick a start and an end time.");
    expect(rm.reachProblem({ way: "text", from: "09:00", until: "09:00" })).toMatch(/different/);
    expect(rm.reachProblem({ way: "call", from: "09:00", until: "18:00" })).toBeNull();
  });

  it("keeps only the three fields, and only I can clear it", () => {
    const s = noon();
    expect(rm.setReach(s, CAREGIVER, { way: "text", from: "09:00", until: "18:00", phone: "555" } as never)).toBe(true);
    const r = s.members.find((m) => m.id === CAREGIVER)!.reach!;
    expect(Object.keys(r).sort()).toEqual(["at", "from", "until", "way"]);
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "updated" });
    expect(rm.clearReach(s, FAMILY)).toBe(false);
    expect(rm.clearReach(s, CAREGIVER)).toBe(true);
    expect(s.members.find((m) => m.id === CAREGIVER)!.reach).toBeUndefined();
  });
});

describe("CC-500: the line on a circle card", () => {
  it("says the way and hours to active members and nothing when none is set", () => {
    const s = noon();
    expect(rm.reachLine(s, GUARDIAN, CAREGIVER)).toBeNull();
    rm.setReach(s, CAREGIVER, { way: "text", from: "09:00", until: "18:00" });
    expect(rm.reachLine(s, GUARDIAN, CAREGIVER)).toMatch(/^Best: text, \d{1,2}(:\d\d)? (AM|PM) to \d{1,2}(:\d\d)? (AM|PM)$/);
    expect(rm.reachLabel(s, GUARDIAN, CAREGIVER)).toMatch(/^Best way to reach Caregiver: text, .*, your time$/);
    expect(rm.reachLine(s, "m-nobody", CAREGIVER)).toBeNull();
  });
});

/* ---------------- CC-433, CC-477: history of changes ---------------- */

describe("CC-433: notes and tasks keep a history", () => {
  it("records who changed a note and which field, newest first", () => {
    const s = noon();
    const note = s.notes.find((n) => n.by === GUARDIAN)!;
    expect(rv.editNote(s, GUARDIAN, note.id, { text: "Eye appointment moved to Friday at 10 AM." })).toBe(true);
    expect(rv.editNote(s, GUARDIAN, note.id, { text: "Eye appointment moved to Friday at 11 AM." })).toBe(true);
    const h = rv.historyFor(s, GUARDIAN, "note", note.id);
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ by: GUARDIAN, fields: ["text"] });
    expect(rv.fieldsLine(h[0])).toBe("Words");
    expect(rv.editNote(s, GUARDIAN, note.id, { text: "   " })).toBe(false);
  });

  it("lets only the writer or Guardian change a note", () => {
    const s = noon();
    const note = s.notes.find((n) => n.by === GUARDIAN)!;
    expect(rv.editNote(s, FAMILY, note.id, { text: "Changed by someone else" })).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
  });

  it("changes a care task and names the fields", () => {
    const s = noon();
    expect(rv.editTask(s, GUARDIAN, "t-lunch", { time: "13:00", title: "Lunch with soup" })).toBe(true);
    const [r] = rv.historyFor(s, GUARDIAN, "task", "t-lunch");
    expect(rv.fieldsLine(r)).toBe("Name, Time");
    expect(rv.editTask(s, GUARDIAN, "t-lunch", { time: "25:00" })).toBe(false);
    expect(rv.editTask(s, FAMILY, "t-lunch", { title: "No" })).toBe(false);
  });

  it("keeps at most 50 for one item", () => {
    const s = noon();
    for (let i = 0; i < 55; i++) rv.editTask(s, GUARDIAN, "t-lunch", { title: `Lunch ${i}` });
    expect(rv.historyFor(s, GUARDIAN, "task", "t-lunch")).toHaveLength(rv.HISTORY_MAX);
  });
});

describe("CC-477: chat edits", () => {
  it("shows Guardian who edited, when and the earlier words, and no one else", () => {
    const s = noon();
    // Only the sender can edit, within 5 minutes of sending (CC-251), so the message is a minute old here.
    s.chat.messages.find((m) => m.id === "msg-1")!.at = new Date(clock(s).getTime() - 60_000).toISOString();
    expect(editChat(s, FAMILY, "msg-1", "Found the photos from the beach. Adding them tonight.")).toBe(true);
    const h = rv.historyFor(s, GUARDIAN, "chat", "msg-1");
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ by: FAMILY, fields: ["text"], after: { text: "Found the photos from the beach. Adding them tonight." } });
    expect(h[0].before.text).toContain("Ocean Beach");
    // PO decision, Dec 15 2026: Guardian only. The sender, Elder and the audit log don't get the earlier words.
    expect(rv.historyFor(s, FAMILY, "chat", "msg-1")).toEqual([]);
    expect(rv.historyFor(s, ELDER, "chat", "msg-1")).toEqual([]);
    expect(JSON.stringify(s.audit)).not.toContain("Ocean Beach");
  });

  it("clears the kept words when the message is taken back", () => {
    const s = noon();
    s.chat.messages.find((m) => m.id === "msg-1")!.at = new Date(clock(s).getTime() - 60_000).toISOString();
    expect(editChat(s, FAMILY, "msg-1", "Found the photos. Adding them tonight.")).toBe(true);
    expect(takeBack(s, FAMILY, "msg-1")).toBe(true);
    expect(JSON.stringify(s)).not.toContain("Ocean Beach");
    expect(JSON.stringify(s)).not.toContain("Adding them tonight");
    expect(rv.historyFor(s, GUARDIAN, "chat", "msg-1")[0]).toMatchObject({ by: FAMILY, before: {}, after: {} });
  });
});

/* ---------------- CC-451: several done at once ---------------- */

describe("CC-451: mark several done", () => {
  it("closes each ticked task with one batch, and Undo takes back exactly that batch", () => {
    const s = noon();
    const open = openToday(s).filter((t) => !bt.bulkBlock(s, GUARDIAN, t));
    expect(open.length).toBeGreaterThanOrEqual(2);
    const before = s.taskLogs.length;
    const r = bt.markManyDone(s, GUARDIAN, open.slice(0, 2).map((t) => t.id))!;
    expect(r.count).toBe(2);
    expect(s.taskLogs.slice(before).every((l) => l.batch === r.batch)).toBe(true);
    expect(bt.undoBatch(s, FAMILY, r.batch)).toBe(false);
    expect(bt.undoBatch(s, GUARDIAN, r.batch)).toBe(true);
    expect(s.taskLogs).toHaveLength(before);
  });

  it("says why a task can't be ticked", () => {
    const s = noon();
    const done = tasksFor(s).find((t) => t.done);
    if (done) expect(bt.bulkBlock(s, GUARDIAN, done.task)).toBe("Already done today");
    // Family member can change tasks (policy.ts) until Elder pauses sharing.
    expect(bt.bulkBlock(s, FAMILY, openToday(s)[0])).toBeNull();
    s.settings.sharingPaused = true;
    expect(bt.bulkBlock(s, FAMILY, openToday(s)[0])).toBe("You can't mark tasks done");
  });

  it("stops Undo after 10 seconds", () => {
    const s = noon();
    const open = openToday(s).filter((t) => !bt.bulkBlock(s, GUARDIAN, t));
    const r = bt.markManyDone(s, GUARDIAN, [open[0].id])!;
    s.clockOffsetMin += 1;
    expect(bt.undoBatch(s, GUARDIAN, r.batch)).toBe(false);
  });
});

/* ---------------- CC-493, CC-494: checklists ---------------- */

describe("CC-493: shared checklists", () => {
  it("Guardian and caregivers write them, family can't", () => {
    const s = noon();
    expect(cl.canWriteChecklists(s, GUARDIAN)).toBe(true);
    expect(cl.canWriteChecklists(s, FAMILY)).toBe(false);
    expect(cl.saveChecklist(s, FAMILY, { name: "Bath", items: ["Towel"] })).toBeNull();
  });

  it("keeps 20 steps at most, drops blanks and says so", () => {
    const steps = Array.from({ length: 24 }, (_, i) => `Step ${i + 1}`);
    expect(cl.cleanItems([" a ", "", "b"]).items).toEqual(["a", "b"]);
    const r = cl.cleanItems(steps);
    expect(r.items).toHaveLength(cl.MAX_ITEMS);
    expect(r.trimmed).toBe(true);
    expect(cl.TOO_MANY).toMatch(/20/);
  });

  it("deletes with Undo for whoever deleted it", () => {
    const s = noon();
    const { id } = cl.saveChecklist(s, GUARDIAN, { name: "Shower", items: ["Warm the room", "Towel ready"] })!;
    expect(cl.deleteChecklist(s, GUARDIAN, id)).toBe(true);
    expect(cl.activeChecklists(s).some((c) => c.id === id)).toBe(false);
    expect(cl.restoreChecklist(s, CAREGIVER, id)).toBe(false);
    expect(cl.restoreChecklist(s, GUARDIAN, id)).toBe(true);
    expect(cl.activeChecklists(s).some((c) => c.id === id)).toBe(true);
  });
});

describe("CC-494: a checklist on a task", () => {
  it("copies the steps, counts progress and holds several done until every step is ticked", () => {
    const s = noon();
    const task = openToday(s).find((t) => !bt.bulkBlock(s, GUARDIAN, t))!;
    const { id } = cl.saveChecklist(s, GUARDIAN, { name: "Lunch", items: ["Wash hands", "Set the table"] })!;
    expect(cl.addChecklistToTask(s, GUARDIAN, task.id, id)).toBe(true);
    const t = s.tasks.find((x) => x.id === task.id)!;
    expect(cl.checklistProgress(t)).toMatchObject({ done: 0, total: 2, label: "0 of 2 done", all: false });
    expect(bt.bulkBlock(s, GUARDIAN, t)).toBe("Checklist 0 of 2 done");
    for (const item of t.checklist!.items) cl.tickItem(s, GUARDIAN, t.id, item.id, true);
    expect(cl.checklistProgress(t)).toMatchObject({ label: "2 of 2 done", all: true });
    expect(bt.bulkBlock(s, GUARDIAN, t)).toBeNull();
    // Changing the saved checklist later leaves the task's copy alone.
    cl.saveChecklist(s, GUARDIAN, { id, name: "Lunch", items: ["Something else"] });
    expect(t.checklist!.items.map((x) => x.text)).toEqual(["Wash hands", "Set the table"]);
  });
});

/* ---------------- CC-453: release facts ---------------- */

describe("CC-453: the build counts its own checks", () => {
  it("counts tests and screens from the files, with no claim words", async () => {
    // @ts-expect-error a plain .mjs build script with no types
    const bf = await import("../../scripts/build-facts.mjs");
    const f = bf.facts();
    expect(f.checks).toBeGreaterThan(1000);
    expect(f.screens).toBeGreaterThan(100);
    expect(f.sprint).toBeGreaterThanOrEqual(51);
    expect(Number.isNaN(Date.parse(f.builtAt))).toBe(false);
    expect(read("package.json")).toMatch(/node scripts\/build-facts\.mjs/);
    expect(read(".gitignore")).toMatch(/public\/build-facts\.json/);
  });
});
