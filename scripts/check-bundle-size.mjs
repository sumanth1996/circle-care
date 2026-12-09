#!/usr/bin/env node
// Sprint 41, CC-327: the homepage's JavaScript against the budget in scripts/bundle-budget.json.
//
//   npm run build && node scripts/check-bundle-size.mjs [dist]
//
// Counts the script dist/index.html loads, the files index.html preloads, and every file those import before the
// page can start: what a phone downloads before Home shows. Screens that download later (the /app screens, loaded
// with import()) don't count. Prints every file with its size, raw and gzipped, then every other script in the build
// so the budget can be tuned from the CI log, and fails (exit 1) when the homepage is over budget, when the build has
// fewer separate scripts than the budget's minChunks (the app screens were folded back into the first download), or
// when there's no build to read. Node's own modules only, so it runs before anything else is installed.
import { existsSync, readFileSync, readdirSync, appendFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const HERE = dirname(fileURLToPath(import.meta.url));
export const BUDGET_FILE = join(HERE, "bundle-budget.json");

/** The scripts index.html loads or preloads, as paths inside dist ("assets/index-abc.js"). */
export function htmlScripts(html) {
  const found = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"[^>]*>/g)) found.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*>/g)) {
    const href = /\bhref="([^"]+\.js)"/.exec(m[0]);
    if (href) found.push(href[1]);
  }
  return [...new Set(found.filter((p) => !/^(https?:)?\/\//.test(p)).map((p) => p.replace(/^\.?\//, "")))];
}

/** The files a built script imports before it runs: `import ... from "./x.js"` and `import "./x.js"`, never `import("./x.js")`. */
export function staticImports(code) {
  const out = [];
  const re = /(?:^|[^\w$.])(?:import|export)\s*(?:[\w$*{},\s]*?\bfrom\s*)?["'](\.{1,2}\/[^"']+?\.js)["']/g;
  for (const m of code.matchAll(re)) out.push(m[1]);
  return [...new Set(out)];
}

/** Every file the homepage needs before it starts, starting from index.html, with its raw and gzipped size. */
export function homepageFiles(dist, read = (p) => readFileSync(join(dist, p))) {
  const html = read("index.html").toString("utf8");
  const queue = htmlScripts(html);
  const seen = new Set();
  const files = [];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    const buf = read(file);
    files.push({ file, bytes: buf.length, gzipBytes: gzipSync(buf).length });
    for (const dep of staticImports(buf.toString("utf8"))) queue.push(posix.normalize(posix.join(posix.dirname(file), dep)));
  }
  return files;
}

/** Every file of one kind in the build, biggest first. */
function allFiles(dist, ext) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(join(dist, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${name.name}` : name.name;
      if (name.isDirectory()) walk(rel);
      else if (rel.endsWith(ext)) {
        const buf = readFileSync(join(dist, rel));
        out.push({ file: rel, bytes: buf.length, gzipBytes: gzipSync(buf).length });
      }
    }
  };
  walk("");
  return out.sort((a, b) => b.gzipBytes - a.gzipBytes);
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const pad = (s, n) => String(s).padStart(n);
const sum = (xs, k) => xs.reduce((t, x) => t + x[k], 0);

export function check(dist, budget) {
  const problems = [];
  const lines = [];
  if (!existsSync(join(dist, "index.html"))) {
    return { ok: false, lines: [`No build at ${dist}/index.html. Run npm run build first.`], problems: ["no build"] };
  }
  const home = homepageFiles(dist);
  if (!home.length) problems.push("index.html loads no script, so the homepage can't be measured");
  const total = { bytes: sum(home, "bytes"), gzipBytes: sum(home, "gzipBytes") };
  const js = allFiles(dist, ".js").filter((f) => !f.file.startsWith("sw"));
  const css = allFiles(dist, ".css");
  const later = js.filter((f) => !home.some((h) => h.file === f.file));

  lines.push("Homepage JavaScript (downloaded before Home shows):");
  lines.push(`  ${"gzip".padStart(10)} ${"raw".padStart(10)}  file`);
  for (const f of home) lines.push(`  ${pad(kb(f.gzipBytes), 10)} ${pad(kb(f.bytes), 10)}  ${f.file}`);
  lines.push(`  ${pad(kb(total.gzipBytes), 10)} ${pad(kb(total.bytes), 10)}  TOTAL (${total.gzipBytes} bytes gzipped, ${total.bytes} raw)`);
  lines.push(`  ${pad(kb(budget.homepage.gzipBytes), 10)} ${pad(kb(budget.homepage.bytes), 10)}  BUDGET (scripts/bundle-budget.json)`);
  lines.push(`  ${pad(Math.round((total.gzipBytes / budget.homepage.gzipBytes) * 100) + "%", 10)}             of the gzip budget used${budget.maxShare ? ` (at most ${Math.round(budget.maxShare * 100)}%, CC-375)` : ""}`);
  lines.push(`  Suggested budget, measured + 10%: "gzipBytes": ${Math.ceil(total.gzipBytes * 1.1)}, "bytes": ${Math.ceil(total.bytes * 1.1)}`);
  lines.push("");
  lines.push(`Scripts that download later (${later.length}; the /app screens and what they share), biggest first:`);
  for (const f of later.slice(0, 30)) lines.push(`  ${pad(kb(f.gzipBytes), 10)} ${pad(kb(f.bytes), 10)}  ${f.file}`);
  if (later.length > 30) lines.push(`  ... and ${later.length - 30} more, ${kb(sum(later.slice(30), "gzipBytes"))} gzipped`);
  lines.push(`  ${pad(kb(sum(later, "gzipBytes")), 10)} ${pad(kb(sum(later, "bytes")), 10)}  TOTAL later`);
  lines.push("");
  lines.push("Stylesheets (all load with the first page, by design; see src/appStyles.ts):");
  for (const f of css) lines.push(`  ${pad(kb(f.gzipBytes), 10)} ${pad(kb(f.bytes), 10)}  ${f.file}`);

  if (total.gzipBytes > budget.homepage.gzipBytes) problems.push(`the homepage downloads ${kb(total.gzipBytes)} of JavaScript gzipped, over its budget of ${kb(budget.homepage.gzipBytes)}`);
  if (total.bytes > budget.homepage.bytes) problems.push(`the homepage's JavaScript is ${kb(total.bytes)} before compression, over its budget of ${kb(budget.homepage.bytes)}`);
  // Sprint 46, CC-375: the homepage stays at or under this share of its budget, so it has room to grow.
  const share = budget.maxShare ?? 1;
  if (share < 1 && total.gzipBytes > budget.homepage.gzipBytes * share) problems.push(`the homepage downloads ${kb(total.gzipBytes)} gzipped, ${Math.round((total.gzipBytes / budget.homepage.gzipBytes) * 100)}% of its budget; it should stay at or under ${Math.round(share * 100)}% (${kb(budget.homepage.gzipBytes * share)}). Keep the store and app code out of the first download`);
  if (js.length < (budget.minChunks ?? 0)) problems.push(`the build has ${js.length} script(s); the app screens should download separately (at least ${budget.minChunks}). Check App.tsx loads them with appPage()`);
  return { ok: problems.length === 0, lines, problems, total };
}

function main() {
  const dist = resolve(process.argv[2] ?? "dist");
  const budget = JSON.parse(readFileSync(BUDGET_FILE, "utf8"));
  const r = check(dist, budget);
  console.log(r.lines.join("\n"));
  console.log("");
  if (r.ok) console.log(`OK: the homepage is within its budget (${relative(process.cwd(), BUDGET_FILE)}).`);
  else {
    console.log("FAILED:");
    for (const p of r.problems) console.log(`  - ${p}`);
    console.log("Make the homepage smaller (load app code with appPage() in App.tsx), or raise the budget in scripts/bundle-budget.json with a reason.");
  }
  if (process.env.GITHUB_STEP_SUMMARY && r.total) {
    const row = (a, b, c) => `| ${a} | ${b} | ${c} |`;
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
      "### Homepage JavaScript (CC-327)", "", row("", "gzip", "raw"), row("---", "---:", "---:"),
      row("Measured", kb(r.total.gzipBytes), kb(r.total.bytes)), row("Budget", kb(budget.homepage.gzipBytes), kb(budget.homepage.bytes)),
      "", r.ok ? "Within budget." : `Over budget: ${r.problems.join("; ")}.`, "",
    ].join("\n"));
  }
  process.exit(r.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
