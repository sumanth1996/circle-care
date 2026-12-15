// Sprint 50, CC-465: when this account last did something the server saw. Every API call counts (the server marks
// the session active on each one), and a call in one tab counts for every tab, through a BroadcastChannel.

const CHANNEL = "cc-activity";
let last = Date.now();
const listeners = new Set<(at: number) => void>();
let channel: BroadcastChannel | null = null;
try { channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL) : null; } catch { channel = null; }
channel?.addEventListener("message", (e: MessageEvent) => { if (typeof e.data === "number" && e.data > last) set(e.data, false); });

function set(at: number, share: boolean) {
  last = at;
  for (const l of listeners) l(at);
  if (share) try { channel?.postMessage(at); } catch { /* closed */ }
}

/** Note activity now, here and in every other tab. */
export const noteActivity = (at = Date.now()) => set(at, true);
export const lastActivity = () => last;
export function onActivity(fn: (at: number) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
