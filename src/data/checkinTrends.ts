import type { CheckinItemKey, State } from "./types";
import { allowed, audit } from "./store";
import { clock } from "./selectors";
import { canReadCheckin } from "./visitCheckins";
import { addQuestion, upcomingVisits } from "./visitQuestions";
import { fmtDatePT } from "./keyReview";

// Sprint 54, CC-366: a gentle pattern from visit check-ins. When the same item was marked "Noticed something" on three
// or more shared check-ins within 60 days, one calm card shows the dates (no notes, no scores). "Ask at the next visit"
// adds a plain question to the next appointment's list. Only check-ins Elder shared count, and only those the viewer
// may read already. Once asked, the card for that item goes away until a newer check-in notices it again.

export const WINDOW_DAYS = 60;
export const MIN_TIMES = 3;
const DAY = 86_400_000;

export const ITEM_LABEL: Record<CheckinItemKey, string> = { meals: "Meals", medicines: "Medicines", mail: "Mail", upkeep: "Home upkeep", mood: "Mood" };

/** The patterns this viewer may see, one per item. */
export function trendsFor(s: State, viewer: string) {
  const since = clock(s).getTime() - WINDOW_DAYS * DAY;
  const shared = (s.visitCheckins ?? []).filter((c) => (c.decision === "guardian" || c.decision === "people") && new Date(c.at).getTime() >= since && canReadCheckin(s, viewer, c));
  const keys = Object.keys(ITEM_LABEL) as CheckinItemKey[];
  return keys.flatMap((item) => {
    const hits = shared.filter((c) => c.items[item]?.status === "noticed").sort((a, b) => a.at.localeCompare(b.at));
    if (hits.length < MIN_TIMES) return [];
    const asked = (s.trendAsks ?? []).find((a) => a.item === item);
    if (asked && asked.askedAt >= hits[hits.length - 1].at) return [];
    return [{ item, label: ITEM_LABEL[item], dates: hits.map((c) => fmtDatePT(c.at)) }];
  });
}

/** The appointment a question would go to: the next one this viewer can add to. */
export const nextVisitFor = (s: State, viewer: string) => upcomingVisits(s, viewer)[0];

/** "Ask at the next visit": a plain question, then the card goes away. */
export function askAtNextVisit(s: State, by: string, item: CheckinItemKey) {
  if (!trendsFor(s, by).some((t) => t.item === item)) return false;
  const appt = nextVisitFor(s, by);
  if (!appt || !allowed(s, by, "write", "questions")) return false;
  const q = addQuestion(s, by, appt.id, `${ITEM_LABEL[item]}: visitors noticed something a few times lately. Is there anything we should keep an eye on?`);
  if (!q) return false;
  const now = clock(s).toISOString();
  s.trendAsks = [...(s.trendAsks ?? []).filter((a) => a.item !== item), { item, askedAt: now, askedBy: by, apptId: appt.id }];
  audit(s, by, "created", "a visit question from a check-in pattern");
  return true;
}
