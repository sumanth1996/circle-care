import type { MoveKey, MoveNote, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can } from "./policy";
import { clock, member } from "./selectors";
import { aboutCandidates } from "./aboutMe";
import { ELDER, GUARDIAN } from "./demo";

// Sprint 65: How to help me move (CC-597) and showing it to a caregiver on a visit day (CC-598). Dummy data only.
// Four short notes, Standing, Walking, Steps and Car, in Elder's own words. The page says they aren't care instructions,
// and nothing here suggests how to lift, hold or move anyone. Elder picks who sees each one. What Guardian writes waits
// as a draft: only Elder and Guardian see it, and helpers see nothing new until Elder says it looks right or changes it.
// The access log names the part, never the words.

export const MOVE_MAX = 160;
export const MOVE_TITLE = "How to help me move";
export const OWN_WORDS = "These are Elder's own words about what she likes. They aren't care instructions.";
export const LOOKS_RIGHT = "Looks right";
export const PARTS: { key: MoveKey; title: string; hint: string; placeholder: string }[] = [
  { key: "standing", title: "Standing", hint: "Getting up from a chair or bed", placeholder: "Please give me a minute to…" },
  { key: "walking", title: "Walking", hint: "Around the house and outside", placeholder: "I like to…" },
  { key: "steps", title: "Steps", hint: "Going up and down", placeholder: "I go…" },
  { key: "car", title: "Car", hint: "Getting in and out", placeholder: "I sit…" },
];
export const partTitle = (k: MoveKey) => PARTS.find((x) => x.key === k)?.title ?? "";

const list = (s: State) => s.moveNotes ?? [];
const find = (s: State, key: MoveKey) => list(s).find((n) => n.key === key);
const now = (s: State) => clock(s).toISOString();
const clean = (t: string) => t.replace(/\r\n?/g, "\n").trim();

/** Elder and Guardian write. Guardian only while Elder lets her help with What matters to me. */
export const mayWrite = (s: State, by: string) => can(s, by, "write", "aboutMe") && (by === ELDER || (by === GUARDIAN && s.aboutMe.guardianCanEdit));

/** What one person sees of each part. Drafts reach only Elder and Guardian. */
export function moveView(s: State, viewer: string): { key: MoveKey; title: string; hint: string; placeholder: string; note?: MoveNote; draft?: MoveNote["draft"]; canWrite: boolean }[] {
  const canRead = can(s, viewer, "read", "aboutMe");
  const writes = mayWrite(s, viewer);
  return PARTS.map((p) => {
    const n = find(s, p.key);
    const own = viewer === ELDER || (viewer === GUARDIAN && (n?.by === GUARDIAN || !!n?.sharedWith.includes(GUARDIAN)));
    const note = canRead && n && n.text && (own || n.sharedWith.includes(viewer)) ? n : undefined;
    const draft = canRead && (viewer === ELDER || viewer === GUARDIAN) ? n?.draft : undefined;
    // Guardian can't write over words Elder hasn't shared with her.
    const hidden = viewer === GUARDIAN && !!n?.text && !note;
    return { ...p, note, draft, canWrite: writes && !hidden };
  }).filter((x) => x.note || x.draft || x.canWrite);
}

/** CC-598: the notes a helper sees on a visit day. can() keeps a paid caregiver to their shift. */
export function helperMoves(s: State, viewer: string): MoveNote[] {
  if (viewer === ELDER || !can(s, viewer, "read", "aboutMe")) return [];
  return PARTS.map((p) => find(s, p.key)).filter((n): n is MoveNote => !!n?.text && n.sharedWith.includes(viewer));
}

export function saveMove(s: State, by: string, key: MoveKey, text: string): boolean {
  if (!PARTS.some((p) => p.key === key) || !allowed(s, by, "write", "aboutMe")) return false;
  const view = moveView(s, by).find((x) => x.key === key);
  if (!view?.canWrite) { audit(s, by, "denied", "change How to help me move"); return false; }
  const t = clean(text).slice(0, MOVE_MAX);
  const n = find(s, key);
  const at = now(s);
  if (by === ELDER) {
    if (!t) {
      if (!n) return false;
      s.moveNotes = list(s).filter((x) => x !== n);
      audit(s, by, "removed", `How to help me move (${partTitle(key)})`);
      return true;
    }
    if (n) { n.text = t; n.by = by; n.at = at; delete n.draft; }
    else s.moveNotes = [...list(s), { key, text: t, by, at, sharedWith: [] }];
    audit(s, by, n ? "updated" : "created", `How to help me move (${partTitle(key)})`);
    return true;
  }
  if (!t || t === n?.text) return false;
  const draft = { text: t, by, at };
  if (n) n.draft = draft; else s.moveNotes = [...list(s), { key, text: "", by, at, sharedWith: [], draft }];
  audit(s, by, n ? "updated" : "created", `How to help me move (${partTitle(key)}), waiting for Elder`);
  pushAlert(s, { key: `move-${key}-${at}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: "Guardian wrote something on How to help me move. Nobody else sees it until you say it looks right.", link: "/app/elder/moving-notes" });
  return true;
}

/** Elder's "Looks right" on Guardian's words, or turning them down. Who sees the part doesn't change. */
export function answerDraft(s: State, by: string, key: MoveKey, ok: boolean): boolean {
  const n = find(s, key);
  if (by !== ELDER) { audit(s, by, "denied", "answer for Elder on How to help me move"); return false; }
  if (!n?.draft) return false;
  if (ok) { n.text = n.draft.text; n.by = n.draft.by; n.at = now(s); }
  delete n.draft;
  if (!n.text) s.moveNotes = list(s).filter((x) => x !== n);
  audit(s, by, ok ? "approved" : "declined", `How to help me move (${partTitle(key)})`);
  return true;
}

export function shareMove(s: State, by: string, key: MoveKey, ids: string[]): boolean {
  if (by !== ELDER) { audit(s, by, "denied", "change who sees How to help me move"); return false; }
  const n = find(s, key);
  if (!n?.text) return false;
  const ok = new Set(aboutCandidates(s).map((m) => m.id));
  n.sharedWith = [...new Set(ids)].filter((x) => ok.has(x));
  audit(s, by, "updated", `who sees How to help me move (${partTitle(key)})`);
  return true;
}

export function moveSharedLine(s: State, viewer: string, n: MoveNote) {
  const names = n.sharedWith.map((id) => (id === viewer ? "you" : member(s, id)?.short ?? "")).filter(Boolean);
  if (names.length) return `Shared with ${names.join(", ")}`;
  return viewer === ELDER ? "Only you see this" : "Only you and Elder see this";
}

export function dropFromMoves(s: State, memberId: string) {
  for (const n of list(s)) if (n.sharedWith.includes(memberId)) n.sharedWith = n.sharedWith.filter((x) => x !== memberId);
}
