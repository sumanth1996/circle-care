// Sprint 62, CC-582: the homepage follows the in-app motion switch (CC-497) as well as the device setting. The demo keeps
// its data encrypted, so the app shell leaves just this one word in the browser ("full", "calm" or "off") for the
// homepage to read. It says nothing about anyone; clearing it only means the homepage follows the device again.

export const MOTION_KEY = "cc-motion";

export function rememberMotion(motion: string) {
  try { localStorage.setItem(MOTION_KEY, motion); } catch { /* storage blocked: the homepage follows the device */ }
}

/** Whether the homepage should hold still: the device asks for less motion, or the in-app switch is Calm or Off. */
export function reducesMotion(): boolean {
  if (typeof window === "undefined") return false;
  try { if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true; } catch { /* no media queries */ }
  const root = typeof document !== "undefined" ? document.documentElement.dataset.calm : undefined;
  if (root === "calm" || root === "off") return true;
  try { const v = localStorage.getItem(MOTION_KEY); return v === "calm" || v === "off"; } catch { return false; }
}
