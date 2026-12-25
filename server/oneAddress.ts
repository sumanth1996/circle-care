// Sprint 65, CC-672: one address for visitors. The app is hosted behind PUBLIC_URL's own domain, and the host also
// gives it an address of its own. Someone who opens the host's address is sent to the same page on the domain.
//
// The domain's proxy fetches the app from the host's address too, so a request that came through the domain has to be
// told apart, or it would be sent to itself forever. It carries one of two marks:
//   - CF-Worker, which Cloudflare adds to every request a Worker makes (it names the Worker's own zone), or
//   - X-Forwarded-Host with the domain, which the proxy sets, unless a proxy after it writes its own.
// Nothing is redirected until this server has seen one of its own requests, made through the domain, arrive with a
// mark. If the marks ever stop arriving, a new start never turns the redirect on, and both addresses keep working.
//
// Only pages move. The API, the health check and files stay where they are, so an open page keeps working.

import { randomBytes } from "node:crypto";
import type { Request, RequestHandler } from "express";
import type { Config } from "./config";

export const CHECK_HEADER = "x-circle-care-address-check";
export const CHECK_EVERY_MS = 30_000;
/** Ten minutes of tries: long enough for a deploy to finish switching over. */
export const CHECK_TRIES = 20;

/** The domain visitors belong on, or null when this copy has no https address of its own (development, tests). */
export const domainOf = (cfg: Pick<Config, "publicUrl">): string | null =>
  cfg.publicUrl.startsWith("https://") ? new URL(cfg.publicUrl).host.toLowerCase() : null;

/** The request came through the domain's proxy. */
export function cameByDomain(req: Pick<Request, "get">, domain: string): boolean {
  const host = domain.split(":")[0];
  const zone = (req.get("cf-worker") ?? "").trim().toLowerCase();
  if (zone.includes(".") && (host === zone || host.endsWith("." + zone))) return true;
  return (req.get("x-forwarded-host") ?? "").split(",").some((h) => h.trim().toLowerCase() === domain);
}

/** A page someone opened, rather than the API, the health check or a file the page loads. */
export function isPage(req: Pick<Request, "get" | "method" | "path">): boolean {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  if (/^\/(api|vault)(\/|$)/i.test(req.path)) return false;
  const dest = req.get("sec-fetch-dest");
  if (dest) return dest === "document";
  return !/\.[a-z0-9]+$/i.test(req.path) || /\.html$/i.test(req.path);
}

export interface OneAddress {
  handler: RequestHandler;
  /** The redirect is on: a request made through the domain was recognised. */
  ready: () => boolean;
  /** Asks for this server through the domain, until one of those requests arrives here with a mark. */
  watch: (opts?: { get?: (url: string, headers: Record<string, string>) => Promise<unknown>; everyMs?: number; tries?: number }) => Promise<boolean>;
}

const fetchIt = (url: string, headers: Record<string, string>) => fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(10_000) }).then((r) => r.body?.cancel());

export function oneAddress(cfg: Pick<Config, "publicUrl">): OneAddress {
  const domain = domainOf(cfg);
  const mine = randomBytes(18).toString("base64url");
  let on = false;

  const handler: RequestHandler = (req, res, next) => {
    if (!domain) return next();
    const marked = cameByDomain(req, domain);
    if (marked && req.get(CHECK_HEADER) === mine) on = true;
    if (!on || marked || req.get("host")?.toLowerCase() === domain || !isPage(req)) return next();
    // The path and the query as they were asked for. A path can't start with // here: that would name another site.
    const to = `https://${domain}/${req.originalUrl.replace(/^[/\\]+/, "")}`;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Vary", "CF-Worker, X-Forwarded-Host");
    res.redirect(302, to);
  };

  return {
    handler,
    ready: () => on,
    async watch({ get = fetchIt, everyMs = CHECK_EVERY_MS, tries = CHECK_TRIES } = {}) {
      if (!domain) return false;
      for (let i = 0; i < tries && !on; i++) {
        if (i) await new Promise<void>((done) => { setTimeout(done, everyMs).unref(); });
        // A failed try is only a try: both addresses work without the redirect.
        await get(`https://${domain}/api/health`, { [CHECK_HEADER]: mine }).catch(() => undefined);
      }
      return on;
    },
  };
}
