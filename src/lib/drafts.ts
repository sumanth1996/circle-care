// Sprint 53, CC-466: drafts kept in this browser tab only (sessionStorage), keyed by member and form. Nothing here is
// ever sent to the server. Drafts are cleared on sign-out and when someone else signs in on this device.

export const DRAFT_PREFIX = "cc-draft:";
export const draftKey = (memberId: string, formId: string) => `${DRAFT_PREFIX}${memberId}:${formId}`;

export const draftStore = (): Storage | null => {
  try { return typeof window !== "undefined" ? window.sessionStorage : null; } catch { return null; }
};

/** Drop every kept draft, or every draft but this member's. */
export function clearDrafts(exceptMember?: string) {
  const s = draftStore();
  if (!s) return;
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (k?.startsWith(DRAFT_PREFIX) && (!exceptMember || !k.startsWith(`${DRAFT_PREFIX}${exceptMember}:`))) s.removeItem(k);
  }
}
