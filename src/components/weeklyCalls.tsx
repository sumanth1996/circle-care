import { useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CalendarDays, Phone, PhoneCall } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member } from "../data/selectors";
import type { WeeklyCall } from "../data/types";
import { DAY_NAMES } from "../data/breaks";
import {
  REMIND_MIN, callFirstLink, canSetWeekly, comingWeeks, elderCallLines, liveCalls, myWeeklyCall, nextCallDate, shortTime, weeklyProblem, weeklyRule,
} from "../data/weeklyCalls";
import { fmtDay } from "../lib/time";
import { Avatar, EmptyState, Sheet, useToast } from "./ui";
import "./sprint41.css";

/* ---------------- Elder's home (CC-141 AC2 – AC5) ---------------- */

/**
 * The weekly calls on Elder's home today, at her text size, each with the caller's picture. Tapping one opens her call
 * screen with that person first. Nothing shows on other days.
 */
export function ElderWeeklyCalls() {
  const { state } = useStore();
  const lines = elderCallLines(state);
  if (!lines.length) return null;
  return (
    <section className="wc-elder" aria-label="Calls today">
      {lines.map((l) => (
        <Link key={l.call.id} to={callFirstLink(l.who.id)} className={`elder-tile wc-line ${l.tone}`}>
          <Avatar m={l.who} size={64} />
          <span className="grow">
            <span className="v" style={{ display: "block" }}>{l.text}</span>
            <span className="s" style={{ display: "block" }}>{l.tone === "skipped" ? "You can still call them" : `Every ${DAY_NAMES[l.call.day]}`}</span>
          </span>
          <span className="wc-phone" aria-hidden="true"><Phone size={26} /></span>
        </Link>
      ))}
    </section>
  );
}

/* ---------------- Guardian's and Family member's page (CC-141 AC1, AC4, AC6) ---------------- */

/** Set, change, skip one week of, or stop your own weekly call to Elder, and see the coming weeks. */
export function WeeklyCallPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const me = meId(state.persona);
  const mine = myWeeklyCall(state, me);
  const [editing, setEditing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const others = liveCalls(state).filter((c) => c.by !== me);

  return (
    <div className="page narrow stack wc-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      <div className="page-head"><div><p className="page-kicker">Weekly call</p><h1>Your weekly call with Elder</h1></div></div>

      {!canSetWeekly(state, me) ? (
        <EmptyState icon={PhoneCall} text="Elder has paused sharing, so weekly calls are off for now. They come back when she shares again." />
      ) : (
        <>
          <p className="muted small">Pick a day and time you'll call Elder each week. On the day, her home shows the call with your picture. {REMIND_MIN} minutes before, it tells her you'll call soon, and you get a reminder here.</p>

          {mine && !editing ? (
            <MyCall c={mine} onChange={() => setEditing(true)} onStop={() => setStopping(true)} />
          ) : (
            <WeeklyForm call={mine} onDone={(saved) => { setEditing(false); if (saved) toast(mine ? "Weekly call changed" : "Weekly call saved"); }} />
          )}
        </>
      )}

      {others.length > 0 && (
        <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="wc-others">
          <h2 id="wc-others" className="section-title">Also calling Elder</h2>
          {others.map((c) => {
            const who = member(state, c.by);
            return (
              <div key={c.id} className="panel flat row wc-other">
                <Avatar m={who} size={34} />
                <span className="grow"><b>{who?.short ?? "Someone"}</b> <span className="muted">{weeklyRule(c)}</span></span>
              </div>
            );
          })}
        </section>
      )}

      {stopping && mine && (
        <Sheet title="Stop your weekly call?" onClose={() => setStopping(false)}>
          <div className="stack">
            <p>It leaves Elder's home and won't come back next week. You can set a new one at any time.</p>
            <button className="btn lg block danger" onClick={() => { actions.stopWeeklyCall(mine.id); setStopping(false); toast("Weekly call stopped"); }}>Stop weekly call</button>
            <button className="btn lg block plain" onClick={() => setStopping(false)}>Keep it</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** Your weekly call: the rule, what Elder sees, the coming weeks with "Can't make it this week", and Change or Stop. */
function MyCall({ c, onChange, onStop }: { c: WeeklyCall; onChange: () => void; onStop: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = member(state, c.by);
  const next = nextCallDate(state, c);
  const weeks = comingWeeks(state, c);
  return (
    <>
      <section className="panel stack wc-rule" style={{ "--gap": "14px" } as CSSProperties} aria-label="Your weekly call">
        <div className="row">
          <span className="wc-rule-icon" aria-hidden="true"><PhoneCall size={22} /></span>
          <div className="grow">
            <b className="wc-rule-v">{weeklyRule(c)}</b>
            <p className="muted small" style={{ margin: 0 }}>You call Elder</p>
          </div>
        </div>
        <ElderPreview name={me?.short ?? "You"} time={c.time} />
        <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
          <button className="btn secondary" onClick={onChange}>Change</button>
          <button className="btn plain" onClick={onStop}>Stop weekly call</button>
        </div>
      </section>

      <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="wc-weeks">
        <h2 id="wc-weeks" className="section-title">Coming up</h2>
        <ol className="wc-weeks">
          {weeks.map((w) => (
            <li key={w.date} className={`panel flat wc-week${w.skipped ? " skipped" : ""}`}>
              <CalendarDays size={20} aria-hidden="true" />
              <span className="grow">
                <b>{fmtDay(w.date)}</b>
                <span className="muted small wc-week-t">{w.skipped ? "Skipped this week. Elder sees you'll call the week after." : `at ${shortTime(c.time)}`}</span>
              </span>
              {w.date === next && (w.skipped
                ? <button className="btn secondary sm" onClick={() => { actions.unskipWeeklyCall(c.id); toast("Back on for this week"); }}>I can call after all</button>
                : <button className="btn secondary sm" onClick={() => { actions.skipWeeklyCall(c.id); toast("Skipped this week only"); }}>Can't make it this week</button>)}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

/** What Elder's home will say on the day, in her style, so the caller sees it as she will. */
function ElderPreview({ name, time }: { name: string; time: string }) {
  return (
    <figure className="wc-preview" aria-label={`On the day, Elder's home shows: Call with ${name} at ${shortTime(time)}`}>
      <figcaption className="small muted">On the day, Elder's home shows</figcaption>
      <div className="wc-preview-line" aria-hidden="true">
        <span className="wc-preview-dot" />
        <span>Call with {name} at {shortTime(time)}</span>
      </div>
    </figure>
  );
}

/** The day and time. Saving again with a new day or time changes it; the weeks you skipped are cleared. */
function WeeklyForm({ call, onDone }: { call?: WeeklyCall; onDone: (saved: boolean) => void }) {
  const { actions } = useStore();
  const [day, setDay] = useState(call?.day ?? 0);
  const [time, setTime] = useState(call?.time ?? "17:00");
  const [error, setError] = useState("");
  const submit = () => {
    const problem = weeklyProblem({ day, time });
    if (problem) { setError(problem); return; }
    setError("");
    actions.setWeeklyCall({ day, time });
    onDone(true);
  };
  return (
    <form className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Weekly call" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
        <label className="field grow"><span>Day</span>
          <select className="input" value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
        <label className="field grow"><span>Time</span>
          <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
      </div>
      <p className="tiny">Every {DAY_NAMES[day]}. Elder sees it on her home that day.{call ? " Changing it clears any week you skipped." : ""}</p>
      {error && <p className="small wc-warn" role="alert">{error}</p>}
      <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
        <button className="btn">{call ? "Save changes" : "Save weekly call"}</button>
        {call && <button type="button" className="btn ghost" onClick={() => onDone(false)}>Cancel</button>}
      </div>
    </form>
  );
}
