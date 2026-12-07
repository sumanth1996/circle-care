import type { State } from "../../data/types";
import { checkinToday, currentQuiet, dosesFor, isOpen, nextUp, tasksFor, type DoseSlot } from "../../data/selectors";
import { undoable } from "../../data/saferDoses";
import { activeRun, currentPlanB } from "../../data/planB";
import { activeAway } from "../../data/away";
import { elderScams } from "../../data/scams";
import { waitingOnElder } from "../../data/decisions";
import { checkToAnswer } from "../../data/careCheck";
import { suggestionChanges } from "../../data/homeTiles";
import { aidsDue } from "../../data/memoryAids";
import { ELDER } from "../../data/demo";
import { waitingForElder as callWaitsForElder } from "../../data/checkinCalls";
import { elderCallChecks } from "../../data/safeWord";
import { cardProposal, elderWeatherCard } from "../../data/powerOut";
import { signsWaiting } from "../../data/warningSigns";
import { cardProposal as advanceProposal } from "../../data/advanceCare";
import { invitesForElder } from "../../data/textMembers";
import { fmtTime, toMin } from "../../lib/time";

/* Sprint 42, CC-331: Elder's home shows what is waiting for her one at a time, in one card with "1 of N", so SOS and
   Call my person never drop below the fold. These are the pure rules behind that card and behind her day ring. */

export type PromptId = "undo" | "pill" | "weather" | "signs" | "planBRun" | "covering" | "planBAsk" | "callSetup" | "scam" | "callChecks" | "decision" | "careCheck" | "safeWord" | "cardLine" | "advanceLine" | "textInvite" | "layout" | "notes";

/**
 * Everything that can wait for Elder on her home, most urgent first. `title` is the name each card already has
 * for screen readers (its region label), so "2 of 3: Who is covering" names the card she lands on. `waiting`
 * is the same rule the card itself uses to show or hide, so the count always matches what she sees.
 */
export const PROMPTS: { id: PromptId; title: string; waiting: (s: State) => boolean }[] = [
  // CC-244: Undo lasts 10 minutes, so it always comes first.
  { id: "undo", title: "Undo your last dose", waiting: (s) => !!undoable(s, ELDER) },
  // A medicine that is due, late, or still open from last night.
  { id: "pill", title: "Time for your medicine", waiting: (s) => { const n = nextUp(s); return n.kind === "dose" && isOpen(n.slot); } },
  // CC-320: Guardian asked whether she is all right in a storm or power cut, so it comes straight after her medicine.
  { id: "weather", title: "Weather or power check-in", waiting: (s) => !!elderWeatherCard(s) },
  // Sprint 45, CC-216: after a hospital stay, today's questions about the warning signs on her papers.
  { id: "signs", title: "Questions about how you feel", waiting: (s) => signsWaiting(s) },
  { id: "planBRun", title: "Who is looking after things", waiting: (s) => !!activeRun(s) },
  { id: "covering", title: "Who is covering", waiting: (s) => !!activeAway(s) },
  { id: "planBAsk", title: "Guardian's Plan B", waiting: (s) => { const p = currentPlanB(s); return !activeRun(s) && !!p && p.status === "asked" && !p.elderYesAt; } },
  // CC-286: Guardian set up a daily check-in call; it starts only when she says yes.
  { id: "callSetup", title: "A daily check-in call?", waiting: (s) => !!s.checkinCall && !!callWaitsForElder(s) },
  { id: "scam", title: "Scam checks", waiting: (s) => elderScams(s).length > 0 },
  // CC-317: answers to "Is this really them?".
  { id: "callChecks", title: "Is this really them?", waiting: (s) => elderCallChecks(s).length > 0 },
  { id: "decision", title: "A family decision needs your view", waiting: (s) => waitingOnElder(s).length > 0 },
  { id: "careCheck", title: "Three questions from Guardian", waiting: (s) => { const c = checkToAnswer(s, ELDER); return !!c && !c.answers.some((a) => a.by === ELDER); } },
  // CC-316: Guardian suggested a family safe word. CC-319: Guardian asked to add a line to her emergency card.
  { id: "safeWord", title: "A suggested family safe word", waiting: (s) => !!s.safeWordSuggestion },
  { id: "cardLine", title: "A change to your emergency card", waiting: (s) => !!cardProposal(s) },
  // Sprint 45, CC-220: Guardian asked to add the advance-care line. CC-223: someone to add by text.
  { id: "advanceLine", title: "A line about your advance-care papers", waiting: (s) => !!advanceProposal(s) },
  { id: "textInvite", title: "Someone to add by text", waiting: (s) => invitesForElder(s).length > 0 },
  { id: "layout", title: "A new layout from Guardian", waiting: (s) => !!suggestionChanges(s) },
  // Family notes stay until she taps Got it, and an "always" note is there most days, so they come last.
  { id: "notes", title: "Notes from your family", waiting: (s) => { const d = aidsDue(s); return d.once.length + d.always.length > 0; } },
];

const RANK = new Map(PROMPTS.map((p, i) => [p.id, i]));
/** Prompts that take over the card the moment they appear, because they don't last. */
const JUMP_TO: PromptId[] = ["undo"];

/** The prompts waiting for Elder now, in order. */
export function promptsWaiting(s: State): PromptId[] {
  return PROMPTS.filter((p) => p.waiting(s)).map((p) => p.id);
}

export const promptTitle = (id: PromptId) => PROMPTS[RANK.get(id) ?? 0].title;

/** "1 of 3". */
export const promptCount = (index: number, total: number) => `${index + 1} of ${total}`;

/**
 * Which prompt the card shows after the list changes.
 * - A prompt that doesn't last (Undo) takes over the moment it appears.
 * - Otherwise the card keeps showing the same prompt.
 * - When that prompt is done, the card moves on to the next one in order, or back to the last one if it was last.
 * - With nothing waiting, the card goes away (null).
 */
export function pickCurrent(before: PromptId[], current: PromptId | null, now: PromptId[]): PromptId | null {
  if (!now.length) return null;
  const arrived = now.find((id) => JUMP_TO.includes(id) && !before.includes(id));
  if (arrived) return arrived;
  if (current && now.includes(current)) return current;
  if (!current) return now[0];
  const at = RANK.get(current) ?? -1;
  return now.find((id) => (RANK.get(id) ?? -1) > at) ?? now[now.length - 1];
}

/* ---------- Elder's day ring ---------- */

export type DayPart = { kind: "checkin" | "dose" | "task"; time: string; done: boolean; what: string };

/**
 * CC-331 AC4: the parts of Elder's day her ring closes. Her morning I'm OK (not on a day she said she's resting or
 * away, unless she checked in anyway), each time she takes medicines (all of that time's medicines answered), and her
 * own tasks for today. In time order.
 */
export function elderDay(s: State): { parts: DayPart[]; done: number; total: number; label: string } {
  const parts: DayPart[] = [];
  const checked = !!checkinToday(s);
  if (checked || !currentQuiet(s)) parts.push({ kind: "checkin", time: s.settings.checkinWindow.start, done: checked, what: "Your I'm OK" });
  const byTime = new Map<string, DoseSlot[]>();
  for (const d of dosesFor(s)) byTime.set(d.time, [...(byTime.get(d.time) ?? []), d]);
  for (const [time, slots] of byTime) parts.push({ kind: "dose", time, done: slots.every((d) => !!d.log), what: `Medicines at ${fmtTime(time)}` });
  for (const t of tasksFor(s)) if (t.task.assignee === "elder") parts.push({ kind: "task", time: t.task.time, done: t.done, what: t.task.title });
  parts.sort((a, b) => toMin(a.time) - toMin(b.time));
  const done = parts.filter((p) => p.done).length;
  return { parts, done, total: parts.length, label: dayLabel(done, parts.length) };
}

/** What a screen reader hears for the ring: "4 of 7 parts of your day done". */
export const dayLabel = (done: number, total: number) => (total ? `${done} of ${total} parts of your day done` : "Nothing planned for today");
