import type { SitterLink, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, shiftForDay, tasksFor, todayOf } from "./selectors";
import { ROLE_NAME } from "./onCall";
import { visitsOn } from "./visits";
import { addDays, fmtTime, uid, ymd } from "../lib/time";

// Sprint 65: a read-only week for a sitter, by link (CC-604), which Guardian or Elder can end, with every opening listed
// (CC-605). Dummy data only.
// Guardian asks for a link that lasts 1 to 7 days. Nothing opens until Elder says yes; she sees exactly what it shows and
// alone can add medicines or notes, both off to start. The link carries a random code and nothing else: no name, no date.
// It opens with no account and can't change anything. It shows who visits, the day's
// routine tasks and who to call; a one-off task someone holds, such as a call about a bill, isn't there. A visit Elder
// keeps private isn't there, an appointment says only "Appointment", and medicines or notes she didn't allow are never
// mentioned. Ended, expired and unknown codes all get the same words, so a guess learns nothing. While Elder has paused
// sharing, the week doesn't show. This is a demo: the week is kept in this browser and never sent to the server, so the
// link opens on this device only, and the page says so.

export const TITLE = "Sitter link";
export const ENDED = "This link has ended";
export const ENDED_LINE = "Ask the person who sent it if you still need the plan.";
export const PAUSED = "This week isn't being shared right now";
export const DEVICE_LINE = "This is a demo with dummy data, so the link opens on this device only.";
export const MAX_DAYS = 7;
export const OPEN_GAP_MS = 5 * 60_000;
export const WHAT_IT_SHOWS = "Who visits, the day's tasks and who to call, for reading only.";

const list = (s: State) => s.sitterLinks ?? [];
const iso = (s: State) => clock(s).toISOString();

/** 128 random bits, as letters and digits that are safe in an address. */
export function newCode(): string {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export const sitterPath = (code: string) => `/sitter/${code}`;

/** Whether an agreed link still works. */
export const isLive = (s: State, l: SitterLink) => l.status === "active" && !!l.endsAt && clock(s).getTime() < Date.parse(l.endsAt);

/** The link Elder and Guardian are dealing with: one that waits for a yes, or one that works. */
export function currentLink(s: State, viewer: string): SitterLink | undefined {
  if (!can(s, viewer, "read", "sitterLinks")) return undefined;
  return [...list(s)].reverse().find((l) => l.status === "asked" || isLive(s, l));
}
/** Earlier links, newest first, for their openings. */
export function pastLinks(s: State, viewer: string): SitterLink[] {
  if (!can(s, viewer, "read", "sitterLinks")) return [];
  const now = currentLink(s, viewer);
  return [...list(s)].reverse().filter((l) => l !== now && l.status !== "declined" && l.agreedAt).slice(0, 5);
}

/** CC-604 AC1: Guardian asks. One at a time. */
export function askLink(s: State, by: string, days: number): SitterLink | null {
  if (!allowed(s, by, "write", "sitterLinks")) return null;
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS || currentLink(s, by)) return null;
  const l: SitterLink = { id: uid("sl"), code: newCode(), days, askedBy: by, askedAt: iso(s), status: "asked", meds: false, notes: false, opens: [] };
  s.sitterLinks = [...list(s), l];
  audit(s, by, "created", `a sitter link for ${days} ${days === 1 ? "day" : "days"}, waiting for Elder`);
  pushAlert(s, { key: `sitter-ask-${l.id}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `Guardian would like to share your week with a sitter for ${days === 1 ? "a day" : `${days} days`}. It's your choice.`, link: "/app/elder/sitter-link" });
  return l;
}

/** Elder's yes or no. Only she can add medicines or notes. */
export function answerLink(s: State, by: string, id: string, ok: boolean, extra: { meds?: boolean; notes?: boolean } = {}): boolean {
  if (!allowed(s, by, "respond", "sitterLinks")) return false;
  const l = list(s).find((x) => x.id === id && x.status === "asked");
  if (!l) return false;
  if (ok) {
    l.status = "active"; l.agreedAt = iso(s);
    l.endsAt = new Date(clock(s).getTime() + l.days * 86_400_000).toISOString();
    l.meds = !!extra.meds; l.notes = !!extra.notes;
  } else { l.status = "declined"; l.endedAt = iso(s); l.endedBy = by; }
  audit(s, by, ok ? "approved" : "declined", "a sitter link");
  pushAlert(s, { key: `sitter-answer-${l.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: ok ? "Elder said yes to the sitter link. It's ready to copy." : "Elder said no to the sitter link. Nothing was shared.", link: "/app/guardian/sitter-link" });
  return true;
}

/** CC-604 AC3: Elder changes her mind about medicines or notes while the link works. */
export function setExtra(s: State, by: string, id: string, extra: { meds?: boolean; notes?: boolean }): boolean {
  if (!allowed(s, by, "respond", "sitterLinks")) return false;
  const l = list(s).find((x) => x.id === id);
  if (!l || !isLive(s, l)) return false;
  if (extra.meds !== undefined) l.meds = extra.meds;
  if (extra.notes !== undefined) l.notes = extra.notes;
  audit(s, by, "updated", "what a sitter link shows");
  return true;
}

/** CC-605 AC1: Guardian or Elder ends it, or Guardian takes back one that waits. It stops at once. */
export function endLink(s: State, by: string, id: string): boolean {
  const role = roleOf(s, by);
  if (role !== "elder" && role !== "guardian") { audit(s, by, "denied", "end a sitter link"); return false; }
  const l = list(s).find((x) => x.id === id && (x.status === "active" || x.status === "asked"));
  if (!l) return false;
  l.status = "ended"; l.endedAt = iso(s); l.endedBy = by;
  audit(s, by, "removed", "a sitter link");
  return true;
}

export type SitterDay = { date: string; visits: string[]; tasks: string[]; meds: string[] };
export type SitterWeek = { until: string; days: SitterDay[]; contacts: { role: string; phone: string }[]; notes: string[]; showsMeds: boolean };
export type SitterView = { state: "ended" } | { state: "paused" } | { state: "open"; week: SitterWeek };

/** What the link shows right now. Every way of not working looks the same. */
export function sitterView(s: State, code: string | undefined): SitterView {
  const l = code ? list(s).find((x) => x.code === code) : undefined;
  if (!l || !isLive(s, l)) return { state: "ended" };
  if (s.settings.sharingPaused) return { state: "paused" };
  return { state: "open", week: weekFor(s, l) };
}

/** The week itself, also shown to Elder before she says yes. */
export function weekFor(s: State, l: Pick<SitterLink, "days" | "endsAt" | "meds" | "notes">): SitterWeek {
  const today = todayOf(s);
  const end = l.endsAt ? new Date(l.endsAt) : new Date(clock(s).getTime() + l.days * 86_400_000);
  const dates = Array.from({ length: MAX_DAYS + 1 }, (_, i) => ymd(addDays(new Date(`${today}T12:00:00`), i))).filter((d) => d <= ymd(end)).slice(0, MAX_DAYS);
  const roleName = (id?: string | null) => { const m = member(s, id); return m ? ROLE_NAME[m.role] : "Someone"; };
  const days = dates.map((date): SitterDay => {
    const visits = [
      ...visitsOn(s, date).map((v) => ({ t: v.start, x: `${roleName(v.by)} visits, ${fmtTime(v.start)} to ${fmtTime(v.end)}` })),
      ...shiftForDay(s, date).filter((sh) => sh.accepted && member(s, sh.caregiverId)?.status === "active").map((sh) => ({ t: sh.start, x: `${roleName(sh.caregiverId)} is here, ${fmtTime(sh.start)} to ${fmtTime(sh.end)}` })),
      // Only the time: what an appointment is for could say something about her health. A private one isn't there at all.
      ...s.appointments.filter((a) => a.date === date && a.status === "scheduled" && !a.elderPrivate).map((a) => ({ t: a.time, x: `Appointment, ${fmtTime(a.time)}` })),
    ].sort((a, b) => a.t.localeCompare(b.t)).map((v) => v.x);
    const tasks = tasksFor(s, date).filter((t) => t.task.recurrence !== "once" && t.task.icon !== "pill").sort((a, b) => a.task.time.localeCompare(b.task.time)).map((t) => `${t.task.title}, ${fmtTime(t.task.time)}`);
    const meds = l.meds ? s.meds.filter((m) => !m.stopped && !m.paused && !m.prn).flatMap((m) => m.times.map((t) => ({ t, x: `${m.name} ${m.strength}, ${m.dose}, ${fmtTime(t)}` }))).sort((a, b) => a.t.localeCompare(b.t)).map((m) => m.x) : [];
    return { date, visits, tasks, meds };
  });
  const contacts = s.members.filter((m) => m.status === "active" && m.role !== "elder" && s.settings.escalation.includes(m.id) && m.phone).map((m) => ({ role: ROLE_NAME[m.role], phone: m.phone }));
  const since = addDays(clock(s), -7).toISOString();
  const notes = l.notes ? s.notes.filter((n) => n.visibility === "everyone" && n.at >= since).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5).map((n) => n.text) : [];
  return { until: end.toISOString(), days, contacts, notes, showsMeds: l.meds };
}

/** CC-605 AC2, AC3: an opening is listed with its time. Reloading within five minutes is the same opening. */
export function openedLink(s: State, code: string | undefined): boolean {
  const l = code ? list(s).find((x) => x.code === code) : undefined;
  if (!l || !isLive(s, l) || s.settings.sharingPaused) return false;
  const last = l.opens.at(-1);
  if (last && clock(s).getTime() - Date.parse(last) < OPEN_GAP_MS) return false;
  l.opens = [...l.opens, iso(s)].slice(-50);
  // The opener has no account, so the log's "who" is the link itself.
  audit(s, SITTER_ACTOR, "viewed", "this week, through the sitter link");
  return true;
}
/** Not a member: the access history shows this as "Someone". */
export const SITTER_ACTOR = "sitter-link";
