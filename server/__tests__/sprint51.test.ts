// Sprint 51 on the API: the public status answer (CC-481) and passkeys (CC-382), with a pretend passkey built from
// node:crypto, so no real device or browser is needed.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import express from "express";
import request from "supertest";
import { encodeCbor, decodeCbor, type Cbor } from "../cbor";
import { fmtPacific, sprint51Router, STATUS_CACHE_MS } from "../sprint51";
import { harness, signedUp, type Harness } from "./helpers";

const SLOW = { timeout: 30_000 };
let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.db.close(); });

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");

/* ---------------- CC-481: status ---------------- */

describe("CC-481: the status answer", () => {
  it("says Up with when it checked and when it was last updated, and nothing about the server", SLOW, async () => {
    const r = await h.agent().get("/api/status");
    expect(r.status).toBe(200);
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(r.body).sort()).toEqual(["checkedAt", "deployedAt", "deployedAtLabel", "label", "sprint", "up"]);
    expect(r.body).toMatchObject({ up: true, label: "Up" });
    expect(r.body.deployedAtLabel).toMatch(/ PT$/);
    expect(JSON.stringify(r.body)).not.toMatch(/postgres|pglite|localhost|railway|neon|error/i);
  });

  it("is kept for 30 seconds so a busy page can't load the database", SLOW, async () => {
    const a = await h.agent().get("/api/status");
    h.clock.t += 10_000;
    expect((await h.agent().get("/api/status")).body.checkedAt).toBe(a.body.checkedAt);
    h.clock.t += STATUS_CACHE_MS;
    expect((await h.agent().get("/api/status")).body.checkedAt).not.toBe(a.body.checkedAt);
  });

  it("says Having trouble when the database doesn't answer, and shows the build's sprint", SLOW, async () => {
    const broken = { query: async () => { throw new Error("connection refused at 10.0.0.1"); } };
    const app = express().use("/api", sprint51Router({ cfg: h.cfg, db: broken, now: () => new Date(h.clock.t), mailer: h.mail } as never,
      { facts: () => ({ sprint: 51, checks: 2000, screens: 200, builtAt: "2026-12-16T00:00:00.000Z" }) }));
    const answer = (await request(app).get("/api/status")).body as Record<string, string>;
    answer.deployedAtLabel = answer.deployedAtLabel.replace(/\s/g, " ");
    expect(answer).toMatchObject({ up: false, label: "Having trouble", sprint: "Sprint 51", deployedAtLabel: "Dec 15, 2026, 4:00 PM PT" });
    expect(JSON.stringify(answer)).not.toContain("10.0.0.1");
  });

  it("writes times in Pacific", () => {
    expect(fmtPacific(new Date("2026-12-16T00:05:00Z")).replace(/\s/g, " ")).toBe("Dec 15, 2026, 4:05 PM PT");
  });
});

/* ---------------- CC-382: passkeys ---------------- */

/** A pretend passkey: a P-256 key pair and a use counter, answering as a phone would. */
class FakePasskey {
  readonly id = randomBytes(32);
  private readonly key: { privateKey: KeyObject; publicKey: KeyObject } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  count = 0;
  constructor(private readonly rpId: string, private readonly origin: string) {}

  private authData(flags: number, extra = Buffer.alloc(0)) {
    const head = Buffer.alloc(37);
    createHash("sha256").update(this.rpId).digest().copy(head, 0);
    head[32] = flags;
    head.writeUInt32BE(this.count, 33);
    return Buffer.concat([head, extra]);
  }

  private cose() {
    const jwk = this.key.publicKey.export({ format: "jwk" });
    const m = new Map<Cbor, Cbor>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, "base64url")], [-3, Buffer.from(jwk.y!, "base64url")]]);
    return Buffer.from(encodeCbor(m));
  }

  create(challenge: string, flags = 0x45) {
    const idLen = Buffer.alloc(2); idLen.writeUInt16BE(this.id.length);
    const authData = this.authData(flags, Buffer.concat([Buffer.alloc(16), idLen, this.id, this.cose()]));
    const att = new Map<Cbor, Cbor>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]);
    const client = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin: this.origin }));
    return { credentialId: b64u(this.id), clientDataJSON: b64u(client), attestationObject: b64u(encodeCbor(att)) };
  }

  get(challenge: string, opts: { origin?: string; count?: number } = {}) {
    this.count = opts.count ?? this.count + 1;
    const authData = this.authData(0x05);
    const client = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin: opts.origin ?? this.origin }));
    const signature = sign("sha256", Buffer.concat([authData, createHash("sha256").update(client).digest()]), this.key.privateKey);
    return { credentialId: b64u(this.id), clientDataJSON: b64u(client), authenticatorData: b64u(authData), signature: b64u(signature) };
  }
}

describe("CC-382: CBOR, the format passkeys answer in", () => {
  it("reads back what it wrote, and refuses a broken one", () => {
    const v = new Map<Cbor, Cbor>([["a", 1], [-2, new Uint8Array([1, 2, 3])], ["list", [true, null, "x"]]]);
    expect(decodeCbor(encodeCbor(v)).value).toEqual(v);
    expect(() => decodeCbor(new Uint8Array([0xa1]))).toThrow();
  });
});

describe("CC-382: passkeys", () => {
  const rpId = () => new URL(h.cfg.publicUrl).hostname;

  it("tells the app which host passkeys belong to", SLOW, async () => {
    expect((await h.agent().get("/api/config")).body.passkeys).toEqual({ rpId: rpId() });
  });

  it("adds a passkey, lists it, signs in with it and logs both, keeping only the public key", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const pk = new FakePasskey(rpId(), h.cfg.publicUrl);
    const o = await e.ag.post("/api/me/passkeys/options");
    expect(o.status).toBe(200);
    expect(o.body).toMatchObject({ rp: { id: rpId() }, attestation: "none", authenticatorSelection: { residentKey: "required", userVerification: "required" } });
    const add = await e.ag.post("/api/me/passkeys", pk.create(o.body.challenge));
    expect(add.status).toBe(201);
    expect(add.body.passkey).toMatchObject({ lastUsedAt: null });
    expect((await e.ag.get("/api/me/passkeys")).body.passkeys).toHaveLength(1);
    const stored = (await h.db.query<{ public_key: string }>("SELECT public_key FROM passkey_credentials WHERE user_id = $1", [e.id])).rows[0];
    expect(stored.public_key).not.toContain("PRIVATE");

    const fresh = h.agent();
    const so = await fresh.post("/api/auth/passkeys/options");
    const r = await fresh.post("/api/auth/passkeys/signin", pk.get(so.body.challenge));
    expect(r.status).toBe(200);
    expect(r.body.user.id).toBe(e.id);
    expect((await fresh.get("/api/auth/me")).status).toBe(200);
    const log = (await h.db.query<{ action: string }>("SELECT action FROM audit_events WHERE actor_user_id = $1 AND action IN ('passkey.added', 'auth.signin')", [e.id])).rows.map((x) => x.action);
    expect(log).toContain("passkey.added");
    expect(log.filter((a) => a === "auth.signin").length).toBeGreaterThanOrEqual(2);
  });

  it("refuses another origin, a used challenge and a counter that went backwards", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const pk = new FakePasskey(rpId(), h.cfg.publicUrl);
    const o = await e.ag.post("/api/me/passkeys/options");
    expect((await e.ag.post("/api/me/passkeys", pk.create(o.body.challenge))).status).toBe(201);

    const ag = h.agent();
    const c1 = (await ag.post("/api/auth/passkeys/options")).body.challenge;
    expect((await ag.post("/api/auth/passkeys/signin", pk.get(c1, { origin: "https://look-alike.example" }))).status).toBe(400);
    expect((await ag.post("/api/auth/passkeys/signin", pk.get(c1))).status).toBe(200);
    expect((await ag.post("/api/auth/passkeys/signin", pk.get(c1))).status).toBe(400); // the challenge is used up
    const c2 = (await ag.post("/api/auth/passkeys/options")).body.challenge;
    expect((await ag.post("/api/auth/passkeys/signin", pk.get(c2, { count: 2 }))).status).toBe(401); // the count went backwards
  });

  it("refuses a passkey that didn't check it's the person", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const pk = new FakePasskey(rpId(), h.cfg.publicUrl);
    const o = await e.ag.post("/api/me/passkeys/options");
    expect((await e.ag.post("/api/me/passkeys", pk.create(o.body.challenge, 0x41))).status).toBe(400);
  });

  it("removes a passkey, after which it can't sign in, and only its owner can remove it", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const other = await signedUp(h, "elder");
    const pk = new FakePasskey(rpId(), h.cfg.publicUrl);
    const o = await e.ag.post("/api/me/passkeys/options");
    const id = (await e.ag.post("/api/me/passkeys", pk.create(o.body.challenge))).body.passkey.id as string;
    expect((await other.ag.del(`/api/me/passkeys/${id}`)).status).toBe(404);
    expect((await e.ag.del(`/api/me/passkeys/${id}`)).status).toBe(200);
    expect((await e.ag.get("/api/me/passkeys")).body.passkeys).toEqual([]);
    const ag = h.agent();
    const c = (await ag.post("/api/auth/passkeys/options")).body.challenge;
    expect((await ag.post("/api/auth/passkeys/signin", pk.get(c))).status).toBe(401);
    const log = (await h.db.query("SELECT 1 FROM audit_events WHERE actor_user_id = $1 AND action = 'passkey.removed'", [e.id])).rows;
    expect(log).toHaveLength(1);
  });

  it("needs a session to add one", SLOW, async () => {
    expect((await h.agent().post("/api/me/passkeys/options")).status).toBe(401);
  });
});
