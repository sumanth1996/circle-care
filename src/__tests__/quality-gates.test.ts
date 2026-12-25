// CI quality gates (Dec 7, 2026): keeps the gates on main as strict as they were set. A later edit that drops a gate,
// lets a warning through, lowers the coverage floor or loosens the workflow's lock-down turns this test red.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const WORKFLOW = read(".github/workflows/quality-gates.yml");
/** The workflow without its comment lines, so a commented-out setting can't satisfy a check. */
const CODE = WORKFLOW.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
const PKG = JSON.parse(read("package.json")) as { scripts: Record<string, string>; devDependencies: Record<string, string> };
const VITEST = read("vitest.config.ts");
const LINT = JSON.parse(read(".oxlintrc.json")) as { categories: Record<string, string>; rules: Record<string, string> };

/** The floor set on Dec 7, 2026, about 2 points under what main measured then. It may only go up. */
const FLOOR = { statements: 52, branches: 47, functions: 41, lines: 55 };

describe("Quality gates workflow", () => {
  it("runs on every pull request to main, on main and on demand", () => {
    expect(CODE).toMatch(/^on:\n {2}pull_request:\n {4}branches: \[main\]\n {2}push:\n {4}branches: \[main\]\n {2}workflow_dispatch:\n/m);
  });

  it("pins every outside action to a full commit SHA with its release in a comment", () => {
    const uses = [...CODE.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/gm)];
    expect(uses.length).toBeGreaterThanOrEqual(6);
    for (const [line, ref, rest] of uses) {
      expect(ref, line).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
      expect(rest.trim(), `${line} needs its release in a comment`).toMatch(/^# v\d+\.\d+\.\d+$/);
    }
  });

  it("keeps no credentials after any checkout and a read-only token", () => {
    const checkouts = CODE.split(/\n\s+- /).filter((step) => /(?:^|\n\s*)uses: actions\/checkout@/.test(step));
    expect(checkouts.length).toBe(3);
    for (const step of checkouts) expect(step, step).toMatch(/\n\s+with:(?:\n\s+[\w-]+: [^\n]*)*\n\s+persist-credentials: ["']?false["']?(?:\n|$)/);
    expect(CODE).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(CODE).not.toMatch(/^\s+[\w-]+: write\b/m);
    expect(CODE).not.toContain("pull_request_target");
    expect(CODE).not.toContain("secrets.");
  });

  it("uses Node 22 on a fixed runner image and cancels an older run only for pull requests", () => {
    expect(CODE).toMatch(/node-version: 22\n/);
    expect(CODE).not.toContain("ubuntu-latest");
    for (const m of CODE.matchAll(/runs-on: (\S+)/g)) expect(m[1]).toBe("ubuntu-24.04");
    expect(CODE).toMatch(/^concurrency:\n {2}group: quality-gates-\$\{\{ github\.event_name == 'pull_request' && github\.ref \|\| github\.run_id \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}\n/m);
  });

  it("runs every gate, with nothing skipped or allowed to fail", () => {
    for (const step of ["run: npm run lint", "run: npm run typecheck", "run: npm run release-notes:check", "run: npm run test:coverage", "run: npm run audit:deps"]) expect(CODE).toContain(step);
    expect(CODE).not.toMatch(/continue-on-error|if:\s*false|if:\s*\$\{\{\s*false/);
  });

  it("has one summary check, Quality gates, that fails unless all three gates passed", () => {
    expect(CODE).toMatch(/\n {2}quality-gates:\n {4}name: Quality gates\n {4}if: \$\{\{ always\(\) \}\}\n {4}needs: \[lint-and-types, unit-coverage, dependency-audit\]\n/);
    expect(CODE).toContain('if [ "$r" != "success" ]; then');
  });
});

describe("What each gate checks", () => {
  it("lint allows no warnings and keeps the correctness rules, rules of hooks included", () => {
    expect(PKG.scripts.lint).toBe("oxlint --deny-warnings src server scripts");
    expect(LINT.categories.correctness).toBe("error");
    expect(LINT.rules["react/rules-of-hooks"]).toBe("error");
    expect(PKG.devDependencies.oxlint).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("type checks both the app and the server", () => {
    expect(PKG.scripts.typecheck).toBe("tsc --noEmit && tsc --noEmit -p tsconfig.server.json");
  });

  it("the dependency audit fails on any high or critical advisory", () => {
    expect(PKG.scripts["audit:deps"]).toBe("npm audit --audit-level=high");
  });

  it("measures coverage of the app and server code and never lowers the floor", () => {
    expect(PKG.scripts["test:coverage"]).toBe("vitest run --coverage");
    expect(VITEST).toContain('include: ["src/**/*.{ts,tsx}", "server/**/*.{ts,tsx}"]');
    const m = VITEST.match(/thresholds: \{ statements: (\d+), branches: (\d+), functions: (\d+), lines: (\d+) \}/);
    expect(m, "vitest.config.ts needs its coverage thresholds").not.toBeNull();
    const [, statements, branches, functions, lines] = m!.map(Number);
    expect(statements).toBeGreaterThanOrEqual(FLOOR.statements);
    expect(branches).toBeGreaterThanOrEqual(FLOOR.branches);
    expect(functions).toBeGreaterThanOrEqual(FLOOR.functions);
    expect(lines).toBeGreaterThanOrEqual(FLOOR.lines);
  });
});
