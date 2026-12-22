/** Sprint 46: flaky-suite naming (CC-377) and the release smoke check (CC-378). */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const read = (p: string) => readFileSync(p, "utf8");
const workflow = read(".github/workflows/browser-tests.yml");

describe("CC-377 flaky-suite naming", () => {
  it("runs every browser suite in Browser tests through retry.py", () => {
    const suites = workflow.split("\n").filter((l) => /python tests\/e2e\/\w+\.py/.test(l) && !/smoke\.py|retry\.py --self-test|shards\.py --self-test/.test(l));
    expect(suites.length).toBeGreaterThan(40);
    for (const line of suites) expect(line, line.trim()).toMatch(/python tests\/e2e\/retry\.py tests\/e2e\/\w+\.py/);
  });

  it("checks the wrapper's own logic in CI before the browser suites", () => {
    const self = workflow.indexOf("retry.py --self-test");
    expect(self).toBeGreaterThan(0);
    expect(self).toBeLessThan(workflow.indexOf("e2e.py"));
  });

  it("names a fail-then-pass suite flaky, keeps the first log, and fails on two failures", () => {
    const src = read("tests/e2e/retry.py");
    expect(src).toContain('return "flaky" if second == 0 else "fail"');
    expect(src).toContain("out\", \"flaky\"");
    expect(src).toContain("-first-run.log");
    expect(src).toContain("::warning title=Flaky suite::");
    expect(src).toContain("GITHUB_STEP_SUMMARY");
  });

  it("passes its own self-test", () => {
    const out = execFileSync("python3", ["tests/e2e/retry.py", "--self-test"], { encoding: "utf8" });
    expect(out).toContain("8 of 8 passed");
  });

  it("keeps the flaky logs with the screenshots the run uploads", () => {
    expect(workflow).toMatch(/path: tests\/e2e\/out\//);
  });
});

describe("CC-378 smoke check", () => {
  const smoke = read("tests/e2e/smoke.py");

  it("checks the six release steps in order", () => {
    const steps = ["Homepage", "Guided demo", "Dummy sign-in", "Elder's home", "Caregiver's home", "Guardian's home"];
    let at = -1;
    for (const s of steps) {
      const i = smoke.indexOf(`, "${s}", `);
      expect(i, s).toBeGreaterThan(at);
      at = i;
    }
  });

  it("is read-only: no SOS, dose, real form or server write", () => {
    expect(smoke).not.toMatch(/Send SOS|I took it|Mark as taken|request\.post|fetch\(|method: ?"POST"/i);
    expect(smoke).toContain("482913");
    expect(smoke).toMatch(/sign-in\/\{persona\}|sign-in\/guardian/);
  });

  it("fails over 3 minutes, names the step and address, and keeps a screenshot", () => {
    expect(smoke).toContain("LIMIT_S = 180");
    expect(smoke).toMatch(/FAIL  \{n\}\. \{name\} at /);
    expect(smoke).toContain("smoke-{n}-{slug}.png");
  });

  it("runs as npm run smoke -- <address> and refuses a missing address", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts.smoke).toBe("python3 tests/e2e/smoke.py");
    expect(smoke).toContain("Give the address to check");
  });

  it("has a by-hand workflow that takes the address, and runs on the local build in Browser tests", () => {
    const wf = read(".github/workflows/smoke.yml");
    expect(wf).toMatch(/workflow_dispatch:\s+inputs:\s+address:/);
    expect(wf).toContain("required: true");
    expect(wf).toContain('python tests/e2e/smoke.py "$SMOKE_BASE"');
    expect(wf).toContain("permissions:\n  contents: read");
    expect(workflow).toContain("python tests/e2e/smoke.py http://127.0.0.1:4173");
  });

  it("has a wiki release page in the nav", () => {
    expect(existsSync("docs/wiki/product/releasing.md")).toBe(true);
    expect(read("mkdocs.yml")).toContain("wiki/product/releasing.md");
    expect(read("docs/wiki/product/releasing.md")).toContain("npm run smoke -- https://your-copy.example.com");
  });
});
