// Sprint 54: which personas get each new page. No icons here, so the router can read it without loading them.
export type S54Persona = "elder" | "guardian" | "family" | "caregiver";

export const S54_PATHS = ["house-notes", "life-story", "binder", "welcome-note"] as const;
export type S54Path = (typeof S54_PATHS)[number];

export const S54_FOR: Record<S54Persona, readonly S54Path[]> = {
  elder: ["house-notes", "life-story", "binder"],
  guardian: ["house-notes", "life-story", "binder", "welcome-note"],
  family: ["house-notes", "life-story"],
  caregiver: ["house-notes", "life-story"],
};
