import type { State } from "./types";
import { can } from "./policy";
import { chatMessages } from "./everyday";
import { canSeeNote } from "./trash";
import { contactsFor, roleLabel } from "./contacts";
import { visibleAppointments } from "./apptPrivacy";

// Sprint 49, CC-419: one search box.
// One box finds care tasks, notes, contacts, family chat messages and appointments, grouped by type. Each source goes
// through its own role and consent filter before anything is matched, so something a person can't see never appears,
// not even as a count: a Guardian-only note never reaches a paid caregiver, and a visit Elder keeps private never
// reaches anyone but her. The words searched for are never logged or stored.
// SEARCH_SOURCES is the full list; the permission tests run every role against every source and fail if a source is
// added here without a test.

export type SearchSource = "tasks" | "notes" | "contacts" | "chat" | "appointments";
export interface SearchHit { source: SearchSource; id: string; title: string; detail?: string; link: string }

export const SEARCH_SOURCES: { key: SearchSource; label: string }[] = [
  { key: "tasks", label: "Care tasks" },
  { key: "notes", label: "Notes" },
  { key: "contacts", label: "Contacts" },
  { key: "chat", label: "Family chat" },
  { key: "appointments", label: "Appointments" },
];

/** Sprint 54, CC-420: the type chips on the results, in this order. */
export const SOURCES: SearchSource[] = SEARCH_SOURCES.map((x) => x.key);
export const SOURCE_LABEL: Record<SearchSource, string> = Object.fromEntries(SEARCH_SOURCES.map((x) => [x.key, x.label])) as Record<SearchSource, string>;

export const MIN_QUERY = 2;
const norm = (t: string) => t.toLocaleLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

/** Everything this person may see in one source, before matching. The one place each source's filter lives. */
export function searchable(s: State, viewerId: string, source: SearchSource, base: string): SearchHit[] {
  switch (source) {
    case "tasks":
      if (!can(s, viewerId, "read", "tasks")) return [];
      return s.tasks.map((t) => ({ source, id: t.id, title: t.title, link: `${base}/tasks/${t.id}` }));
    case "notes":
      return s.notes.filter((n) => canSeeNote(s, viewerId, n)).map((n) => ({ source, id: n.id, title: n.text, link: `${base}/notes` }));
    case "contacts":
      return contactsFor(s, viewerId).flatMap((g) => g.items).map((c) => ({ source, id: c.id, title: c.name, detail: `${roleLabel(c.role)}${c.note ? ` · ${c.note}` : ""}`, link: `${base}/contacts` }));
    case "chat":
      if (!can(s, viewerId, "read", "chat")) return [];
      return chatMessages(s, viewerId).filter((m) => !m.removedAt && m.text).map((m) => ({ source, id: m.id, title: m.text, link: `${base}/chat` }));
    case "appointments":
      return visibleAppointments(s, viewerId).filter((a) => a.status !== "cancelled").map((a) => ({ source, id: a.id, title: a.title, detail: `${a.provider} · ${a.date}`, link: `${base}/calendar` }));
  }
}

/** CC-419: search everything this person may see. Groups with no match are left out. Nothing is logged. */
export function search(s: State, viewerId: string, query: string, base = "/app/guardian") {
  const q = norm(query.trim());
  if (q.length < MIN_QUERY) return [];
  return SEARCH_SOURCES.map(({ key, label }) => ({
    source: key, label,
    hits: searchable(s, viewerId, key, base).filter((h) => norm(`${h.title} ${h.detail ?? ""}`).includes(q)).slice(0, 20),
  })).filter((g) => g.hits.length);
}
