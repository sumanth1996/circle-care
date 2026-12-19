import type { Member, OnCallNight, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, todayOf } from "./selectors";
import { addDays, fmtShortDay, minutesOfDay, toMin, uid, ymd } from "../lib/time";

// Sprint 58: on-call evenings (CC-537, CC-538). Dummy profiles only, role names only, never a health detail.
// CC-537: Guardian puts one member on call for an evening in the "On call" rota. The circle's homes and Elder's home show
// "On call tonight" with that member's role. With no one set for tonight, from 5 PM in the circle's time (Pacific) the
// evening reads "Nobody yet". The rota and the card each carry one plain line: this is not an emergency service. Every
// change is audited.
// CC-538: the person on call taps "Offer this night"; another member who can be on call takes it, the rota changes and
// Guardian gets one in-app note. Nobody took it by 4 PM that day: it stays with them and Guardian is told once. The 4 PM
// lapse is worked out whenever the rota is read (offerLapsed); there is no separate timer. The rules engine that runs
// on every read and change (store.evaluate) sends Guardian's one note.

export const ROTA_DAYS = 7;
export const EVENING_FROM = "17:00";
export const OFFER_UNTIL = "16:00";

export const NOT_EMERGENCY = "This is not an emergency service. In an emergency, call 911.";
export const NOBODY_YET = "Nobody yet";
export const NOT_SET = "Not set";

/** The name a role goes by on screen. */
export const ROLE_NAME: Record<Member["role"], string> = { elder: "Elder", guardian: "Guardian", family: "Family member", pro: "Caregiver" };
export const roleName = (s: State, id?: string | null) => { const m = member(s, id); return m ? ROLE_NAME[m.role] : "Someone"; };

const iso = (s: State) => clock(s).toISOString();
const dayAfter = (date: string, n: number) => ymd(addDays(new Date(`${date}T12:00:00`), n));

/** The evenings on the rota, today first. */
export const rotaDates = (s: State) => Array.from({ length: ROTA_DAYS }, (_, i) => dayAfter(todayOf(s), i));

/** Who can be on call: active members other than Elder. */
export const onCallPeople = (s: State) => s.members.filter((m) => m.status === "active" && m.role !== "elder");
const canBeOnCall = (s: State, id: string) => onCallPeople(s).some((m) => m.id === id);

export const nightOn = (s: State, date: string) => (s.onCall ?? []).find((n) => n.date === date);

/** CC-538: an offer still waiting: not taken, not withdrawn, not lapsed, and before 4 PM on its day. */
export function offerOpen(s: State, n: OnCallNight) {
  const o = n.offer;
  return !!o && !o.takenBy && !o.withdrawnAt && !o.lapsedAt && !offerLapsed(s, n);
}

/** CC-538 AC2: an untaken offer lapses at 4 PM on its day, checked when read. */
export function offerLapsed(s: State, n: OnCallNight) {
  const o = n.offer;
  if (!o || o.takenBy || o.withdrawnAt) return false;
  if (o.lapsedAt) return true;
  const today = todayOf(s);
  return n.date < today || (n.date === today && minutesOfDay(clock(s)) >= toMin(OFFER_UNTIL));
}

export type NightState =
  | { kind: "set"; memberId: string; role: string; offered: boolean }
  | { kind: "nobody" }
  | { kind: "open" };

/** CC-537: one evening as the circle sees it. Tonight with no one, from 5 PM, is "Nobody yet". */
export function nightState(s: State, date: string): NightState {
  const n = nightOn(s, date);
  if (n && canBeOnCall(s, n.memberId)) return { kind: "set", memberId: n.memberId, role: roleName(s, n.memberId), offered: offerOpen(s, n) };
  if (date === todayOf(s) && minutesOfDay(clock(s)) >= toMin(EVENING_FROM)) return { kind: "nobody" };
  return { kind: "open" };
}

/** The words for an evening on the rota. */
export function nightWords(st: NightState) {
  return st.kind === "set" ? st.role : st.kind === "nobody" ? NOBODY_YET : NOT_SET;
}

/** CC-537: the card on the homes. Null when the viewer may not see the rota. */
export function tonightFor(s: State, viewer: string): NightState | null {
  if (!can(s, viewer, "read", "onCall")) return null;
  return nightState(s, todayOf(s));
}

/** CC-537 AC1: Guardian puts a member on call for an evening, or clears it with "". Audited either way. */
export function setOnCall(s: State, by: string, date: string, memberId: string): boolean {
  if (!allowed(s, by, "write", "onCall")) return false;
  if (!rotaDates(s).includes(date)) { audit(s, by, "denied", "set who is on call outside the rota's week"); return false; }
  if (memberId && !canBeOnCall(s, memberId)) { audit(s, by, "denied", "put someone on call who isn't in the circle"); return false; }
  const n = nightOn(s, date);
  if (!memberId) {
    if (!n) return false;
    s.onCall = (s.onCall ?? []).filter((x) => x.id !== n.id);
    audit(s, by, "removed", "who is on call one evening");
    return true;
  }
  if (n) {
    n.memberId = memberId;
    n.by = by;
    n.at = iso(s);
    delete n.offer;
  } else {
    s.onCall = [...(s.onCall ?? []), { id: uid("oc"), date, memberId, by, at: iso(s) }];
  }
  audit(s, by, n ? "updated" : "created", `who is on call one evening (${roleName(s, memberId)})`);
  return true;
}

/** Whether it's still before 4 PM on that evening's day. */
const beforeCutoff = (s: State, date: string) => date > todayOf(s) || (date === todayOf(s) && minutesOfDay(clock(s)) < toMin(OFFER_UNTIL));

/** CC-538: whether the person on call may offer that evening now: theirs, before 4 PM that day, not already offered. */
export function canOffer(s: State, date: string, me: string) {
  const n = nightOn(s, date);
  return !!n && n.memberId === me && canBeOnCall(s, me) && beforeCutoff(s, date) && !offerOpen(s, n) && can(s, me, "respond", "onCall");
}

/** CC-538 AC1: the person on call offers their evening to the circle. Only before 4 PM that day. */
export function offerNight(s: State, by: string, date: string): boolean {
  if (!allowed(s, by, "respond", "onCall")) return false;
  const n = nightOn(s, date);
  if (!n || n.memberId !== by) { audit(s, by, "denied", "offer an on-call evening that isn't theirs"); return false; }
  if (!beforeCutoff(s, date) || offerOpen(s, n)) return false;
  n.offer = { by, at: iso(s) };
  audit(s, by, "updated", "an on-call evening (offered to the circle)");
  return true;
}

/** The person who offered takes the offer back. */
export function withdrawOffer(s: State, by: string, date: string): boolean {
  const n = nightOn(s, date);
  if (!n || !n.offer || n.offer.by !== by || !offerOpen(s, n)) { audit(s, by, "denied", "take back an on-call offer"); return false; }
  n.offer.withdrawnAt = iso(s);
  audit(s, by, "updated", "an on-call evening (offer withdrawn)");
  return true;
}

export type TakeResult = { ok: true } | { ok: false; heldBy?: string };

/** CC-538 AC1: another member takes an offered evening. The first to take it wins; Guardian gets one note. */
export function takeNight(s: State, by: string, date: string): TakeResult {
  if (!allowed(s, by, "respond", "onCall")) return { ok: false };
  const n = nightOn(s, date);
  if (!n || !n.offer) { audit(s, by, "denied", "take an on-call evening that wasn't offered"); return { ok: false }; }
  if (n.offer.takenBy) return { ok: false, heldBy: n.memberId };
  if (!offerOpen(s, n) || n.offer.by === by || !canBeOnCall(s, by)) { audit(s, by, "denied", "take an on-call evening"); return { ok: false }; }
  const from = n.memberId;
  n.offer.takenBy = by;
  n.offer.takenAt = iso(s);
  n.memberId = by;
  audit(s, by, "updated", "an on-call evening (taken)");
  pushAlert(s, {
    key: `oncall-taken-${n.id}-${n.offer.takenAt}`, to: ["guardian"], severity: "info", title: "Update from Circle Care",
    detail: `${roleName(s, by)} took the on-call evening on ${fmtShortDay(date)} from ${roleName(s, from)}.`, link: "/app/guardian/on-call",
  });
  return { ok: true };
}

/** CC-538 AC2: once an untaken offer lapses, Guardian is told once that the evening stays with the person on call. */
export function runOnCall(s: State) {
  for (const n of s.onCall ?? []) {
    if (!n.offer || n.offer.lapsedAt || !offerLapsed(s, n)) continue;
    n.offer.lapsedAt = iso(s);
    pushAlert(s, {
      key: `oncall-lapsed-${n.id}-${n.offer.at}`, to: ["guardian"], severity: "info", title: "Update from Circle Care",
      detail: `Nobody took the on-call evening on ${fmtShortDay(n.date)}, so it stays with ${roleName(s, n.memberId)}.`, link: "/app/guardian/on-call",
    });
  }
  // Evenings more than two weeks old leave the rota.
  const oldest = dayAfter(todayOf(s), -14);
  if ((s.onCall ?? []).some((n) => n.date < oldest)) s.onCall = (s.onCall ?? []).filter((n) => n.date >= oldest);
}

/** Whether a member is the one on call that evening. */
export const isMine = (s: State, date: string, me: string) => nightOn(s, date)?.memberId === me;

/** Whether this viewer may take that evening's offer. */
export function canTake(s: State, date: string, me: string) {
  const n = nightOn(s, date);
  return !!n && offerOpen(s, n) && n.offer!.by !== me && canBeOnCall(s, me) && can(s, me, "respond", "onCall") && roleOf(s, me) !== "elder";
}
