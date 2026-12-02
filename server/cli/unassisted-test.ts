// Sprint 30: Easier for Elder. CC-277: write the synthetic unassisted task test's results page.
//
//   npm run unassisted-test
//
// Runs the round in src/lib/unassistedTest.ts (synthetic dummy elders, fixed seed) and writes
// docs/research/14-unassisted-task-test.md. A unit test checks the page matches, so run this after changing the model.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { resultsPage } from "../../src/lib/unassistedTest.ts";

const out = join(import.meta.dirname, "..", "..", "docs", "research", "14-unassisted-task-test.md");
writeFileSync(out, resultsPage());
console.log(`Wrote ${out}`);
