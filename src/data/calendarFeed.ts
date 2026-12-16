import type { FeedKind, FeedLogEntry, State } from "./types";
import { audit, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock, shiftForDay, todayOf } from "./selectors";
import { canSeeAppointment } from "./apptPrivacy";
import { sha256 } from "../lib/sha256";
import { addDays, uid, ymd } from "../lib/time";
import { CIRCLE_DEFAULT_ZONE, instantIn } from "../lib/timeZones";

// Sprint 49, CC-388: a private calendar feed link.
// Each member turns on "My calendar feed" and copies a private link for their own calendar app. The feed holds only
// what's assigned or shared to them: Elder and Guardian see the circle's events, a family member their own visits,
// calls and the appointments they take Elder to, a caregiver their own shifts. Titles are generic ("Care
// appointment", "Visit with Elder", "Care shift"): no medicine, doctor or place. A visit Elder keeps private (CC-109)
// or anything she doesn't share is left out. Only a hash of the link is kept and it's never logged, so it's shown
// once, when it's made. A wrong link, or one that was turned off, finds nothing.
// Demo limit: the circle's data lives on this device, so the link opens in this same browser only. In production the
// same feed builder runs in the API behind the hashed token, served with Cache-Control: no-store.
//
// Sprint 49, CC-390: Elder chooses which kinds of event may go into anyone's feed. Each kind she turns off leaves every
// feed at once; with all off, every feed says "Elder has paused calendar feeds".

export const KINDS: { key: FeedKind; label: string; title: string }[] = [
  { key: "appointments", label: "Appointments", title: "Care appointment" },
  { key: "visits", label: "Family visits", title: "Visit with Elder" },
  { key: "shifts", label: "Care shifts", title: "Care shift" },
  { key: "calls", label: "Weekly calls", title: "Call with Elder" },
];
export const PAUSED = "Elder has paused calendar feeds.";
export const DAYS_AHEAD = 30;

export const feedKinds = (s: State): FeedKind[] => s.settings.feedKinds ?? KINDS.map((k) => k.key);

/** CC-390: only Elder chooses the kinds. The change applies to every feed at once and is logged. */
export function setFeedKind(s: State, by: string, kind: FeedKind, on: boolean) {
  if (roleOf(s, by) !== "elder" || !KINDS.some((k) => k.key === kind)) { audit(s, by, "denied", "change calendar feed choices"); return false; }
  const now = new Set(feedKinds(s));
  if (on) now.add(kind); else now.delete(kind);
  s.settings.feedKinds = KINDS.map((k) => k.key).filter((k) => now.has(k));
  audit(s, by, "updated", `calendar feeds (${KINDS.find((k) => k.key === kind)!.label} ${on ? "on" : "off"})`);
  return true;
}

/** A fresh private link token (48 hex characters). Made on the device and shown once. */
export const newFeedToken = () => {
  const b = new Uint8Array(24);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
};

/** Sprint 52, CC-389: the label on the button that replaces a link, and what it says once pressed. */
export const RESET_LABEL = "Reset link";
export const RESET_DONE = "New link made. The old link stopped working.";

/** Sprint 52, CC-389: note who made, reset or turned off whose feed, and when. Never the link. */
export function logFeed(s: State, memberId: string, what: FeedLogEntry["what"], by: string) {
  (s.feedLog ??= []).push({ id: uid("fl"), memberId, what, by, at: clock(s).toISOString() });
  if (s.feedLog.length > 200) s.feedLog.splice(0, s.feedLog.length - 200);
}

/** CC-388: turn the feed on, or (CC-389) reset it: the old link stops at once. Returns the token to show once. */
export function turnOnFeed(s: State, by: string, token = newFeedToken()): string | null {
  if (!allowed(s, by, "write", "calendarFeed")) return null;
  if (!/^[0-9a-f]{48}$/.test(token)) { audit(s, by, "denied", "make a calendar feed link (not valid)"); return null; }
  const reset = !!s.calendarFeeds?.[by];
  (s.calendarFeeds ??= {})[by] = { tokenHash: sha256(token), createdAt: clock(s).toISOString() };
  audit(s, by, reset ? "updated" : "created", reset ? "my calendar feed link (reset)" : "my calendar feed link");
  logFeed(s, by, reset ? "reset" : "created", by);
  return token;
}

/** Turn it off: the old link stops working at once. */
export function turnOffFeed(s: State, by: string) {
  if (!s.calendarFeeds?.[by]) return false;
  delete s.calendarFeeds[by];
  audit(s, by, "removed", "my calendar feed link");
  logFeed(s, by, "off", by);
  return true;
}

/** Sprint 52, CC-389: someone left the circle or was removed, so their link stops at once. */
export function endFeedFor(s: State, memberId: string, by: string) {
  if (!s.calendarFeeds?.[memberId]) return false;
  delete s.calendarFeeds[memberId];
  logFeed(s, memberId, "left", by);
  return true;
}

/** Sprint 52, CC-389: feed activity, newest first. Each person sees their own; Guardian sees everyone's (who and when). */
export function feedActivity(s: State, viewer: string, limit = 20): FeedLogEntry[] {
  const role = roleOf(s, viewer);
  if (!role) return [];
  return (s.feedLog ?? []).filter((e) => role === "guardian" || e.memberId === viewer).slice(-limit).reverse();
}

export const FEED_WHAT: Record<FeedLogEntry["what"], string> = {
  created: "turned on a feed link", reset: "reset the feed link", off: "turned the feed off", left: "feed link stopped (left the circle)",
};

export const feedOn = (s: State, who: string) => !!s.calendarFeeds?.[who];

/** Whose feed a token opens, or null. Compared by hash; the token itself is never stored. */
export function ownerOf(s: State, token: string): string | null {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const h = sha256(token);
  const hit = Object.entries(s.calendarFeeds ?? {}).find(([, f]) => f.tokenHash === h);
  if (!hit || !roleOf(s, hit[0]) || !can(s, hit[0], "read", "calendarFeed")) return null;
  return hit[0];
}

export interface FeedEvent { uid: string; kind: FeedKind; title: string; start: Date; end: Date }

/** The events in one member's feed, for the next 30 days, soonest first. */
export function feedEvents(s: State, who: string): FeedEvent[] | "paused" {
  const kinds = feedKinds(s);
  if (!kinds.length) return "paused";
  const role = roleOf(s, who);
  if (!role) return [];
  const zone = s.members.find((m) => m.id === s.elderId)?.timeZone ?? CIRCLE_DEFAULT_ZONE;
  const today = todayOf(s);
  const last = ymd(addDays(clock(s), DAYS_AHEAD));
  const inRange = (d: string) => d >= today && d <= last;
  const ev = (kind: FeedKind, id: string, date: string, start: string, end: string): FeedEvent => {
    const st = instantIn(zone, date, start);
    let en = instantIn(zone, date, end);
    if (en <= st) en = new Date(st.getTime() + 30 * 60_000);
    return { uid: `${kind}-${id}-${date}@circlecare`, kind, title: KINDS.find((k) => k.key === kind)!.title, start: st, end: en };
  };
  const out: FeedEvent[] = [];
  const all = role === "elder" || role === "guardian";
  if (kinds.includes("appointments")) {
    for (const a of s.appointments) {
      if (a.status !== "scheduled" || !inRange(a.date) || !canSeeAppointment(s, who, a)) continue;
      if (!all && a.escortId !== who) continue;
      // CC-109: a private visit stays out of every feed, Elder's own included, so it can't leak from a shared calendar.
      if (a.elderPrivate) continue;
      const endMin = Number(a.time.slice(0, 2)) * 60 + Number(a.time.slice(3)) + a.durationMin;
      out.push(ev("appointments", a.id, a.date, a.time, `${String(Math.floor(endMin / 60) % 24).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`));
    }
  }
  if (kinds.includes("visits") && can(s, who, "read", "visits")) {
    for (const v of s.familyVisits ?? []) if (!v.removedAt && inRange(v.date) && (all || v.by === who)) out.push(ev("visits", v.id, v.date, v.start, v.end));
  }
  if (kinds.includes("shifts") && can(s, who, "read", "schedule")) {
    for (let i = 0; i <= DAYS_AHEAD; i++) {
      const date = ymd(addDays(clock(s), i));
      for (const sh of shiftForDay(s, date)) if (sh.caregiverId && sh.accepted && (all || sh.caregiverId === who)) out.push(ev("shifts", sh.id, date, sh.start, sh.end));
    }
  }
  if (kinds.includes("calls") && can(s, who, "read", "weeklyCalls")) {
    for (const c of s.weeklyCalls ?? []) {
      if (c.stoppedAt || (!all && c.by !== who)) continue;
      for (let i = 0; i <= DAYS_AHEAD; i++) {
        const d = addDays(clock(s), i);
        const date = ymd(d);
        if (d.getDay() === c.day && !c.skipped.includes(date)) {
          const m = Number(c.time.slice(0, 2)) * 60 + Number(c.time.slice(3)) + 20;
          out.push(ev("calls", c.id, date, c.time, `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`));
        }
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** The feed as an iCalendar file. Generic titles only. */
export function toIcs(events: FeedEvent[] | "paused", now: Date) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Circle Care//Calendar feed//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Circle Care"];
  if (events !== "paused") {
    for (const e of events) lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(e.start)}`, `DTEND:${icsDate(e.end)}`, `SUMMARY:${e.title}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
