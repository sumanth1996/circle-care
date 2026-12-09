import { describe, it, expect } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock } from "../data/selectors";
import { can } from "../data/policy";
import { verifyChain } from "../data/audit";
import {
  NEEDS_COVER, NEEDS_OWNER, NUDGE_REFUSED, ON_TRACK, OVERDUE, STATE_LABEL,
  acceptCover, adoptJob, askAdopt, askCover, createJob, currentRound, endJob, gapCount, handBack, jobList, jobProblem, jobState,
  markDone, myRounds, nextDue, nudgeOwner,
} from "../data/standingJobs";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { State, StandingJob } from "../data/types";

// Sprint 46 "Standing jobs" (CC-361 – CC-363), on the clearly labelled dummy profiles only. Pinned to noon.

const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const day = (s: State, n: number) => ymd(addDays(clock(s), n));
const nextDay = (s: State, n = 1) => { s.clockOffsetMin += n * 24 * 60; };
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const clean = () => { const s = noon(); s.standingJobs = []; return s; };
const job = (s: State, id: string) => s.standingJobs!.find((j) => j.id === id) as StandingJob;
const alertsFor = (s: State, prefix: string) => s.alerts.filter((a) => a.key?.startsWith(prefix));

describe("CC-361: standing jobs with one owner each", () => {
  it("AC3: Guardian creates a job; with no owner it shows Needs an owner; only Guardian can create", () => {
    const s = clean();
    expect(createJob(s, FAMILY, { title: "Sort Elder's post", repeat: "weekly", firstDue: day(s, 2) })).toBeNull();
    const j = createJob(s, GUARDIAN, { title: "Sort Elder's post", repeat: "weekly", firstDue: day(s, 2) })!;
    expect(jobState(s, j)).toBe("needsOwner");
    expect(STATE_LABEL.needsOwner).toBe(NEEDS_OWNER);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created", resource: "a standing job" });
    expect(jobProblem(s, { title: " ", repeat: "weekly", firstDue: day(s, 2) })).toMatch(/short name/);
    expect(jobProblem(s, { title: "x", repeat: "weekly", firstDue: day(s, -1) })).toMatch(/today or a day ahead/);
  });

  it("AC3: Guardian asks one person to take it on; they get one notice and can adopt it", () => {
    const s = clean();
    const j = createJob(s, GUARDIAN, { title: "Sort Elder's post", repeat: "weekly", firstDue: day(s, 2) })!;
    expect(askAdopt(s, GUARDIAN, j.id, CAREGIVER)).toBe(false);
    expect(askAdopt(s, GUARDIAN, j.id, FAMILY)).toBe(true);
    expect(alertsFor(s, `job-adopt-${j.id}`)).toHaveLength(1);
    expect(alertsFor(s, `job-adopt-${j.id}`)[0].link).toBe("/app/family/jobs");
    expect(adoptJob(s, FAMILY, j.id)).toBe(true);
    expect(job(s, j.id).ownerId).toBe(FAMILY);
    expect(job(s, j.id).adoptAskedTo).toBeUndefined();
    expect(jobState(s, j)).toBe("onTrack");
  });

  it("AC1: the due round is the owner's task on the day; AC2: ticking it schedules the next round once", () => {
    const s = clean();
    const j = createJob(s, GUARDIAN, { title: "Call the pharmacy", repeat: "monthly", firstDue: day(s, 0), ownerId: FAMILY })!;
    expect(alertsFor(s, `job-new-${j.id}`)).toHaveLength(1);
    expect(myRounds(s, FAMILY).map((x) => x.job.id)).toEqual([j.id]);
    expect(myRounds(s, GUARDIAN)).toEqual([]);
    expect(markDone(s, GUARDIAN, j.id)).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(markDone(s, FAMILY, j.id)).toBe(true);
    expect(job(s, j.id).rounds).toHaveLength(2);
    expect(currentRound(job(s, j.id))!.due).toBe(nextDue(day(s, 0), "monthly"));
    expect(markDone(s, FAMILY, j.id)).toBe(true);
    expect(job(s, j.id).rounds).toHaveLength(3);
    expect(jobList(s, GUARDIAN)[0].job.rounds[0].doneBy).toBe(FAMILY);
  });

  it("repeats: weekly is 7 days, monthly keeps the day (31st clamps to the month's end), quarterly is 3 months", () => {
    expect(nextDue("2026-12-08", "weekly")).toBe("2026-12-15");
    expect(nextDue("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(nextDue("2026-02-28", "monthly", 31)).toBe("2026-03-31");
    expect(nextDue("2026-11-30", "quarterly")).toBe("2027-02-28");
  });

  it("Elder and caregivers never see standing jobs", () => {
    const s = noon();
    expect(can(s, ELDER, "read", "standingJobs")).toBe(false);
    expect(can(s, CAREGIVER, "read", "standingJobs")).toBe(false);
    expect(jobList(s, CAREGIVER)).toEqual([]);
    expect(myRounds(s, ELDER)).toEqual([]);
  });
});

describe("CC-362: hand back and cover once", () => {
  it("AC1: the owner hands a job back; it shows Needs an owner and Guardian gets one notice", () => {
    const s = clean();
    const j = createJob(s, GUARDIAN, { title: "Sort Elder's post", repeat: "weekly", firstDue: day(s, 3), ownerId: FAMILY })!;
    expect(handBack(s, GUARDIAN, j.id)).toBe(false);
    expect(handBack(s, FAMILY, j.id)).toBe(true);
    expect(jobState(s, j)).toBe("needsOwner");
    const notes = s.alerts.filter((a) => a.key?.startsWith(`job-back-${j.id}`));
    expect(notes).toHaveLength(1);
    expect(notes[0].to).toEqual(["guardian"]);
  });

  it("AC2: the owner asks for cover; someone accepts; only that round moves, and the owner keeps the job after", () => {
    const s = clean();
    const j = createJob(s, GUARDIAN, { title: "Sort Elder's post", repeat: "weekly", firstDue: day(s, 1), ownerId: FAMILY })!;
    expect(askCover(s, FAMILY, j.id)).toBe(true);
    expect(jobState(s, j)).toBe("needsCover");
    expect(STATE_LABEL.needsCover).toBe(NEEDS_COVER);
    expect(acceptCover(s, CAREGIVER, j.id)).toBe(false);
    expect(acceptCover(s, GUARDIAN, j.id)).toBe(true);
    expect(jobState(s, j)).toBe("onTrack");
    expect(alertsFor(s, `job-covered-${j.id}`)).toHaveLength(1);
    nextDay(s);
    expect(myRounds(s, GUARDIAN).map((x) => x.job.id)).toEqual([j.id]);
    expect(myRounds(s, FAMILY)).toEqual([]);
    expect(markDone(s, GUARDIAN, j.id)).toBe(true);
    expect(currentRound(job(s, j.id))!.coverBy).toBeUndefined();
    expect(job(s, j.id).ownerId).toBe(FAMILY);
  });
});

describe("CC-363: Guardian sees the gaps", () => {
  it("AC1, AC2: every job with owner, next due and state; overdue first", () => {
    const s = noon();
    const list = jobList(s, GUARDIAN);
    expect(list.map((x) => x.job.id)).toEqual(["job-pharmacy", "job-post", "job-eyes"]);
    expect(list.map((x) => STATE_LABEL[x.state])).toEqual([OVERDUE, NEEDS_OWNER, ON_TRACK]);
    expect(gapCount(s, GUARDIAN)).toBe(2);
  });

  it("AC3: Nudge sends the owner one reminder, at most once a day per round", () => {
    const s = noon();
    expect(nudgeOwner(s, FAMILY, "job-pharmacy").ok).toBe(false);
    expect(nudgeOwner(s, GUARDIAN, "job-eyes").ok).toBe(false);
    expect(nudgeOwner(s, GUARDIAN, "job-pharmacy")).toEqual({ ok: true });
    expect(nudgeOwner(s, GUARDIAN, "job-pharmacy")).toEqual({ ok: false, reason: NUDGE_REFUSED });
    expect(alertsFor(s, "job-nudge-job-pharmacy")).toHaveLength(1);
    expect(alertsFor(s, "job-nudge-job-pharmacy")[0].to).toEqual(["family"]);
    nextDay(s);
    expect(nudgeOwner(s, GUARDIAN, "job-pharmacy").ok).toBe(true);
  });

  it("Guardian ends a job; it leaves the list, and the access log stays whole", () => {
    const s = noon();
    expect(endJob(s, FAMILY, "job-post")).toBe(false);
    expect(endJob(s, GUARDIAN, "job-post")).toBe(true);
    expect(jobList(s, GUARDIAN).map((x) => x.job.id)).not.toContain("job-post");
    expect(lastAudit(s)).toMatchObject({ action: "removed", resource: "a standing job" });
    expect(s.audit.every((a) => !a.resource.includes("pharmacy"))).toBe(true);
    expect(verifyChain(s.audit).ok).toBe(true);
  });
});
