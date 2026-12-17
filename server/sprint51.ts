// Sprint 51 server pieces.
// CC-481: a public status page. GET /api/status says whether Circle Care is up (the database answers), when that was
// checked, when the site was last deployed (in Pacific time) and which sprint it runs. It never shows a server name,
// an address or an error's text. The answer is kept for 30 seconds, so a busy status page can't load the database,
// and each address is limited.
// CC-382: passkeys live in passkeys.ts.

import { Router } from "express";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Deps } from "./auth";
import { limit } from "./ratelimit";
import { recordCheck } from "./sprint53"; // CC-482: each check counts toward its day

export const STATUS_CACHE_MS = 30_000;

export interface BuildFacts { sprint: number | null; checks: number; screens: number; builtAt: string }

/** The facts the build wrote (scripts/build-facts.mjs), or null when there are none, as in tests and development. */
export function readBuildFacts(dir = process.cwd()): BuildFacts | null {
  for (const p of [join(dir, "dist", "build-facts.json"), join(dir, "public", "build-facts.json")]) {
    if (!existsSync(p)) continue;
    try {
      const f = JSON.parse(readFileSync(p, "utf8")) as BuildFacts;
      if (typeof f.builtAt === "string" && !Number.isNaN(Date.parse(f.builtAt))) return f;
    } catch { /* a broken file counts as missing */ }
  }
  return null;
}

/** "Dec 15, 2026, 4:05 PM PT". Always Pacific time, as the team works in it. */
export const fmtPacific = (d: Date) => `${new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d)} PT`;

export interface StatusAnswer {
  up: boolean;
  label: "Up" | "Having trouble";
  checkedAt: string;
  deployedAt: string | null;
  deployedAtLabel: string | null;
  sprint: string | null;
}

export function sprint51Router(d: Deps, opts: { facts?: () => BuildFacts | null; startedAt?: Date } = {}): Router {
  const r = Router();
  const facts = opts.facts ?? (() => readBuildFacts());
  const startedAt = opts.startedAt ?? d.now();
  let cached: { at: number; answer: StatusAnswer } | null = null;
  const statusLimit = limit(d, { name: "status", by: "ip", windowMs: 60_000, max: 60 });

  r.get("/status", statusLimit, (_req, res, next) => {
    (async () => {
      const now = d.now();
      if (!cached || now.getTime() - cached.at >= STATUS_CACHE_MS) {
        let up = false;
        try { await d.db.query("SELECT 1"); up = true; } catch { up = false; }
        await recordCheck(d.db, up, now);
        const f = facts();
        // Without build facts (development), the server's start is the nearest thing to a deploy time.
        const deployed = f ? new Date(f.builtAt) : startedAt;
        cached = {
          at: now.getTime(),
          answer: {
            up,
            label: up ? "Up" : "Having trouble",
            checkedAt: now.toISOString(),
            deployedAt: deployed.toISOString(),
            deployedAtLabel: fmtPacific(deployed),
            sprint: f?.sprint ? `Sprint ${f.sprint}` : null,
          },
        };
      }
      res.setHeader("Cache-Control", "no-store");
      res.json(cached.answer);
    })().catch(next);
  });
  return r;
}
