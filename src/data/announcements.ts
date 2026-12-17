import type { Announcement, State } from "./types";
import { allowed, audit } from "./store";
import { can } from "./policy";
import { clock } from "./selectors";
import { uid } from "../lib/time";

// Sprint 53: the circle's announcements board (CC-530, CC-531).
// CC-530: Guardian or Elder posts a notice: a title (up to 80 characters) and short text (up to 500). It shows at the
// top of the board, newest first, with no reply box, so house rules and plans don't get lost in chat. Everyone in the
// circle reads it; the post is refused from anyone else. Every post is in the log with who and when, never the words.
// CC-531: the author can edit, pin or archive their own notice. Pinned notices show first; archived ones move to Past.

export const TITLE_MAX = 80;
export const BODY_MAX = 500;
export const EMPTY = "No notices yet";

const now = (s: State) => clock(s).toISOString();
const clean = (t: string) => t.replace(/\s+/g, " ").trim();

/** Why a notice can't be saved, or null. Plain text only: it's never read as HTML. */
export function noticeProblem(title: string, body: string): string | null {
  const t = clean(title), b = body.trim();
  if (!t) return "Give the notice a title.";
  if (t.length > TITLE_MAX) return `Keep the title to ${TITLE_MAX} characters.`;
  if (b.length > BODY_MAX) return `Keep the text to ${BODY_MAX} characters.`;
  return null;
}

export const canPost = (s: State, who: string) => can(s, who, "write", "announcements");

const byPinThenNewest = (a: Announcement, b: Announcement) =>
  (b.pinnedAt ? 1 : 0) - (a.pinnedAt ? 1 : 0) || (b.pinnedAt ?? "").localeCompare(a.pinnedAt ?? "") || b.at.localeCompare(a.at);

/** CC-530, CC-531: current notices (pinned first, then newest) and Past (archived, newest archived first). */
export function board(s: State, viewer: string) {
  if (!can(s, viewer, "read", "announcements")) return { current: [], past: [] };
  const all = s.announcements ?? [];
  return {
    current: all.filter((a) => !a.archivedAt).sort(byPinThenNewest),
    past: all.filter((a) => a.archivedAt).sort((a, b) => b.archivedAt!.localeCompare(a.archivedAt!)),
  };
}

/** CC-530: post a notice. Returns it, or null when refused. */
export function postNotice(s: State, by: string, title: string, body: string): Announcement | null {
  if (!allowed(s, by, "write", "announcements")) return null;
  if (noticeProblem(title, body)) return null;
  const a: Announcement = { id: uid("an"), title: clean(title), body: body.trim(), by, at: now(s) };
  s.announcements = [...(s.announcements ?? []), a];
  audit(s, by, "created", "a notice on the announcements board");
  return a;
}

const own = (s: State, by: string, id: string, what: string) => {
  const a = (s.announcements ?? []).find((x) => x.id === id);
  if (!a) return null;
  if (a.by !== by || !can(s, by, "write", "announcements")) { audit(s, by, "denied", `${what} a notice on the announcements board`); return null; }
  return a;
};

/** CC-531: only the author edits their notice. */
export function editNotice(s: State, by: string, id: string, title: string, body: string) {
  const a = own(s, by, id, "edit");
  if (!a || noticeProblem(title, body)) return false;
  a.title = clean(title); a.body = body.trim(); a.editedAt = now(s);
  audit(s, by, "updated", "a notice on the announcements board");
  return true;
}

/** CC-531: pin or unpin. Pinned notices show first. An archived notice can't be pinned. */
export function pinNotice(s: State, by: string, id: string, pinned: boolean) {
  const a = own(s, by, id, pinned ? "pin" : "unpin");
  if (!a || (pinned && a.archivedAt)) return false;
  if (pinned) a.pinnedAt = now(s); else delete a.pinnedAt;
  audit(s, by, "updated", `a notice on the announcements board (${pinned ? "pinned" : "unpinned"})`);
  return true;
}

/** CC-531: archive moves a notice to Past (and unpins it); restore brings it back. */
export function archiveNotice(s: State, by: string, id: string, archived = true) {
  const a = own(s, by, id, archived ? "archive" : "restore");
  if (!a) return false;
  if (archived) { a.archivedAt = now(s); delete a.pinnedAt; } else delete a.archivedAt;
  audit(s, by, "updated", `a notice on the announcements board (${archived ? "archived" : "restored"})`);
  return true;
}
