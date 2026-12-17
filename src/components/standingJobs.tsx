import { useState, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, BellRing, CheckCircle2, ListTodo, Repeat } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member, todayOf } from "../data/selectors";
import type { JobRepeat, StandingJob } from "../data/types";
import {
  NUDGE_REFUSED, REPEATS, STATE_LABEL, TITLE_MAX, canCover, currentRound, doerOf, jobList, jobPeople, jobProblem, lastDone, myRounds,
  repeatLabel, type JobState,
} from "../data/standingJobs";
import { can, roleOf } from "../data/policy";
import { addDays, fmtShortDay, ymd } from "../lib/time";
import { Avatar, EmptyState, MotionIcon, Sheet, useToast } from "./ui";
import "./sprint46.css";

const TONE: Record<JobState, string> = { overdue: "bad", needsCover: "warn", needsOwner: "warn", onTrack: "ok" };

/* ---------------- CC-361: on Family member's home ---------------- */

/** The standing-job rounds that are this person's to do today or earlier, each with a tick. Nothing shows otherwise. */
export function MyJobRounds() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const rounds = myRounds(state, me);
  if (!rounds.length) return null;
  return (
    <section className="panel stack sj-mine" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="sj-mine-title">
      <h2 id="sj-mine-title" className="section-title"><MotionIcon icon={Repeat} size={18} /> Standing jobs for you</h2>
      {rounds.map(({ job, round }) => (
        <div key={job.id} className="row sj-mine-row">
          <span className="grow"><b>{job.title}</b> <span className="muted small">{round.due < todayOf(state) ? `was due ${fmtShortDay(round.due)}` : "due today"}{round.coverBy ? " (you're covering)" : ""}</span></span>
          <button className="btn secondary sm" onClick={() => { actions.markJobDone(job.id); toast("Done. The next one is on the list."); }}><CheckCircle2 size={16} aria-hidden="true" /> Done</button>
        </div>
      ))}
    </section>
  );
}

/* ---------------- CC-361 – CC-363: the standing jobs page ---------------- */

/** Guardian's and Family member's list of standing jobs: who owns each, when it's next due, and where the gaps are. */
export function StandingJobsPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const guardian = roleOf(state, me) === "guardian";
  // Sprint 56, CC-368: the load board's suggestion opens the new job form with the task's name filled in.
  const prefill = ((useLocation().state as { newJob?: string } | null)?.newJob ?? "").slice(0, TITLE_MAX);
  const [creating, setCreating] = useState(guardian && !!prefill);
  const list = jobList(state, me);

  return (
    <div className="page narrow stack sj-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      <div className="page-head">
        <div><p className="page-kicker">Standing jobs</p><h1>Jobs that come round again</h1></div>
        {guardian && <button className="btn" onClick={() => setCreating(true)}>New standing job</button>}
      </div>
      <p className="muted small">Things that need doing every week, month or three months. Each has one owner, and when it's done the next one is scheduled.</p>

      {!can(state, me, "read", "standingJobs") ? (
        <EmptyState icon={ListTodo} text="Standing jobs are for Guardian and family." />
      ) : list.length === 0 ? (
        <EmptyState icon={ListTodo} text="No standing jobs yet." action={guardian ? "New standing job" : undefined} onAction={() => setCreating(true)} />
      ) : (
        <ul className="sj-list" aria-label="Standing jobs">
          {list.map((x) => <JobRow key={x.job.id} job={x.job} state={x.state} me={me} guardian={guardian} />)}
        </ul>
      )}

      {creating && <CreateJobSheet initialTitle={prefill} onClose={() => setCreating(false)} />}
    </div>
  );
}

function JobRow({ job, state: js, me, guardian }: { job: StandingJob; state: JobState; me: string; guardian: boolean }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const r = currentRound(job);
  const doer = doerOf(job, r);
  const owner = job.ownerId ? member(state, job.ownerId) : undefined;
  const done = lastDone(job);
  const mine = job.ownerId === me;
  const today = todayOf(state);
  const nudgedToday = !!r?.nudged?.includes(today);
  return (
    <li className={`panel flat sj-job ${TONE[js]}`}>
      <div className="row sj-job-head">
        <span className="grow"><b>{job.title}</b><span className="muted small sj-job-rule"> {repeatLabel(job.repeat)}</span></span>
        <span className={`sj-state ${TONE[js]}`}>{STATE_LABEL[js]}</span>
      </div>
      <div className="row wrap sj-job-meta small">
        {owner ? <span className="row sj-owner"><Avatar m={owner} size={24} /> {owner.short}</span> : <span className="muted">No owner</span>}
        {r && <span>Next due {fmtShortDay(r.due)}</span>}
        {r?.coverBy && <span>Covered once by {member(state, r.coverBy)?.short ?? "someone"}</span>}
        {done && <span className="muted">Last done {fmtShortDay(done.due)} by {member(state, done.doneBy ?? "")?.short ?? "someone"}</span>}
        {job.adoptAskedTo && !job.ownerId && <span className="muted">Asked {member(state, job.adoptAskedTo)?.short ?? "someone"}</span>}
      </div>
      <div className="row wrap sj-actions" style={{ "--gap": "8px" } as CSSProperties}>
        {!job.ownerId && jobPeople(state).some((m) => m.id === me) && <button className="btn secondary sm" onClick={() => { actions.adoptJob(job.id); toast(`You own ${job.title} now`); }}>I'll take it on</button>}
        {r && doer === me && r.due <= today && <button className="btn secondary sm" onClick={() => { actions.markJobDone(job.id); toast("Done. The next one is on the list."); }}><CheckCircle2 size={16} aria-hidden="true" /> Done</button>}
        {mine && r && !r.coverBy && !r.coverAskedAt && <button className="btn ghost sm" onClick={() => { actions.askJobCover(job.id); toast("Asked the family to cover this once"); }}>Ask someone to cover once</button>}
        {mine && r?.coverAskedAt && !r.coverBy && <span className="muted small">Asked for cover</span>}
        {canCover(state, me, job) && <button className="btn secondary sm" onClick={() => { actions.acceptJobCover(job.id); toast(`You're covering ${job.title} on ${fmtShortDay(r!.due)}`); }}>I'll cover it</button>}
        {mine && <button className="btn ghost sm" onClick={() => { actions.handBackJob(job.id); toast("Handed back. Guardian will find a new owner."); }}>Hand it back</button>}
        {guardian && js === "overdue" && doer && doer !== me && (
          <button className="btn secondary sm" onClick={() => { if (nudgedToday) { toast(NUDGE_REFUSED); return; } actions.nudgeJobOwner(job.id); toast(`Nudged ${member(state, doer)?.short ?? "them"}`); }}><BellRing size={16} aria-hidden="true" /> Nudge {member(state, doer)?.short ?? "owner"}</button>
        )}
        {guardian && !job.ownerId && <button className="btn ghost sm" onClick={() => setAsking(true)}>Ask someone to take it</button>}
        {guardian && <button className="btn ghost sm" onClick={() => { actions.endJob(job.id); toast("Standing job ended"); }}>End job</button>}
      </div>
      {asking && (
        <Sheet title={`Who should take on ${job.title}?`} onClose={() => setAsking(false)}>
          <div className="stack" style={{ "--gap": "10px" } as CSSProperties}>
            {jobPeople(state).filter((m) => m.id !== me).map((m) => (
              <button key={m.id} className="btn lg block secondary row" onClick={() => { actions.askAdoptJob(job.id, m.id); setAsking(false); toast(`Asked ${m.short}`); }}><Avatar m={m} size={28} /> {m.short}</button>
            ))}
          </div>
        </Sheet>
      )}
    </li>
  );
}

/** CC-361 AC3: Guardian makes a job: a title, how often, the first due day, and an owner if they know one. */
function CreateJobSheet({ onClose, initialTitle = "" }: { onClose: () => void; initialTitle?: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const today = todayOf(state);
  const [title, setTitle] = useState(initialTitle);
  const [repeat, setRepeat] = useState<JobRepeat>("monthly");
  const [firstDue, setFirstDue] = useState(ymd(addDays(new Date(`${today}T12:00:00`), 7)));
  const [ownerId, setOwnerId] = useState("");
  const [error, setError] = useState("");
  const submit = () => {
    const input = { title: title.trim(), repeat, firstDue, ...(ownerId ? { ownerId } : {}) };
    const problem = jobProblem(state, input);
    if (problem) { setError(problem); return; }
    actions.createJob(input);
    toast(ownerId ? `${input.title} is with ${member(state, ownerId)?.short ?? "them"}` : `${input.title} needs an owner`);
    onClose();
  };
  return (
    <Sheet title="New standing job" onClose={onClose}>
      <form className="stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="New standing job" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="field"><span>What needs doing</span><input className="input" maxLength={TITLE_MAX} value={title} placeholder="Book Elder's eye check-up" onChange={(e) => setTitle(e.target.value)} required /></label>
        <label className="field"><span>How often</span>
          <select className="input" value={repeat} onChange={(e) => setRepeat(e.target.value as JobRepeat)}>
            {REPEATS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </label>
        <label className="field"><span>First due</span><input className="input" type="date" min={today} value={firstDue} onChange={(e) => setFirstDue(e.target.value)} required /></label>
        <label className="field"><span>Owner</span>
          <select className="input" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">No one yet</option>
            {jobPeople(state).map((m) => <option key={m.id} value={m.id}>{m.short}</option>)}
          </select>
        </label>
        {error && <p className="small wc-warn" role="alert">{error}</p>}
        <button className="btn lg block">Save standing job</button>
      </form>
    </Sheet>
  );
}
