import type { State } from "./types";
import { audit } from "./store";
import { roleOf } from "./policy";
import whatsNew from "./whats-new.json";

// Sprint 53: small per-person settings.
// CC-511: a preferred name and how to say it, set by the person themselves (each up to 40 characters, plain text).
// CC-435: keyboard shortcuts on or off for this person, on every device.
// CC-470: the newest What's new sprint this person has opened, for the "New" badge.
// CC-464: Elder can turn the day clock off on her home. Only Elder changes it.

export const NAME_MAX = 40;
const clean = (t: string) => [...t].filter((c) => c.charCodeAt(0) > 31 && c !== "<" && c !== ">").join("").replace(/\s+/g, " ").trim();
const active = (s: State, by: string) => s.members.find((m) => m.id === by && m.status === "active");

/** CC-511: why a preferred name or hint can't be saved, or null. */
export function nameProblem(name: string, soundsLike: string): string | null {
  if (clean(name).length > NAME_MAX) return `Keep the name to ${NAME_MAX} characters.`;
  if (clean(soundsLike).length > NAME_MAX) return `Keep how to say it to ${NAME_MAX} characters.`;
  if (!clean(name) && clean(soundsLike)) return "Add the name first, then how to say it.";
  return null;
}

/** CC-511: a person sets their own preferred name and hint. Empty clears both. Nobody sets it for someone else. */
export function setPreferredName(s: State, by: string, name: string, soundsLike = "") {
  const me = active(s, by);
  if (!me || nameProblem(name, soundsLike)) { audit(s, by, "denied", "change my preferred name"); return false; }
  const n = clean(name), h = clean(soundsLike);
  if (!n) {
    if (!me.preferredName && !me.soundsLike) return true;
    delete me.preferredName; delete me.soundsLike;
    audit(s, by, "removed", "my preferred name");
    return true;
  }
  me.preferredName = n;
  if (h) me.soundsLike = h; else delete me.soundsLike;
  audit(s, by, "updated", "my preferred name");
  return true;
}

/** CC-512: what the circle calls someone: the preferred name when set, otherwise the short name. */
export const calledName = (m: { short: string; preferredName?: string } | undefined) => m?.preferredName || m?.short;

/** CC-435: shortcuts are on unless this person turned them off. */
export const shortcutsOn = (s: State, who: string) => !s.members.find((m) => m.id === who)?.shortcutsOff;

export function setShortcuts(s: State, by: string, on: boolean) {
  const me = active(s, by);
  if (!me) { audit(s, by, "denied", "change keyboard shortcuts"); return false; }
  if (!!me.shortcutsOff === !on) return true;
  if (on) delete me.shortcutsOff; else me.shortcutsOff = true;
  audit(s, by, "updated", `my keyboard shortcuts (${on ? "on" : "off"})`);
  return true;
}

/** CC-470: the newest sprint in What's new. */
export const newestSprint = () => (whatsNew as { sprint: number }[]).reduce((n, e) => Math.max(n, e.sprint), 0);

/** CC-470: the badge shows when there's a sprint newer than the one this person last opened. */
export function hasNew(s: State, who: string, newest = newestSprint()) {
  const m = s.members.find((x) => x.id === who);
  return !!m && newest > (m.lastSeenSprint ?? 0);
}

/** CC-470: opening What's new marks it seen. No audit: it's only a read marker. */
export function markWhatsNewSeen(s: State, by: string, sprint = newestSprint()) {
  const me = active(s, by);
  if (!me || (me.lastSeenSprint ?? 0) >= sprint) return;
  me.lastSeenSprint = sprint;
}

/** CC-464: whether Elder's day clock shows on her home. */
export const dayClockOn = (s: State) => !s.members.find((m) => roleOf(s, m.id) === "elder")?.hideDayClock;

/** CC-464: only Elder turns her day clock on or off. */
export function setDayClock(s: State, by: string, on: boolean) {
  const me = active(s, by);
  if (!me || roleOf(s, by) !== "elder") { audit(s, by, "denied", "change Elder's day clock"); return false; }
  if (!!me.hideDayClock === !on) return true;
  if (on) delete me.hideDayClock; else me.hideDayClock = true;
  audit(s, by, "updated", `my day clock (${on ? "on" : "off"})`);
  return true;
}
