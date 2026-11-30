import { useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Coffee, Trash2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member, nameOf, todayOf } from "../data/selectors";
import { summaryLines } from "../data/away";
import {
  BREAK_NOTE_MAX, DAY_NAMES, activeBreak, breakCandidates, breakLines, breakProblem, breakRule, breakSummary, breakWhen, liveBreak, moveProblem, myCover, guardianWeeks, unseenSummary,
  type BreakInput, type WeekView,
} from "../data/breaks";
import { phiHint } from "../data/everyday";
import { GUARDIAN } from "../data/demo";
import type { Alert, BreakWeek } from "../data/types";
import { Avatar, Sheet, useToast } from "./ui";
import { HealthHint } from "./chat";
import { addDays, fmtShortDay, fmtTime, ymd } from "../lib/time";
import "./sprint20.css";
import "./sprint32.css";

const NOTE_HINT_INTRO = "Everyone you ask sees this note. Health details are safer on Elder's record, where her sharing choices decide who sees them.";

/** CC-279 – CC-281: Guardian's Weekly break page, and the family member's view of the breaks they cover. */
export function BreaksPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  return (
    <div className="page narrow stack breaks-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      {me === GUARDIAN ? <GuardianBreaks /> : <CoverBreaks />}
    </div>
  );
}

function GuardianBreaks() {
  const { state, actions } = useStore();
  const toast = useToast();
  const b = liveBreak(state);
  const [editing, setEditing] = useState(!b);
  const [del, setDel] = useState(false);
  const weeks = guardianWeeks(state);
  const last = unseenSummary(state);
  const now = activeBreak(state);

  return (
    <>
      <div className="page-head"><div><p className="page-kicker">Weekly break</p><h1>Your weekly break</h1></div></div>
      <p className="muted small">Set a regular time off each week and pick family to ask. A week before each break, they get a help request called “Guardian's break”. Whoever takes it gets the alerts you'd get that their own role can see, until your break ends. An SOS still reaches you both. Approvals and your evening recap stay with you.</p>

      {now && <CoveringNow w={now} />}
      {last && <BreakSummary w={last} onSeen={() => actions.seenBreakSummary(last.id)} />}

      {b && !editing && (
        <section className="panel stack break-rule" style={{ "--gap": "10px" } as CSSProperties} aria-label="Your break">
          <div className="row">
            <Coffee size={22} color="var(--blue)" aria-hidden="true" />
            <div className="grow">
              <b>{breakRule(b)}</b>
              <p className="muted small" style={{ margin: 0 }}>Asking {b.askIds.map((id) => nameOf(state, id)).join(", ")}</p>
            </div>
          </div>
          {b.note && <p className="help-note" style={{ margin: 0 }}>{b.note}</p>}
          <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
            <button className="btn secondary" onClick={() => setEditing(true)}>Change</button>
            <button className="btn plain" onClick={() => setDel(true)}><Trash2 size={16} /> Delete break</button>
          </div>
        </section>
      )}

      {editing && <BreakForm onDone={(saved) => { setEditing(false); if (saved) toast(b ? "Break changed. Open requests are updated" : "Break saved. Requests go out a week ahead"); }} />}

      {b && (
        <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="break-weeks">
          <h2 id="break-weeks" className="help-h">Coming up</h2>
          {weeks.length === 0 && <p className="muted small help-empty">Each break's request goes out 7 days before it. Nothing is out yet.</p>}
          {weeks.map((v) => <WeekRow key={v.week.id} v={v} />)}
        </section>
      )}

      {del && (
        <Sheet title="Delete your weekly break?" onClose={() => setDel(false)}>
          <div className="stack">
            <p>Requests that are out close, and anyone who took one is told. Nothing else changes.</p>
            <button className="btn lg block danger" onClick={() => { actions.deleteBreak(); setDel(false); setEditing(true); toast("Weekly break deleted"); }}>Delete break</button>
            <button className="btn lg block plain" onClick={() => setDel(false)}>Keep it</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** CC-279: the break's day, times, who to ask and an optional note, with the health-detail check on the note. */
function BreakForm({ onDone }: { onDone: (saved: boolean) => void }) {
  const { state, actions } = useStore();
  const b = liveBreak(state);
  const family = breakCandidates(state);
  const [day, setDay] = useState(b?.day ?? 4);
  const [start, setStart] = useState(b?.start ?? "14:00");
  const [end, setEnd] = useState(b?.end ?? "17:00");
  const [ask, setAsk] = useState<string[]>(b?.askIds ?? family.map((m) => m.id));
  const [note, setNote] = useState(b?.note ?? "");
  const [error, setError] = useState("");
  const [hint, setHint] = useState<string[] | null>(null);
  const input = (): BreakInput => ({ day, start, end, askIds: ask, note: note.trim() || undefined });
  const save = () => { actions.setBreak(input()); setHint(null); onDone(true); };
  const submit = () => {
    const problem = breakProblem(state, input());
    if (problem) { setError(problem); return; }
    setError("");
    const spotted = note.trim() ? phiHint(state, note) : [];
    if (spotted.length) setHint(spotted);
    else save();
  };
  const toggle = (id: string) => setAsk((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));

  return (
    <form className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Weekly break" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
        <label className="field grow"><span>Day</span>
          <select className="input" aria-label="Day" value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
        <label className="field grow"><span>From</span><input className="input" type="time" aria-label="Break starts" value={start} onChange={(e) => setStart(e.target.value)} required /></label>
        <label className="field grow"><span>To</span><input className="input" type="time" aria-label="Break ends" value={end} onChange={(e) => setEnd(e.target.value)} required /></label>
      </div>
      <fieldset className="stack away-who" style={{ "--gap": "8px" } as CSSProperties}>
        <legend className="small"><b>Who to ask</b></legend>
        {family.length === 0 && <p className="muted small">Nobody else in the family can cover. Invite someone from Care circle first.</p>}
        {family.map((m) => (
          <label key={m.id} className="row away-pick">
            <input type="checkbox" checked={ask.includes(m.id)} onChange={() => toggle(m.id)} aria-label={`Ask ${m.short}`} />
            <Avatar m={m} size={34} />
            <span className="grow">{m.short} <span className="tiny">{m.relation}</span></span>
          </label>
        ))}
        <p className="tiny">Only family can cover. A paid caregiver's access stays limited to their shifts.</p>
      </fieldset>
      <label className="field"><span>Note for them (optional)</span>
        <textarea className="input" rows={2} maxLength={BREAK_NOTE_MAX} aria-label="Note for them" placeholder="For example: I'll have my phone on" value={note} onChange={(e) => setNote(e.target.value)} />
        <span className="tiny">No need to say why. The request shows only “Guardian's break”, the day and the time.</span>
      </label>
      {error && <p className="small help-warn" role="alert">{error}</p>}
      <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
        <button className="btn" disabled={!ask.length}>Save break</button>
        {b && <button type="button" className="btn ghost" onClick={() => onDone(false)}>Cancel</button>}
      </div>
      {hint && <HealthHint text={note.trim()} spotted={hint} canNote={false} onNote={() => undefined} onSend={save} onEdit={() => setHint(null)} sendLabel="Save anyway" intro={NOTE_HINT_INTRO} noNoteText="Edit it to leave the health detail out, or save it anyway." />}
    </form>
  );
}

/** One upcoming week: who has it, and Keep, Move or Skip (CC-281). */
function WeekRow({ v }: { v: WeekView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [moving, setMoving] = useState(false);
  const w = v.week;
  const who = v.cover ? member(state, v.cover) : undefined;
  return (
    <article className={`panel stack break-week ${v.nudged ? "warn" : v.started ? "on" : ""}`} style={{ "--gap": "8px" } as CSSProperties} aria-label={`Break ${breakWhen(w)}`}>
      <div className="row">
        {who ? <Avatar m={who} size={34} /> : <Coffee size={22} color="var(--muted)" aria-hidden="true" />}
        <div className="grow">
          <b>{breakWhen(w)}</b>
          <p className="muted small" style={{ margin: 0 }}>{v.started ? `${who?.short} is covering now` : who ? `${who.short} has it` : "No one has it yet"}{w.moved ? " · moved this week" : ""}</p>
        </div>
        {v.started ? <span className="badge green">Covering now</span> : null}
      </div>
      {v.nudged && <p className="small away-note" role="status">No one has picked this up. Keep it, move it or skip this week.</p>}
      {!v.started && !moving && (
        <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
          {v.nudged && <button className="btn" onClick={() => { actions.keepBreakWeek(w.id); toast("Kept. It stays on the Help board"); }}>Keep</button>}
          <button className="btn secondary" onClick={() => setMoving(true)}>Move</button>
          <button className="btn plain" onClick={() => { actions.skipBreakWeek(w.id); toast("Skipped this week. Next week's break is unchanged"); }}>Skip this week</button>
        </div>
      )}
      {moving && <MoveForm w={w} onDone={(moved) => { setMoving(false); if (moved) toast("Moved. The request went out again for the new time"); }} />}
    </article>
  );
}

function MoveForm({ w, onDone }: { w: BreakWeek; onDone: (moved: boolean) => void }) {
  const { state, actions } = useStore();
  const [date, setDate] = useState(w.date);
  const [start, setStart] = useState(w.start);
  const [end, setEnd] = useState(w.end);
  const [error, setError] = useState("");
  const today = todayOf(state);
  return (
    <form className="stack" style={{ "--gap": "8px" } as CSSProperties} aria-label="Move this week's break" onSubmit={(e) => {
      e.preventDefault();
      const problem = moveProblem(state, { date, start, end });
      if (problem) { setError(problem); return; }
      actions.moveBreakWeek(w.id, { date, start, end });
      onDone(true);
    }}>
      <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
        <label className="field grow"><span>Day</span><input className="input" type="date" aria-label="New day" min={today} max={ymd(addDays(new Date(`${today}T12:00:00`), 14))} value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <label className="field grow"><span>From</span><input className="input" type="time" aria-label="New start" value={start} onChange={(e) => setStart(e.target.value)} required /></label>
        <label className="field grow"><span>To</span><input className="input" type="time" aria-label="New end" value={end} onChange={(e) => setEnd(e.target.value)} required /></label>
      </div>
      {error && <p className="small help-warn" role="alert">{error}</p>}
      <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
        <button className="btn">Move this week</button>
        <button type="button" className="btn ghost" onClick={() => onDone(false)}>Cancel</button>
      </div>
    </form>
  );
}

function AlertRow({ a }: { a: Alert }) {
  return (
    <li className="away-alert">
      <span className="tiny">{fmtShortDay(a.at)} {fmtTime(new Date(a.at))}</span>
      <span>{a.detail.replace(/^Covering Guardian's break\. /, "")}</span>
      {a.movedToGuardian && <span className="badge">Guardian's now</span>}
    </li>
  );
}

/** While a break runs, Guardian sees who has it. */
function CoveringNow({ w }: { w: BreakWeek }) {
  const { state } = useStore();
  return (
    <section className="panel away-banner on row" aria-label="Your break">
      <Coffee size={22} color="var(--blue)" aria-hidden="true" />
      <span className="grow"><b>{nameOf(state, w.coverId)} is covering your break until {fmtTime(w.end)}</b><span className="muted small" style={{ display: "block" }}>Your alerts that they can see go to them. An SOS reaches you both.</span></span>
    </section>
  );
}

/** CC-280 criterion 3: one short summary when the break ends, with anything still open now Guardian's. */
function BreakSummary({ w, onSeen }: { w: BreakWeek; onSeen: () => void }) {
  const { state } = useStore();
  const sum = breakSummary(state, w);
  const open = state.alerts.filter((x) => x.breakId === w.id && !!x.movedToGuardian);
  const cover = nameOf(state, w.coverId);
  return (
    <section className="panel stack away-summary" style={{ "--gap": "10px" } as CSSProperties} aria-label="While you were on your break">
      <div className="row"><CheckCircle2 size={22} color="var(--green)" aria-hidden="true" /><h2 className="notes-h grow" style={{ margin: 0 }}>While you were on your break</h2></div>
      <p className="small" style={{ margin: 0 }}>{cover} covered {breakWhen(w)}.</p>
      <ul className="away-sum">{breakLines(sum, cover).map((l) => <li key={l}>{l}</li>)}</ul>
      {open.length > 0 && (
        <div className="stack" style={{ "--gap": "6px" } as CSSProperties}>
          <b className="small">Still open, now yours</b>
          <ul className="away-alerts">{open.map((x) => <AlertRow key={x.id} a={x} />)}</ul>
        </div>
      )}
      <button className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={onSeen}><CheckCircle2 size={16} /> Got it</button>
    </section>
  );
}

/** What the family member sees: the break they're covering now, the ones they've taken, and a thank-you after. */
function CoverBreaks() {
  const { state } = useStore();
  const me = meId(state.persona);
  const v = myCover(state, me);
  const sum = v.last ? breakSummary(state, v.last) : undefined;
  return (
    <>
      <div className="page-head"><div><p className="page-kicker">Weekly break</p><h1>Guardian's break</h1></div></div>
      {v.active ? (
        <section className="panel stack away-status on" style={{ "--gap": "10px" } as CSSProperties} aria-label="Covering now">
          <b>You're covering Guardian's break until {fmtTime(v.active.end)}</b>
          <p className="small" style={{ margin: 0 }}>Alerts for Guardian that you can already see come to you until then. An SOS reaches you both. You won't see anything new.</p>
        </section>
      ) : v.claimed.length === 0 && !v.last ? (
        <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties}>
          <p className="muted" style={{ margin: 0 }}>You aren't covering a break. When Guardian asks, it shows on your <Link to={`/app/${state.persona}`} style={{ textDecoration: "underline" }}>Help board</Link>.</p>
        </section>
      ) : null}
      {v.claimed.length > 0 && (
        <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby="break-mine">
          <h2 id="break-mine" className="notes-h" style={{ margin: 0 }}>Breaks you've taken</h2>
          <ul className="away-alerts">{v.claimed.map((w) => <li key={w.id} className="away-alert"><span>{breakWhen(w)}</span></li>)}</ul>
          <p className="tiny">Can't make one? Tap “Can't anymore” on the Help board and Guardian is told.</p>
        </section>
      )}
      {v.alerts.length > 0 && (
        <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby="break-alerts">
          <h2 id="break-alerts" className="notes-h" style={{ margin: 0 }}>Alerts while you cover</h2>
          <ul className="away-alerts">{v.alerts.map((x) => <AlertRow key={x.id} a={x} />)}</ul>
        </section>
      )}
      {!v.active && v.last && sum && (
        <section className="panel stack away-thanks" style={{ "--gap": "6px" } as CSSProperties} aria-label="Your last break cover">
          <b>Thank you for covering Guardian's break, {fmtShortDay(v.last.date)}.</b>
          <ul className="away-sum">{summaryLines(sum).map((l) => <li key={l}>{l}</li>)}</ul>
        </section>
      )}
    </>
  );
}

/** On the family member's Help board: the break they're covering, or the next one they've taken. */
export function BreakCoverCard() {
  const { state } = useStore();
  const me = meId(state.persona);
  const v = myCover(state, me);
  const next = v.active ?? v.claimed[0];
  if (!next) return null;
  return (
    <Link to={`/app/${state.persona}/breaks`} className={`panel away-banner row ${v.active ? "on" : ""}`} aria-label={v.active ? "Covering Guardian's break" : "Guardian's break you've taken"}>
      <Coffee size={22} color="var(--blue)" aria-hidden="true" />
      <span className="grow"><b>{v.active ? `Covering Guardian's break until ${fmtTime(next.end)}` : "You're covering Guardian's break"}</b><span className="muted small" style={{ display: "block" }}>{breakWhen(next)}</span></span>
    </Link>
  );
}

/** On Guardian's home: who's covering while her break runs, then the one summary when it ends. */
export function BreakHome() {
  const { state, actions } = useStore();
  const now = activeBreak(state);
  const last = unseenSummary(state);
  if (now) return <CoveringNow w={now} />;
  if (last) return <BreakSummary w={last} onSeen={() => actions.seenBreakSummary(last.id)} />;
  return null;
}
