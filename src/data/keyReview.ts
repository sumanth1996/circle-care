import type { KeyInfo, KeyReview, State } from "./types";
import { allowed, audit } from "./store";
import { can } from "./policy";
import { clock } from "./selectors";
import { GUARDIAN } from "./demo";
import { CIRCLE_DEFAULT_ZONE } from "../lib/timeZones";

// Sprint 54: a gentle nudge to check key information.
// CC-409: when a key item (the medicine list, the contacts, the emergency card) was last checked more than 90 days ago,
// Guardian sees one calm card on Home. "Not now" hides it for 30 days. No push, no badge, no sound. CC-410: "Still
// correct" records today's date and clears the card; each page shows "Checked on" with that date (Pacific time).
// An item never checked counts from its latest change; with no change on record either, it is due.

export const DUE_DAYS = 90;
export const SNOOZE_DAYS = 30;
const DAY = 86_400_000;

export const ITEMS: { key: KeyInfo; label: string; path: string }[] = [
  { key: "medicines", label: "Medicine list", path: "/app/guardian/meds" },
  { key: "contacts", label: "Contacts", path: "/app/guardian/contacts" },
  { key: "emergencyCard", label: "Emergency card", path: "/app/guardian/card" },
];

/** A date as "Dec 17, 2026" in Pacific time. */
export const fmtDatePT = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: CIRCLE_DEFAULT_ZONE });

const reviewOf = (s: State, key: KeyInfo): KeyReview | undefined => (s.keyReviews ?? []).find((r) => r.key === key);

const latest = (xs: (string | undefined)[]) => xs.filter((x): x is string => !!x).sort().at(-1);

/** When the item last changed, from its own history. */
function lastChanged(s: State, key: KeyInfo): string | undefined {
  if (key === "medicines") return latest(s.meds.flatMap((m) => m.history.map((h) => h.at)));
  if (key === "contacts") return latest((s.contacts ?? []).map((c) => c.updatedAt ?? c.at));
  return s.settings.emergencyCard.approvedAt;
}

/** CC-410: "Checked on" date for a page, or undefined when nobody has checked it yet. */
export const checkedOn = (s: State, key: KeyInfo) => {
  const r = reviewOf(s, key);
  return r?.checkedAt ? fmtDatePT(r.checkedAt) : undefined;
};

export const canReview = (s: State, viewer: string) => viewer === GUARDIAN && can(s, viewer, "write", "keyReview");

/** CC-409: the items due now for Guardian's Home card, oldest first. Empty for everyone else. */
export function dueItems(s: State, viewer: string) {
  if (!canReview(s, viewer)) return [];
  const now = clock(s).getTime();
  return ITEMS.flatMap((it) => {
    const r = reviewOf(s, it.key);
    if (r?.snoozedUntil && new Date(r.snoozedUntil).getTime() > now) return [];
    const since = r?.checkedAt ?? lastChanged(s, it.key);
    const age = since ? Math.floor((now - new Date(since).getTime()) / DAY) : Infinity;
    if (age <= DUE_DAYS) return [];
    return [{ ...it, since, sinceLabel: since ? fmtDatePT(since) : undefined }];
  }).sort((a, b) => (a.since ?? "").localeCompare(b.since ?? ""));
}

function upsert(s: State, key: KeyInfo, patch: Partial<KeyReview>) {
  const list = s.keyReviews ? [...s.keyReviews] : [];
  const cur = list.find((r) => r.key === key);
  if (cur) Object.assign(cur, patch); else list.push({ key, ...patch });
  s.keyReviews = list;
}

/** CC-410: Guardian confirms the item is still correct. Records today and clears the card. */
export function markStillCorrect(s: State, by: string, key: KeyInfo) {
  if (by !== GUARDIAN || !allowed(s, by, "write", "keyReview")) return false;
  if (!ITEMS.some((x) => x.key === key)) return false;
  upsert(s, key, { checkedAt: clock(s).toISOString(), checkedBy: by, snoozedUntil: undefined });
  audit(s, by, "updated", `the review date of the ${key} list`);
  return true;
}

/** CC-409: "Not now" hides the card for 30 days. */
export function snoozeReview(s: State, by: string, key: KeyInfo) {
  if (by !== GUARDIAN || !allowed(s, by, "write", "keyReview")) return false;
  upsert(s, key, { snoozedUntil: new Date(clock(s).getTime() + SNOOZE_DAYS * DAY).toISOString() });
  return true;
}
