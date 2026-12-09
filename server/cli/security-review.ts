// Weekly security activity review (CC-349, Sprint 46). HIPAA 164.308(a)(1)(ii)(D): information system activity review.
//
//   npm run security:review [-- --days 7] [-- --mark-reviewed --reviewer "Security officer (Dummy)"]
//
// Reads the last 7 days of the audit trail and groups the security events (locked and failed sign-ins, wrong codes,
// two-step resets, rate limits, password resets, blocked non-test data) with a count and the most recent few of each.
// People are shown masked, the same way as `npm run audit:export`: never a name, email or full number, only the first
// 8 characters of an account id. Says "Overdue" when the last review was more than 14 days ago. With --mark-reviewed it
// writes a security.reviewed audit event naming the reviewer's role. It changes nothing else.

import { audit, LOOKS_SENSITIVE } from "../audit";
import { loadConfig } from "../config";
import { openDb, type Db } from "../db";
import { migrate } from "../migrate";

/** The security events the review groups, with a plain name for each. */
export const REVIEW_GROUPS: { name: string; actions: string[] }[] = [
  { name: "Sign-ins locked", actions: ["auth.locked", "mfa.locked"] },
  { name: "Wrong passwords", actions: ["auth.failed"] },
  { name: "Wrong sign-in codes", actions: ["auth.mfa_failed"] },
  { name: "Two-step sign-in resets", actions: ["mfa.reset_requested", "mfa.reset_wait_started", "mfa.reset_cancelled", "mfa.reset_completed"] },
  { name: "Rate limits hit", actions: ["ratelimit.exceeded"] },
  { name: "Password resets", actions: ["password.reset_requested", "password.reset"] },
  { name: "Non-test data blocked", actions: ["nonprod.blocked"] },
];

export const OVERDUE_DAYS = 14;
const DAY = 86_400_000;

export interface ReviewEvent { at: string; action: string; who: string; detail: string }
export interface ReviewReport {
  from: string; to: string;
  groups: { name: string; count: number; recent: ReviewEvent[] }[];
  total: number;
  lastReview: { at: string; reviewer: string } | null;
  overdue: boolean;
}

/** An account id as the review shows it: the first 8 characters, never the whole id. */
export const maskId = (id: unknown) => (typeof id === "string" && id ? `${id.slice(0, 8)}…` : "—");

/** A detail object as one masked line. Refuses anything that looks like a full number, like the audit export. */
export function maskedDetail(d: unknown): string {
  const s = d && typeof d === "object" && Object.keys(d).length ? JSON.stringify(d) : "";
  if (LOOKS_SENSITIVE.test(s)) throw new Error("Refusing to show an unmasked number in the security review.");
  return s;
}

export async function securityReview(db: Db, opts: { now?: Date; days?: number; recent?: number } = {}): Promise<ReviewReport> {
  const now = opts.now ?? new Date();
  const from = new Date(now.getTime() - (opts.days ?? 7) * DAY);
  const actions = REVIEW_GROUPS.flatMap((g) => g.actions);
  const rows = (await db.query(
    "SELECT at, actor_user_id, subject_user_id, action, detail FROM audit_events WHERE at >= $1 AND at <= $2 AND action = ANY($3) ORDER BY at DESC, id DESC",
    [from, now, actions],
  )).rows as { at: Date; actor_user_id: string | null; subject_user_id: string | null; action: string; detail: unknown }[];
  const groups = REVIEW_GROUPS.map((g) => {
    const mine = rows.filter((r) => g.actions.includes(r.action));
    return {
      name: g.name, count: mine.length,
      recent: mine.slice(0, opts.recent ?? 5).map((r) => ({
        at: new Date(r.at).toISOString(), action: r.action, who: maskId(r.subject_user_id ?? r.actor_user_id), detail: maskedDetail(r.detail),
      })),
    };
  });
  const last = (await db.query("SELECT at, detail FROM audit_events WHERE action = 'security.reviewed' AND at <= $1 ORDER BY at DESC, id DESC LIMIT 1", [now])).rows[0] as
    | { at: Date; detail: { reviewer?: string } } | undefined;
  const lastReview = last ? { at: new Date(last.at).toISOString(), reviewer: String(last.detail?.reviewer ?? "unknown") } : null;
  const overdue = !last || now.getTime() - new Date(last.at).getTime() > OVERDUE_DAYS * DAY;
  return { from: from.toISOString(), to: now.toISOString(), groups, total: rows.length, lastReview, overdue };
}

/** Writes the security.reviewed event. The reviewer is a role, such as "Security officer (Dummy)", never a person's details. */
export async function markReviewed(db: Db, reviewer: string, opts: { now?: Date; total?: number } = {}) {
  const role = reviewer.trim();
  if (!role) throw new Error("--reviewer needs a role, such as \"Security officer (Dummy)\".");
  if (role.length > 80 || /@|\d{4,}/.test(role)) throw new Error("--reviewer takes a role name, not an email or number.");
  await audit(db, { action: "security.reviewed", detail: { reviewer: role, events: opts.total ?? 0 }, at: opts.now ?? new Date() });
}

const PT = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }) + " PT";

export function formatReport(r: ReviewReport): string {
  const out = [`Security activity review, ${PT(r.from)} to ${PT(r.to)}`, ""];
  out.push(r.lastReview
    ? `Last review: ${PT(r.lastReview.at)} by ${r.lastReview.reviewer}${r.overdue ? `. Overdue: more than ${OVERDUE_DAYS} days ago.` : "."}`
    : `Last review: never. Overdue.`);
  out.push("");
  for (const g of r.groups) {
    out.push(`${g.name}: ${g.count}`);
    for (const e of g.recent) out.push(`  ${PT(e.at)}  ${e.action}  account ${e.who}${e.detail ? `  ${e.detail}` : ""}`);
  }
  out.push("", `${r.total} security event${r.total === 1 ? "" : "s"} in total.`);
  return out.join("\n");
}

const isMain = process.argv[1] && /security-review\.(ts|js)$/.test(process.argv[1]);
if (isMain) {
  const args = process.argv.slice(2);
  const get = (flag: string) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
  (async () => {
    const db = await openDb(loadConfig());
    await migrate(db);
    const r = await securityReview(db, { days: Number(get("--days") ?? 7) });
    console.log(formatReport(r));
    if (args.includes("--mark-reviewed")) {
      await markReviewed(db, get("--reviewer") ?? "", { total: r.total });
      console.log(`\nMarked reviewed by ${get("--reviewer")}.`);
    }
    await db.close();
  })().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
