// Sprint 62: which personas get each new page. No icons here, so the router can read it without loading them.
export type S62Persona = "elder" | "guardian" | "family" | "caregiver";

export const S62_PATHS = ["handoff-print"] as const;
export type S62Path = (typeof S62_PATHS)[number];

// CC-579, CC-580: today's hand-off, ready to print, for the people who read hand-offs (Guardian, family, caregivers).
// It opens from the caregiver's Hand-off screen, Guardian's Shift schedule and the family member's shifts, so it has
// no menu item of its own.
export const S62_FOR: Record<S62Persona, readonly S62Path[]> = {
  elder: [],
  guardian: ["handoff-print"],
  family: ["handoff-print"],
  caregiver: ["handoff-print"],
};
