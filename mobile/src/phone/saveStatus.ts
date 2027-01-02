// CC-804 AC7: whether the last change was saved. A full phone shows one calm line until a save works again.
import { useSyncExternalStore } from "react";

let ok = true;
const listeners = new Set<() => void>();

export function reportSave(saved: boolean) {
  if (saved === ok) return;
  ok = saved;
  listeners.forEach((fn) => fn());
}
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useSaved = () => useSyncExternalStore(subscribe, () => ok);
