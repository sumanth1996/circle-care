// Photography: all free under the Unsplash License (https://unsplash.com/license).
// Credits are shown in the site footer.
//
// CC-401 (Sprint 47): the photos are served from our own site (public/photos), not from Unsplash's servers, so no
// visitor's address reaches a third party. scripts/vendor-photos.mjs downloaded each one once at 1200px wide; the id
// beside each photo is its Unsplash id, kept so the file can be fetched again.

/** Unsplash ids of the photos in public/photos, by file name. */
export const PHOTO_IDS = {
  elder: "1758686253896-e6c76b6f7aa1",
  elderPortrait: "1749189516333-168cfd97de0b",
  couple: "1758691031402-5cfbeebc6162",
  coupleOutdoors: "1658314755707-1fbdf7c40145",
  caregiver: "1765896387387-0538bc9f997e",
  caregiverTalk: "1765896387398-1e1ae8d2eb85",
  laughing: "1765896387377-e293914d1e69",
  walker: "1773227055624-07b515ba87c5",
  family: "1741651366517-cf81c7de3868",
} as const;

const u = (key: keyof typeof PHOTO_IDS) => `/photos/${key}.jpg`;

export const photos = {
  elder: { src: (_w?: number) => u("elder"), alt: "Smiling older woman in a pink cardigan at home", credit: "Vitaly Gariev", page: "https://unsplash.com/photos/48eXkHNmNrk" },
  elderPortrait: { src: (_w?: number) => u("elderPortrait"), alt: "Older woman smiling at the camera", credit: "litoon dev", page: "https://unsplash.com/photos/yp8R_PT0wHU" },
  couple: { src: (_w?: number) => u("couple"), alt: "Older couple smiling together on a couch", credit: "Vitaly Gariev", page: "https://unsplash.com/photos/wiibVZwx0oQ" },
  coupleOutdoors: { src: (_w?: number) => u("coupleOutdoors"), alt: "Older couple holding hands outdoors", credit: "Centre for Ageing Better", page: "https://unsplash.com/photos/lNTbuoYMSro" },
  caregiver: { src: (_w?: number) => u("caregiver"), alt: "Caregiver smiling with an older woman in her room", credit: "Age Cymru", page: "https://unsplash.com/photos/dMhB7w99ju8" },
  caregiverTalk: { src: (_w?: number) => u("caregiverTalk"), alt: "Caregiver in green scrubs talking with an older person", credit: "Age Cymru", page: "https://unsplash.com/photos/qW3DLnehg9w" },
  laughing: { src: (_w?: number) => u("laughing"), alt: "Older woman and caregiver laughing together", credit: "Age Cymru", page: "https://unsplash.com/photos/GPrh_GLiWCI" },
  walker: { src: (_w?: number) => u("walker"), alt: "Caregiver helping an older woman with a walker", credit: "Age Cymru", page: "https://unsplash.com/photos/2obyM4zYt3Y" },
  family: { src: (_w?: number) => u("family"), alt: "Mother and daughter sharing a hug and smiling", credit: "Anita Monteiro", page: "https://unsplash.com/photos/_sJ4SS7lSOY" },
} as const;

export type PhotoKey = keyof typeof photos;
