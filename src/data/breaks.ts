import type { State, Alert, BreakWeek, HelpRequest, Persona, WeeklyBreak } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, nameOf, personaOf } from "./selectors";
import { addDays, at as atTime, fmtShortDay, fmtTime, toMin, uid, ymd } from "../lib/time";
import { GUARDIAN } from "./demo";
import { activeAway, backupCandidates, coverRule } from "./away";
import { canSeeHelp, cancelHelp, helpCandidates } from "./help";

// Sprint 32: a regular break, covered (CC-279 – CC-281). Guardian sets a weekly break and picks family to ask. Seven
// days before each one, a help request "Guardian's break" goes to them on the Help board. Whoever claims it covers:
// while the break runs, the alerts Guardian would get that their own role can see go to them (the same routing as
// away mode), SOS reaches both of them, and her one-off tasks due in the break show for them too. At the end it
// all comes back to Guardian with one short summary. If nobody has claimed it by 6 PM the day before, Guardian gets one
// note to keep it, move it or skip that week. The break is only Guardian's own time off: no reason, nothing about
// Elder's health, and covering never widens what anyone can see.

export const BREAK_NOTE_MAX = 280;
/** CC-279: each week's request goes out this many days before the break. */
export const ASK_AHEAD_DAYS = 7;
/** CC-281: the day before, at this time, Guardian hears if nobody has claimed it. */
export const NUDGE_TIME = "18:00";
export const BREAK_MAX_HOURS = 12;
export const BREAK_TITLE = "Guardian's break";
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86400000;

const breaksOf = (s: State) => s.breaks ?? [];
const weeksOf = (s: State) => s.breakWeeks ?? [];
const helpOf = (s: State, w: BreakWeek) => (s.help ?? []).find((r) => r.id === w.helpId);

/** Guardian's weekly break that's still on, if any. One at a time. */
export const liveBreak = (s: State): WeeklyBreak | undefined => [...breaksOf(s)].reverse().find((b) => !b.endedAt);

/** CC-279 criterion 3: only family can cover, the same rule as an away backup (CC-229). Paid caregivers aren't offered. */
export const breakCandidates = (s: State) => backupCandidates(s);

/** "Thu, Mar 26, 2:00 PM to 5:00 PM". */
export const breakWhen = (w: Pick<BreakWeek, "date" | "start" | "end">) => `${fmtShortDay(w.date)}, ${fmtTime(w.start)} to ${fmtTime(w.end)}`;
/** "Thursdays, 2:00 PM to 5:00 PM". */
export const breakRule = (b: Pick<WeeklyBreak, "day" | "start" | "end">) => `${DAY_NAMES[b.day]}s, ${fmtTime(b.start)} to ${fmtTime(b.end)}`;

const startOf = (w: Pick<BreakWeek, "date" | "start">) => atTime(w.date, w.start).getTime();
const endOf = (w: Pick<BreakWeek, "date" | "end">) => atTime(w.date, w.end).getTime();
const weekdayOf = (date: string) => new Date(`${date}T12:00:00`).getDay();

/** Who has this week's break: the person who claimed its request. */
export function coverOf(s: State, w: BreakWeek): string | undefined {
  const r = helpOf(s, w);
  return r && (r.status === "claimed" || r.status === "done") ? r.claimedBy : undefined;
}

export type BreakInput = { day: number; start: string; end: string; askIds: string[]; note?: string };

/** Why a break can't be saved, in plain words, or null. */
export function breakProblem(s: State, input: BreakInput): string | null {
  if (!Number.isInteger(input.day) || input.day < 0 || input.day > 6) return "Pick a day.";
  if (!/^\d{2}:\d{2}$/.test(input.start) || !/^\d{2}:\d{2}$/.test(input.end)) return "Pick a start and an end time.";
  const len = toMin(input.end) - toMin(input.start);
  if (len <= 0) return "Your break needs to end after it starts, on the same day.";
  if (len > BREAK_MAX_HOURS * 60) return `A break can be up to ${BREAK_MAX_HOURS} hours.`;
  if ((input.note ?? "").trim().length > BREAK_NOTE_MAX) return `Keep the note to ${BREAK_NOTE_MAX} characters.`;
  const family = new Set(breakCandidates(s).map((m) => m.id));
  if (input.askIds.some((id) => !family.has(id))) return "Only family members can cover your break.";
  if (!input.askIds.length) return "Pick at least one family member to ask.";
  return null;
}

/** The people a request goes to: those Guardian picked who are still family in the circle and can see help requests. */
function audienceOf(s: State, b: WeeklyBreak) {
  const family = new Set(breakCandidates(s).map((m) => m.id));
  const help = new Set(helpCandidates(s).map((m) => m.id));
  return [...new Set(b.askIds)].filter((id) => family.has(id) && help.has(id));
}

function personasFor(s: State, r: HelpRequest, ids: string[]): Persona[] {
  const out = new Set<Persona>();
  for (const id of ids) {
    if (!canSeeHelp(s, id, r)) continue;
    const p = personaOf(id);
    if (p) out.add(p);
  }
  return [...out];
}

function tellPeople(s: State, r: HelpRequest, ids: string[], key: string, detail: string, title = "New help request in Circle Care") {
  const to = personasFor(s, r, ids);
  if (to.length) pushAlert(s, { key, to, severity: "info", title, detail, link: "/app/help" });
}

function history(s: State, r: HelpRequest, by: string, change: string) {
  r.history.push({ at: clock(s).toISOString(), by, change });
}

/** Opens a week's claim again (a change of time, or the person is no longer asked) and tells whoever had it. */
function reopen(s: State, r: HelpRequest, why: string) {
  const had = r.status === "claimed" ? r.claimedBy : undefined;
  if (!had) return;
  r.status = "open";
  r.claimedBy = undefined;
  r.claimedAt = undefined;
  tellPeople(s, r, [had], `help-break-reopen-${r.id}-${r.rev}`, why, "Update from Circle Care");
}

/** CC-279: posts one week's request to the people Guardian picked. Run by the scheduler 7 days ahead. */
function postWeek(s: State, b: WeeklyBreak, date: string) {
  const audience = audienceOf(s, b);
  if (!audience.length) return undefined;
  const now = clock(s).toISOString();
  const w: BreakWeek = { id: uid("brk"), breakId: b.id, slot: date, date, start: b.start, end: b.end, helpId: "", status: "asked" };
  // CC-281 sends its own day-before note, so the Help board's 24-hour notice is off for breaks.
  const r: HelpRequest = {
    id: uid("help"), kind: "other", note: (b.note ?? "").trim(), date, time: b.start, until: b.end, audience, by: b.by, at: now,
    status: "open", rev: 1, history: [], title: BREAK_TITLE, breakWeekId: w.id, remindedUnclaimed: true,
  };
  history(s, r, b.by, "Posted");
  w.helpId = r.id;
  s.help = [...(s.help ?? []), r];
  s.breakWeeks = [...weeksOf(s), w];
  audit(s, "system", "created", "a help request for Guardian's weekly break");
  tellPeople(s, r, audience, `help-new-${r.id}`, `Guardian asked you to cover her break: ${breakWhen(w)}.`);
  return w;
}

/** Weeks of a break that haven't started yet and are still asked. */
const upcomingWeeks = (s: State, breakId: string) => {
  const now = clock(s).getTime();
  return weeksOf(s).filter((w) => w.breakId === breakId && w.status === "asked" && !w.startedAt && endOf(w) > now);
};

/** Closes one week: its request is cancelled and whoever had it is told (CC-279 criterion 4). */
function closeWeek(s: State, w: BreakWeek, by: string) {
  w.status = "cancelled";
  cancelHelp(s, by, w.helpId);
}

/**
 * CC-279: Guardian sets her weekly break, or changes it. Only Guardian; audited. On a change, requests that are out
 * update (a new time opens the claim again) or close (a new day), and the next weeks go out with the new details.
 */
export function setBreak(s: State, by: string, input: BreakInput): WeeklyBreak | null {
  if (by !== GUARDIAN) { audit(s, by, "denied", "set Guardian's weekly break"); return null; }
  if (!allowed(s, by, "write", "away")) return null;
  if (breakProblem(s, input)) return null;
  const now = clock(s).toISOString();
  const note = (input.note ?? "").trim() || undefined;
  const askIds = [...new Set(input.askIds)];
  let b = liveBreak(s);
  if (b) {
    const dayChanged = b.day !== input.day;
    Object.assign(b, { day: input.day, start: input.start, end: input.end, askIds, note, updatedAt: now });
    audit(s, by, "updated", "weekly break");
    for (const w of upcomingWeeks(s, b.id)) {
      const r = helpOf(s, w);
      if (!r || (r.status !== "open" && r.status !== "claimed")) continue;
      if (dayChanged && !w.moved) { closeWeek(s, w, by); continue; }
      const timeChanged = !w.moved && (w.start !== b.start || w.end !== b.end);
      if (timeChanged) { w.start = b.start; w.end = b.end; r.time = b.start; r.until = b.end; }
      const audience = audienceOf(s, b);
      if (!audience.length) { closeWeek(s, w, by); continue; }
      const added = audience.filter((id) => !r.audience.includes(id));
      const removed = r.claimedBy && !audience.includes(r.claimedBy);
      r.note = note ?? "";
      r.audience = audience;
      r.rev += 1;
      history(s, r, by, "Changed");
      if (timeChanged) reopen(s, r, `Guardian changed her break to ${breakWhen(w)}, so it's open again. Claim it if you can still cover.`);
      else if (removed) reopen(s, r, `Guardian changed who she asked to cover her break, ${breakWhen(w)}. You don't need to cover it.`);
      if (timeChanged) tellPeople(s, r, audience, `help-break-change-${r.id}-${r.rev}`, `Guardian changed her break: ${breakWhen(w)}.`);
      else if (added.length) tellPeople(s, r, added, `help-new-${r.id}-${r.rev}`, `Guardian asked you to cover her break: ${breakWhen(w)}.`);
    }
  } else {
    b = { id: uid("wbrk"), day: input.day, start: input.start, end: input.end, askIds, note, by, at: now };
    s.breaks = [...breaksOf(s), b];
    audit(s, by, "created", "weekly break");
  }
  runBreaks(s);
  return b;
}

/** CC-279 criterion 4: Guardian deletes her weekly break. Requests that are out close, and whoever had one is told. */
export function deleteBreak(s: State, by: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", "delete Guardian's weekly break"); return false; }
  const b = liveBreak(s);
  if (!b || !allowed(s, by, "write", "away")) return false;
  b.endedAt = clock(s).toISOString();
  for (const w of upcomingWeeks(s, b.id)) closeWeek(s, w, by);
  audit(s, by, "removed", "weekly break");
  return true;
}

/* ---------------- CC-281: Keep, Move, Skip ---------------- */

function ownWeek(s: State, by: string, weekId: string, what: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", what); return undefined; }
  if (!allowed(s, by, "write", "away")) return undefined;
  const w = weeksOf(s).find((x) => x.id === weekId);
  if (!w || w.status !== "asked" || w.startedAt || endOf(w) <= clock(s).getTime()) return undefined;
  return w;
}

function settleNudge(s: State, w: BreakWeek) {
  const a = s.alerts.find((x) => x.key === `break-nudge-${w.id}`);
  if (a && !a.read.includes("guardian")) a.read.push("guardian");
}

/** Keep: the break stays as it is, still asked. */
export function keepWeek(s: State, by: string, weekId: string) {
  const w = ownWeek(s, by, weekId, "keep Guardian's break");
  if (!w) return false;
  w.kept = true;
  settleNudge(s, w);
  audit(s, by, "updated", "this week's break (kept)");
  return true;
}

export type MoveInput = { date: string; start: string; end: string };

export function moveProblem(s: State, input: MoveInput): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.start) || !/^\d{2}:\d{2}$/.test(input.end)) return "Pick a day and times.";
  const len = toMin(input.end) - toMin(input.start);
  if (len <= 0) return "Your break needs to end after it starts, on the same day.";
  if (len > BREAK_MAX_HOURS * 60) return `A break can be up to ${BREAK_MAX_HOURS} hours.`;
  if (atTime(input.date, input.start).getTime() <= clock(s).getTime()) return "Pick a time that hasn't started yet.";
  if (input.date > ymd(addDays(clock(s), ASK_AHEAD_DAYS * 2))) return "Pick a day in the next two weeks.";
  return null;
}

/** Move: this week only, to a new time. The request goes out again for the new time. Next week is unchanged. */
export function moveWeek(s: State, by: string, weekId: string, input: MoveInput) {
  const w = ownWeek(s, by, weekId, "move Guardian's break");
  const r = w && helpOf(s, w);
  if (!w || !r || moveProblem(s, input)) return false;
  Object.assign(w, { date: input.date, start: input.start, end: input.end, moved: true });
  r.date = input.date;
  r.time = input.start;
  r.until = input.end;
  r.rev += 1;
  history(s, r, by, "Moved");
  reopen(s, r, `Guardian moved her break to ${breakWhen(w)}, so it's open again. Claim it if you can still cover.`);
  settleNudge(s, w);
  audit(s, by, "updated", "this week's break (moved)");
  tellPeople(s, r, r.audience, `help-break-moved-${r.id}-${r.rev}`, `Guardian moved her break and asked you to cover it: ${breakWhen(w)}.`);
  return true;
}

/** Skip: this week's request closes. Next week's break is unchanged. */
export function skipWeek(s: State, by: string, weekId: string) {
  const w = ownWeek(s, by, weekId, "skip Guardian's break");
  if (!w) return false;
  w.status = "skipped";
  cancelHelp(s, by, w.helpId);
  settleNudge(s, w);
  audit(s, by, "updated", "this week's break (skipped)");
  return true;
}

/* ---------------- CC-280: cover while the break runs ---------------- */

/** The break that's being covered right now, if any. */
export function activeBreak(s: State): BreakWeek | undefined {
  return weeksOf(s).find((w) => w.status === "asked" && !!w.startedAt && !w.endedAt && !!w.coverId);
}

/** The break this person is covering right now. */
export const coveringBreak = (s: State, personId: string) => {
  const w = activeBreak(s);
  return w && w.coverId === personId ? w : undefined;
};

/** Guardian's one-off tasks due during the break show for whoever covers it (criterion 1). */
export const breakTaskCovered = (s: State, personId: string, t: { date?: string; time: string }) => {
  const w = coveringBreak(s, personId);
  return !!w && t.date === w.date && t.time >= w.start && t.time < w.end;
};

/**
 * CC-280: called by pushAlert after away mode. While someone covers Guardian's break, an alert meant for Guardian that
 * their role can read goes to them instead, the same way as away mode. An SOS or other urgent alert reaches both of
 * them at once. Anything else (approvals, the recap, help board notices) stays with Guardian.
 */
export function routeForBreak(s: State, a: Omit<Alert, "id" | "at" | "read">): Omit<Alert, "id" | "at" | "read"> {
  if (!a.to.includes("guardian") || activeAway(s)) return a;
  const w = activeBreak(s);
  if (!w?.coverId) return a;
  const rule = coverRule(a);
  const persona = personaOf(w.coverId);
  if (!rule || !persona || !can(s, w.coverId, "read", rule.resource)) return a;
  if (rule.prefix === "sos-" || a.urgent || a.severity === "critical") {
    return { ...a, to: a.to.includes(persona) ? a.to : [...a.to, persona], breakId: w.id };
  }
  const to: Persona[] = a.to.filter((p) => p !== "guardian");
  if (!to.includes(persona)) to.push(persona);
  const link = rule.prefix === "call-overdue-" ? rule.link(persona) : `/app/${persona}/breaks`;
  return { ...a, to, detail: `Covering Guardian's break. ${a.detail}`, link, breakId: w.id, coverLink: a.link };
}

/** What the cover did during the break, within their own role. The same counts as the away-mode summary. */
export function breakSummary(s: State, w: BreakWeek) {
  const from = w.startedAt ?? `${w.date}T${w.start}:00`;
  const to = w.endedAt ?? clock(s).toISOString();
  const alerts = s.alerts.filter((x) => x.breakId === w.id);
  const tasksDone = s.taskLogs.filter((l) => l.by === w.coverId && l.at >= from && l.at <= to).length;
  const sos = s.sos.filter((e) => e.startedAt >= from && e.startedAt <= to).length;
  return { alerts, tasksDone, sos };
}

/** The summary as Guardian reads it: what went to the person who covered. */
export function breakLines(sum: { alerts: Alert[]; tasksDone: number; sos: number }, cover: string) {
  const n = sum.alerts.length;
  return [
    `${n} ${n === 1 ? "alert" : "alerts"} went to ${cover}`,
    `${sum.tasksDone} ${sum.tasksDone === 1 ? "task" : "tasks"} done by ${cover}`,
    ...(sum.sos ? [`${sum.sos} SOS ${sum.sos === 1 ? "alert" : "alerts"}`] : []),
  ];
}

/** CC-280 criterion 3: the break ends. Open alerts move to Guardian, she gets one short summary, and the cover is thanked. */
function endCover(s: State, w: BreakWeek, early: boolean) {
  const now = clock(s).toISOString();
  w.endedAt = now;
  const cover = w.coverId!;
  const persona = personaOf(cover);
  const open = s.alerts.filter((x) => x.breakId === w.id && !x.resolved && !!persona && !x.read.includes(persona) && !x.to.includes("guardian"));
  for (const x of open) { x.to.push("guardian"); x.movedToGuardian = now; }
  const sum = breakSummary(s, w);
  w.summary = { alerts: sum.alerts.length, tasksDone: sum.tasksDone, sos: sum.sos, open: open.length };
  const r = helpOf(s, w);
  if (r && r.status === "claimed" && !early) {
    r.status = "done";
    r.doneBy = cover;
    r.closedAt = now;
    r.rev += 1;
    history(s, r, "system", "Done");
  }
  audit(s, "system", "updated", early ? "Guardian's break cover ended early" : "Guardian's break cover ended");
  const who = nameOf(s, cover);
  pushAlert(s, {
    key: `break-back-${w.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care",
    detail: early ? `${who} can't cover the rest of your break, so your alerts come to you again.` : `Your break is over. ${who} covered it.${open.length ? ` ${open.length === 1 ? "One alert that was still open is" : `${open.length} alerts that were still open are`} yours now.` : ""}`,
    items: breakLines(sum, who), link: "/app/guardian/breaks",
  });
  if (persona && !early) pushAlert(s, { key: `break-thanks-${w.id}`, to: [persona], severity: "info", title: "Update from Circle Care", detail: "Thank you for covering Guardian's break. Her alerts go to her again.", link: `/app/${persona}/breaks` });
}

/** Guardian has read the summary of her last break. */
export function seenBreakSummary(s: State, by: string, weekId: string) {
  if (by !== GUARDIAN) return false;
  const w = weeksOf(s).find((x) => x.id === weekId);
  if (!w?.endedAt || w.summarySeenAt) return false;
  w.summarySeenAt = clock(s).toISOString();
  return true;
}

/** The last covered break whose summary Guardian hasn't read. */
export const unseenSummary = (s: State) => [...weeksOf(s)].reverse().find((w) => !!w.endedAt && !!w.summary && !w.summarySeenAt);

/* ---------------- The scheduler ---------------- */

/**
 * Runs on every tick: posts each week's request 7 days ahead (CC-279), sends the day-before note when nobody has
 * claimed it (CC-281), starts cover when the break starts and someone has it, and hands back when it ends (CC-280).
 * An uncovered break changes nothing: Guardian's alerts work as usual (CC-281 criterion 4).
 */
export function runBreaks(s: State) {
  if (!s.breaks?.length) return;
  const nowDate = clock(s);
  const now = nowDate.getTime();
  for (const b of breaksOf(s)) {
    if (b.endedAt) continue;
    for (let i = 0; i <= ASK_AHEAD_DAYS; i++) {
      const date = ymd(addDays(nowDate, i));
      if (weekdayOf(date) !== b.day) continue;
      // Only breaks that haven't started yet: one already under way has nobody to hand over to.
      const start = atTime(date, b.start).getTime();
      if (start - now > ASK_AHEAD_DAYS * DAY_MS || start <= now) continue;
      if (weeksOf(s).some((w) => w.breakId === b.id && w.slot === date && w.status !== "cancelled")) continue;
      postWeek(s, b, date);
    }
  }
  for (const w of weeksOf(s)) {
    if (w.status !== "asked") continue;
    const r = helpOf(s, w);
    // CC-281: still unclaimed at 6 PM the day before, and the request was out before then.
    const nudgeAt = atTime(ymd(addDays(new Date(`${w.date}T12:00:00`), -1)), NUDGE_TIME).getTime();
    if (!w.nudged && !w.kept && r?.status === "open" && now >= nudgeAt && now < startOf(w) && new Date(r.at).getTime() <= nudgeAt) {
      w.nudged = true;
      const day = w.date === ymd(addDays(nowDate, 1)) ? "tomorrow" : fmtShortDay(w.date);
      pushAlert(s, {
        key: `break-nudge-${w.id}`, to: ["guardian"], severity: "info", title: "You have a reminder from Circle Care",
        detail: `No one has picked up your break ${day}, ${fmtTime(w.start)} to ${fmtTime(w.end)}. Keep it, move it or skip this week.`,
        link: "/app/guardian/breaks",
      });
    }
    // CC-280: cover starts once the break starts and someone has it.
    if (!w.startedAt && now >= startOf(w) && now < endOf(w) && r?.status === "claimed" && r.claimedBy) {
      w.startedAt = nowDate.toISOString();
      w.coverId = r.claimedBy;
      audit(s, "system", "updated", "Guardian's break cover started");
      const p = personaOf(r.claimedBy);
      if (p) pushAlert(s, { key: `break-start-${w.id}`, to: [p], severity: "info", title: "Update from Circle Care", detail: `You're covering Guardian's break until ${fmtTime(w.end)}. Alerts for her that you can see come to you until then.`, link: `/app/${p}/breaks` });
      continue;
    }
    if (w.startedAt && !w.endedAt) {
      // Marking the request done early doesn't end the cover; only "Can't anymore" or a cancel does.
      const stillHas = (r?.status === "claimed" || r?.status === "done") && r.claimedBy === w.coverId;
      if (now >= endOf(w)) endCover(s, w, false);
      else if (!stillHas) endCover(s, w, true);
    }
  }
}

/* ---------------- What each person sees ---------------- */

export type WeekView = { week: BreakWeek; cover?: string; open: boolean; nudged: boolean; started: boolean; over: boolean };

/** Guardian's upcoming weeks, soonest first, with who has each one. */
export function guardianWeeks(s: State): WeekView[] {
  const now = clock(s).getTime();
  return weeksOf(s)
    .filter((w) => endOf(w) > now && w.status === "asked")
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .map((w) => ({ week: w, cover: coverOf(s, w), open: helpOf(s, w)?.status === "open", nudged: !!w.nudged && !w.kept, started: !!w.startedAt, over: false }));
}

/** CC-279: breaks on the circle calendar for one day, with no reason text. Only the people who see the request see it. */
export function breaksOn(s: State, viewerId: string, date: string) {
  return weeksOf(s)
    .filter((w) => w.date === date && w.status === "asked")
    .filter((w) => { const r = helpOf(s, w); return !!r && canSeeHelp(s, viewerId, r); })
    .map((w) => ({ week: w, cover: coverOf(s, w) }));
}

/** What a family member sees of the breaks they cover: the one running now and the ones they've claimed. */
export function myCover(s: State, viewerId: string) {
  const now = clock(s).getTime();
  const active = coveringBreak(s, viewerId);
  const claimed = weeksOf(s)
    .filter((w) => w.status === "asked" && !w.startedAt && endOf(w) > now && coverOf(s, w) === viewerId)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const last = [...weeksOf(s)].reverse().find((w) => w.coverId === viewerId && !!w.endedAt);
  const alerts = active ? s.alerts.filter((x) => x.breakId === active.id) : [];
  return { active, claimed, last, alerts };
}
