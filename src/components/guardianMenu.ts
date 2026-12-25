/**
 * CC-330: Guardian's menu in five groups instead of one long list.
 *
 * The menu items themselves stay in AppShell (one flat list per persona). This file only says where each Guardian
 * item goes, by its route, so the layout is data-driven:
 *   - pinned at the top: Home, Approvals, Chat
 *   - three titled groups: Care, Circle, Records
 *   - one "Plan ahead and more tools" link to a page that lists every tool
 *   - pinned at the bottom: Privacy Center, Settings
 * A Guardian item whose route isn't in GUARDIAN_TOOLS lands in "Plan ahead and more tools" by itself, so a menu item
 * added later (or on another branch) is never lost.
 */
import type { LucideIcon } from "lucide-react";
import { S52_PAGES } from "./s52Menu";
import { S53_PAGES } from "./s53Menu";
import { S54_PAGES } from "./s54Menu";
import { S55_PAGES } from "./s55Menu";
import { S57_PAGES } from "./s57Menu";
import { S58_PAGES } from "./s58Menu";
import { S59_PAGES } from "./s59Menu";
import { S61_PAGES } from "./s61Menu";
import { S62_PAGES } from "./s62Menu";
import { S65_PAGES } from "./s65Menu";

const S52_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S52_PAGES.map((x) => [x.path, x]));
const S53_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S53_PAGES.map((x) => [x.path, x]));
const S54_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S54_PAGES.map((x) => [x.path, x]));
const S55_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S55_PAGES.map((x) => [x.path, x]));
const S57_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S57_PAGES.map((x) => [x.path, x]));
const S58_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S58_PAGES.map((x) => [x.path, x]));
const S59_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S59_PAGES.map((x) => [x.path, x]));
const S61_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S61_PAGES.map((x) => [x.path, x]));
const S62_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S62_PAGES.map((x) => [x.path, x]));
const S65_HINT: Record<string, { hint: string; words: string }> = Object.fromEntries(S65_PAGES.map((x) => [x.path, x]));

/** One link in an app's menu. `tab` puts it on the phone tab bar; `badge` is a count shown beside it. */
export type NavItem = { to: string; label: string; icon: LucideIcon; badge?: number; tab?: boolean };

/** What AppShell hands to the screens it shows (through the router's outlet context). */
export type ShellContext = { navItems: NavItem[] };

export type GroupId = "top" | "care" | "circle" | "records" | "plan" | "more" | "bottom";

/** Every group, in menu order, with the title the "Plan ahead and more tools" page shows. */
export const GROUPS: readonly { id: GroupId; title: string }[] = [
  { id: "top", title: "Everyday" },
  { id: "care", title: "Care" },
  { id: "circle", title: "Circle" },
  { id: "records", title: "Records" },
  { id: "plan", title: "Plan ahead" },
  { id: "more", title: "More tools" },
  { id: "bottom", title: "Privacy and settings" },
];

/** The groups shown with a title in the side menu and the More sheet. */
export const TITLED: readonly GroupId[] = ["care", "circle", "records"];
/** The groups behind the "Plan ahead and more tools" link. */
export const BEHIND_LINK: readonly GroupId[] = ["plan", "more"];
/** Where a Guardian route goes when the map doesn't name it. */
export const DEFAULT_GROUP: GroupId = "more";

export const TOOLS_ROUTE = "/app/guardian/tools";
export const TOOLS_LABEL = "Plan ahead and more tools";

type ToolInfo = { group: GroupId; hint: string; words?: string };

/**
 * Where each Guardian tool goes, by route, in the order it's listed within its group. `hint` is the one line the
 * tools page shows under its name; `words` are extra search words that aren't in the name or the hint.
 */
export const GUARDIAN_TOOLS: Readonly<Record<string, ToolInfo>> = {
  "/app/guardian": { group: "top", hint: "Elder's day at a glance", words: "home today" },
  "/app/guardian/approvals": { group: "top", hint: "Decisions waiting for you", words: "requests review consent" },
  "/app/guardian/chat": { group: "top", hint: "Messages with the family", words: "talk message" },

  "/app/guardian/health": { group: "care", hint: "Elder's health readings", words: "heart sleep steps watch" },
  "/app/guardian/meds": { group: "care", hint: "Elder's medicines and daily routines", words: "medicine pills doses refills meds" },
  "/app/guardian/calendar": { group: "care", hint: "Elder's appointments", words: "appointment doctor dates visits" },
  "/app/guardian/tasks": { group: "care", hint: "Steps and training for each care task", words: "training how to" },

  "/app/guardian/circle": { group: "circle", hint: "Who's in Elder's circle", words: "people members invite family caregivers" },
  "/app/guardian/schedule": { group: "circle", hint: "When caregivers are with Elder", words: "shifts caregivers visits" },
  "/app/guardian/rota": { group: "circle", hint: "Repeating rotas and four weeks of coverage", words: "shifts cover" },
  // Sprint 45, CC-223 – CC-225
  "/app/guardian/text-members": { group: "circle", hint: "Family who get Circle Care by text, no app", words: "sms phone text message invite" },
  // Sprint 46, CC-357, CC-358
  "/app/guardian/visits": { group: "circle", hint: "Who's visiting Elder, and holidays with no one yet", words: "visit holiday christmas thanksgiving plan family" },
  // Sprint 47, CC-364, CC-391
  "/app/guardian/visit-checkins": { group: "more", hint: "What visitors noticed at Elder's home, once Elder shares it", words: "visit check-in noticed meals mail mood" },
  "/app/guardian/profile": { group: "more", hint: "What you can help with and when you're free", words: "skills availability free times driving" },
  "/app/guardian/help": { group: "circle", hint: "Help requests and who took them", words: "errands hand" },

  "/app/guardian/notes": { group: "records", hint: "Notes and files shared with the circle", words: "documents files" },
  // Sprint 49: CC-412, CC-406, CC-419, CC-429
  "/app/guardian/search": { group: "more", hint: "Find a task, note, contact, message or appointment", words: "find look up" },
  "/app/guardian/contacts": { group: "more", hint: "Doctors, pharmacy and the people to call", words: "phone numbers doctor pharmacy address book care team" },
  "/app/guardian/med-history": { group: "more", hint: "When each medicine started, changed or stopped", words: "medication changes dose stopped started timeline" },
  // Sprint 51, CC-493
  "/app/guardian/checklists": { group: "care", hint: "Steps written once and added to any care task", words: "checklist steps routine list template" },
  "/app/guardian/recently-deleted": { group: "more", hint: "Restore a deleted task or note for 30 days", words: "undo trash bin restore deleted" },
  "/app/guardian/card": { group: "records", hint: "Elder's details for first responders", words: "emergency allergies conditions" },
  "/app/guardian/feed": { group: "records", hint: "Everything that happened", words: "history log timeline" },
  "/app/guardian/digest": { group: "records", hint: "A summary of Elder's week", words: "weekly report summary" },

  "/app/guardian/coming-home": { group: "plan", hint: "Plan the first days after a hospital stay", words: "hospital discharge" },
  // Sprint 45, CC-220
  "/app/guardian/advance-care": { group: "plan", hint: "Where Elder's advance-care papers are and who to call", words: "directive living will health care proxy papers" },
  "/app/guardian/away": { group: "plan", hint: "Your away dates and who covers", words: "trip vacation holiday cover" },
  "/app/guardian/breaks": { group: "plan", hint: "A regular time off each week", words: "respite rest cover" },
  "/app/guardian/plan-b": { group: "plan", hint: "Who takes over if you can't be reached", words: "backup cover" },
  "/app/guardian/family-decisions": { group: "plan", hint: "Bigger choices, with Elder's view first", words: "decide" },
  "/app/guardian/care-check": { group: "plan", hint: "A short look back every 3 months", words: "review three months" },
  // Sprint 41, CC-141
  // Sprint 46, CC-361 – CC-363
  "/app/guardian/jobs": { group: "plan", hint: "Jobs that come round every week, month or quarter, and who owns them", words: "recurring chores repeat owner overdue cover" },
  "/app/guardian/weekly-call": { group: "plan", hint: "Your regular call with Elder each week", words: "phone sunday calendar" },

  "/app/guardian/questions": { group: "more", hint: "Questions for the doctor", words: "visit appointment ask" },
  "/app/guardian/calls": { group: "more", hint: "Calls about Elder's care", words: "phone" },
  "/app/guardian/about-me": { group: "more", hint: "Elder's routines, likes and how to help", words: "about wishes food" },
  "/app/guardian/memory-aids": { group: "more", hint: "Short notes shown on Elder's home", words: "reminders notes" },
  // Sprint 41, CC-171.
  "/app/guardian/credentials": { group: "more", hint: "Paid caregivers' CPR, TB screening and other dates", words: "cpr hca registration tb screening training hours expiry expired renew pro caregiver" },

  // Sprint 47, CC-387, CC-367
  "/app/guardian/thanks": { group: "more", hint: "Thank-you notes sent to you", words: "thanks gratitude appreciation" },
  // Sprint 49: CC-148, CC-388
  "/app/guardian/my-checkin": { group: "more", hint: "Four questions each Friday, just for you", words: "wellbeing stress sleep burnout respite" },
  "/app/guardian/calendar-feed": { group: "more", hint: "Elder's appointments in your own calendar app", words: "ics google apple outlook subscribe" },
  "/app/guardian/my-week": { group: "more", hint: "Time you spent on coordination this week", words: "minutes hours calls scheduling refills" },
  "/app/guardian/load-board": { group: "more", hint: "Who is carrying the coordination this week", words: "load share balance burnout hours fair" },

  // Sprint 52: the Christmas privacy stories, all with the other tools.
  "/app/guardian/vaccines": { group: "more", hint: S52_HINT["vaccines"].hint, words: S52_HINT["vaccines"].words },
  "/app/guardian/usual-day": { group: "more", hint: S52_HINT["usual-day"].hint, words: S52_HINT["usual-day"].words },
  "/app/guardian/meals-sleep": { group: "more", hint: S52_HINT["meals-sleep"].hint, words: S52_HINT["meals-sleep"].words },
  "/app/guardian/voice-notes": { group: "more", hint: S52_HINT["voice-notes"].hint, words: S52_HINT["voice-notes"].words },
  "/app/guardian/med-chart": { group: "more", hint: S52_HINT["med-chart"].hint, words: S52_HINT["med-chart"].words },
  "/app/guardian/hospital": { group: "more", hint: S52_HINT["hospital"].hint, words: S52_HINT["hospital"].words },
  "/app/guardian/falls": { group: "more", hint: S52_HINT["falls"].hint, words: S52_HINT["falls"].words },
  "/app/guardian/spare-keys": { group: "more", hint: S52_HINT["spare-keys"].hint, words: S52_HINT["spare-keys"].words },
  "/app/guardian/visit-swaps": { group: "more", hint: S52_HINT["visit-swaps"].hint, words: S52_HINT["visit-swaps"].words },
  "/app/guardian/errands": { group: "more", hint: S52_HINT["errands"].hint, words: S52_HINT["errands"].words },
  "/app/guardian/second-check": { group: "more", hint: S52_HINT["second-check"].hint, words: S52_HINT["second-check"].words },
  "/app/guardian/circle-changes": { group: "more", hint: S52_HINT["circle-changes"].hint, words: S52_HINT["circle-changes"].words },
  // Sprint 53
  "/app/guardian/notices": { group: "more", hint: S53_HINT["notices"].hint, words: S53_HINT["notices"].words },
  "/app/guardian/weekly-goal": { group: "more", hint: S53_HINT["weekly-goal"].hint, words: S53_HINT["weekly-goal"].words },
  // Sprint 54
  "/app/guardian/house-notes": { group: "more", hint: S54_HINT["house-notes"].hint, words: S54_HINT["house-notes"].words },
  "/app/guardian/life-story": { group: "more", hint: S54_HINT["life-story"].hint, words: S54_HINT["life-story"].words },
  "/app/guardian/binder": { group: "more", hint: S54_HINT["binder"].hint, words: S54_HINT["binder"].words },
  "/app/guardian/welcome-note": { group: "more", hint: S54_HINT["welcome-note"].hint, words: S54_HINT["welcome-note"].words },
  // Sprint 55
  "/app/guardian/wishes": { group: "more", hint: S55_HINT["wishes"].hint, words: S55_HINT["wishes"].words },
  "/app/guardian/year": { group: "more", hint: S55_HINT["year"].hint, words: S55_HINT["year"].words },
  "/app/guardian/photos": { group: "more", hint: S55_HINT["photos"].hint, words: S55_HINT["photos"].words },
  "/app/guardian/dates": { group: "more", hint: S55_HINT["dates"].hint, words: S55_HINT["dates"].words },
  "/app/guardian/aids": { group: "more", hint: S57_HINT["aids"].hint, words: S57_HINT["aids"].words },
  "/app/guardian/papers": { group: "more", hint: S57_HINT["papers"].hint, words: S57_HINT["papers"].words },
  "/app/guardian/recaps": { group: "more", hint: S57_HINT["recaps"].hint, words: S57_HINT["recaps"].words },
  "/app/guardian/on-call": { group: "more", hint: S58_HINT["on-call"].hint, words: S58_HINT["on-call"].words },
  "/app/guardian/month-recap": { group: "more", hint: S58_HINT["month-recap"].hint, words: S58_HINT["month-recap"].words },
  "/app/guardian/visit-tasks": { group: "more", hint: S58_HINT["visit-tasks"].hint, words: S58_HINT["visit-tasks"].words },
  "/app/guardian/week-ahead": { group: "more", hint: S59_HINT["week-ahead"].hint, words: S59_HINT["week-ahead"].words },
  "/app/guardian/corrections": { group: "more", hint: S59_HINT["corrections"].hint, words: S59_HINT["corrections"].words },
  "/app/guardian/care-words": { group: "more", hint: S61_HINT["care-words"].hint, words: S61_HINT["care-words"].words },
  "/app/guardian/my-notes": { group: "more", hint: S61_HINT["my-notes"].hint, words: S61_HINT["my-notes"].words },
  "/app/guardian/handoff-print": { group: "more", hint: S62_HINT["handoff-print"].hint, words: S62_HINT["handoff-print"].words },
  "/app/guardian/food-notes": { group: "more", hint: S65_HINT["food-notes"].hint, words: S65_HINT["food-notes"].words },
  "/app/guardian/moving-notes": { group: "more", hint: S65_HINT["moving-notes"].hint, words: S65_HINT["moving-notes"].words },
  "/app/guardian/rest-check": { group: "more", hint: S65_HINT["rest-check"].hint, words: S65_HINT["rest-check"].words },
  "/app/guardian/circle-starters": { group: "more", hint: S65_HINT["circle-starters"].hint, words: S65_HINT["circle-starters"].words },
  "/app/guardian/sitter-link": { group: "more", hint: S65_HINT["sitter-link"].hint, words: S65_HINT["sitter-link"].words },

  "/app/guardian/privacy": { group: "bottom", hint: "Who sees what about Elder", words: "sharing consent" },
  "/app/guardian/settings": { group: "bottom", hint: "How we reach you, recaps and security", words: "notifications alerts lock" },
};

const ORDER = Object.keys(GUARDIAN_TOOLS);

/** The group a Guardian route belongs to. Anything not in the map goes behind "Plan ahead and more tools". */
export function groupOf(to: string): GroupId {
  return GUARDIAN_TOOLS[to]?.group ?? DEFAULT_GROUP;
}

export function hintOf(to: string): string | undefined {
  return GUARDIAN_TOOLS[to]?.hint;
}

export function groupTitle(id: GroupId): string {
  return GROUPS.find((g) => g.id === id)!.title;
}

/** Items of one group: mapped ones in the map's order, then any unmapped ones in the order they came. */
function inGroup(items: NavItem[], id: GroupId): NavItem[] {
  const rank = (i: NavItem) => { const n = ORDER.indexOf(i.to); return n < 0 ? Number.MAX_SAFE_INTEGER : n; };
  return items
    .map((item, at) => ({ item, at }))
    .filter(({ item }) => groupOf(item.to) === id)
    .sort((a, b) => rank(a.item) - rank(b.item) || a.at - b.at)
    .map(({ item }) => item);
}

/** A list of items without repeats of the same route (the first one wins). */
function unique(items: NavItem[]): NavItem[] {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.to) ? false : (seen.add(i.to), true)));
}

export type MenuGroup = { id: GroupId; title: string; items: NavItem[] };

export type GuardianMenu = {
  /** Home, Approvals, Chat. */
  top: NavItem[];
  /** Care, Circle, Records: only the ones with items. */
  groups: MenuGroup[];
  /** Everything behind the "Plan ahead and more tools" link: Plan ahead first, then more tools. */
  tools: NavItem[];
  /** Privacy Center, Settings. */
  bottom: NavItem[];
};

/** Guardian's side menu (and More sheet), built from the flat item list. */
export function guardianMenu(items: NavItem[]): GuardianMenu {
  const all = unique(items);
  return {
    top: inGroup(all, "top"),
    groups: TITLED.map((id) => ({ id, title: groupTitle(id), items: inGroup(all, id) })).filter((g) => g.items.length > 0),
    tools: BEHIND_LINK.flatMap((id) => inGroup(all, id)),
    bottom: inGroup(all, "bottom"),
  };
}

/**
 * Every Guardian tool for the "Plan ahead and more tools" page, grouped. The groups behind the link come first,
 * since that's what the person opened the page for, then the rest of the menu in menu order. Empty groups are left out.
 */
export function toolSections(items: NavItem[]): MenuGroup[] {
  const all = unique(items);
  const order: GroupId[] = [...BEHIND_LINK, ...GROUPS.map((g) => g.id).filter((id) => !BEHIND_LINK.includes(id))];
  return order.map((id) => ({ id, title: groupTitle(id), items: inGroup(all, id) })).filter((g) => g.items.length > 0);
}

/** Lower case, accents off, "&" read as "and", runs of spaces and punctuation as one space. */
export function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Whether a tool matches what was typed: every word typed is found in its name, hint, search words or group. */
export function matches(item: NavItem, query: string, group?: string): boolean {
  const words = normalize(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const info = GUARDIAN_TOOLS[item.to];
  const hay = ` ${normalize([item.label, info?.hint ?? "", info?.words ?? "", group ?? ""].join(" "))}`;
  // Each word must start a word in the tool's text, so "pla" finds "Plan B" but "an" doesn't find everything.
  return words.every((w) => hay.includes(` ${w}`));
}

/** The sections with only the tools that match. A section with none is left out. */
export function searchTools(sections: MenuGroup[], query: string): MenuGroup[] {
  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => matches(i, query, s.title)) }))
    .filter((s) => s.items.length > 0);
}

/** What a count beside an item means, for screen readers: "2 unread" on Chat, "2 waiting" on Approvals. */
export function badgeText(item: Pick<NavItem, "to" | "badge">): string {
  const n = item.badge ?? 0;
  if (/\/chat$/.test(item.to)) return `${n} unread`;
  if (/\/approvals$/.test(item.to)) return `${n} waiting`;
  if (/\/credentials$/.test(item.to)) return `${n} expired`; // Sprint 41, CC-171
  return `${n} new`;
}

/** CC-671: what a count badge draws. Three digits don't fit on a phone, so 100 or more is 99+; the name says it all. */
export const badgeCount = (n: number) => (n > 99 ? "99+" : String(n));

/** A link's accessible name when it shows a count, such as "Approvals, 2 waiting". Undefined when there's no count. */
export function badgeName(label: string, item: Pick<NavItem, "to" | "badge">): string | undefined {
  return item.badge ? `${label}, ${badgeText(item)}` : undefined;
}

/**
 * The phone's More tab carries the counts of what's behind it, so moving Approvals off the tab bar doesn't hide
 * that something is waiting. Returns the total and the accessible name, such as "More, 2 waiting in Approvals".
 */
export function moreTab(extra: NavItem[]): { count: number; name: string } {
  const counted = extra.filter((i) => (i.badge ?? 0) > 0);
  const count = counted.reduce((n, i) => n + (i.badge ?? 0), 0);
  return { count, name: counted.length ? `More, ${counted.map((i) => `${badgeText(i)} in ${i.label}`).join(", ")}` : "More" };
}

/**
 * Whether the screen at `path` is this item's page or one of its sub-pages, such as a care task under Care tasks.
 * A persona's home (/app/guardian) counts only exactly, since every other page sits under it.
 */
export function isAt(path: string, to: string): boolean {
  const p = path.replace(/\/+$/, "") || "/";
  if (p === to) return true;
  return !/^\/app\/[^/]+$/.test(to) && p.startsWith(`${to}/`);
}
