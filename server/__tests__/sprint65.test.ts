// Sprint 65 on the server: visitors move to the one domain (CC-672), a setup link every app reads (CC-613), and
// recovery codes in My account (CC-614).
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cameByDomain, CHECK_HEADER, domainOf, oneAddress } from "../oneAddress";
import { hashRecoveryCode, otpauthUri } from "../totp";
import { enrol, harness, nextCode, signedUp, type Harness } from "./helpers";

const DOMAIN = "circlecare.example.com";
const HOST = "circle-care.host.example";
const SLOW = { timeout: 60_000 };

function site(publicUrl = `https://${DOMAIN}`) {
  const address = oneAddress({ publicUrl });
  const app = express();
  app.use(address.handler);
  app.get("/api/health", (_q, r) => { r.json({ ok: true }); });
  app.use((_q, r) => { r.send("page"); });
  /** What the domain's proxy sends on: the host's address in Host, and its marks. */
  const through = (path: string, marks: Record<string, string>) => request(app).get(path).set("Host", HOST).set(marks);
  const direct = (path: string, headers: Record<string, string> = {}) => request(app).get(path).set("Host", HOST).set(headers);
  const proxy = (marks: Record<string, string>) => async (url: string, headers: Record<string, string>) => { await through(new URL(url).pathname, { ...headers, ...marks }); };
  return { address, app, through, direct, proxy };
}
const WORKER = { "CF-Worker": "example.com" };

describe("CC-672: one address for visitors", () => {
  it("sends the host's own address to the same page and query on the domain, once the domain is recognised", async () => {
    const s = site();
    expect((await s.direct("/")).status).toBe(200);
    expect(await s.address.watch({ get: s.proxy(WORKER), everyMs: 1, tries: 3 })).toBe(true);
    for (const path of ["/", "/privacy", "/pricing?from=railway&a=1%202", "/?q=%2F%2Fevil.example"]) {
      const r = await s.direct(path);
      expect(r.status, path).toBe(302);
      expect(r.headers.location).toBe(`https://${DOMAIN}${path}`);
      expect(r.headers["cache-control"]).toBe("no-store");
    }
    expect((await request(s.app).head("/features").set("Host", HOST)).status).toBe(302);
  });

  it("never redirects a request that came through the domain, by either mark, so there is no loop", async () => {
    const s = site();
    await s.address.watch({ get: s.proxy(WORKER), everyMs: 1, tries: 1 });
    expect(s.address.ready()).toBe(true);
    for (const marks of [WORKER, { "CF-Worker": DOMAIN }, { "X-Forwarded-Host": DOMAIN }, { "X-Forwarded-Host": `${DOMAIN}, ${HOST}` }]) {
      expect((await s.through("/pricing", marks)).status, JSON.stringify(marks)).toBe(200);
    }
    expect((await request(s.app).get("/").set("Host", DOMAIN)).status).toBe(200);
  });

  it("stays off when no mark arrives, so the site can't loop even if a proxy strips both", async () => {
    const s = site();
    expect(await s.address.watch({ get: s.proxy({}), everyMs: 1, tries: 3 })).toBe(false);
    expect((await s.direct("/")).status).toBe(200);
    expect(await s.address.watch({ get: async () => { throw new Error("offline"); }, everyMs: 1, tries: 2 })).toBe(false);
    // A mark alone, without this server's own check value, turns nothing on.
    await s.through("/api/health", { ...WORKER, [CHECK_HEADER]: "guess" });
    await s.through("/api/health", WORKER);
    expect(s.address.ready()).toBe(false);
  });

  it("leaves the API, the health check, files, and anything that isn't a page alone", async () => {
    const s = site();
    await s.address.watch({ get: s.proxy(WORKER), everyMs: 1, tries: 1 });
    for (const path of ["/api/health", "/api/config", "/vault/v1/x", "/assets/index-abc.js", "/og-image.png", "/sw.js", "/manifest.webmanifest"]) expect((await s.direct(path)).status, path).toBe(200);
    expect((await s.direct("/", { "Sec-Fetch-Dest": "empty" })).status).toBe(200);
    expect((await s.direct("/", { "Sec-Fetch-Dest": "document" })).status).toBe(302);
    expect((await request(s.app).post("/signup").set("Host", HOST)).status).toBe(200);
  });

  it("can't be used to send someone to another site", async () => {
    const s = site();
    await s.address.watch({ get: s.proxy(WORKER), everyMs: 1, tries: 1 });
    for (const path of ["//evil.example/x", "/\\evil.example"]) {
      const r = await s.direct(path);
      if (r.status === 302) expect(new URL(r.headers.location).host, path).toBe(DOMAIN);
    }
  });

  it("does nothing on a copy with no https address of its own", async () => {
    expect(domainOf({ publicUrl: "http://localhost:5000" })).toBeNull();
    const s = site("http://localhost:5000");
    expect(await s.address.watch({ get: s.proxy(WORKER), everyMs: 1, tries: 1 })).toBe(false);
    expect((await s.direct("/")).status).toBe(200);
  });

  it("knows the Worker's zone only when the domain belongs to it", () => {
    const req = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] }) as never;
    expect(cameByDomain(req({ "cf-worker": "example.com" }), DOMAIN)).toBe(true);
    for (const zone of ["other.com", "com", "ample.com", ""]) expect(cameByDomain(req({ "cf-worker": zone }), DOMAIN), zone).toBe(false);
    expect(cameByDomain(req({ "x-forwarded-host": "circlecare.example.com.evil.example" }), DOMAIN)).toBe(false);
  });
});

describe("CC-613: the setup link", () => {
  it("writes spaces as %20, which every authenticator app reads as a space", () => {
    const uri = otpauthUri("JBSWY3DPEHPK3PXP", "a+b@example.com");
    expect(uri).toContain("issuer=Circle%20Care");
    expect(uri).not.toContain("+");
    expect(new URL(uri).searchParams.get("issuer")).toBe("Circle Care");
    expect(decodeURIComponent(new URL(uri).pathname)).toContain("Circle Care:a+b@example.com");
  });
});

describe("CC-614: recovery codes in My account", () => {
  let h: Harness;
  beforeAll(async () => { h = await harness(); }, SLOW.timeout);
  afterAll(async () => { await h.db.close?.(); });

  const wrong = (secret: string) => { const c = nextCode(h, secret); return c === "000000" ? "111111" : "000000"; };
  const audits = async (id: string, action: string) => (await h.db.query("SELECT detail FROM audit_events WHERE subject_user_id = $1 AND action = $2", [id, action])).rows;

  it("says how many are left, and swaps all ten for a code from the app; the old ones stop working", SLOW, async () => {
    const g = await signedUp(h, "guardian", {}, { enrol: false });
    const { secret, recoveryCodes } = await enrol(h, g.ag);
    expect((await g.ag.get("/api/auth/mfa/codes")).body).toEqual({ left: 10, total: 10 });
    await h.db.query("UPDATE mfa_recovery_codes SET used_at = now() WHERE user_id = $1 AND code_hash = $2", [g.id, hashRecoveryCode(h.cfg.hmacKey, recoveryCodes[0])]);
    expect((await g.ag.get("/api/auth/mfa/codes")).body).toEqual({ left: 9, total: 10 });

    const r = await g.ag.post("/api/auth/mfa/codes", { code: nextCode(h, secret) });
    expect(r.status).toBe(200);
    const fresh = r.body.recoveryCodes as string[];
    expect(fresh.length).toBe(10);
    expect(fresh.some((c) => recoveryCodes.includes(c))).toBe(false);
    expect((await g.ag.get("/api/auth/mfa/codes")).body).toEqual({ left: 10, total: 10 });
    const stored = JSON.stringify((await h.db.query("SELECT * FROM mfa_recovery_codes WHERE user_id = $1", [g.id])).rows);
    for (const c of fresh) expect(stored).not.toContain(c);
    expect(stored).not.toContain(hashRecoveryCode(h.cfg.hmacKey, recoveryCodes[1]));
    expect(stored).toContain(hashRecoveryCode(h.cfg.hmacKey, fresh[1]));
    expect((await audits(g.id, "mfa.codes_replaced")).length).toBe(1);
    expect((await g.ag.get("/api/me/activity")).text).toContain("New recovery codes made");
  });

  it("changes nothing for a wrong, empty or already used code, and locks after 5 wrong ones", SLOW, async () => {
    const c = await signedUp(h, "caregiver", {}, { enrol: false });
    const { secret } = await enrol(h, c.ag);
    const before = JSON.stringify((await h.db.query("SELECT code_hash FROM mfa_recovery_codes WHERE user_id = $1 ORDER BY code_hash", [c.id])).rows);
    expect((await c.ag.post("/api/auth/mfa/codes", {})).status).toBe(400);
    const good = nextCode(h, secret);
    expect((await c.ag.post("/api/auth/mfa/codes", { code: good })).status).toBe(200);
    const after = JSON.stringify((await h.db.query("SELECT code_hash FROM mfa_recovery_codes WHERE user_id = $1 ORDER BY code_hash", [c.id])).rows);
    expect(after).not.toBe(before);
    const again = await c.ag.post("/api/auth/mfa/codes", { code: good });
    expect(again.status).toBe(401);
    expect(again.body.error).toContain("already used");
    const bad = wrong(secret);
    const seen = [];
    for (let i = 0; i < 5; i++) seen.push((await c.ag.post("/api/auth/mfa/codes", { code: bad })).status);
    expect(seen).toEqual([401, 401, 401, 429, 429]);
    expect((await c.ag.post("/api/auth/mfa/codes", { code: nextCode(h, secret) })).status).toBe(429);
    expect(JSON.stringify((await h.db.query("SELECT code_hash FROM mfa_recovery_codes WHERE user_id = $1 ORDER BY code_hash", [c.id])).rows)).toBe(after);
  });

  it("needs a signed-in account with two-step sign-in on", SLOW, async () => {
    expect((await h.agent().get("/api/auth/mfa/codes")).status).toBe(401);
    expect((await h.agent().post("/api/auth/mfa/codes", { code: "123456" })).status).toBe(401);
    const e = await signedUp(h, "elder");
    expect((await e.ag.get("/api/auth/mfa/codes")).status).toBe(409);
    expect((await e.ag.post("/api/auth/mfa/codes", { code: "123456" })).status).toBe(409);
  });
});
