import type { CircleExit, Persona, State } from "./types";
import { audit, leaveChat, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, nameOf, personaOf } from "./selectors";
import { currentRound, liveJobs } from "./standingJobs";
import { endFeedFor } from "./calendarFeed";
import { dropNotesOf } from "./privateNotes"; // Sprint 61, CC-567
import { dropRestOf } from "./restCheck"; // Sprint 65, CC-593
import { dropFromFood } from "./foodNotes"; // Sprint 65, CC-587
import { dropFromMoves } from "./moveNotes"; // Sprint 65, CC-597
import { uid } from "../lib/time";

// Sprint 52: Leaving the circle (CC-437) and removing someone from it (CC-438).
// CC-437: a family member or caregiver can leave on their own, from their settings. They stop seeing Elder's care at
// once: their access ends, they leave the family chat and the escalation list, their calendar feed link stops
// (CC-389), and anything they had goes back: standing jobs they owned, rounds they were covering and help they'd
// claimed. Guardian gets one calm card that lists what came back, with a way to give each one to someone else.
// Elder and Guardian hear about it once. Elder sees who left and when in her circle, never why.
// CC-438: Guardian removes someone the same way. "Keep {name}" is the button in focus, so a stray Enter keeps them.
// What they owned goes to Guardian, who can pass it on.

export const LEAVE_TITLE = "Leave Elder's circle?";
export const LEAVE_BODY = "You'll stop seeing Elder's care right away. Anything you were doing goes back to the circle, and Guardian will find someone for it.";
export const STAY = "Stay in the circle";
export const LEAVE = "Leave the circle";
export const LEFT_DONE = "You've left the circle. Thank you for everything you did.";

/** Only family members and caregivers leave on their own. Elder and Guardian can't leave their own circle. */
export function canLeave(s: State, by: string) {
  const role = roleOf(s, by);
  return role === "family" || role === "pro";
}

/** What the person had, handed back. Jobs go to `owner` (Guardian on a removal) or to no one (on leaving). */
function handBack(s: State, id: string, owner?: string): CircleExit["items"] {
  const items: CircleExit["items"] = [];
  for (const j of liveJobs(s)) {
    if (j.ownerId === id) { j.ownerId = owner; items.push({ kind: "job", id: j.id }); }
    if (j.adoptAskedTo === id) j.adoptAskedTo = undefined;
    const r = currentRound(j);
    if (r?.coverBy === id) { r.coverBy = undefined; items.push({ kind: "round", id: j.id }); }
    if (r?.coverAskedTo?.includes(id)) r.coverAskedTo = r.coverAskedTo.filter((x) => x !== id);
  }
  for (const r of s.help ?? []) {
    if (r.audience.includes(id)) r.audience = r.audience.filter((x) => x !== id);
    if (r.status === "claimed" && r.claimedBy === id) {
      r.status = "open";
      r.claimedBy = undefined;
      r.claimedAt = undefined;
      r.askedDone = false;
      r.notYet = false;
      r.rev += 1;
      items.push({ kind: "help", id: r.id });
    }
  }
  return items;
}

/** Everything that ends when someone is no longer in the circle. */
function endAccess(s: State, id: string, by: string, how: CircleExit["how"]): CircleExit | null {
  const m = member(s, id);
  if (!m || m.role === "elder" || m.role === "guardian" || m.status === "revoked") return null;
  m.status = "revoked";
  s.settings.escalation = s.settings.escalation.filter((x) => x !== id);
  leaveChat(s, id);
  endFeedFor(s, id, by);
  // Sprint 61, CC-567 AC2: their private notes go with them.
  dropNotesOf(s, id);
  // Sprint 65: their rest check goes too (CC-593), and Elder's food and moving notes stop naming them.
  dropRestOf(s, id);
  dropFromFood(s, id);
  dropFromMoves(s, id);
  // Lists Elder made of who may see something no longer name them.
  const drop = (list?: string[]) => list?.filter((x) => x !== id);
  s.settings.vaccinesTo = drop(s.settings.vaccinesTo);
  s.settings.stayDetailsTo = drop(s.settings.stayDetailsTo);
  s.settings.keysTo = drop(s.settings.keysTo);
  const p = personaOf(id);
  if (p) s.signedIn[p as Persona] = false;
  const guardian = s.members.find((x) => x.role === "guardian" && x.status === "active")?.id;
  const exit: CircleExit = { id: uid("exit"), memberId: id, how, by, at: clock(s).toISOString(), items: handBack(s, id, how === "removed" ? guardian : undefined) };
  (s.exits ??= []).push(exit);
  return exit;
}

/** CC-437: leave the circle. Returns the record, or null when this person can't leave. */
export function leaveCircle(s: State, by: string): CircleExit | null {
  if (!canLeave(s, by)) { audit(s, by, "denied", "leave the circle"); return null; }
  const name = nameOf(s, by);
  const exit = endAccess(s, by, by, "left");
  if (!exit) return null;
  const back = exit.items.length ? ` ${exit.items.length === 1 ? "One thing" : `${exit.items.length} things`} they had came back to the circle.` : "";
  pushAlert(s, { key: `exit-g-${exit.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `${name} left the circle.${back}`, link: "/app/guardian" });
  pushAlert(s, { key: `exit-e-${exit.id}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `${name} left the circle.`, link: "/app/elder/circle-changes" });
  audit(s, by, "removed", "myself from the circle");
  return exit;
}

/** CC-438: Guardian (or Elder) removes someone. What they owned goes to Guardian. */
export function removeMember(s: State, by: string, id: string): CircleExit | null {
  if (!can(s, by, "revoke", "circle")) { audit(s, by, "denied", "remove someone from the circle"); return null; }
  const m = member(s, id);
  if (!m) return null;
  const exit = endAccess(s, id, by, "removed");
  if (!exit) return null;
  const toElder = roleOf(s, by) !== "elder";
  pushAlert(s, { key: `exit-${exit.id}`, to: [toElder ? "elder" : "guardian"], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} removed ${m.name} from the circle.`, link: toElder ? "/app/elder/circle-changes" : "/app/guardian/circle" });
  audit(s, by, "removed", `${m.name}'s access`);
  return exit;
}

/** CC-437: Guardian's calm card. Exits whose things came back and that Guardian hasn't closed yet. */
export function handBacks(s: State, viewer: string) {
  if (roleOf(s, viewer) !== "guardian") return [];
  return (s.exits ?? []).filter((e) => e.items.length && !e.seenAt);
}

export function closeHandBack(s: State, by: string, exitId: string) {
  const e = (s.exits ?? []).find((x) => x.id === exitId);
  if (!e || roleOf(s, by) !== "guardian") return false;
  e.seenAt = clock(s).toISOString();
  return true;
}

/** One line for each item that came back, with where to reassign it. */
export function itemLine(s: State, item: CircleExit["items"][number]): { text: string; link: string } {
  if (item.kind === "help") {
    const r = (s.help ?? []).find((x) => x.id === item.id);
    return { text: r ? `Help: ${r.title ?? r.kind}, open again` : "A help request, open again", link: "/app/guardian/help" };
  }
  const j = (s.standingJobs ?? []).find((x) => x.id === item.id);
  const title = j?.title ?? "A standing job";
  return item.kind === "job" ? { text: `${title}: ${j?.ownerId ? `now with ${nameOf(s, j.ownerId)}` : "needs an owner"}`, link: "/app/guardian/jobs" } : { text: `${title}: this round needs cover`, link: "/app/guardian/jobs" };
}

/** CC-437: who left or was removed, newest first, for Elder and Guardian. Who and when only. */
export function exitLog(s: State, viewer: string) {
  const role = roleOf(s, viewer);
  if (role !== "elder" && role !== "guardian") return [];
  return [...(s.exits ?? [])].reverse();
}
