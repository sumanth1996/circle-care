// Sprint 60: small pieces that sit on existing screens. A visitor's own times on a visit they have: Running late
// (CC-557) and how long they can stay (CC-561), with Elder's home showing the new arrival time (CC-558) and a gentle
// leaving-soon note (CC-562). On the Help board, Waiting on someone (CC-559) with a check-back day (CC-560), and Quick add
// with its hints and member suggestions (CC-565, CC-566). On every home, a gentle add-to-home-screen card after the first
// sign-in on a phone (CC-570). Every rule lives in the data modules; these only show what they allow and call the actions.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CalendarClock, Clock, Hourglass, Smartphone, Timer, Zap } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member, nameOf, todayOf } from "../data/selectors";
import { can } from "../data/policy";
import { phiHint } from "../data/everyday";
import { fmtShortDay, fmtTime, fromMin, toMin } from "../lib/time";
import * as vtm from "../data/visitTimes";
import * as hw from "../data/helpWaiting";
import * as qa from "../data/quickAdd";
import * as hs from "../data/homeScreen";
import type { HelpRequest, State } from "../data/types";
import type { MyVisit } from "../data/visitTasks";
import { ClosingRing } from "./ring";
import { HealthHint } from "./chat";
import { HomeScreenSheet } from "./homeScreenSheet";
import { MotionIcon, Sheet, useToast } from "./ui";

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-557, CC-561: the visitor's own times                                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

const LATE_LABEL: Record<number, string> = { 15: "15 minutes", 30: "30 minutes", 60: "1 hour" };

/** On a visit I have (Tasks while visiting, and Family member's Help board): running late, how long I can stay, arrived and left. */
export function VisitTimes({ visit }: { visit: MyVisit }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [picking, setPicking] = useState(false);
  const t = vtm.visitTarget(state, visit.key);
  if (!t || !t.live || t.visitor !== me || !can(state, me, "write", "visitTimes")) return null;
  const rec = t.rec;
  const today = t.date === todayOf(state);
  const leave = vtm.leaveTime(t);
  const stayMin = rec.stay ? rec.stay.min : undefined;
  const late = (min: number) => {
    const until = fromMin(toMin(rec.late?.was ?? t.planned) + min);
    toast(rec.late ? `Your new time is ${fmtTime(until)}. No extra note was sent.` : `The circle will see you're coming at ${fmtTime(until)}`);
    actions.setVisitLate(visit.key, min);
    setPicking(false);
  };
  const name = `s60-stay-${visit.key.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <div className="s60-times" role="group" aria-label={`Your times, ${visit.label}`}>
      <p className="s60-arrive">
        <MotionIcon icon={Clock} size={18} />
        {rec.late
          ? <span>Arriving at <b>{fmtTime(rec.late.until)}</b> <s className="s60-was"><span className="sr-only">was </span>{fmtTime(rec.late.was)}</s></span>
          : <span>Arriving at {fmtTime(t.planned)}</span>}
      </p>
      {today && !rec.arrivedAt && (picking ? (
        <div className="s60-late-pick" role="group" aria-label="How late will you be?">
          <p className="s60-sub">How late will you be?</p>
          <div className="s60-chips">
            {vtm.LATE_CHOICES.map((m) => <button key={m} type="button" className="btn secondary sm" onClick={() => late(m)}>{LATE_LABEL[m]}</button>)}
            <button type="button" className="btn plain sm" onClick={() => setPicking(false)}>Cancel</button>
          </div>
          <p className="tiny muted">The circle sees only your new time, once. Nothing about where you are or why.</p>
        </div>
      ) : (
        <div className="s60-chips">
          <button type="button" className="btn secondary sm" onClick={() => setPicking(true)}><MotionIcon icon={Timer} size={16} /> Running late</button>
          <button type="button" className="btn sm" onClick={() => { actions.visitArrived(visit.key); toast("Checked in. Enjoy the visit."); }}>I'm here</button>
        </div>
      ))}
      {rec.arrivedAt && !rec.leftAt && today && (
        <div className="s60-chips">
          <span className="s60-tag">Arrived at {fmtTime(new Date(rec.arrivedAt))}</span>
          <button type="button" className="btn secondary sm" onClick={() => { actions.visitLeft(visit.key); toast("Thanks for visiting"); }}>I've left</button>
        </div>
      )}
      {rec.leftAt && <p className="s60-tag quiet">Left at {fmtTime(new Date(rec.leftAt))}</p>}
      {!rec.leftAt && (
        <fieldset className="s60-stay">
          <legend className="s60-sub">How long can you stay?</legend>
          <div className="s60-chips">
            {vtm.STAY_CHOICES.map((c) => (
              <label key={c.label} className={`s60-chip${stayMin === c.min ? " on" : ""}`}>
                <input type="radio" name={name} checked={stayMin === c.min} onChange={() => actions.setVisitStay(visit.key, c.min)} /> {c.label}
              </label>
            ))}
          </div>
          <p className="s60-leave-line" role="status">{leave ? vtm.leaveLine(leave) : stayMin === null ? "Not sure. No leaving time shows." : ""}</p>
        </fieldset>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-558, CC-562: on Elder's home                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

/** A polite live region that says each new line once, then keeps it. */
function SayOnce({ lines }: { lines: { key: string; text: string }[] }) {
  const said = useRef(new Set<string>());
  const latest = useRef(lines);
  latest.current = lines;
  const [text, setText] = useState("");
  const keys = lines.map((l) => `${l.key}|${l.text}`).join("§");
  // Only when a line is new or has changed.
  useEffect(() => {
    const fresh = latest.current.filter((l) => !said.current.has(`${l.key}|${l.text}`));
    if (!fresh.length) return;
    for (const l of fresh) said.current.add(`${l.key}|${l.text}`);
    setText(fresh.map((l) => `${l.text}.`).join(" "));
  }, [keys]);
  return <p className="sr-only" role="status" aria-live="polite">{text}</p>;
}

/** CC-558, CC-562: a visitor's new arrival time, and when 15 minutes are left, when they leave. Large text, no sound. */
export function ElderVisitTimes() {
  const { state } = useStore();
  const me = meId(state.persona);
  const arrivals = vtm.arrivalNotes(state, me);
  const leaving = vtm.leavingNotes(state, me);
  const lines = [
    ...arrivals.map((n) => ({ key: `a-${n.key}`, text: vtm.arrivalLine(n) })),
    ...leaving.map((n) => ({ key: `l-${n.key}`, text: vtm.leavingLine(n) })),
  ];
  if (!lines.length) return null;
  // The live region comes in empty and gets its words a moment later, so a screen reader says them, once (SayOnce).
  return (
    <section className="panel s60-elder" aria-label="Your visitors">
      {arrivals.map((n) => (
        <p key={n.key} className="s60-elder-line">
          <MotionIcon icon={CalendarClock} size={30} />
          <span>{n.role} is coming at <b>{fmtTime(n.until)}</b> <s className="s60-was"><span className="sr-only">not </span>{fmtTime(n.was)}</s></span>
        </p>
      ))}
      {leaving.map((n) => (
        <div key={n.key} className="s60-leave">
          <div className="s60-leave-ring" aria-hidden="true">
            <ClosingRing size={88} stroke={9} glow total={vtm.LEAVING_SOON_MIN} done={n.left} colors={["#2BB59A"]} label={`${n.left} minutes left`}>
              <span className="s60-left"><b>{n.left}</b><small>min</small></span>
            </ClosingRing>
          </div>
          <p className="s60-elder-line">{vtm.leavingLine(n)}</p>
        </div>
      ))}
      <SayOnce lines={lines} />
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-559, CC-560: waiting on someone                                                                               */
/* ---------------------------------------------------------------------------------------------------------------- */

/** CC-559 AC1: "Waiting on" and a few words, with an optional check-back day. The health-word check runs first, as in chat. */
export function WaitingSheet({ r, onClose }: { r: HelpRequest; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [on, setOn] = useState("");
  const [back, setBack] = useState("");
  const [hint, setHint] = useState<string[] | null>(null);
  const today = todayOf(state);
  const words = on.trim();
  const save = () => {
    actions.setHelpWaiting(r.id, words, back || undefined);
    toast(`Waiting on ${words}`);
    onClose();
  };
  const submit = () => {
    if (!words) return;
    const spotted = phiHint(state, words);
    if (spotted.length) setHint(spotted);
    else save();
  };
  if (hint) {
    return <HealthHint text={words} spotted={hint} canNote={false} onNote={() => undefined} onSend={save} onEdit={() => setHint(null)} sendLabel="Save anyway"
      intro="Everyone who sees this task sees who it's waiting on. Health details are safer on Elder's record, where her sharing choices decide who sees them."
      noNoteText="Edit it to leave the health detail out, or save it anyway." />;
  }
  return (
    <Sheet title="Waiting on someone" onClose={onClose}>
      <form className="stack s60-wait-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="field"><span>Waiting on</span>
          <input className="input" value={on} maxLength={hw.WAITING_MAX} onChange={(e) => setOn(e.target.value)} placeholder="e.g. Pharmacy" aria-describedby="s60-wait-count" />
        </label>
        <p id="s60-wait-count" className="tiny muted">A few words, up to {hw.WAITING_MAX} letters. {hw.WAITING_MAX - on.length} left.</p>
        <label className="field"><span>Check back on (optional)</span>
          <input className="input" type="date" min={today} value={back} onChange={(e) => setBack(e.target.value)} />
        </label>
        <p className="tiny muted">On that day it comes back to your list. With no day, we'll ask "Still waiting?" after 7 days.</p>
        <button type="submit" className="btn lg block" disabled={!words}>Save</button>
      </form>
    </Sheet>
  );
}

/** CC-559, CC-560: what a waiting task shows, and Guardian's buttons. */
export function WaitingInfo({ r }: { r: HelpRequest }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  if (!hw.isWaiting(r)) return null;
  const w = r.waiting!;
  const mine = can(state, me, "write", "help");
  const due = hw.backOnMyList(state, me, r);
  const ask = hw.stillWaiting(state, me, r);
  const back = () => { actions.helpBackToOpen(r.id); toast("Back to open"); };
  return (
    <div className="s60-wait stack">
      <p className="s60-wait-on"><MotionIcon icon={Hourglass} size={18} /> <b>{hw.waitingLine(r)}</b></p>
      {mine && <p className="tiny muted">{hw.waitingSince(r, nameOf(state, w.by))}</p>}
      {due && <p className="s60-tag warm">{hw.CHECK_BACK_TODAY}</p>}
      {!due && w.checkBack && mine && <p className="tiny muted">Check back on {fmtShortDay(w.checkBack)}</p>}
      {ask && (
        <div className="s60-ask" role="group" aria-label={hw.STILL_WAITING}>
          <p className="s60-sub">{hw.STILL_WAITING}</p>
          <p className="tiny muted">It's been 7 days or more.</p>
          <div className="s60-chips">
            <button type="button" className="btn secondary sm" onClick={() => { actions.keepHelpWaiting(r.id); toast("We'll ask again in 7 days"); }}>Yes, still waiting</button>
            <button type="button" className="btn sm" onClick={back}>Back to open</button>
          </div>
        </div>
      )}
      {mine && !ask && <button type="button" className="btn secondary sm s60-back" onClick={back}>Back to open</button>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-565, CC-566: quick add                                                                                        */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * CC-565: one typed line fills the form below it, for a look before saving. CC-566: an empty box shows a hint, and "@"
 * with letters lists matching people in this circle, as a combobox with its listbox (arrow keys, Enter, Escape).
 */
export function QuickAdd({ people, today, onFill }: { people: qa.QuickPerson[]; today: string; onFill: (p: qa.QuickParse) => void }) {
  const [line, setLine] = useState("");
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = closed ? [] : qa.suggest(line, people);
  const open = list.length > 0;
  const at = Math.min(active, Math.max(0, list.length - 1));
  const change = (v: string) => {
    setLine(v);
    setActive(0);
    setClosed(false);
    onFill(qa.parseQuickAdd(v, today, people));
  };
  const pick = (p: qa.QuickPerson) => { change(qa.pickSuggestion(line, p)); input.current?.focus(); };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); if (open) pick(list[at]); return; }
    if (!open) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((at + 1) % list.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((at - 1 + list.length) % list.length); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setClosed(true); }
  };
  return (
    <div className="s60-qa">
      <label htmlFor="s60-qa-input" className="s60-qa-label"><MotionIcon icon={Zap} size={18} /> Quick add</label>
      <input ref={input} id="s60-qa-input" className="input" type="text" autoComplete="off" value={line} onChange={(e) => change(e.target.value)} onKeyDown={key}
        role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls="s60-qa-list" aria-activedescendant={open ? `s60-qa-opt-${at}` : undefined} aria-describedby="s60-qa-hint" />
      <ul id="s60-qa-list" role="listbox" aria-label="People in this circle" className="s60-qa-list" hidden={!open}>
        {list.map((p, i) => (
          <li key={p.id} id={`s60-qa-opt-${i}`} role="option" aria-selected={i === at} className={i === at ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>@{p.name}</li>
        ))}
      </ul>
      <p id="s60-qa-hint" className="tiny s60-qa-hint">{line ? "Check the form below. Nothing is saved until you post it." : qa.QUICK_HINT}</p>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-570: a gentle add-to-home-screen card                                                                         */
/* ---------------------------------------------------------------------------------------------------------------- */

function usePhone(forced?: boolean) {
  const query = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(hs.PHONE_QUERY).matches : false);
  const [phone, setPhone] = useState(() => forced ?? query());
  useEffect(() => {
    if (forced !== undefined || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(hs.PHONE_QUERY);
    const on = () => setPhone(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, [forced]);
  return forced ?? phone;
}

const local = () => { try { return typeof window === "undefined" ? undefined : window.localStorage; } catch { return undefined; } };

/** CC-570: after the first sign-in on a phone, one small card. Placed below each home's own top content. */
export function HomeScreenCard({ phone, big = false }: { phone?: boolean; big?: boolean }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const isPhone = usePhone(phone);
  const [notNow, setNotNow] = useState(() => hs.saidNotNow(local(), me));
  const [sheet, setSheet] = useState(false);
  const show = hs.showPrompt({ first: hs.firstSignIn(state, me), phone: isPhone, standalone: hs.isStandalone(typeof window === "undefined" ? undefined : (window as never)), notNow });
  if (!show && !sheet) return null;
  return (
    <>
      {show && (
        <section className={`panel s60-hs-card${big ? " big" : ""}`} aria-labelledby="s60-hs-card-h">
          <h2 id="s60-hs-card-h" className="s60-hs-card-h"><MotionIcon icon={Smartphone} size={big ? 28 : 20} /> Add Circle Care to your home screen</h2>
          <p className="s60-hs-card-text">Open it with one tap, like an app. There's nothing to download.</p>
          <div className="s60-chips">
            <button type="button" className="btn" onClick={() => setSheet(true)}>Show me how</button>
            <button type="button" className="btn plain" onClick={() => { hs.sayNotNow(local(), me); setNotNow(true); }}>Not now</button>
          </div>
        </section>
      )}
      {sheet && <HomeScreenSheet onClose={() => setSheet(false)} />}
    </>
  );
}

/** Who a task could go to, by role name, for Quick add. Only current members of this circle. */
export function quickPeople(state: State, ids: string[]): qa.QuickPerson[] {
  return ids.map((id) => member(state, id)).filter((m): m is NonNullable<typeof m> => !!m && m.status === "active")
    .map((m) => ({ id: m.id, name: { elder: "Elder", guardian: "Guardian", family: "Family member", pro: "Caregiver" }[m.role] }));
}
