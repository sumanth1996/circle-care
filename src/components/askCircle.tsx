import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { HandHeart, Undo2, Users } from "lucide-react";
import { useStore } from "../data/store";
import { member, nameOf, tasksFor, todayOf } from "../data/selectors";
import { phiHint } from "../data/everyday";
import { HELP_NOTE_MAX, askCirclePeople, canAskShift, canAskTask, helpCandidates, isAsk, shiftAsk, taskAsk } from "../data/help";
import { TYPE_LABEL } from "../data/rota";
import type { HelpRequest, RotaShift } from "../data/types";
import { fmtShortDay, fmtTime } from "../lib/time";
import { Avatar, IconTile, Sheet, useToast } from "./ui";
import { HealthHint } from "./chat";
import "./askCircle.css";

// Sprint 41, CC-149 "Ask the circle for help". While she's checked in, Caregiver can ask the circle to cover a care task
// on today's list or one of her upcoming rota shifts. The ask goes to the people Guardian picks, the first "I'll do it"
// wins, and the task or shift moves to that person. The buttons only show while she's checked in (AC5).

type Target = { kind: "task"; id: string; title: string; when: string } | { kind: "shift"; id: string; title: string; when: string };

/** The sheet opens from a button inside a task row, and a task row is a <label>. Drawn into the body instead, so a click
 * inside the sheet can never reach the row and tick or open something on it. */
const OnTop = ({ children }: { children: ReactNode }) => (typeof document === "undefined" ? <>{children}</> : createPortal(children, document.body));

/** AC1, AC2: the ask, with an optional note of up to 280 characters that gets the same health-detail check as the Help board. */
function AskSheet(props: { target: Target; onClose: () => void }) {
  return <OnTop><AskSheetBody {...props} /></OnTop>;
}

function AskSheetBody({ target, onClose }: { target: Target; onClose: () => void }) {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [hint, setHint] = useState<string[] | null>(null);
  const noteId = useId();
  const people = askCirclePeople(state).filter((id) => id !== me);
  const names = people.map((id) => member(state, id)?.short ?? nameOf(state, id));
  const send = () => {
    actions.askCircle(target.kind === "task" ? { taskId: target.id, note } : { shiftId: target.id, note });
    onClose();
    toast("Asked the circle. Guardian has been told.");
  };
  const submit = () => {
    const spotted = phiHint(state, note);
    if (spotted.length) setHint(spotted);
    else send();
  };

  if (hint) {
    return (
      <HealthHint text={note.trim()} spotted={hint} canNote={false} onNote={() => undefined} onSend={send} onEdit={() => setHint(null)}
        sendLabel="Ask anyway" intro="Your ask goes to the people Guardian picked. Health details are safer on Elder's record, where her sharing choices decide who sees them."
        noNoteText="Edit the note to leave the health detail out, or ask anyway." />
    );
  }

  return (
    <Sheet title="Ask the circle to cover" onClose={onClose}>
      <form className="stack" style={{ "--gap": "14px" } as CSSProperties} onSubmit={(e) => { e.preventDefault(); if (people.length) submit(); }}>
        <div className="ask-what">
          <IconTile icon={HandHeart} color="var(--care)" size={44} />
          <span className="grow">
            <span className="list-title" style={{ display: "block" }}>{target.title}</span>
            <span className="list-sub">{target.when}</span>
          </span>
        </div>
        <div className="field">
          <label htmlFor={noteId}>Note for the circle (optional)</label>
          <textarea id={noteId} className="input" rows={3} maxLength={HELP_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I need to leave by noon today" />
          <span className="tiny">{note.length} of {HELP_NOTE_MAX} characters</span>
        </div>
        {people.length ? (
          <p className="small ask-who"><Users size={16} aria-hidden="true" /> {names.join(", ")} will see it, and Guardian and Elder.</p>
        ) : (
          <p className="small ask-who">Guardian hasn't picked anyone to ask yet. Call Guardian instead.</p>
        )}
        <button className="btn lg block" disabled={!people.length}><HandHeart size={20} aria-hidden="true" /> Send to the circle</button>
        <p className="tiny center">Guardian is told. The first person to say “I'll do it” gets it, and you'll see who.</p>
      </form>
    </Sheet>
  );
}

/** AC1: the button on a task on today's list. Hidden when she's not checked in, the task is done or it's asked already. */
export function AskTaskButton({ taskId, title, time, look = "icon" }: { taskId: string; title: string; time: string; look?: "icon" | "link" }) {
  const { state, me } = useStore();
  const [open, setOpen] = useState(false);
  if (!canAskTask(state, me, taskId)) return null;
  const label = `Ask the circle to cover this: ${title}`;
  return (
    <>
      {look === "icon"
        ? <button type="button" className="btn sm ghost" aria-label={label} title="Ask the circle to cover this" onClick={(e) => { e.preventDefault(); setOpen(true); }}><HandHeart size={16} aria-hidden="true" /></button>
        : <button type="button" className="link cg-now-link" aria-label={label} onClick={() => setOpen(true)}><HandHeart size={15} aria-hidden="true" /> Ask the circle to cover this</button>}
      {open && <AskSheet target={{ kind: "task", id: taskId, title, when: `Today at ${fmtTime(time)}` }} onClose={() => setOpen(false)} />}
    </>
  );
}

/** AC1: the button on one of her upcoming rota shifts, while she's checked in today. */
export function AskShiftButton({ shift }: { shift: RotaShift }) {
  const { state, me } = useStore();
  const [open, setOpen] = useState(false);
  if (!canAskShift(state, me, shift.id)) return null;
  const title = `Cover the ${TYPE_LABEL[shift.type].toLowerCase()} shift`;
  return (
    <>
      <button type="button" className="btn sm plain" aria-label={`Ask the circle to cover the ${fmtShortDay(shift.date)} shift`} onClick={() => setOpen(true)}><HandHeart size={14} aria-hidden="true" /> Ask the circle</button>
      {open && <AskSheet target={{ kind: "shift", id: shift.id, title, when: `${fmtShortDay(shift.date)}, ${fmtTime(shift.start)} to ${fmtTime(shift.end)}` }} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Where her ask stands: waiting, with Take back, or who has it (AC3). */
function AskStatus({ r }: { r: HelpRequest }) {
  const { state, actions, me } = useStore();
  const toast = useToast();
  if (r.status === "claimed" && r.claimedBy) {
    return <span className="ask-line taken"><Avatar m={member(state, r.claimedBy)} size={20} /> With {member(state, r.claimedBy)?.short ?? nameOf(state, r.claimedBy)}</span>;
  }
  return (
    <span className="ask-line">
      <HandHeart size={15} aria-hidden="true" /> {r.by === me ? "You asked the circle. No one has it yet." : `${nameOf(state, r.by)} asked the circle.`}
      {r.by === me && r.status === "open" && (
        <button type="button" className="link ask-back" onClick={(e) => { e.preventDefault(); actions.withdrawAsk(r.id); toast("Ask taken back"); }}><Undo2 size={14} aria-hidden="true" /> Take it back</button>
      )}
    </span>
  );
}

/** Under a task on today's list: her open ask on it. */
export function TaskAskLine({ taskId }: { taskId: string }) {
  const { state, me } = useStore();
  const r = taskAsk(state, taskId);
  return r && r.by === me && r.status === "open" ? <AskStatus r={r} /> : null;
}

/** Under one of her rota shifts: her open ask on it. Once someone takes it, the shift moves to their list. */
export function ShiftAskLine({ shiftId }: { shiftId: string }) {
  const { state, me } = useStore();
  const r = shiftAsk(state, shiftId);
  return r && r.by === me && r.status === "open" ? <AskStatus r={r} /> : null;
}

/** AC3: today's tasks someone in the circle took from her, and who has each. Finished ones go back to her Done list. */
export function CoveredTasks() {
  const { state, me } = useStore();
  const today = todayOf(state);
  const rows = tasksFor(state).flatMap((t) => {
    const r = taskAsk(state, t.task.id, today);
    return !t.log && r && r.by === me && r.status === "claimed" ? [{ t, r }] : [];
  });
  if (!rows.length) return null;
  return (
    <section className="cg-card ask-covered" aria-labelledby="ask-covered-h">
      <div className="cg-card-head"><h2 id="ask-covered-h" className="cg-h">Covered by the circle</h2></div>
      <ul className="ask-covered-list">
        {rows.map(({ t, r }) => (
          <li key={t.task.id}>
            <span className="grow"><b>{t.task.title}</b> <span className="muted">· {fmtTime(t.task.time)}</span></span>
            <AskStatus r={r} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** On the Help board, under her own ask: no "I'll do it" for the person who asked. */
export function MyAskNote({ r }: { r: HelpRequest }) {
  const { me } = useStore();
  if (!isAsk(r) || r.by !== me) return null;
  return <AskStatus r={r} />;
}

/** AC2: Guardian picks who a caregiver's ask goes to. Until she picks, it's everyone she can pick for help requests. */
export function AskCircleTo() {
  const { state, actions } = useStore();
  const toast = useToast();
  const people = helpCandidates(state);
  const picked = askCirclePeople(state);
  if (!people.length) return null;
  const toggle = (id: string, on: boolean) => {
    actions.setAskCircleTo(on ? [...picked, id] : picked.filter((x) => x !== id));
    toast("Saved");
  };
  return (
    <details className="panel ask-to">
      <summary><HandHeart size={18} aria-hidden="true" /> Who a caregiver can ask <span className="tiny">{picked.length ? picked.map((id) => member(state, id)?.short ?? nameOf(state, id)).join(", ") : "No one yet"}</span></summary>
      <p className="small muted">When a caregiver on shift asks the circle to cover a task or a shift, it goes to the people you tick here. You're told every time.</p>
      <div className="stack" style={{ "--gap": "6px" } as CSSProperties}>
        {people.map((m) => (
          <label key={m.id} className="row ask-to-row">
            <input type="checkbox" checked={picked.includes(m.id)} onChange={(e) => toggle(m.id, e.target.checked)} />
            <Avatar m={m} size={28} /> {m.name}
          </label>
        ))}
      </div>
    </details>
  );
}
