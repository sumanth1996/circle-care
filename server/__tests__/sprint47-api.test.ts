// Sprint 47 server pieces: preview refusal (CC-385), the demo reset (CC-380, CC-405) and client error records (CC-381).
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { loadConfig } from "../config";
import { openDb, type Db } from "../db";
import { migrate } from "../migrate";
import { NOT_DEMO, PREVIEW_REFUSED } from "../sprint47";
import { harness, makeAgent } from "./helpers";
import { lastResetAt } from "../../src/lib/demoReset";
import { errorRecord, routePattern, validRecord } from "../../src/lib/clientErrors";

// Several cases start a server on a fresh, migrated database, which can pass 5 seconds under coverage on CI.
vi.setConfig({ testTimeout: 30_000 });

const SERVER = resolve(__dirname, "..");
const open: Db[] = [];
afterAll(async () => { for (const db of open) await db.close(); });

/** Every POST, PUT, PATCH and DELETE route the server defines, read from the router files and where app.ts mounts them. */
function writeRoutes(): { method: string; url: string }[] {
  const app = readFileSync(resolve(SERVER, "app.ts"), "utf8");
  const out: { method: string; url: string }[] = [];
  for (const file of readdirSync(SERVER).filter((f) => f.endsWith(".ts"))) {
    const src = readFileSync(resolve(SERVER, file), "utf8");
    const name = src.match(/export function (\w+Router)\(/)?.[1];
    if (!name) continue;
    const mounts = [...app.matchAll(new RegExp(`app\\.use\\("([^"]+)",\\s*${name}\\(`, "g"))].map((m) => m[1]);
    for (const [, method, path] of src.matchAll(/\br\.(post|put|patch|delete)\("([^"]+)"/g)) {
      for (const mount of mounts) out.push({ method, url: (mount + (path === "/" ? "" : path)).replace(/:\w+/g, "x") });
    }
  }
  return out;
}

describe("CC-385 nothing changes while Elder previews", () => {
  it("refuses every write route with the preview header, and logs each refusal", async () => {
    const h = await harness();
    open.push(h.db);
    const routes = writeRoutes();
    expect(routes.length).toBeGreaterThanOrEqual(25);
    const a = h.agent();
    for (const { method, url } of routes) {
      const req = a.raw[method as "post"](url).set("X-Requested-With", "circle-care").set("X-Circle-Preview", "1").send({});
      const r = await req;
      expect(r.status, `${method.toUpperCase()} ${url}`).toBe(403);
      expect(r.body.error, `${method.toUpperCase()} ${url}`).toBe(PREVIEW_REFUSED);
    }
    const logged = (await h.db.query("SELECT detail FROM audit_events WHERE action = 'preview.refused'")).rows;
    expect(logged.length).toBe(routes.length);
  });

  it("still lets reads through, and writes without the header reach their route", async () => {
    const h = await harness();
    open.push(h.db);
    const a = h.agent();
    expect((await a.raw.get("/api/config").set("X-Circle-Preview", "1")).status).toBe(200);
    const r = await a.post("/api/auth/signin", { email: "nobody@example.com", password: "wrong-password-here" });
    expect(r.status).not.toBe(403);
  });
});

describe("CC-380, CC-405 the public demo", () => {
  it("says it is the demo and when it last reset (3:00 AM Pacific)", async () => {
    const h = await harness();
    open.push(h.db);
    const r = await h.agent().get("/api/config");
    expect(r.body.demo).toBe(true);
    expect(r.body.demoResetAt).toBe(lastResetAt(new Date(h.clock.t)).toISOString());
    expect((await h.agent().post("/api/demo/reset")).status).toBe(200);
  });

  it("refuses Start over outside the demo (production, or DEMO_MODE=off)", async () => {
    const off = await harness({ DEMO_MODE: "off" });
    open.push(off.db);
    const r = await off.agent().post("/api/demo/reset");
    expect(r.status).toBe(403);
    expect(r.body.error).toBe(NOT_DEMO);
    expect((await off.agent().get("/api/config")).body.demo).toBe(false);

    const base = loadConfig({ APP_ENV: "test" });
    const db = await openDb(base, { memory: true });
    await migrate(db);
    open.push(db);
    const prod = makeAgent(createApp({ cfg: { ...base, env: "production", isProd: true, demo: false }, db }));
    expect((await prod.post("/api/demo/reset")).status).toBe(403);
  });

  it("rejects a DEMO_MODE value other than on or off", () => {
    expect(() => loadConfig({ APP_ENV: "test", DEMO_MODE: "yes" })).toThrow(/DEMO_MODE/);
  });

  it("finds the last 3:00 AM Pacific in winter and summer", () => {
    expect(lastResetAt(new Date("2026-12-12T10:59:00Z")).toISOString()).toBe("2026-12-11T11:00:00.000Z");
    expect(lastResetAt(new Date("2026-12-12T11:01:00Z")).toISOString()).toBe("2026-12-12T11:00:00.000Z");
    expect(lastResetAt(new Date("2026-07-01T10:01:00Z")).toISOString()).toBe("2026-07-01T10:00:00.000Z");
  });
});

describe("CC-381 client error records", () => {
  it("keeps the route pattern, the time and the type name only", () => {
    const rec = errorRecord("/app/guardian/meds/med-lisinopril", new TypeError("Cannot read Lisinopril of undefined"), new Date("2026-12-12T10:00:00Z"));
    expect(rec).toEqual({ route: "/app/guardian/meds/:id", at: "2026-12-12T10:00:00.000Z", name: "TypeError" });
    expect(routePattern("/app/elder/Mom123")).toBe("/app/elder/:id");
    const odd = new Error("x"); odd.name = "Weird Name 9";
    expect(errorRecord("/", odd, new Date()).name).toBe("Error");
    expect(validRecord({ ...rec, message: "x" })).toBe(false);
  });

  it("accepts a valid record and refuses anything else", async () => {
    const h = await harness();
    open.push(h.db);
    const ok = await h.agent().post("/api/client-errors", { route: "/app/elder/:id", at: "2026-12-12T10:00:00.000Z", name: "TypeError" });
    expect(ok.status).toBe(200); // Sprint 50, CC-468: answers with the record's reference code.
    expect(ok.body.ref).toMatch(/^E-[2-9A-HJKMNP-Z]{6}$/);
    for (const bad of [{}, { route: "/app/elder", at: "now", name: "TypeError" }, { route: "/app", at: "2026-12-12T10:00:00.000Z", name: "TypeError", stack: "x" }, { route: "https://x", at: "2026-12-12T10:00:00.000Z", name: "E" }]) {
      expect((await h.agent().post("/api/client-errors", bad)).status).toBe(400);
    }
  });
});
