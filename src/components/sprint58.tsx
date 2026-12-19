// Sprint 58: Calm Saves, On-call Evenings & Fair Shares. The on-call rota and its swaps (CC-537, CC-538), the monthly
// circle recap and its print layout (CC-549, CC-550), and the visit tasks page (CC-543, CC-544). Every rule lives in the
// data modules; these screens show what the rules allow and call the actions.

import { useEffect, type CSSProperties } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarRange, ClipboardCheck, HandHeart, Moon, Printer } from "lucide-react";
import { useStore } from "../data/store";
import { meId, todayOf } from "../data/selectors";
import { can } from "../data/policy";
import * as oc from "../data/onCall";
import * as mr from "../data/monthRecap";
import { DUMMY_PROFILE } from "./demoTour/roleSwitch";
import { fmtShortDay } from "../lib/time";
import { MotionIcon, useToast } from "./ui";
import { WhileThere } from "./s58Widgets";
import type { S58Path } from "./s58Paths";
// sprint58.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back no-print" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon, lead }: { kicker: string; title: string; icon: typeof Moon; lead: string }) {
  return (
    <>
      <div className="page-head s52-head">
        <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
        <div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
      </div>
      <p className="s58-lead">{lead}</p>
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-537, CC-538: who is on call each evening                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

function Evening({ date }: { date: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const guardian = can(state, me, "write", "onCall");
  const st = oc.nightState(state, date);
  const n = oc.nightOn(state, date);
  const today = todayOf(state);
  const dayName = date === today ? "Tonight" : fmtShortDay(date);
  const mine = oc.isMine(state, date, me);
  const open = !!n && oc.offerOpen(state, n);
  const lapsed = !!n && oc.offerLapsed(state, n);
  const canOffer = oc.canOffer(state, date, me);
  return (
    <li className={`panel s58-night${st.kind === "nobody" ? " nobody" : ""}`}>
      <div className="s58-night-main">
        <p className="s58-night-day">{dayName}</p>
        <p className="s58-night-who">{st.kind === "set" && st.memberId === me ? "You" : oc.nightWords(st)}</p>
        {open && <p className="s58-tag">Offered to the circle</p>}
        {lapsed && mine && <p className="tiny muted">Nobody took it by 4 PM, so it stays with you.</p>}
      </div>
      <div className="s58-row">
        {guardian && (
          <label className="field s58-pick"><span>Who is on call</span>
            <select className="input" value={n?.memberId ?? ""} onChange={(e) => { actions.setOnCall(date, e.target.value); toast(e.target.value ? `${oc.roleName(state, e.target.value)} is on call ${dayName === "Tonight" ? "tonight" : dayName}` : "Evening cleared"); }}>
              <option value="">{oc.NOT_SET}</option>
              {oc.onCallPeople(state).map((m) => <option key={m.id} value={m.id}>{oc.ROLE_NAME[m.role]}</option>)}
            </select>
          </label>
        )}
        {canOffer && <button type="button" className="btn secondary sm" onClick={() => { actions.offerOnCall(date); toast("Offered to the circle until 4 PM that day"); }}>Offer this night</button>}
        {open && mine && <button type="button" className="btn plain sm" onClick={() => { actions.withdrawOnCallOffer(date); toast("Offer taken back"); }}>Take it back</button>}
        {oc.canTake(state, date, me) && <button type="button" className="btn sm" onClick={() => { actions.takeOnCall(date); toast(`You're on call ${dayName === "Tonight" ? "tonight" : dayName}`); }}>Take this night</button>}
      </div>
    </li>
  );
}

function OnCallPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const guardian = can(state, me, "write", "onCall");
  return (
    <section className="stack" style={gap("16px")}>
      <Back />
      <Head kicker="Evenings" title="On call" icon={Moon}
        lead={guardian ? "Pick who is on call each evening. Everyone sees it, and Elder sees it on her home." : "Who is on call each evening. If you can't do yours, offer it to the circle."} />
      <p className="panel s58-not-emergency strong">{oc.NOT_EMERGENCY}</p>
      <ol className="s58-list" aria-label="On-call evenings">
        {oc.rotaDates(state).map((d) => <Evening key={d} date={d} />)}
      </ol>
      <p className="tiny muted">An offer stays open until 4 PM that day. If nobody takes it, the evening stays with whoever offered it, and Guardian is told.</p>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-549, CC-550: the monthly circle recap                                                                         */
/* ---------------------------------------------------------------------------------------------------------------- */

function MonthRecapPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [params, setParams] = useSearchParams();
  const months = mr.pickableMonths(state);
  const asked = params.get("month");
  const month = asked && months.includes(asked) ? asked : months[0];
  const view = mr.recapFor(state, me, month);
  useEffect(() => { actions.viewMonthRecap(month); }, [actions, month]);
  const print = () => { actions.printMonthRecap(month); toast("Opening print"); window.print?.(); };
  return (
    <section className="stack s58-month" style={gap("16px")}>
      <Back />
      <div className="no-print">
        <Head kicker="Recaps" title="Month recap" icon={CalendarRange} lead="How the circle shared the load in a month that has ended, by role. Counts only." />
      </div>
      <p className="s58-print-only s58-print-head">{DUMMY_PROFILE} · Elder's circle · Month recap, {mr.monthName(month)}</p>
      <div className="s58-row no-print">
        <label className="field s58-date"><span>Which month?</span>
          <select className="input" value={month} onChange={(e) => setParams({ month: e.target.value }, { replace: true })}>
            {months.map((m) => <option key={m} value={m}>{mr.monthName(m)}</option>)}
          </select>
        </label>
        <Link className="btn plain sm" to="/app/guardian/recaps">Evening recaps</Link>
      </div>
      {view.kind === "paused" ? (
        <p className="panel s58-calm" role="status">{mr.PAUSED}</p>
      ) : view.kind === "none" ? (
        <p className="panel s58-calm" role="status">Month recaps are for Guardian.</p>
      ) : (
        <article className="panel s58-recap" aria-labelledby="s58-recap-h">
          <h2 id="s58-recap-h" className="s58-recap-h">{mr.monthName(view.month)}{view.demo && <span className="s58-tag">{DUMMY_PROFILE}</span>}</h2>
          <div className="s58-table-wrap">
            <table className="s58-table">
              <caption className="sr-only">Counts by role for {mr.monthName(view.month)}</caption>
              <thead><tr><th scope="col">Role</th>{mr.COLUMNS.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.role}>
                    <th scope="row">{oc.ROLE_NAME[r.role]}</th>
                    {mr.COLUMNS.map((c) => <td key={c.key}>{view.shown[c.key] ? (r.role === "elder" && c.key !== "posts" ? "–" : r[c.key]) : mr.NOT_SHARED}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tiny muted">Counts only: no names, notes or health details. A column Elder isn't sharing with you shows Not shared.</p>
          <button type="button" className="btn no-print" style={{ alignSelf: "flex-start" }} onClick={print}><Printer size={18} aria-hidden="true" /> Print or save</button>
        </article>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-543, CC-544: while you're there                                                                               */
/* ---------------------------------------------------------------------------------------------------------------- */

function VisitTasksPage() {
  const { state } = useStore();
  const p = state.persona;
  return (
    <section className="stack" style={gap("16px")}>
      <Back />
      <Head kicker="Visits" title="While you're there" icon={ClipboardCheck}
        lead="Tasks on the Help board for the day of your visit. Add any you can do, then tick them off when you check in." />
      <WhileThere empty />
      {p && p !== "elder" && <Link className="btn plain" style={{ alignSelf: "flex-start" }} to={p === "family" ? "/app/family" : `/app/${p}/help`}><HandHeart size={18} aria-hidden="true" /> Open the Help board</Link>}
    </section>
  );
}

export function S58Page({ path }: { path: S58Path }) {
  switch (path) {
    case "on-call": return <OnCallPage />;
    case "month-recap": return <MonthRecapPage />;
    case "visit-tasks": return <VisitTasksPage />;
  }
}
