// Sprint 70, CC-705: confirming the address an account signs in with, and the emailed link that goes with a recovery sheet.
//
//   GET  /api/auth/email          signed in → the address, whether it's confirmed, and whether to ask about it once
//   POST /api/auth/email/send     signed in → a link to that address (3 an hour, 5 a day)
//   POST /api/auth/email/skip     signed in → don't ask again
//   POST /api/auth/email/confirm  { token } signed in to the same account → the address is confirmed
//
// The link alone isn't enough: it only works signed in to the account it belongs to. If the address was mistyped, the
// stranger who gets the link can't sign in, so they can't make their address the one that resets the account.

import { Router } from "express";
import { audit } from "./audit";
import { requireUser, type Deps } from "./auth";
import { randomToken, sha256 } from "./crypto";
import type { Queryable } from "./db";
import { HttpError, route, str } from "./http";
import { deliver, messages } from "./mailer";
import { bucket, hit, limit } from "./ratelimit";

export const CONFIRM_HOURS = 24;
export const SHEET_LINK_MINUTES = 30;
const SENDS_PER_HOUR = 3, SENDS_PER_DAY = 5;

type Purpose = "confirm" | "sheet";

/** Makes a single-use link token. Only the newest one of its kind works. */
export async function newEmailLink(q: Queryable, userId: string, purpose: Purpose, email: string, now: Date): Promise<string> {
  const token = randomToken(32);
  const ms = purpose === "confirm" ? CONFIRM_HOURS * 3600_000 : SHEET_LINK_MINUTES * 60_000;
  await q.query("DELETE FROM email_links WHERE user_id = $1 AND purpose = $2", [userId, purpose]);
  await q.query("INSERT INTO email_links (token_hash, user_id, purpose, email, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6)",
    [sha256(token), userId, purpose, email, now, new Date(now.getTime() + ms)]);
  return token;
}

/** Uses up a link: true only for this person, this purpose, and the address the account still has. */
export async function takeEmailLink(q: Queryable, token: string, purpose: Purpose, userId: string, now: Date): Promise<boolean> {
  if (!token || token.length > 128) return false;
  return (await q.query(
    `DELETE FROM email_links l USING users u WHERE l.token_hash = $1 AND l.purpose = $2 AND l.user_id = $3 AND u.id = l.user_id AND u.email = l.email AND l.expires_at > $4 RETURNING l.token_hash`,
    [sha256(token), purpose, userId, now])).rows.length > 0;
}

/** Counts one email to an address. False when it has had enough for now, and nothing is sent. */
export async function maySend(d: Deps, name: string, email: string, now: Date): Promise<boolean> {
  const hour = await hit(d.db, bucket(`${name}-hour`, email), 3600_000, now);
  const day = await hit(d.db, bucket(`${name}-day`, email), 24 * 3600_000, now);
  return hour.count <= SENDS_PER_HOUR && day.count <= SENDS_PER_DAY;
}

/** Sends the link that confirms an address. Called at sign-up, and from My account. */
export async function sendConfirmLink(d: Deps, userId: string, email: string, now: Date): Promise<boolean> {
  await d.db.query("UPDATE users SET email_asked_at = COALESCE(email_asked_at, $2) WHERE id = $1", [userId, now]);
  if (!(await maySend(d, "confirm-email", email, now))) return false;
  const token = await d.db.tx((q) => newEmailLink(q, userId, "confirm", email, now));
  await deliver(d.db, d.mailer, messages.confirmEmail(email, `${d.cfg.publicUrl}/#/app/confirm-email?token=${encodeURIComponent(token)}`, userId, CONFIRM_HOURS), now);
  return true;
}

export const emailIsConfirmed = async (q: Queryable, userId: string) =>
  (await q.query("SELECT 1 FROM users WHERE id = $1 AND email_confirmed_at IS NOT NULL", [userId])).rows.length > 0;

export async function cleanupEmailLinks(q: Queryable, now: Date): Promise<number> {
  return (await q.query("DELETE FROM email_links WHERE expires_at <= $1 RETURNING token_hash", [now])).rows.length;
}

export function emailRouter(d: Deps): Router {
  const r = Router();
  const ipLimit = limit(d, { name: "email-confirm", by: "ip", windowMs: 600_000, max: 30 });

  r.get("/", requireUser, route(async (req, res) => {
    const u = (await d.db.query<{ email: string; email_confirmed_at: Date | null; email_asked_at: Date | null }>("SELECT email, email_confirmed_at, email_asked_at FROM users WHERE id = $1", [req.user!.id])).rows[0];
    res.json({
      address: u.email,
      confirmedAt: u.email_confirmed_at ? new Date(u.email_confirmed_at).toISOString() : null,
      // AC2: someone whose account is older than email is asked once, and only while email works.
      ask: d.mailer.delivers && !u.email_confirmed_at && !u.email_asked_at,
      canSend: d.mailer.delivers,
    });
  }));

  r.post("/send", requireUser, ipLimit, route(async (req, res) => {
    const u = req.user!;
    if (!d.mailer.delivers) throw new HttpError(409, "Circle Care can't send email right now. Please try again later.", undefined, undefined, "email_off");
    if (await emailIsConfirmed(d.db, u.id)) { res.json({ ok: true, confirmed: true }); return; }
    if (!(await sendConfirmLink(d, u.id, u.email, d.now()))) throw new HttpError(429, "We've sent a few links already. Please wait a while and try again.");
    res.json({ ok: true, sent: d.mailer.delivers });
  }));

  r.post("/skip", requireUser, route(async (req, res) => {
    await d.db.query("UPDATE users SET email_asked_at = COALESCE(email_asked_at, $2) WHERE id = $1", [req.user!.id, d.now()]);
    res.json({ ok: true });
  }));

  r.post("/confirm", requireUser, ipLimit, route(async (req, res) => {
    const u = req.user!;
    const now = d.now();
    const token = str(req.body?.token);
    const ok = await d.db.tx(async (q) => {
      if (!(await takeEmailLink(q, token, "confirm", u.id, now))) return false;
      await q.query("UPDATE users SET email_confirmed_at = COALESCE(email_confirmed_at, $2) WHERE id = $1", [u.id, now]);
      await audit(q, { action: "email.confirmed", actor: u.id, at: now });
      return true;
    });
    // One answer for an old link and for someone else's: it doesn't say whose it is.
    if (!ok) throw new HttpError(400, "This link has expired, was already used, or belongs to another account. Sign in to the account it was sent for, or ask for a new link in My account.", undefined, undefined, "email_link_invalid");
    res.json({ ok: true, address: u.email });
  }));

  return r;
}
