// Sprint 55: which personas get each new page. No icons here, so the router can read it without loading them.
export type S55Persona = "elder" | "guardian" | "family" | "caregiver";

export const S55_PATHS = ["wishes", "year", "photos", "dates"] as const;
export type S55Path = (typeof S55_PATHS)[number];

export const S55_FOR: Record<S55Persona, readonly S55Path[]> = {
  elder: ["wishes", "year", "dates"],
  guardian: ["wishes", "year", "photos", "dates"],
  family: ["wishes", "year", "photos", "dates"],
  caregiver: ["year", "dates"],
};
