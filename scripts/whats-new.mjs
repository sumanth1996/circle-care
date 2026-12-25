#!/usr/bin/env node
// Sprint 50, CC-469: builds src/data/whats-new.json from docs/wiki/whats-new.md.
// Each "## Sprint N · Date" heading is one entry, its "- " lines are the notes (3 to 5 each).
// The build stops when a note names a person (a word from the demo names list) or makes a claim (a price, a law,
// a certification), so the public page only ever says what changed, in plain words.
// Sprint 64, CC-658: the "No visitor change:" line names the sprints that changed only tests or release notes. They get
// no entry, and scripts/check-release-notes.mjs reads the line so a sprint can't be merged with neither.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "docs/wiki/whats-new.md");
const OUT = join(root, "src/data/whats-new.json");

/** Words a public note may not use: legal or money claims. */
export const CLAIM_WORDS = [/hipaa/i, /complian/i, /certif/i, /guarantee/i, /\bfree\b/i, /\$\s?\d/, /\bprice/i, /\blegal(ly)?\b/i, /\bwcag\b/i, /\bada\b/i];
/** First names used in the demo circle and on the team; none may appear in a note. */
export const PERSON_NAMES = ["Margaret", "Maggie", "David", "Priya", "Rosa", "Sam", "Daniel", "Lena", "Marcus", "Grace"];

export function parse(md) {
  const entries = [];
  let cur = null;
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    const h = /^##\s+Sprint\s+(\d+)\s*·\s*(.+)$/.exec(line);
    if (h) { cur = { sprint: Number(h[1]), date: h[2].trim(), notes: [] }; entries.push(cur); continue; }
    if (cur && line.startsWith("- ")) cur.notes.push(line.slice(2).trim());
  }
  return entries.sort((a, b) => b.sprint - a.sprint);
}

/** CC-658: the sprints on the "No visitor change:" line, which have no entry on purpose. */
export function noVisitorChange(md) {
  const line = md.split("\n").find((l) => /^No visitor change:/.test(l.trim())) ?? "";
  return [...line.matchAll(/Sprint\s+(\d+)/g)].map((m) => Number(m[1]));
}

/** CC-658: "December 20, 2026" as "2026-12-20", or null when it isn't a real date. No time zone is involved. */
export function isoDay(text) {
  const ms = /^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(text ?? "") ? Date.parse(`${text} UTC`) : NaN;
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms);
  return d.getUTCDate() === Number(/ (\d{1,2}),/.exec(text)[1]) ? d.toISOString().slice(0, 10) : null;
}

export function problems(entries, unchanged = []) {
  const out = [];
  for (const e of entries) {
    if (!isoDay(e.date)) out.push(`Sprint ${e.sprint}: "${e.date}" isn't a date like December 20, 2026.`);
    if (unchanged.includes(e.sprint)) out.push(`Sprint ${e.sprint} has notes and is also listed under No visitor change.`);
    if (e.notes.length < 3 || e.notes.length > 5) out.push(`Sprint ${e.sprint} has ${e.notes.length} notes; keep it to 3 to 5.`);
    for (const n of e.notes) {
      for (const w of CLAIM_WORDS) if (w.test(n)) out.push(`Sprint ${e.sprint}: "${n}" makes a claim (${w}).`);
      for (const p of PERSON_NAMES) if (new RegExp(`\\b${p}\\b`).test(n)) out.push(`Sprint ${e.sprint}: "${n}" names a person (${p}).`);
    }
  }
  return out;
}

export function build() {
  const md = readFileSync(SOURCE, "utf8");
  const entries = parse(md);
  const bad = problems(entries, noVisitorChange(md));
  if (bad.length) throw new Error(`What's new notes need fixing:\n${bad.join("\n")}`);
  return `${JSON.stringify(entries, null, 2)}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    writeFileSync(OUT, build());
    console.log(`whats-new: wrote ${OUT.replace(`${root}/`, "")}`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
