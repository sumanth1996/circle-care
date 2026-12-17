// Sprint 53: the announcements board (CC-530, CC-531), Elder's weekly goal and cheers (CC-519, CC-520), and moving or
// handing over several care tasks at once (CC-452). Every rule lives in the data modules; these screens show what the
// rules allow and call the actions.

import { useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, ArrowLeft, ArrowRightLeft, CalendarDays, Heart, Megaphone, Pencil, Pin, PinOff, RotateCcw, Target } from "lucide-react";
import { useStore } from "../data/store";
import { clock, meId, nameOf, todayOf } from "../data/selectors";
import { canSeeTask } from "../data/training";
import { can, roleOf } from "../data/policy";
import type { Announcement } from "../data/types";
import * as notices from "../data/announcements";
import * as goals from "../data/weeklyGoal";
import * as bulk from "../data/bulkTasks";
import { fmtShortDay, fmtTime, relative } from "../lib/time";
import { MotionIcon, Sheet, useToast } from "./ui";
import type { S53Path } from "./s53Paths";
// sprint53.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon }: { kicker: string; title: string; icon: typeof Target }) {
  return (
    <div className="page-head s52-head">
      <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
      <div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-530, CC-531: the announcements board                                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

function NoticeForm({ initial, onDone }: { initial?: Announcement; onDone: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [err, setErr] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const why = notices.noticeProblem(title, body);
    if (why) { setErr(why); return; }
    if (initial) actions.editNotice(initial.id, title, body); else actions.postNotice(title, body);
    toast(initial ? "Notice saved" : "Notice posted");
    setTitle(""); setBody(""); setErr("");
    onDone();
  };
  const id = initial ? `nt-${initial.id}` : "nt-new";
  return (
    <form className="stack" style={gap("10px")} onSubmit={submit} noValidate>
      <label className="field">
        <span>Title</span>
        <input className="input" id={`${id}-title`} value={title} maxLength={notices.TITLE_MAX + 20} onChange={(e) => setTitle(e.target.value)} aria-describedby={`${id}-count`} />
      </label>
      <label className="field">
        <span>What everyone should know</span>
        <textarea className="input" id={`${id}-body`} rows={4} value={body} onChange={(e) => setBody(e.target.value)} aria-describedby={`${id}-count`} />
      </label>
      <p className="tiny muted" id={`${id}-count`}>Title {title.trim().length} of {notices.TITLE_MAX}. Text {body.trim().length} of {notices.BODY_MAX}.</p>
      {err && <p className="nt-err" role="alert">{err}</p>}
      <button type="submit" className="btn">{initial ? "Save notice" : "Post notice"}</button>
    </form>
  );
}

function NoticeCard({ a, me, past }: { a: Announcement; me: string; past?: boolean }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const mine = a.by === me && notices.canPost(state, me);
  const now = clock(state);
  return (
    <li className={`panel nt-card${a.pinnedAt ? " pinned" : ""}`} data-testid={`notice-${a.id}`}>
      <div className="nt-top">
        {a.pinnedAt && <span className="nt-pin"><Pin size={14} aria-hidden="true" /> Pinned</span>}
        <h3 className="nt-title">{a.title}</h3>
      </div>
      {a.body && <p className="nt-body">{a.body}</p>}
      <p className="tiny muted">From {nameOf(state, a.by)}, {relative(a.at, now)}{a.editedAt ? " (edited)" : ""}</p>
      {mine && (
        <div className="row nt-actions" style={gap("8px")}>
          {!past && <button type="button" className="btn sm secondary" onClick={() => setEditing(true)} aria-label={`Edit ${a.title}`}><Pencil size={16} aria-hidden="true" /> Edit</button>}
          {!past && (a.pinnedAt
            ? <button type="button" className="btn sm secondary" onClick={() => { actions.pinNotice(a.id, false); toast("Notice unpinned"); }} aria-label={`Unpin ${a.title}`}><PinOff size={16} aria-hidden="true" /> Unpin</button>
            : <button type="button" className="btn sm secondary" onClick={() => { actions.pinNotice(a.id, true); toast("Notice pinned"); }} aria-label={`Pin ${a.title}`}><Pin size={16} aria-hidden="true" /> Pin</button>)}
          {past
            ? <button type="button" className="btn sm secondary" onClick={() => { actions.archiveNotice(a.id, false); toast("Notice restored"); }} aria-label={`Restore ${a.title}`}><RotateCcw size={16} aria-hidden="true" /> Restore</button>
            : <button type="button" className="btn sm secondary" onClick={() => { actions.archiveNotice(a.id, true); toast("Notice archived"); }} aria-label={`Archive ${a.title}`}><Archive size={16} aria-hidden="true" /> Archive</button>}
        </div>
      )}
      {editing && (
        <Sheet title="Edit notice" onClose={() => setEditing(false)}>
          <NoticeForm initial={a} onDone={() => setEditing(false)} />
        </Sheet>
      )}
    </li>
  );
}

function NoticesPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const { current, past } = notices.board(state, me);
  const poster = notices.canPost(state, me);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="The whole circle" title="Announcements" icon={Megaphone} />
      <p className="muted small">House rules and plans everyone should see. Notices have no replies, so they don't get lost in chat.</p>
      {poster && (
        <section className="panel stack" style={gap("10px")} aria-labelledby="nt-post">
          <h2 id="nt-post" className="notes-h" style={{ margin: 0 }}>Post a notice</h2>
          <NoticeForm onDone={() => undefined} />
        </section>
      )}
      <section aria-labelledby="nt-board" className="stack" style={gap("10px")}>
        <h2 id="nt-board" className="notes-h" style={{ margin: 0 }}>Notices</h2>
        {current.length ? <ul className="nt-list">{current.map((a) => <NoticeCard key={a.id} a={a} me={me} />)}</ul> : <p className="muted s52-empty">{notices.EMPTY}</p>}
      </section>
      {past.length > 0 && (
        <section aria-labelledby="nt-past" className="stack" style={gap("10px")}>
          <h2 id="nt-past" className="notes-h" style={{ margin: 0 }}>Past</h2>
          <ul className="nt-list past">{past.map((a) => <NoticeCard key={a.id} a={a} me={me} past />)}</ul>
        </section>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-519, CC-520: Elder's weekly goal, and cheers from the circle                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

function ElderGoal() {
  const { state, actions } = useStore();
  const toast = useToast();
  const g = goals.currentGoal(state);
  const toClose = goals.goalToClose(state);
  const [text, setText] = useState(g?.text ?? "");
  const [err, setErr] = useState("");
  const save = (e: FormEvent) => {
    e.preventDefault();
    const why = goals.goalProblem(text);
    if (why) { setErr(why); return; }
    actions.setWeeklyGoal(text);
    setErr("");
    toast("Goal saved");
  };
  return (
    <>
      {toClose && (
        <section className="panel stack goal-close" style={gap("10px")} aria-labelledby="wg-last">
          <h2 id="wg-last" className="notes-h" style={{ margin: 0 }}>Last week's goal</h2>
          <p className="goal-text">{toClose.text}</p>
          <p className="muted small">How did it go? There's no score, just your word.</p>
          <div className="row" style={gap("8px")}>
            <button type="button" className="btn" onClick={() => { actions.closeWeeklyGoal(toClose.id, "done"); toast("Marked done"); }}>Mark done</button>
            <button type="button" className="btn secondary" onClick={() => { actions.closeWeeklyGoal(toClose.id, "let-go"); toast("Let it go"); }}>Let it go</button>
          </div>
        </section>
      )}
      <section className="panel stack" style={gap("12px")} aria-labelledby="wg-set">
        <h2 id="wg-set" className="notes-h" style={{ margin: 0 }}>{g ? "My goal this week" : "Pick one small goal"}</h2>
        <form className="stack" style={gap("10px")} onSubmit={save} noValidate>
          <div className="wg-chips" role="group" aria-label="Ideas">
            {goals.SUGGESTED.map((s) => (
              <button key={s} type="button" className={`chip${text === s ? " on" : ""}`} aria-pressed={text === s} onClick={() => setText(s)}>{s}</button>
            ))}
          </div>
          <label className="field">
            <span>Or say it in your own words</span>
            <input className="input" id="wg-text" value={text} maxLength={goals.GOAL_MAX + 20} onChange={(e) => setText(e.target.value)} />
          </label>
          {err && <p className="nt-err" role="alert">{err}</p>}
          <button type="submit" className="btn">Save goal</button>
        </form>
        {g && (
          <div className="row" style={gap("8px")}>
            <button type="button" className="btn secondary" onClick={() => { actions.hideWeeklyGoal(!g.hidden); toast(g.hidden ? "Shown to your circle" : "Hidden from your circle"); }}>
              {g.hidden ? "Show to my circle" : "Hide from circle"}
            </button>
            {g.hidden && <span className="small muted">Only you can see it.</span>}
          </div>
        )}
      </section>
      {g && (
        <section className="panel stack" style={gap("8px")} aria-labelledby="wg-cheers">
          <h2 id="wg-cheers" className="notes-h" style={{ margin: 0 }}>Cheers</h2>
          {g.cheers.length
            ? <ul className="wg-cheer-list">{g.cheers.map((c) => <li key={c.by}><Heart size={16} aria-hidden="true" /> {nameOf(state, c.by)}</li>)}</ul>
            : <p className="muted small">No cheers yet. Your circle can cheer you on once they see it.</p>}
        </section>
      )}
    </>
  );
}

function CircleGoal() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const g = goals.goalFor(state, me);
  if (!g) return <p className="muted s52-empty">Elder hasn't shared a goal this week.</p>;
  const cheered = g.cheers.some((c) => c.by === me);
  return (
    <section className="panel stack goal-shared" style={gap("10px")} aria-labelledby="wg-hers">
      <h2 id="wg-hers" className="notes-h" style={{ margin: 0 }}>Elder's goal this week</h2>
      <p className="goal-text">{g.text}</p>
      <button type="button" className="btn" disabled={cheered || !can(state, me, "respond", "weeklyGoal")} onClick={() => { actions.cheerWeeklyGoal(); toast("Cheer sent"); }}>
        <Heart size={18} aria-hidden="true" /> {cheered ? "You cheered" : "Cheer her on"}
      </button>
      <p className="tiny muted">Elder sees who cheered when she opens her goal. She isn't sent an alert.</p>
    </section>
  );
}

function WeeklyGoalPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const elder = roleOf(state, me) === "elder";
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker={elder ? "Just for me" : "Elder's week"} title={elder ? "My weekly goal" : "Elder's weekly goal"} icon={Target} />
      {elder ? <ElderGoal /> : <CircleGoal />}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-452: move or hand over several tasks at once                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

export function BulkMovePanel() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const today = todayOf(state);
  const [picked, setPicked] = useState<string[]>([]);
  const [day, setDay] = useState(today);
  const [to, setTo] = useState("");
  const [failed, setFailed] = useState<bulk.BulkFailure[]>([]);
  if (!can(state, me, "write", "tasks") || !canSeeTask(state, me)) return null;
  const tasks = state.tasks.filter((t) => t.recurrence !== "once" || (t.date ?? "") >= today).sort((a, b) => a.time.localeCompare(b.time));
  if (!tasks.length) return null;
  const people = state.members.filter((m) => m.status === "active" && m.role !== "elder");
  const title = (id: string) => state.tasks.find((t) => t.id === id)?.title ?? "A task";
  const toggle = (id: string, on: boolean) => { setFailed([]); setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id))); };
  const move = () => {
    const check = bulk.checkMove(state, me, picked, day);
    if (check.failed.length) { setFailed(check.failed); return; }
    actions.moveTasks(picked, day);
    toast(picked.length === 1 ? `1 task moved to ${fmtShortDay(day)}` : `${picked.length} tasks moved to ${fmtShortDay(day)}`);
    setPicked([]); setFailed([]);
  };
  const handOver = () => {
    const check = bulk.checkHandOver(state, me, picked, to);
    if (check.failed.length) { setFailed(check.failed); return; }
    actions.handOverTasks(picked, to);
    toast(picked.length === 1 ? `1 task handed to ${nameOf(state, to)}` : `${picked.length} tasks handed to ${nameOf(state, to)}`);
    setPicked([]); setFailed([]);
  };
  return (
    <section className="panel stack" style={gap("10px")} aria-labelledby="bm-h">
      <div>
        <h2 id="bm-h" className="notes-h" style={{ margin: 0 }}>Move or hand over several</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>Tick tasks, then move them to another day or hand them to someone. If any one can't change, nothing changes.</p>
      </div>
      <ul className="bd-list" aria-label="Tasks to move or hand over">
        {tasks.map((t) => (
          <li key={t.id}>
            <label className="bd-row">
              <input type="checkbox" checked={picked.includes(t.id)} onChange={(e) => toggle(t.id, e.target.checked)} />
              <span className="grow"><span className="list-title" style={{ display: "block" }}>{t.title}</span><span className="list-sub">{t.recurrence === "once" && t.date ? `${fmtShortDay(t.date)} at ` : ""}{fmtTime(t.time)}</span></span>
            </label>
          </li>
        ))}
      </ul>
      <div className="bm-controls">
        <label className="field">
          <span>Move to</span>
          <input className="input" id="bm-day" type="date" value={day} min={today} onChange={(e) => { setDay(e.target.value); setFailed([]); }} />
        </label>
        <button type="button" className="btn secondary" disabled={!picked.length} onClick={move}><CalendarDays size={18} aria-hidden="true" /> Move{picked.length ? ` (${picked.length})` : ""}</button>
        <label className="field">
          <span>Hand over to</span>
          <select className="input" id="bm-to" value={to} onChange={(e) => { setTo(e.target.value); setFailed([]); }}>
            <option value="">Pick someone</option>
            {people.map((m) => <option key={m.id} value={m.id}>{nameOf(state, m.id)}</option>)}
          </select>
        </label>
        <button type="button" className="btn secondary" disabled={!picked.length} onClick={handOver}><ArrowRightLeft size={18} aria-hidden="true" /> Hand over{picked.length ? ` (${picked.length})` : ""}</button>
      </div>
      {failed.length > 0 && (
        <div className="bm-failed" role="alert">
          <p className="small"><b>Nothing changed.</b> {failed.length === 1 ? "One task can't change:" : `${failed.length} tasks can't change:`}</p>
          <ul>{failed.map((f) => <li key={f.taskId || f.why}>{f.taskId ? `${title(f.taskId)}: ` : ""}{f.why}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

export function S53Page({ path }: { path: S53Path }) {
  switch (path) {
    case "notices": return <NoticesPage />;
    case "weekly-goal": return <WeeklyGoalPage />;
  }
}
