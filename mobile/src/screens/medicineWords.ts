// CC-807 AC5: each dose's state as a word, with its colour only helping.
import type { State } from "@shared/data/types";
import { nameOf, type DoseSlot, type DoseState } from "@shared/data/selectors";
import { statusWord } from "@shared/data/saferDoses";
import { fmtTime } from "@shared/lib/time";
import type { Token } from "../ui/tokens";

export const DOSE_WORD: Record<DoseState, { word: string; tone: Token; soft: Token }> = {
  taken: { word: statusWord.taken, tone: "green", soft: "green-soft" },
  skipped: { word: statusWord.skipped, tone: "ink-2", soft: "mist" },
  refused: { word: statusWord.refused, tone: "ink-2", soft: "mist" },
  upcoming: { word: "Coming up", tone: "ink-2", soft: "mist" },
  due: { word: "Due now", tone: "blue", soft: "blue-soft" },
  late: { word: "Late", tone: "elder", soft: "elder-soft" },
  escalated: { word: "Late", tone: "elder", soft: "elder-soft" },
};

/** "Marked by Elder, 12:31 PM", or when it's due. */
export const doseLine = (s: State, d: DoseSlot) => (d.log ? `Marked by ${nameOf(s, d.log.by)}, ${fmtTime(d.log.at)}` : `Due ${fmtTime(d.time)}`);
