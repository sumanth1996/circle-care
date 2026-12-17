// Sprint 53: which personas get each new page. No icons here, so the router can read it without loading them.
export type S53Persona = "elder" | "guardian" | "family" | "caregiver";

export const S53_PATHS = ["notices", "weekly-goal"] as const;
export type S53Path = (typeof S53_PATHS)[number];

export const S53_FOR: Record<S53Persona, readonly S53Path[]> = {
  elder: ["notices", "weekly-goal"],
  guardian: ["notices", "weekly-goal"],
  family: ["notices", "weekly-goal"],
  caregiver: ["notices", "weekly-goal"],
};
