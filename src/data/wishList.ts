import type { State, WishItem, WishKind } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, personaOf } from "./selectors";
import { ELDER } from "./demo";
import { GIFT_LINE } from "./apptPrivacy";
import { uid } from "../lib/time";

// Sprint 55: Elder's wish list (CC-369, CC-370).
// CC-369: Elder writes what she'd like and "Please don't" notes. Guardian and family see both and can tap "I'll get
// this" on a wish, so gifts don't double up. A claimed wish shows "Taken" to everyone else, never who. Elder never sees
// who claimed it (nor that it was claimed, so a gift stays a surprise). Only the person who claimed it sees "You're
// getting this". There is no price, shop link or payment field: the words are refused if they hold a price or a link.
// CC-370: Guardian can suggest a safety-minded item, like a night light. It shows to Elder as "Suggested by Guardian"
// with Accept and No thanks. No thanks takes it off, and Guardian sees only a neutral note.

export const TEXT_MAX = 80;
export const TAKEN = "Taken";
export const MINE = "You're getting this";
export const SUGGESTED_BY = "Suggested by Guardian";
export const DECLINED_NOTE = "Elder kept the list as it is.";
/** Ideas Guardian can tap to suggest. Safety-minded, never a brand or a shop. */
export const SAFETY_IDEAS = ["A night light for the hallway", "A grab bar by the bath", "A non-slip bath mat"] as const;
/** Access log lines about a claim carry this, and the Privacy Center never lists them, so a gift stays a surprise. */
export const GIFT_TAG = GIFT_LINE;
export const MONEY_PROBLEM = "Please leave out prices and shop links. Just say what it is.";

const clean = (t: string) => t.replace(/\s+/g, " ").replace(/[<>]/g, "").trim();
const looksLikeMoneyOrLink = (t: string) => /[$€£¥]|\b\d+(?:\.\d{2})?\s*(?:dollars?|usd|bucks)\b|https?:|www\.|\.(?:com|net|org|shop|store)\b/i.test(t);

/** Why a wish can't be saved, in plain words, or null. */
export function wishProblem(text: string): string | null {
  const t = clean(text);
  if (!t) return "Write a few words first.";
  if (t.length > TEXT_MAX) return `Keep it to ${TEXT_MAX} characters.`;
  if (looksLikeMoneyOrLink(t)) return MONEY_PROBLEM;
  return null;
}

const live = (s: State) => (s.wishList ?? []).filter((w) => !w.removedAt);
const waiting = (w: WishItem) => !!w.suggested && !w.acceptedAt && !w.declinedAt;

/** What one person sees of one line. No claimer's name is ever in it. */
export type WishView = {
  id: string; kind: WishKind; text: string;
  /** Shown as "Suggested by Guardian" while it waits for Elder. */
  suggested: boolean; waiting: boolean;
  /** "Taken" for everyone but the claimer; Elder never sees it. */
  taken: boolean; mine: boolean;
  mayClaim: boolean; mayRemove: boolean; mayAnswer: boolean;
};

/** CC-369, CC-370: the list as this person sees it. Wishes first, then "Please don't" notes, oldest first. */
export function wishesFor(s: State, viewer: string): WishView[] {
  if (!can(s, viewer, "read", "wishList")) return [];
  const elder = viewer === ELDER;
  const mayRespond = !elder && can(s, viewer, "respond", "wishList");
  return live(s)
    // A suggestion that waits shows only to Elder and to the person who suggested it.
    .filter((w) => !waiting(w) || elder || w.by === viewer)
    .sort((a, b) => (a.kind === b.kind ? a.at.localeCompare(b.at) : a.kind === "wish" ? -1 : 1))
    .map((w) => {
      const isWaiting = waiting(w);
      const taken = !elder && !!w.claimedBy && w.claimedBy !== viewer;
      const mine = !elder && w.claimedBy === viewer;
      return {
        id: w.id, kind: w.kind, text: w.text, suggested: !!w.suggested && isWaiting, waiting: isWaiting, taken, mine,
        mayClaim: mayRespond && w.kind === "wish" && !isWaiting && !w.claimedBy,
        mayRemove: elder && !isWaiting,
        mayAnswer: elder && isWaiting,
      };
    });
}

/** CC-370: the neutral notes Guardian sees for her suggestions Elder said No thanks to. */
export function declinedFor(s: State, viewer: string) {
  return (s.wishList ?? []).filter((w) => w.suggested && w.declinedAt && w.by === viewer).map((w) => ({ id: w.id, text: w.text, at: w.declinedAt! }));
}

/** CC-369: Elder adds a wish or a "Please don't" note. Only Elder. */
export function addWish(s: State, by: string, kind: WishKind, text: string): WishItem | null {
  if (by !== ELDER || roleOf(s, by) !== "elder") { audit(s, by, "denied", "add to Elder's wish list"); return null; }
  if (!allowed(s, by, "write", "wishList") || wishProblem(text) || (kind !== "wish" && kind !== "dont")) return null;
  const w: WishItem = { id: uid("wish"), kind, text: clean(text), by, at: clock(s).toISOString() };
  s.wishList = [...(s.wishList ?? []), w];
  audit(s, by, "created", kind === "wish" ? "a wish on the wish list" : "a \"Please don't\" note");
  return w;
}

/** Elder takes a line off her list. It stays in the record as removed. */
export function removeWish(s: State, by: string, id: string) {
  const w = live(s).find((x) => x.id === id);
  if (!w || by !== ELDER || !allowed(s, by, "write", "wishList")) { if (w && by !== ELDER) audit(s, by, "denied", "remove from Elder's wish list"); return false; }
  w.removedAt = clock(s).toISOString();
  audit(s, by, "removed", "a wish list line");
  return true;
}

/**
 * CC-369: "I'll get this". First claim wins. The log line is tagged so the Privacy Center never lists it, and nobody
 * is told who claimed it. Elder gets no alert.
 */
export function claimWish(s: State, by: string, id: string) {
  const w = live(s).find((x) => x.id === id);
  if (!w || w.kind !== "wish" || waiting(w) || by === ELDER) return false;
  if (!allowed(s, by, "respond", "wishList")) return false;
  if (w.claimedBy) return w.claimedBy === by;
  w.claimedBy = by;
  w.claimedAt = clock(s).toISOString();
  audit(s, by, "updated", `a wish list item (claimed) ${GIFT_TAG}`);
  return true;
}

/** Only the person who claimed a wish can let it go again. */
export function unclaimWish(s: State, by: string, id: string) {
  const w = live(s).find((x) => x.id === id);
  if (!w || w.claimedBy !== by) return false;
  delete w.claimedBy;
  delete w.claimedAt;
  audit(s, by, "updated", `a wish list item (let go) ${GIFT_TAG}`);
  return true;
}

/** CC-370: Guardian suggests a safety-minded item. It waits for Elder. */
export function suggestWish(s: State, by: string, text: string): WishItem | null {
  if (!allowed(s, by, "propose", "wishList") || wishProblem(text)) return null;
  const w: WishItem = { id: uid("wish"), kind: "wish", text: clean(text), by, at: clock(s).toISOString(), suggested: true };
  s.wishList = [...(s.wishList ?? []), w];
  pushAlert(s, { key: `wish-suggest-${w.id}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: "Guardian suggested something for your wish list. You can accept it or say no thanks.", link: "/app/elder/wishes" });
  audit(s, by, "created", "a suggestion for Elder's wish list");
  return w;
}

/** CC-370: Elder answers a suggestion. No thanks takes it off; whoever suggested it sees a neutral note. */
export function answerSuggestion(s: State, by: string, id: string, accept: boolean) {
  const w = live(s).find((x) => x.id === id);
  if (!w || !waiting(w)) return false;
  if (by !== ELDER || !allowed(s, by, "write", "wishList")) { if (by !== ELDER) audit(s, by, "denied", "answer a wish list suggestion"); return false; }
  const now = clock(s).toISOString();
  if (accept) {
    w.acceptedAt = now;
    audit(s, by, "approved", "a wish list suggestion");
    return true;
  }
  w.declinedAt = now;
  w.removedAt = now;
  const p = personaOf(w.by);
  if (p && p !== "elder") pushAlert(s, { key: `wish-declined-${w.id}`, to: [p], severity: "info", title: "Update from Circle Care", detail: `Elder looked at your suggestion. ${DECLINED_NOTE}`, link: `/app/${p}/wishes` });
  audit(s, by, "declined", "a wish list suggestion");
  return true;
}
