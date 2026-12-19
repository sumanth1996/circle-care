import type { State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can } from "./policy";
import { clock, member, personaOf } from "./selectors";
import { HELLO_LINE } from "./apptPrivacy";
import { ROLE_NAME } from "./onCall";
import { addDays, fmtShortDay, uid, ymd } from "../lib/time";

// Sprint 59: members who have gone quiet (CC-545) and a friendly hello (CC-546). Dummy profiles only.
// CC-545: when Guardian opens the care circle, a family member or caregiver with no activity for 21 days is marked
// "Gone quiet". It's worked out when read, from records the app already keeps: the access log (everything they opened or
// changed), when they last opened their home (Since you were last here), and what they wrote or did (notes, chat, task
// and dose marks, help requests and visits). Someone invited less than 21 days ago isn't marked yet. Only Guardian sees
// the mark, never what anyone did or didn't do, and nobody else learns of it: Elder and the rest of the circle never
// see it, and a hello's access-log line is kept out of everyone's list but Guardian's.
// CC-546: "Send a friendly hello" sends that member one in-app note with a link to their home, where Catch up is. The
// button then rests for 14 days, showing the day it's back. Nothing is sent outside the app. Every send and refusal is
// audited.

export const QUIET_DAYS = 21;
export const HELLO_GAP_DAYS = 14;
export const GONE_QUIET = "Gone quiet";
export const QUIET_LINE = "They may just be busy. A friendly hello can help them catch up.";
export const SEND_HELLO = "Send a friendly hello";
export const HELLO_TITLE = "A friendly hello";
export const HELLO_TEXT = "Guardian says hello and hopes you're well. Catch up whenever you have a moment.";

const DAY_MS = 86_400_000;

/** The newest of the times we already keep for what this person did. */
export function lastActive(s: State, id: string): string | undefined {
  const times: string[] = [];
  const add = (t?: string) => { if (t) times.push(t); };
  for (const a of s.audit) if (a.actorId === id) add(a.at);
  add(s.catchUp?.[id]?.lastSeenAt);
  for (const n of s.notes) if (n.by === id) add(n.at);
  for (const m of s.chat.messages) if (m.by === id) add(m.at);
  for (const l of s.taskLogs) if (l.by === id) add(l.at);
  for (const d of s.doses) if (d.by === id) add(d.at);
  for (const r of s.help ?? []) for (const h of r.history) if (h.by === id) add(h.at);
  for (const v of s.familyVisits ?? []) if (v.by === id) add(v.updatedAt ?? v.at);
  for (const v of s.visits) if (v.caregiverId === id) { add(v.checkIn); add(v.checkOut); }
  // Someone just invited hasn't had time to go quiet.
  add(member(s, id)?.invitedAt);
  return times.length ? times.reduce((a, b) => (a > b ? a : b)) : undefined;
}

/** Whether a member can be quiet at all: active family and caregivers who use the app. */
const counts = (s: State, id: string) => {
  const m = member(s, id);
  return !!m && m.status === "active" && (m.role === "family" || m.role === "pro") && !m.textOnly;
};

/** CC-545 AC1: no activity for 21 days. Only Guardian may ask (AC2). */
export function isGoneQuiet(s: State, viewer: string, id: string): boolean {
  if (!can(s, viewer, "read", "hellos") || !counts(s, id)) return false;
  const last = lastActive(s, id);
  return !last || clock(s).getTime() - Date.parse(last) >= QUIET_DAYS * DAY_MS;
}

/** The members Guardian sees as gone quiet. Empty for everyone else. */
export const quietMembers = (s: State, viewer: string) => s.members.filter((m) => isGoneQuiet(s, viewer, m.id));

/** The last hello to this member. */
export const lastHello = (s: State, id: string) => [...(s.hellos ?? [])].filter((h) => h.to === id).sort((a, b) => a.at.localeCompare(b.at)).pop();

/** CC-546 AC2: when a hello can go to this member again, or null when it can now. */
export function helloAgainAt(s: State, id: string): Date | null {
  const h = lastHello(s, id);
  if (!h) return null;
  const again = new Date(Date.parse(h.at) + HELLO_GAP_DAYS * DAY_MS);
  return again.getTime() > clock(s).getTime() ? again : null;
}

/** "Fri, Jan 1": the day the button is back. */
export const helloAgainDay = (s: State, id: string) => { const d = helloAgainAt(s, id); return d ? fmtShortDay(ymd(d)) : null; };

/** Whether Guardian may send a hello to this member now. They need an app to read it in. */
export const canHello = (s: State, by: string, id: string) =>
  can(s, by, "write", "hellos") && isGoneQuiet(s, by, id) && !!personaOf(id) && !helloAgainAt(s, id);

/** CC-546 AC1: one in-app note to that member, linking to Catch up on their home. Audited, and kept out of other lists. */
export function sendHello(s: State, by: string, id: string): boolean {
  if (!allowed(s, by, "write", "hellos")) return false;
  const p = personaOf(id);
  if (!isGoneQuiet(s, by, id) || !p) { audit(s, by, "denied", `send a friendly hello ${HELLO_LINE}`); return false; }
  if (helloAgainAt(s, id)) { audit(s, by, "denied", `send a second friendly hello within ${HELLO_GAP_DAYS} days ${HELLO_LINE}`); return false; }
  const at = clock(s).toISOString();
  (s.hellos ??= []).push({ id: uid("hi"), to: id, by, at });
  pushAlert(s, { key: `hello-${id}-${at}`, to: [p], severity: "info", title: HELLO_TITLE, detail: HELLO_TEXT, link: `/app/${p}` });
  audit(s, by, "created", `a friendly hello to ${ROLE_NAME[member(s, id)!.role]} ${HELLO_LINE}`);
  return true;
}

/** Hellos older than 60 days leave the record; only the latest matters for the 14-day rest. */
export function runHellos(s: State) {
  if (!s.hellos?.length) return;
  const oldest = addDays(clock(s), -60).toISOString();
  if (s.hellos.some((h) => h.at < oldest)) s.hellos = s.hellos.filter((h) => h.at >= oldest);
}
