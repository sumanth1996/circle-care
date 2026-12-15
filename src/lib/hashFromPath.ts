/** Sprint 50, CC-467: where to move a typed path like /features so the hash router shows it, or null to stay. */
export function hashFromPath(pathname: string, search: string, hash: string): string | null {
  if (pathname === "/" || pathname === "/index.html" || hash.startsWith("#/")) return null;
  return `/#${pathname.replace(/\/+$/, "") || "/"}${search}`;
}
