// CC-333: the guided demo's progress, kept in this tab's sessionStorage so a reload carries on where it was
// and a new tab starts fresh. Read with useTourProgress(); written with setTourProgress().

import { useSyncExternalStore } from "react";
import { IDLE, TOUR_KEY, parseProgress, type TourProgress } from "./model";

let current: TourProgress = IDLE;
let loaded = false;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null; // storage switched off: progress lasts until the page reloads
  }
}

export function getTourProgress(): TourProgress {
  if (!loaded) {
    loaded = true;
    try { current = parseProgress(storage()?.getItem(TOUR_KEY)); } catch { current = IDLE; }
  }
  return current;
}

export function setTourProgress(next: TourProgress) {
  current = next;
  loaded = true;
  try {
    const s = storage();
    if (next === IDLE || (!next.active && !next.finished)) s?.removeItem(TOUR_KEY);
    else s?.setItem(TOUR_KEY, JSON.stringify(next));
  } catch { /* full or blocked: the tour still runs in memory */ }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function useTourProgress(): TourProgress {
  return useSyncExternalStore(subscribe, getTourProgress, () => IDLE);
}
