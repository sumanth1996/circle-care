// Sprint 69: proof that it's still you, for someone who is signed in already (CC-695, CC-701, CC-702).
//
// Making a recovery sheet, adding a passkey later than 10 minutes after signing in, and choosing a new password with a
// passkey all make a lasting way into the account, so a session left open on a tablet isn't enough. What counts:
//   - a code from the authenticator app, when two-step sign-in is on (a recovery code doesn't count);
//   - one of the account's passkeys, on a fresh five-minute, single-use challenge;
//   - the password, only when the account has neither.
// Wrong answers count in the same places as at sign-in, and every one is in the audit trail.

import type { Request, Response } from "express";
import { audit } from "./audit";
import { clearCookie, recordFailure, type AuthedUser, type Deps } from "./auth";
import { decrypt, verifyPassword } from "./crypto";
import type { Queryable } from "./db";
import { HttpError, str } from "./http";
import { failBucket, REAUTH_MINUTES, reserveAttempt, wrongCode } from "./mfa";
import { readAssertion, signatureOk } from "./passkeys";
import { clearHits } from "./ratelimit";
import { base32Decode, verifyTotp } from "./totp";

export type ProofWay = "code" | "passkey" | "password";

/** Which proofs this account can give, best first. */
export async function proofWays(q: Queryable, u: Pick<AuthedUser, "id" | "mfaEnrolled">): Promise<ProofWay[]> {
  const ways: ProofWay[] = u.mfaEnrolled ? ["code"] : [];
  if ((await q.query("SELECT 1 FROM passkey_credentials WHERE user_id = $1 LIMIT 1", [u.id])).rows.length) ways.push("passkey");
  return ways.length ? ways : ["password"];
}

/** Signed in within the last 10 minutes, as two-step set-up already asks (CC-200). */
export const signedInJustNow = (d: Deps, u: AuthedUser) => !!u.signedInAt && d.now().getTime() - u.signedInAt.getTime() <= REAUTH_MINUTES * 60_000;

const proofError = (message: string, field?: string) => new HttpError(401, message, field, undefined, "proof_required");

/** Checks `proof` in the request body, or throws. Returns which kind it was, for the audit trail. */
export async function requireProof(d: Deps, req: Request, res: Response, only?: ProofWay): Promise<ProofWay> {
  const u = req.user!;
  const now = d.now();
  const p = (req.body?.proof ?? {}) as Record<string, unknown>;
  const ways = await proofWays(d.db, u);
  const given: ProofWay | undefined = p.passkey ? "passkey" : p.code !== undefined ? "code" : p.password !== undefined ? "password" : undefined;
  if (!given || !ways.includes(given) || (only && given !== only)) throw proofError("For your security, show us again that it's you.");

  if (given === "code") {
    const code = str(p.code);
    if (!code) throw proofError("Enter the 6-digit code from your authenticator app.", "code");
    const row = (await d.db.query<{ mfa_secret_enc: string | null }>("SELECT mfa_secret_enc FROM users WHERE id = $1", [u.id])).rows[0];
    if (!row?.mfa_secret_enc) throw proofError("For your security, show us again that it's you.");
    const attempt = await reserveAttempt(d, res, u.id, now);
    const counter = verifyTotp(base32Decode(decrypt(d.cfg, row.mfa_secret_enc).toString("utf8")), code, now.getTime());
    if (counter === null) await wrongCode(d, res, u.id, u.email, attempt, now, "wrong");
    const fresh = await d.db.query("UPDATE users SET totp_last_counter = $2 WHERE id = $1 AND mfa_secret_enc = $3 AND (totp_last_counter IS NULL OR totp_last_counter < $2) RETURNING id", [u.id, counter, row.mfa_secret_enc]);
    if (!fresh.rows.length) await wrongCode(d, res, u.id, u.email, attempt, now, "replayed");
    await clearHits(d.db, failBucket(u.id));
    return given;
  }

  if (given === "passkey") {
    const failed = new HttpError(403, "That passkey didn't work here. Please try again.", undefined, undefined, "proof_failed");
    const late = new HttpError(403, "That took too long, or that check was already used. Please use your passkey again.", undefined, undefined, "proof_failed");
    try {
      const a = await readAssertion(d, p.passkey as Record<string, unknown>, "proof", u.id, { failed, late });
      const row = (await d.db.query<{ public_key: string; sign_count: string | number }>(
        "SELECT public_key, sign_count FROM passkey_credentials WHERE credential_id = $1 AND user_id = $2", [a.credentialId, u.id])).rows[0];
      if (!row || !signatureOk(a, row)) throw failed;
      await d.db.query("UPDATE passkey_credentials SET sign_count = $1, last_used_at = $2 WHERE credential_id = $3", [a.auth.signCount, now, a.credentialId]);
    } catch (e) {
      await audit(d.db, { action: "proof.failed", actor: null, subject: u.id, detail: { method: "passkey" }, at: now });
      throw e;
    }
    return given;
  }

  const password = str(p.password);
  if (!password) throw proofError("Enter your password.", "password");
  const row = (await d.db.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [u.id])).rows[0];
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    // The same lockout as sign-in and change password: the fifth wrong one signs every device out.
    if (await recordFailure(d, u.id, now)) {
      await d.db.query("DELETE FROM sessions WHERE user_id = $1", [u.id]);
      clearCookie(res, d.cfg);
      throw new HttpError(429, "Too many attempts. For your security we signed you out. Try again in 15 minutes.");
    }
    throw new HttpError(403, "That isn't your password.", "password", undefined, "proof_failed");
  }
  return given;
}
