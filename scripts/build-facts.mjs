#!/usr/bin/env node
// Sprint 51, CC-453: the facts on the homepage strip, counted by the build. No number is typed by hand.
//
// Writes public/build-facts.json (not committed; vite copies it into dist/), with:
// - sprint: the latest sprint in docs/wiki/whats-new.md, the newest release visitors can see.
// - released: that same entry's date (YYYY-MM-DD), so the strip's date and sprint always belong together (CC-658).
// - checks: how many automated checks (unit, API and browser tests) are in the repository. main's branch rule and the
//   release steps let a change merge only when every one of them passes.
// - screens: how many screens the accessibility suite (tests/e2e/a11y.py) checks on every release.
// - builtAt: when this build ran, which is when the site was last deployed (the status page shows it, CC-481).
// No user counts, testimonials or compliance claims, ever (AC3). If this file is missing, the strip hides (AC4).
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isoDay, parse } from "./whats-new.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = join(root, "public", "build-facts.json");

function walk(dir, keep, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, keep, out);
    else if (keep(name)) out.push(p);
  }
  return out;
}

/** Counts the `it(` and `test(` cases in the TypeScript tests and the `step(` and `check(` calls in the browser tests. */
export function countChecks(base = root) {
  let n = 0;
  for (const f of [...walk(join(base, "src"), (x) => /\.test\.tsx?$/.test(x)), ...walk(join(base, "server"), (x) => /\.test\.tsx?$/.test(x))]) {
    n += (readFileSync(f, "utf8").match(/^\s*(it|test)(\.each\([^)]*\))?\(\s*["'`]/gm) ?? []).length;
  }
  for (const f of walk(join(base, "tests", "e2e"), (x) => x.endsWith(".py"))) {
    n += (readFileSync(f, "utf8").match(/^\s*(step|check)\(/gm) ?? []).length;
  }
  return n;
}

/** The screens the accessibility suite opens: the quoted paths in its `pages` list. */
export function countScreens(base = root) {
  const f = join(base, "tests", "e2e", "a11y.py");
  if (!existsSync(f)) return 0;
  const src = readFileSync(f, "utf8");
  const start = src.indexOf("pages = [");
  if (start < 0) return 0;
  const end = src.indexOf("\n]", start);
  const block = src.slice(start, end < 0 ? undefined : end);
  return new Set(block.match(/"\/[^"]*"/g) ?? []).size;
}

export function facts(base = root, now = new Date()) {
  const entries = parse(readFileSync(join(base, "docs", "wiki", "whats-new.md"), "utf8"));
  return { sprint: entries[0]?.sprint ?? null, released: isoDay(entries[0]?.date), checks: countChecks(base), screens: countScreens(base), builtAt: now.toISOString() };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const f = facts();
  writeFileSync(OUT, JSON.stringify(f, null, 2) + "\n");
  console.log(`[build-facts] Sprint ${f.sprint}, ${f.checks} checks, ${f.screens} screens checked for accessibility`);
}
