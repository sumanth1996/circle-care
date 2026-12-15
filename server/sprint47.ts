// Sprint 47 server pieces.
// CC-383, CC-385: while Elder previews what someone else sees, the browser marks every request with
// X-Circle-Preview: 1, and every request that would change data is refused here and logged.
// CC-380, CC-405: the public demo. /api/config says whether this copy is the demo and when it last reset (3:00 AM
// Pacific). Start over is refused outside the demo.
// CC-381: a screen that fails to draw sends only its route pattern, the time and the error's type name.

import { Router, type RequestHandler } from "express";
import type { Deps } from "./auth";
import { audit } from "./audit";
import { HttpError } from "./http";
import type { Config } from "./config";
import { lastResetAt } from "../src/lib/demoReset";
import { validRecord } from "../src/lib/clientErrors";
import { errorRef } from "./errorRef"; // Sprint 50, CC-468

export const PREVIEW_HEADER = "X-Circle-Preview";
export const PREVIEW_REFUSED = "Preview only. Nothing was saved.";
export const NOT_DEMO = "Start over is only for the public demo.";

/** The demo runs everywhere except production, unless DEMO_MODE says otherwise. */
export const isDemo = (cfg: Pick<Config, "isProd"> & { demo?: boolean }) => cfg.demo ?? !cfg.isProd;

/** CC-385: refuse every write made during a preview, before any route runs. */
export function previewGuard(d: Deps): RequestHandler {
  return (req, _res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method) || req.get(PREVIEW_HEADER) !== "1") return next();
    audit(d.db, { action: "preview.refused", actor: req.user?.id ?? null, detail: { method: req.method, path: (req.baseUrl + req.path).slice(0, 120) }, at: d.now() })
      .then(() => next(new HttpError(403, PREVIEW_REFUSED, undefined, undefined, "preview")), next);
  };
}

/** Demo reset and client error records. */
export function sprint47Router(d: Deps): Router {
  const r = Router();
  r.post("/demo/reset", (_req, res) => {
    if (!isDemo(d.cfg)) throw new HttpError(403, NOT_DEMO, undefined, undefined, "not_demo");
    res.json({ ok: true, resetAt: lastResetAt(d.now()).toISOString() });
  });
  r.post("/client-errors", (req, res) => {
    if (!validRecord(req.body)) throw new HttpError(400, "We couldn't read that request.");
    // Route pattern, time and type name only. Never a message, stack or user.
    // Sprint 50, CC-468: a reference code the calm screen shows, in the same log line.
    const ref = errorRef();
    console.warn(`[client-error] ${JSON.stringify({ route: req.body.route, at: req.body.at, name: req.body.name, ref })}`);
    res.status(200).json({ ref });
  });
  return r;
}
