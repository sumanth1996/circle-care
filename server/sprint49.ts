// Sprint 49 server pieces, mounted under /api/me (signed in, two-step ready).
// CC-431: Security > Signed-in devices lists this account's live sessions: browser, rough device type, when it signed
// in and was last active, and which one is this device. Never an IP address or a location; expired sessions aren't
// listed. Each session is named by an opaque id, never by its cookie.
// CC-432: "Sign out this device" ends one session at once. Only the account's owner can end it: an id that isn't
// theirs is "not found", the same answer as an id that doesn't exist. Ending this device's session is a normal sign
// out. Each one is written to the security log with the time and the device type.
// CC-441: the account's time zone. The API refuses a zone it doesn't recognise with a clear message.

import { Router } from "express";
import { audit } from "./audit";
import { clearCookie, requireUser, type Deps } from "./auth";
import { HttpError, route, str } from "./http";
import { isValidZone, ZONE_PROBLEM } from "../src/lib/timeZones";

export interface DeviceView { id: string; browser: string; device: "phone" | "tablet" | "computer"; signedInAt: string; lastActiveAt: string; current: boolean }

export const NOT_YOUR_DEVICE = "We couldn't find that device. It may already be signed out.";

export function sprint49Router(d: Deps): Router {
  const r = Router();
  r.get("/sessions", requireUser, route(async (req, res) => {
    const u = req.user!;
    const now = d.now();
    const idleLimit = new Date(now.getTime() - d.cfg.sessionIdleMinutes * 60_000);
    const { rows } = await d.db.query<{ public_id: string; browser: string; device: DeviceView["device"]; created_at: Date; last_seen_at: Date }>(
      "SELECT public_id, browser, device, created_at, last_seen_at FROM sessions WHERE user_id = $1 AND expires_at > $2 AND last_seen_at > $3 ORDER BY last_seen_at DESC",
      [u.id, now, idleLimit]);
    const devices: DeviceView[] = rows.map((s) => ({
      id: s.public_id, browser: s.browser, device: s.device,
      signedInAt: new Date(s.created_at).toISOString(), lastActiveAt: new Date(s.last_seen_at).toISOString(),
      current: s.public_id === u.sessionId,
    }));
    res.setHeader("Cache-Control", "no-store");
    res.json({ devices });
  }));

  r.post("/sessions/:id/sign-out", requireUser, route(async (req, res) => {
    const u = req.user!;
    const id = str(req.params.id);
    if (!/^[0-9a-f]{8,64}$/.test(id)) throw new HttpError(404, NOT_YOUR_DEVICE);
    const now = d.now();
    const ended = await d.db.tx(async (q) => {
      // Owner check in the same statement: another account's id deletes nothing.
      const row = (await q.query<{ device: string }>("DELETE FROM sessions WHERE public_id = $1 AND user_id = $2 RETURNING device", [id, u.id])).rows[0];
      if (!row) return null;
      await audit(q, { action: "auth.signout_device", actor: u.id, detail: { device: row.device, current: id === u.sessionId }, at: now });
      return row;
    });
    if (!ended) throw new HttpError(404, NOT_YOUR_DEVICE);
    const current = id === u.sessionId;
    if (current) clearCookie(res, d.cfg);
    res.json({ ok: true, signedOut: current ? "this-device" : "other-device" });
  }));

  r.get("/time-zone", requireUser, route(async (req, res) => {
    const row = (await d.db.query<{ time_zone: string | null }>("SELECT time_zone FROM users WHERE id = $1", [req.user!.id])).rows[0];
    res.json({ timeZone: row?.time_zone ?? null });
  }));

  r.put("/time-zone", requireUser, route(async (req, res) => {
    const zone = str(req.body?.timeZone).trim();
    if (!isValidZone(zone)) throw new HttpError(400, ZONE_PROBLEM, "timeZone");
    const now = d.now();
    await d.db.tx(async (q) => {
      await q.query("UPDATE users SET time_zone = $1, updated_at = $2 WHERE id = $3", [zone, now, req.user!.id]);
      await audit(q, { action: "timezone.updated", actor: req.user!.id, detail: { timeZone: zone }, at: now });
    });
    res.json({ timeZone: zone });
  }));

  return r;
}
