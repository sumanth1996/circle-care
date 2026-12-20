// Sprint 51: Calm Motion, Reach Me & Shared Changes. The screens for motion and glow (CC-497, CC-498), my best way to
// be reached (CC-499, CC-500), the history of changes to notes and tasks (CC-433) and chat edits (CC-477), marking
// several tasks done at once (CC-451), and shared checklists (CC-493, CC-494).
// Every rule lives in the data modules; these screens show what the rules allow and call the actions.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft, CheckCheck, CircleOff, ClipboardList, Feather, History, ListChecks, MessageCircle, Pencil, Phone, Plus, Sparkles,
  RotateCcw, Trash2, Undo2, X,
} from "lucide-react";
import { useStore } from "../data/store";
import { clock, meId, nameOf, tasksFor } from "../data/selectors";
import { can } from "../data/policy";
import type { CareNote, CareTask, MotionPick, Revision } from "../data/types";
import * as calm from "../data/calmMotion";
import * as reach from "../data/reachMe";
import * as rev from "../data/revisions";
import * as bulk from "../data/bulkTasks";
import * as lists from "../data/checklists";
import { canEditNote, canEditTask } from "../data/trash";
import { phiHint } from "../data/everyday";
import { fmtShortDay, fmtTime, relative, uid } from "../lib/time";
import { rememberMotion } from "../lib/motionPref"; // Sprint 62, CC-582
import { MotionIcon, Ring, Sheet, useToast } from "./ui";
// sprint51.css and calm-motion.css load with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-497, CC-498: motion and glow                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Whether this device asks for less motion, kept up to date if the person changes it while the app is open. */
function useDeviceReducesMotion() {
  const [reduces, setReduces] = useState(calm.deviceReducesMotion);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduces(q.matches);
    q.addEventListener?.("change", on);
    return () => q.removeEventListener?.("change", on);
  }, []);
  return reduces;
}

/**
 * Puts the signed-in member's motion pick on the page root (data-calm), so icons, the closing ring, the logo and
 * toasts follow it at once, and shows the one-time note when the device asked for less motion (CC-498).
 */
export function MotionRoot() {
  const { state, actions } = useStore();
  const me = state.members.find((m) => m.id === meId(state.persona));
  const reduces = useDeviceReducesMotion();
  const { motion } = calm.effectiveMotion(me, reduces);
  // Sprint 62, CC-582: the homepage reads the pick too, so its walkthrough follows the in-app switch.
  useEffect(() => { document.documentElement.dataset.calm = motion; rememberMotion(motion); }, [motion]);
  if (!calm.showMotionNote(me, reduces)) return null;
  return (
    <div className="cm-note" role="status" data-testid="motion-note">
      <Feather size={20} aria-hidden="true" />
      <p className="small">{calm.MOTION_NOTE}</p>
      <button type="button" className="btn plain sm" onClick={() => actions.dismissMotionNote()} aria-label="Close this note"><X size={16} aria-hidden="true" /></button>
    </div>
  );
}

const PICK_ICON = { full: Sparkles, calm: Feather, off: CircleOff } as const;

/** CC-497: Settings > Display. Full, Calm or Off, kept on the member and applied at once. */
export function DisplaySection({ large = false }: { large?: boolean }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = state.members.find((m) => m.id === meId(state.persona));
  const reduces = useDeviceReducesMotion();
  const now = calm.effectiveMotion(me, reduces);
  const pick = (v: MotionPick) => { actions.setMotion(v); toast(`Motion and glow: ${calm.MOTION_PICKS.find((p) => p.value === v)!.label}`); };
  return (
    <section className={`panel stack cm-section${large ? " big-targets" : ""}`} style={gap("12px")} aria-labelledby="cm-h">
      <div>
        <h2 id="cm-h" className={large ? "" : "notes-h"} style={{ margin: 0, fontSize: large ? "1.4em" : undefined }}>Display</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>How much icons, the closing ring and messages move and glow. It changes at once, only for you.</p>
      </div>
      <div className="cm-picks" role="radiogroup" aria-label="Motion and glow">
        {calm.MOTION_PICKS.map((p) => {
          const on = now.motion === p.value;
          return (
            <button key={p.value} type="button" role="radio" aria-checked={on} className="cm-pick" onClick={() => pick(p.value)} data-testid={`motion-${p.value}`}>
              <span className="cm-demo icon-tile" data-motion={p.value === "off" ? undefined : "pop"} aria-hidden="true"><MotionIcon icon={PICK_ICON[p.value]} size={18} /></span>
              <b>{p.label}{on && <span className="sr-only"> (selected)</span>}</b>
              <span className="cm-sub">{p.hint}</span>
            </button>
          );
        })}
      </div>
      {now.from === "device" && <p className="tiny" style={{ margin: 0 }}>Calm because your device asks for less motion. Pick one to choose for yourself.</p>}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-499, CC-500: my best way and hours to be reached                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

const WAY_ICON = { chat: MessageCircle, call: Phone, text: MessageCircle } as const;

/** CC-499: on my profile. Chat, call or text, and the hours, in my own time zone. No new number is asked for. */
export function ReachMePanel() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = state.members.find((m) => m.id === meId(state.persona));
  const [way, setWay] = useState(me?.reach?.way ?? "text");
  const [from, setFrom] = useState(me?.reach?.from ?? "09:00");
  const [until, setUntil] = useState(me?.reach?.until ?? "18:00");
  const [problem, setProblem] = useState<string | null>(null);
  if (!me) return null;
  const line = reach.reachLine(state, me.id, me.id);
  const save = (e: FormEvent) => {
    e.preventDefault();
    const p = reach.reachProblem({ way, from, until });
    setProblem(p);
    if (p) return;
    actions.setReach({ way, from, until });
    toast("Saved. Your circle sees it on your card.");
  };
  return (
    <section className="panel stack" style={gap("12px")} aria-labelledby="rm-h">
      <div>
        <h2 id="rm-h" className="notes-h" style={{ margin: 0 }}>Best way to reach me</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>Your circle sees this on your card, in their own time. It uses the number the circle already has: nothing new is asked for.</p>
      </div>
      <form className="stack" style={gap("12px")} onSubmit={save} noValidate>
        <div className="rm-ways" role="radiogroup" aria-label="Best way">
          {reach.WAYS.map((w) => {
            const Icon = WAY_ICON[w.value];
            return (
              <button key={w.value} type="button" role="radio" aria-checked={way === w.value} className="rm-way" onClick={() => setWay(w.value)}>
                <Icon size={18} aria-hidden="true" /> {w.label}
              </button>
            );
          })}
        </div>
        <div className="rm-hours">
          <div className="field"><label htmlFor="rm-from">From</label><input id="rm-from" className="input" type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="field"><label htmlFor="rm-until">Until</label><input id="rm-until" className="input" type="time" value={until} onChange={(e) => setUntil(e.target.value)} /></div>
        </div>
        {problem && <p className="small" role="alert" style={{ color: "var(--red)", margin: 0 }}>{problem}</p>}
        <div className="row wrap" style={gap("8px")}>
          <button type="submit" className="btn">Save</button>
          {me.reach && <button type="button" className="btn plain" onClick={() => { actions.clearReach(); toast("Removed from your card"); }}>Remove</button>}
        </div>
      </form>
      {line && <p className="small rm-preview" style={{ margin: 0 }} data-testid="reach-preview">On your card: <b>{line}</b></p>}
    </section>
  );
}

/** CC-500: the line on a circle card, in the reader's time zone. Nothing at all when there's no preference. */
export function ReachLine({ memberId }: { memberId: string }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const line = reach.reachLine(state, me, memberId);
  if (!line) return null;
  return <p className="small rm-line" aria-label={reach.reachLabel(state, me, memberId) ?? undefined} data-testid="reach-line">{line}</p>;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-433, CC-477: history of changes                                                                               */
/* ---------------------------------------------------------------------------------------------------------------- */

function RevisionRow({ r }: { r: Revision }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const keys = r.fields.filter((f) => f in r.before || f in r.after);
  // Sprint 54, CC-434: bring back the words before this change. Offered only to someone who may edit the note.
  const note = r.kind === "note" ? state.notes.find((n) => n.id === r.itemId) : undefined;
  const canRestore = !!note && typeof r.before.text === "string" && r.before.text !== note.text && canEditNote(state, meId(state.persona), note);
  return (
    <li className="hx-row">
      <div className="row between wrap" style={gap("6px")}>
        <b>{nameOf(state, r.by)}</b>
        <span className="tiny">{fmtShortDay(r.at)} at {fmtTime(new Date(r.at))}</span>
      </div>
      <p className="small" style={{ margin: "2px 0 0" }}>Changed: {rev.fieldsLine(r)}</p>
      {keys.length > 0 && (
        <dl className="hx-diff">
          {keys.map((k) => (
            <div key={k}>
              <dt>{rev.FIELD_LABEL[k] ?? k}</dt>
              <dd><span className="hx-was">{show(k, r.before[k])}</span> <span aria-hidden="true">→</span><span className="sr-only">changed to</span> <span className="hx-now">{show(k, r.after[k])}</span></dd>
            </div>
          ))}
        </dl>
      )}
      {canRestore && (
        <button type="button" className="btn sm secondary hx-restore" onClick={() => { actions.restoreNoteVersion(r.id); toast("Earlier version restored"); }}>
          <RotateCcw size={16} aria-hidden="true" /> Restore this version
        </button>
      )}
    </li>
  );
}

const show = (k: string, v?: string) => {
  if (v === undefined || v === "") return "(none)";
  if (k === "time" && /^\d\d:\d\d$/.test(v)) return fmtTime(v);
  if (k === "visibility") return v === "guardian" ? "Guardian only" : "Everyone";
  if (k === "recurrence") return ({ daily: "Every day", weekdays: "Weekdays", weekends: "Weekends", once: "Once" } as Record<string, string>)[v] ?? v;
  return v;
};

/** CC-433: a History button for one item. Shown only when the viewer can see the item and it has been changed. */
export function HistoryButton({ kind, itemId, title }: { kind: Revision["kind"]; itemId: string; title: string }) {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const me = meId(state.persona);
  const list = rev.historyFor(state, me, kind, itemId);
  if (!list.length) return null;
  return (
    <>
      <button type="button" className="btn sm plain hx-btn" onClick={() => setOpen(true)} aria-label={`History of changes: ${title.slice(0, 40)}`}>
        <History size={16} aria-hidden="true" /> History ({list.length})
      </button>
      {open && (
        <Sheet title="History of changes" onClose={() => setOpen(false)}>
          <div className="stack" style={gap("10px")}>
            <p className="muted small" style={{ margin: 0 }}>Newest first. {list.length >= rev.HISTORY_MAX ? `The latest ${rev.HISTORY_MAX} changes.` : ""}</p>
            {kind === "chat" && <p className="small" style={{ margin: 0 }}>Who edited, when, and the words before. Only Guardian sees this.</p>}
            <ol className="hx-list">{list.map((r) => <RevisionRow key={r.id} r={r} />)}</ol>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** CC-433: change a note's words, for its writer or Guardian. The change is recorded in its history. */
export function EditNoteButton({ note }: { note: CareNote }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(note.text);
  const [spotted, setSpotted] = useState<string[]>([]);
  const me = meId(state.persona);
  if (!canEditNote(state, me, note)) return null;
  const t = text.trim();
  const save = (force = false) => {
    if (!t || t.length > rev.NOTE_MAX) return;
    if (t === note.text) { setOpen(false); return; }
    // Notes are where health details belong, so this only warns when the note is shared with everyone.
    const hits = note.visibility === "everyone" && !force ? phiHint(state, t) : [];
    if (hits.length) { setSpotted(hits); return; }
    actions.editNote(note.id, { text: t });
    setOpen(false); setSpotted([]);
    toast("Note changed. History shows the change.");
  };
  return (
    <>
      <button type="button" className="btn sm plain" onClick={() => { setText(note.text); setOpen(true); }} aria-label={`Edit note: ${note.text.slice(0, 40)}`}><Pencil size={16} aria-hidden="true" /> Edit</button>
      {open && (
        <Sheet title="Edit note" onClose={() => setOpen(false)}>
          <div className="stack" style={gap("10px")}>
            <label className="sr-only" htmlFor={`en-${note.id}`}>Note</label>
            <textarea id={`en-${note.id}`} className="input" rows={4} value={text} onChange={(e) => { setText(e.target.value); setSpotted([]); }} autoFocus />
            {t.length > rev.NOTE_MAX && <p className="small" role="alert" style={{ color: "var(--red)", margin: 0 }}>Notes can be up to {rev.NOTE_MAX} characters.</p>}
            {spotted.length > 0 && (
              <div className="hx-warn" role="alert">
                <p className="small" style={{ margin: 0 }}>This note is shared with everyone, and it now mentions {spotted.join(", ")}. Save it anyway?</p>
                <button type="button" className="btn secondary sm" onClick={() => save(true)}>Save anyway</button>
              </div>
            )}
            <button type="button" className="btn lg" disabled={!t || t.length > rev.NOTE_MAX} onClick={() => save()}>Save</button>
            <button type="button" className="btn plain" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

const OFTEN: { value: CareTask["recurrence"]; label: string }[] = [
  { value: "daily", label: "Every day" }, { value: "weekdays", label: "Weekdays" }, { value: "weekends", label: "Weekends" },
];

/** CC-433: change a care task's name, time or how often, for Elder or Guardian, with its History beside it. */
export function TaskChangeSection({ task }: { task: CareTask }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: task.title, time: task.time, recurrence: task.recurrence });
  const editable = canEditTask(state, me);
  const history = rev.historyFor(state, me, "task", task.id).length;
  if (!editable && !history) return null;
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return;
    actions.editTask(task.id, task.recurrence === "once" ? { title: f.title, time: f.time } : f);
    setOpen(false);
    toast("Task changed. History shows the change.");
  };
  return (
    <section className="panel stack" style={gap("10px")} aria-labelledby="tc-h">
      <div className="row between wrap" style={gap("8px")}>
        <h2 id="tc-h" className="notes-h" style={{ margin: 0 }}>Changes</h2>
        <span className="row" style={gap("6px")}>
          <HistoryButton kind="task" itemId={task.id} title={task.title} />
          {editable && <button type="button" className="btn secondary sm" onClick={() => { setF({ title: task.title, time: task.time, recurrence: task.recurrence }); setOpen(true); }}><Pencil size={16} aria-hidden="true" /> Change task</button>}
        </span>
      </div>
      {!history && <p className="muted small" style={{ margin: 0 }}>No changes yet. Every change is kept here with who made it and when.</p>}
      {open && (
        <Sheet title="Change this task" onClose={() => setOpen(false)}>
          <form className="stack" style={gap("12px")} onSubmit={save}>
            <div className="field"><label htmlFor="tc-title">Name</label><input id="tc-title" className="input" maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
            <div className="field"><label htmlFor="tc-time">Time</label><input id="tc-time" className="input" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
            {task.recurrence !== "once" && (
              <div className="field"><label htmlFor="tc-often">How often</label>
                <select id="tc-often" className="input" value={f.recurrence} onChange={(e) => setF({ ...f, recurrence: e.target.value as CareTask["recurrence"] })}>
                  {OFTEN.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            )}
            <button type="submit" className="btn lg" disabled={!f.title.trim()}>Save changes</button>
            <button type="button" className="btn plain" onClick={() => setOpen(false)}>Cancel</button>
          </form>
        </Sheet>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-451: mark several tasks done                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Today's tasks with a checkbox each. A task that can't be marked has its box off and says why in words. */
export function BulkDonePanel() {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const [picked, setPicked] = useState<string[]>([]);
  const [undo, setUndo] = useState<{ batch: string; count: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const today = tasksFor(state);
  if (!can(state, me, "write", "tasks") || !today.length) return null;
  const rows = today.map((t) => ({ ...t, why: bulk.bulkBlock(state, me, t.task) }));
  const ok = new Set(rows.filter((r) => !r.why).map((r) => r.task.id));
  const chosen = picked.filter((id) => ok.has(id));
  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
  const markDone = () => {
    if (!chosen.length) return;
    const batch = uid("bt");
    actions.markManyDone(chosen, batch);
    setUndo({ batch, count: chosen.length });
    setPicked([]);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), bulk.BULK_UNDO_MS);
  };
  return (
    <section className="panel stack" style={gap("10px")} aria-labelledby="bd-h">
      <div>
        <h2 id="bd-h" className="notes-h" style={{ margin: 0 }}>Today: mark several done</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>Tick the ones that are done, then Mark done. Each task gets its own entry in the log.</p>
      </div>
      <ul className="bd-list" aria-label="Today's tasks">
        {rows.map(({ task, why }) => (
          <li key={task.id} className={why ? "off" : ""}>
            <label className="bd-row">
              <input type="checkbox" disabled={!!why} checked={!why && picked.includes(task.id)} onChange={(e) => toggle(task.id, e.target.checked)} aria-describedby={why ? `bd-why-${task.id}` : undefined} />
              <span className="grow"><span className="list-title" style={{ display: "block" }}>{task.title}</span><span className="list-sub">{fmtTime(task.time)}</span></span>
              {why && <span className="bd-why" id={`bd-why-${task.id}`}>{why}</span>}
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" disabled={!chosen.length} onClick={markDone}><CheckCheck size={18} aria-hidden="true" /> Mark done{chosen.length ? ` (${chosen.length})` : ""}</button>
      {undo && (
        <div className="ct-undo" role="status">
          <span>{undo.count === 1 ? "1 task marked done." : `${undo.count} tasks marked done.`}</span>
          <button type="button" className="btn sm secondary" onClick={() => { actions.undoBatch(undo.batch); setUndo(null); clearTimeout(timer.current); }}><Undo2 size={16} aria-hidden="true" /> Undo</button>
        </div>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-493, CC-494: shared checklists                                                                                */
/* ---------------------------------------------------------------------------------------------------------------- */

function ChecklistForm({ initial, onDone }: { initial?: { id: string; name: string; items: string[] }; onDone: (saved: boolean) => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? "");
  const [items, setItems] = useState<string[]>(initial?.items.length ? initial.items : ["", ""]);
  const [warn, setWarn] = useState("");
  const set = (i: number, v: string) => setItems((list) => list.map((x, j) => (j === i ? v : x)));
  /** Pasting several lines into one step adds them as separate steps. */
  const paste = (i: number, text: string) => {
    const lines = text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (lines.length < 2) return false;
    const next = [...items.slice(0, i), ...lines, ...items.slice(i + 1)];
    const { trimmed } = lists.cleanItems(next);
    setItems(next.slice(0, lists.MAX_ITEMS));
    setWarn(trimmed ? lists.TOO_MANY : "");
    return true;
  };
  const add = () => {
    if (items.length >= lists.MAX_ITEMS) { setWarn(lists.TOO_MANY); return; }
    setItems([...items, ""]);
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    const { items: clean, trimmed } = lists.cleanItems(items);
    if (!name.trim() || !clean.length) { setWarn("Give the checklist a name and at least one step."); return; }
    actions.saveChecklist({ id: initial?.id, name, items: clean });
    toast(trimmed ? lists.TOO_MANY : initial ? "Checklist changed. Tasks already using it keep their copy." : "Checklist saved for the circle");
    onDone(true);
  };
  return (
    <form className="stack" style={gap("12px")} onSubmit={save} noValidate>
      <div className="field"><label htmlFor="cl-name">Name</label><input id="cl-name" className="input" maxLength={lists.MAX_NAME} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Evening routine" /></div>
      <fieldset className="cl-steps">
        <legend className="small"><b>Steps</b> <span className="muted">({items.length} of {lists.MAX_ITEMS})</span></legend>
        {items.map((x, i) => (
          <div key={i} className="cl-step">
            <span className="cl-n" aria-hidden="true">{i + 1}</span>
            <label className="sr-only" htmlFor={`cl-i-${i}`}>Step {i + 1}</label>
            <input id={`cl-i-${i}`} className="input" maxLength={lists.MAX_ITEM_TEXT} value={x} onChange={(e) => set(i, e.target.value)}
              onPaste={(e) => { if (paste(i, e.clipboardData.getData("text"))) e.preventDefault(); }} />
            {items.length > 1 && <button type="button" className="btn plain sm" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={`Remove step ${i + 1}`}><X size={16} aria-hidden="true" /></button>}
          </div>
        ))}
      </fieldset>
      {warn && <p className="small cl-warn" role="alert" style={{ margin: 0 }}>{warn}</p>}
      <button type="button" className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={add}><Plus size={16} aria-hidden="true" /> Add a step</button>
      <button type="submit" className="btn lg">Save checklist</button>
      <button type="button" className="btn plain" onClick={() => onDone(false)}>Cancel</button>
    </form>
  );
}

/** CC-493: the circle's checklists. Guardian and caregivers write them; a delete can be undone for a few seconds. */
export function ChecklistsPage() {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const [editing, setEditing] = useState<"new" | string | null>(null);
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const writer = lists.canWriteChecklists(state, me);
  const all = lists.activeChecklists(state);
  if (!can(state, me, "read", "tasks")) return <div className="page narrow stack"><Back /><p className="muted">Checklists aren't available to you right now.</p></div>;
  const current = editing && editing !== "new" ? all.find((c) => c.id === editing) : undefined;
  const remove = (id: string, name: string) => {
    actions.deleteChecklist(id);
    setUndo({ id, name });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), lists.CHECKLIST_UNDO_MS);
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <div className="page-head"><div><p className="page-kicker">Shared with the circle</p><h1>Checklists</h1></div></div>
      <p className="muted small" style={{ margin: 0 }}>Write the steps once and add them to any care task. A task keeps its own copy, so changing a checklist here never changes a task that already uses it.</p>
      {writer && !editing && <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setEditing("new")}><Plus size={18} aria-hidden="true" /> New checklist</button>}
      {editing && (
        <section className="panel" aria-label={current ? "Change checklist" : "New checklist"}>
          <ChecklistForm key={editing} initial={current ? { id: current.id, name: current.name, items: current.items } : undefined} onDone={() => setEditing(null)} />
        </section>
      )}
      {undo && (
        <div className="ct-undo" role="status">
          <span>Deleted "{undo.name}".</span>
          <button type="button" className="btn sm secondary" onClick={() => { actions.restoreChecklist(undo.id); setUndo(null); clearTimeout(timer.current); }}><Undo2 size={16} aria-hidden="true" /> Undo</button>
        </div>
      )}
      {all.length === 0 && !editing && (
        <section className="panel stack cl-empty" style={gap("8px")}>
          <span className="icon-tile cl-empty-icon" data-motion="pop" aria-hidden="true"><MotionIcon icon={ListChecks} size={22} /></span>
          <b>No checklists yet</b>
          <p className="muted small" style={{ margin: 0 }}>{writer ? "Make one for a routine that has several steps, like getting ready for bed." : "Guardian or a caregiver can add one."}</p>
        </section>
      )}
      <ul className="cl-list" aria-label="Checklists">
        {all.map((c) => (
          <li key={c.id} className="panel stack" style={gap("6px")}>
            <div className="row between wrap" style={gap("8px")}>
              <span><span className="list-title" style={{ display: "block" }}>{c.name}</span><span className="list-sub">{c.items.length} step{c.items.length === 1 ? "" : "s"} · by {nameOf(state, c.by)}{c.updatedAt ? `, changed ${relative(c.updatedAt, clock(state))}` : ""}</span></span>
              {writer && (
                <span className="row" style={gap("4px")}>
                  <button type="button" className="btn plain sm" onClick={() => setEditing(c.id)} aria-label={`Change ${c.name}`}><Pencil size={16} aria-hidden="true" /> Change</button>
                  <button type="button" className="btn plain sm" onClick={() => remove(c.id, c.name)} aria-label={`Delete ${c.name}`}><Trash2 size={16} aria-hidden="true" /> Delete</button>
                </span>
              )}
            </div>
            <ol className="cl-preview">{c.items.map((x, i) => <li key={i}>{x}</li>)}</ol>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** CC-494: a task's checklist: add one, tick its steps, "4 of 6 done" on the closing ring, then offer Mark done. */
export function TaskChecklistSection({ task }: { task: CareTask }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [choosing, setChoosing] = useState(false);
  const writer = can(state, me, "write", "tasks");
  const available = useMemo(() => lists.activeChecklists(state), [state]);
  const p = lists.checklistProgress(task);
  const today = tasksFor(state).find((t) => t.task.id === task.id);
  if (!task.checklist && (!writer || !available.length)) return null;
  return (
    <section className="panel stack" style={gap("12px")} aria-labelledby="tcl-h">
      <div className="row between wrap" style={gap("8px")}>
        <h2 id="tcl-h" className="notes-h" style={{ margin: 0 }}>{task.checklist ? task.checklist.name : "Checklist"}</h2>
        {writer && !task.checklist && <button type="button" className="btn secondary sm" onClick={() => setChoosing(true)}><ClipboardList size={16} aria-hidden="true" /> Add checklist</button>}
        {writer && task.checklist && <button type="button" className="btn plain sm" onClick={() => { actions.removeChecklistFromTask(task.id); toast("Checklist taken off this task"); }}>Take off</button>}
      </div>
      {task.checklist && p && (
        <>
          <div className="row tcl-progress" style={gap("12px")}>
            <Ring value={p.done / p.total} size={56} stroke={7} glow color="var(--care)" label={p.label}><span className="tiny"><b>{p.done}</b>/{p.total}</span></Ring>
            <p style={{ margin: 0 }} aria-live="polite"><b data-testid="checklist-progress">{p.label}</b></p>
          </div>
          <ul className="tcl-items" aria-label="Steps">
            {task.checklist.items.map((x) => (
              <li key={x.id}>
                <label className="tcl-item">
                  <input type="checkbox" checked={!!x.doneAt} disabled={!writer} onChange={(e) => actions.tickChecklistItem(task.id, x.id, e.target.checked)} />
                  <span className="grow">{x.text}</span>
                  {x.doneAt && <span className="tiny">{nameOf(state, x.doneBy)}</span>}
                </label>
              </li>
            ))}
          </ul>
          {p.all && today && !today.done && writer && (
            <div className="tcl-offer" role="status">
              <span>Every step is done. Mark the task done?</span>
              <button type="button" className="btn sm" onClick={() => { actions.completeTask(task.id); toast("Task marked done"); }}><CheckCheck size={16} aria-hidden="true" /> Mark done</button>
            </div>
          )}
          {p.all && today?.done && <p className="small" style={{ margin: 0, color: "var(--green-ink, var(--green))" }}>Done today.</p>}
        </>
      )}
      {choosing && (
        <Sheet title="Add a checklist" onClose={() => setChoosing(false)}>
          <div className="stack" style={gap("8px")}>
            <p className="muted small" style={{ margin: 0 }}>This task gets its own copy of the steps.</p>
            {available.map((c) => (
              <button key={c.id} type="button" className="list-row cl-choice" onClick={() => { actions.addChecklistToTask(task.id, c.id); setChoosing(false); toast(`Added "${c.name}"`); }}>
                <span className="grow"><span className="list-title" style={{ display: "block" }}>{c.name}</span><span className="list-sub">{c.items.length} steps</span></span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </section>
  );
}

/** CC-494: "4 of 6 done" beside a task in a list. */
export function ChecklistChip({ task }: { task: CareTask }) {
  const p = lists.checklistProgress(task);
  if (!p) return null;
  return <span className={`badge ${p.all ? "green" : "blue"} cl-chip`}><ListChecks size={12} aria-hidden="true" /> {p.label}</span>;
}

/** CC-477: who edited a chat message and when, for Guardian, inside the message's menu. */
export function ChatEditHistory({ messageId }: { messageId: string }) {
  const { state } = useStore();
  const list = rev.historyFor(state, meId(state.persona), "chat", messageId);
  if (!list.length) return null;
  return (
    <section className="stack" style={gap("8px")} aria-label="Edit history">
      <p className="small" style={{ margin: 0 }}><History size={16} aria-hidden="true" style={{ verticalAlign: "-3px" }} /> <b>Edit history</b> · who edited, when, and the words before. Only Guardian sees this.</p>
      <ol className="hx-list">{list.map((r) => <RevisionRow key={r.id} r={r} />)}</ol>
    </section>
  );
}
