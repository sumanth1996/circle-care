import type { LifeSection, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { ELDER } from "./demo";
import { uid } from "../lib/time";

// Sprint 54, CC-371: Elder's life story. Elder, Guardian or Family can write a short section (her work, places she
// lived, people she loved). Nobody but Elder and its writer sees it until Elder approves it, and then only the
// people she picks for it see it. A paid caregiver sees only sections shared with them.

export const TITLE_MAX = 60;
export const TEXT_MAX = 1200;

export const canWriteLife = (s: State, who: string) => can(s, who, "write", "lifeStory");

/** Who sees a section: Elder and its writer always; others once Elder approved it and picked them. */
export function canSeeLife(s: State, viewer: string, x: LifeSection) {
  if (!can(s, viewer, "read", "lifeStory")) return false;
  if (viewer === ELDER || viewer === x.by) return true;
  return !!x.approvedAt && x.sharedWith.includes(viewer);
}

export const lifeFor = (s: State, viewer: string) => (s.lifeStory ?? []).filter((x) => canSeeLife(s, viewer, x)).sort((a, b) => a.at.localeCompare(b.at));

/** Elder's queue: sections someone else wrote that wait for her. */
export const lifeToApprove = (s: State) => (s.lifeStory ?? []).filter((x) => !x.approvedAt);

/** People Elder can share a section with. */
export const lifeCandidates = (s: State) => s.members.filter((m) => m.status === "active" && m.id !== ELDER);

/** Add a section. Elder's own sections start approved and shared with nobody until she picks. */
export function addLife(s: State, by: string, title: string, text: string): LifeSection | null {
  if (!allowed(s, by, "write", "lifeStory")) return null;
  const t = title.replace(/\s+/g, " ").trim();
  const body = text.trim();
  if (!t || !body || t.length > TITLE_MAX || body.length > TEXT_MAX) return null;
  const now = clock(s).toISOString();
  const x: LifeSection = { id: uid("life"), title: t, text: body, by, at: now, sharedWith: [], ...(by === ELDER ? { approvedAt: now } : {}) };
  s.lifeStory = [...(s.lifeStory ?? []), x];
  if (by !== ELDER) pushAlert(s, { to: ["elder"], severity: "info", title: "A new part of your life story", detail: "Nobody else sees it until you approve it and choose who sees it.", link: "/app/elder/life-story", key: `life-${x.id}` });
  audit(s, by, "created", "a life story section");
  return x;
}

/** Elder approves a section and picks who sees it. Only Elder; only active members. */
export function approveLife(s: State, by: string, id: string, sharedWith: string[]) {
  if (by !== ELDER || roleOf(s, by) !== "elder" || !allowed(s, by, "write", "lifeStory")) return false;
  const x = (s.lifeStory ?? []).find((y) => y.id === id);
  if (!x) return false;
  const ok = new Set(lifeCandidates(s).map((m) => m.id));
  x.sharedWith = [...new Set(sharedWith)].filter((m) => ok.has(m));
  x.approvedAt = x.approvedAt ?? clock(s).toISOString();
  audit(s, by, "approved", "a life story section");
  return true;
}

/** Elder removes a section, or its writer removes one Elder hasn't approved yet. */
export function removeLife(s: State, by: string, id: string) {
  const x = (s.lifeStory ?? []).find((y) => y.id === id);
  if (!x) return false;
  if (!(by === ELDER || (by === x.by && !x.approvedAt))) { audit(s, by, "denied", "remove a life story section"); return false; }
  s.lifeStory = (s.lifeStory ?? []).filter((y) => y.id !== id);
  audit(s, by, "removed", "a life story section");
  return true;
}
