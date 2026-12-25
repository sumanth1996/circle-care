// Sprint 64, CC-658: the homepage strip and What's new name the newest release, and a sprint can't merge without notes.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { factLines, readBuildFacts } from "../pages/site/Sprint51Site";
import { WHATS_NEW } from "../pages/site/Sprint50Site";
// @ts-expect-error a plain .mjs build script with no types
import * as wn from "../../scripts/whats-new.mjs";
// @ts-expect-error a plain .mjs build script with no types
import * as bf from "../../scripts/build-facts.mjs";
// @ts-expect-error a plain .mjs build script with no types
import * as rn from "../../scripts/check-release-notes.mjs";

const ROOT = resolve(__dirname, "../..");
const NOTES = readFileSync(resolve(ROOT, "docs/wiki/whats-new.md"), "utf8");

describe("CC-658: the strip and What's new agree", () => {
  it("takes the strip's date and sprint from the newest entry, whenever the site was built", () => {
    const newest = WHATS_NEW[0];
    const facts = bf.facts(ROOT, new Date("2027-03-01T00:00:00.000Z"));
    expect(facts).toMatchObject({ sprint: newest.sprint, released: wn.isoDay(newest.date), builtAt: "2027-03-01T00:00:00.000Z" });
    const line = factLines(readBuildFacts(facts)!).find((l) => l.id === "built")!.text;
    const short = newest.date.replace(/^([A-Z][a-z]{2})[a-z]*/, "$1");
    expect(line).toBe(`Last release ${short}, Sprint ${newest.sprint}`);
  });

  it("reads Dec 20, 2026, Sprint 62 for that entry", () => {
    const facts = readBuildFacts({ checks: 10, screens: 10, sprint: 62, released: wn.isoDay("December 20, 2026") })!;
    expect(factLines(facts)[2].text).toBe("Last release Dec 20, 2026, Sprint 62");
  });

  it("has an entry for every sprint from 55 to 62, newest first", () => {
    const upTo62 = WHATS_NEW.map((e) => e.sprint).filter((n) => n >= 55 && n <= 62);
    expect(upTo62).toEqual([62, 61, 60, 59, 58, 57, 56, 55]);
  });

  it("lists sprints 63 and 64 as no visitor change, with no entry", () => {
    expect(wn.noVisitorChange(NOTES)).toEqual(expect.arrayContaining([63, 64]));
    for (const n of [63, 64]) expect(WHATS_NEW.some((e) => e.sprint === n)).toBe(false);
  });

  it("stops the build for a date it can't read or a sprint in both places", () => {
    const md = "No visitor change: Sprint 9\n## Sprint 9 · Someday\n- One.\n- Two.\n- Three.";
    const found = wn.problems(wn.parse(md), wn.noVisitorChange(md)) as string[];
    expect(found).toHaveLength(2);
    expect(wn.isoDay("February 30, 2027")).toBeNull();
    expect(wn.isoDay(undefined)).toBeNull();
  });
});

describe("CC-658: a sprint branch needs its notes", () => {
  it("knows a sprint branch from any other", () => {
    expect(["sprint-64", "sprint-64-1ogqus", "sprint-7/fix"].map(rn.sprintOf)).toEqual([64, 64, 7]);
    for (const b of ["main", "dependabot/npm_and_yarn/react-20", "my-sprint-64", "sprint-64b", "", undefined]) expect(rn.sprintOf(b), String(b)).toBeNull();
  });

  it("passes with an entry or a place on the list, and names the sprint when it has neither", () => {
    expect(rn.missing("sprint-62", NOTES)).toBeNull();
    expect(rn.missing("sprint-64-1ogqus", NOTES)).toBeNull();
    expect(rn.missing("main", NOTES)).toBeNull();
    expect(rn.missing("sprint-9999", NOTES)).toContain("Sprint 9999 is missing");
  });

  it("fails the check itself for a pull request from a sprint with no notes, and passes a dependency update", () => {
    const run = (branch: string) => spawnSync(process.execPath, ["scripts/check-release-notes.mjs"], { cwd: ROOT, encoding: "utf8", env: { ...process.env, GITHUB_HEAD_REF: branch, GITHUB_REF_NAME: "84/merge" } });
    const bad = run("sprint-9999");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("Sprint 9999 is missing");
    expect(run("dependabot/npm_and_yarn/react-20").status).toBe(0);
  });
});
