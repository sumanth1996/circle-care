// Sprint 58: which personas get each new page. No icons here, so the router can read it without loading them.
export type S58Persona = "elder" | "guardian" | "family" | "caregiver";

export const S58_PATHS = ["on-call", "month-recap", "visit-tasks"] as const;
export type S58Path = (typeof S58_PATHS)[number];

// Elder sees who is on call tonight on her home, with no rota of her own to manage.
export const S58_FOR: Record<S58Persona, readonly S58Path[]> = {
  elder: [],
  guardian: ["on-call", "month-recap", "visit-tasks"],
  family: ["on-call", "visit-tasks"],
  caregiver: ["on-call", "visit-tasks"],
};
