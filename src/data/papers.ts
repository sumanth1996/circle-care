import type { PaperAudience, PaperKind, PaperPlace, State } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { uid } from "../lib/time";

// Sprint 57: where important papers are kept (CC-528, CC-529). Dummy profiles only.
// CC-528: Elder or Guardian picks a kind of paper from a short list and writes where it's kept. Locations only: there is
// no upload button anywhere, and text that looks like a long number (an account, policy or ID number) is refused with a
// note asking not to store numbers here.
// CC-529: each entry shows to Only Guardian (with Elder) or the whole circle. A new entry starts as Only Guardian.
// Elder's choice wins: once she picks, Guardian can't change it.

export const WHERE_MAX = 120;

export const PAPER_KINDS: { key: PaperKind; label: string }[] = [
  { key: "id", label: "ID and passport" },
  { key: "insurance", label: "Insurance cards" },
  { key: "will", label: "Will" },
  { key: "poa", label: "Power of attorney" },
  { key: "advanceCare", label: "Advance care plan" },
  { key: "house", label: "House papers" },
  { key: "other", label: "Other papers" },
];

export const AUDIENCES: { key: PaperAudience; label: string; hint: string }[] = [
  { key: "guardian", label: "Only Guardian", hint: "Only Elder and Guardian see where it's kept." },
  { key: "circle", label: "Whole circle", hint: "Everyone in Elder's circle sees where it's kept." },
];

export const NUMBER_NOTE = "This looks like a number. Please don't store numbers here, only where the paper is kept.";

const clean = (t: string) => t.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();

/** CC-528: seven or more digits in a row, spaces and dashes allowed between them. */
export const looksLikeNumber = (t: string) => /\d(?:[\s-]?\d){6,}/.test(t);

/** Why a place can't be saved, in plain words, or null. */
export function placeProblem(kind: PaperKind, where: string): string | null {
  if (!PAPER_KINDS.some((k) => k.key === kind)) return "Pick a kind of paper.";
  const w = clean(where);
  if (!w) return "Write where it's kept.";
  if (w.length > WHERE_MAX) return `Keep it to ${WHERE_MAX} characters.`;
  if (looksLikeNumber(w)) return NUMBER_NOTE;
  return null;
}

const full = (s: State, viewer: string) => { const r = roleOf(s, viewer); return r === "elder" || r === "guardian"; };

/** CC-529: what one person sees. Only Guardian entries show to Elder and Guardian alone. */
export function papersFor(s: State, viewer: string): PaperPlace[] {
  if (!can(s, viewer, "read", "papers")) return [];
  const order = PAPER_KINDS.map((k) => k.key);
  return (s.papers ?? []).filter((p) => p.audience === "circle" || full(s, viewer)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

export const kindLabel = (k: PaperKind) => PAPER_KINDS.find((x) => x.key === k)?.label ?? "Papers";

/** CC-528: add where a paper is kept. CC-529: it starts as Only Guardian. */
export function addPlace(s: State, by: string, kind: PaperKind, where: string): PaperPlace | null {
  if (!allowed(s, by, "write", "papers")) return null;
  if (placeProblem(kind, where)) { audit(s, by, "denied", "save where a paper is kept"); return null; }
  const p: PaperPlace = { id: uid("pp"), kind, where: clean(where), audience: "guardian", by, at: clock(s).toISOString() };
  s.papers = [...(s.papers ?? []), p];
  audit(s, by, "created", "where a paper is kept");
  return p;
}

/** CC-528: change where it's kept, with the same number check. */
export function editPlace(s: State, by: string, id: string, where: string) {
  const p = (s.papers ?? []).find((x) => x.id === id);
  if (!p || !allowed(s, by, "write", "papers") || placeProblem(p.kind, where)) return false;
  p.where = clean(where);
  audit(s, by, "updated", "where a paper is kept");
  return true;
}

/** CC-529: Elder or Guardian picks who sees it. Once Elder picks, Guardian can't change it. */
export function setAudience(s: State, by: string, id: string, audience: PaperAudience) {
  const p = (s.papers ?? []).find((x) => x.id === id);
  if (!p || !allowed(s, by, "write", "papers") || !AUDIENCES.some((a) => a.key === audience)) return false;
  const elder = roleOf(s, by) === "elder";
  if (!elder && p.elderSet) { audit(s, by, "denied", "change who sees a paper Elder chose for"); return false; }
  p.audience = audience;
  if (elder) p.elderSet = true;
  audit(s, by, "updated", `who sees where a paper is kept (${audience === "circle" ? "whole circle" : "only Guardian"})`);
  return true;
}

/** Elder or Guardian takes an entry off. */
export function removePlace(s: State, by: string, id: string) {
  const p = (s.papers ?? []).find((x) => x.id === id);
  if (!p || !allowed(s, by, "write", "papers")) return false;
  if (p.elderSet && roleOf(s, by) !== "elder") { audit(s, by, "denied", "remove a paper Elder chose for"); return false; }
  s.papers = (s.papers ?? []).filter((x) => x.id !== id);
  audit(s, by, "removed", "where a paper is kept");
  return true;
}
