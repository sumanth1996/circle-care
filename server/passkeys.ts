// Sprint 51, CC-382: sign in with a passkey (WebAuthn), written without a dependency.
//
// - A signed-in member adds a passkey in Security settings (POST /api/me/passkeys/options, then POST /api/me/passkeys).
//   Only the passkey's public key, its id and a rough device label are stored; the private key never leaves the device.
// - Signing in (POST /api/auth/passkeys/options, then POST /api/auth/passkeys/signin) finds the account from the
//   passkey itself, so no email or password is typed. The passkey must check it's the owner (a fingerprint, face or
//   the device's PIN: "user verification"), so it counts as both steps and no authenticator code is asked for.
// - A member lists and removes their passkeys (GET, DELETE /api/me/passkeys).
//
// The passkey belongs to one web address (the relying party, from PUBLIC_URL). On any other address the browser
// refuses it; /api/config tells the page that address, so the page offers passkeys only where they work and the
// password always stays. Attestation is "none": this checks the passkey proves it holds the key, not who made it.
// Algorithms: ES256 (-7) and RS256 (-257), checked with node:crypto.

import { Router, type Request } from "express";
import { createHash, createPublicKey, verify, type KeyObject } from "node:crypto";
import { describeDevice, DEVICE_LABEL } from "../src/lib/devices";
import { audit } from "./audit";
import { requireUser, startSession, type Deps } from "./auth";
import { decodeCbor, type Cbor } from "./cbor";
import type { Config } from "./config";
import { randomToken, sha256 } from "./crypto";
import { HttpError, route, str } from "./http";
import { proofWays, requireProof, signedInJustNow } from "./proof"; // Sprint 69, CC-702
import { undoWithPasskey } from "./recoverySheet"; // Sprint 69, CC-700
import { limit } from "./ratelimit";

export const CHALLENGE_MS = 5 * 60_000;
export const MAX_PASSKEYS = 10;
const ALGS = [-7, -257] as const;
const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const FLAG_AT = 0x40;

export const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const unb64u = (s: string, field: string): Buffer => {
  if (!/^[A-Za-z0-9_-]{1,16384}$/.test(s)) throw new HttpError(400, "That passkey answer couldn't be read.", field);
  return Buffer.from(s, "base64url");
};

/** The passkey's address (relying party id): the host of PUBLIC_URL. */
export const rpIdOf = (cfg: Pick<Config, "publicUrl">) => new URL(cfg.publicUrl).hostname;
/** What /api/config tells the page, so it offers passkeys only on the address they belong to. */
export const passkeyConfig = (cfg: Pick<Config, "publicUrl">) => ({ rpId: rpIdOf(cfg) });

const bad = () => new HttpError(400, "That passkey couldn't be checked. Please try again, or sign in with your password.");

interface ClientData { type: string; challenge: string; origin: string }
function clientData(raw: Buffer, type: "webauthn.create" | "webauthn.get", cfg: Config): ClientData {
  let c: ClientData;
  try { c = JSON.parse(raw.toString("utf8")); } catch { throw bad(); }
  if (c?.type !== type || typeof c.challenge !== "string" || c.origin !== cfg.publicUrl) throw bad();
  return c;
}

interface AuthData { rpIdHash: Buffer; flags: number; signCount: number; credentialId?: Buffer; cose?: Map<Cbor, Cbor> }
export function parseAuthData(a: Buffer): AuthData {
  if (a.length < 37) throw bad();
  const out: AuthData = { rpIdHash: a.subarray(0, 32), flags: a[32], signCount: a.readUInt32BE(33) };
  if (out.flags & FLAG_AT) {
    if (a.length < 55) throw bad();
    const len = a.readUInt16BE(53);
    if (len < 16 || len > 1023 || a.length < 55 + len) throw bad();
    out.credentialId = a.subarray(55, 55 + len);
    let key: Cbor;
    try { key = decodeCbor(a, 55 + len).value; } catch { throw bad(); }
    if (!(key instanceof Map)) throw bad();
    out.cose = key;
  }
  return out;
}

function checkAuthData(a: AuthData, cfg: Config) {
  const want = createHash("sha256").update(rpIdOf(cfg)).digest();
  if (!a.rpIdHash.equals(want)) throw bad();
  // The person was present and the passkey checked it's them.
  if (!(a.flags & FLAG_UP) || !(a.flags & FLAG_UV)) throw bad();
}

/** Turns a COSE public key into a key node:crypto can check signatures with. */
export function coseToKey(cose: Map<Cbor, Cbor>): { key: KeyObject; alg: number } {
  const alg = cose.get(3);
  const kty = cose.get(1);
  const bytes = (k: number) => { const v = cose.get(k); if (!(v instanceof Uint8Array)) throw bad(); return b64u(v); };
  if (alg === -7 && kty === 2 && cose.get(-1) === 1) {
    return { alg, key: createPublicKey({ key: { kty: "EC", crv: "P-256", x: bytes(-2), y: bytes(-3) }, format: "jwk" }) };
  }
  if (alg === -257 && kty === 3) {
    const key = createPublicKey({ key: { kty: "RSA", n: bytes(-1), e: bytes(-2) }, format: "jwk" });
    if ((key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw bad();
    return { alg, key };
  }
  throw new HttpError(400, "This passkey uses a kind of key Circle Care doesn't support yet. Your password still works.");
}

type Purpose = "register" | "signin" | "proof";
async function newChallenge(d: Deps, userId: string | null, purpose: Purpose) {
  const challenge = randomToken(32);
  const now = d.now();
  await d.db.tx(async (q) => {
    await q.query("DELETE FROM passkey_challenges WHERE expires_at <= $1", [now]);
    await q.query("INSERT INTO passkey_challenges (challenge_hash, user_id, purpose, created_at, expires_at) VALUES ($1, $2, $3, $4, $5)",
      [sha256(challenge), userId, purpose, now, new Date(now.getTime() + CHALLENGE_MS)]);
  });
  return challenge;
}

/** Uses up a challenge: true only if it was issued for this purpose (and person), and hasn't expired or been used. */
async function takeChallenge(d: Deps, challenge: string, purpose: Purpose, userId: string | null) {
  const { rows } = await d.db.query<{ user_id: string | null; expires_at: Date }>(
    "DELETE FROM passkey_challenges WHERE challenge_hash = $1 AND purpose = $2 RETURNING user_id, expires_at", [sha256(challenge), purpose]);
  const c = rows[0];
  if (!c || new Date(c.expires_at).getTime() <= d.now().getTime()) return false;
  return purpose === "signin" ? c.user_id === null : c.user_id === userId;
}

/** What a passkey sends back when it signs a challenge. */
export interface Assertion { credentialId: string; rawClient: Buffer; rawAuth: Buffer; signature: Buffer; auth: AuthData }

/**
 * Reads a passkey's answer and uses up the challenge it signed. Shared by sign-in, by proof that it's still you
 * (Sprint 69) and by undoing a recovery with an old passkey. The signature is checked next, with signatureOk, once the
 * caller has found the public key it should match.
 */
export async function readAssertion(d: Deps, b: Record<string, unknown>, purpose: "signin" | "proof", userId: string | null, errors: { failed: HttpError; late: HttpError }): Promise<Assertion> {
  const rawClient = unb64u(str(b.clientDataJSON), "clientDataJSON");
  const rawAuth = unb64u(str(b.authenticatorData), "authenticatorData");
  const signature = unb64u(str(b.signature), "signature");
  const credentialId = str(b.credentialId);
  if (!/^[A-Za-z0-9_-]{16,1400}$/.test(credentialId)) throw errors.failed;
  const cd = clientData(rawClient, "webauthn.get", d.cfg);
  if (!(await takeChallenge(d, cd.challenge, purpose, userId))) throw errors.late;
  const auth = parseAuthData(rawAuth);
  checkAuthData(auth, d.cfg);
  return { credentialId, rawClient, rawAuth, signature, auth };
}

/** Whether the answer was signed by this passkey, and its use counter hasn't gone backwards (it may have been copied). */
export function signatureOk(a: Assertion, p: { public_key: string; sign_count: string | number }): boolean {
  const key = createPublicKey({ key: Buffer.from(p.public_key, "base64url"), format: "der", type: "spki" });
  const signed = Buffer.concat([a.rawAuth, createHash("sha256").update(a.rawClient).digest()]);
  if (!verify("sha256", signed, key, a.signature)) return false;
  const stored = Number(p.sign_count);
  return !(stored > 0 && a.auth.signCount <= stored);
}

/** The options for proving it's still you with a passkey already on this account (Sprint 69). */
export async function proofOptions(d: Deps, userId: string) {
  const { rows } = await d.db.query<{ credential_id: string }>("SELECT credential_id FROM passkey_credentials WHERE user_id = $1", [userId]);
  if (!rows.length) throw new HttpError(409, "There's no passkey on this account.");
  return {
    challenge: await newChallenge(d, userId, "proof"), rpId: rpIdOf(d.cfg), userVerification: "required", timeout: CHALLENGE_MS,
    allowCredentials: rows.map((x) => ({ type: "public-key", id: x.credential_id })),
  };
}

const labelFor = (req: Request) => {
  const dev = describeDevice(req.get("user-agent"));
  return `${dev.browser} on a ${DEVICE_LABEL[dev.device].toLowerCase()}`;
};

/** /api/me/passkeys: add, list and remove (signed in; guardians and caregivers have two-step sign-in set up first). */
export function passkeyAccountRouter(d: Deps): Router {
  const r = Router();
  const addLimit = limit(d, { name: "passkey", by: "user", windowMs: 3600_000, max: 20, auditOnExceed: true, message: "Too many tries. Please wait a while and try again." });

  r.get("/", requireUser, route(async (req, res) => {
    const { rows } = await d.db.query<{ public_id: string; label: string; created_at: Date; last_used_at: Date | null }>(
      "SELECT public_id, label, created_at, last_used_at FROM passkey_credentials WHERE user_id = $1 ORDER BY created_at", [req.user!.id]);
    res.json({
      passkeys: rows.map((p) => ({ id: p.public_id, label: p.label, addedAt: new Date(p.created_at).toISOString(), lastUsedAt: p.last_used_at ? new Date(p.last_used_at).toISOString() : null })),
      // Sprint 69, CC-702: whether adding one asks for proof first, and what counts.
      askProof: !signedInJustNow(d, req.user!), proof: await proofWays(d.db, req.user!),
    });
  }));

  // Sprint 69: a signed-in person proves it's still them with a passkey (for the sheet, a new passkey or a new password).
  r.post("/proof-options", requireUser, addLimit, route(async (req, res) => { res.json(await proofOptions(d, req.user!.id)); }));

  r.post("/options", requireUser, addLimit, route(async (req, res) => {
    const u = req.user!;
    const { rows } = await d.db.query<{ credential_id: string }>("SELECT credential_id FROM passkey_credentials WHERE user_id = $1", [u.id]);
    if (rows.length >= MAX_PASSKEYS) throw new HttpError(400, `You can keep up to ${MAX_PASSKEYS} passkeys. Remove one first.`);
    // Sprint 69, CC-702: a tablet left signed in isn't enough to add a lasting way in. The challenge is only given out
    // after the proof, and it's the only way to add one, so checking here covers the second request too.
    if (!signedInJustNow(d, u)) await requireProof(d, req, res);
    const challenge = await newChallenge(d, u.id, "register");
    res.json({
      challenge,
      rp: { id: rpIdOf(d.cfg), name: "Circle Care" },
      // The account's id, not the email, is what the passkey keeps; the email is only the name it shows.
      user: { id: b64u(Buffer.from(u.id.replace(/-/g, ""), "hex")), name: u.email, displayName: u.email },
      pubKeyCredParams: ALGS.map((alg) => ({ type: "public-key", alg })),
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      attestation: "none",
      excludeCredentials: rows.map((x) => ({ type: "public-key", id: x.credential_id })),
      timeout: CHALLENGE_MS,
    });
  }));

  r.post("/", requireUser, addLimit, route(async (req, res) => {
    const u = req.user!;
    const b = req.body ?? {};
    const cd = clientData(unb64u(str(b.clientDataJSON), "clientDataJSON"), "webauthn.create", d.cfg);
    let att: Cbor;
    try { att = decodeCbor(unb64u(str(b.attestationObject), "attestationObject")).value; } catch (e) { if (e instanceof HttpError) throw e; throw bad(); }
    if (!(att instanceof Map) || !(att.get("authData") instanceof Uint8Array)) throw bad();
    const auth = parseAuthData(Buffer.from(att.get("authData") as Uint8Array));
    checkAuthData(auth, d.cfg);
    if (!auth.credentialId || !auth.cose) throw bad();
    if (!(await takeChallenge(d, cd.challenge, "register", u.id))) throw new HttpError(400, "That took too long. Please try adding the passkey again.");
    const { key, alg } = coseToKey(auth.cose);
    const credentialId = b64u(auth.credentialId);
    if (str(b.credentialId) && str(b.credentialId) !== credentialId) throw bad();
    const now = d.now();
    const label = labelFor(req);
    const added = await d.db.tx(async (q) => {
      const n = (await q.query("SELECT 1 FROM passkey_credentials WHERE user_id = $1", [u.id])).rows.length;
      if (n >= MAX_PASSKEYS) throw new HttpError(400, `You can keep up to ${MAX_PASSKEYS} passkeys. Remove one first.`);
      const taken = await q.query("SELECT 1 FROM passkey_credentials WHERE credential_id = $1", [credentialId]);
      if (taken.rows.length) throw new HttpError(409, "This passkey is already saved.");
      const { rows } = await q.query<{ public_id: string }>(
        `INSERT INTO passkey_credentials (user_id, credential_id, public_key, alg, sign_count, label, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING public_id`,
        [u.id, credentialId, b64u(key.export({ type: "spki", format: "der" })), alg, auth.signCount, label, now]);
      await audit(q, { action: "passkey.added", actor: u.id, detail: { label }, at: now });
      return rows[0].public_id;
    });
    res.status(201).json({ passkey: { id: added, label, addedAt: now.toISOString(), lastUsedAt: null } });
  }));

  r.delete("/:id", requireUser, route(async (req, res) => {
    const u = req.user!;
    const id = str(req.params.id);
    if (!/^[a-f0-9]{24}$/.test(id)) throw new HttpError(404, "That passkey isn't on your account.");
    const now = d.now();
    const gone = await d.db.tx(async (q) => {
      const { rows } = await q.query<{ label: string }>("DELETE FROM passkey_credentials WHERE public_id = $1 AND user_id = $2 RETURNING label", [id, u.id]);
      if (rows.length) await audit(q, { action: "passkey.removed", actor: u.id, detail: { label: rows[0].label }, at: now });
      return rows.length > 0;
    });
    if (!gone) throw new HttpError(404, "That passkey isn't on your account.");
    res.json({ ok: true });
  }));
  return r;
}

/** /api/auth/passkeys: sign in with a passkey. */
export function passkeySigninRouter(d: Deps): Router {
  const r = Router();
  const signinLimit = limit(d, { name: "passkey-signin", by: "ip", windowMs: 600_000, max: 30 });

  r.post("/options", signinLimit, route(async (_req, res) => {
    const challenge = await newChallenge(d, null, "signin");
    res.json({ challenge, rpId: rpIdOf(d.cfg), userVerification: "required", timeout: CHALLENGE_MS });
  }));

  r.post("/signin", signinLimit, route(async (req, res) => {
    const b = req.body ?? {};
    const failed = new HttpError(401, "That passkey didn't work here. Please try again, or sign in with your password.");
    const a = await readAssertion(d, b, "signin", null, { failed, late: new HttpError(400, "That took too long. Please try signing in again.") });
    const { rows } = await d.db.query<{ user_id: string; public_key: string; sign_count: string | number; role: string; locked_until: Date | null }>(
      `SELECT p.user_id, p.public_key, p.sign_count, u.role, u.locked_until FROM passkey_credentials p JOIN users u ON u.id = p.user_id WHERE p.credential_id = $1`, [a.credentialId]);
    const p = rows[0];
    if (!p) {
      // Sprint 69, CC-700: a passkey the account had before a sheet-only recovery doesn't sign in, but it can undo it.
      const recovered = await undoWithPasskey(d, a);
      if (recovered) { res.json({ recovered }); return; }
      throw failed;
    }
    if (!signatureOk(a, p)) throw failed;
    const now = d.now();
    if (p.locked_until && new Date(p.locked_until).getTime() > now.getTime()) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
    await d.db.tx(async (q) => {
      await q.query("UPDATE passkey_credentials SET sign_count = $1, last_used_at = $2 WHERE credential_id = $3", [a.auth.signCount, now, a.credentialId]);
      await audit(q, { action: "auth.signin", actor: p.user_id, detail: { method: "passkey" }, at: now });
      await startSession(d, q, res, p.user_id, req.get("user-agent"));
    });
    res.json({ user: { id: p.user_id, role: p.role } });
  }));
  return r;
}
