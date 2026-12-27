// Account email (CC-201), behind a small Mailer interface.
//
// No provider is connected until its key is set (Sprint 70, CC-704): a provider, Resend, sends over its web API once EMAIL_API_KEY is in
// the hosting settings. Railway blocks the usual mail ports on its smaller plans, so it can't be SMTP. Opening the provider's
// account, its DNS records and the key are a human step; the key is never in the code, a log or an error message.
// Account messages hold no care information, only that something happened to the sign-in.
//
//   key set      ApiMailer: messages go to confirmed addresses only (CC-705).
//   development  OutboxMailer that also prints each message to the console,
//                so a developer can open a reset link locally.
//   test/staging OutboxMailer that keeps messages in memory only (tests read it).
//   production   without a key, NoProviderMailer: nothing is sent. The server records that
//                delivery isn't configured (audit event + a log line that never
//                contains the message, the link or the address).

import { randomUUID } from "node:crypto";
import { audit } from "./audit";
import { errorLine } from "./http"; // CC-350
import type { Config } from "./config";
import type { Queryable } from "./db";

export type MailKind = "password_reset" | "password_changed" | "account_locked" | "mfa_locked"
  | "mfa_reset_confirm" | "mfa_reset_started" | "mfa_reset_cancelled" | "mfa_reset_done"
  | "confirm_email" | "password_wait" | "sheet_made" | "sheet_wait" | "sheet_link" | "sheet_recovered"; // Sprint 70

export interface MailMessage {
  kind: MailKind;
  to: string;
  subject: string;
  text: string;
  /** The account the message is about, for the audit trail when it can't be delivered. */
  userId?: string;
}

export interface Mailer {
  /** False when no email provider is configured: send() must not be called. */
  readonly configured: boolean;
  /**
   * Sprint 68, CC-693: true only when messages reach the person who asked. The reset pages promise an emailed link only
   * then (/api/config's emailDelivery), so connecting a provider brings the emailed-link steps back by itself.
   */
  readonly delivers: boolean;
  /** Sprint 70, CC-705: messages go to real inboxes, so an address that isn't confirmed gets only the link that confirms it. */
  readonly confirmedOnly?: boolean;
  send(m: MailMessage): Promise<void>;
}

/**
 * Keeps messages in memory (newest last). Never used in production. Printed to the console, the developer can open the
 * link, so that counts as delivered; kept only in memory (staging), nobody ever sees it.
 */
export class OutboxMailer implements Mailer {
  readonly configured = true;
  readonly messages: MailMessage[] = [];
  constructor(private readonly printToConsole = false, readonly delivers = printToConsole, readonly confirmedOnly = false) {}
  async send(m: MailMessage) {
    this.messages.push(m);
    if (this.messages.length > 500) this.messages.shift();
    // Development only: production never gets this mailer, so tokens never reach a production log.
    if (this.printToConsole) console.log(`[mail:dev] to ${m.to} — ${m.subject}\n${m.text}\n`);
  }
  /** The newest message to an address, optionally of one kind (tests). */
  last(to: string, kind?: MailKind) {
    return [...this.messages].reverse().find((m) => m.to === to && (!kind || m.kind === kind));
  }
}

/** Production until a provider is connected. */
export class NoProviderMailer implements Mailer {
  readonly configured = false;
  readonly delivers = false;
  async send(): Promise<void> { throw new Error("No email provider is configured"); }
}

/** A send that failed. `ours` means the provider refused this one message; otherwise email as a whole isn't working. */
export class MailError extends Error {
  constructor(readonly status: number, readonly ours: boolean) { super(status ? `the email provider answered ${status}` : "the email provider couldn't be reached"); }
}

/** The provider's own test inbox. It accepts mail and reaches nobody, so checking the connection never emails a person. */
export const TEST_INBOX = "delivered@resend.dev";
export const RECHECK_MS = 10 * 60_000;

/**
 * Sprint 70, CC-704: sends over Resend's web API. `delivers` starts false and turns true once a message has been accepted,
 * so a key added before the domain is verified promises nobody a link. A failure that isn't about one message turns it
 * off again, and watch() keeps trying the test inbox until it works.
 */
export class ApiMailer implements Mailer {
  readonly configured = true;
  readonly confirmedOnly = true;
  private up = false;
  private timer?: ReturnType<typeof setInterval>;
  constructor(private readonly o: { apiKey: string; from: string; url: string }, private readonly io: { fetch?: typeof fetch; pauseMs?: number; timeoutMs?: number } = {}) {}
  get delivers() { return this.up; }

  async send(m: Pick<MailMessage, "to" | "subject" | "text">): Promise<void> {
    const once = randomUUID(); // the same for both tries, so a slow first one can't send twice
    try {
      try { await this.post(m, once); }
      catch (e) {
        // One more try for a passing problem: too many at once, the provider's own error, or no answer.
        if (!(e instanceof MailError) || !(e.status === 0 || e.status === 429 || e.status >= 500)) throw e;
        await new Promise((r) => setTimeout(r, this.io.pauseMs ?? 1500));
        await this.post(m, once);
      }
      this.up = true;
    } catch (e) {
      if (!(e instanceof MailError && e.ours)) this.up = false;
      throw e;
    }
  }

  private async post(m: Pick<MailMessage, "to" | "subject" | "text">, once: string) {
    let status = 0;
    try {
      const r = await (this.io.fetch ?? fetch)(this.o.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.o.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": once },
        // Plain text only: no pictures, nothing that reports who opened it, and links that show where they go.
        body: JSON.stringify({ from: this.o.from, to: [m.to], subject: m.subject, text: m.text }),
        signal: AbortSignal.timeout(this.io.timeoutMs ?? 10_000),
      });
      status = r.status;
      await r.body?.cancel(); // the answer may repeat the address, so it's never read or logged
    } catch { throw new MailError(status, false); }
    // 400 and 422 are about this message (an address it won't take). The key, the domain and the quota are 401, 403 and 429.
    if (status < 200 || status >= 300) throw new MailError(status, status === 400 || status === 422);
  }

  /** Whether email works now, by a message to the provider's test inbox. */
  async check(): Promise<boolean> {
    try { await this.send({ to: TEST_INBOX, subject: "Circle Care email check", text: "Circle Care checks that its account email works." }); return true; }
    catch (e) { this.up = false; console.warn(`[mail] email isn't working yet: ${e instanceof MailError ? e.message : "unknown"}. The pages say no email is sent until it does.`); return false; }
  }
  /** Checks now, and every 10 minutes while email isn't working, on a timer that never keeps the process alive. */
  watch(): Promise<boolean> {
    this.timer ??= setInterval(() => { if (!this.up) void this.check(); }, RECHECK_MS);
    this.timer.unref?.();
    return this.check();
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = undefined; }
}

export function createMailer(cfg: Config): Mailer {
  if (cfg.email) return new ApiMailer(cfg.email);
  if (cfg.mailer === "none") return new NoProviderMailer();
  return new OutboxMailer(cfg.env === "development");
}

/**
 * Sends a message, or records that it couldn't be sent. Delivery failures are
 * logged by kind only — never the address, link or body.
 */
export async function deliver(q: Queryable, mailer: Mailer, m: MailMessage, now: Date) {
  if (!mailer.configured) {
    await audit(q, { action: "email.undeliverable", actor: null, subject: m.userId ?? null, detail: { kind: m.kind, reason: "no_provider" }, at: now });
    console.warn(`[mail] no email provider is configured; a ${m.kind} message was not sent`);
    return;
  }
  // Sprint 70, CC-705 AC1: an address nobody has confirmed may belong to a stranger, so it gets nothing about the account.
  if (mailer.confirmedOnly && m.kind !== "confirm_email"
    && !(await q.query("SELECT 1 FROM users WHERE id = $1 AND email = $2 AND email_confirmed_at IS NOT NULL", [m.userId ?? null, m.to])).rows.length) {
    await audit(q, { action: "email.undeliverable", actor: null, subject: m.userId ?? null, detail: { kind: m.kind, reason: "not_confirmed" }, at: now });
    return;
  }
  try {
    await mailer.send(m);
  } catch (e) {
    await audit(q, { action: "email.undeliverable", actor: null, subject: m.userId ?? null, detail: { kind: m.kind, reason: "send_failed" }, at: now });
    console.error(`[mail] a ${m.kind} message could not be sent:`, errorLine(e));
  }
}

/** Sprint 68, CC-693: the answer to every reset request while no email goes out. It names no account, so it tells nobody which exist. */
export const NO_EMAIL_REPLY = "Circle Care doesn't send email yet, so no reset link was sent.";

/** Sprint 70, CC-704 AC4: "Sat, Jan 2, 2027, 8:15 PM Pacific time". Every time in an email is Pacific, and says so. */
export function emailTime(d: Date) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d).replace(/\u202f/g, " ") + " Pacific time";
}

/* ---------------- Messages ---------------- */

const SIGNATURE = "\n\n— Circle Care\nYou're receiving this because of activity on your Circle Care account. We'll never ask for your password or a sign-in code by email.";

export const messages = {
  passwordReset: (to: string, link: string, userId: string): MailMessage => ({
    kind: "password_reset", to, userId,
    subject: "Reset your Circle Care password",
    text: `Someone asked to reset the password for this Circle Care account. If it was you, open this link within 30 minutes:\n\n${link}\n\nThe link works once. If you didn't ask, you can ignore this email — your password hasn't changed.${SIGNATURE}`,
  }),
  passwordChanged: (to: string, userId: string, how: "changed" | "reset"): MailMessage => ({
    kind: "password_changed", to, userId,
    subject: "Your Circle Care password was " + how,
    text: `The password for your Circle Care account was just ${how}, and ${how === "reset" ? "every device was" : "your other devices were"} signed out. If this wasn't you, reset your password straight away and contact support.${SIGNATURE}`,
  }),
  accountLocked: (to: string, userId: string, minutes: number): MailMessage => ({
    kind: "account_locked", to, userId,
    subject: "We paused sign-in to your Circle Care account",
    text: `There were 5 sign-in attempts with the wrong password, so we paused sign-in for ${minutes} minutes. Devices that were already signed in stay signed in.\n\nIf this was you, wait ${minutes} minutes and try again, or reset your password. If it wasn't, reset your password once the pause ends.${SIGNATURE}`,
  }),
  mfaLocked: (to: string, userId: string, minutes: number): MailMessage => ({
    kind: "mfa_locked", to, userId,
    subject: "Someone entered wrong sign-in codes for your Circle Care account",
    text: `Your password was entered correctly, but then 5 wrong two-step sign-in codes. We've stopped accepting codes for ${minutes} minutes.\n\nIf this wasn't you, someone may know your password: change it as soon as you can.${SIGNATURE}`,
  }),
  // CC-235: getting back in after losing the authenticator and every recovery code.
  mfaResetConfirm: (to: string, link: string, userId: string, waitHours: number): MailMessage => ({
    kind: "mfa_reset_confirm", to, userId,
    subject: "Confirm resetting two-step sign-in for Circle Care",
    text: `Someone entered your password and said they lost their phone and recovery codes. If it was you, open this link within 30 minutes to start a ${waitHours}-hour wait, after which you can set up two-step sign-in again:\n\n${link}\n\nThe link works once. If it wasn't you, don't open it, and change your password: someone knows it.${SIGNATURE}`,
  }),
  mfaResetStarted: (to: string, userId: string, readyAt: string, cancelLink: string): MailMessage => ({
    kind: "mfa_reset_started", to, userId,
    subject: "Two-step sign-in for Circle Care can be reset after a wait",
    text: `The reset of two-step sign-in was confirmed. From ${readyAt} you can sign in with your password and set it up again on a new phone. Until then, nothing changes.\n\nIf this wasn't you, cancel it now and then change your password:\n\n${cancelLink}\n\nYou can also cancel it from My account on any device where you're still signed in.${SIGNATURE}`,
  }),
  mfaResetCancelled: (to: string, userId: string): MailMessage => ({
    kind: "mfa_reset_cancelled", to, userId,
    subject: "The reset of two-step sign-in was cancelled",
    text: `The waiting reset of two-step sign-in for your Circle Care account was cancelled. Your authenticator app and recovery codes keep working as before.${SIGNATURE}`,
  }),
  mfaResetDone: (to: string, userId: string): MailMessage => ({
    kind: "mfa_reset_done", to, userId,
    subject: "Two-step sign-in was reset for your Circle Care account",
    text: `Two-step sign-in was reset after the waiting period, and every device was signed out. The old authenticator app and recovery codes no longer work. Set up two-step sign-in again the next time you sign in.\n\nIf this wasn't you, reset your password straight away and contact support.${SIGNATURE}`,
  }),
  // Sprint 70, CC-705: the only message an unconfirmed address ever gets. It may reach a stranger, so it names nobody.
  confirmEmail: (to: string, link: string, userId: string, hours: number): MailMessage => ({
    kind: "confirm_email", to, userId,
    subject: "Confirm your email for Circle Care",
    text: `Someone used this address for a Circle Care account. If it was you, open this link within ${hours} hours and sign in to confirm it:\n\n${link}\n\nAfter that, we can email you a link if you ever forget your password.\n\nIf it wasn't you, ignore this email. The link does nothing without the account's password, and we won't write about the account again until the address is confirmed.${SIGNATURE}`,
  }),
  passwordWait: (to: string, userId: string, readyAt: string): MailMessage => ({
    kind: "password_wait", to, userId,
    subject: "A new password for Circle Care starts after a wait",
    text: `A new password was chosen for your Circle Care account with a link we emailed here. It starts working on ${readyAt}. Until then nothing changes and your old password still works.\n\nIf this wasn't you, sign in with your old password or a passkey. That stops it. Then check who else can read this mailbox.${SIGNATURE}`,
  }),
  // Sprint 70: what the recovery sheet does, told to its owner by email too (CC-695 to CC-700).
  sheetMade: (to: string, userId: string, waitDays: number): MailMessage => ({
    kind: "sheet_made", to, userId,
    subject: "A recovery sheet was made for your Circle Care account",
    text: `A new recovery sheet was made, with a ${waitDays}-day wait when it's used on its own. Any earlier sheet no longer works.\n\nIf this wasn't you, sign in, remove the sheet in My account and change your password.${SIGNATURE}`,
  }),
  sheetWait: (to: string, userId: string, readyAt: string): MailMessage => ({
    kind: "sheet_wait", to, userId,
    subject: "Someone used your Circle Care recovery sheet",
    text: `Your recovery sheet was used to ask for a new password. On ${readyAt} whoever has it can choose one. Until then nothing changes.\n\nIf this wasn't you, sign in the way you usually do. That stops it, and the sheet no longer works.${SIGNATURE}`,
  }),
  sheetLink: (to: string, link: string, userId: string, minutes: number): MailMessage => ({
    kind: "sheet_link", to, userId,
    subject: "Your link to use with your recovery sheet",
    text: `Open this link within ${minutes} minutes, with your recovery sheet at hand:\n\n${link}\n\nThe sheet and this link together let you choose a new password without the wait. The link works once, and does nothing without the sheet.\n\nIf you didn't ask for it, someone has your recovery sheet: sign in now. That stops them, and the sheet no longer works.${SIGNATURE}`,
  }),
  sheetRecovered: (to: string, userId: string, undoLink: string, undoUntil: string | null): MailMessage => ({
    kind: "sheet_recovered", to, userId,
    subject: "Your Circle Care account was recovered with your recovery sheet",
    text: `A new password was chosen with your recovery sheet, and every device was signed out. The old password, authenticator app, recovery codes and passkeys no longer work.${undoUntil ? `\n\nIf this wasn't you, you can undo it until ${undoUntil} with the password and authenticator app you used before, or by signing in with a passkey you had before:\n\n${undoLink}` : ""}${SIGNATURE}`,
  }),
};
