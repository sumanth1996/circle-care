import type { State } from "./types";
import { can, roleOf } from "./policy";
import { canSeeHelp } from "./help";
import { chatMessages, inChat } from "./everyday";
import { clock } from "./selectors";

// Sprint 48: Since you were last here (CC-417) and Caught up in one tap (CC-418).
// Counts and titles only, never the content. Each count follows what that member may see right now, so Elder's
// choices about who sees what carry through. A first visit shows no card.

/** A gap this long between two opens of Home starts a new visit. */
export const NEW_VISIT_MS = 30 * 60_000;
export const CAP = 99;

export type CatchUpKey = "tasks" | "help" | "notes" | "chat";
export interface CatchUpRow { key: CatchUpKey; count: number; label: string; link: string }

/** Where each count opens, by role's home. A role without a list of its own opens its home. */
export const CATCH_UP_LINKS: Record<"guardian" | "caregiver" | "family", Record<CatchUpKey, string>> = {
  guardian: { tasks: "/app/guardian/tasks", help: "/app/guardian/help", notes: "/app/guardian/notes", chat: "/app/guardian/chat" },
  caregiver: { tasks: "/app/caregiver", help: "/app/caregiver/help", notes: "/app/caregiver/notes", chat: "/app/caregiver/chat" },
  family: { tasks: "/app/family", help: "/app/family", notes: "/app/family", chat: "/app/family/chat" },
};

/** "99+" past the cap. */
export const capped = (n: number) => (n > CAP ? `${CAP}+` : String(n));

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * CC-417: opening Home. The first time only starts the record, so there's no card. After a gap of 30 minutes or more,
 * what's new is counted from the last time they were here.
 */
export function markVisit(s: State, me: string) {
  if (!roleOf(s, me)) return;
  const now = clock(s).toISOString();
  const cur = (s.catchUp ??= {})[me];
  if (!cur) { s.catchUp[me] = { since: now, lastSeenAt: now }; return; }
  if (Date.parse(now) - Date.parse(cur.lastSeenAt) >= NEW_VISIT_MS) cur.since = cur.lastSeenAt;
  cur.lastSeenAt = now;
}

/** CC-418: Caught up. Nothing before now counts as new any more. */
export function caughtUp(s: State, me: string) {
  const cur = s.catchUp?.[me];
  if (!cur) return;
  const now = clock(s).toISOString();
  cur.since = now;
  cur.lastSeenAt = now;
  cur.caughtUpAt = now;
}

/** CC-417: what changed for `me` since they were last here, as counts that each link to their list. */
export function catchUpRows(s: State, me: string, links: Record<CatchUpKey, string>): CatchUpRow[] {
  const mark = s.catchUp?.[me];
  if (!mark) return [];
  const since = mark.since;
  const rows: CatchUpRow[] = [];
  if (can(s, me, "read", "tasks")) {
    const n = s.tasks.filter((t) => t.createdAt && t.createdAt > since).length;
    if (n) rows.push({ key: "tasks", count: n, label: plural(n, "new task", "new tasks"), link: links.tasks });
  }
  const help = s.help.filter((h) => h.status === "open" && h.at > since && h.by !== me && canSeeHelp(s, me, h)).length;
  if (help) rows.push({ key: "help", count: help, label: plural(help, "open help ask", "open help asks"), link: links.help });
  if (can(s, me, "read", "notes")) {
    const priv = can(s, me, "read", "notes.private");
    const n = s.notes.filter((x) => x.at > since && x.by !== me && (x.visibility === "everyone" || priv)).length;
    if (n) rows.push({ key: "notes", count: n, label: plural(n, "updated note", "updated notes"), link: links.notes });
  }
  if (inChat(s, me)) {
    const read = s.chat.readAt[me] ?? "";
    const from = read > since ? read : since;
    const n = chatMessages(s, me).filter((m) => m.by !== me && !m.removedAt && m.at > from).length;
    if (n) rows.push({ key: "chat", count: n, label: plural(n, "unread message", "unread messages"), link: links.chat });
  }
  return rows;
}
