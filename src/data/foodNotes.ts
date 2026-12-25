import type { ErrandRun, FoodKind, FoodNote, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can } from "./policy";
import { clock, member } from "./selectors";
import { aboutCandidates } from "./aboutMe";
import { ELDER, GUARDIAN } from "./demo";
import { uid } from "../lib/time";

// Sprint 65: Elder's food notes (CC-587) and showing them to helpers when they visit or shop (CC-588). Dummy data only.
// They sit on What matters to me, beside the free text "Food I like", which stays as it is. Each note is an Allergy, a
// Texture, a Like or a Dislike, up to 60 characters. Only Elder sees a new one until she picks who does; one Guardian
// writes is seen by Guardian and Elder, and Elder sees what changed. visibleNotes() is the one rule for who sees what:
// the permission matrix (a paid caregiver only on shift, nothing while sharing is paused) and then Elder's own picks.
// Every screen uses it, so no second rule can drift. Allergies always come first and always carry the word. Nothing is
// copied to the emergency card's own allergy list. The access log never holds the food or that it is an allergy.

export const FOOD_MAX = 60;
export const NOTES_MAX = 40;
export const FOOD_TITLE = "Food notes";
export const KINDS: { key: FoodKind; label: string; hint: string }[] = [
  { key: "allergy", label: "Allergy", hint: "e.g. peanuts" },
  { key: "texture", label: "Texture", hint: "e.g. soup without lumps" },
  { key: "like", label: "Like", hint: "e.g. ripe bananas" },
  { key: "dislike", label: "Dislike", hint: "e.g. black pepper" },
];
export const kindLabel = (k: FoodKind) => KINDS.find((x) => x.key === k)?.label ?? "Note";
const rank = (k: FoodKind) => KINDS.findIndex((x) => x.key === k);

export const ONLY_YOU = "Only you see this";
export const CARD_LINE = "The emergency card has its own allergy list. This note isn't copied to it.";
export const CARD_LINK = "Open the emergency card";
export const CHECK_LABELS = "Check labels before you buy";
export const ASK_IF_UNSURE = "Ask if you're unsure. A food that isn't here may still not suit Elder.";
export const HELPER_TITLE = "Elder's food notes";

const list = (s: State) => s.foodNotes ?? [];
const now = (s: State) => clock(s).toISOString();
const clean = (t: string) => t.replace(/\s+/g, " ").trim();
const sorted = (l: FoodNote[]) => [...l].sort((a, b) => rank(a.kind) - rank(b.kind) || a.at.localeCompare(b.at));

/** The notes this person may see right now, allergies first. Elder sees all of them. */
export function visibleNotes(s: State, viewer: string): FoodNote[] {
  if (!can(s, viewer, "read", "aboutMe")) return [];
  return sorted(list(s).filter((n) => viewer === ELDER || n.sharedWith.includes(viewer)));
}

/** Elder writes any note. Guardian adds one, or changes one she sees, while Elder lets her help write the page. */
export function mayAdd(s: State, by: string) {
  return can(s, by, "write", "aboutMe") && (by === ELDER || (by === GUARDIAN && s.aboutMe.guardianCanEdit));
}
export const mayChange = (s: State, by: string, n: FoodNote) => mayAdd(s, by) && (by === ELDER || n.sharedWith.includes(by));

export function noteProblem(s: State, kind: FoodKind | "", text: string): string | null {
  if (!KINDS.some((k) => k.key === kind)) return "Pick what kind of note it is.";
  const t = clean(text);
  if (!t) return "Write the food in a few words.";
  if (t.length > FOOD_MAX) return `Keep it to ${FOOD_MAX} characters.`;
  if (list(s).length >= NOTES_MAX) return `There's room for ${NOTES_MAX} notes. Remove one first.`;
  return null;
}

const tellElder = (s: State, key: string, what: string) =>
  pushAlert(s, { key, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `Guardian ${what} one of your food notes. Have a look when you like.`, link: "/app/elder/food-notes" });

export function addFood(s: State, by: string, kind: FoodKind, text: string): FoodNote | null {
  if (!allowed(s, by, "write", "aboutMe")) return null;
  if (!mayAdd(s, by)) { audit(s, by, "denied", "add a food note"); return null; }
  if (noteProblem(s, kind, text)) return null;
  const at = now(s);
  const n: FoodNote = { id: uid("fn"), kind, text: clean(text), by, at, sharedWith: by === ELDER ? [] : [by], ...(by === ELDER ? {} : { changedBy: by, changedAt: at }) };
  s.foodNotes = [...list(s), n];
  audit(s, by, "created", "a food note");
  if (by !== ELDER) tellElder(s, `food-${n.id}`, "added");
  return n;
}

export function editFood(s: State, by: string, id: string, kind: FoodKind, text: string): boolean {
  const n = list(s).find((x) => x.id === id);
  if (!n || !allowed(s, by, "write", "aboutMe")) return false;
  if (!mayChange(s, by, n)) { audit(s, by, "denied", "change a food note"); return false; }
  const t = clean(text);
  if (!KINDS.some((k) => k.key === kind) || !t || t.length > FOOD_MAX) return false;
  if (n.kind === kind && n.text === t) return true;
  const at = now(s);
  if (by === ELDER) { n.changedBy = undefined; n.changedAt = undefined; n.before = undefined; }
  else {
    // Keep what Elder last saw, even after several changes. A note Guardian wrote that she hasn't seen has no before.
    if (!n.changedBy) n.before = `${kindLabel(n.kind)}: ${n.text}`;
    n.changedBy = by; n.changedAt = at;
    tellElder(s, `food-${n.id}-${at}`, "changed");
  }
  n.kind = kind; n.text = t;
  audit(s, by, "updated", "a food note");
  return true;
}

/** Only Elder removes a note. */
export function removeFood(s: State, by: string, id: string): boolean {
  if (by !== ELDER) { audit(s, by, "denied", "remove a food note"); return false; }
  if (!list(s).some((x) => x.id === id)) return false;
  s.foodNotes = list(s).filter((x) => x.id !== id);
  audit(s, by, "removed", "a food note");
  return true;
}

/** AC2: only Elder picks who sees a note. It applies at once. */
export function shareFood(s: State, by: string, id: string, ids: string[]): boolean {
  if (by !== ELDER) { audit(s, by, "denied", "change who sees a food note"); return false; }
  const n = list(s).find((x) => x.id === id);
  if (!n) return false;
  const ok = new Set(aboutCandidates(s).map((m) => m.id));
  n.sharedWith = [...new Set(ids)].filter((x) => ok.has(x));
  audit(s, by, "updated", "who sees a food note");
  return true;
}

/** AC4: what Guardian added or changed since Elder last opened the page. */
export const changedForElder = (s: State) => sorted(list(s).filter((n) => !!n.changedBy));
export function seenFood(s: State, by: string) {
  if (by !== ELDER) return;
  for (const n of list(s)) { n.changedBy = undefined; n.changedAt = undefined; n.before = undefined; }
}

export function sharedLine(s: State, viewer: string, n: FoodNote) {
  const names = n.sharedWith.map((id) => (id === viewer ? "you" : member(s, id)?.short ?? "")).filter(Boolean);
  if (names.length) return `Shared with ${names.join(", ")}`;
  return viewer === ELDER ? ONLY_YOU : "Only Elder sees this";
}

/** CC-588 AC2, AC4, AC6: on a grocery run, the runner's own list shows the allergies shared with them. */
export function runNotes(s: State, viewer: string, r: Pick<ErrandRun, "by" | "place">): { allergies: FoodNote[]; others: number } | null {
  if (r.place !== "grocery" || r.by !== viewer || viewer === ELDER) return null;
  const notes = visibleNotes(s, viewer);
  if (!notes.length) return null;
  const allergies = notes.filter((n) => n.kind === "allergy");
  return { allergies, others: notes.length - allergies.length };
}

/** Someone left the circle: they come off every note's list. */
export function dropFromFood(s: State, memberId: string) {
  for (const n of list(s)) if (n.sharedWith.includes(memberId)) n.sharedWith = n.sharedWith.filter((x) => x !== memberId);
}
