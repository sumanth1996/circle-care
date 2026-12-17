import type { CheckinItemKey, CheckinItem, State, VisitCheckin } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { roleOf } from "./policy";
import { clock, member, nameOf, personaOf, todayOf } from "./selectors";
import { toMin, uid } from "../lib/time";
import { ELDER } from "./demo";

// Sprint 47: visit check-ins (CC-364, CC-365).
// CC-364: after a visit ends, whoever visited can note what they noticed: five everyday items, each All fine or
// Noticed something, with a short note. Every item is optional. Nobody sees it until Elder decides.
// CC-365: Elder reads it in large text and picks Share with Guardian, Share with… (people she picks) or Keep private.
// After 3 days with no choice it stays private and Elder gets one reminder. A Guardian with verified legal authority
// sees a check-in after Elder has opened it, when Elder turned that on in her Privacy Center and didn't keep it
// private. Every view is logged, with who and when only.

export const CHECKIN_ITEMS: { key: CheckinItemKey; label: string; hint: string }[] = [
  { key: "meals", label: "Meals and food at home", hint: "Is there food in the house? Were meals eaten?" },
  { key: "medicines", label: "Medicines", hint: "Are the pill boxes being used as planned?" },
  { key: "mail", label: "Mail and bills", hint: "Is mail or paperwork piling up?" },
  { key: "upkeep", label: "Home upkeep", hint: "Anything broken, unsafe or needing a hand?" },
  { key: "mood", label: "Mood", hint: "How did the visit feel?" },
];
export const NOTE_MAX = 200;
/** Days Elder has to choose before it stays private. */
export const DECIDE_DAYS = 3;
/** How long after a visit its visitor can still add a check-in. */
export const CHECKIN_WINDOW_DAYS = 7;

export const FINE = "All fine";
export const NOTICED = "Noticed something";
export const SHARE_GUARDIAN = "Share with Guardian";
export const SHARE_PEOPLE = "Share with…";
export const KEEP_PRIVATE = "Keep private";
export const NOT_SHARED_YET = "Not shared until Elder decides";

const iso = (s: State) => clock(s).toISOString();
const DAY = 86_400_000;

/** Whether a visit on the plan has ended. */
export function visitEnded(s: State, v: { date: string; end: string }) {
  const today = todayOf(s);
  if (v.date < today) return true;
  if (v.date > today) return false;
  const now = clock(s);
  return now.getHours() * 60 + now.getMinutes() >= toMin(v.end);
}

const checkinFor = (s: State, visitId: string) => (s.visitCheckins ?? []).find((c) => c.visitId === visitId);

/** CC-364: the ended visits `me` made in the last week that have no check-in yet, newest first. */
export function visitsToCheckIn(s: State, me: string) {
  const since = new Date(clock(s).getTime() - CHECKIN_WINDOW_DAYS * DAY).toISOString().slice(0, 10);
  return (s.familyVisits ?? [])
    .filter((v) => v.by === me && !v.removedAt && v.date >= since && visitEnded(s, v) && !checkinFor(s, v.id))
    .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
}

/** Why a check-in can't be saved, or null. */
export function checkinProblem(items: Partial<Record<CheckinItemKey, CheckinItem>>): string | null {
  const answered = Object.values(items).filter(Boolean) as CheckinItem[];
  if (!answered.length) return "Answer at least one item, or skip the check-in.";
  if (answered.some((i) => (i.note ?? "").trim().length > NOTE_MAX)) return `Keep each note to ${NOTE_MAX} characters.`;
  if (answered.some((i) => i.status !== "fine" && i.status !== "noticed")) return "Pick All fine or Noticed something.";
  return null;
}

/** CC-364: the visitor saves their check-in. It goes to Elder alone. */
export function addCheckin(s: State, by: string, visitId: string, items: Partial<Record<CheckinItemKey, CheckinItem>>): VisitCheckin | null {
  if (!allowed(s, by, "write", "visitCheckins")) return null;
  const v = (s.familyVisits ?? []).find((x) => x.id === visitId);
  if (!v || v.by !== by || v.removedAt || !visitEnded(s, v) || checkinFor(s, visitId) || checkinProblem(items)) {
    audit(s, by, "denied", "add a visit check-in");
    return null;
  }
  const clean: Partial<Record<CheckinItemKey, CheckinItem>> = {};
  for (const { key } of CHECKIN_ITEMS) {
    const i = items[key];
    if (!i) continue;
    const note = (i.note ?? "").trim();
    clean[key] = { status: i.status, ...(note ? { note } : {}) };
  }
  const c: VisitCheckin = { id: uid("vc"), visitId, by, at: iso(s), items: clean, sharedWith: [], views: [] };
  (s.visitCheckins ??= []).push(c);
  audit(s, by, "created", "a visit check-in");
  pushAlert(s, { to: ["elder"], severity: "info", title: "You have a visit note in Circle Care", detail: `${nameOf(s, by)} left a note after their visit. Only you can see it until you decide.`, link: "/app/elder/visit-checkins", key: `vc-${c.id}` });
  return c;
}

/** Active guardians with verified legal authority. */
export const legalGuardians = (s: State) => s.members.filter((m) => m.status === "active" && m.role === "guardian" && m.verification === "verified").map((m) => m.id);

/** CC-365: who may read a check-in. */
export function canReadCheckin(s: State, who: string, c: VisitCheckin): boolean {
  if (who === ELDER || roleOf(s, who) === "elder") return true;
  if (!roleOf(s, who)) return false;
  if (who === c.by) return true;
  if (c.sharedWith.includes(who)) return true;
  if (c.elderSeenAt && c.decision !== "private" && s.settings.checkinsToLegalGuardian && legalGuardians(s).includes(who)) return true;
  return false;
}

/** Check-ins `who` may read, newest first. */
export const checkinsFor = (s: State, who: string) =>
  (s.visitCheckins ?? []).filter((c) => canReadCheckin(s, who, c)).sort((a, b) => b.at.localeCompare(a.at));

/** Elder's check-ins still waiting for her choice. */
export const checkinsToDecide = (s: State) => (s.visitCheckins ?? []).filter((c) => !c.decision).sort((a, b) => b.at.localeCompare(a.at));

/** CC-365: someone opens a check-in. Elder's first look is recorded; every view is logged (who and when only). */
export function viewCheckin(s: State, who: string, id: string): boolean {
  const c = (s.visitCheckins ?? []).find((x) => x.id === id);
  if (!c || !canReadCheckin(s, who, c)) {
    audit(s, who, "denied", "read a visit check-in");
    return false;
  }
  const now = iso(s);
  if (roleOf(s, who) === "elder" && !c.elderSeenAt) c.elderSeenAt = now;
  const last = c.views[c.views.length - 1];
  // One record per person per minute, so a page that re-renders doesn't flood the log.
  if (!(last && last.by === who && Date.parse(now) - Date.parse(last.at) < 60_000)) {
    c.views.push({ by: who, at: now });
    audit(s, who, "viewed", "a visit check-in");
  }
  return true;
}

/** CC-365: Elder decides who sees it. `people` is used for Share with…. */
export function decideCheckin(s: State, by: string, id: string, decision: NonNullable<VisitCheckin["decision"]>, people: string[] = []): boolean {
  if (!allowed(s, by, "respond", "visitCheckins")) return false;
  const c = (s.visitCheckins ?? []).find((x) => x.id === id);
  if (!c) return false;
  const active = new Set(s.members.filter((m) => m.status === "active" && m.role !== "elder").map((m) => m.id));
  let shared: string[] = [];
  if (decision === "guardian") shared = s.members.filter((m) => m.status === "active" && m.role === "guardian").map((m) => m.id);
  else if (decision === "people") {
    shared = [...new Set(people)].filter((p) => active.has(p));
    if (!shared.length) return false;
  }
  c.decision = decision;
  c.decidedAt = iso(s);
  c.sharedWith = shared;
  delete c.defaultedAt;
  if (!c.elderSeenAt) c.elderSeenAt = c.decidedAt;
  audit(s, by, "updated", decision === "private" ? "kept a visit check-in private" : "shared a visit check-in");
  for (const p of shared) {
    const persona = personaOf(p);
    if (persona && p !== c.by) pushAlert(s, { to: [persona], severity: "info", title: "Elder shared a visit note with you", detail: `A note from ${nameOf(s, c.by)}'s visit is ready to read.`, link: `/app/${persona}/visit-checkins`, key: `vc-share-${c.id}-${p}` });
  }
  return true;
}

/** CC-365: after 3 days with no choice, a check-in stays private and Elder gets one reminder. Runs in evaluate. */
export function runCheckinDefaults(s: State) {
  const now = clock(s).getTime();
  for (const c of s.visitCheckins ?? []) {
    if (c.decision || Date.parse(c.at) + DECIDE_DAYS * DAY > now) continue;
    c.decision = "private";
    c.defaultedAt = new Date(now).toISOString();
    c.sharedWith = [];
    pushAlert(s, { to: ["elder"], severity: "info", title: "A visit note stayed private", detail: "You didn't choose who sees a visit note, so it stays private. You can still share it.", link: "/app/elder/visit-checkins", key: `vc-default-${c.id}` });
  }
}

/** Plain words for who a check-in reached. */
export function sharedLabel(s: State, c: VisitCheckin) {
  if (!c.decision) return NOT_SHARED_YET;
  if (c.decision === "private") return c.defaultedAt ? "Kept private (no choice after 3 days)" : "Kept private";
  const names = c.sharedWith.map((id) => member(s, id)?.short ?? "Someone");
  return names.length ? `Shared with ${names.join(", ")}` : "Kept private";
}

/** CC-365: Elder's Privacy Center switch for legal-authority Guardians. */
export function setCheckinsToLegalGuardian(s: State, by: string, on: boolean): boolean {
  if (roleOf(s, by) !== "elder") { audit(s, by, "denied", "change visit note sharing"); return false; }
  s.settings.checkinsToLegalGuardian = on;
  audit(s, by, "updated", on ? "let her legal guardian read visit notes" : "stopped her legal guardian reading visit notes");
  return true;
}

/* ---------- Sprint 53, CC-474: Same as last visit ---------- */

/**
 * The answers from this visitor's own most recent check-in, so a routine visit is quick to record. Only the All fine
 * or Noticed something choices come across: notes always start empty (AC2). Nothing is saved until they tap Save,
 * and each answer can still be changed or cleared. Someone else's check-in is never read here.
 */
export function lastAnswers(s: State, me: string): Partial<Record<CheckinItemKey, CheckinItem>> | null {
  const mine = (s.visitCheckins ?? []).filter((c) => c.by === me).sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!mine) return null;
  const out: Partial<Record<CheckinItemKey, CheckinItem>> = {};
  for (const { key } of CHECKIN_ITEMS) { const i = mine.items[key]; if (i) out[key] = { status: i.status }; }
  return Object.keys(out).length ? out : null;
}
