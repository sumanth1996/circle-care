// Sprint 61: which personas get each new page. No icons here, so the router can read it without loading them.
export type S61Persona = "elder" | "guardian" | "family" | "caregiver";

export const S61_PATHS = ["care-words", "my-notes"] as const;
export type S61Path = (typeof S61_PATHS)[number];

// Everyone gets Care words (CC-490) and their own private notes (CC-567). Elder's notes are hers alone, like anyone's.
export const S61_FOR: Record<S61Persona, readonly S61Path[]> = {
  elder: ["care-words", "my-notes"],
  guardian: ["care-words", "my-notes"],
  family: ["care-words", "my-notes"],
  caregiver: ["care-words", "my-notes"],
};

/** CC-564: an item opened from a shared link, inside each person's own app. */
export const ITEM_ROUTE = "item/:kind/:id";
