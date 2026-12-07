// Sprint 28 "Shift Patterns & Coverage" screens for caregivers and Elder: "My shifts" with the tasks that go with
// each shift (CC-266), days I can't work (CC-267), requests to cover (CC-268) and Elder's "Coming today" tile (CC-270).

import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, CalendarOff, Pill, Volume2, UserRound, Repeat, Clock, CalendarClock } from "lucide-react";
import { useStore } from "../data/store";
import { member, nameOf, todayOf } from "../data/selectors";
import { askedOf, comingToday, comingTodaySay, movedLine, myShifts, personTag, shiftPeople, unavailableFor, REASON_MAX, TYPE_LABEL } from "../data/rota";
import type { RotaShift } from "../data/types";
import { Avatar, EmptyState, Sheet, useSpeech, useToast } from "./ui";
import { emptyCopy } from "./emptyCopy";
import { fmtShortDay, fmtTime } from "../lib/time";
import { AskShiftButton, ShiftAskLine } from "./askCircle"; // Sprint 41, CC-149

/** CC-266, CC-267, CC-268: the signed-in caregiver's rota shifts for the next two weeks. */
export function MyShifts({ empty = false }: { empty?: boolean }) {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const [off, setOff] = useState(false);
  const [swap, setSwap] = useState<RotaShift | null>(null);
  const shifts = myShifts(state, me);
  const asked = askedOf(state, me);
  const mine = unavailableFor(state, me).filter((u) => u.by === me && u.date >= todayOf(state)).sort((a, b) => a.date.localeCompare(b.date));
  const today = todayOf(state);
  const me_ = member(state, me);
  const tag = personTag(state, me_);
  if (!empty && !state.rota?.patterns.length && !shifts.length && !asked.length && !mine.length) return null;

  return (
    <section className="stack" style={{ "--gap": "10px" } as React.CSSProperties} aria-labelledby="my-shifts-h">
      <div className="row wrap" style={{ justifyContent: "space-between" }}>
        <h2 className="section-title" id="my-shifts-h">My shifts{tag ? <span className="badge" style={{ marginLeft: 8 }}>{tag}</span> : null}</h2>
        <button className="btn sm secondary" onClick={() => setOff(true)}><CalendarOff size={16} /> Days I can't work</button>
      </div>

      {asked.map((sh) => (
        <div key={sh.id} className="panel row wrap" style={{ boxShadow: "0 0 0 2px var(--care), var(--shadow-soft)" }} role="group" aria-label="Request to cover a shift">
          <span className="grow"><b>Guardian asked if you can cover</b><span className="muted small" style={{ display: "block" }}>{TYPE_LABEL[sh.type]} shift, {fmtShortDay(sh.date)}, {fmtTime(sh.start)} to {fmtTime(sh.end)}</span></span>
          <button className="btn" onClick={() => { actions.answerCover(sh.id, true); toast("You're on that shift"); }}><Check size={16} /> Yes, I'll cover</button>
          <button className="btn secondary" onClick={() => { actions.answerCover(sh.id, false); toast("Guardian will know you can't"); }}>I can't</button>
        </div>
      ))}

      {/* CC-336: Guardian plans the rota, so an empty list says so instead of offering a button. */}
      {shifts.length === 0 && <EmptyState icon={CalendarClock} {...emptyCopy("shifts", false)} />}
      {shifts.length > 0 && <div className="list">
        {shifts.map(({ shift, tasks }) => (
          <div key={shift.id} className="list-row" style={{ alignItems: "flex-start", flexDirection: "column", gap: 8 }} data-testid="my-shift">
            <div className="row" style={{ width: "100%", flexWrap: "wrap" }}>
              <Clock size={18} color="var(--care)" aria-hidden="true" />
              <span className="grow"><b>{shift.date === today ? "Today" : fmtShortDay(shift.date)}</b> · {TYPE_LABEL[shift.type]} {fmtTime(shift.start)} to {fmtTime(shift.end)}</span>
              {shift.date >= today && <button className="btn sm plain" onClick={() => setSwap(shift)} aria-label={`Ask to swap the ${fmtShortDay(shift.date)} shift`}><Repeat size={14} /> Swap</button>}
              {/* Sprint 41, CC-149: while she's checked in, a caregiver can ask the circle to cover an upcoming shift. */}
              <AskShiftButton shift={shift} />
            </div>
            <ShiftAskLine shiftId={shift.id} />
            <ul className="stack" style={{ "--gap": "4px", listStyle: "none", padding: 0, margin: 0, width: "100%" } as React.CSSProperties} aria-label={`Tasks for the ${fmtShortDay(shift.date)} shift`}>
              {tasks.map((t) => {
                const moved = movedLine(state, t);
                const canTick = shift.date === today;
                return (
                  <li key={t.id} className="row" style={{ "--gap": "8px" } as React.CSSProperties}>
                    {canTick ? (
                      <input type="checkbox" id={`st-${t.id}`} checked={!!t.doneBy} onChange={(e) => actions.doneShiftTask(t.id, e.target.checked)} style={{ width: 22, height: 22 }} />
                    ) : <span aria-hidden="true" style={{ width: 22 }}>•</span>}
                    <label htmlFor={canTick ? `st-${t.id}` : undefined} className="grow">
                      {t.medicines && <Pill size={14} color="var(--blue)" aria-hidden="true" style={{ verticalAlign: "-2px", marginRight: 4 }} />}
                      {t.medicines ? <Link to={state.persona === "family" ? "/app/family/doses" : "/app/caregiver"}>{t.title}</Link> : t.title}
                      {moved && <span className="badge" style={{ marginLeft: 6 }}>{moved}</span>}
                      {t.doneBy && <span className="tiny"> · done by {nameOf(state, t.doneBy)} at {fmtTime(t.doneAt!)}</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>}

      {mine.length > 0 && (
        <div className="list" aria-label="Days you can't work">
          {mine.map((u) => (
            <div key={u.id} className="list-row">
              <CalendarOff size={18} color="var(--muted)" aria-hidden="true" />
              <span className="grow">{fmtShortDay(u.date)}{u.reason ? <span className="list-sub"> · {u.reason} (only you see this)</span> : null}</span>
              <button className="btn sm plain" onClick={() => { actions.unmarkUnavailable(u.id); toast("Marked as available"); }}>I can work</button>
            </div>
          ))}
        </div>
      )}

      {off && <OffSheet onClose={() => setOff(false)} onSave={(dates, reason) => { actions.markUnavailable(dates, reason); setOff(false); toast("Guardian will see you can't work those days"); }} />}
      {swap && <SwapSheet shift={swap} onClose={() => setSwap(null)} onSend={(to, reason) => { actions.requestRotaSwap(swap.id, to, reason); setSwap(null); toast("Request sent to Guardian"); }} />}
    </section>
  );
}

function OffSheet({ onClose, onSave }: { onClose: () => void; onSave: (dates: string[], reason?: string) => void }) {
  const { state } = useStore();
  const [from, setFrom] = useState(todayOf(state));
  const [until, setUntil] = useState(todayOf(state));
  const [reason, setReason] = useState("");
  const dates: string[] = [];
  for (let d = new Date(`${from}T12:00:00`); d <= new Date(`${until}T12:00:00`) && dates.length < 60; d.setDate(d.getDate() + 1)) dates.push(d.toISOString().slice(0, 10));
  return (
    <Sheet title="Days I can't work" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (dates.length) onSave(dates, reason); }}>
        <div className="grid-2">
          <div className="field"><label htmlFor="off-from">From</label><input id="off-from" type="date" className="input" min={todayOf(state)} value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > until) setUntil(e.target.value); }} /></div>
          <div className="field"><label htmlFor="off-until">Until</label><input id="off-until" type="date" className="input" min={from} value={until} onChange={(e) => setUntil(e.target.value)} /></div>
        </div>
        <div className="field"><label htmlFor="off-reason">Reason (optional)</label><input id="off-reason" className="input" maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
          <span className="hint">Only you see the reason. Guardian sees the days and which shifts need cover.</span></div>
        <button className="btn lg block" disabled={!dates.length}>Save {dates.length} {dates.length === 1 ? "day" : "days"}</button>
      </form>
    </Sheet>
  );
}

function SwapSheet({ shift, onClose, onSend }: { shift: RotaShift; onClose: () => void; onSend: (to: string, reason: string) => void }) {
  const { state, me } = useStore();
  const others = shiftPeople(state).filter((m) => m.id !== me);
  const [to, setTo] = useState(others[0]?.id ?? "");
  const [reason, setReason] = useState("");
  return (
    <Sheet title="Ask to swap this shift" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (to) onSend(to, reason); }}>
        <p className="muted">{TYPE_LABEL[shift.type]} shift, {fmtShortDay(shift.date)}, {fmtTime(shift.start)} to {fmtTime(shift.end)}. Guardian approves the final swap, and only this shift changes.</p>
        <fieldset className="list flat" style={{ border: 0, padding: 0 }}>
          <legend className="sr-only">Swap with</legend>
          {others.map((m) => (
            <label key={m.id} className="list-row" style={{ cursor: "pointer" }}>
              <Avatar m={m} size={32} /><span className="grow">{m.name} <span className="list-sub">· {m.relation}</span></span>
              <input type="radio" name="rswap-to" checked={to === m.id} onChange={() => setTo(m.id)} style={{ width: 20, height: 20 }} />
            </label>
          ))}
        </fieldset>
        <div className="field"><label htmlFor="rsw-r">Reason (optional)</label><input id="rsw-r" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        <button className="btn lg block" disabled={!to}>Send request</button>
      </form>
    </Sheet>
  );
}

/** CC-270: on Elder's home, who is coming today and when, with a photo. Never blank when a shift is uncovered. */
export function ComingTodayTile() {
  const { state } = useStore();
  const { speak, supported } = useSpeech();
  const c = comingToday(state);
  if (!c) return null;
  const say = comingTodaySay(c);
  return (
    <section className="elder-tile coming" aria-label="Coming today" style={{ position: "relative", minHeight: 0 }}>
      {c.kind === "person" ? <Avatar m={c.person} size={64} /> : <UserRound size={56} aria-hidden="true" color="var(--elder)" />}
      <span className="grow">
        <span className="k" style={{ display: "block" }}>Coming today</span>
        <span className="v" style={{ display: "block" }}>{c.kind === "arranging" ? "Guardian is arranging someone" : c.here ? `${c.person.short} is here` : `${c.person.short}, ${fmtTime(c.start)}`}</span>
        <span className="s" style={{ display: "block" }}>{c.kind === "arranging" ? `For ${fmtTime(c.start)} to ${fmtTime(c.end)}` : `${c.here ? "With you" : "Staying"} until ${fmtTime(c.end)}`}</span>
      </span>
      {supported && state.settings.readAloud && (
        <button className="btn secondary" style={{ width: 48, height: 48, padding: 0, flex: "none" }} aria-label="Read who is coming today" onClick={() => speak(say)}><Volume2 size={24} /></button>
      )}
    </section>
  );
}
