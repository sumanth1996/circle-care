import type { State } from "./types";
import { audit } from "./store";
import { canSeeHelp, helpView, onBoard } from "./help";
import { canSeeAppointment } from "./apptPrivacy";
import { fmtShortDay, fmtTime } from "../lib/time";
import { isItemId, isItemKind, itemPath, parseItemPath, type ItemKind } from "../lib/itemLink";

// Sprint 61: links to a task or an appointment. Dummy profiles only.
// CC-563 AC1: "Copy link" on a Help board task or an appointment copies an in-app link that carries only the item's id,
// never a name or detail. AC2: a link pasted in the family chat shows as a small card with the item's title, only for a
// reader who may already see that item by its own rule (canSeeHelp, canSeeAppointment). For anyone else it stays the
// plain text it was.
// CC-564 AC1: opening a link as someone who can't see the item shows "You don't have access to this", with no title or
// detail, and the refusal is in the access log. AC2: a signed-out person signs in first, then goes on to the item
// (src/lib/itemLink.ts keeps where they were going). Only ids we make and only in-app paths are read.

export { itemPath, parseItemPath, type ItemKind };
export const NO_ACCESS = "You don't have access to this";
export const NO_ACCESS_LINE = "Only people who can already see it can open this link. Nothing about it is shown here.";
export const COPIED = "Link copied";
export const COPY_FAILED = "Couldn't copy here. Select the link to copy it yourself:";
export const KIND_LABEL: Record<ItemKind, string> = { task: "Help board task", appt: "Appointment" };
/** The most cards one chat message shows. */
export const MAX_CARDS = 3;

export type OpenItem = { kind: ItemKind; id: string; title: string; when: string; onBoard: boolean };

/** What one viewer may see of an item: its title and time, or null when it doesn't exist or isn't theirs to see. */
export function resolveItem(s: State, viewer: string, kind: unknown, id: unknown): OpenItem | null {
  if (!isItemKind(kind) || !isItemId(id)) return null;
  if (kind === "task") {
    const r = (s.help ?? []).find((x) => x.id === id);
    if (!r || r.status === "cancelled" || !canSeeHelp(s, viewer, r)) return null;
    const v = helpView(s, viewer, r);
    return { kind, id, title: v.title, when: v.when, onBoard: onBoard(s, r) };
  }
  const a = s.appointments.find((x) => x.id === id);
  if (!a || !canSeeAppointment(s, viewer, a)) return null;
  return { kind, id, title: a.title, when: `${fmtShortDay(a.date)} at ${fmtTime(a.time)}`, onBoard: a.status === "scheduled" };
}

/** CC-564 AC1: opening a link. A view or a refusal goes in the access log, never with the title. */
export function openItem(s: State, viewer: string, kind: unknown, id: unknown): OpenItem | null {
  const item = resolveItem(s, viewer, kind, id);
  if (!item) { audit(s, viewer, "denied", "open a shared link"); return null; }
  audit(s, viewer, "viewed", item.kind === "task" ? "a Help board task from a shared link" : "an appointment from a shared link");
  return item;
}

/** CC-563 AC1: copying a link to an item the person can see. Nothing is sent: they share the link themselves. */
export function copyItem(s: State, by: string, kind: unknown, id: unknown): string | null {
  const item = resolveItem(s, by, kind, id);
  if (!item) { audit(s, by, "denied", "copy a link to an item"); return null; }
  audit(s, by, "created", item.kind === "task" ? "a link to a Help board task" : "a link to an appointment");
  return itemPath(item.kind, item.id);
}

/**
 * CC-563 AC2: the in-app item links in some text, in order, at most MAX_CARDS. A full address counts only when it is
 * this app's own (`origin`); a bare `/app/open/...` path or `#/app/open/...` also counts. Anything else is plain text.
 */
export function findItemLinks(text: string, origin?: string): { kind: ItemKind; id: string }[] {
  const out: { kind: ItemKind; id: string }[] = [];
  const re = /(https?:\/\/[^\s/#?]+)?(?:\/[^\s#]*)?#?(\/app\/open\/[a-z]+\/[A-Za-z0-9_-]{1,80})(?![A-Za-z0-9_/-])/g;
  for (const m of text.matchAll(re)) {
    if (m[1] && origin && m[1].toLowerCase() !== origin.toLowerCase()) continue;
    if (m[1] && !origin) continue;
    const item = parseItemPath(m[2]);
    if (!item || out.some((x) => x.kind === item.kind && x.id === item.id)) continue;
    out.push(item);
    if (out.length >= MAX_CARDS) break;
  }
  return out;
}

/** CC-563 AC2: the cards one reader sees for a chat message: only items they may see, title only. */
export function linkCards(s: State, viewer: string, text: string, origin?: string): OpenItem[] {
  return findItemLinks(text, origin).map((x) => resolveItem(s, viewer, x.kind, x.id)).filter((x): x is OpenItem => !!x);
}
