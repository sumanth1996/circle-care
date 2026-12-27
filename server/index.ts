// Production / Replit deployment entry point (CC-190):
//   npm run build && npm start
// Serves the built React app and the API from one Node process on $PORT.

import express from "express";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app";
import { scheduleCleanup } from "./cleanup";
import { ConfigError, loadConfig } from "./config";
import { openDb } from "./db";
import { ApiMailer, createMailer } from "./mailer";
import { migrate } from "./migrate";
import type { OneAddress } from "./oneAddress";
import { isKnownPage } from "./sprint50";
import { scheduleSelfCheck } from "./sprint53";

async function main() {
  let cfg;
  try {
    cfg = loadConfig();
  } catch (e) {
    if (e instanceof ConfigError) { console.error(e.message); process.exit(1); }
    throw e;
  }
  for (const w of cfg.warnings) console.warn(`[circle-care] warning: ${w}`);
  const db = await openDb(cfg);
  const applied = await migrate(db);
  if (applied.length) console.log(`[db] applied migrations: ${applied.join(", ")}`);

  // CC-201: delete expired sessions, reset tokens, sign-in challenges and rate-limit
  // buckets now and once a day, on a timer that never keeps the process alive.
  await scheduleCleanup(db, cfg).first;

  // Sprint 53, CC-482: a status check every 10 minutes for the 7-day strip, on a timer that never keeps the process alive.
  await scheduleSelfCheck(db).first;

  // Sprint 70, CC-704: with a provider's key, check that email really works. Until it does, the pages say no email is sent.
  const mailer = createMailer(cfg);
  const app = createApp({ cfg, db, mailer });
  if (mailer instanceof ApiMailer) void mailer.watch().then((ok) => { if (ok) console.log("[mail] account email is on"); });
  const dist = join(process.cwd(), "dist");
  if (existsSync(dist)) {
    app.use(express.static(dist, { index: "index.html", maxAge: "1h", setHeaders: (res, path) => { if (path.endsWith("index.html") || path.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache"); } }));
    // Sprint 50, CC-467: a page the site doesn't have still gets the app (which says so kindly), with status 404.
    app.get(/^\/(?!api|vault).*/, (req, res) => res.status(isKnownPage(req.path) ? 200 : 404).sendFile(join(dist, "index.html")));
  }
  app.listen(cfg.port, "0.0.0.0", () => {
    console.log(`[circle-care] ${cfg.env} server on :${cfg.port} (database: ${db.kind}${cfg.testData ? ", test data only" : ""})`);
    // Sprint 65, CC-672: visitors move to the domain once this server has recognised a request that came through it.
    void (app.locals.address as OneAddress).watch().then((on) => { if (on) console.log("[circle-care] visitors to the host's address now go to the domain"); });
  });
}

main().catch((e) => { console.error("[circle-care] failed to start:", e instanceof Error ? e.message : e); process.exit(1); });
