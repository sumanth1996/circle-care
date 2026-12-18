import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, ChevronRight, Clock, ExternalLink, GraduationCap, ListChecks, Trash2, UserCheck } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf, todayOf } from "../data/selectors";
import { onShift } from "../data/policy";
import { phiHint } from "../data/everyday";
import { nextVisit } from "../data/asNeeded";
import {
  HOWTO_HINT_INTRO, HOWTO_MAX, LINK_NOTE, canFlag, canSeeTask, howToDisclaimer, linkProblem, taskView, trainees,
} from "../data/training";
import { GUARDIAN } from "../data/demo";
import type { CareTask } from "../data/types";
import { EmptyState, IconTile, Sheet, taskIcons, useToast } from "./ui";
import { EXAMPLES } from "../data/examples"; // Sprint 57, CC-536
import { HealthHint } from "./chat";
import { fmtShortDay, fmtTime } from "../lib/time";
import "./sprint32.css";
import { TaskToday } from "./sprint47"; // Sprint 47, CC-386, CC-367
import { QuickReplies } from "./sprint48"; // Sprint 48, CC-423
import { DeleteButton } from "./sprint49"; // Sprint 49, CC-429
import { BulkDonePanel, ChecklistChip, TaskChangeSection, TaskChecklistSection } from "./sprint51"; // Sprint 51
import { BulkMovePanel } from "./sprint53"; // Sprint 53, CC-452

const WHO: Record<string, string> = { caregiver: "Caregiver", elder: "Elder" };
const OFTEN: Record<CareTask["recurrence"], string> = { daily: "Every day", weekdays: "Weekdays", weekends: "Weekends", once: "Once" };
const whoDoes = (s: Parameters<typeof nameOf>[0], t: CareTask) => WHO[t.assignee] ?? nameOf(s, t.assignee);

/** CC-282: a page per care task, with the steps Guardian added, who was shown how (CC-284), and asking for training (CC-283). */
export function TaskPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const { id = "" } = useParams();
  const me = meId(state.persona);
  const v = taskView(state, me, id);
  const seen = v?.task.id;

  useEffect(() => { if (seen) actions.logView("a care task's steps"); }, [actions, seen]);

  if (!v) {
    const offShift = state.persona === "caregiver" && !onShift(state, me);
    return (
      <div className="page narrow stack" style={{ "--gap": "16px" } as CSSProperties}>
        <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
        <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties}>
          <Clock size={26} color="var(--muted)" />
          <b>{offShift ? "Available while you're on shift" : "This task isn't available"}</b>
          <p className="muted small">{offShift ? "Care tasks and their steps show once you check in for a visit." : "It may have been removed, or Elder's sharing choices keep it private right now."}</p>
        </section>
      </div>
    );
  }
  const t = v.task;
  return (
    <div className="page narrow stack task-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      <div className="page-head">
        <div className="row" style={{ "--gap": "12px" } as CSSProperties}>
          <IconTile icon={taskIcons[t.icon] ?? BookOpen} color="var(--care)" size={44} />
          <div><p className="page-kicker">Care task</p><h1>{t.title}</h1><p className="muted small" style={{ margin: 0 }}>{t.recurrence === "once" && t.date ? fmtShortDay(t.date) : OFTEN[t.recurrence]} at {fmtTime(t.time)} · {whoDoes(state, t)}</p></div>
        </div>
      </div>
      <TaskToday taskId={t.id} />
      {/* CC-423: one-tap replies to the family chat, marked as from this task. */}
      <QuickReplies taskId={t.id} />
      {/* Sprint 51: the task's checklist (CC-494), and changes with their history (CC-433). */}
      <TaskChecklistSection task={t} />
      <HowToSection task={t} />
      <TrainingSection task={t} />
      <TaskChangeSection task={t} />
    </div>
  );
}

/** CC-282: "How to do it. Added by Guardian", the disclaimer, and one link that opens outside the app. */
function HowToSection({ task }: { task: CareTask }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const isGuardian = me === GUARDIAN;
  const h = task.howTo;
  const [editing, setEditing] = useState(false);
  const [remove, setRemove] = useState(false);
  return (
    <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="howto-h">
      <div className="row between">
        <h2 id="howto-h" className="notes-h" style={{ margin: 0 }}>How to do it</h2>
        {isGuardian && !editing && <button className="btn secondary sm" onClick={() => setEditing(true)}>{h ? "Change steps" : "Add steps"}</button>}
      </div>
      {editing ? <HowToForm task={task} onDone={(saved) => { setEditing(false); if (saved) toast("Steps saved"); }} /> : h ? (
        <>
          <p className="tiny" style={{ margin: 0 }}>Added by {nameOf(state, h.by)} · {fmtShortDay(h.updatedAt ?? h.at)}</p>
          <p className="task-howto">{h.text}</p>
          {h.link && (
            <div className="stack" style={{ "--gap": "4px" } as CSSProperties}>
              <a className="task-link" href={h.link} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} aria-hidden="true" /> {h.link}</a>
              <span className="tiny">{LINK_NOTE}</span>
            </div>
          )}
          <p className="small task-disclaimer">{howToDisclaimer(nameOf(state, h.by))}</p>
          {isGuardian && <button className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => setRemove(true)}><Trash2 size={16} /> Remove steps</button>}
        </>
      ) : <p className="muted small" style={{ margin: 0 }}>{isGuardian ? "Add the steps the care team showed you, so everyone who does this task does it the same way." : "No steps yet. Guardian can add the ones the care team showed her."}</p>}
      {remove && (
        <Sheet title="Remove these steps?" onClose={() => setRemove(false)}>
          <div className="stack">
            <p>They leave the task for everyone. The task itself stays.</p>
            <button className="btn lg block danger" onClick={() => { actions.removeHowTo(task.id); setRemove(false); toast("Steps removed"); }}>Remove steps</button>
            <button className="btn lg block plain" onClick={() => setRemove(false)}>Keep them</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

function HowToForm({ task, onDone }: { task: CareTask; onDone: (saved: boolean) => void }) {
  const { state, actions } = useStore();
  const [text, setText] = useState(task.howTo?.text ?? "");
  const [link, setLink] = useState(task.howTo?.link ?? "");
  const [error, setError] = useState("");
  const [hint, setHint] = useState<string[] | null>(null);
  const save = () => { actions.saveHowTo(task.id, { text: text.trim(), link: link.trim() || undefined }); setHint(null); onDone(true); };
  const submit = () => {
    if (!text.trim()) { setError("Write the steps first."); return; }
    const bad = linkProblem(link);
    if (bad) { setError(bad); return; }
    setError("");
    const spotted = phiHint(state, text);
    if (spotted.length) setHint(spotted);
    else save();
  };
  return (
    <form className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Steps for this task" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <label className="field"><span>Steps</span>
        <textarea className="input" rows={5} maxLength={HOWTO_MAX} aria-label="Steps" value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: 1. Lock the wheelchair brakes. 2. Stand facing Elder…" />
      </label>
      <label className="field"><span>Link (optional)</span>
        <input className="input" type="url" inputMode="url" aria-label="Link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
        <span className="tiny">One link, for example a video the care team shared. It must start with https://</span>
      </label>
      {error && <p className="small help-warn" role="alert">{error}</p>}
      <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
        <button className="btn" disabled={!text.trim()}>Save steps</button>
        <button type="button" className="btn ghost" onClick={() => onDone(false)}>Cancel</button>
      </div>
      {hint && <HealthHint text={text.trim()} spotted={hint} canNote={false} onNote={() => undefined} onSend={save} onEdit={() => setHint(null)} sendLabel="Save anyway" intro={HOWTO_HINT_INTRO} noNoteText="Edit it to leave the medicine or dose out, or save it anyway." />}
    </form>
  );
}

/** CC-283, CC-284: ask to be shown how, and Guardian's record of who was shown. Others can read it, not change it. */
function TrainingSection({ task }: { task: CareTask }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const isGuardian = me === GUARDIAN;
  const v = taskView(state, me, task.id)!;
  const people = trainees(state);
  const [who, setWho] = useState(v.flaggedBy[0] ?? people.find((m) => m.id !== GUARDIAN)?.id ?? "");
  const [date, setDate] = useState(todayOf(state));
  const [recording, setRecording] = useState(false);
  const today = todayOf(state);

  const flag = () => {
    const booked = !!nextVisit(state, GUARDIAN);
    actions.flagTraining(task.id);
    toast(booked ? "Added to the questions for the next doctor visit" : "It joins the next doctor visit once one is booked");
  };

  return (
    <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="train-h">
      <h2 id="train-h" className="notes-h" style={{ margin: 0 }}>Training</h2>
      {v.shown.length > 0 ? (
        <ul className="task-shown" aria-label="Shown how">
          {v.shown.map((x) => (
            <li key={x.personId}>
              <UserCheck size={18} color="var(--green)" aria-hidden="true" />
              <span className="grow">Shown how: {nameOf(state, x.personId)}, {fmtShortDay(x.date)}</span>
              {isGuardian && <button className="btn plain sm" aria-label={`Remove ${nameOf(state, x.personId)}'s record`} onClick={() => { actions.removeShown(task.id, x.personId); toast("Record removed"); }}><Trash2 size={16} /></button>}
            </li>
          ))}
        </ul>
      ) : <p className="muted small" style={{ margin: 0 }}>Nobody has been recorded as shown how yet.</p>}

      {isGuardian && v.flaggedBy.length > 0 && <p className="small" style={{ margin: 0 }}>Asked to be shown: {v.flaggedBy.map((id) => nameOf(state, id)).join(", ")}</p>}

      {canFlag(state, me) && me !== GUARDIAN && (v.flagged ? (
        <div className="stack" style={{ "--gap": "8px" } as CSSProperties}>
          <p className="small task-flagged" role="status">You asked to be shown how. It's on the questions for the next doctor visit, seen by Elder, Guardian and you.</p>
          <button className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => { actions.unflagTraining(task.id); toast("Taken back"); }}>Take it back</button>
        </div>
      ) : (
        <div className="stack" style={{ "--gap": "6px" } as CSSProperties}>
          <button className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={flag}><GraduationCap size={18} /> I'd like training on this</button>
          <p className="tiny" style={{ margin: 0 }}>“Can someone show us how to do this?” goes on the next doctor visit's questions. Only Elder, Guardian and you see it unless Elder shares it.</p>
        </div>
      ))}

      {isGuardian && !recording && <button className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={() => setRecording(true)}><UserCheck size={16} /> Record who was shown</button>}
      {isGuardian && recording && (
        <form className="stack" style={{ "--gap": "8px" } as CSSProperties} aria-label="Record who was shown how" onSubmit={(e) => {
          e.preventDefault();
          if (!who || !date || date > today) return;
          actions.recordShown(task.id, who, date);
          setRecording(false);
          toast(`Recorded. ${nameOf(state, who)}'s request is cleared`);
        }}>
          <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
            <label className="field grow"><span>Who</span>
              <select className="input" aria-label="Who was shown" value={who} onChange={(e) => setWho(e.target.value)}>
                {people.map((m) => <option key={m.id} value={m.id}>{m.id === GUARDIAN ? "Me" : m.short}</option>)}
              </select>
            </label>
            <label className="field grow"><span>When</span><input className="input" type="date" aria-label="When they were shown" max={today} value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          </div>
          <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
            <button className="btn" disabled={!who || !date}>Save record</button>
            <button type="button" className="btn ghost" onClick={() => setRecording(false)}>Cancel</button>
          </div>
        </form>
      )}
      {!isGuardian && <p className="tiny" style={{ margin: 0 }}>Only Guardian records who was shown how.</p>}
    </section>
  );
}

/** Guardian's list of every care task, each opening its page. */
export function CareTasksPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const today = todayOf(state);
  const tasks = canSeeTask(state, me)
    ? state.tasks.filter((t) => t.recurrence !== "once" || (t.date ?? "") >= today).sort((a, b) => a.time.localeCompare(b.time))
    : [];
  return (
    <div className="page narrow stack" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      <div className="page-head"><div><p className="page-kicker">Elder's care</p><h1>Care tasks</h1></div></div>
      <p className="muted small">Open a task to add the steps the care team showed you, record who was shown how, and see who asked for training.</p>
      {/* Sprint 51, CC-451: tick several of today's tasks and mark them done together. */}
      <BulkDonePanel />
      {/* Sprint 53, CC-452: move several to another day, or hand them to someone, all or nothing. */}
      <BulkMovePanel />
      <ul className="task-rows" aria-label="Care tasks">
        {tasks.map((t) => {
          const asks = (t.trainingFlags ?? []).length;
          return (
            <li key={t.id}>
              <Link className="panel" to={`/app/${state.persona}/tasks/${t.id}`}>
                <IconTile icon={taskIcons[t.icon] ?? BookOpen} color="var(--care)" />
                <span className="grow">
                  <span className="list-title" style={{ display: "block" }}>{t.title}</span>
                  <span className="list-sub">{OFTEN[t.recurrence]} at {fmtTime(t.time)} · {whoDoes(state, t)}{t.howTo ? " · Has steps" : ""}{asks ? ` · ${asks} asked for training` : ""}</span>
                  <ChecklistChip task={t} />
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
              {/* CC-429: delete moves the task to Recently deleted for 30 days. */}
              <div className="task-del"><DeleteButton kind="task" id={t.id} title={t.title} /></div>
            </li>
          );
        })}
      </ul>
      {/* Sprint 57, CC-536: Guardian's empty list shows a purpose line and examples; "Add my own" opens the routine form. */}
      {tasks.length === 0 && (state.persona === "guardian"
        ? <EmptyState icon={ListChecks} text="No care tasks yet." action="Add a care task" to="/app/guardian/meds?add=routine" examples={EXAMPLES.tasks} />
        : <p className="muted">No care tasks yet.</p>)}
      <Link className="link" to={`/app/${state.persona}/checklists`}>Checklists</Link>
      <Link className="link" to={`/app/${state.persona}/recently-deleted`}>Recently deleted</Link>
    </div>
  );
}
