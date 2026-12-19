// Sprint 59: which personas get each new page. No icons here, so the router can read it without loading them.
export type S59Persona = "elder" | "guardian" | "family" | "caregiver";

export const S59_PATHS = ["week-ahead", "corrections", "next-shift"] as const;
export type S59Path = (typeof S59_PATHS)[number];

// Elder has her own week on her home, so Week ahead is for the circle. The next-shift preview is a caregiver's alone.
export const S59_FOR: Record<S59Persona, readonly S59Path[]> = {
  elder: ["corrections"],
  guardian: ["week-ahead", "corrections"],
  family: ["week-ahead", "corrections"],
  caregiver: ["week-ahead", "corrections", "next-shift"],
};
