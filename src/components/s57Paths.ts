// Sprint 57: which personas get each new page. No icons here, so the router can read it without loading them.
export type S57Persona = "elder" | "guardian" | "family" | "caregiver";

export const S57_PATHS = ["aids", "papers", "recaps"] as const;
export type S57Path = (typeof S57_PATHS)[number];

export const S57_FOR: Record<S57Persona, readonly S57Path[]> = {
  elder: ["aids", "papers"],
  guardian: ["aids", "papers", "recaps"],
  family: ["aids", "papers"],
  caregiver: ["aids", "papers"],
};
