import type { State } from "./types";
import { can } from "./policy";
import { shiftForDay, todayOf, todayVisit } from "./selectors";
import { liveVisits } from "./visits";
import { ELDER } from "./demo";

// Sprint 55, CC-372: conversation starters before a visit or a first shift. On a day someone visits Elder or works a
// shift, they see up to three starters, drawn only from life-story sections Elder approved and shared with them, plus
// one fixed tip. With no section shared with them, no starters show.

export const MAX = 3;
export const TIP = "Speak slowly, one idea at a time.";
export const TITLE = "Things to talk about today";

/** Whether this person visits Elder or works a shift today. */
export function seesElderToday(s: State, viewer: string) {
  const today = todayOf(s);
  if (liveVisits(s).some((v) => v.by === viewer && v.date === today)) return true;
  if (todayVisit(s, viewer)) return true;
  if (shiftForDay(s, today).some((sh) => sh.caregiverId === viewer)) return true;
  return (s.rota?.shifts ?? []).some((sh) => sh.date === today && sh.caregiverId === viewer);
}

const lowerFirst = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

/**
 * CC-372: up to three starters, only from sections Elder approved and shared with this viewer (never one they wrote
 * themselves that waits, and never Elder's own unshared ones). Null when the viewer doesn't see Elder today or no
 * section is shared with them.
 */
export function startersFor(s: State, viewer: string) {
  if (viewer === ELDER || !can(s, viewer, "read", "lifeStory") || !seesElderToday(s, viewer)) return null;
  const shared = (s.lifeStory ?? []).filter((x) => x.approvedAt && x.sharedWith.includes(viewer)).sort((a, b) => a.at.localeCompare(b.at));
  if (!shared.length) return null;
  return { starters: shared.slice(0, MAX).map((x) => ({ id: x.id, text: `Ask Elder about ${lowerFirst(x.title.replace(/[.!?]+$/, ""))}.` })), tip: TIP };
}
