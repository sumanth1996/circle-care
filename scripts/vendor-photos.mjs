// CC-401 (Sprint 47): download the site's photos from Unsplash once, into public/photos, so the site serves them itself.
// Run with `node scripts/vendor-photos.mjs`. The committed files were then resaved at JPEG quality 72, at most 1500px tall.
// Each photo is free under the Unsplash License; credits stay in the footer.
import { mkdirSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/data/images.ts", import.meta.url), "utf8");
const block = src.slice(src.indexOf("PHOTO_IDS = {"), src.indexOf("} as const;"));
const ids = [...block.matchAll(/(\w+): "([\w-]+)"/g)].map((m) => [m[1], m[2]]);
if (!ids.length) throw new Error("No photo ids found in src/data/images.ts");
const out = new URL("../public/photos/", import.meta.url);
mkdirSync(out, { recursive: true });
for (const [key, id] of ids) {
  const url = `https://images.unsplash.com/photo-${id}?auto=format&fm=jpg&fit=crop&w=1200&q=78`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${key}: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error(`${key}: not a JPEG`);
  writeFileSync(new URL(`${key}.jpg`, out), buf);
  console.log(`${key}.jpg ${Math.round(buf.length / 1024)} KB`);
}
