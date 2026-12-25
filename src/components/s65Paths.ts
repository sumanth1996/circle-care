// Sprint 65: which personas get each new page. No icons here, so the router can read it without loading them.
export type S65Persona = "elder" | "guardian" | "family" | "caregiver";

export const S65_PATHS = ["food-notes", "moving-notes", "rest-check", "circle-starters", "sitter-link", "who-looked"] as const;
export type S65Path = (typeof S65_PATHS)[number];

// Food notes and How to help me move are Elder's, and each helper sees only what she shared (CC-587, CC-597). My rest
// check is each helper's own (CC-593). Circle starters are Guardian's (CC-602). A sitter link needs both Guardian and
// Elder (CC-604). Who looked this week is Elder's alone (CC-606).
export const S65_FOR: Record<S65Persona, readonly S65Path[]> = {
  elder: ["food-notes", "moving-notes", "sitter-link", "who-looked"],
  guardian: ["food-notes", "moving-notes", "rest-check", "circle-starters", "sitter-link"],
  family: ["food-notes", "moving-notes", "rest-check"],
  caregiver: ["food-notes", "moving-notes", "rest-check"],
};
