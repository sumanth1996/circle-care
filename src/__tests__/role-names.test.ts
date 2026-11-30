// CC-312: the demo shows roles, not people. Sprint 36 replaced every personal name in the demo (app, website,
// tests, docs) with a generic role name: Elder, Legal guardian (Guardian), Caregiver, Family member and Respite
// caregiver. This check fails if one of the old names comes back, and says which file and line.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { resolve, join, relative, extname } from "node:path";
import { seed } from "../data/demo";

const ROOT = resolve(__dirname, "../..");
const THIS_FILE = "src/__tests__/role-names.test.ts";

/** Text files the demo is made of. Pictures, fonts and the lock file are skipped. */
const SCAN = ["src", "server", "tests", "docs", "README.md", "index.html", "mkdocs.yml", ".github"];
const TEXT = new Set([".ts", ".tsx", ".js", ".mjs", ".py", ".md", ".css", ".html", ".yml", ".yaml", ".json", ".txt", ".svg", ".csv"]);
const SKIP_DIRS = new Set(["node_modules", "dist", "out", "site", "__pycache__", ".git"]);

/** The old demo people, by first name, full name or the code names built from them. */
const OLD_NAMES: { name: string; re: RegExp }[] = [
  { name: "Maggie / Margaret", re: /\b(?:Maggie|Margaret|MAGGIE)\b|(?<![a-z])maggie(?![a-z])/ },
  { name: "Sarah", re: /\b(?:Sarah|SARAH)\b|(?<![a-z])sarah(?![a-z])/ },
  { name: "Ana", re: /\bAna\b|(?<![A-Za-z])ana(?![a-z])/ },
  { name: "James", re: /\b(?:James|JAMES)\b|(?<![a-z])james(?![a-z])/ },
  { name: "Ruth", re: /\b(?:Ruth|RUTH)\b|\bOkafor\b/ },
  { name: "Leo", re: /\bLeo\b|\bLeo Park\b/ },
  { name: "Lee (surname)", re: /\b(?:Sarah|Margaret|Maggie|James|Dr\.) Lee\b/ },
  { name: "Old doctors and contacts", re: /\bDr\. (?:Brooks|Patel|Ortiz|Okafor|Lee)\b|\bHannah Brooks\b|\bOmar Patel\b|\bLena (?:Ortiz|Park)\b|\bPriya, member services\b|\bTom, pharmacist\b|\bMarcus, claims\b/ },
  { name: "Lily", re: /\bLily\b/ },
];

/**
 * Lines that may name a real person because they aren't demo people: credits for the stock photos. Add to this
 * list only for a real person who must stay named.
 */
const ALLOWED_LINES: RegExp[] = [/unsplash\.com/i];

function files(p: string): string[] {
  const abs = resolve(ROOT, p);
  if (!existsSync(abs)) return [];
  if (statSync(abs).isDirectory()) {
    return readdirSync(abs).flatMap((n) => (SKIP_DIRS.has(n) ? [] : files(join(p, n))));
  }
  return TEXT.has(extname(p)) && !p.endsWith("package-lock.json") ? [p] : [];
}

function findOldNames() {
  const hits: string[] = [];
  for (const f of SCAN.flatMap(files)) {
    const rel = relative(ROOT, resolve(ROOT, f)).split("\\").join("/");
    if (rel === THIS_FILE) continue;
    readFileSync(resolve(ROOT, f), "utf8").split("\n").forEach((line, i) => {
      if (ALLOWED_LINES.some((re) => re.test(line))) return;
      for (const { name, re } of OLD_NAMES) if (re.test(line)) hits.push(`${rel}:${i + 1} ${name}: ${line.trim().slice(0, 120)}`);
    });
  }
  return hits;
}

describe("CC-312 role names stay in place of personal names", () => {
  it("finds none of the old demo names in the app, website, tests or docs", () => {
    expect(findOldNames()).toEqual([]);
  });

  it("catches an old name if one comes back, and leaves ordinary words alone", () => {
    const named = (line: string) => OLD_NAMES.some(({ re }) => re.test(line));
    expect(named("Maggie missed today's check-in")).toBe(true);
    expect(named("const ana: RotaPattern = {")).toBe(true);
    expect(named("export const MAGGIE = \"m-maggie\";")).toBe(true);
    expect(named("James opened 9 records in a minute")).toBe(true);
    expect(named("Ruth Okafor asked to join")).toBe(true);
    expect(named("Moved from Leo's shift")).toBe(true);
    expect(named("The truth is, bananas and analytics are fine.")).toBe(false);
    expect(named("Elder missed today's check-in. Guardian has been told.")).toBe(false);
  });

  it("seeds the demo circle with role names, each role shown once with its relation as the detail (CC-306, CC-307)", () => {
    const s = seed();
    expect(s.members.map((m) => [m.name, m.short])).toEqual([
      ["Elder", "Elder"],
      ["Legal guardian", "Guardian"],
      ["Caregiver", "Caregiver"],
      ["Family member", "Family member"],
      ["Respite caregiver", "Respite caregiver"],
    ]);
    for (const m of s.members) expect(m.relation).not.toBe(m.name);
    expect(s.members.find((m) => m.role === "family")?.relation).toBe("Grandson");
  });
});
