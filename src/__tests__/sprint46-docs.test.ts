// Sprint 46, CC-353: the policy index lists real files, and a passed review date is marked Overdue.
// Also checks the CC-344 to CC-346 pages it lists say they hold dummy roles only.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DOCS = join(__dirname, "..", "..", "docs");
const read = (p: string) => readFileSync(join(DOCS, p), "utf8");

type Row = { policy: string; file: string; owner: string; version: string; status: string; next: string };

export function policyRows(md: string): Row[] {
  return md.split("\n")
    .filter((l) => /^\| [^-|]/.test(l) && !l.startsWith("| Policy |"))
    .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()))
    .filter((c) => c.length === 6)
    .map(([policy, file, owner, version, status, next]) => ({ policy, file, owner, version, status, next }));
}

/** The problems with an index: missing files, bad dates, passed dates not marked Overdue. */
export function indexProblems(rows: Row[], today: string, exists: (f: string) => boolean): string[] {
  const out: string[] = [];
  for (const r of rows) {
    if (!exists(r.file)) out.push(`${r.policy}: ${r.file} is missing`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.next)) out.push(`${r.policy}: next review "${r.next}" isn't a date`);
    else if (r.next < today && !/overdue/i.test(r.status)) out.push(`${r.policy}: review was due ${r.next} and isn't marked Overdue`);
    if (!r.owner) out.push(`${r.policy}: no owner`);
    if (!/^\d+\.\d+$/.test(r.version)) out.push(`${r.policy}: version "${r.version}"`);
  }
  return out;
}

describe("CC-353 policy index", () => {
  const rows = policyRows(read("compliance/policy-index.md"));
  const today = new Date().toISOString().slice(0, 10);

  it("lists at least the twelve policies", () => {
    expect(rows.length).toBeGreaterThanOrEqual(12);
  });

  it("has every file, a date, an owner and a version, and no passed date left unmarked", () => {
    expect(indexProblems(rows, today, (f) => existsSync(join(DOCS, f)))).toEqual([]);
  });

  it("catches a missing file and a passed date not marked Overdue", () => {
    const bad: Row[] = [
      { policy: "A", file: "nope.md", owner: "X", version: "1.0", status: "Draft", next: "2026-01-01" },
      { policy: "B", file: "ok.md", owner: "X", version: "1.0", status: "Overdue", next: "2026-01-01" },
    ];
    const p = indexProblems(bad, "2026-12-08", (f) => f === "ok.md");
    expect(p).toContain("A: nope.md is missing");
    expect(p).toContain("A: review was due 2026-01-01 and isn't marked Overdue");
    expect(p.some((x) => x.startsWith("B:"))).toBe(false);
  });
});

describe("CC-344 to CC-346 safeguard pages", () => {
  it("gives every asset and risk an owner role", () => {
    expect(read("compliance/79-hipaa-security-risk-analysis.md")).not.toMatch(/\bTBD\b/);
  });

  it("names the security officer as a dummy role", () => {
    const s = read("compliance/security-officer.md");
    expect(s).toMatch(/Security officer \(Dummy\)/);
    expect(read("compliance/79-hipaa-security-risk-analysis.md")).toMatch(/\| Security officer \| Security officer \(Dummy\)/);
  });

  it("keeps the training log to dummy rows and leaves out sanctions", () => {
    const s = read("security/hipaa-awareness-training.md");
    const rows = s.split("\n").filter((l) => /^\| [A-Z][a-z]+ [A-Z][a-z]+ \(Dummy\)/.test(l));
    expect(rows.length).toBe(4);
    expect(s + read("security/staff-access-rules.md")).not.toMatch(/sanction/i);
  });

  it("asks hosts for HIPAA eligibility, data-centre access, encryption at rest and a BAA, with no vendor or price", () => {
    const s = read("security/physical-safeguards-standard.md");
    for (const want of [/HIPAA-eligible/, /Data-centre access/, /Encryption at rest/, /Business associate agreement/, /5 minutes/, /dummy data only/]) expect(s).toMatch(want);
    expect(s).not.toMatch(/\$\d/);
  });
});
