import type { HomeTileId, State } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { clock } from "./selectors";
import { ELDER } from "./demo";

// Sprint 30: Easier for Elder. CC-272: Elder picks the tiles on her home. Her medicines and SOS always stay, with a
// line saying why. Guardian can suggest a layout from Elder's settings, but nothing changes until Elder accepts it.
// Time-sensitive prompts (the check-in, Undo, a decision, a plan B) aren't tiles and always show when they're due.

export interface HomeTile {
  id: HomeTileId;
  /** What Elder sees on "My home" and in Guardian's suggestion. */
  name: string;
  /** Only for the two tiles that can't be hidden: why they stay. */
  why?: string;
}

/** The tiles on Elder's home, in the order they appear. */
export const HOME_TILES: HomeTile[] = [
  { id: "next", name: "My medicines", why: "Your medicines always stay, so you never miss one." },
  { id: "sos", name: "SOS", why: "SOS always stays, so help is one tap away." },
  { id: "call", name: "Call my person" },
  { id: "hand", name: "I could use a hand" },
  { id: "scam", name: "Is this a scam?" },
  { id: "coming", name: "Coming today" },
  { id: "chat", name: "Family chat" },
  { id: "day", name: "My day" },
  { id: "steps", name: "Your next steps" },
  { id: "tips", name: "This week's tip" },
  { id: "quiet", name: "Taking a quiet day?" },
];

/** The two tiles that always stay. */
export const LOCKED_TILES: HomeTileId[] = HOME_TILES.filter((t) => t.why).map((t) => t.id);
const IDS = new Set<string>(HOME_TILES.map((t) => t.id));

export const tileName = (id: HomeTileId) => HOME_TILES.find((t) => t.id === id)?.name ?? id;
export const isLocked = (id: HomeTileId) => LOCKED_TILES.includes(id);

/** The tiles Elder has taken off. The family chat tile keeps its own setting from CC-165, so both stay in step. */
export function hiddenTiles(s: State): HomeTileId[] {
  const list = (s.settings.elderHiddenTiles ?? []).filter((id) => IDS.has(id) && !isLocked(id) && id !== "chat");
  return s.settings.elderChatOnHome ? list : [...list, "chat"];
}

/** Whether a tile shows on Elder's home. Medicines and SOS always do. */
export const showsTile = (s: State, id: HomeTileId) => isLocked(id) || !hiddenTiles(s).includes(id);

/** How many tiles Elder's home shows, counting the two that always stay. */
export const shownCount = (s: State) => HOME_TILES.filter((t) => showsTile(s, t.id)).length;

/** CC-272 criterion 4: what Elder hears and sees after a change. */
export const savedLine = (n: number) => `Saved. Your home now shows ${n} tile${n === 1 ? "" : "s"}.`;

/** Clean a list of tile ids: known, optional and once each, in the home's order. */
const clean = (ids: readonly string[]) => HOME_TILES.filter((t) => !isLocked(t.id) && ids.includes(t.id)).map((t) => t.id);

/** Write Elder's hidden tiles, keeping the chat tile in its own setting. */
function writeHidden(s: State, hidden: HomeTileId[]) {
  const list = clean(hidden);
  s.settings = { ...s.settings, elderHiddenTiles: list.filter((id) => id !== "chat"), elderChatOnHome: !list.includes("chat") };
}

/** CC-272 criterion 1: Elder shows or hides one tile. Only Elder; medicines and SOS can't be hidden. Returns the new count. */
export function setHomeTile(s: State, by: string, id: HomeTileId, show: boolean): number | null {
  if (by !== ELDER) { audit(s, by, "denied", "change Elder's home screen"); return null; }
  if (!IDS.has(id) || isLocked(id)) return null;
  const now = hiddenTiles(s);
  if (show === !now.includes(id)) return shownCount(s);
  writeHidden(s, show ? now.filter((x) => x !== id) : [...now, id]);
  audit(s, by, "updated", `her home screen (${show ? "showed" : "hid"} ${tileName(id)})`);
  return shownCount(s);
}

/** CC-272 criterion 3: Guardian suggests a layout, as the tiles to hide. Nothing on Elder's home changes yet. */
export function suggestHomeLayout(s: State, by: string, hidden: readonly string[]): boolean {
  if (by === ELDER || !allowed(s, by, "write", "settings")) return false;
  const list = clean(hidden);
  s.settings = { ...s.settings, elderTileSuggestion: { hidden: list, by, at: clock(s).toISOString() } };
  audit(s, by, "created", "a suggested home layout for Elder");
  return true;
}

/** Guardian takes back a suggestion Elder hasn't answered. */
export function withdrawSuggestion(s: State, by: string): boolean {
  const sug = s.settings.elderTileSuggestion;
  if (!sug || by === ELDER || !allowed(s, by, "write", "settings")) return false;
  s.settings = { ...s.settings, elderTileSuggestion: undefined };
  audit(s, by, "removed", "a suggested home layout for Elder");
  return true;
}

/** What Guardian's suggestion would change, in tile names: what it hides and what it brings back. */
export function suggestionChanges(s: State) {
  const sug = s.settings.elderTileSuggestion;
  if (!sug) return null;
  const now = hiddenTiles(s);
  const hides = sug.hidden.filter((id) => !now.includes(id));
  const shows = now.filter((id) => !sug.hidden.includes(id));
  return { by: sug.by, at: sug.at, hides, shows, count: HOME_TILES.length - clean(sug.hidden).length };
}

/** Elder accepts Guardian's suggestion. Only Elder. Guardian is told. Returns the new count. */
export function acceptSuggestion(s: State, by: string): number | null {
  const sug = s.settings.elderTileSuggestion;
  if (by !== ELDER) { audit(s, by, "denied", "accept a home layout for Elder"); return null; }
  if (!sug) return null;
  writeHidden(s, sug.hidden);
  s.settings = { ...s.settings, elderTileSuggestion: undefined };
  audit(s, by, "approved", "Guardian's suggested home layout");
  pushAlert(s, { to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `Elder accepted your home layout. Her home now shows ${shownCount(s)} tiles.`, link: "/app/guardian/settings" });
  return shownCount(s);
}

/** Elder keeps her home as it is. Only Elder. Guardian is told. */
export function declineSuggestion(s: State, by: string): boolean {
  if (by !== ELDER) { audit(s, by, "denied", "turn down a home layout for Elder"); return false; }
  if (!s.settings.elderTileSuggestion) return false;
  s.settings = { ...s.settings, elderTileSuggestion: undefined };
  audit(s, by, "declined", "Guardian's suggested home layout");
  pushAlert(s, { to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: "Elder kept her home as it is. Your suggested layout wasn't used.", link: "/app/guardian/settings" });
  return true;
}
