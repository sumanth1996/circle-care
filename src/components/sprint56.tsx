// Sprint 56: Christmas Week Calm. Guardian's weekly load board with one suggested hand-off (CC-368). The second check's
// confirmer picker (CC-484) sits on its Sprint 52 page. Every rule lives in the data modules; these screens show what
// the rules allow.

import type { CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Lock, Repeat, Scale } from "lucide-react";
import { useStore } from "../data/store";
import { meId } from "../data/selectors";
import { KINDS, minutesLabel } from "../data/coordinationTime";
import * as load from "../data/loadBoard";
import { MotionIcon } from "./ui";
// sprint56.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

/** /app/guardian/load-board: each person's coordination minutes this week, by kind, and one suggested hand-off. */
export function LoadBoardPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  if (!load.canSee(state, me)) return <div className="page narrow stack"><Back /><p className="muted">Only Guardian sees the load board.</p></div>;
  const list = load.rows(state, me);
  const tip = load.handOff(state, me);
  const max = Math.max(1, ...list.map((r) => r.total));
  return (
    <div className="page narrow stack s56-page" style={gap("18px")}>
      <Back />
      <div className="page-head s52-head">
        <span className="s52-badge" aria-hidden="true"><MotionIcon icon={Scale} size={22} /></span>
        <div><p className="page-kicker">This week, since Monday</p><h1>{load.TITLE}</h1></div>
      </div>
      {!list.length ? (
        <section className="panel stack" data-testid="load-empty"><p style={{ margin: 0 }}>{load.EMPTY}</p></section>
      ) : (
        <>
          <section className="panel stack" style={gap("14px")} aria-label="Coordination time by person">
            <ul className="s56-rows">
              {list.map((r) => (
                <li key={r.id} data-testid="load-row">
                  <div className="s56-row-head">
                    <b className="s56-name">{r.name}</b>
                    <span className="s56-total">{r.total ? `${minutesLabel(r.total)} · ${load.pct(r.share)}` : "None this week"}</span>
                  </div>
                  <span className="s56-bar" role="img" aria-label={`${r.name}: ${r.total ? KINDS.filter((k) => r.byKind[k.key]).map((k) => `${k.label} ${minutesLabel(r.byKind[k.key])}`).join(", ") : "nothing noted"}`}>
                    {KINDS.map((k) => r.byKind[k.key] ? <span key={k.key} className={`s56-seg s56-${k.key}`} style={{ width: `${(r.byKind[k.key] / max) * 100}%` }} /> : null)}
                  </span>
                </li>
              ))}
            </ul>
            <ul className="s56-key" aria-label="Kinds of work">
              {KINDS.map((k) => <li key={k.key}><span className={`s56-dot s56-${k.key}`} aria-hidden="true" />{k.label}</li>)}
            </ul>
          </section>
          {tip && (
            <section className="panel stack s56-tip" style={gap("10px")} data-testid="load-tip">
              <h2 className="notes-h" style={{ margin: 0 }}><Repeat size={18} aria-hidden="true" /> {tip.name} is carrying {load.pct(tip.share)} this week</h2>
              {tip.taskTitle ? (
                <>
                  <p style={{ margin: 0 }}>You could offer <b>{tip.taskTitle}</b> as a standing job, so someone else owns it.</p>
                  <Link className="btn" style={{ alignSelf: "flex-start" }} to="/app/guardian/jobs" state={{ newJob: tip.taskTitle }}>Make it a standing job</Link>
                </>
              ) : (
                <p style={{ margin: 0 }}>None of their care tasks repeats, so there's no standing job to suggest. You could ask someone to take a call or a refill.</p>
              )}
            </section>
          )}
        </>
      )}
      <p className="tiny center"><Lock size={12} aria-hidden="true" /> Only you see this board, and only weekly totals. Nobody's single entries show.</p>
    </div>
  );
}
