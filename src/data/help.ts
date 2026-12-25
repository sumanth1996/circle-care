import type { State, HelpRequest, HelpKind, Persona } from "./types";
import { audit, pushAlert, allowed } from "./store";
import { can, canSeeSupplyNames } from "./policy";
import { clock, nameOf, personaOf, member, tasksFor, todayOf } from "./selectors";
import { at as atTime, addDays, fmtShortDay, fmtTime, hm, uid, ymd } from "../lib/time";
import { ELDER, GUARDIAN } from "./demo";
import { sendChat } from "./everydayActions";
// Sprint 41, CC-149: a shift a caregiver asks the circle to cover moves through the rota's own reassign().
import { reassign, shiftPeople, TYPE_LABEL } from "./rota";

// Sprint 16 "Help board" (CC-209, CC-210). Plain functions on the state, so the store, the tests and a
// future API share them. In production these run on the server: the revision check in claimHelp is the
// server deciding which of two claims came first.

export const HELP_NOTE_MAX = 280;
/** CC-209: Guardian is told when a request is still unclaimed this long before it's due. */
export const UNCLAIMED_NOTICE_H = 24;
/** CC-210: the person who has it is asked "Did this happen?" this long after its time. */
export const ASK_DONE_AFTER_MIN = 60;
/** CC-209: finished and cancelled requests leave the boards after 30 days. */
export const BOARD_DAYS = 30;

export const HELP_KINDS: { key: HelpKind; label: string }[] = [
  { key: "ride", label: "A ride" },
  { key: "groceries", label: "Groceries" },
  { key: "company", label: "Company" },
  { key: "visit", label: "A visit" },
  { key: "phone", label: "Help with my phone" },
  { key: "other", label: "Something else" },
];
const KIND_NOUN: Record<HelpKind, string> = { ride: "Ride", groceries: "Groceries", company: "Company", visit: "Visit", phone: "Phone help", other: "Help" };

/** CC-211: the choices on Elder's "I could use a hand" screen, as she'd say them. "Something else" is typed or dictated. */
export const ELDER_HELP_KINDS: { key: HelpKind; label: string }[] = [
  { key: "groceries", label: "Groceries" },
  { key: "ride", label: "A ride" },
  { key: "company", label: "Company" },
  { key: "phone", label: "Help with my phone" },
  { key: "other", label: "Something else" },
];

const dueOf = (r: HelpRequest) => atTime(r.date, r.anyTime ? "23:59" : r.time);
// CC-279: Guardian's break has an end time too: "Thu, Mar 26, 2:00 PM to 5:00 PM".
const when = (r: HelpRequest) => (r.anyTime ? fmtShortDay(r.date) : r.until ? `${fmtShortDay(r.date)}, ${fmtTime(r.time)} to ${fmtTime(r.until)}` : `${fmtShortDay(r.date)} at ${fmtTime(r.time)}`);
/** The safe name of a request, for alerts and the circle: never an appointment's reason, clinic or the free text.
 *  A Coming Home item (CC-213) goes by its item name, which has no reason for the hospital stay. */
export const helpLabel = (r: HelpRequest) => (r.title ? r.title : !r.appointmentId ? KIND_NOUN[r.kind] : r.kind === "ride" ? "Ride to an appointment" : `${KIND_NOUN[r.kind]} for an appointment`);

/** Who may see one request: the people Guardian (or Elder) picked, plus Elder and Guardian, while the sharing rules allow it. */
export function canSeeHelp(s: State, viewerId: string, r: HelpRequest) {
  if (!can(s, viewerId, "read", "help")) return false;
  // Sprint 41, CC-149: a caregiver also sees the ask she made herself.
  return viewerId === ELDER || viewerId === GUARDIAN || r.audience.includes(viewerId) || r.by === viewerId;
}

/** People Guardian can pick: everyone active in the circle whose role may read help requests, except Elder and Guardian.
 *  Elder's "Pause sharing" doesn't shrink the list: a request posted while paused waits on the board and reaches
 *  them once sharing is back on (no alert goes out while paused). */
export function helpCandidates(s: State) {
  const unpaused: State = { ...s, settings: { ...s.settings, sharingPaused: false } };
  return s.members.filter((m) => m.status === "active" && m.id !== ELDER && m.id !== GUARDIAN && can(unpaused, m.id, "read", "help"));
}

/** Whether a request still belongs on the boards (CC-209: closed ones leave after 30 days; cancelled ones at once). */
export function onBoard(s: State, r: HelpRequest) {
  if (r.status === "open" || r.status === "claimed") return true;
  if (r.status === "cancelled") return false;
  return !!r.closedAt && new Date(r.closedAt).getTime() > addDays(clock(s), -BOARD_DAYS).getTime();
}

/** The board one person sees: open, claimed and recently done requests they may see. */
export function helpBoard(s: State, viewerId: string) {
  return (s.help ?? []).filter((r) => canSeeHelp(s, viewerId, r) && onBoard(s, r)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/** CC-209: every request ever posted, for Elder and Guardian only. */
export function helpHistory(s: State, viewerId: string) {
  if (viewerId !== ELDER && viewerId !== GUARDIAN) return [];
  if (!can(s, viewerId, "read", "help")) return [];
  return [...(s.help ?? [])].sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * What one viewer sees of a request (CC-209). A request tied to an appointment shows as an appointment only:
 * the doctor and the reason stay with Elder and Guardian. Someone without appointment access sees only
 * "Appointment" and the time, with no note. The person who has the request, with appointment access, also
 * sees where to go, so they can do it.
 */
export function helpView(s: State, viewerId: string, r: HelpRequest) {
  const appt = r.appointmentId ? s.appointments.find((a) => a.id === r.appointmentId) : undefined;
  if (!r.appointmentId) return { title: supplyTitle(s, viewerId, r) ?? r.title ?? KIND_NOUN[r.kind], when: when(r), note: r.note, place: "", masked: false };
  // Sprint 49, CC-109: a visit Elder keeps to herself reads like one the viewer may not see.
  if (!can(s, viewerId, "read", "appointments") || (appt?.elderPrivate && viewerId !== s.elderId)) return { title: "Appointment", when: when(r), note: "", place: "", masked: true };
  const full = viewerId === ELDER || viewerId === GUARDIAN;
  const title = full && appt ? `${KIND_NOUN[r.kind]} for ${appt.title}` : helpLabel(r);
  const place = appt && (full || (r.status === "claimed" && r.claimedBy === viewerId)) ? appt.location : "";
  return { title, when: when(r), note: r.note, place, masked: false };
}

/**
 * CC-323: a pick-up request made from a care supply is "Pick up care supplies" for everyone, in every alert. Only the
 * people Elder lets see care supply names see which one, like "Pick up pads".
 */
function supplyTitle(s: State, viewerId: string, r: HelpRequest) {
  if (!r.supplyId) return undefined;
  const it = (s.careSupplies ?? []).find((x) => x.id === r.supplyId);
  if (!it || !canSeeSupplyNames(s, viewerId)) return undefined;
  const name = /^[A-Z][a-z]/.test(it.name) ? it.name[0].toLowerCase() + it.name.slice(1) : it.name;
  return `Pick up ${name}`;
}

/** Alerts go only to people who may see the request right now (so never while sharing is paused). */
function personasFor(s: State, r: HelpRequest, ids: string[], except?: string): Persona[] {
  const out = new Set<Persona>();
  for (const id of ids) {
    if (id === except || !canSeeHelp(s, id, r)) continue;
    const p = personaOf(id);
    if (p) out.add(p);
  }
  return [...out];
}

function note(s: State, r: HelpRequest, by: string, change: string) {
  r.history.push({ at: clock(s).toISOString(), by, change });
}

/** Sprint 60, CC-565: `title` is the task's own name, from Quick add or typed in the form (up to 80 characters). */
export type HelpInput = { kind: HelpKind; note: string; date: string; time: string; appointmentId?: string; audience: string[]; title?: string };
export const HELP_TITLE_MAX = 80;

/** CC-209: Guardian posts a request; each person she picked gets "New help request in Circle Care". */
export function postHelp(s: State, by: string, input: HelpInput, opts: { quiet?: boolean } = {}): HelpRequest | null {
  if (!allowed(s, by, "write", "help")) return null;
  if (!HELP_KINDS.some((k) => k.key === input.kind)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time) || Number.isNaN(atTime(input.date, input.time).getTime())) return null;
  const text = input.note.trim().slice(0, HELP_NOTE_MAX);
  const title = (input.title ?? "").replace(/\s+/g, " ").trim().slice(0, HELP_TITLE_MAX);
  if (input.kind === "other" && !text && !title) return null;
  const allowedIds = new Set(helpCandidates(s).map((m) => m.id));
  const audience = [...new Set(input.audience)].filter((id) => allowedIds.has(id));
  if (!audience.length) return null;
  const appointmentId = input.appointmentId && s.appointments.some((a) => a.id === input.appointmentId) ? input.appointmentId : undefined;
  const now = clock(s).toISOString();
  const r: HelpRequest = { id: uid("help"), kind: input.kind, note: text, date: input.date, time: input.time, appointmentId, audience, by, at: now, status: "open", rev: 1, history: [], ...(title ? { title } : {}) };
  note(s, r, by, "Posted");
  s.help = [...(s.help ?? []), r];
  audit(s, by, "created", "a help request");
  // Sprint 65, CC-602: a starter adds several at once and sends one note for all of them.
  if (!opts.quiet) announce(s, r, `new-${r.id}`);
  return r;
}

/** Tells each person picked about a new request, by its safe name. */
export function announce(s: State, r: HelpRequest, key: string) {
  const to = personasFor(s, r, r.audience, r.by);
  if (to.length) pushAlert(s, { key: `help-${key}`, to, severity: "info", title: "New help request in Circle Care", detail: `${nameOf(s, r.by)} asked for help: ${helpLabel(r)}, ${when(r)}.`, link: "/app/help" });
}

/* ---------------- CC-211: Elder asks for a hand herself ---------------- */

/** The people Elder lets see the help she asks for, still in the circle and still allowed to see help requests. */
export function helpFromPeople(s: State) {
  const ok = new Set(helpCandidates(s).map((m) => m.id));
  return (s.settings.helpFrom ?? []).filter((id) => ok.has(id));
}

/** CC-211: Elder chooses who sees her requests (Privacy Center). Only she can; the change is audited. */
export function setHelpFrom(s: State, by: string, ids: string[]) {
  if (by !== ELDER || !allowed(s, by, "propose", "help")) { if (by !== ELDER) audit(s, by, "denied", "change who sees Elder's help requests"); return false; }
  const ok = new Set(helpCandidates(s).map((m) => m.id));
  s.settings = { ...s.settings, helpFrom: [...new Set(ids)].filter((id) => ok.has(id)) };
  audit(s, by, "updated", "who sees the help she asks for");
  return true;
}

export type AskInput = { kind: HelpKind; date: string; note?: string };

/**
 * CC-211: Elder picks what and which day, and taps Send. It goes to the people she allowed, and Guardian is told.
 * There is no time: it shows as the day only. Spoken "Something else" arrives as text; no audio is kept.
 */
export function askHelp(s: State, by: string, input: AskInput): HelpRequest | null {
  if (by !== ELDER || !allowed(s, by, "propose", "help")) return null;
  if (!ELDER_HELP_KINDS.some((k) => k.key === input.kind)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date < ymd(clock(s))) return null;
  const text = (input.note ?? "").trim().slice(0, HELP_NOTE_MAX);
  if (input.kind === "other" && !text) return null;
  const audience = helpFromPeople(s);
  if (!audience.length) return null;
  const now = clock(s).toISOString();
  const r: HelpRequest = { id: uid("help"), kind: input.kind, note: text, date: input.date, time: "12:00", anyTime: true, audience, by, at: now, status: "open", rev: 1, history: [] };
  note(s, r, by, "Asked");
  s.help = [...(s.help ?? []), r];
  audit(s, by, "created", "a help request");
  announce(s, r, `new-${r.id}`);
  tellGuardian(s, r, `asked-${r.id}`, `Elder asked for help: ${helpLabel(r)}, ${when(r)}.`);
  return r;
}

/**
 * CC-320: Elder tapped "I need help" on Guardian's weather or power check-in. It goes at once, urgent, to the people
 * she lets see her help requests, and Guardian is told. It's for today; nobody has to pick a day.
 */
export function askWeatherHelp(s: State, by: string, title: string): HelpRequest | null {
  if (by !== ELDER || !allowed(s, by, "propose", "help")) return null;
  const now = clock(s);
  const audience = helpFromPeople(s);
  const r: HelpRequest = { id: uid("help"), kind: "other", note: "", title, date: ymd(now), time: hm(now), audience, by, at: now.toISOString(), status: "open", rev: 1, history: [] };
  note(s, r, by, "Asked");
  s.help = [...(s.help ?? []), r];
  audit(s, by, "created", "a help request");
  const to = personasFor(s, r, r.audience, r.by);
  if (to.length) pushAlert(s, { key: `help-new-${r.id}`, to, severity: "warning", urgent: true, title: "Circle Care needs your attention", detail: `Elder asked for help now: ${title}.`, link: "/app/help" });
  return r;
}

const DOING: Record<HelpKind, string> = {
  ride: "is giving you a ride", groceries: "is bringing groceries", company: "is coming to keep you company",
  visit: "is coming to visit", phone: "is helping with your phone", other: "is helping you",
};

/** CC-211: what Elder's home says about the help she asked for, like "Family member is bringing groceries Tuesday". */
export function elderHelpLines(s: State) {
  const today = ymd(clock(s));
  return (s.help ?? [])
    .filter((r) => r.by === ELDER && r.date >= today && (r.status === "open" || r.status === "claimed"))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => {
      const day = r.date === today ? "today" : fmtShortDay(r.date).split(",")[0];
      return {
        id: r.id,
        text: r.status === "claimed" && r.claimedBy ? `${member(s, r.claimedBy)?.short ?? nameOf(s, r.claimedBy)} ${DOING[r.kind]} ${day}` : `You asked for ${helpLabel(r).toLowerCase()} ${day}. No one has it yet.`,
        claimed: r.status === "claimed",
      };
    });
}

/** CC-209: still unclaimed a day before; Guardian sends it again to the same people. */
export function repostHelp(s: State, by: string, id: string) {
  const r = (s.help ?? []).find((x) => x.id === id);
  if (!r || r.status !== "open" || !allowed(s, by, "write", "help")) return false;
  r.rev += 1;
  note(s, r, by, "Posted again");
  audit(s, by, "updated", "a help request (posted again)");
  announce(s, r, `again-${r.id}-${r.rev}`);
  return true;
}

/** CC-209: Guardian cancels; it leaves every board and whoever had it is told. */
export function cancelHelp(s: State, by: string, id: string) {
  const r = (s.help ?? []).find((x) => x.id === id);
  if (!r || (r.status !== "open" && r.status !== "claimed") || !allowed(s, by, "write", "help")) return false;
  const had = r.claimedBy;
  if (had && isAsk(r)) askGoesBack(s, r, had, by); // Sprint 41, CC-149
  r.status = "cancelled";
  r.closedAt = clock(s).toISOString();
  r.rev += 1;
  note(s, r, by, "Cancelled");
  audit(s, by, "removed", "a help request (cancelled)");
  if (had && had !== by) {
    const to = personasFor(s, r, [had]);
    if (to.length) pushAlert(s, { key: `help-cancel-${r.id}`, to, severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} cancelled a help request you had: ${helpLabel(r)}, ${when(r)}.`, link: "/app/help" });
  }
  return true;
}

export type ClaimResult = { ok: true } | { ok: false; heldBy?: string };

/**
 * CC-210: "I'll do it". The claim carries the revision the person saw. Only the first claim on that
 * revision succeeds; a second one at the same moment sees who has it.
 */
export function claimHelp(s: State, by: string, id: string, seenRev: number): ClaimResult {
  const r = (s.help ?? []).find((x) => x.id === id);
  if (!r || !canSeeHelp(s, by, r)) { audit(s, by, "denied", "respond help"); return { ok: false }; }
  if (!allowed(s, by, "respond", "help")) return { ok: false };
  // Sprint 41, CC-149: the caregiver who asked can't take her own ask, and only someone who works shifts takes a shift.
  if (isAsk(r) && !canTakeAsk(s, by, r)) { audit(s, by, "denied", "respond help"); return { ok: false }; }
  if (r.status !== "open" || r.rev !== seenRev) return { ok: false, heldBy: r.status === "claimed" ? r.claimedBy : undefined };
  r.status = "claimed";
  r.claimedBy = by;
  r.claimedAt = clock(s).toISOString();
  r.askedDone = false;
  r.notYet = false;
  r.rev += 1;
  note(s, r, by, "Claimed");
  audit(s, by, "updated", "a help request (claimed)");
  if (by !== GUARDIAN) tellGuardian(s, r, `claim-${r.id}-${r.rev}`, `${nameOf(s, by)} has this: ${helpLabel(r)}, ${when(r)}.`);
  if (isAsk(r)) askTaken(s, r, by); // Sprint 41, CC-149
  return { ok: true };
}

function tellGuardian(s: State, _r: HelpRequest, key: string, detail: string) {
  if (can(s, GUARDIAN, "read", "help")) pushAlert(s, { key: `help-${key}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail, link: "/app/help" });
}

/** CC-210: "Can't anymore". The request reopens and Guardian is told. */
export function releaseHelp(s: State, by: string, id: string) {
  const r = (s.help ?? []).find((x) => x.id === id);
  if (!r || r.status !== "claimed" || r.claimedBy !== by) return false;
  r.status = "open";
  r.claimedBy = undefined;
  r.claimedAt = undefined;
  r.askedDone = false;
  r.notYet = false;
  r.rev += 1;
  note(s, r, by, "Can't do it anymore");
  audit(s, by, "updated", "a help request (reopened)");
  if (isAsk(r)) askGoesBack(s, r, by, by); // Sprint 41, CC-149
  if (by !== GUARDIAN) tellGuardian(s, r, `release-${r.id}-${r.rev}`, `${nameOf(s, by)} can't do this anymore, so it's open again: ${helpLabel(r)}, ${when(r)}.`);
  return true;
}

/** CC-210: marked done; it moves to Done with the time and counts in Who did what this week. */
export function finishHelp(s: State, by: string, id: string) {
  const r = (s.help ?? []).find((x) => x.id === id);
  if (!r || r.status !== "claimed" || r.claimedBy !== by) return false;
  r.status = "done";
  r.doneBy = by;
  r.closedAt = clock(s).toISOString();
  r.rev += 1;
  note(s, r, by, "Done");
  audit(s, by, "updated", "a help request (done)");
  // CC-323: a finished pick-up restocks the care supply it was made from.
  const supply = r.supplyId ? (s.careSupplies ?? []).find((x) => x.id === r.supplyId && x.helpId === r.id) : undefined;
  if (supply) Object.assign(supply, { low: false, lowBy: undefined, lowAt: undefined, restockedBy: by, restockedAt: r.closedAt });
  // Sprint 41, CC-149: a covered care task counts as done by whoever covered it, on the day it was asked for.
  if (r.taskId && !s.taskLogs.some((l) => l.taskId === r.taskId && l.date === r.date)) s.taskLogs.push({ taskId: r.taskId, date: r.date, by, at: r.closedAt ?? clock(s).toISOString() });
  if (by !== GUARDIAN) tellGuardian(s, r, `done-${r.id}`, `${nameOf(s, by)} finished: ${helpLabel(r)}, ${when(r)}.`);
  return true;
}

/** CC-210: "Not yet" to "Did this happen?". The question isn't asked again. */
export function notYetHelp(s: State, by: string, id: string) {
  const r = (s.help ?? []).find((x) => x.id === id);
  if (!r || r.status !== "claimed" || r.claimedBy !== by) return false;
  r.notYet = true;
  note(s, r, by, "Not done yet");
  return true;
}

/** Whether to show "Did this happen?" on the card of the person who has it. */
export const askingDone = (r: HelpRequest, viewerId: string) => r.status === "claimed" && r.claimedBy === viewerId && !!r.askedDone && !r.notYet;

/** Scheduler step, run with the rest of the rules engine: the 24-hour notice and the "Did this happen?" question. */
export function runHelp(s: State) {
  const now = clock(s).getTime();
  for (const r of s.help ?? []) {
    const due = dueOf(r).getTime();
    if (isAsk(r)) runAsk(s, r, now, due); // Sprint 41, CC-149
    // CC-209: posted more than a day ahead and still unclaimed a day before. Sprint 41: a caregiver's ask has its own rule.
    if (!isAsk(r) && r.status === "open" && !r.remindedUnclaimed && now >= due - UNCLAIMED_NOTICE_H * 3600000 && now < due && new Date(r.at).getTime() <= due - UNCLAIMED_NOTICE_H * 3600000) {
      r.remindedUnclaimed = true;
      tellGuardian(s, r, `unclaimed-${r.id}`, `No one has picked up ${helpLabel(r).toLowerCase()}, ${when(r)}. Post it again or do it yourself.`);
    }
    // CC-210: an hour after its time, the person who has it is asked once. Guardian's break (CC-279) ends by itself.
    if (r.status === "claimed" && r.claimedBy && !r.askedDone && !r.breakWeekId && now >= due + ASK_DONE_AFTER_MIN * 60000) {
      r.askedDone = true;
      const to = personasFor(s, r, [r.claimedBy]);
      if (to.length) pushAlert(s, { key: `help-ask-${r.id}-${r.rev}`, to, severity: "info", title: "Update from Circle Care", detail: `Did this happen? ${helpLabel(r)}, ${when(r)}.`, link: "/app/help" });
    }
  }
}

/** CC-210: Who helped this week. Requests finished in the last 7 days, by person, in A to Z order (nobody is ranked). */
export function helpWeek(s: State, viewerId: string) {
  const since = addDays(clock(s), -7).getTime();
  const by = new Map<string, string[]>();
  for (const r of s.help ?? []) {
    if (r.status !== "done" || !r.doneBy || !r.closedAt || new Date(r.closedAt).getTime() < since || !canSeeHelp(s, viewerId, r)) continue;
    by.set(r.doneBy, [...(by.get(r.doneBy) ?? []), helpView(s, viewerId, r).title]);
  }
  return [...by.entries()].map(([id, did]) => ({ id, name: member(s, id)?.short ?? nameOf(s, id), did })).sort((a, b) => a.name.localeCompare(b.name));
}


/* ---------------- CC-212: Who did what this week ---------------- */

export type WhoDid = { id: string; name: string; help: number; tasks: number; visits: number; left: boolean };

/**
 * CC-212: everyone who helped in the last 7 days, A to Z, with what they did and how many: help requests
 * finished, care tasks done (by anyone but Elder) and caregiver visits finished. Nobody is ranked and nothing
 * is counted as missed. Someone who has left the circle still shows for what they did, without a Thank button.
 * Guardian and Elder see it.
 */
export function whoDidWhat(s: State, viewerId: string): WhoDid[] {
  if (viewerId !== ELDER && viewerId !== GUARDIAN) return [];
  if (!can(s, viewerId, "read", "help")) return [];
  const since = addDays(clock(s), -7).getTime();
  const rows = new Map<string, WhoDid>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) {
      const m = s.members.find((x) => x.id === id);
      r = { id, name: m?.short ?? nameOf(s, id), help: 0, tasks: 0, visits: 0, left: !m || m.status !== "active" };
      rows.set(id, r);
    }
    return r;
  };
  for (const r of s.help ?? []) if (r.status === "done" && r.doneBy && r.closedAt && new Date(r.closedAt).getTime() >= since) row(r.doneBy).help += 1;
  for (const l of s.taskLogs) if (l.by !== ELDER && l.by !== "system" && new Date(l.at).getTime() >= since && new Date(l.at).getTime() <= clock(s).getTime()) row(l.by).tasks += 1;
  for (const v of s.visits) if (v.checkOut && new Date(v.checkOut).getTime() >= since && new Date(v.checkOut).getTime() <= clock(s).getTime()) row(v.caregiverId).visits += 1;
  return [...rows.values()].filter((r) => r.id !== ELDER).sort((a, b) => a.name.localeCompare(b.name));
}

/** What one row says, in plain words: "2 help requests, 5 care tasks, 3 visits". */
export function whoDidLine(r: WhoDid) {
  const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : "");
  return [part(r.help, "help request", "help requests"), part(r.tasks, "care task", "care tasks"), part(r.visits, "visit", "visits")].filter(Boolean).join(", ");
}

/** CC-212: Elder's Thank button sends a short note in the family chat. Not for someone who has left. */
export function thankFor(s: State, by: string, personId: string) {
  if (by !== ELDER) { audit(s, by, "denied", "send a thank-you"); return false; }
  const m = s.members.find((x) => x.id === personId && x.status === "active");
  if (!m || m.id === ELDER) return false;
  return sendChat(s, by, `Thank you, ${m.short}, for all your help this week.`);
}

/* ---------------- Sprint 41, CC-149: Caregiver asks the circle to cover ---------------- */

/** A caregiver's ask to the circle: it names the care task or the rota shift to cover. */
export const isAsk = (r: HelpRequest) => !!(r.taskId || r.shiftId);
const live = (r: HelpRequest) => r.status === "open" || r.status === "claimed";

/** Who a caregiver's ask goes to: the people Guardian picked, or, until she picks, everyone she can pick for help requests. */
export function askCirclePeople(s: State) {
  const ok = helpCandidates(s).map((m) => m.id);
  return s.askCircleTo ? s.askCircleTo.filter((id) => ok.includes(id)) : ok;
}

/** Guardian picks who a caregiver's ask goes to, on her Help board. The change is audited. */
export function setAskCircleTo(s: State, by: string, ids: string[]) {
  if (!allowed(s, by, "write", "help")) return false;
  const ok = new Set(helpCandidates(s).map((m) => m.id));
  s.askCircleTo = [...new Set(ids)].filter((id) => ok.has(id));
  audit(s, by, "updated", "who a caregiver's ask to the circle goes to");
  return true;
}

/** The open or taken ask on a care task for a day (today unless given). */
export const taskAsk = (s: State, taskId: string, date = todayOf(s)) => (s.help ?? []).find((r) => r.taskId === taskId && r.date === date && live(r));
/** The open or taken ask on a rota shift. */
export const shiftAsk = (s: State, shiftId: string) => (s.help ?? []).find((r) => r.shiftId === shiftId && live(r));
const rotaShift = (s: State, id: string) => (s.rota?.shifts ?? []).find((x) => x.id === id);

/** AC1, AC5: a task on today's list that's hers and not done, while she's checked in, and not asked about already. */
export function canAskTask(s: State, by: string, taskId: string) {
  if (!can(s, by, "ask", "help") || taskAsk(s, taskId)) return false;
  const t = tasksFor(s, todayOf(s)).find((x) => x.task.id === taskId);
  return !!t && !t.log && (t.task.assignee === "caregiver" || t.task.assignee === by);
}

/** AC1, AC5: one of her upcoming rota shifts (not started yet), while she's checked in, and not asked about already. */
export function canAskShift(s: State, by: string, shiftId: string) {
  if (!can(s, by, "ask", "help") || shiftAsk(s, shiftId)) return false;
  const sh = rotaShift(s, shiftId);
  return !!sh && sh.caregiverId === by && atTime(sh.date, sh.start).getTime() > clock(s).getTime();
}

export type CircleAskInput = { taskId?: string; shiftId?: string; note?: string };

/**
 * AC1, AC2: Caregiver asks the circle to cover a task on today's list or an upcoming shift, with an optional note of up
 * to 280 characters (the screen runs the health-detail check first). It goes only to the people Guardian picks, and
 * Guardian is told. The audit log names what was asked about, never the note.
 */
export function askCircle(s: State, by: string, input: CircleAskInput): HelpRequest | null {
  if (!allowed(s, by, "ask", "help")) return null;
  if (!!input.taskId === !!input.shiftId) return null;
  const audience = askCirclePeople(s).filter((id) => id !== by);
  if (!audience.length) return null;
  const text = (input.note ?? "").trim().slice(0, HELP_NOTE_MAX);
  const now = clock(s);
  const base = { id: uid("help"), kind: "other" as HelpKind, note: text, audience, by, at: now.toISOString(), status: "open" as const, rev: 1, history: [] };
  let r: HelpRequest;
  if (input.taskId) {
    const task = s.tasks.find((t) => t.id === input.taskId);
    if (!task || !canAskTask(s, by, task.id)) return null;
    // A task whose time has passed can still be covered today, so it shows as the day only.
    const passed = atTime(todayOf(s), task.time).getTime() <= now.getTime();
    r = { ...base, title: `Care task: ${task.title}`, date: todayOf(s), time: task.time, ...(passed ? { anyTime: true } : {}), taskId: task.id };
  } else {
    const sh = rotaShift(s, input.shiftId!);
    if (!sh || !canAskShift(s, by, sh.id)) return null;
    // Only people who work shifts can take a shift.
    const workers = new Set(shiftPeople(s).map((m) => m.id));
    base.audience = audience.filter((id) => workers.has(id));
    if (!base.audience.length) return null;
    r = { ...base, title: `Cover the ${TYPE_LABEL[sh.type].toLowerCase()} shift`, date: sh.date, time: sh.start, until: sh.end, shiftId: sh.id };
  }
  note(s, r, by, "Asked the circle");
  s.help = [...(s.help ?? []), r];
  audit(s, by, "created", r.taskId ? "an ask to the circle to cover a care task" : "an ask to the circle to cover a shift");
  announce(s, r, `new-${r.id}`);
  tellGuardian(s, r, `asked-${r.id}`, `${nameOf(s, by)} asked the circle to cover: ${helpLabel(r)}, ${when(r)}.`);
  return r;
}

/** The caregiver takes back an ask nobody has taken yet. */
export function withdrawAsk(s: State, by: string, id: string) {
  const r = (s.help ?? []).find((x) => x.id === id);
  if (!r || !isAsk(r) || r.by !== by || r.status !== "open") { audit(s, by, "denied", "take back an ask to the circle"); return false; }
  r.status = "cancelled";
  r.closedAt = clock(s).toISOString();
  r.rev += 1;
  note(s, r, by, "Taken back");
  audit(s, by, "removed", "an ask to the circle (taken back)");
  return true;
}

/** Who may take an ask: not the caregiver who asked, and for a shift, only someone who works shifts. */
export function canTakeAsk(s: State, by: string, r: HelpRequest) {
  return r.by !== by && (!r.shiftId || shiftPeople(s).some((m) => m.id === by));
}

/** Who has a care task now, if a caregiver's ask for it was taken. */
export function taskHolder(s: State, taskId: string, date = todayOf(s)) {
  const r = taskAsk(s, taskId, date);
  return r?.status === "claimed" ? r.claimedBy : undefined;
}

/**
 * AC3: "I'll do it" moves the task or the shift to whoever took it, and the caregiver who asked is told who has it. A
 * shift moves through the rota's reassign(), with its open tasks, and is marked changed, so Guardian sees who changed it.
 */
function askTaken(s: State, r: HelpRequest, by: string) {
  const sh = r.shiftId ? rotaShift(s, r.shiftId) : undefined;
  if (sh && sh.caregiverId === r.by) {
    reassign(s, sh, by, by);
    sh.changed = true; sh.changedBy = by; sh.changedAt = clock(s).toISOString();
  }
  audit(s, by, "updated", r.shiftId ? "a shift moved by an ask to the circle" : "a care task moved by an ask to the circle");
  const to = personasFor(s, r, [r.by]);
  if (to.length) pushAlert(s, { key: `help-ask-taken-${r.id}-${r.rev}`, to, severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} has this: ${helpLabel(r)}, ${when(r)}.`, link: r.shiftId ? "/app/caregiver/schedule" : "/app/caregiver" });
}

/** "Can't anymore" or a cancel: a shift that moved goes back to the caregiver who asked. */
function askGoesBack(s: State, r: HelpRequest, had: string, by: string) {
  const sh = r.shiftId ? rotaShift(s, r.shiftId) : undefined;
  if (!sh || sh.caregiverId !== had) return;
  reassign(s, sh, r.by, by);
  sh.changed = true; sh.changedBy = by; sh.changedAt = clock(s).toISOString();
  audit(s, by, "updated", "a shift moved back after an ask to the circle");
}

/**
 * AC4: an ask nobody has taken a day after it went out, or by its time if that comes first: the caregiver who asked and
 * Guardian are told once. A task she finished herself closes her ask.
 */
function runAsk(s: State, r: HelpRequest, now: number, due: number) {
  if (r.status !== "open") return;
  if (r.taskId && s.taskLogs.some((l) => l.taskId === r.taskId && l.date === r.date)) {
    r.status = "cancelled";
    r.closedAt = clock(s).toISOString();
    r.rev += 1;
    note(s, r, "system", "Done already");
    return;
  }
  if (r.remindedUnclaimed || now < Math.min(new Date(r.at).getTime() + UNCLAIMED_NOTICE_H * 3600000, due)) return;
  r.remindedUnclaimed = true;
  const to = personasFor(s, r, [r.by]);
  if (to.length) pushAlert(s, { key: `help-ask-open-mine-${r.id}`, to, severity: "info", title: "Update from Circle Care", detail: `No one has picked up your ask yet: ${helpLabel(r)}, ${when(r)}.`, link: "/app/caregiver/help" });
  tellGuardian(s, r, `ask-open-${r.id}`, `No one has picked up ${nameOf(s, r.by)}'s ask yet: ${helpLabel(r)}, ${when(r)}.`);
}
