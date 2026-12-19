import type { State } from "./types";
import { allowed, audit } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, nameOf } from "./selectors";
import { helpCandidates } from "./help";
import { activeAway } from "./away";
import { GUARDIAN } from "./demo";

// Sprint 58: whose turn it is for a new task (CC-547), kept private and optional (CC-548). Dummy profiles only.
// CC-547: when Guardian posts a new help board task, the form pre-selects the person with the fewest circle tasks
// finished in the last 14 days (help board tasks and standing-job rounds), ties going by name. Guardian counts too,
// since she can do it herself. Anyone on Away mode is skipped. Guardian can pick someone else, or no one.
// CC-548: whoever Guardian picks is what's saved; the suggestion never overrides it. A member can turn "Include me in
// suggestions" off in My settings, and is then never suggested. No counts are ever shown to anyone: the form says only
// who is suggested, and the request shows the pick to Guardian and the person picked.

export const WINDOW_DAYS = 14;
export const WHY = "Suggested: has finished the fewest circle tasks lately.";
export const NO_ONE = "No one in particular";
export const INCLUDE_ME = "Include me in suggestions";

/** Circle tasks one member finished in the last 14 days. Never shown on any screen. */
export function finishedCount(s: State, id: string) {
  const since = clock(s).getTime() - WINDOW_DAYS * 86_400_000;
  const recent = (iso?: string) => !!iso && new Date(iso).getTime() >= since;
  let n = 0;
  for (const r of s.help ?? []) if (r.status === "done" && r.doneBy === id && recent(r.closedAt)) n += 1;
  for (const j of s.standingJobs ?? []) for (const r of j.rounds) if (r.doneBy === id && recent(r.doneAt)) n += 1;
  return n;
}

/** Whether someone is on Away mode now. Away mode is Guardian's (CC-229): her dates have started and a backup said yes. */
export const onAway = (s: State, id: string) => id === GUARDIAN && !!activeAway(s);

/** Whether someone left themselves out of suggestions. */
export const included = (s: State, id: string) => !member(s, id)?.noSuggest;

/** Who a new task could go to: Guardian and the people she can post to. */
export function turnPeople(s: State) {
  const g = s.members.find((m) => m.id === GUARDIAN && m.status === "active");
  return [...(g ? [g] : []), ...helpCandidates(s)];
}

/** CC-547: the suggestion among `among` (default everyone a task could go to), or null when nobody fits. */
export function suggestTurn(s: State, among?: string[]): string | null {
  const pool = turnPeople(s).filter((m) => (!among || among.includes(m.id)) && included(s, m.id) && !onAway(s, m.id));
  if (!pool.length) return null;
  const ranked = pool.map((m) => ({ id: m.id, n: finishedCount(s, m.id), name: nameOf(s, m.id) }))
    .sort((a, b) => a.n - b.n || a.name.localeCompare(b.name));
  return ranked[0].id;
}

/** Who a task with this audience could go to: Guardian and the people who will see it. */
export const turnPeopleFor = (s: State, audience: string[]) => turnPeople(s).filter((m) => m.id === GUARDIAN || audience.includes(m.id));

/**
 * CC-547, CC-548: whose turn the form shows. `pick` is undefined until Guardian chooses (then the suggestion shows), null
 * for "No one in particular", or the member she chose, which is kept while that member can still see the task.
 */
export function effectiveTurn(s: State, audience: string[], pick: string | null | undefined): string | null {
  const people = turnPeopleFor(s, audience).map((m) => m.id);
  if (pick === null) return null;
  if (pick && people.includes(pick)) return pick;
  return suggestTurn(s, people);
}

/** CC-548: a pick is kept only if it's someone a task could go to. Otherwise nothing is saved. */
export function keptPick(s: State, pick: string | undefined, audience: string[]) {
  if (!pick) return undefined;
  return pick === GUARDIAN || audience.includes(pick) ? (turnPeople(s).some((m) => m.id === pick) ? pick : undefined) : undefined;
}

/** CC-548 AC2: a member turns "Include me in suggestions" on or off for themselves. Audited. */
export function setIncluded(s: State, by: string, on: boolean) {
  const m = member(s, by);
  if (!m || !roleOf(s, by) || roleOf(s, by) === "elder") { audit(s, by, "denied", "change whether they're suggested for tasks"); return false; }
  if (on) delete m.noSuggest; else m.noSuggest = true;
  audit(s, by, "updated", `whether they're suggested for new tasks (${on ? "on" : "off"})`);
  return true;
}

/** Who sees the pick on a request: Guardian and the person picked. */
export const seesPick = (s: State, viewer: string, turnOf?: string) => !!turnOf && (viewer === GUARDIAN || viewer === turnOf) && can(s, viewer, "read", "help");

/** CC-547: save the pick on a just-posted request. Guardian only; audited. */
export function setTurn(s: State, by: string, helpId: string, pick: string | undefined) {
  const r = (s.help ?? []).find((x) => x.id === helpId);
  if (!r) return false;
  if (roleOf(s, by) !== "guardian") { audit(s, by, "denied", "pick whose turn a task is"); return false; }
  if (!allowed(s, by, "write", "help")) return false;
  const kept = keptPick(s, pick, r.audience);
  if (!kept) return false;
  r.turnOf = kept;
  audit(s, by, "updated", "a help request (whose turn picked)");
  return true;
}
