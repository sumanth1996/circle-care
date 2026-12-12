// Sprint 47, CC-383, CC-385: "Preview as…". While on, Elder sees what one member of her circle sees, and nothing can
// change: the store refuses every write and the API client marks requests so the server refuses them too.

import { useSyncExternalStore } from "react";

export interface PreviewState { memberId: string }

let current: PreviewState | null = null;
const subs = new Set<() => void>();
const emit = () => { for (const f of subs) f(); };

export const getPreview = () => current;
export const previewing = () => current !== null;
export function setPreviewFlag(memberId: string | null) {
  current = memberId ? { memberId } : null;
  emit();
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const usePreview = () => useSyncExternalStore(subscribe, getPreview, getPreview);

export const PREVIEW_ONLY = "Preview only. Nothing was saved";
