// Environment configuration (CC-183, CC-190).
//
// APP_ENV decides how strict the server is. Anything other than "production"
// is a lower environment: only test SSNs, bank accounts and cards are
// accepted there (CC-182), so real sensitive data can never land in it.
// If APP_ENV is missing we assume development — the safe default.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type AppEnv = "development" | "test" | "staging" | "production";

export interface Config {
  env: AppEnv;
  isProd: boolean;
  /** True everywhere except production: only test values are accepted. */
  testData: boolean;
  port: number;
  databaseUrl?: string;
  /** PEM CA certificate for a database provider with its own certificate authority (CC-203). */
  databaseCaCert?: string;
  /** Folder for the embedded development database and generated dev keys. */
  dataDir: string;
  /** Encryption keys by id; `currentKeyId` encrypts, all ids can decrypt (rotation). */
  keys: Record<string, Buffer>;
  currentKeyId: string;
  /** Separate key for SSN fingerprints (duplicate detection without decrypting). */
  hmacKey: Buffer;
  paymentProvider: "simulated" | "stripe";
  stripeSecretKey?: string;
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  /** ACH transfers carry no platform fee. */
  achFeeCents: 0;
  /**
   * How many proxies sit in front of the server (CC-204). Express then takes
   * the client address from that many hops from the right of X-Forwarded-For,
   * so a client-supplied entry further left can't pick a new rate-limit bucket.
   */
  trustProxyHops: number;
  /** Shared rate limits (CC-204). Only the test environment may turn them off (RATE_LIMITS=off is its default). */
  rateLimits: boolean;
  /** Public address of the app, used in emailed links. Never taken from the request's Host header. */
  publicUrl: string;
  /** Sprint 47, CC-380, CC-405: this copy is the public demo (Start over, the role switcher). Off in production unless DEMO_MODE=on. */
  demo?: boolean;
  /**
   * How account emails go out (CC-201). "outbox" keeps them in memory (development,
   * test, staging); "none" means no email provider is configured yet (production
   * until a human connects one), so messages are recorded as undelivered.
   */
  mailer: "outbox" | "none" | "provider";
  /** Sprint 70, CC-704: the email provider, once its key is in the hosting settings. Its presence is what turns email on. */
  email?: { apiKey: string; from: string; url: string };
  /** CC-235: hours between confirming a reset of two-step sign-in by email and being able to finish it. Only the test environment may change it. */
  mfaRecoveryWaitHours: number;
  /** Sprint 69, CC-698: how long one day of a recovery sheet's wait lasts. A real day everywhere; only the test environment may shorten it. */
  sheetDayMs: number;
  /** Non-fatal start-up notes, printed by the server. */
  warnings: string[];
}

export class ConfigError extends Error {}

const ENVS: AppEnv[] = ["development", "test", "staging", "production"];

function key32(name: string, raw: string | undefined): Buffer | undefined {
  if (!raw) return undefined;
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new ConfigError(`${name} must be 32 bytes, base64-encoded (generate one with: openssl rand -base64 32).`);
  return buf;
}

/** Development keys are generated once and kept in .data/ (git-ignored). Test runs get fresh in-memory keys. */
function devKeys(env: AppEnv, dataDir: string): { enc: Buffer; hmac: Buffer } {
  if (env === "test") return { enc: randomBytes(32), hmac: randomBytes(32) };
  const file = join(dataDir, "dev-keys.json");
  if (existsSync(file)) {
    const j = JSON.parse(readFileSync(file, "utf8"));
    return { enc: Buffer.from(j.enc, "base64"), hmac: Buffer.from(j.hmac, "base64") };
  }
  mkdirSync(dataDir, { recursive: true });
  const k = { enc: randomBytes(32), hmac: randomBytes(32) };
  writeFileSync(file, JSON.stringify({ note: "Development-only keys. Never used in production.", enc: k.enc.toString("base64"), hmac: k.hmac.toString("base64") }), { mode: 0o600 });
  return k;
}

export function loadConfig(e: NodeJS.ProcessEnv = process.env): Config {
  const rawEnv = (e.APP_ENV || (e.NODE_ENV === "test" ? "test" : "development")).toLowerCase();
  if (!ENVS.includes(rawEnv as AppEnv)) throw new ConfigError(`APP_ENV must be one of ${ENVS.join(", ")}.`);
  const env = rawEnv as AppEnv;
  const isProd = env === "production";
  const dataDir = e.DATA_DIR || join(process.cwd(), ".data");

  let enc = key32("DATA_ENCRYPTION_KEY", e.DATA_ENCRYPTION_KEY);
  let hmac = key32("DATA_HMAC_KEY", e.DATA_HMAC_KEY);
  const problems: string[] = [];

  if (isProd) {
    if (!enc) problems.push("DATA_ENCRYPTION_KEY is required in production (32 bytes, base64, from your key manager).");
    if (!hmac) problems.push("DATA_HMAC_KEY is required in production (32 bytes, base64, different from the encryption key).");
    if (enc && hmac && enc.equals(hmac)) problems.push("DATA_HMAC_KEY must be different from DATA_ENCRYPTION_KEY.");
    if (!e.DATABASE_URL) problems.push("DATABASE_URL is required in production; the embedded database is for development only.");
    if (e.PAYMENT_PROVIDER !== "stripe") problems.push('PAYMENT_PROVIDER must be "stripe" in production; the simulated vault is never available there.');
    if (e.PAYMENT_PROVIDER === "stripe" && !/^sk_live_/.test(e.STRIPE_SECRET_KEY ?? "")) problems.push("STRIPE_SECRET_KEY (a live secret key) is required in production.");
  } else if (env === "staging" && (!enc || !hmac || !e.DATABASE_URL)) {
    // Staging keeps data across restarts (e.g. Replit PostgreSQL), so its keys and database must be real too.
    if (!enc || !hmac) problems.push("DATA_ENCRYPTION_KEY and DATA_HMAC_KEY are required in staging (add them as secrets; generate each with: openssl rand -base64 32).");
    if (!e.DATABASE_URL) problems.push("DATABASE_URL is required in staging (create a PostgreSQL database; the embedded one is lost on every restart).");
  }
  const hopsRaw = e.TRUST_PROXY_HOPS ?? "1";
  const trustProxyHops = Number(hopsRaw);
  if (!/^\d+$/.test(hopsRaw.trim()) || trustProxyHops > 5) problems.push("TRUST_PROXY_HOPS must be a whole number from 0 to 5: the number of proxies in front of the server (1 on Replit).");
  const rl = (e.RATE_LIMITS ?? "").toLowerCase();
  if (rl && rl !== "on" && rl !== "off") problems.push('RATE_LIMITS must be "on" or "off".');
  if (rl === "off" && env !== "test") problems.push("RATE_LIMITS=off is only allowed in the test environment.");
  const publicUrl = (e.PUBLIC_URL || `http://localhost:${Number(e.PORT) || 5000}`).replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+$/.test(publicUrl)) problems.push("PUBLIC_URL must be the app's origin, e.g. https://care.example.com (no path).");
  else if ((isProd || env === "staging") && e.PUBLIC_URL && !publicUrl.startsWith("https://")) problems.push("PUBLIC_URL must use https in staging and production.");
  const waitRaw = e.MFA_RECOVERY_WAIT_HOURS;
  if (waitRaw !== undefined && waitRaw !== "") {
    if (env !== "test") problems.push("MFA_RECOVERY_WAIT_HOURS can only be changed in the test environment; everywhere else the wait is 72 hours.");
    else if (!/^\d+(\.\d+)?$/.test(waitRaw.trim())) problems.push("MFA_RECOVERY_WAIT_HOURS must be a number of hours.");
  }
  const sheetDay = e.SHEET_DAY_SECONDS;
  if (sheetDay !== undefined && sheetDay !== "") {
    if (env !== "test") problems.push("SHEET_DAY_SECONDS can only be changed in the test environment; everywhere else a recovery sheet waits full days.");
    else if (!/^\d+$/.test(sheetDay.trim())) problems.push("SHEET_DAY_SECONDS must be a whole number of seconds.");
  }
  // Sprint 70, CC-704: account email. A key that looks wrong leaves email off instead of stopping the server, so a slip
  // while pasting it can't take the site down.
  const warnings: string[] = [];
  const emailUrl = (e.EMAIL_API_URL ?? "").trim();
  if (emailUrl && env !== "test") problems.push("EMAIL_API_URL can only be set in the test environment; everywhere else email goes to the provider.");
  const emailKey = (e.EMAIL_API_KEY ?? "").trim();
  const emailFrom = (e.EMAIL_FROM ?? "").trim() || `Circle Care <account@${publicUrl.replace(/^https?:\/\//, "").replace(/:\d+$/, "")}>`;
  let email: Config["email"];
  if (emailKey) {
    if (env === "development" || (env === "test" && !emailUrl)) warnings.push("EMAIL_API_KEY is ignored here: development prints emails and tests keep them in memory.");
    else if (!/^re_[A-Za-z0-9_]{8,200}$/.test(emailKey)) warnings.push("EMAIL_API_KEY doesn't look like a Resend key (they start with re_), so email stays off.");
    else if (!/^(?:[^<>\r\n"@]{1,80} <[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/.test(emailFrom)) warnings.push('EMAIL_FROM must look like "Circle Care <account@example.com>", so email stays off.');
    else if (!e.PUBLIC_URL) warnings.push("PUBLIC_URL is not set, so emailed links would go nowhere and email stays off.");
    else email = { apiKey: emailKey, from: emailFrom, url: emailUrl || "https://api.resend.com/emails" };
  }
  const demoRaw = (e.DEMO_MODE ?? "").toLowerCase();
  if (demoRaw && demoRaw !== "on" && demoRaw !== "off") problems.push('DEMO_MODE must be "on" or "off".');
  if (!isProd && /^sk_live_/.test(e.STRIPE_SECRET_KEY ?? "")) {
    problems.push("A live Stripe key can't be used outside production. Use a test key (sk_test_…).");
  }
  if (problems.length) throw new ConfigError(`Circle Care will not start:\n - ${problems.join("\n - ")}`);

  if (!enc || !hmac) {
    const d = devKeys(env, dataDir);
    enc ??= d.enc;
    hmac ??= d.hmac;
  }

  const currentKeyId = e.DATA_ENCRYPTION_KEY_ID || "k1";
  const keys: Record<string, Buffer> = { [currentKeyId]: enc };
  const prev = key32("DATA_ENCRYPTION_KEY_PREVIOUS", e.DATA_ENCRYPTION_KEY_PREVIOUS);
  if (prev) keys[e.DATA_ENCRYPTION_KEY_PREVIOUS_ID || "k0"] = prev;

  if (isProd) {
    // CC-201: connecting an email provider is a human step before launch.
    if (!email) warnings.push("No email provider is configured: password-reset and lockout emails are recorded as undelivered, not sent. Connecting one is a launch task (see README).");
    if (!e.PUBLIC_URL) warnings.push("PUBLIC_URL is not set: emailed links would point at localhost.");
  }

  return {
    env,
    isProd,
    testData: !isProd,
    port: Number(e.PORT) || 5000,
    databaseUrl: e.DATABASE_URL || undefined,
    databaseCaCert: e.DATABASE_CA_CERT || undefined,
    dataDir,
    keys,
    currentKeyId,
    hmacKey: hmac,
    paymentProvider: e.PAYMENT_PROVIDER === "stripe" ? "stripe" : "simulated",
    stripeSecretKey: e.STRIPE_SECRET_KEY,
    sessionIdleMinutes: 30,
    sessionAbsoluteHours: 12,
    achFeeCents: 0,
    trustProxyHops,
    rateLimits: env === "test" ? rl === "on" : true,
    publicUrl,
    demo: demoRaw ? demoRaw === "on" : !isProd,
    mailer: email ? "provider" : isProd ? "none" : "outbox",
    ...(email ? { email } : {}),
    mfaRecoveryWaitHours: env === "test" && waitRaw ? Number(waitRaw) : 72,
    sheetDayMs: env === "test" && sheetDay ? Number(sheetDay) * 1000 : 24 * 3600_000,
    warnings,
  };
}
