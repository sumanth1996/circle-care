import type { Medication, State } from "./types";
import { audit, saveMedication } from "./store";
import { can } from "./policy";
import { clock, nameOf } from "./selectors";
import { ref } from "./phiRefs";
import { fmtShortDay } from "../lib/time";

// Sprint 65: a calm check when a medicine's name is already on the list (CC-595), and keeping both with a short reason
// (CC-596). It compares names only: capitals, spaces and punctuation don't count, and there is no drug database, so a
// brand name and its generic are two different names here. It never says whether two entries are right or safe. The
// reason is kept on both entries and in each one's change history; the access log says only that it was added.

export const SAME_NAME = "This name is already on the list";
export const SAME_NAME_BODY = "You can open the one that's there, or add this one as well.";
export const OPEN_IT = "Open it";
export const ADD_ANYWAY = "Add anyway";
export const KEEP_BOTH = "Keep both";
export const REASON_LABEL = "Why are there two?";
export const REASON_PLACEHOLDER = "e.g. different strength";
export const REASON_MAX = 80;
export const REASON_PROBLEM = "Add a short reason, so others know why there are two.";
export const NOTE_TAG = "Same name";

const norm = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");

/** The entry on the active list with the same name, if there is one. A stopped medicine has its own "Add it again?". */
export function sameNameMatch(s: State, name: string, exceptId?: string): Medication | undefined {
  const n = norm(name);
  if (!n) return undefined;
  return s.meds.find((m) => !m.stopped && m.id !== exceptId && norm(m.name) === n);
}

export function reasonProblem(reason: string): string | null {
  const t = reason.trim();
  if (!t) return REASON_PROBLEM;
  if (t.length > REASON_MAX) return `Keep it to ${REASON_MAX} characters.`;
  return null;
}

/** CC-596: add the second entry, with the reason on both. The add itself follows every rule a new medicine does. */
export function keepBoth(s: State, by: string, med: Medication, reason: string): boolean {
  const first = sameNameMatch(s, med.name, med.id);
  if (!first || reasonProblem(reason)) return false;
  if (!saveMedication(s, by, med, true)) return false;
  const added = s.meds.find((m) => m.id === med.id);
  if (!added) return false;
  const stamp = { at: clock(s).toISOString(), by };
  const text = reason.trim();
  for (const m of [first, added]) {
    m.sameName = { reason: text, ...stamp };
    m.history = [...m.history, { ...stamp, change: `Same name kept twice: ${text}` }];
    audit(s, by, "updated", `medication ${ref("med", m.id)} (same name note)`);
  }
  return true;
}

/** The small note on an entry, while another active entry still has its name. */
export function sameNameNote(s: State, viewer: string, m: Medication): string | null {
  if (!m.sameName || !can(s, viewer, "read", "meds") || !sameNameMatch(s, m.name, m.id)) return null;
  return m.sameName.reason;
}
export const sameNameWho = (s: State, m: Medication) => (m.sameName ? `${nameOf(s, m.sameName.by)}, ${fmtShortDay(m.sameName.at)}` : "");
