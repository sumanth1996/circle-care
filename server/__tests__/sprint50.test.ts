// Sprint 50 on the API: keeping a session alive (CC-465), reference codes on errors (CC-468) and which website
// addresses the server knows (CC-467).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { errorHandler } from "../http";
import { errorRef, REF_PATTERN, isKnownPage } from "../sprint50";
import { harness, signedUp, type Harness } from "./helpers";

const SLOW = { timeout: 30_000 };
let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.db.close(); });
afterEach(() => vi.restoreAllMocks());

describe("CC-465: Stay signed in", () => {
  it("tells the app the idle limit", SLOW, async () => {
    const r = await h.agent().get("/api/config");
    expect(r.body.sessionIdleMinutes).toBe(h.cfg.sessionIdleMinutes);
  });

  it("keeps a signed-in session alive without a reload, and logs it", SLOW, async () => {
    const e = await signedUp(h, "elder");
    await h.db.query("UPDATE sessions SET last_seen_at = now() - interval '25 minutes' WHERE user_id = $1", [e.id]);
    const r = await e.ag.post("/api/session/touch");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, idleMinutes: h.cfg.sessionIdleMinutes });
    const seen = (await h.db.query<{ last_seen_at: Date }>("SELECT last_seen_at FROM sessions WHERE user_id = $1", [e.id])).rows;
    expect(seen.map((x) => new Date(x.last_seen_at).toISOString())).toContain(r.body.at);
    const log = (await h.db.query("SELECT 1 FROM audit_events WHERE actor_user_id = $1 AND action = 'session.extended'", [e.id])).rows;
    expect(log).toHaveLength(1);
  });

  it("refuses without a session", SLOW, async () => {
    expect((await h.agent().post("/api/session/touch")).status).toBe(401);
  });
});

describe("CC-468: a reference code that matches the server log", () => {
  it("is short, readable and has no look-alike letters", () => {
    for (let i = 0; i < 50; i++) expect(errorRef()).toMatch(REF_PATTERN);
    expect("E-O0I1L0").not.toMatch(REF_PATTERN);
  });

  it("goes back with a 500 and on the log line, with no detail from the error", () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(" ")); });
    const res = { statusCode: 200, body: undefined as unknown, status(c: number) { this.statusCode = c; return this; }, json(b: unknown) { this.body = b; return this; } };
    errorHandler(new Error("secret detail"), {} as Request, res as unknown as Response, () => {});
    expect(res.statusCode).toBe(500);
    const body = res.body as { error: string; ref: string };
    expect(body.ref).toMatch(REF_PATTERN);
    expect(JSON.stringify(body)).not.toContain("secret detail");
    expect(lines.join("\n")).toContain(`ref=${body.ref}`);
  });
});

describe("CC-467: unknown addresses get a 404", () => {
  it("knows the website's pages and the app", () => {
    for (const p of ["/", "/index.html", "/features", "/how-it-works", "/who-its-for", "/privacy", "/pilot", "/case-study", "/accessibility", "/whats-new", "/invited", "/app", "/app/elder"]) {
      expect(isKnownPage(p), p).toBe(true);
    }
    for (const p of ["/no-such-page", "/featuresx", "/wp-admin", "/apple"]) expect(isKnownPage(p), p).toBe(false);
  });
});
