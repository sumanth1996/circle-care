// Sprint 55: small pieces that sit on existing screens. Photo of the day and Favourites on Elder's home (CC-487,
// CC-488), "Not today" for visits and the visitor's calm note (CC-522, CC-523), the message on Elder's visit
// countdown (CC-472), calm checks while planning a visit (CC-449, CC-450), conversation starters (CC-372), and
// Elder's reading voice and quiet weekday settings (CC-448, CC-450). Every rule lives in the data modules; these only
// show what they allow and call the actions.

import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, ChevronLeft, ChevronRight, EyeOff, Lightbulb, MessageCircle, Moon, Phone, Star, Volume2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member, todayOf } from "../data/selectors";
import { ELDER } from "../data/demo";
import type { FamilyVisit, ReadSpeed } from "../data/types";
import * as photo from "../data/photoOfDay";
import * as nt from "../data/notToday";
import * as vm from "../data/visitMessages";
import * as clash from "../data/planClash";
import * as starters from "../data/starters";
import * as voice from "../data/voicePrefs";
import { WEEKDAYS, isQuietWeekday, quietWeekdays } from "../data/quietDays";
import type { VisitInput } from "../data/visits";
import { setReadPrefs, speak, useHasVoice } from "../lib/readAloud";
import { deviceVoices } from "../lib/voice";
import { fmtShortDay } from "../lib/time";
import { MotionIcon, useToast } from "./ui";

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;
const telOf = (phone: string) => `tel:${phone.replace(/[^+\d]/g, "")}`;

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-448: Elder's reading speed and voice                                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Keeps Read aloud on Elder's speed and voice while she is signed in. Everyone else hears the default. */
export function ReadPrefsSync() {
  const { state } = useStore();
  const elder = state.persona === "elder";
  const rate = voice.rateOf(voice.speedOf(state));
  const name = state.settings.voice?.name;
  useEffect(() => {
    setReadPrefs(elder ? { rate, ...(name ? { voice: name } : {}) } : null);
    return () => setReadPrefs(null);
  }, [elder, rate, name]);
  return null;
}

/** The device voices, refreshed when the browser finishes loading them. */
function useDeviceVoices() {
  const [list, setList] = useState(deviceVoices);
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const on = () => setList(deviceVoices());
    on();
    synth.addEventListener?.("voiceschanged", on);
    return () => synth.removeEventListener?.("voiceschanged", on);
  }, []);
  return list;
}

/** CC-448: Slow, Normal or Fast, a device voice, and "Try it". Only Elder sees it. */
export function ElderVoiceSettings() {
  const { state, actions } = useStore();
  const toast = useToast();
  const voices = useDeviceVoices();
  const hasVoice = useHasVoice();
  if (state.persona !== "elder") return null;
  const speed = voice.speedOf(state);
  const name = state.settings.voice?.name ?? "";
  const save = (next: ReadSpeed, n: string) => { actions.setReadVoice(next, n || undefined); toast("Saved"); };
  const tryIt = () => speak(voice.SAMPLE, undefined, { rate: voice.rateOf(speed), ...(name ? { voice: name } : {}) });
  return (
    <section className="panel stack s55-voice" style={gap("12px")} aria-labelledby="s55-voice-h">
      <div>
        <h2 id="s55-voice-h" className="notes-h" style={{ margin: 0 }}>Reading voice</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>How fast Read aloud speaks, and in which voice. The voices are the ones on this device.</p>
      </div>
      <div className="s55-speeds" role="radiogroup" aria-label="Reading speed">
        {voice.SPEEDS.map((x) => (
          <button key={x.key} type="button" role="radio" aria-checked={speed === x.key} className="s55-speed" onClick={() => save(x.key, name)}>{x.label}</button>
        ))}
      </div>
      <label className="field">
        <span>Voice</span>
        <select className="input" id="s55-voice-name" value={name} onChange={(e) => save(speed, e.target.value)}>
          <option value="">This device's usual voice</option>
          {name && !voices.some((v) => v.name === name) && <option value={name}>{name}</option>}
          {voices.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
        </select>
      </label>
      <button type="button" className="btn secondary s55-try" onClick={tryIt} disabled={!hasVoice}><Volume2 size={20} aria-hidden="true" /> Try it</button>
      {!hasVoice && <p className="tiny muted">This device has no reading voice yet.</p>}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-450: Elder's quiet day each week                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

export function ElderQuietWeekday() {
  const { state, actions } = useStore();
  const toast = useToast();
  if (state.persona !== "elder") return null;
  const on = quietWeekdays(state);
  return (
    <section className="panel stack" style={gap("10px")} aria-labelledby="s55-qw-h">
      <div>
        <h2 id="s55-qw-h" className="notes-h" style={{ margin: 0 }}>A quiet day each week</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>When someone plans a visit on this day, they're shown the nearest other day. Nothing is blocked, and no one is told why.</p>
      </div>
      <div className="s55-days">
        {WEEKDAYS.map((d, i) => (
          <button key={d} type="button" className="s55-day" aria-pressed={on.includes(i)} onClick={() => { actions.setQuietWeekday(i, !on.includes(i)); toast(on.includes(i) ? `${d} is an open day again` : `${d} is your quiet day`); }}>{d}</button>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-487, CC-488: photo of the day and Favourites                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

export function ElderPhotoOfDay() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [i, setI] = useState(0);
  if (state.persona !== "elder") return null;
  const list = photo.todaysPhotos(state);
  const favs = photo.favourites(state);
  if (!list.length && !favs.length) return null;
  const n = Math.min(i, Math.max(0, list.length - 1));
  const p = list[n];
  return (
    <>
      {p && (
        <section className="elder-tile s55-photo" aria-labelledby="s55-photo-h">
          <h2 id="s55-photo-h" className="s55-photo-h">Photo of the day</h2>
          <figure className="s55-figure">
            <img src={photo.photoSrc(p)} alt={photo.photoAlt(p)} />
            {p.caption && <figcaption>{p.caption}</figcaption>}
          </figure>
          {list.length > 1 && (
            <div className="row between s55-step" style={gap("10px")}>
              <button type="button" className="btn secondary lg" onClick={() => setI((n - 1 + list.length) % list.length)}><ChevronLeft size={22} aria-hidden="true" /> Previous</button>
              <span className="muted">{n + 1} of {list.length}</span>
              <button type="button" className="btn secondary lg" onClick={() => setI((n + 1) % list.length)}>Next <ChevronRight size={22} aria-hidden="true" /></button>
            </div>
          )}
          <div className="row wrap" style={gap("10px")}>
            <button type="button" className="btn lg" onClick={() => { actions.keepDayPhoto(p.id); toast("Kept in your favourites"); }}><Star size={22} aria-hidden="true" /> Keep</button>
            <button type="button" className="btn secondary lg" onClick={() => { actions.hideDayPhoto(p.id); toast("Photo hidden"); }}><EyeOff size={22} aria-hidden="true" /> Hide</button>
          </div>
        </section>
      )}
      {favs.length > 0 && (
        <section className="elder-tile s55-favs" aria-labelledby="s55-favs-h">
          <h2 id="s55-favs-h" className="s55-photo-h">Favourites</h2>
          <ul className="s55-fav-row">
            {favs.map((f) => (
              <li key={f.id}><figure><img src={photo.photoSrc(f)} alt={photo.photoAlt(f)} loading="lazy" />{f.caption && <figcaption>{f.caption}</figcaption>}</figure></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-522, CC-523: "Not today" for visits                                                                           */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Elder's card: hold visits today or tomorrow, and lift the hold. She's never asked why. */
export function ElderNotToday() {
  const { state, actions } = useStore();
  const toast = useToast();
  if (state.persona !== "elder") return null;
  const [today, tomorrow] = nt.notTodayDays(state);
  const days = [{ date: today, word: "today", button: nt.NOT_TODAY }, { date: tomorrow, word: "tomorrow", button: "Not tomorrow" }];
  return (
    <section className="elder-tile s55-nt" aria-labelledby="s55-nt-h">
      <h2 id="s55-nt-h" className="s55-photo-h">Not up for visits?</h2>
      <p className="muted">Visits stay on the plan. They're held, not cancelled, and your medicine reminders carry on.</p>
      {days.map((d) => (nt.heldOn(state, d.date) ? (
        <div key={d.date} className="stack s55-held" style={gap("8px")}>
          <p className="s55-held-line"><MotionIcon icon={Moon} size={22} /> Visits are held {d.word}.</p>
          <button type="button" className="btn secondary lg" onClick={() => { actions.undoNotToday(d.date); toast(`Visits are back on ${d.word}`); }}>{nt.FINE_AGAIN}</button>
        </div>
      ) : (
        <button key={d.date} type="button" className="btn secondary lg block" onClick={() => { actions.setNotToday(d.date); toast(`Visits held ${d.word}`); }}>{d.button}</button>
      )))}
    </section>
  );
}

/** CC-523: what a visitor sees about their held visits, with Send a message and Call. Never a reason. */
export function HeldVisitNotes() {
  const { state } = useStore();
  const me = meId(state.persona);
  const p = state.persona;
  if (p !== "family" && p !== "guardian") return null;
  const held = nt.heldVisitsFor(state, me);
  if (!held.length) return null;
  const today = todayOf(state);
  return (
    <section className="panel stack s55-held-note" style={gap("10px")} aria-labelledby="s55-hn-h">
      <h2 id="s55-hn-h" className="notes-h" style={{ margin: 0 }}><MotionIcon icon={Moon} size={20} /> {nt.NOTE_TEXT}</h2>
      <ul className="s55-plain">
        {held.map((h) => <li key={h.id}>Your visit {h.date === today ? "today" : `on ${fmtShortDay(h.date)}`} is held, not cancelled.</li>)}
      </ul>
      <div className="row wrap" style={gap("8px")}>
        <Link className="btn" to={`/app/${p}/chat`}><MessageCircle size={18} aria-hidden="true" /> Send a message</Link>
        {held[0].phone && <a className="btn secondary" href={telOf(held[0].phone)}><Phone size={18} aria-hidden="true" /> Call</a>}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-472: the message on Elder's countdown                                                                         */
/* ---------------------------------------------------------------------------------------------------------------- */

/** On Elder's visit countdown: the visitor's short message, and "Hide message". */
export function CountdownMessage({ visitId }: { visitId: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const m = vm.messageFor(state, visitId);
  if (!m) return null;
  return (
    <div className="s55-cd-msg">
      <p className="s55-cd-text">"{m.text}"</p>
      {state.persona === "elder" && <button type="button" className="btn ghost s55-cd-hide" onClick={() => { actions.hideVisitMessage(m.id); toast("Message hidden"); }}><EyeOff size={20} aria-hidden="true" /> {vm.HIDE}</button>}
    </div>
  );
}

/** CC-472: the visitor writes a short message on their own visit. */
export function VisitMessageEditor({ visit }: { visit: FamilyVisit }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const own = vm.ownMessage(state, me, visit.id);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(own?.text ?? "");
  const [err, setErr] = useState("");
  if (visit.by !== me) return null;
  const id = `vm-${visit.id}`;
  if (!open) {
    return (
      <div className="row wrap s55-vm" style={gap("8px")}>
        {own && <span className="small">Your message: "{own.text}"</span>}
        <button type="button" className="btn ghost sm" onClick={() => { setText(own?.text ?? ""); setOpen(true); }}>{own ? "Change message" : "Add a message for Elder"}</button>
      </div>
    );
  }
  const save = () => {
    if (text.trim() && vm.messageProblem(text)) { setErr(vm.messageProblem(text)!); return; }
    actions.setVisitMessage(visit.id, text);
    toast(text.trim() ? "Message saved" : "Message taken off");
    setOpen(false);
  };
  return (
    <div className="stack s55-vm" style={gap("6px")}>
      <label className="field"><span>A short message for Elder's countdown</span>
        <input id={id} className="input" maxLength={vm.TEXT_MAX} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} placeholder="Bringing the photo album" aria-describedby={`${id}-count`} />
      </label>
      <p className="tiny muted" id={`${id}-count`}>{text.trim().length} of {vm.TEXT_MAX}</p>
      {err && <p className="nt-err" role="alert">{err}</p>}
      <div className="row wrap" style={gap("8px")}>
        <button type="button" className="btn sm" onClick={save}>Save message</button>
        <button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-449, CC-450: calm checks while planning a visit, and marks on the plan                                        */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Whether the visit form should say "Save anyway": it's close to an appointment, or on Elder's quiet weekday. */
export function needsAnyway(state: Parameters<typeof clash.clashesFor>[0], viewer: string, input: VisitInput) {
  return clash.clashesFor(state, viewer, input).length > 0 || isQuietWeekday(state, input.date);
}

/** The calm warning and the quiet-day hint in the visit form. Nothing here stops the save. */
export function VisitChecks({ input, onPick }: { input: VisitInput; onPick: (date: string) => void }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const found = clash.clashesFor(state, me, input);
  const warning = clash.clashWarning(found);
  const quiet = clash.quietHint(state, input.date);
  if (!warning && !quiet) return null;
  return (
    <div className="stack s55-checks" style={gap("8px")} role="status">
      {warning && <p className="small s55-clash"><MotionIcon icon={CalendarClock} size={18} /> {warning}</p>}
      {quiet && (
        <div className="small s55-quiet">
          <p style={{ margin: 0 }}><MotionIcon icon={Moon} size={18} /> {WEEKDAYS[new Date(`${input.date}T12:00:00`).getDay()]} is Elder's quiet day.{quiet.suggest ? ` ${fmtShortDay(quiet.suggest)} is open.` : ""} You can still save it.</p>
          {quiet.suggest && <button type="button" className="btn ghost sm" onClick={() => onPick(quiet.suggest!)}>Use {fmtShortDay(quiet.suggest)}</button>}
        </div>
      )}
    </div>
  );
}

/** On the plan: "Held", "Quiet day", and a clash, as this viewer may see it. */
export function VisitChips({ visit }: { visit: FamilyVisit }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const found = clash.clashesFor(state, me, visit);
  const held = nt.heldOn(state, visit.date);
  const quiet = isQuietWeekday(state, visit.date);
  if (!found.length && !held && !quiet) return null;
  return (
    <span className="s55-chips">
      {held && <span className="vp-chip quiet s55-chip-held">{nt.HELD}, not cancelled</span>}
      {quiet && <span className="vp-chip quiet">{clash.QUIET_CHIP}</span>}
      {found.map((c) => <span key={c.id} className="vp-chip s55-chip-clash">Clash: {c.label}</span>)}
    </span>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-372: conversation starters                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

export function StartersCard() {
  const { state } = useStore();
  const me = meId(state.persona);
  if (me === ELDER || !member(state, me)) return null;
  const s = starters.startersFor(state, me);
  if (!s) return null;
  return (
    <section className="panel stack s55-starters" style={gap("10px")} aria-labelledby="s55-st-h">
      <h2 id="s55-st-h" className="notes-h" style={{ margin: 0 }}><MotionIcon icon={Lightbulb} size={20} /> {starters.TITLE}</h2>
      <ul className="s55-plain">{s.starters.map((x) => <li key={x.id}>{x.text}</li>)}</ul>
      <p className="small s55-tip">{s.tip}</p>
    </section>
  );
}
