// Sprint 50 server pieces.
// CC-465: "Stay signed in". POST /api/session/touch, for a signed-in person, marks the session active now, so the idle
// limit starts again without a reload. It is written to the security log as "session.extended" with no other detail.
// /api/config tells the page the idle limit, so it can warn two minutes before it.
// CC-468: every unexpected error gets a short reference code, such as E-7K3QF2. The same code is in the server log
// line and in the answer, so a person can quote it and support can find the line. The log line holds the code, the
// error's kind and where it was thrown, never the request, a message or anything about the person.
// CC-467: an address the site doesn't have is answered with status 404 (and the app, which shows a friendly page).

import { Router } from "express";
import { audit } from "./audit";
import { requireUser, type Deps } from "./auth";
import { route } from "./http";
export { errorRef, REF_PATTERN } from "./errorRef";

/**
 * CC-467: the paths the app answers with 200. The app itself lives at "/" (its screens are after the #), and the
 * website's pages and the app's start are also reachable as plain paths, which the page moves after the #.
 * Everything else is a page the site doesn't have.
 */
const KNOWN_PAGES = /^\/(index\.html)?$|^\/(how-it-works|features|who-its-for|privacy|pilot|case-study|accessibility|whats-new|invited|status)\/?$|^\/app(\/.*)?$/;
export const isKnownPage = (path: string) => KNOWN_PAGES.test(path);

export function sprint50Router(d: Deps): Router {
  const r = Router();
  r.post("/session/touch", requireUser, route(async (req, res) => {
    const u = req.user!;
    const now = d.now();
    await d.db.tx(async (q) => {
      await q.query("UPDATE sessions SET last_seen_at = $1 WHERE public_id = $2 AND user_id = $3", [now, u.sessionId, u.id]);
      await audit(q, { action: "session.extended", actor: u.id, at: now });
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, idleMinutes: d.cfg.sessionIdleMinutes, at: now.toISOString() });
  }));
  return r;
}
