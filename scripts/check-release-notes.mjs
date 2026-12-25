#!/usr/bin/env node
// Sprint 64, CC-658: stops a sprint from merging without release notes. Quality gates runs it on every pull request.
//
// On a branch named sprint-N (sprint-64, or sprint-64-anything), Sprint N must have an entry in docs/wiki/whats-new.md
// or be on that file's "No visitor change:" line. Any other branch (main, a dependency update) has nothing to check.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { noVisitorChange, parse } from "./whats-new.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The sprint a branch belongs to, or null when it isn't a sprint branch. */
export function sprintOf(branch) {
  const m = /^sprint-(\d+)(?![a-z0-9])/i.exec(branch ?? "");
  return m ? Number(m[1]) : null;
}

/** What is missing for this branch, in one plain sentence, or null when nothing is. */
export function missing(branch, md) {
  const sprint = sprintOf(branch);
  if (sprint === null) return null;
  if (parse(md).some((e) => e.sprint === sprint) || noVisitorChange(md).includes(sprint)) return null;
  return `Sprint ${sprint} is missing from docs/wiki/whats-new.md. Add its notes, or add Sprint ${sprint} to the No visitor change line, then run npm run whats-new.`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // GitHub sets GITHUB_HEAD_REF to a pull request's branch, and GITHUB_REF_NAME to the branch of any other run.
  const branch = process.argv[2] || process.env.GITHUB_HEAD_REF || process.env.GITHUB_REF_NAME || "";
  const problem = missing(branch, readFileSync(join(root, "docs/wiki/whats-new.md"), "utf8"));
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  console.log(sprintOf(branch) === null ? "release-notes: not a sprint branch, nothing to check" : `release-notes: Sprint ${sprintOf(branch)} is accounted for`);
}
