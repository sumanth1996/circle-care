// Sprint 47, CC-350: an audit entry names a health record by reference, never by what it says.
// The log keeps "[med:<id>]"; the Privacy Center shows the medicine's name only to someone who may read medicines,
// and "a medicine" to anyone else. Demo ids are readable (see classification.ts); production uses opaque ids.
import type { State } from "./types";
import { can, type Resource } from "./policy";

export type RefKind = "med" | "appt" | "doc" | "task";

const RESOURCE: Record<RefKind, Resource> = { med: "meds", appt: "appointments", doc: "docs", task: "tasks" };
export const REF_FALLBACK: Record<RefKind, string> = { med: "a medicine", appt: "an appointment", doc: "a document", task: "a care task" };

/** The reference written into an audit entry in place of a health record's name. */
export const ref = (kind: RefKind, id: string | undefined) => `[${kind}:${id ?? "?"}]`;

const REF_RE = /\[(med|appt|doc|task):([^\]\s]+)\]/g;

function nameFor(s: State, kind: RefKind, id: string) {
  if (kind === "med") return s.meds.find((m) => m.id === id)?.name;
  if (kind === "appt") return s.appointments.find((a) => a.id === id)?.title;
  if (kind === "doc") return s.docs.find((d) => d.id === id)?.name;
  return s.tasks.find((t) => t.id === id)?.title;
}

/**
 * An audit entry as the viewer reads it: each reference becomes the record's name when they may read that kind of
 * record and it still exists, and a plain "a medicine" otherwise. Read-only: never audits.
 */
export function readRefs(s: State, viewerId: string, text: string) {
  return text.replace(REF_RE, (_all, kind: RefKind, id: string) => {
    // Sprint 49, CC-109: a visit Elder keeps to herself is "an appointment" to everyone else.
    const hidden = kind === "appt" && viewerId !== s.elderId && s.appointments.some((a) => a.id === id && a.elderPrivate);
    const name = !hidden && can(s, viewerId, "read", RESOURCE[kind]) ? nameFor(s, kind, id) : undefined;
    return name ? `“${name}”` : REF_FALLBACK[kind];
  });
}
