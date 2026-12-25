// Sprint 50: Call-backs, Pill Looks & Kind Errors. The screens for Please call me and I called (CC-457, CC-458), what
// a pill looks like and its chip on the reminder (CC-459, CC-460), rides to appointments (CC-461, CC-462), Elder's
// day clock and next visit (CC-463, CC-471), what is waiting for my summary (CC-446) and the idle warning (CC-465).
// Every rule lives in the data modules and the server; these screens show what the rules allow and call the actions.

import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Car, CheckCircle2, Clock3, Hourglass, PhoneCall, Pill, Users } from "lucide-react";
import { useStore } from "../data/store";
import { meId, clock } from "../data/selectors";
import { can } from "../data/policy";
import type { PillColour, PillLook, PillLookShape } from "../data/types";
import * as cb from "../data/callRequests";
import * as pl from "../data/pillLook";
import * as rides from "../data/rides";
import * as glance from "../data/elderGlance";
import * as digest from "../data/digest";
import { fmtShortDay, fmtTime, relative } from "../lib/time";
import { MotionIcon, Toggle, useToast } from "./ui";
import { CountdownMessage } from "./s55Widgets"; // Sprint 55, CC-472
// sprint50.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title }: { kicker: string; title: string }) {
  return <div className="page-head"><div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div></div>;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-463: Elder's day clock                                                                                        */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * "Sunday afternoon, December 13", large, in Elder's own time zone. It checks the time every 30 seconds and changes
 * its words in place. It is ordinary text, not a live region, so a screen reader reads it once when it reaches it and
 * is never interrupted when the words change.
 */
export function ElderDayClock() {
  const { state } = useStore();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const c = glance.elderClockWords(state, clock(state));
  return (
    <p className="dc-clock" data-testid="elder-day-clock">
      <span className="dc-day">{c.day} {c.part},</span> <span className="dc-date">{c.date}</span>
    </p>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-471: who visits next                                                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

/** "Family member visits in 3 days, Wednesday". Hidden, not empty, when no visit is planned. */
export function ElderNextVisit() {
  const { state } = useStore();
  if (!can(state, meId("elder"), "read", "visits")) return null;
  const v = glance.nextVisit(state);
  if (!v) return null;
  return (
    <section className="elder-tile nv-card" aria-label="Next visit">
      <span className="nv-icon"><MotionIcon icon={Users} size={34} /></span>
      <p className="nv-text">{v.text}</p>
      {/* Sprint 55, CC-472: the visitor's short message, with "Hide message". */}
      <CountdownMessage visitId={v.id} />
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-457, CC-458: Please call me                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * Elder's calm "Please call me" card. It is deliberately nothing like SOS: blue, no siren, no sound, no emergency
 * words. Elder picks one person. Below it, each request says who was asked and then "Called back"; after a day with
 * no call it offers "Ask someone else?".
 */
export function ElderCallBack() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [picking, setPicking] = useState<null | { moveId?: string; except?: string }>(null);
  const people = cb.callablePeople(state).filter((m) => m.id !== picking?.except);
  const lines = cb.elderCallLines(state);
  if (!cb.callablePeople(state).length) return null;
  const pick = (to: string, name: string) => {
    if (picking?.moveId) actions.askSomeoneElse(picking.moveId, to);
    else actions.requestCall(to);
    setPicking(null);
    toast(`${name} will see you'd like a call`);
  };
  return (
    <section className="elder-tile cb-card" aria-labelledby="cb-title">
      <h2 id="cb-title" className="cb-title"><MotionIcon icon={PhoneCall} size={30} /> Talk to someone</h2>
      {!picking ? (
        <button type="button" className="btn cb-ask" onClick={() => setPicking({})}>Please call me</button>
      ) : (
        <div className="cb-pick" role="group" aria-label="Who would you like a call from?">
          <p className="cb-q">Who would you like a call from?</p>
          {people.map((m) => (
            <button key={m.id} type="button" className="btn secondary cb-person" onClick={() => pick(m.id, m.short)}>{m.short}</button>
          ))}
          <button type="button" className="btn plain" onClick={() => setPicking(null)}>Not now</button>
        </div>
      )}
      {lines.length > 0 && (
        <ul className="cb-lines" aria-label="Your call requests">
          {lines.map((l) => (
            <li key={l.id} className={l.state}>
              {l.state === "called" ? (
                <><CheckCircle2 size={22} aria-hidden="true" /> <span><b>{l.name}</b> {cb.CALLED_BACK}</span></>
              ) : l.state === "stale" ? (
                <>
                  <span><b>{l.name}</b> hasn't called yet.</span>
                  <button type="button" className="btn secondary cb-else" onClick={() => setPicking({ moveId: l.id, except: l.to })}>{cb.ASK_SOMEONE_ELSE}</button>
                </>
              ) : (
                <><Clock3 size={22} aria-hidden="true" /> <span>You asked <b>{l.name}</b> to call</span></>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** CC-458: on Alerts, each open request I can mark, with "I called". Guardian sees every open one. */
export function CallRequestsPanel() {
  const { state, actions } = useStore();
  const toast = useToast();
  const p = state.persona;
  if (!p || p === "elder") return null;
  const mine = cb.requestsFor(state, meId(p));
  if (!mine.length) return null;
  return (
    <section className="panel cb-panel stack" style={gap("8px")} aria-labelledby="cb-panel-h">
      <h2 id="cb-panel-h" className="cb-panel-h"><MotionIcon icon={PhoneCall} size={22} color="var(--blue)" /> Elder would like a call</h2>
      <ul className="cb-open">
        {mine.map((r) => (
          <li key={r.id}>
            <span className="grow">{cb.CALL_NOTE_TEXT}{r.to !== meId(p) ? ` (asked ${state.members.find((m) => m.id === r.to)?.short ?? "someone"})` : ""} <span className="tiny">{relative(r.at, clock(state))}</span></span>
            <button type="button" className="btn" onClick={() => { actions.markCalled(r.id); toast("Elder will see you called back"); }}>I called</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-459, CC-460: what a pill looks like                                                                           */
/* ---------------------------------------------------------------------------------------------------------------- */

function ShapeSvg({ shape, fill, edge, size = 22 }: { shape?: PillLookShape; fill: string; edge: string; size?: number }) {
  const common = { fill, stroke: edge, strokeWidth: 1.5 };
  const s = shape ?? "round";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="pl-shape">
      {s === "round" && <circle cx="12" cy="12" r="8" {...common} />}
      {s === "oval" && <ellipse cx="12" cy="12" rx="10" ry="6.5" {...common} />}
      {s === "capsule" && <rect x="2" y="7" width="20" height="10" rx="5" {...common} />}
      {s === "oblong" && <rect x="2" y="7.5" width="20" height="9" rx="3" {...common} />}
      {s === "square" && <rect x="5" y="5" width="14" height="14" rx="2.5" {...common} />}
      {s === "triangle" && <path d="M12 4 L20.5 19 H3.5 Z" strokeLinejoin="round" {...common} />}
    </svg>
  );
}

/**
 * CC-460: the small chip beside a medicine's name. The shape is drawn in its colour, and the colour, shape and
 * marking are also written out, so colour never carries the meaning alone. The text uses the page's ink colour, so it
 * meets contrast at every text size.
 */
export function PillLookChip({ look }: { look?: PillLook }) {
  if (!pl.hasLook(look)) return null;
  const c = pl.COLOURS.find((x) => x.key === look!.colour);
  const words = pl.lookWords(look);
  return (
    <span className="pl-chip" role="img" aria-label={`Looks like: ${words}`} title={pl.LOOK_HINT}>
      <ShapeSvg shape={look!.shape} fill={c?.fill ?? "transparent"} edge={c?.edge ?? "currentColor"} />
      <span className="pl-chip-t" aria-hidden="true">{words}</span>
    </span>
  );
}

/** The look Elder may see for a medicine, or nothing. */
export function useElderLook(med: { look?: PillLook }) {
  const { state } = useStore();
  return pl.lookFor(state, meId("elder"), med);
}

/** CC-459: record what each medicine looks like. Optional, for recognition only. */
export function PillLooksPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const p = state.persona ?? "guardian";
  const me = meId(p);
  const canEdit = pl.canRecordLook(state, me);
  const meds = state.meds.filter((m) => !m.paused);
  if (!can(state, me, "read", "meds")) {
    return <div className="page narrow stack"><Back /><Head kicker="Medicines" title="What pills look like" /><p>You can't see Elder's medicines.</p></div>;
  }
  return (
    <div className="page narrow stack" style={gap("16px")}>
      <Back />
      <Head kicker="Medicines" title="What pills look like" />
      <p className="pl-hint" id="pl-hint"><MotionIcon icon={Pill} size={18} color="var(--blue)" /> {pl.LOOK_HINT[0].toUpperCase() + pl.LOOK_HINT.slice(1)} Every field is optional.</p>
      {meds.map((m) => <LookForm key={m.id} medId={m.id} name={`${m.name} ${m.strength}`} look={pl.lookFor(state, me, m)} canEdit={canEdit}
        onSave={(input) => { actions.setPillLook(m.id, input); toast(pl.hasLook(input) ? "Look saved" : "Look cleared"); }} />)}
    </div>
  );
}

function LookForm({ medId, name, look, canEdit, onSave }: { medId: string; name: string; look?: PillLook; canEdit: boolean; onSave: (l: pl.LookInput) => void }) {
  const [colour, setColour] = useState<PillColour | "">(look?.colour ?? "");
  const [shape, setShape] = useState<PillLookShape | "">(look?.shape ?? "");
  const [marking, setMarking] = useState(look?.marking ?? "");
  const id = `pl-${medId}`;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave({ colour: colour || undefined, shape: shape || undefined, marking: pl.cleanMarking(marking) || undefined });
  };
  return (
    <form className="panel pl-form stack" style={gap("10px")} onSubmit={submit} aria-labelledby={`${id}-h`}>
      <div className="row pl-row">
        <h2 id={`${id}-h`} className="pl-name">{name}</h2>
        <PillLookChip look={look} />
      </div>
      {canEdit ? (
        <>
          <div className="pl-fields">
            <label className="field"><span>Colour</span>
              <select value={colour} onChange={(e) => setColour(e.target.value as PillColour | "")} aria-describedby="pl-hint">
                <option value="">Not set</option>
                {pl.COLOURS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <label className="field"><span>Shape</span>
              <select value={shape} onChange={(e) => setShape(e.target.value as PillLookShape | "")} aria-describedby="pl-hint">
                <option value="">Not set</option>
                {pl.SHAPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
            <label className="field"><span>Marking</span>
              <input value={marking} maxLength={pl.MARKING_MAX} onChange={(e) => setMarking(e.target.value)} placeholder="Such as L 5" aria-describedby="pl-hint" />
            </label>
          </div>
          <div className="row" style={gap("8px")}><button type="submit" className="btn">Save look</button></div>
        </>
      ) : !look && <p className="tiny">No look recorded yet.</p>}
    </form>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-461, CC-462: rides to appointments                                                                            */
/* ---------------------------------------------------------------------------------------------------------------- */

export function RidesPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const p = state.persona ?? "guardian";
  const me = meId(p);
  const marks = rides.canMarkRide(state, me);
  const list = rides.ridesFor(state, me, marks);
  return (
    <div className="page narrow stack" style={gap("16px")}>
      <Back />
      <Head kicker="Appointments" title="Rides" />
      <p className="muted">{marks ? "Turn on Ride needed and anyone in the circle can say they'll drive." : "Appointments that need a driver. You see when and where."}</p>
      {list.length === 0 ? (
        <div className="empty"><MotionIcon icon={Car} size={30} /><p>{marks ? "No upcoming appointments." : "No rides needed right now."}</p></div>
      ) : (
        <ul className="rd-list">
          {list.map((r) => (
            <li key={r.id} className={`panel rd-row ${r.covered ? "covered" : r.needed ? "needed" : ""}`}>
              <div className="grow">
                <p className="rd-when"><b>{fmtShortDay(r.date)}, {fmtTime(r.time)}</b></p>
                {r.title && <p className="rd-what">{r.title}</p>}
                <p className="tiny">{r.location}</p>
                {/* Sprint 65, CC-589: when to set off. */}
                {r.leaveBy && <p className="s65-leave"><MotionIcon icon={Car} size={16} /> {r.leaveBy}</p>}
                {r.needed && (
                  <p className={`badge ${r.covered ? "green" : "orange"} rd-badge`}>
                    {r.covered ? `${rides.RIDE_COVERED}: ${r.driver}` : rides.RIDE_NEEDED}
                  </p>
                )}
              </div>
              <div className="rd-actions">
                {marks && <Toggle label={`Ride needed for ${fmtShortDay(r.date)} at ${fmtTime(r.time)}`} checked={r.needed} onChange={(v) => actions.setRideNeeded(r.id, v)} />}
                {r.needed && !r.covered && p !== "elder" && (
                  <button type="button" className="btn" onClick={() => { actions.claimRide(r.id); toast("Thanks, the circle can see you're driving"); }}>I'll drive</button>
                )}
                {r.mine && <button type="button" className="btn secondary" onClick={() => { actions.releaseRide(r.id); toast("Ride needed again"); }}>Can't make it</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-446: waiting for my summary                                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

/** On the bell: what waits for my next summary, newest first, each with Read now. Hidden when nothing waits. */
export function WaitingForSummary() {
  const { state, actions } = useStore();
  const p = state.persona;
  if (!p) return null;
  const heading = digest.waitingHeading(state, p);
  const waiting = digest.waitingNewest(state, p);
  if (!heading || !waiting.length) return null;
  return (
    <section className="panel ws-group stack" style={gap("8px")} aria-labelledby="ws-h">
      <h2 id="ws-h" className="ws-h"><MotionIcon icon={Hourglass} size={22} color="var(--blue)" /> {heading}</h2>
      <ul className="ws-list">
        {waiting.map((a) => (
          <li key={a.id}>
            <span className="grow"><span className="ws-title">{a.title}</span> <span className="tiny">{relative(a.at, clock(state))}</span></span>
            <button type="button" className="btn secondary" onClick={() => actions.readEarly(a.id)} aria-label={`Read now: ${a.title}`}>Read now</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
