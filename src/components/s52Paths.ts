// Sprint 52: which personas get each new page. No icons here, so the router can read it without loading them.
export type S52Persona = "elder" | "guardian" | "family" | "caregiver";

export const S52_PATHS = ["vaccines", "usual-day", "meals-sleep", "voice-notes", "med-chart", "hospital", "falls", "spare-keys", "visit-swaps", "errands", "second-check", "circle-changes"] as const;
export type S52Path = (typeof S52_PATHS)[number];

export const S52_FOR: Record<S52Persona, readonly S52Path[]> = {
  elder: ["vaccines", "usual-day", "meals-sleep", "voice-notes", "med-chart", "hospital", "falls", "spare-keys", "errands", "second-check", "circle-changes"],
  guardian: ["vaccines", "usual-day", "meals-sleep", "voice-notes", "med-chart", "hospital", "falls", "spare-keys", "visit-swaps", "errands", "second-check", "circle-changes"],
  family: ["vaccines", "usual-day", "meals-sleep", "voice-notes", "med-chart", "hospital", "falls", "spare-keys", "visit-swaps", "errands"],
  caregiver: ["vaccines", "usual-day", "meals-sleep", "voice-notes", "med-chart", "hospital", "falls", "spare-keys", "errands"],
};

