// The Circle Care API (CC-190). One Express app serves:
//   /api/...    accounts, profiles, payments
//   /vault/v1   the simulated payment vault (never in production)
// plus security headers. index.ts adds static hosting for production.

import express, { type Express } from "express";
import { accountRouter } from "./account";
import { authRouter, sessionMiddleware, type Deps } from "./auth";
import type { Config } from "./config";
import type { Db } from "./db";
import { errorHandler, errorLine, HttpError } from "./http";
import { createMailer, type Mailer } from "./mailer";
import { MFA_REQUIRED, mfaRouter, requireMfaReady } from "./mfa";
import { mfaRecoveryRouter } from "./mfaRecovery";
import { paymentsRouter } from "./payments";
import { TEST_CARDS, TEST_ROUTING } from "../src/lib/validation";
import { vaultRouter } from "./vault";
import { isDemo, previewGuard, sprint47Router } from "./sprint47";
import { sprint49Router } from "./sprint49";
import { sprint50Router } from "./sprint50"; // Sprint 50, CC-465
import { sprint51Router } from "./sprint51"; // Sprint 51, CC-481
import { sprint53Router } from "./sprint53"; // Sprint 53, CC-482
import { oneAddress } from "./oneAddress"; // Sprint 65, CC-672
import { emailRouter } from "./emailLinks"; // Sprint 70, CC-705
import { recoverySheetAccountRouter, recoverySheetRouter } from "./recoverySheet"; // Sprint 69
import { passkeyAccountRouter, passkeyConfig, passkeySigninRouter } from "./passkeys"; // Sprint 51, CC-382
import { lastResetAt } from "../src/lib/demoReset";

/** CC-400: two years, every subdomain. */
export const HSTS = "max-age=63072000; includeSubDomains";

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "frame-src blob:",
  "worker-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function createApp(opts: { cfg: Config; db: Db; now?: () => Date; dev?: boolean; mailer?: Mailer }): Express {
  // Background tasks run after the response (see Deps.defer). Failures are logged by message only.
  const pending = new Set<Promise<unknown>>();
  const defer = (task: () => Promise<unknown>) => {
    const p: Promise<unknown> = Promise.resolve()
      .then(task)
      .catch((e) => console.error("[api] background task failed:", errorLine(e)))
      .finally(() => pending.delete(p));
    pending.add(p);
  };
  const d: Deps = { cfg: opts.cfg, db: opts.db, now: opts.now ?? (() => new Date()), mailer: opts.mailer ?? createMailer(opts.cfg), defer };
  const app = express();
  /** Waits for background tasks to finish (tests, graceful shutdown). */
  app.locals.settle = async () => { while (pending.size) await Promise.all([...pending]); };
  app.disable("x-powered-by");
  // Only the hosting proxy's address is trusted (CC-204): with N hops, Express reads the
  // client address N entries from the right of X-Forwarded-For, so an entry the client
  // wrote further left can't choose a rate-limit bucket. Replit sits behind one proxy.
  app.set("trust proxy", d.cfg.trustProxyHops);

  app.use((req, res, next) => {
    if (!opts.dev) res.setHeader("Content-Security-Policy", CSP);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Permissions-Policy", "geolocation=(), camera=(), payment=(self)");
    // CC-400 (Sprint 47): HSTS in staging too, since the Railway demo runs as staging over https. Never in development or
    // test, where the site runs on plain http at localhost and a sticky HSTS entry would break other local projects.
    if (d.cfg.env === "production" || d.cfg.env === "staging") res.setHeader("Strict-Transport-Security", HSTS);
    if (req.path.startsWith("/api") || req.path.startsWith("/vault")) res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Sprint 65, CC-672: a page opened at the host's own address moves to the same page on the domain.
  const address = oneAddress(d.cfg);
  app.locals.address = address;
  app.use(address.handler);

  // CSRF: browsers can't add custom headers cross-site without a CORS preflight,
  // which this API never grants. Together with SameSite=Strict cookies this
  // blocks cross-site requests that change data (CC-174).
  app.use(["/api", "/vault"], (req, _res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (req.get("X-Requested-With") !== "circle-care") return next(new HttpError(403, "This request was blocked for your security. Please reload the page."));
    next();
  });

  app.use(["/api", "/vault"], express.json({ limit: "32kb" }), sessionMiddleware(d));
  // Sprint 47, CC-385: nothing changes while Elder previews what someone else sees.
  app.use(["/api", "/vault"], previewGuard(d));

  app.get("/api/health", (_req, res) => { res.json({ ok: true, env: d.cfg.env, db: d.db.kind === "postgres" ? "postgres" : "embedded" }); });
  app.get("/api/config", (_req, res) => {
    res.json({
      env: d.cfg.env,
      testData: d.cfg.testData,
      paymentProvider: d.cfg.paymentProvider,
      achFeeCents: d.cfg.achFeeCents,
      // Sprint 47, CC-380, CC-405: the public demo, and when it last started fresh (3:00 AM Pacific).
      demo: isDemo(d.cfg),
      demoResetAt: isDemo(d.cfg) ? lastResetAt(d.now()).toISOString() : undefined,
      // Sprint 50, CC-465: the idle limit, so the page can warn two minutes before it.
      sessionIdleMinutes: d.cfg.sessionIdleMinutes,
      // Sprint 51, CC-382: the one address passkeys work on, so the page offers them only there.
      passkeys: passkeyConfig(d.cfg),
      // Sprint 68, CC-693: whether account emails reach people. The reset pages promise a link only when this is true.
      emailDelivery: d.mailer.delivers,
      // Sprint 70, CC-704 AC3: a provider is connected but isn't working right now, so the page says that and not "yet".
      ...(d.mailer.confirmedOnly && !d.mailer.delivers ? { emailPaused: true } : {}),
      testValues: d.cfg.testData ? {
        ssn: "900-12-3456",
        routingNumber: TEST_ROUTING,
        accountNumber: "000123456789",
        cards: Object.entries(TEST_CARDS).map(([number, c]) => ({ number, label: c.label })),
      } : undefined,
    });
  });

  app.use("/api", sprint47Router(d)); // Sprint 47: /api/demo/reset (CC-380), /api/client-errors (CC-381)
  app.use("/api", sprint50Router(d)); // Sprint 50: /api/session/touch (CC-465)
  app.use("/api", sprint53Router(d)); // Sprint 53: /api/status/days (CC-482), before /status
  app.use("/api", sprint51Router(d)); // Sprint 51: /api/status (CC-481)
  app.use("/api/auth/passkeys", passkeySigninRouter(d)); // Sprint 51, CC-382: sign in with a passkey
  app.use("/api/auth/email", emailRouter(d)); // Sprint 70: confirming the address (CC-705)
  app.use("/api/auth/recovery-sheet", recoverySheetRouter(d)); // Sprint 69: locked out with a recovery sheet, and undoing one (CC-697, CC-698, CC-700)
  app.use("/api/auth/mfa/recovery", mfaRecoveryRouter(d)); // CC-235
  app.use("/api/auth/mfa", mfaRouter(d));
  app.use("/api/auth", authRouter(d));
  app.get("/api/auth/me", (req, res) => {
    if (!req.user) { res.status(401).json({ error: "Please sign in.", code: res.locals.sessionExpired ? "session_expired" : "signed_out" }); return; }
    res.json({ user: { ...req.user, mfaRequired: MFA_REQUIRED.includes(req.user.role) } });
  });
  // CC-200: guardians and caregivers set up a second step before any account, payment or vault route.
  app.use(["/api/me", "/vault"], requireMfaReady);
  app.use("/api/me/payment-methods", paymentsRouter(d));
  app.use("/api/me", sprint49Router(d)); // Sprint 49: signed-in devices (CC-431, CC-432) and time zone (CC-441)
  app.use("/api/me/passkeys", passkeyAccountRouter(d)); // Sprint 51, CC-382: add, list and remove passkeys
  app.use("/api/me/recovery-sheet", recoverySheetAccountRouter(d)); // Sprint 69: the sheet, the notice and Stop it (CC-695, CC-699)
  app.use("/api/me", accountRouter(d));

  if (!d.cfg.isProd && d.cfg.paymentProvider === "simulated") app.use("/vault/v1", vaultRouter(d));
  app.use(["/api", "/vault"], (_req, res) => { res.status(404).json({ error: "Not found" }); });
  app.use(errorHandler);
  return app;
}
