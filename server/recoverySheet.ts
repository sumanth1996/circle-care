// Sprint 69: the recovery sheet, one printed key that gets someone back into a locked account without email.
//
// Signed in (/api/me/recovery-sheet, CC-695, CC-699, CC-700):
//   GET    /             the sheet's date and wait, a waiting recovery, a stopped one to show, and the undo window
//   POST   /             { waitDays: 7 | 3, proof } → { key } shown once; the old sheet stops working
//   DELETE /             the sheet stops working
//   POST   /stop         stops a waiting recovery and the sheet that started it
//   POST   /seen         the notice about a stopped recovery has been read
//
// Locked out (/api/auth/recovery-sheet, CC-697, CC-698):
//   POST /start          { email, key, code? } → with the app's code, a ticket at once; with the sheet alone, the wait
//                        starts (or its state), and once it's over, a ticket
//   POST /finish         { token, password } → the new password, and a session
//   POST /email          { email, key } → during the wait, a link to the confirmed address. The sheet and that link are two
//                        separate proofs, so together they skip the wait (Sprint 70, CC-705)
//
// Undoing (/api/auth/recovery-sheet, CC-700), for 30 days after a sheet-only recovery:
//   POST /undo/check     { email, password, code } from before the recovery → a ticket (an old passkey gets one at sign-in)
//   POST /undo/finish    { token, password } → the old sign-in is back, everything added since is gone
//
// Why a wait: a sheet in a drawer can be found, and the people most likely to find it are in the home. The wait gives
// the owner time, any full sign-in stops it (startSession in auth.ts), and the undo is there for an owner who missed it.
// The wait's length is the one stored with the sheet. Nothing in a request can change it, so whoever holds only the
// sheet can't shorten it; choosing another one means making a new sheet, signed in and with fresh proof.
// Wrong email, key and code all get the same answer, and tries are counted per email typed and per address.

import { Router } from "express";
import { normEmail, passwordRules, type Role } from "../src/lib/validation";
import { audit } from "./audit";
import { requireUser, startSession, type Deps } from "./auth";
import { decrypt, dummyHash, hashPassword, randomToken, sha256, verifyPassword } from "./crypto";
import type { Queryable } from "./db";
import { HttpError, route, str } from "./http";
import { emailIsConfirmed, maySend, newEmailLink, SHEET_LINK_MINUTES, takeEmailLink } from "./emailLinks"; // Sprint 70
import { deliver, emailTime, messages } from "./mailer";
import { passwordWaitView, seenPasswordWait, stopPasswordWait } from "./passwordWait"; // Sprint 70, CC-705
import { failBucket, MFA_REQUIRED, REAUTH_MINUTES } from "./mfa";
import { cancelOpenRecovery } from "./mfaRecovery";
import { signatureOk, type Assertion } from "./passkeys";
import { proofWays, requireProof } from "./proof";
import { bucket, clearHits, hit, limit, retryAfterSeconds } from "./ratelimit";
import { base32Decode, hashSheetKey, looksLikeSheetKey, newSheetKey, normaliseRecoveryCode, verifyTotp } from "./totp";

export const WAIT_CHOICES = [7, 3] as const;
export const DEFAULT_WAIT_DAYS = 7;
export const UNDO_DAYS = 30;
/** A wait that ended and was never finished closes after this long, so it can't lie open for good. */
export const FINISH_WITHIN_DAYS = 30;
const DAY = 24 * 3600_000;
const TICKET_MINUTES = 10;
const TRY_MINUTES = 15;
const TRIES = 10;
/** Wrong codes beside a right key: whoever tries them holds the sheet, so far fewer are allowed. */
const CODE_TRIES_PER_DAY = 10;
const UNDO_TRIES = 5;

type TicketPurpose = "sheet_code" | "sheet_wait" | "undo";
type OpenRecovery = { id: string; wait_days: number; started_at: Date; ready_at: Date };

const iso = (x: Date | string) => new Date(x).toISOString();

/* ---------------- Shared pieces ---------------- */

async function openRecovery(q: Queryable, userId: string, now: Date): Promise<OpenRecovery | undefined> {
  return (await q.query<OpenRecovery>(
    `SELECT id, wait_days, started_at, ready_at FROM sheet_recoveries
      WHERE user_id = $1 AND stopped_at IS NULL AND finished_at IS NULL AND ready_at > $2`,
    [userId, new Date(now.getTime() - FINISH_WITHIN_DAYS * DAY)])).rows[0];
}

const waitView = (r: OpenRecovery, now: Date) => ({ startedAt: iso(r.started_at), readyAt: iso(r.ready_at), waitDays: r.wait_days, ready: new Date(r.ready_at).getTime() <= now.getTime() });

/**
 * CC-699: stops a waiting recovery and the sheet that started it. Every new session calls this (startSession), since
 * someone who can sign in isn't locked out. `quiet` skips the notice, when the owner just did it themselves.
 */
export async function stopSheetRecovery(q: Queryable, userId: string, now: Date, by: "signin" | "signed_in" | "password" | "new_sheet" | "removed" | "sheet_and_code" | "undo", quiet = false): Promise<boolean> {
  const { rows } = await q.query(
    "UPDATE sheet_recoveries SET stopped_at = $2, notice_seen_at = $3 WHERE user_id = $1 AND stopped_at IS NULL AND finished_at IS NULL RETURNING id",
    [userId, now, quiet ? now : null]);
  if (!rows.length) return false;
  await q.query("DELETE FROM recovery_sheets WHERE user_id = $1", [userId]);
  await q.query("DELETE FROM recovery_tickets WHERE user_id = $1", [userId]);
  await audit(q, { action: "sheet.wait_stopped", actor: userId, detail: { by }, at: now });
  return true;
}

async function giveTicket(q: Queryable, userId: string, purpose: TicketPurpose, recoveryId: string | null, now: Date): Promise<string> {
  const token = randomToken(32);
  // One ticket per account at a time.
  await q.query("DELETE FROM recovery_tickets WHERE user_id = $1", [userId]);
  await q.query("INSERT INTO recovery_tickets (token_hash, user_id, purpose, recovery_id, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6)",
    [sha256(token), userId, purpose, recoveryId, now, new Date(now.getTime() + TICKET_MINUTES * 60_000)]);
  return token;
}

type Ticket = { user_id: string; purpose: TicketPurpose; recovery_id: string | null; email: string; role: Role; password_hash: string };
async function readTicket(q: Queryable, token: string, now: Date): Promise<Ticket | undefined> {
  if (!token || token.length > 128) return undefined;
  return (await q.query<Ticket>(
    `SELECT t.user_id, t.purpose, t.recovery_id, u.email, u.role, u.password_hash FROM recovery_tickets t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = $1 AND t.expires_at > $2`, [sha256(token), now])).rows[0];
}
const useTicket = async (q: Queryable, token: string, now: Date) =>
  (await q.query("DELETE FROM recovery_tickets WHERE token_hash = $1 AND expires_at > $2 RETURNING user_id", [sha256(token), now])).rows.length > 0;

const lateTicket = () => new HttpError(400, "That took too long, or this step was already used. Please start again.", undefined, undefined, "recovery_ticket_invalid");

/** Counts a try against the email that was typed, whether or not it has an account, so the limit says nothing either. */
async function countTry(d: Deps, name: string, email: string, max: number, now: Date, setRetry: (seconds: number) => void) {
  const key = bucket(name, email);
  const h = await hit(d.db, key, TRY_MINUTES * 60_000, now);
  if (h.count > max) {
    setRetry(retryAfterSeconds(h, now));
    throw new HttpError(429, `Too many tries. Please wait ${TRY_MINUTES} minutes and try again.`, undefined, undefined, "recovery_limited");
  }
  return key;
}

/** Everything a request could use to get in, cleared before a new way in is set. */
async function endEverything(q: Queryable, userId: string): Promise<number> {
  await q.query("DELETE FROM password_resets WHERE user_id = $1", [userId]);
  await q.query("DELETE FROM mfa_challenges WHERE user_id = $1", [userId]);
  await q.query("DELETE FROM recovery_tickets WHERE user_id = $1", [userId]);
  await q.query("DELETE FROM recovery_sheets WHERE user_id = $1", [userId]);
  return (await q.query("DELETE FROM sessions WHERE user_id = $1 RETURNING token_hash", [userId])).rows.length;
}

/* ---------------- Undo (CC-700) ---------------- */

type Undoable = { id: string; user_id: string; finished_at: Date; undo_until: Date; old_password_hash: string | null; old_mfa_secret_enc: string | null; old_totp_counter: string | number | null };
const UNDOABLE = "r.finished_at IS NOT NULL AND r.undone_at IS NULL AND r.undo_until > $2";

/** The latest finished recovery whose undo is still open, shown on the recovered account. */
async function undoView(q: Queryable, userId: string, now: Date) {
  const r = (await q.query<{ finished_at: Date; undo_until: Date }>(`SELECT r.finished_at, r.undo_until FROM sheet_recoveries r WHERE r.user_id = $1 AND ${UNDOABLE} ORDER BY r.finished_at DESC LIMIT 1`, [userId, now])).rows[0];
  return r ? { recoveredAt: iso(r.finished_at), until: iso(r.undo_until) } : null;
}

const recoveredView = (token: string, r: { finished_at: Date; undo_until: Date }) => ({ token, recoveredAt: iso(r.finished_at), until: iso(r.undo_until) });

/** An old passkey at sign-in: no session, but a ticket to undo, and only if its own signature is right. */
export async function undoWithPasskey(d: Deps, a: Assertion) {
  const now = d.now();
  const { rows } = await d.db.query<Undoable & { public_key: string; sign_count: string | number }>(
    `SELECT r.id, r.user_id, r.finished_at, r.undo_until, p.public_key, p.sign_count
       FROM recovery_undo_passkeys p JOIN sheet_recoveries r ON r.id = p.recovery_id WHERE p.credential_id = $1 AND ${UNDOABLE} ORDER BY r.finished_at LIMIT 1`, [a.credentialId, now]);
  const r = rows[0];
  if (!r || !signatureOk(a, r)) return null;
  return d.db.tx(async (q) => {
    await q.query("UPDATE recovery_undo_passkeys SET sign_count = $2 WHERE credential_id = $1", [a.credentialId, a.auth.signCount]);
    return recoveredView(await giveTicket(q, r.user_id, "undo", r.id, now), r);
  });
}

/** Deletes the old sign-in kept with a recovery: it was undone, replaced by an earlier undo, or its 30 days are over. */
async function forgetOld(q: Queryable, where: string, params: unknown[]) {
  await q.query(`DELETE FROM recovery_undo_passkeys WHERE recovery_id IN (SELECT id FROM sheet_recoveries WHERE ${where})`, params);
  await q.query(`UPDATE sheet_recoveries SET undo_until = NULL, old_password_hash = NULL, old_mfa_secret_enc = NULL, old_mfa_enabled_at = NULL, old_totp_counter = NULL WHERE ${where}`, params);
}

/** The daily clean-up's part (server/cleanup.ts): expired tickets, and recoveries 30 days after they ended or could have been finished. */
export async function cleanupRecoveries(q: Queryable, now: Date): Promise<{ tickets: number; recoveries: number }> {
  const tickets = (await q.query("DELETE FROM recovery_tickets WHERE expires_at <= $1 RETURNING token_hash", [now])).rows.length;
  // The passkeys kept for an undo go with their row.
  const recoveries = (await q.query(
    `DELETE FROM sheet_recoveries WHERE stopped_at <= $1 OR (finished_at <= $1 AND (undo_until IS NULL OR undo_until <= $2))
        OR (finished_at IS NULL AND stopped_at IS NULL AND ready_at <= $1) RETURNING id`,
    [new Date(now.getTime() - UNDO_DAYS * DAY), now])).rows.length;
  return { tickets, recoveries };
}

/* ---------------- Signed in ---------------- */

export function recoverySheetAccountRouter(d: Deps): Router {
  const r = Router();
  const makeLimit = limit(d, { name: "recovery-sheet", by: "user", windowMs: 3600_000, max: 20, auditOnExceed: true, message: "Too many tries. Please wait a while and try again." });

  r.get("/", requireUser, route(async (req, res) => {
    const u = req.user!;
    const now = d.now();
    const sheet = (await d.db.query<{ created_at: Date; wait_days: number }>("SELECT created_at, wait_days FROM recovery_sheets WHERE user_id = $1", [u.id])).rows[0];
    const open = await openRecovery(d.db, u.id, now);
    const stopped = (await d.db.query<{ started_at: Date; stopped_at: Date }>(
      "SELECT started_at, stopped_at FROM sheet_recoveries WHERE user_id = $1 AND stopped_at IS NOT NULL AND notice_seen_at IS NULL ORDER BY stopped_at DESC LIMIT 1", [u.id])).rows[0];
    const proof = await proofWays(d.db, u);
    res.json({
      sheet: sheet ? { madeAt: iso(sheet.created_at), waitDays: sheet.wait_days } : null,
      waiting: open ? waitView(open, now) : null,
      stopped: stopped ? { startedAt: iso(stopped.started_at), stoppedAt: iso(stopped.stopped_at) } : null,
      undo: await undoView(d.db, u.id, now),
      proof,
      // Sprint 70, CC-705: a new password waiting after an emailed link, shown by the same notice.
      reset: await passwordWaitView(d.db, u.id, now),
      // Only a second step or a passkey can undo a recovery, so an account with neither is told so (AC5).
      canUndo: proof[0] !== "password",
      justProved: justProved(u.provenAt, now),
    });
  }));

  r.post("/", requireUser, makeLimit, route(async (req, res) => {
    const u = req.user!;
    const now = d.now();
    const waitDays = req.body?.waitDays;
    if (!WAIT_CHOICES.includes(waitDays)) throw new HttpError(400, "Choose 7 days or 3 days.", "waitDays");
    const method = justProved(u.provenAt, now) ? "code" : await requireProof(d, req, res);
    const key = newSheetKey();
    const replaced = await d.db.tx(async (q) => {
      await q.query("UPDATE sessions SET proven_at = NULL WHERE user_id = $1", [u.id]);
      await stopSheetRecovery(q, u.id, now, "new_sheet", true);
      const old = (await q.query("DELETE FROM recovery_sheets WHERE user_id = $1 RETURNING user_id", [u.id])).rows.length > 0;
      await q.query("DELETE FROM recovery_tickets WHERE user_id = $1", [u.id]);
      await q.query("INSERT INTO recovery_sheets (user_id, key_hash, wait_days, created_at) VALUES ($1, $2, $3, $4)", [u.id, hashSheetKey(d.cfg.hmacKey, key), waitDays, now]);
      await audit(q, { action: old ? "sheet.replaced" : "sheet.made", actor: u.id, detail: { waitDays, method }, at: now });
      return old;
    });
    d.defer(() => deliver(d.db, d.mailer, messages.sheetMade(u.email, u.id, waitDays), now)); // Sprint 70
    // The only time the key leaves the server.
    res.status(201).json({ key, sheet: { madeAt: now.toISOString(), waitDays }, replaced });
  }));

  r.delete("/", requireUser, route(async (req, res) => {
    const u = req.user!;
    const now = d.now();
    await d.db.tx(async (q) => {
      if (await stopSheetRecovery(q, u.id, now, "removed", true)) return;
      const gone = (await q.query("DELETE FROM recovery_sheets WHERE user_id = $1 RETURNING user_id", [u.id])).rows.length;
      await q.query("DELETE FROM recovery_tickets WHERE user_id = $1", [u.id]);
      if (gone) await audit(q, { action: "sheet.removed", actor: u.id, at: now });
    });
    res.json({ ok: true });
  }));

  r.post("/stop", requireUser, route(async (req, res) => {
    const u = req.user!;
    const now = d.now();
    const stopped = await d.db.tx(async (q) => {
      const sheet = await stopSheetRecovery(q, u.id, now, "signed_in");
      return (await stopPasswordWait(q, u.id, now, "signed_in")) || sheet;
    });
    res.json({ ok: true, stopped });
  }));

  r.post("/seen", requireUser, route(async (req, res) => {
    await d.db.query("UPDATE sheet_recoveries SET notice_seen_at = $2 WHERE user_id = $1 AND stopped_at IS NOT NULL AND notice_seen_at IS NULL", [req.user!.id, d.now()]);
    await seenPasswordWait(d.db, req.user!.id, d.now());
    res.json({ ok: true });
  }));

  return r;
}

/** Two-step sign-in was turned on in this session just now, with a code: the sheet offered next asks for no second one (CC-696). */
const justProved = (provenAt: Date | undefined, now: Date) => !!provenAt && now.getTime() - provenAt.getTime() <= REAUTH_MINUTES * 60_000;

/* ---------------- Locked out ---------------- */

export function recoverySheetRouter(d: Deps): Router {
  const r = Router();
  const ipLimit = limit(d, { name: "sheet-recovery", by: "ip", windowMs: 600_000, max: 20 });

  r.post("/start", ipLimit, route(async (req, res) => {
    const now = d.now();
    const email = normEmail(str(req.body?.email)).value;
    const key = str(req.body?.key);
    const code = str(req.body?.code).trim();
    const link = str(req.body?.link);
    if (!email) throw new HttpError(400, "Enter the email you sign in with", "email");
    if (!key) throw new HttpError(400, "Enter the key from your sheet", "key");
    const noMatch = new HttpError(401, "That didn't match. Check the email and the key, and the code if you entered one.", undefined, undefined, "sheet_no_match");
    const tries = await countTry(d, "sheet-try", email, TRIES, now, (s) => res.setHeader("Retry-After", String(s)));
    if (!looksLikeSheetKey(key)) throw noMatch;
    const u = (await d.db.query<{ user_id: string; wait_days: number; mfa_secret_enc: string | null }>(
      "SELECT s.user_id, s.wait_days, u.mfa_secret_enc FROM recovery_sheets s JOIN users u ON u.id = s.user_id WHERE s.key_hash = $1 AND u.email = $2",
      [hashSheetKey(d.cfg.hmacKey, key), email])).rows[0];
    if (!u) throw noMatch;

    // CC-697 AC2: a recovery code may sit in the same drawer as the sheet, so it never skips the wait. It isn't checked
    // or used up, and the page says why the wait still applies.
    const savedCode = !!code && !/^[\d\s]+$/.test(code) && normaliseRecoveryCode(code).length === 10;
    if (code && !savedCode) {
      const codeKey = bucket("sheet-code", u.user_id);
      const h = await hit(d.db, codeKey, DAY, now);
      const counter = u.mfa_secret_enc && h.count <= CODE_TRIES_PER_DAY ? verifyTotp(base32Decode(decrypt(d.cfg, u.mfa_secret_enc).toString("utf8")), code, now.getTime()) : null;
      if (counter === null) {
        await audit(d.db, { action: "sheet.code_wrong", actor: null, subject: u.user_id, detail: { attempt: h.count }, at: now });
        throw noMatch;
      }
      const token = await d.db.tx(async (q) => {
        // No replay, as at sign-in.
        const fresh = await q.query("UPDATE users SET totp_last_counter = $2 WHERE id = $1 AND (totp_last_counter IS NULL OR totp_last_counter < $2) RETURNING id", [u.user_id, counter]);
        return fresh.rows.length ? giveTicket(q, u.user_id, "sheet_code", null, now) : null;
      });
      if (!token) throw noMatch;
      await clearHits(d.db, codeKey);
      await clearHits(d.db, tries);
      res.json({ next: "password", token, alone: false });
      return;
    }

    let begun = false;
    const state = await d.db.tx(async (q) => {
      // One that was ready and never finished in 30 days is over; this ask starts a new wait.
      await q.query("DELETE FROM sheet_recoveries WHERE user_id = $1 AND stopped_at IS NULL AND finished_at IS NULL AND ready_at <= $2", [u.user_id, new Date(now.getTime() - FINISH_WITHIN_DAYS * DAY)]);
      // Asking again never restarts or shortens a wait (AC4). Two asks at once make one row (the open index).
      const made = await q.query(
        `INSERT INTO sheet_recoveries (user_id, wait_days, started_at, ready_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) WHERE stopped_at IS NULL AND finished_at IS NULL DO NOTHING RETURNING id`,
        [u.user_id, u.wait_days, now, new Date(now.getTime() + u.wait_days * d.cfg.sheetDayMs)]);
      begun = made.rows.length > 0;
      if (begun) await audit(q, { action: "sheet.wait_started", actor: null, subject: u.user_id, detail: { waitDays: u.wait_days }, at: now });
      // Sprint 70, CC-705 AC4: the sheet and a link from the confirmed address are two separate proofs, so there's no wait.
      if (link) {
        if (!(await takeEmailLink(q, link, "sheet", u.user_id, now))) throw new HttpError(400, "That link has expired or was already used. Your wait goes on as before, and you can ask for a new link.", undefined, undefined, "recovery_link_invalid");
        await q.query("UPDATE sheet_recoveries SET ready_at = LEAST(ready_at, $2) WHERE user_id = $1 AND stopped_at IS NULL AND finished_at IS NULL", [u.user_id, now]);
        await audit(q, { action: "sheet.wait_skipped", actor: null, subject: u.user_id, at: now });
        begun = false;
      }
      const open = (await openRecovery(q, u.user_id, now))!;
      const view = waitView(open, now);
      return { view, token: view.ready ? await giveTicket(q, u.user_id, "sheet_wait", open.id, now) : null };
    });
    await clearHits(d.db, tries);
    if (state.token) { res.json({ next: "password", token: state.token, alone: true }); return; }
    if (begun) d.defer(() => deliver(d.db, d.mailer, messages.sheetWait(email, u.user_id, emailTime(new Date(state.view.readyAt))), now)); // Sprint 70
    res.json({ next: "wait", waiting: state.view, ...(savedCode ? { savedCode: true } : {}), ...(await canEmail(u.user_id) ? { canEmail: true } : {}) });
  }));

  /** Sprint 70: whether a link can go to this account's address. Asked only once the sheet's key was right. */
  const canEmail = async (userId: string) => d.mailer.delivers && (!d.mailer.confirmedOnly || (await emailIsConfirmed(d.db, userId)));

  r.post("/email", ipLimit, route(async (req, res) => {
    const now = d.now();
    const email = normEmail(str(req.body?.email)).value ?? "";
    const key = str(req.body?.key);
    const noMatch = new HttpError(401, "That didn't match. Check the email and the key, and the code if you entered one.", undefined, undefined, "sheet_no_match");
    const tries = await countTry(d, "sheet-try", email, TRIES, now, (s) => res.setHeader("Retry-After", String(s)));
    const u = !looksLikeSheetKey(key) ? undefined : (await d.db.query<{ user_id: string }>(
      "SELECT s.user_id FROM recovery_sheets s JOIN users u ON u.id = s.user_id WHERE s.key_hash = $1 AND u.email = $2", [hashSheetKey(d.cfg.hmacKey, key), email])).rows[0];
    if (!u) throw noMatch;
    await clearHits(d.db, tries);
    if (!(await openRecovery(d.db, u.user_id, now))) throw lateTicket();
    if (!(await canEmail(u.user_id))) throw new HttpError(409, "We can't send a link to this account's email. Your wait goes on as before.", undefined, undefined, "email_off");
    if (!(await maySend(d, "sheet-email", email, now))) throw new HttpError(429, "We've sent a few links already. Please wait a while and try again.");
    const token = await d.db.tx((q) => newEmailLink(q, u.user_id, "sheet", email, now));
    d.defer(() => deliver(d.db, d.mailer, messages.sheetLink(email, `${d.cfg.publicUrl}/#/app/recover-with-sheet?link=${encodeURIComponent(token)}`, u.user_id, SHEET_LINK_MINUTES), now));
    res.json({ ok: true });
  }));

  r.post("/finish", ipLimit, route(async (req, res) => {
    const now = d.now();
    const token = str(req.body?.token);
    const password = str(req.body?.password);
    const t = await readTicket(d.db, token, now);
    if (!t || t.purpose === "undo") throw lateTicket();
    const failed = passwordRules(password, t.email).find((x) => !x.ok);
    if (failed) throw new HttpError(400, failed.label, "password");
    const hash = await hashPassword(password);
    const alone = t.purpose === "sheet_wait";
    let undoUntil: Date | null = null;
    const out = await d.db.tx(async (q) => {
      if (!(await useTicket(q, token, now))) throw lateTicket();
      // The sheet may have been replaced or removed since the key was typed.
      if (!(await q.query("SELECT 1 FROM recovery_sheets WHERE user_id = $1", [t.user_id])).rows.length) throw lateTicket();
      if (alone) {
        const old = (await q.query<{ password_hash: string; mfa_secret_enc: string | null; mfa_enabled_at: Date | null; totp_last_counter: string | null }>(
          "SELECT password_hash, mfa_secret_enc, mfa_enabled_at, totp_last_counter FROM users WHERE id = $1", [t.user_id])).rows[0];
        const passkeys = (await q.query("SELECT 1 FROM passkey_credentials WHERE user_id = $1 LIMIT 1", [t.user_id])).rows.length > 0;
        const twoStep = !!old.mfa_secret_enc;
        // Nothing is kept for an account that couldn't undo anyway: the old password alone must never do it (CC-700 AC3).
        undoUntil = twoStep || passkeys ? new Date(now.getTime() + UNDO_DAYS * DAY) : null;
        // Single use, and only if the wait is over and nobody stopped it in the meantime.
        const done = await q.query(
          `UPDATE sheet_recoveries SET finished_at = $2, undo_until = $3, old_password_hash = $4, old_mfa_secret_enc = $5, old_mfa_enabled_at = $6, old_totp_counter = $7
            WHERE id = $1 AND stopped_at IS NULL AND finished_at IS NULL AND ready_at <= $2 RETURNING id`,
          [t.recovery_id, now, undoUntil, twoStep ? old.password_hash : null, twoStep ? old.mfa_secret_enc : null, twoStep ? old.mfa_enabled_at : null, twoStep ? old.totp_last_counter : null]);
        if (!done.rows.length) throw lateTicket();
        if (undoUntil) {
          await q.query(
            `INSERT INTO recovery_undo_passkeys (recovery_id, credential_id, public_key, alg, sign_count, label, created_at, last_used_at)
             SELECT $1::uuid, credential_id, public_key, alg, sign_count, label, created_at, last_used_at FROM passkey_credentials WHERE user_id = $2`, [t.recovery_id, t.user_id]);
        }
        await q.query(
          `UPDATE users SET mfa_secret_enc = NULL, mfa_pending_secret_enc = NULL, mfa_pending_at = NULL, mfa_enabled_at = NULL, totp_last_counter = NULL WHERE id = $1`, [t.user_id]);
        await q.query("DELETE FROM mfa_recovery_codes WHERE user_id = $1", [t.user_id]);
        await q.query("DELETE FROM passkey_credentials WHERE user_id = $1", [t.user_id]);
      } else {
        await stopSheetRecovery(q, t.user_id, now, "sheet_and_code", true);
      }
      await q.query("UPDATE users SET password_hash = $2, failed_attempts = 0, first_failed_at = NULL, locked_until = NULL, updated_at = $3 WHERE id = $1", [t.user_id, hash, now]);
      const n = await endEverything(q, t.user_id);
      await cancelOpenRecovery(q, t.user_id, now, "password");
      await audit(q, { action: alone ? "sheet.recovered" : "sheet.password_set", actor: t.user_id, detail: { sessionsEnded: n }, at: now });
      await startSession(d, q, res, t.user_id, req.get("user-agent"));
      return n;
    });
    await clearHits(d.db, failBucket(t.user_id));
    const until = undoUntil as Date | null; // set inside the transaction
    d.defer(() => deliver(d.db, d.mailer, alone ? messages.sheetRecovered(t.email, t.user_id, `${d.cfg.publicUrl}/#/app/undo-recovery`, until && emailTime(until)) : messages.passwordChanged(t.email, t.user_id, "reset"), now)); // Sprint 70
    res.json({ user: { id: t.user_id, role: t.role }, sessionsEnded: out, mustSetUp: alone && MFA_REQUIRED.includes(t.role) });
  }));

  /* ---------- Undo a recovery I didn't ask for (CC-700) ---------- */

  r.post("/undo/check", ipLimit, route(async (req, res) => {
    const now = d.now();
    const email = normEmail(str(req.body?.email)).value;
    const password = str(req.body?.password);
    const code = str(req.body?.code);
    if (!email) throw new HttpError(400, "Enter the email you sign in with", "email");
    if (!password) throw new HttpError(400, "Enter the password you used before", "password");
    if (!code) throw new HttpError(400, "Enter the 6-digit code from your authenticator app", "code");
    // One answer for every miss, so an old password alone never learns that there is something to undo (AC3).
    const noMatch = new HttpError(401, "That didn't match a recovery we can undo. Check the email, the password you used before and the code.", undefined, undefined, "undo_no_match");
    const tries = await countTry(d, "undo-try", email, UNDO_TRIES, now, (s) => res.setHeader("Retry-After", String(s)));
    const { rows } = await d.db.query<Undoable>(
      `SELECT r.id, r.user_id, r.finished_at, r.undo_until, r.old_password_hash, r.old_mfa_secret_enc, r.old_totp_counter
         FROM sheet_recoveries r JOIN users u ON u.id = r.user_id WHERE u.email = $1 AND ${UNDOABLE} AND r.old_password_hash IS NOT NULL ORDER BY r.finished_at`, [email, now]);
    // Always at least one password check, so the time taken doesn't tell either.
    if (!rows.length) await verifyPassword(password, await dummyHash());
    for (const x of rows) {
      if (!(await verifyPassword(password, x.old_password_hash!))) continue;
      const counter = verifyTotp(base32Decode(decrypt(d.cfg, x.old_mfa_secret_enc!).toString("utf8")), code, now.getTime());
      if (counter === null) continue;
      const token = await d.db.tx(async (q) => {
        const fresh = await q.query("UPDATE sheet_recoveries SET old_totp_counter = $2 WHERE id = $1 AND (old_totp_counter IS NULL OR old_totp_counter < $2) RETURNING id", [x.id, counter]);
        return fresh.rows.length ? giveTicket(q, x.user_id, "undo", x.id, now) : null;
      });
      if (!token) continue;
      await clearHits(d.db, tries);
      res.json({ recovered: recoveredView(token, x) });
      return;
    }
    throw noMatch;
  }));

  r.post("/undo/finish", ipLimit, route(async (req, res) => {
    const now = d.now();
    const token = str(req.body?.token);
    const password = str(req.body?.password);
    const t = await readTicket(d.db, token, now);
    if (!t || t.purpose !== "undo") throw lateTicket();
    const failed = passwordRules(password, t.email).find((x) => !x.ok);
    if (failed) throw new HttpError(400, failed.label, "password");
    const hash = await hashPassword(password);
    const ended = await d.db.tx(async (q) => {
      if (!(await useTicket(q, token, now))) throw lateTicket();
      const old = (await q.query<{ finished_at: Date; old_mfa_secret_enc: string | null; old_mfa_enabled_at: Date | null; old_totp_counter: string | null }>(
        `UPDATE sheet_recoveries r SET undone_at = $2 WHERE r.id = $1 AND ${UNDOABLE} RETURNING finished_at, old_mfa_secret_enc, old_mfa_enabled_at, old_totp_counter`, [t.recovery_id, now])).rows[0];
      if (!old) throw lateTicket();
      await stopSheetRecovery(q, t.user_id, now, "undo", true);
      // Everything added since goes: password, authenticator, recovery codes, passkeys, sheet and sessions.
      const n = await endEverything(q, t.user_id);
      await q.query("DELETE FROM mfa_recovery_codes WHERE user_id = $1", [t.user_id]);
      await q.query("DELETE FROM passkey_credentials WHERE user_id = $1", [t.user_id]);
      await q.query(
        `UPDATE users SET password_hash = $2, mfa_secret_enc = $3, mfa_enabled_at = $4, totp_last_counter = $5, mfa_pending_secret_enc = NULL, mfa_pending_at = NULL,
                          failed_attempts = 0, first_failed_at = NULL, locked_until = NULL, updated_at = $6 WHERE id = $1`,
        [t.user_id, hash, old.old_mfa_secret_enc, old.old_mfa_enabled_at, old.old_totp_counter, now]);
      await q.query(
        `INSERT INTO passkey_credentials (user_id, credential_id, public_key, alg, sign_count, label, created_at, last_used_at)
         SELECT $2::uuid, credential_id, public_key, alg, sign_count, label, created_at, last_used_at FROM recovery_undo_passkeys WHERE recovery_id = $1
         ON CONFLICT (credential_id) DO NOTHING`, [t.recovery_id, t.user_id]);
      await cancelOpenRecovery(q, t.user_id, now, "password");
      // Whoever recovered the account can't undo this: any recovery finished after the one undone loses its own undo.
      await forgetOld(q, "user_id = $1 AND (id = $2 OR finished_at >= $3)", [t.user_id, t.recovery_id, old.finished_at]);
      await audit(q, { action: "sheet.undone", actor: t.user_id, detail: { sessionsEnded: n }, at: now });
      await startSession(d, q, res, t.user_id, req.get("user-agent"));
      return n;
    });
    await clearHits(d.db, failBucket(t.user_id));
    res.json({ user: { id: t.user_id, role: t.role }, sessionsEnded: ended });
  }));

  return r;
}
