// Sprint 70, CC-705: a new password chosen with an emailed link, on an account with no second step.
//
// With two-step sign-in on, a reset link changes the password at once, since a code is still needed to get in. Without
// it, whoever reads the mailbox would walk straight in: a shared tablet with the mail app open is enough. So there the
// new password is kept aside and starts working after the same 72 hours as a reset of two-step sign-in (CC-235). Any
// sign-in stops it (startSession in auth.ts), and so does Stop it on a device that is already signed in.

import { audit } from "./audit";
import type { Queryable } from "./db";

/** A wait that ended and was never used closes after this long. */
const USE_WITHIN_MS = 30 * 24 * 3600_000;

export type PasswordWait = { id: string; password_hash: string; started_at: Date; ready_at: Date };
export const waitTimes = (w: Pick<PasswordWait, "started_at" | "ready_at">, now: Date) => ({ startedAt: new Date(w.started_at).toISOString(), readyAt: new Date(w.ready_at).toISOString(), ready: new Date(w.ready_at).getTime() <= now.getTime() });

export async function openPasswordWait(q: Queryable, userId: string, now: Date): Promise<PasswordWait | undefined> {
  return (await q.query<PasswordWait>(
    "SELECT id, password_hash, started_at, ready_at FROM password_waits WHERE user_id = $1 AND stopped_at IS NULL AND finished_at IS NULL AND ready_at > $2",
    [userId, new Date(now.getTime() - USE_WITHIN_MS)])).rows[0];
}

/** Keeps the new password aside. Choosing another one starts the wait again, so nobody can swap theirs in near its end. */
export async function startPasswordWait(q: Queryable, userId: string, hash: string, now: Date, readyAt: Date) {
  await q.query("DELETE FROM password_waits WHERE user_id = $1 AND stopped_at IS NULL AND finished_at IS NULL", [userId]);
  await q.query("INSERT INTO password_waits (user_id, password_hash, started_at, ready_at) VALUES ($1, $2, $3, $4)", [userId, hash, now, readyAt]);
}

/** Stops a waiting password. `quiet` skips the notice, when the owner just did it themselves. */
export async function stopPasswordWait(q: Queryable, userId: string, now: Date, by: "signin" | "signed_in" | "password", quiet = false): Promise<boolean> {
  const { rows } = await q.query(
    "UPDATE password_waits SET stopped_at = $2, notice_seen_at = $3, password_hash = NULL WHERE user_id = $1 AND stopped_at IS NULL AND finished_at IS NULL RETURNING id",
    [userId, now, quiet ? now : null]);
  if (rows.length) await audit(q, { action: "password.wait_stopped", actor: userId, detail: { by }, at: now });
  return rows.length > 0;
}

/** Marks a wait as used, once, and only when it's over. Returns the new password's hash. */
export async function usePasswordWait(q: Queryable, id: string, now: Date): Promise<string | undefined> {
  const w = (await q.query<{ password_hash: string }>("SELECT password_hash FROM password_waits WHERE id = $1 AND stopped_at IS NULL AND finished_at IS NULL AND ready_at <= $2", [id, now])).rows[0];
  if (!w) return undefined;
  const done = await q.query("UPDATE password_waits SET finished_at = $2, password_hash = NULL WHERE id = $1 AND stopped_at IS NULL AND finished_at IS NULL RETURNING id", [id, now]);
  return done.rows.length ? w.password_hash : undefined;
}

/** What a signed-in device shows: a new password that is waiting, and one that was stopped and not read about yet. */
export async function passwordWaitView(q: Queryable, userId: string, now: Date) {
  const open = await openPasswordWait(q, userId, now);
  const stopped = (await q.query<{ started_at: Date; stopped_at: Date }>(
    "SELECT started_at, stopped_at FROM password_waits WHERE user_id = $1 AND stopped_at IS NOT NULL AND notice_seen_at IS NULL ORDER BY stopped_at DESC LIMIT 1", [userId])).rows[0];
  return {
    waiting: open ? waitTimes(open, now) : null,
    stopped: stopped ? { startedAt: new Date(stopped.started_at).toISOString(), stoppedAt: new Date(stopped.stopped_at).toISOString() } : null,
  };
}

export async function seenPasswordWait(q: Queryable, userId: string, now: Date) {
  await q.query("UPDATE password_waits SET notice_seen_at = $2 WHERE user_id = $1 AND stopped_at IS NOT NULL AND notice_seen_at IS NULL", [userId, now]);
}

/** The daily clean-up's part: waits that ended, were stopped or were used 30 days ago. The password goes with them. */
export async function cleanupPasswordWaits(q: Queryable, now: Date): Promise<number> {
  return (await q.query("DELETE FROM password_waits WHERE stopped_at <= $1 OR finished_at <= $1 OR ready_at <= $1 RETURNING id", [new Date(now.getTime() - USE_WITHIN_MS)])).rows.length;
}
