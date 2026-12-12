// CC-400 (Sprint 47): HSTS in staging and production, never in development or test.
import { afterAll, describe, expect, it } from "vitest";
import { createApp, HSTS } from "../app";
import { loadConfig, type AppEnv } from "../config";
import { openDb, type Db } from "../db";
import { migrate } from "../migrate";
import { makeAgent } from "./helpers";

const open: Db[] = [];
/** Each case migrates two fresh databases, which takes longer than the 5-second default under coverage on CI. */
const SLOW = 30_000;
afterAll(async () => { for (const db of open) await db.close(); });

/** The test config with only its environment changed: staging and production need real keys and a database to load. */
async function appIn(env: AppEnv) {
  const base = loadConfig({ APP_ENV: "test" });
  const cfg = { ...base, env, isProd: env === "production" };
  const db = await openDb(base, { memory: true });
  await migrate(db);
  open.push(db);
  return makeAgent(createApp({ cfg, db }));
}

describe("CC-400 HSTS header", () => {
  it("is two years and covers every subdomain", () => {
    expect(HSTS).toBe("max-age=63072000; includeSubDomains");
  });
  it("is sent on every response in staging and production", async () => {
    for (const env of ["staging", "production"] as const) {
      const agent = await appIn(env);
      for (const path of ["/api/health", "/api/config", "/api/no-such-thing"]) {
        const r = await agent.get(path);
        expect(r.headers["strict-transport-security"], `${env} ${path}`).toBe(HSTS);
      }
    }
  }, SLOW);
  it("is not sent in test or development, which run on plain http", async () => {
    for (const env of ["test", "development"] as const) {
      const r = await (await appIn(env)).get("/api/health");
      expect(r.headers["strict-transport-security"], env).toBeUndefined();
    }
  }, SLOW);
});

describe("CC-401 no third-party fonts or photos in the CSP", () => {
  it("allows fonts, styles and images from our own site only", async () => {
    const { CSP } = await import("../app");
    for (const host of ["googleapis", "gstatic", "unsplash", "https:"]) expect(CSP).not.toContain(host);
    expect(CSP).toContain("font-src 'self'");
    expect(CSP).toContain("img-src 'self' data: blob:");
  });
});
