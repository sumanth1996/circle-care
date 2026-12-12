// Sprint 47, CC-381: what the app keeps when a screen fails to draw. Only the route pattern (ids and names replaced),
// the time, and the error's type name. Never the message, the stack, the page's content or who was signed in.

export interface ClientErrorRecord { route: string; at: string; name: string }

export const ROUTE_RE = /^\/[a-z0-9/:-]{0,119}$/;
export const NAME_RE = /^[A-Za-z]{1,40}$/;

/** "/app/guardian/meds/med-lisinopril" -> "/app/guardian/meds/:id". Only the first three plain words are kept. */
export function routePattern(pathname: string): string {
  const segs = pathname.split(/[?#]/)[0].split("/").filter(Boolean);
  const out = segs.slice(0, 6).map((seg, i) => (i < 3 && /^[a-z][a-z-]{0,30}$/.test(seg) ? seg : ":id"));
  return `/${out.join("/")}`.slice(0, 120);
}

/** The error's type name in letters only ("TypeError"); anything else is "Error". */
export function errorName(error: unknown): string {
  const n = error instanceof Error ? error.name : "";
  return NAME_RE.test(n) ? n : "Error";
}

export const errorRecord = (pathname: string, error: unknown, now: Date): ClientErrorRecord => ({ route: routePattern(pathname), at: now.toISOString(), name: errorName(error) });

/** The server accepts exactly these three fields, in these shapes. */
export function validRecord(x: unknown): x is ClientErrorRecord {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const r = x as Record<string, unknown>;
  if (Object.keys(r).sort().join() !== "at,name,route") return false;
  return typeof r.route === "string" && ROUTE_RE.test(r.route)
    && typeof r.name === "string" && NAME_RE.test(r.name)
    && typeof r.at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(r.at) && !Number.isNaN(Date.parse(r.at));
}
