// Sprint 63, CC-620: Browser tests runs in four parallel shards so a full run fits well inside its 85-minute limit,
// with one summary check, browser-tests, that the branch rule on main can require. A later edit that drops a shard,
// lowers or removes the per-job limit, lets a shard's failure pass, or leaves a suite out of every shard turns this red.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");
const WORKFLOW = readFileSync(resolve(ROOT, ".github/workflows/browser-tests.yml"), "utf8");
const CODE = WORKFLOW.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
const py = (...args: string[]) => execFileSync("python3", [resolve(ROOT, "tests/e2e/shards.py"), ...args], { encoding: "utf8" });

describe("Browser tests in parallel shards (CC-620)", () => {
  it("runs four shards side by side, each with the unchanged 85-minute limit and nothing stopping the others", () => {
    expect(CODE).toMatch(/\n {2}shard:\n {4}name: Browser tests, shard \$\{\{ matrix\.shard \}\} of 4\n {4}runs-on: ubuntu-24\.04\n {4}timeout-minutes: 85\n/);
    expect(CODE).toMatch(/strategy:\n {6}fail-fast: false\n {6}matrix:\n {8}shard: \[1, 2, 3, 4\]\n/);
    expect(CODE).toMatch(/env:\n {6}E2E_SHARD: \$\{\{ matrix\.shard \}\}\n/);
  });

  it("reports one browser-tests check that fails unless every shard passed", () => {
    expect(CODE).toMatch(/\n {2}browser-tests:\n {4}needs: shard\n {4}if: \$\{\{ always\(\) \}\}\n/);
    expect(CODE).toContain("RESULT: ${{ needs.shard.result }}");
    expect(CODE).toContain('if [ "$RESULT" != "success" ]; then');
    // No name: on the summary job, so its check keeps the job id as its name, browser-tests.
    const summary = CODE.slice(CODE.indexOf("\n  browser-tests:"));
    expect(summary).not.toMatch(/\n {4}name:/);
  });

  it("keeps each shard's screenshots apart, so the four uploads don't clash", () => {
    expect(CODE).toContain("name: browser-test-screenshots-shard-${{ matrix.shard }}");
  });

  it("runs every suite in exactly one shard, and checks the split before the suites", () => {
    const listed = [...new Set([...CODE.matchAll(/retry\.py tests\/e2e\/(\w+\.py)/g)].map((m) => m[1]))];
    expect(listed.length).toBeGreaterThan(55);
    const byShard = [1, 2, 3, 4].map((n) => py("--list", String(n)).split("\n").filter(Boolean));
    for (const s of listed) expect(byShard.filter((l) => l.includes(s)).length, s).toBe(1);
    for (const l of byShard) expect(l.length).toBeGreaterThan(0);
    expect(CODE.indexOf("shards.py --self-test")).toBeLessThan(CODE.indexOf("tests/e2e/e2e.py"));
    expect(py("--self-test")).toContain("6 of 6 passed");
  });

  it("skips another shard's suite in retry.py, and runs everything when no shard is set", () => {
    const retry = readFileSync(resolve(ROOT, "tests/e2e/retry.py"), "utf8");
    expect(retry).toContain("if not runs_here(suite):");
    const env = { ...process.env, E2E_SHARD: "2" };
    const out = execFileSync("python3", [resolve(ROOT, "tests/e2e/retry.py"), "tests/e2e/e2e.py"], { encoding: "utf8", env });
    expect(out).toContain("e2e.py runs in shard 1 of this run, not in shard 2. Skipped here.");
  });
});
