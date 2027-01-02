import type { DoseStatus, State } from "../../data/types";
import { isOpen, member, nextUp, todayOf, type NextUp } from "../../data/selectors";
import { fmtTime } from "../../lib/time";

/* Sprint 72, CC-806: the words on Elder's "what's next" card, apart from the card, so her home on the website and in the
   phone app always say the same thing. */

export type NextWords = {
  next: NextUp;
  /** Due now or still open from earlier, so the card is in its "it's time" colours. */
  late: boolean;
  /** Still open from last night. */
  lastNight: boolean;
  label: string;
  title: string;
  sub: string;
};

export function nextWords(s: State): NextWords {
  const next = nextUp(s);
  if (next.kind === "dose") {
    const d = next.slot;
    const late = isOpen(d);
    const lastNight = d.date !== todayOf(s);
    return {
      next, late, lastNight,
      label: lastNight ? `From last night · ${fmtTime(d.time)}` : late ? `Time for your medicine · ${fmtTime(d.time)}` : `Up next · ${fmtTime(d.time)}`,
      title: d.med.name,
      sub: lastNight ? "Let us know if you took it." : `${d.med.dose}. ${d.med.instructions}`,
    };
  }
  if (next.kind === "task") {
    return {
      next, late: false, lastNight: false,
      label: `Up next · ${fmtTime(next.task.time)}`,
      title: next.task.title,
      sub: next.task.assignee === "caregiver" ? `With ${member(s, "m-caregiver")?.short ?? "your caregiver"}` : "Just for you",
    };
  }
  return { next, late: false, lastNight: false, label: "Up next", title: "Nothing else today", sub: "Enjoy your day." };
}

/** What Elder hears after she answers a dose. */
export const markedWords: Record<DoseStatus, string> = {
  taken: "Great — marked as taken", skipped: "OK — marked as skipped", refused: "Got it. Guardian will see your note",
};
