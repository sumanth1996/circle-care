import type { State, HelpKind, HelpRequest, Member, TextInvite, TextKind, TextMessage } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can } from "./policy";
import { activeSos, clock, member, nameOf, todayOf } from "./selectors";
import { phiHint } from "./everyday";
import { canSeeHelp, claimHelp, finishHelp, releaseHelp } from "./help";
import { addDays, at as atTime, dayNames, fmtTime, minutesOfDay, toMin, uid } from "../lib/time";
import { ELDER, GUARDIAN } from "./demo";

// Sprint 45, CC-223 – CC-225: family members who get Circle Care only by text. There's no app and no sign-in.
//
// The texting provider isn't chosen yet (it needs a signed BAA and counsel's review), so texting is simulated: every
// text goes through one gateway, `sendText`, into `state.texts`, and replies come back through `receiveText`. In the
// demo, YES, STOP, HELP and DONE buttons stand in for the member's phone. Swapping in a real provider means replacing
// these two functions; nothing else changes.
//
// The rules: Guardian adds someone with their phone number; nothing is sent until Elder approves. The welcome text
// names Circle Care and Guardian and says how to stop. YES joins (the consent is kept in the audit log), STOP leaves
// and tells Guardian, and the invite lapses after 7 days. Texts never carry a link, a code or a health detail: each
// one goes through the same health-detail check as the family chat and is held back if anything is found. At most
// one text a day that isn't urgent; none while Elder has paused sharing, except an SOS.

export const LAPSE_DAYS = 7;
/** Texts that aren't urgent go out only between these times. */
export const DAY_START = "08:00";
export const DAY_END = "20:00";
export const RECAP_AT = "18:00";
export const NAME_MAX = 60;
export const RELATIONS = ["Son", "Daughter", "Neighbor", "Friend", "Other family"];
/** Replies the gateway understands. Anything else gets the short how-to. */
export const REPLIES = ["YES", "DONE", "HELP", "STOP"] as const;
export type Reply = (typeof REPLIES)[number];

const NON_URGENT: TextKind[] = ["request", "recap"];
const LINK_OR_CODE = /(https?:\/\/|www\.|\.(com|org|net|io|ly)\b|\b\d{4,8}\b)/i;
/** Phone numbers are allowed (an SOS text gives Guardian's), so they're taken out before looking for a code. */
const PHONE = /(\+?1[\s.-]?)?(\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]\d{4}/g;

const invitesOf = (s: State) => s.textInvites ?? [];
const textsOf = (s: State) => s.texts ?? [];
const iso = (s: State) => clock(s).toISOString();
const guardianName = (s: State) => member(s, GUARDIAN)?.name ?? nameOf(s, GUARDIAN);

export const isTextMember = (s: State, id: string) => !!member(s, id)?.textOnly;
export const textMembers = (s: State) => s.members.filter((m) => m.textOnly);
export const activeTextMembers = (s: State) => s.members.filter((m) => m.textOnly && m.status === "active");
export const inviteFor = (s: State, memberId: string) => [...invitesOf(s)].reverse().find((i) => i.memberId === memberId);
export const threadFor = (s: State, memberId: string) => textsOf(s).filter((t) => t.memberId === memberId);

/** "Ride, Tue 10:30 AM": a request text shows only the kind and the time, never the note or where. */
const KIND_TEXT: Record<HelpKind, string> = { ride: "Ride", groceries: "Groceries", company: "Company", visit: "Visit", phone: "Phone help", other: "A hand" };
export const requestLine = (r: HelpRequest) => `${KIND_TEXT[r.kind]}, ${dayNames[atTime(r.date, "12:00").getDay()]} ${r.anyTime ? "any time" : fmtTime(r.time)}`;

/* ---------------- The gateway (simulated) ---------------- */

/**
 * The one way a text leaves Circle Care. It refuses a link or a code, and runs the family chat's health-detail check:
 * a text that might hold a health detail is held back, never sent, and Guardian is told.
 */
export function sendText(s: State, memberId: string, kind: TextKind, body: string, extra: Partial<Pick<TextMessage, "helpId" | "sosId">> = {}): TextMessage | null {
  const m = member(s, memberId);
  if (!m?.textOnly || m.status === "revoked") return null;
  const held = LINK_OR_CODE.test(body.replace(PHONE, "")) || phiHint(s, body).length > 0;
  const t: TextMessage = { id: uid("txt"), memberId, dir: "out", kind, body, at: iso(s), ...extra, ...(held ? { held: true } : {}) };
  s.texts = [...textsOf(s), t];
  if (held) {
    audit(s, "system", "denied", "a text that may hold a health detail (held back)");
    pushAlert(s, { key: `text-held-${t.id}`, to: ["guardian"], severity: "warning", title: "Update from Circle Care", detail: `A text to ${m.short} wasn't sent because it may hold a health detail.`, link: "/app/guardian/text-members" });
  }
  return t;
}

/** Texts that aren't urgent and that Circle Care started (not replies), sent to one member today. */
function unaskedToday(s: State, memberId: string) {
  const today = todayOf(s);
  return threadFor(s, memberId).filter((t) => t.dir === "out" && !t.held && NON_URGENT.includes(t.kind) && toLocalDay(t.at) === today).length;
}
const toLocalDay = (isoAt: string) => { const d = new Date(isoAt); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const inDaytime = (s: State) => { const n = minutesOfDay(clock(s)); return n >= toMin(DAY_START) && n < toMin(DAY_END); };

/* ---------------- CC-223: adding someone by text ---------------- */

export type TextMemberInput = { name: string; phone: string; relation: string };

const phoneOk = (p: string) => p.replace(/\D/g, "").length >= 10;

/** Guardian adds someone by text. They join the circle as a family member, pending until Elder approves and they reply YES. */
export function addTextMember(s: State, by: string, input: TextMemberInput): Member | null {
  if (by !== GUARDIAN) { audit(s, by, "denied", "write textMembers"); return null; }
  if (!allowed(s, by, "write", "textMembers")) return null;
  const name = input.name.trim().slice(0, NAME_MAX);
  const phone = input.phone.trim().slice(0, 20);
  if (!name || !phoneOk(phone)) return null;
  if (s.members.some((m) => m.status !== "revoked" && m.phone.replace(/\D/g, "") === phone.replace(/\D/g, ""))) return null;
  const relation = RELATIONS.includes(input.relation) ? input.relation : "Other family";
  const colors = ["#FF9F0A", "#30B0C7", "#AF52DE", "#34C759"];
  const m: Member = {
    id: uid("m"), name, short: name.split(" ")[0], role: "family", relation: `${relation} · By text`, phone, color: colors[textMembers(s).length % colors.length],
    status: "pending", invitedAt: iso(s), textOnly: true,
  };
  s.members.push(m);
  const inv: TextInvite = { id: uid("ti"), memberId: m.id, by, at: iso(s) };
  s.textInvites = [...invitesOf(s), inv];
  audit(s, by, "created", `a text invite for ${m.name}, waiting for Elder`);
  pushAlert(s, { key: `text-invite-${inv.id}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} would like to add ${m.short} to your circle by text. Nothing is sent until you approve.`, link: "/app/elder" });
  return m;
}

/** Invites waiting for Elder's yes or no. */
export const invitesForElder = (s: State) => invitesOf(s).filter((i) => !i.approvedAt && !i.declinedAt && member(s, i.memberId)?.status === "pending");

export const welcomeText = (s: State) =>
  `Circle Care: ${guardianName(s)} added you to their family's circle. You'll get a text when someone needs a hand. Reply YES to join. Reply STOP to stop these texts.`;

/** Elder approves: only now does the welcome text go out. */
export function approveTextInvite(s: State, by: string, inviteId: string) {
  if (by !== ELDER) { audit(s, by, "denied", "approve textMembers"); return false; }
  if (!allowed(s, by, "approve", "textMembers")) return false;
  const inv = invitesOf(s).find((i) => i.id === inviteId);
  if (!inv || inv.approvedAt || inv.declinedAt) return false;
  inv.approvedAt = iso(s);
  audit(s, by, "approved", `a text invite for ${nameOf(s, inv.memberId)}`);
  if (sendText(s, inv.memberId, "welcome", welcomeText(s))) inv.sentAt = iso(s);
  pushAlert(s, { key: `text-approved-${inv.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `Elder approved adding ${nameOf(s, inv.memberId)} by text. The welcome text has gone out.`, link: "/app/guardian/text-members" });
  return true;
}

/** Elder says no: nothing is sent and they're taken off the circle. */
export function declineTextInvite(s: State, by: string, inviteId: string) {
  if (by !== ELDER) { audit(s, by, "denied", "approve textMembers"); return false; }
  if (!allowed(s, by, "approve", "textMembers")) return false;
  const inv = invitesOf(s).find((i) => i.id === inviteId);
  const m = inv && member(s, inv.memberId);
  if (!inv || !m || inv.approvedAt || inv.declinedAt) return false;
  inv.declinedAt = iso(s);
  m.status = "revoked";
  audit(s, by, "declined", `a text invite for ${m.name}`);
  pushAlert(s, { key: `text-declined-${inv.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `Elder said no to adding ${m.short} by text. Nothing was sent.`, link: "/app/guardian/text-members" });
  return true;
}

/** Guardian takes someone off: no more texts. */
export function removeTextMember(s: State, by: string, memberId: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", "write textMembers"); return false; }
  if (!allowed(s, by, "write", "textMembers")) return false;
  const m = member(s, memberId);
  if (!m?.textOnly || m.status === "revoked") return false;
  m.status = "revoked";
  for (const r of (s.help ?? []).filter((x) => x.status === "claimed" && x.claimedBy === m.id)) releaseHelp(s, m.id, r.id);
  audit(s, by, "removed", `${m.name}'s text access`);
  return true;
}

/* ---------------- Replies (simulated inbound) ---------------- */

/** The newest request texted to this member. */
function lastRequest(s: State, memberId: string) {
  const t = [...threadFor(s, memberId)].reverse().find((x) => x.dir === "out" && x.kind === "request" && !x.held && x.helpId);
  return t ? (s.help ?? []).find((r) => r.id === t.helpId) : undefined;
}

/**
 * A reply arrives from a member's phone. YES joins (while the invite is open) or takes the newest request texted to
 * them; DONE finishes the one they have; HELP says what Circle Care is and how to stop; STOP leaves.
 */
export function receiveText(s: State, memberId: string, raw: string) {
  const m = member(s, memberId);
  if (!m?.textOnly) return false;
  const body = raw.trim().slice(0, 160);
  s.texts = [...textsOf(s), { id: uid("txt"), memberId, dir: "in", kind: "unknown", body, at: iso(s) }];
  if (m.status === "revoked") return true; // nothing is sent to someone who left or was taken off
  const word = body.toUpperCase().replace(/[^A-Z]/g, "") as Reply;
  const inv = inviteFor(s, memberId);
  if (word === "STOP") return stop(s, m);
  if (word === "HELP") { sendText(s, m.id, "info", `Circle Care helps a family look after someone. ${guardianName(s)} added you. Reply STOP to stop these texts.`); return true; }
  if (m.status === "pending") {
    if (word === "YES" && inv?.sentAt && !inv.lapsedAt && !inv.stoppedAt) return join(s, m, inv);
    return true; // not joined yet: no other texts go out before a YES
  }
  if (word === "YES") return yes(s, m);
  if (word === "DONE") return done(s, m);
  sendText(s, m.id, "info", "Circle Care: reply YES to take a request, DONE when it's done, HELP to learn more or STOP to stop.");
  return true;
}

function join(s: State, m: Member, inv: TextInvite) {
  m.status = "active";
  inv.joinedAt = iso(s);
  // The consent record: who, how and when, in the tamper-evident audit log.
  audit(s, m.id, "approved", `texts from Circle Care (consent given by replying YES by text, ${new Date(inv.joinedAt).toLocaleString("en-US")})`);
  sendText(s, m.id, "joined", "Circle Care: you're in. We'll text you when someone needs a hand. Reply STOP any time to stop.");
  pushAlert(s, { key: `text-joined-${inv.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `${m.short} joined by text.`, link: "/app/guardian/text-members" });
  return true;
}

function stop(s: State, m: Member) {
  const inv = inviteFor(s, m.id);
  if (inv && !inv.stoppedAt) inv.stoppedAt = iso(s);
  sendText(s, m.id, "stopped", "Circle Care: you won't get any more texts from us.");
  m.status = "revoked";
  audit(s, m.id, "removed", "texts from Circle Care (replied STOP)");
  for (const r of (s.help ?? []).filter((x) => x.status === "claimed" && x.claimedBy === m.id)) releaseHelp(s, m.id, r.id);
  pushAlert(s, { key: `text-stop-${m.id}-${iso(s)}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `${m.short} replied STOP and left the circle. They won't get any more texts.`, link: "/app/guardian/text-members" });
  return true;
}

/** CC-225: YES takes the newest request texted to them, first come first served. */
function yes(s: State, m: Member) {
  const r = lastRequest(s, m.id);
  if (!r || !canSeeHelp(s, m.id, r) || r.status === "done" || r.status === "cancelled") {
    sendText(s, m.id, "nothing", "Circle Care: thanks! There's nothing open for you right now.");
    return true;
  }
  if (r.status === "claimed") {
    sendText(s, m.id, r.claimedBy === m.id ? "claimed" : "covered", r.claimedBy === m.id ? `Circle Care: you already have it: ${requestLine(r)}. Reply DONE when it's done.` : `Circle Care: thank you! Someone else already has it, so it's covered: ${requestLine(r)}.`, { helpId: r.id });
    return true;
  }
  const res = claimHelp(s, m.id, r.id, r.rev);
  if (!res.ok) {
    sendText(s, m.id, "covered", `Circle Care: thank you! Someone else already has it, so it's covered: ${requestLine(r)}.`, { helpId: r.id });
    return true;
  }
  audit(s, m.id, "updated", "a help request (claimed by text)");
  r.history[r.history.length - 1] = { ...r.history[r.history.length - 1], change: "Claimed by text" };
  sendText(s, m.id, "claimed", `Circle Care: thank you, it's yours: ${requestLine(r)}. Reply DONE when it's done.`, { helpId: r.id });
  return true;
}

/** CC-225: DONE finishes the request they have. */
function done(s: State, m: Member) {
  const r = [...(s.help ?? [])].reverse().find((x) => x.status === "claimed" && x.claimedBy === m.id);
  if (!r) { sendText(s, m.id, "nothing", "Circle Care: there's nothing to mark done right now."); return true; }
  finishHelp(s, m.id, r.id);
  audit(s, m.id, "updated", "a help request (done by text)");
  sendText(s, m.id, "done", `Circle Care: thank you! It's marked done: ${requestLine(r)}.`, { helpId: r.id });
  return true;
}

/* ---------------- The scheduler ---------------- */

/**
 * Scheduler step:
 * - CC-223: an invite with no YES 7 days after it went out lapses, and Guardian is told.
 * - CC-224: an SOS sends an urgent text and a simulated call to everyone who joined by text, even while sharing is
 *   paused. Nothing else goes out while it's paused.
 * - CC-225: a help request picked for someone who joined by text goes to them as a text, in the daytime, within the
 *   one-a-day limit.
 * - CC-224: at 6 PM, the evening note says only whether anything needs them, unless they already had a text today.
 */
export function runTexts(s: State) {
  const now = clock(s);
  for (const inv of invitesOf(s)) {
    const m = member(s, inv.memberId);
    if (!m || m.status !== "pending" || !inv.sentAt || inv.joinedAt || inv.lapsedAt || inv.stoppedAt) continue;
    if (now.getTime() < addDays(new Date(inv.sentAt), LAPSE_DAYS).getTime()) continue;
    inv.lapsedAt = iso(s);
    m.status = "revoked";
    audit(s, "system", "updated", `a text invite for ${m.name} (lapsed after ${LAPSE_DAYS} days)`);
    pushAlert(s, { key: `text-lapsed-${inv.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `${m.short} didn't reply YES within ${LAPSE_DAYS} days, so the text invite lapsed. You can add them again.`, link: "/app/guardian/text-members" });
  }
  const people = activeTextMembers(s);
  if (!people.length) return;
  const sos = activeSos(s);
  if (sos && sos.status === "active") {
    const phone = member(s, GUARDIAN)?.phone ?? "";
    for (const m of people) {
      if (threadFor(s, m.id).some((t) => t.sosId === sos.id)) continue;
      sendText(s, m.id, "sos", `Circle Care urgent: your family's emergency button was pressed. Please call ${nameOf(s, GUARDIAN)} now at ${phone}.`, { sosId: sos.id });
      sendText(s, m.id, "call", "Circle Care is calling you about an emergency alert (simulated call).", { sosId: sos.id });
      audit(s, "system", "created", `an urgent text and call to ${m.name}`);
    }
  }
  if (s.settings.sharingPaused || !inDaytime(s)) return;
  const today = todayOf(s);
  for (const m of people) {
    if (!can(s, m.id, "read", "help")) continue;
    // CC-225: requests for them, soonest first, that haven't been texted yet and aren't over.
    const pending = (s.help ?? [])
      .filter((r) => r.status === "open" && r.audience.includes(m.id) && canSeeHelp(s, m.id, r) && r.date >= today && !threadFor(s, m.id).some((t) => t.helpId === r.id && t.kind === "request"))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    if (pending.length && unaskedToday(s, m.id) === 0) {
      sendText(s, m.id, "request", `Circle Care: ${requestLine(pending[0])}. Reply YES to take it.`, { helpId: pending[0].id });
      continue;
    }
    // CC-224: the evening note, once a day, only if nothing else went to them today.
    if (minutesOfDay(now) < toMin(RECAP_AT) || unaskedToday(s, m.id) > 0) continue;
    const needs = (s.help ?? []).some((r) => r.status === "open" && r.audience.includes(m.id) && r.date >= today) || (s.help ?? []).some((r) => r.status === "claimed" && r.claimedBy === m.id && r.date === today);
    sendText(s, m.id, "recap", needs ? "Circle Care evening note: something still needs you today." : "Circle Care evening note: nothing needs you today.");
  }
}
