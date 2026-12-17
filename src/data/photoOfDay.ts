import type { DayPhoto, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can } from "./policy";
import { clock, todayOf } from "./selectors";
import { ELDER } from "./demo";
import { photos, type PhotoKey } from "./images";
import { uid } from "../lib/time";

// Sprint 55: photo of the day (CC-487, CC-488).
// CC-487: Guardian or family share a photo with a short caption (plain text, up to 80 characters). It shows large on
// Elder's home for that day (Pacific time). With more than one, Elder steps through them with Previous and Next. The
// demo uses only stock photos that already live in the app, never an upload.
// CC-488: Elder can hide a photo or keep it. Hide takes it off her home and its sender isn't told: the flag is Elder's
// alone and no one else's view changes. Keep moves it to a Favourites row on her home.

export const CAPTION_MAX = 80;
/** The stock photos a sender can pick from. Only images that ship with the app. */
export const STOCK: PhotoKey[] = ["family", "couple", "coupleOutdoors", "laughing", "elderPortrait"];

const clean = (t: string) => t.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();

/** Why a caption can't be used, or null. */
export function captionProblem(text: string): string | null {
  const t = clean(text);
  if (t.length > CAPTION_MAX) return `Keep it to ${CAPTION_MAX} characters.`;
  return null;
}

export const photoSrc = (p: Pick<DayPhoto, "photo">) => (photos[p.photo as PhotoKey] ?? photos.family).src();
export const photoAlt = (p: Pick<DayPhoto, "photo">) => (photos[p.photo as PhotoKey] ?? photos.family).alt;

/** CC-487: share a photo for today. Guardian or family, stock photos only. */
export function sharePhoto(s: State, by: string, photo: PhotoKey, caption: string): DayPhoto | null {
  if (by === ELDER || !allowed(s, by, "write", "dayPhotos")) return null;
  if (!STOCK.includes(photo) || captionProblem(caption)) return null;
  const p: DayPhoto = { id: uid("dp"), photo, caption: clean(caption), day: todayOf(s), by, at: clock(s).toISOString() };
  s.dayPhotos = [...(s.dayPhotos ?? []), p];
  pushAlert(s, { key: `day-photo-${p.day}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: "There's a photo of the day on your home screen.", link: "/app/elder" });
  audit(s, by, "created", "a photo of the day");
  return p;
}

/** CC-487, CC-488: the photos on Elder's home today, oldest first. Hidden or kept ones aren't in it. */
export const todaysPhotos = (s: State) => (s.dayPhotos ?? []).filter((p) => p.day === todayOf(s) && !p.hiddenAt && !p.keptAt).sort((a, b) => a.at.localeCompare(b.at));

/** CC-488: Elder's Favourites row, newest first. */
export const favourites = (s: State) => (s.dayPhotos ?? []).filter((p) => p.keptAt && !p.hiddenAt).sort((a, b) => b.keptAt!.localeCompare(a.keptAt!));

/**
 * What a sender sees of the photos they shared. The hidden flag is never part of it: a photo Elder hid looks the same
 * as one she didn't, so the sender isn't told.
 */
export function sentBy(s: State, viewer: string) {
  if (!can(s, viewer, "read", "dayPhotos")) return [];
  return (s.dayPhotos ?? []).filter((p) => p.by === viewer).sort((a, b) => b.at.localeCompare(a.at)).map(({ id, photo, caption, day, at }) => ({ id, photo, caption, day, at }));
}

function elderPhoto(s: State, by: string, id: string) {
  if (by !== ELDER) { audit(s, by, "denied", "change Elder's photos"); return undefined; }
  if (!allowed(s, by, "respond", "dayPhotos")) return undefined;
  return (s.dayPhotos ?? []).find((p) => p.id === id);
}

/** CC-488: Elder hides a photo. No alert, and the sender's view doesn't change. */
export function hidePhoto(s: State, by: string, id: string) {
  const p = elderPhoto(s, by, id);
  if (!p || p.hiddenAt) return false;
  p.hiddenAt = clock(s).toISOString();
  audit(s, by, "updated", "a photo of the day (hidden)");
  return true;
}

/** CC-488: Elder keeps a photo. It moves to her Favourites row. */
export function keepPhoto(s: State, by: string, id: string) {
  const p = elderPhoto(s, by, id);
  if (!p || p.hiddenAt || p.keptAt) return false;
  p.keptAt = clock(s).toISOString();
  audit(s, by, "updated", "a photo of the day (kept)");
  return true;
}
