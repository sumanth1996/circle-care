import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, PhoneCall, PhoneIncoming, PhoneOff, PhoneMissed } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf } from "../data/selectors";
import { can, roleOf } from "../data/policy";
import {
  DEFAULT_TIME, NUMBER_ERROR, RETRY_MIN, SCRIPT, SIM_LABEL,
  callView, canRingNow, fullNumber, latestTime, lineFor, liveCall, outcomeText, parseDummyNumber, timeFits, waitingForElder,
} from "../data/checkinCalls";
import type { CallAttempt } from "../data/types";
import { fmtTime, fromMin, toMin } from "../lib/time";
import { useSpeech, useToast } from "./ui";
import "./sprint33.css";

// Sprint 33: Phone Check-in (CC-285 – CC-287). A proof of concept: the call plays on a simulated call screen in the
// app, labelled "Simulated call, no phone is dialled", and only dummy numbers 555-0100 to 555-0199 are accepted.

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

/** CC-286 criterion 4: the simulated call. Elder presses 1, 2 or 9; the call reads its lines aloud. */
function CallScreen({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, actions } = useStore();
  const { speak } = useSpeech();
  const a = (state.callAttempts ?? []).find((x) => x.id === id);
  const [line, setLine] = useState<string>(`${SCRIPT.hello} ${SCRIPT.keys}`);
  const spoke = useRef(false);
  useEffect(() => {
    if (spoke.current) return;
    spoke.current = true;
    actions.answerCheckinCall(id);
    speak(`${SCRIPT.hello} ${SCRIPT.keys}`);
  }, [actions, id, speak]);
  const ended = !!a?.outcome;
  const press = (k: string) => {
    if (ended) return;
    const next = lineFor(k);
    actions.pressCheckinCallKey(id, k);
    setLine(next);
    speak(next);
  };
  return (
    <div className="sheet-backdrop pc-call-backdrop">
      <div className="pc-call" role="dialog" aria-modal="true" aria-label="Check-in call">
        <p className="pc-call-sim" role="note">{SIM_LABEL}</p>
        <div className="pc-call-head">
          <PhoneCall size={36} aria-hidden="true" />
          <b>Circle Care check-in</b>
          <span className="small">{ended ? "Call ended" : "On the call"}</span>
        </div>
        <p className="pc-call-line" aria-live="polite">{line}</p>
        <div className="pc-keypad" role="group" aria-label="Keypad">
          {KEYS.map((k) => (
            <button key={k} className="pc-key" disabled={ended} onClick={() => press(k)} aria-label={k === "*" ? "Star" : k === "#" ? "Hash" : `Press ${k}`}>{k}</button>
          ))}
        </div>
        {ended ? (
          <button className="btn lg block" onClick={onClose}>Close</button>
        ) : (
          <button className="btn lg block danger" onClick={() => { actions.hangUpCheckinCall(id); onClose(); }}><PhoneOff size={22} /> Hang up</button>
        )}
      </div>
    </div>
  );
}

/** CC-286: on Elder's home while her check-in call rings. */
export function ElderIncomingCall() {
  const { state, actions } = useStore();
  const live = liveCall(state);
  const [open, setOpen] = useState<string | null>(null);
  if (state.persona !== "elder") return null;
  if (!live && !open) return null;
  return (
    <>
      {live && !open && (
        <section className="pc-incoming" aria-labelledby="pc-incoming-h">
          <PhoneIncoming size={44} aria-hidden="true" className="pc-ring" />
          <div className="grow">
            <b id="pc-incoming-h">Your check-in call is ringing</b>
            <p className="small" style={{ margin: 0 }}>{SIM_LABEL}</p>
          </div>
          <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
            <button className="btn lg pc-answer" onClick={() => setOpen(live.id)}><PhoneCall size={22} /> Answer</button>
            <button className="btn lg secondary" onClick={() => actions.hangUpCheckinCall(live.id)}>Not now</button>
          </div>
        </section>
      )}
      {open && <CallScreen id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** CC-285 criterion 1: Guardian set up a call; nothing rings until Elder says yes herself. */
export function ElderCallPrompt() {
  const { state, actions } = useStore();
  const toast = useToast();
  const c = state.checkinCall;
  if (state.persona !== "elder" || !c || !waitingForElder(state)) return null;
  return (
    <section className="panel stack pc-prompt" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-prompt-h">
      <b id="pc-prompt-h">A daily check-in call?</b>
      <p style={{ margin: 0 }}>{nameOf(state, c.setBy)} set up a call at {fmtTime(c.time)} each day. Press 1 on the call to tell your family you're fine. Calls start only when you say yes.</p>
      <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
        <button className="btn lg" onClick={() => { actions.checkinCallYes(); toast("Your check-in calls are on"); }}>Yes, call me</button>
        <button className="btn lg secondary" onClick={() => { actions.checkinCallNo(); toast("No calls. You can change this later"); }}>No thanks</button>
      </div>
    </section>
  );
}

function SetUpForm({ onDone }: { onDone?: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const isElder = state.persona === "elder";
  const c = state.checkinCall;
  const [number, setNumber] = useState(c && fullNumber(state, meId(state.persona)) ? c.number : "");
  const [time, setTime] = useState(c?.time ?? DEFAULT_TIME);
  const [err, setErr] = useState("");
  const { start, end } = state.settings.checkinWindow;
  const save = () => {
    if (!parseDummyNumber(number)) { setErr(NUMBER_ERROR); return; }
    if (!timeFits(state, time)) { setErr(`Pick a time from ${fmtTime(start)} to ${fmtTime(latestTime(state))}, so the call and its retry ${RETRY_MIN} minutes later are in ${isElder ? "your" : "Elder's"} check-in window.`); return; }
    actions.setUpCheckinCall({ number, time });
    setErr("");
    toast(isElder ? "Your check-in calls are on" : "Saved. Elder will be asked first");
    onDone?.();
  };
  return (
    <form className="stack pc-form" style={{ "--gap": "12px" } as CSSProperties} aria-label="Set up the check-in call" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="field"><span>Phone number (demo numbers only)</span>
        <input className="input" inputMode="tel" autoComplete="off" value={number} placeholder="(415) 555-0142" onChange={(e) => { setNumber(e.target.value); setErr(""); }} />
      </label>
      <label className="field"><span>Time of the call</span>
        <input className="input" type="time" value={time} onChange={(e) => { setTime(e.target.value); setErr(""); }} />
      </label>
      <p className="tiny" style={{ margin: 0 }}>{isElder ? "Your" : "Elder's"} check-in window is {fmtTime(start)} to {fmtTime(end)}. If nobody answers, it calls once more {RETRY_MIN} minutes later.</p>
      {err && <p className="small pc-error" role="alert">{err}</p>}
      <button className="btn lg block" type="submit">{isElder ? "Yes, start my calls" : "Save and ask Elder"}</button>
      {!isElder && <p className="tiny" style={{ margin: 0 }}>Calls start only when Elder says yes herself.</p>}
    </form>
  );
}

const status = (v: NonNullable<ReturnType<typeof callView>>) =>
  v.on ? { text: "On", tone: "green" } : v.waiting ? { text: "Waiting for Elder's yes", tone: "orange" } : v.declined ? { text: "Elder said no thanks", tone: "" } : { text: "Off", tone: "" };

function TodaysCalls({ list }: { list: CallAttempt[] }) {
  if (!list.length) return null;
  return (
    <section className="stack" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby="pc-today-h">
      <h2 id="pc-today-h" className="section-title" style={{ margin: 0 }}>Today's calls</h2>
      <ul className="list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {list.map((a) => (
          <li key={a.id} className="list-row pc-attempt">
            {a.outcome === "unanswered" || a.outcome === "failed" ? <PhoneMissed size={20} aria-hidden="true" /> : <PhoneCall size={20} aria-hidden="true" />}
            <span className="grow">{fmtTime(new Date(a.at))}{a.attempt === 2 ? " (retry)" : ""}{a.demo ? " (demo)" : ""}</span>
            <span className="small">{a.outcome ? outcomeText[a.outcome] : "Ringing"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** CC-285 – CC-287: the daily check-in call page, for Elder, Guardian and family. */
export function CheckinCallPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const me = meId(state.persona);
  const isElder = state.persona === "elder";
  const role = roleOf(state, me);
  const v = callView(state, me);
  const canWrite = can(state, me, "write", "checkinCall");
  const full = fullNumber(state, me);
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState(false);
  const home = isElder ? "/app/elder" : state.persona === "family" ? "/app/family" : `/app/${state.persona}`;
  const readable = can(state, me, "read", "checkinCall");
  const st = v ? status(v) : null;
  return (
    <div className={`page ${isElder ? "" : "narrow"} stack pc-page`} style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" style={isElder ? { fontSize: "inherit" } : undefined} onClick={() => nav(home)}><ArrowLeft /> {isElder ? "Home" : "Back"}</button>
      <div className="page-head"><div><p className="page-kicker">Phone check-in</p><h1>{isElder ? "My check-in call" : "Daily check-in call"}</h1></div></div>
      <p className="pc-poc small" role="note">Demo: only numbers from 555-0100 to 555-0199 are accepted, and nothing is ever dialled. The call plays on a simulated call screen in the app.</p>
      {!readable ? <p className="muted">The check-in call isn't shared with you.</p> : !v ? (
        canWrite ? (
          <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-setup-h">
            <h2 id="pc-setup-h" className="section-title" style={{ margin: 0 }}>Set up a daily call</h2>
            <p className="small" style={{ margin: 0 }}>{isElder ? "A short call each morning. Press 1 to tell your family you're fine, without opening the app." : "A short call each morning. Elder presses 1 to check in, without the app."}</p>
            <SetUpForm />
          </section>
        ) : <p className="muted">Elder doesn't have a check-in call.</p>
      ) : (
        <>
          <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-call-h">
            <h2 id="pc-call-h" className="section-title" style={{ margin: 0 }}>Every day at {fmtTime(v.time)}</h2>
            <ul className="list" style={{ listStyle: "none", padding: 0, margin: 0 }} aria-label="The check-in call">
              <li className="list-row pc-number-row">
                <span className="grow"><span className="tiny" style={{ display: "block" }}>Number</span><b className="pc-number">{show && full ? full : v.number}</b></span>
                {full && <button className="btn secondary sm" onClick={() => setShow(!show)} aria-pressed={show}>{show ? <><EyeOff size={16} /> Hide</> : <><Eye size={16} /> Show number</>}</button>}
              </li>
              <li className="list-row"><span className="grow">Status</span><span className={`badge ${st!.tone}`}>{st!.text}</span></li>
            </ul>
            {!v.on && v.offBy && <p className="small" style={{ margin: 0 }}>Turned off by {v.offBy === me ? "you" : nameOf(state, v.offBy)}{v.offHow === "call" ? " on a call" : ""}.</p>}
            {isElder && !v.on && <button className="btn lg block" onClick={() => { actions.checkinCallYes(); toast("Your check-in calls are on"); }}>Yes, start my calls</button>}
            {isElder && v.waiting && <button className="btn lg block secondary" onClick={() => { actions.checkinCallNo(); toast("No calls. You can change this later"); }}>No thanks</button>}
            {canWrite && v.on && <button className="btn block secondary" onClick={() => { actions.turnOffCheckinCalls(); toast("Calls are off from now"); }}>Turn off calls</button>}
            {canWrite && !editing && <button className="btn block plain" onClick={() => setEditing(true)}>Change the number or time</button>}
            {editing && <SetUpForm onDone={() => setEditing(false)} />}
            {role === "guardian" && v.on && <p className="tiny" style={{ margin: 0 }}>A change waits for Elder's yes again.</p>}
            <p className="tiny" style={{ margin: 0 }}>The number shows in full only to Elder and Guardian, and only when they ask.</p>
          </section>
          <TodaysCalls list={v.today} />
          {(role === "elder" || role === "guardian") && v.on && (
            <section className="panel stack pc-demo" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="pc-demo-h">
              <h2 id="pc-demo-h" className="section-title" style={{ margin: 0 }}>Demo controls (dummy data)</h2>
              <p className="tiny" style={{ margin: 0 }}>For presenters. The real calls ring at {fmtTime(v.time)} and, if nobody answers, at {fmtTime(addMin(v.time, RETRY_MIN))}.</p>
              <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
                <button className="btn secondary sm" onClick={() => { const ok = canRingNow(state); actions.demoRingCheckinCall(); toast(ok ? "Ringing Elder's simulated call" : "No call today: Elder checked in, answered, or both calls went"); }}>Ring the call now</button>
                <button className="btn secondary sm" onClick={() => { actions.demoFailNextCheckinCall(); toast("The next call won't connect"); }}>Next call can't connect</button>
              </div>
            </section>
          )}
          {canWrite && <button className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => { actions.removeCheckinCall(); toast("Check-in call removed"); }}>Remove the check-in call</button>}
          {role === "family" && <p className="tiny">Only Elder and Guardian see whether Elder answered.</p>}
        </>
      )}
    </div>
  );
}

const addMin = (t: string, m: number) => fromMin(toMin(t) + m);
