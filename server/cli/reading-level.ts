// Sprint 30: Easier for Elder. CC-278: score the words on Elder's screens and warn about any above grade 6.
//
//   npm run reading-level
//
// Reads src/pages/elder/*.tsx and every `export function Elder…` component in src/components, finds the words a
// person reads, and prints one GitHub warning per string above grade 6, with a plainer suggestion. It always exits
// 0: a warning on the build, never a failure. Names on the allowed list (medicines, people, the app) are skipped.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { GRADE_LIMIT, check, elderComponents, extractStrings, type Finding } from "../../src/lib/readingLevel.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const tsx = (dir: string) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(".tsx")).map((f) => join(ROOT, dir, f));

type Hit = Finding & { file: string; line: number };
const hits: Hit[] = [];
let scored = 0;
const seen = new Set<string>();
function score(file: string, src: string, offsetLine = 0) {
  for (const s of extractStrings(src, offsetLine)) {
    const key = `${file}:${s.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    scored++;
    const f = check(s.text);
    if (f) hits.push({ ...f, file: relative(ROOT, file), line: s.line });
  }
}

for (const file of tsx("src/pages/elder")) score(file, readFileSync(file, "utf8"));
for (const file of tsx("src/components")) {
  const src = readFileSync(file, "utf8");
  for (const c of elderComponents(src)) score(file, c.body, c.line - 1);
}

const esc = (t: string) => t.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
for (const h of hits) {
  const level = h.grade === null ? "long word" : `grade ${h.grade}`;
  console.log(`::warning file=${h.file},line=${h.line},title=Reading level (${level})::"${esc(h.text)}" reads above grade ${GRADE_LIMIT}. ${esc(h.suggestion)}`);
}
console.log(`\nReading level: ${scored} strings on Elder's screens scored, ${hits.length} above grade ${GRADE_LIMIT}. This is a warning only.`);
