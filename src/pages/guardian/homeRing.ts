import type { LucideIcon } from "lucide-react";
import { CalendarX2, ClipboardList, Clock3, MessageCircle, PackageOpen, Pill, Siren, Sun } from "lucide-react";
import type { State } from "../../data/types";
import { GUARDIAN } from "../../data/demo";
import { activeSos, checkinMissed, checkinMissedLastNight, checkinToday, clock, coverageGaps, currentQuiet, dosesFor, lastNightDoses, lateCheckins, nameOf, pendingApprovals, shiftForDay, tasksFor, todayOf } from "../../data/selectors";
import { lowSupply, unreadChat } from "../../data/everyday";
import { fmtShortDay, fmtTime, minutesOfDay, relative, toMin } from "../../lib/time";

/* CC-329 (Sprint 42): Guardian's home opens on Elder's day as one closing ring, then the short list of what needs
   Guardian, each with one action. Plain functions, so the screen and the tests read the same thing. */

export type MomentKind = "checkin" | "dose" | "task" | "visit";
export type Moment = { kind: MomentKind; time: string; done: boolean; what: string };

/** The moments of Elder's day the ring closes, in time order: her morning I'm OK (not on a day she said she's
 *  resting or away, unless she checked in anyway), each medicine time (every medicine at that time answered), each
 *  care task, and each covered caregiver visit (closed once the caregiver checks in). */
export function guardianMoments(s: State): Moment[] {
  const today = todayOf(s);
  const moments: Moment[] = [];
  const checked = !!checkinToday(s);
  if (checked || !currentQuiet(s)) moments.push({ kind: "checkin", time: s.settings.checkinWindow.start, done: checked, what: "the morning check-in" });
  const byTime = new Map<string, boolean[]>();
  for (const d of dosesFor(s)) byTime.set(d.time, [...(byTime.get(d.time) ?? []), !!d.log]);
  for (const [time, logs] of byTime) moments.push({ kind: "dose", time, done: logs.every(Boolean), what: "medicines" });
  for (const t of tasksFor(s)) moments.push({ kind: "task", time: t.task.time, done: t.done, what: lower(t.task.title) });
  for (const sh of shiftForDay(s, today).filter((sh) => sh.caregiverId && sh.accepted)) {
    const v = s.visits.find((v) => v.date === today && v.shiftId === sh.id);
    moments.push({ kind: "visit", time: sh.start, done: !!v?.checkIn, what: `${nameOf(s, sh.caregiverId!)}'s visit` });
  }
  return moments.sort((a, b) => toMin(a.time) - toMin(b.time));
}

const lower = (t: string) => (t && /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

/** "7 of 9 moments closed today": what the ring is read out as, and the line under the greeting. */
export const momentsLabel = (done: number, total: number) => (total ? `${done} of ${total} moments closed today` : "Nothing planned for Elder today");

/** One plain sentence under the ring: how Elder's check-in went and what comes next. */
export function daySentence(s: State, moments = guardianMoments(s)): string {
  if (!moments.length) return "Nothing is planned for Elder today.";
  const open = moments.filter((m) => !m.done);
  if (!open.length) return "Everything planned for Elder today is done.";
  const ci = checkinToday(s);
  const lead = ci ? `Elder checked in at ${fmtTime(ci.at)}` : currentQuiet(s) ? "Elder is resting today" : "Elder hasn't checked in yet";
  const nowMin = minutesOfDay(clock(s));
  const next = open.find((m) => toMin(m.time) >= nowMin && m.kind !== "checkin");
  if (next) return `${lead}, and next is ${next.what} at ${fmtTime(next.time)}.`;
  const late = open.filter((m) => m.kind !== "checkin").length;
  return late ? `${lead}, and ${late} ${late === 1 ? "moment is" : "moments are"} still open from earlier.` : `${lead}.`;
}

export function guardianDay(s: State) {
  const moments = guardianMoments(s);
  const done = moments.filter((m) => m.done).length;
  return { moments, done, total: moments.length, label: momentsLabel(done, moments.length), sentence: daySentence(s, moments) };
}

/** One thing that needs Guardian, with the one action that answers it. */
export type Ask = { key: string; icon: LucideIcon; color: string; title: string; sub: string; action: string; to: string };

/** Everything open that needs Guardian, most urgent first. Titles keep the words Guardian already knows
 *  ("Lisinopril not confirmed"), so the demo tour and alerts still match. */
export function guardianAsks(s: State): Ask[] {
  const now = clock(s);
  const asks: Ask[] = [];
  const window = s.settings.checkinWindow;
  const sos = activeSos(s);
  if (sos) asks.push({ key: "sos", icon: Siren, color: "var(--red)", title: "Elder pressed SOS", sub: `${fmtTime(sos.startedAt)}. ${sos.status === "active" ? "No one has responded yet" : `${nameOf(s, sos.responderId)} is responding`}`, action: "Respond", to: "/app/guardian/sos" });
  // CC-199: last night's doses still being followed up after midnight come first, labelled as from last night.
  for (const d of lastNightDoses(s).filter((d) => d.state === "escalated" || d.state === "late")) asks.push({ key: `${d.date}-${d.key}`, icon: Pill, color: d.state === "escalated" ? "var(--red)" : "var(--elder)", title: `${d.med.name} not confirmed`, sub: `Due last night at ${fmtTime(d.time)}${d.med.critical ? ". High priority" : ""}`, action: "Check in", to: "/app/guardian/feed" });
  for (const d of dosesFor(s).filter((d) => d.state === "escalated" || d.state === "late")) asks.push({ key: d.key, icon: Pill, color: d.state === "escalated" ? "var(--red)" : "var(--elder)", title: `${d.med.name} not confirmed`, sub: `Due ${fmtTime(d.time)}, ${d.minutesLate} min ago${d.med.critical ? ". High priority" : ""}`, action: "Check in", to: "/app/guardian/feed" });
  if (checkinMissedLastNight(s)) asks.push({ key: "ci-last-night", icon: Sun, color: "var(--elder)", title: "Elder didn't check in last night", sub: `The window ended at ${fmtTime(window.end)}. A quick call settles it`, action: "Check in", to: "/app/guardian/feed" });
  if (checkinMissed(s)) asks.push({ key: "ci", icon: Sun, color: "var(--elder)", title: "Elder hasn't checked in", sub: `The window ended at ${fmtTime(window.end)}. A quick call settles it`, action: "Check in", to: "/app/guardian/feed" });
  for (const sh of lateCheckins(s)) asks.push({ key: `late-${sh.id}`, icon: Clock3, color: "var(--elder)", title: `${nameOf(s, sh.caregiverId)} hasn't arrived`, sub: `The shift started at ${fmtTime(sh.start)}`, action: "Check in", to: "/app/guardian/schedule" });
  const unread = unreadChat(s, GUARDIAN);
  if (unread) asks.push({ key: "chat", icon: MessageCircle, color: "var(--blue)", title: `${unread} new ${unread === 1 ? "message" : "messages"} in the family chat`, sub: "From Elder's circle", action: "Reply", to: "/app/guardian/chat" });
  // CC-59: hand-offs nobody has read yet.
  for (const h of s.handoffs.filter((h) => !h.acknowledgedAt && now.getTime() - new Date(h.at).getTime() < 3 * 86400000)) asks.push({ key: `ho-${h.id}`, icon: ClipboardList, color: "var(--care)", title: `${nameOf(s, h.by)}'s hand-off hasn't been read`, sub: `Sent ${relative(h.at, now)}. The next caregiver sees it when they check in`, action: "Review", to: "/app/guardian/feed" });
  const pend = pendingApprovals(s);
  if (pend.length) asks.push({ key: "ap", icon: ClipboardList, color: "var(--guard)", title: `${pend.length} ${pend.length === 1 ? "request needs" : "requests need"} your approval`, sub: pend.map((p) => p.title).join(", "), action: "Review", to: "/app/guardian/approvals" });
  for (const l of lowSupply(s)) asks.push({ key: `supply-${l.med.id}`, icon: PackageOpen, color: "var(--elder)", title: `${l.med.name}: ${l.days} ${l.days === 1 ? "day" : "days"} left`, sub: !l.calendarOn ? "Not on the Calendar yet" : `Refill on the Calendar for ${l.calendarOn === todayOf(s) ? "today" : fmtShortDay(l.calendarOn)}`, action: "Refill", to: "/app/guardian/meds" });
  const gaps = coverageGaps(s, 7);
  if (gaps.length) asks.push({ key: "gaps", icon: CalendarX2, color: "var(--muted)", title: `${gaps.length} uncovered ${gaps.length === 1 ? "shift" : "shifts"} this week`, sub: `Next: ${fmtShortDay(gaps[0].date)}, ${fmtTime(gaps[0].shift.start)} to ${fmtTime(gaps[0].shift.end)}`, action: "Find cover", to: "/app/guardian/schedule" });
  return asks;
}

/** "3 things need you", "1 thing needs you", "Nothing needs you right now". */
export const asksTitle = (n: number) => (n === 0 ? "Nothing needs you right now" : n === 1 ? "1 thing needs you" : `${n} things need you`);

