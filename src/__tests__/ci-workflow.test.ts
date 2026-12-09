// CC-198: keeps the Browser tests workflow locked down. A later edit that goes back to a tag,
// lets checkout keep its token, drops Node 22 or cancels runs on main turns this test red.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const WORKFLOW = readFileSync(resolve(__dirname, "../../.github/workflows/browser-tests.yml"), "utf8");
const DEPENDABOT = readFileSync(resolve(__dirname, "../../.github/dependabot.yml"), "utf8");
/** The workflow without its comment lines, so a commented-out setting can't satisfy a check. */
const CODE = WORKFLOW.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

describe("Browser tests workflow (CC-198)", () => {
  it("pins every outside action to a full commit SHA with its release in a comment", () => {
    const uses = [...CODE.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/gm)];
    expect(uses.length).toBeGreaterThanOrEqual(4);
    for (const [line, ref, rest] of uses) {
      expect(ref, line).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
      expect(rest.trim(), `${line} needs its release in a comment`).toMatch(/^# v\d+\.\d+\.\d+$/);
    }
  });

  it("keeps no credentials after any checkout", () => {
    // Each step starts with "- "; split on that so every checkout's own `with:` block is checked.
    const checkouts = CODE.split(/\n\s+- /).filter((step) => /(?:^|\n\s*)uses: actions\/checkout@/.test(step));
    expect(checkouts.length).toBeGreaterThan(0);
    for (const step of checkouts) expect(step, step).toMatch(/\n\s+with:(?:\n\s+[\w-]+: [^\n]*)*\n\s+persist-credentials: ["']?false["']?(?:\n|$)/);
  });

  it("keeps the token read-only and never runs pull-request code with secrets", () => {
    expect(CODE).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(CODE).not.toMatch(/^\s+[\w-]+: write\b/m);
    expect(CODE).not.toContain("write-all");
    expect(CODE).not.toContain("pull_request_target");
    expect(CODE).not.toContain("secrets.");
  });

  it("uses Node 22 on a fixed runner image", () => {
    expect(CODE).toMatch(/node-version: 22\n/);
    expect(CODE).toMatch(/runs-on: ubuntu-24\.04\n/);
    expect(CODE).not.toContain("ubuntu-latest");
  });

  it("cancels an older run only for pull requests, so runs on main always finish", () => {
    // Only pull requests share a group by branch; any other run is alone in a group named by its run id,
    // so a newer push to main can neither cancel it nor drop it while it waits.
    expect(CODE).toMatch(/^concurrency:\n {2}group: browser-tests-\$\{\{ github\.event_name == 'pull_request' && github\.ref \|\| github\.run_id \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}\n/m);
  });

  it("still runs the unit tests and all three browser suites with nothing skipped", () => {
    for (const step of ["run: npm test", "run: python tests/e2e/retry.py tests/e2e/e2e.py", "run: python tests/e2e/retry.py tests/e2e/everyday.py", "run: python tests/e2e/retry.py tests/e2e/a11y.py"]) {
      expect(CODE).toContain(step);
    }
    expect(CODE).not.toMatch(/continue-on-error|if:\s*false|if:\s*\$\{\{\s*false/);
  });
});

// CC-221: Dependabot keeps the action pins current, one grouped pull request at a time, checked by the same workflow.
describe("Dependabot for the action pins (CC-221)", () => {
  const code = DEPENDABOT.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

  it("watches the GitHub Actions the workflow uses, every week", () => {
    expect(code).toMatch(/^version: 2\n/m);
    expect(code).toMatch(/- package-ecosystem: github-actions\n\s+directory: \/\n/);
    expect(code).toMatch(/schedule:\n\s+interval: weekly\n/);
  });

  it("groups the updates into one pull request and caps how many stay open", () => {
    expect(code).toMatch(/groups:\n\s+ci-actions:\n\s+patterns:\n\s+- "\*"/);
    expect(code).toMatch(/open-pull-requests-limit: [1-5]\n/);
  });

  it("covers only GitHub Actions, so it never opens npm or pip pull requests", () => {
    const ecosystems = [...code.matchAll(/package-ecosystem: (\S+)/g)].map((m) => m[1]);
    expect(ecosystems).toEqual(["github-actions"]);
  });

  it("is checked by the Browser tests workflow, which runs on every pull request to main", () => {
    expect(CODE).toMatch(/^on:\n {2}pull_request:\n {4}branches: \[main\]\n/m);
  });
});
