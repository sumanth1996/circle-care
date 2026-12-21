// Sprint 61, CC-563, CC-564: the shape of an in-app link to a Help board task or an appointment. It carries the item's
// id and nothing else: no title, name, time or detail. Kept in lib, apart from the data layer, so the router can read it
// (and remember where a signed-out person was going) without loading the store.

export const ITEM_KINDS = ["task", "appt"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Ids are short and plain: letters, digits, "-" and "_". Anything else is not a link we made. */
export const ITEM_ID = /^[A-Za-z0-9_-]{1,80}$/;

export const isItemKind = (k: unknown): k is ItemKind => typeof k === "string" && (ITEM_KINDS as readonly string[]).includes(k);
export const isItemId = (id: unknown): id is string => typeof id === "string" && ITEM_ID.test(id);

/** The in-app path a copied link opens: `/app/open/task/help-ride`. */
export const itemPath = (kind: ItemKind, id: string) => `/app/open/${kind}/${id}`;

/** Reads an in-app item path back, or null when it isn't exactly one. */
export function parseItemPath(path: string): { kind: ItemKind; id: string } | null {
  const m = /^\/app\/open\/([a-z]+)\/([^/?#]+)$/.exec(path);
  if (!m || !isItemKind(m[1]) || !isItemId(m[2])) return null;
  return { kind: m[1], id: m[2] };
}

/* CC-564 AC2: a signed-out person who opens a link signs in first, then goes on to the item. Only a valid item path is
   kept, for 30 minutes, in this tab alone. */

const OPEN_KEY = "cc-open-after-sign-in";
const OPEN_FOR_MS = 30 * 60_000;

export function rememberOpen(path: string, now = Date.now()) {
  if (!parseItemPath(path)) return;
  try { sessionStorage.setItem(OPEN_KEY, JSON.stringify({ path, at: now })); } catch { /* private mode: sign-in goes home */ }
}

/* Sprint 62, CC-574: "See it" on the homepage's How it works cards opens one demo screen as one labelled dummy person.
   Only these three keys are read; each names the person and the screen, so nothing from the address is trusted. */
export const SEE_TARGETS = {
  setup: { persona: "guardian", path: "/app/guardian?see=setup" },
  sharing: { persona: "elder", path: "/app/elder/privacy" },
  ring: { persona: "guardian", path: "/app/guardian" },
} as const;
export type SeeKey = keyof typeof SEE_TARGETS;
export const isSeeKey = (k: unknown): k is SeeKey => typeof k === "string" && Object.prototype.hasOwnProperty.call(SEE_TARGETS, k);
/** The address a "See it" link opens: `/app/see/setup`. */
export const seePath = (k: SeeKey) => `/app/see/${k}`;

/** Signed out, "See it" signs in as that dummy person first, then goes on to the screen (kept 30 minutes, this tab only). */
export function rememberSee(key: SeeKey, now = Date.now()) {
  try { sessionStorage.setItem(OPEN_KEY, JSON.stringify({ see: key, at: now })); } catch { /* private mode: sign-in goes home */ }
}

/** Where a person goes after signing in: the item they were opening, inside their own app, or null for home. */
export function takeOpen(persona: string, now = Date.now()): string | null {
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(OPEN_KEY); sessionStorage.removeItem(OPEN_KEY); } catch { return null; }
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { path?: unknown; at?: unknown; see?: unknown };
    if (typeof v.at !== "number" || now - v.at > OPEN_FOR_MS || now < v.at) return null;
    // Sprint 62, CC-574: a "See it" screen, only for the person it was meant for.
    if (isSeeKey(v.see)) return SEE_TARGETS[v.see].persona === persona ? SEE_TARGETS[v.see].path : null;
    const item = typeof v.path === "string" ? parseItemPath(v.path) : null;
    if (!item) return null;
    return `/app/${persona}/item/${item.kind}/${item.id}`;
  } catch {
    return null;
  }
}
