import type { HelpRequest, State } from "./types";
import { audit } from "./store";
import { can } from "./policy";
import { todayOf } from "./selectors";
import { canSeeHelp, claimHelp, finishHelp, helpView, onBoard, releaseHelp, type ClaimResult } from "./help";
import { liveVisits, planEnd } from "./visits";
import { ROLE_NAME } from "./onCall";
import { fmtShortDay } from "../lib/time";

// Sprint 58: tasks to do while visiting (CC-543) and ticking them at check-in (CC-544). Dummy profiles only.
// CC-543: a visit I have (one I planned on the visit plan, or a "A visit" help request I claimed) lists the help board
// tasks open that same day under "While you're there". "Add to my visit" claims the task through the board's own claim
// path, so the first to claim it wins, it's audited, Guardian is told, and everyone sees it taken. A task someone else
// has shows "Taken by" and their role, with no button. With nothing open, a calm line says nothing else is needed.
// CC-544: from the visit's day, check-in lists the tasks I added to it; one Save marks the ticked ones done and puts
// the others back on the board, open and unassigned. Each task gets its own audit entry (finish or reopen).

export const NOTHING_ELSE = "Nothing else is needed that day. Enjoy the visit.";
export const WHILE_THERE = "While you're there";

export type MyVisit = { key: string; date: string; label: string };

/** CC-543: the visits I have from today to the end of the plan, soonest first. */
export function myVisits(s: State, me: string): MyVisit[] {
  const today = todayOf(s);
  const end = planEnd(s);
  const out: MyVisit[] = [];
  if (can(s, me, "read", "visits")) {
    for (const v of liveVisits(s)) if (v.by === me && v.date >= today && v.date <= end) out.push({ key: `fv:${v.id}`, date: v.date, label: `Your visit, ${fmtShortDay(v.date)}` });
  }
  for (const r of s.help ?? []) {
    if (r.kind === "visit" && r.status === "claimed" && r.claimedBy === me && r.date >= today && r.date <= end && canSeeHelp(s, me, r)) {
      out.push({ key: `hr:${r.id}`, date: r.date, label: `Visit you took, ${fmtShortDay(r.date)}` });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Whether a key is one of my visits. */
export const visitOf = (s: State, me: string, key: string) => myVisits(s, me).find((v) => v.key === key);

export type DayTask =
  | { kind: "open"; r: HelpRequest; title: string }
  | { kind: "mine"; r: HelpRequest; title: string }
  | { kind: "taken"; r: HelpRequest; title: string; byRole: string };

/** A task the board shows for that day that fits a visit: not a visit itself, a shift cover or Guardian's break. */
const fits = (r: HelpRequest) => r.kind !== "visit" && !r.shiftId && !r.breakWeekId && !r.taskId;

/** CC-543: the tasks on the board for my visit's day, as I may see them. */
export function dayTasks(s: State, me: string, visit: MyVisit): DayTask[] {
  return (s.help ?? [])
    .filter((r) => r.date === visit.date && fits(r) && onBoard(s, r) && r.status !== "done" && canSeeHelp(s, me, r))
    .map((r): DayTask => {
      const title = helpView(s, me, r).title;
      if (r.status === "claimed" && r.claimedBy === me) return { kind: "mine", r, title };
      if (r.status === "claimed") { const m = s.members.find((x) => x.id === r.claimedBy); return { kind: "taken", r, title, byRole: m ? ROLE_NAME[m.role] : "Someone" }; }
      return { kind: "open", r, title };
    })
    .sort((a, b) => a.r.time.localeCompare(b.r.time));
}

/** CC-543 AC4: whether nothing on that day is still open for me to add. */
export const nothingOpen = (tasks: DayTask[]) => !tasks.some((t) => t.kind === "open");

/** CC-543 AC2: add an open task to my visit through the board's claim path. The first claim wins. */
export function addToVisit(s: State, by: string, visitKey: string, helpId: string, seenRev: number): ClaimResult {
  const v = visitOf(s, by, visitKey);
  const r = (s.help ?? []).find((x) => x.id === helpId);
  if (!v || !r || r.date !== v.date || !fits(r)) { audit(s, by, "denied", "add a task to a visit"); return { ok: false }; }
  const res = claimHelp(s, by, helpId, seenRev);
  if (!res.ok) return res;
  r.withVisit = visitKey;
  audit(s, by, "updated", "a help request (added to their visit)");
  return res;
}

/** CC-544: the tasks I added to this visit and still have. */
export const bundled = (s: State, me: string, visitKey: string) =>
  (s.help ?? []).filter((r) => r.withVisit === visitKey && r.status === "claimed" && r.claimedBy === me);

/** CC-544: check-in opens on the visit's day. */
export const checkInOpen = (s: State, visit: MyVisit) => visit.date <= todayOf(s);

/** CC-544 AC1, AC2: one save. Ticked tasks are done; the rest go back to the board, open and unassigned. */
export function checkInVisit(s: State, by: string, visitKey: string, doneIds: string[]): { done: number; back: number } | null {
  const v = visitOf(s, by, visitKey);
  if (!v || !checkInOpen(s, v)) { audit(s, by, "denied", "check in a visit's tasks"); return null; }
  let done = 0, back = 0;
  for (const r of bundled(s, by, visitKey)) {
    if (doneIds.includes(r.id)) { if (finishHelp(s, by, r.id)) done += 1; }
    else if (releaseHelp(s, by, r.id)) { delete r.withVisit; back += 1; }
  }
  return { done, back };
}
