import type { State, YearNote } from "./types";
import { allowed, audit } from "./store";
import { can } from "./policy";
import { clock, todayOf } from "./selectors";
import { ELDER } from "./demo";

// Sprint 55: Our year together (CC-396, CC-397).
// CC-396: in December everyone in the circle can open a recap of the year: how many visits there were, how many help
// requests someone took and how many thank-you notes were sent. Counts for the whole circle only: no names, no ranking
// between members, and no health details. yearCounts reads only the visits plan, the help board and thank-you notes.
// CC-397: Elder can add her own message. It shows at the top for everyone. With no message, no empty box shows.

export const TITLE = "Our year together";
export const MESSAGE_MAX = 280;
export const NOT_YET = "Our year together opens in December.";

/** CC-396: the recap opens in December (Pacific time). */
export const recapOpen = (s: State) => clock(s).getMonth() === 11;

/**
 * CC-396: the year's counts for the whole circle. Reads only `familyVisits`, `help` and `thanks`. Never medicines,
 * doses, check-ins, notes or anything else about Elder's health.
 */
export function yearCounts(s: State) {
  const year = String(clock(s).getFullYear());
  const today = todayOf(s);
  const inYear = (iso?: string) => !!iso && iso.slice(0, 4) === year;
  const visits = (s.familyVisits ?? []).filter((v) => !v.removedAt && v.date.slice(0, 4) === year && v.date <= today).length;
  const claimed = (s.help ?? []).filter((h) => (h.status === "claimed" || h.status === "done") && inYear(h.claimedAt)).length;
  const thanks = (s.thanks ?? []).filter((t) => inYear(t.at)).length;
  return { year: Number(year), visits, claimed, thanks };
}

/** CC-397: Elder's message, if she wrote one this year. */
export function yearMessage(s: State): YearNote | null {
  const n = s.yearNote;
  if (!n?.text.trim()) return null;
  return n.at.slice(0, 4) === String(clock(s).getFullYear()) ? n : null;
}

/** What one person sees. Null when they can't open it. */
export function recapFor(s: State, viewer: string) {
  if (!can(s, viewer, "read", "yearRecap")) return null;
  return { open: recapOpen(s), counts: yearCounts(s), message: yearMessage(s), mayWrite: viewer === ELDER && can(s, viewer, "write", "yearRecap") };
}

/** The three lines, in the same order for everyone. Plain counts, no names. */
export function recapLines(c: ReturnType<typeof yearCounts>) {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  return [
    { key: "visits", count: c.visits, label: n(c.visits, "visit", "visits").replace(/^\d+ /, ""), text: `${n(c.visits, "visit", "visits")} with Elder` },
    { key: "claimed", count: c.claimed, label: c.claimed === 1 ? "request taken" : "requests taken", text: `${n(c.claimed, "help request", "help requests")} taken by someone in the circle` },
    { key: "thanks", count: c.thanks, label: c.thanks === 1 ? "thank-you sent" : "thank-yous sent", text: `${n(c.thanks, "thank-you note", "thank-you notes")} sent` },
  ];
}

const clean = (t: string) => t.replace(/[<>]/g, "").replace(/[ \t]+/g, " ").trim();

/** CC-397: Elder adds (or changes) her message. Only Elder. Empty text takes it off. */
export function setYearNote(s: State, by: string, text: string) {
  if (by !== ELDER) { audit(s, by, "denied", "write Elder's year message"); return false; }
  if (!allowed(s, by, "write", "yearRecap")) return false;
  const t = clean(text);
  if (t.length > MESSAGE_MAX) return false;
  if (!t) {
    if (!s.yearNote) return false;
    delete s.yearNote;
    audit(s, by, "removed", "Elder's message on the year recap");
    return true;
  }
  const had = !!s.yearNote;
  s.yearNote = { text: t, by, at: clock(s).toISOString() };
  audit(s, by, had ? "updated" : "created", "Elder's message on the year recap");
  return true;
}
