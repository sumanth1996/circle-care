// Sprint 55: Holiday Together. Elder's wish list and Guardian's safety suggestions (CC-369, CC-370), "Our year
// together" with Elder's own message (CC-396, CC-397), sharing a photo of the day (CC-487) and dates to remember with
// their calm notes (CC-532, CC-533). Every rule lives in the data modules; these screens show what the rules allow and
// call the actions.

import { useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, CalendarHeart, Check, Gift, HandHeart, Images, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import { useStore } from "../data/store";
import { meId } from "../data/selectors";
import { roleOf } from "../data/policy";
import { ELDER } from "../data/demo";
import type { RememberKind, WishKind } from "../data/types";
import * as wish from "../data/wishList";
import * as recap from "../data/yearRecap";
import * as photo from "../data/photoOfDay";
import * as dates from "../data/datesToRemember";
import { photos, type PhotoKey } from "../data/images";
import { fmtShortDay } from "../lib/time";
import { MotionIcon, Toggle, useToast } from "./ui";
import type { S55Path } from "./s55Paths";
// sprint55.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon }: { kicker: string; title: string; icon: typeof Gift }) {
  return (
    <div className="page-head s52-head">
      <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
      <div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-369, CC-370: the wish list                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

function WishForm() {
  const { actions } = useStore();
  const toast = useToast();
  const [kind, setKind] = useState<WishKind>("wish");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const why = wish.wishProblem(text);
    if (why) { setErr(why); return; }
    actions.addWish(kind, text);
    toast(kind === "wish" ? "Added to your wish list" : "Added to your list");
    setText(""); setErr("");
  };
  return (
    <form className="panel stack" style={gap("10px")} onSubmit={submit} noValidate aria-labelledby="wl-add-h">
      <h2 id="wl-add-h" className="notes-h" style={{ margin: 0 }}>Add to my list</h2>
      <div className="s55-kinds" role="radiogroup" aria-label="What kind">
        <button type="button" role="radio" aria-checked={kind === "wish"} className="s55-speed" onClick={() => setKind("wish")}>Something I'd like</button>
        <button type="button" role="radio" aria-checked={kind === "dont"} className="s55-speed" onClick={() => setKind("dont")}>Please don't</button>
      </div>
      <label className="field"><span>{kind === "wish" ? "What would you like?" : "What would you rather not get?"}</span>
        <input id="wl-text" className="input" maxLength={wish.TEXT_MAX} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} aria-describedby="wl-count" placeholder={kind === "wish" ? "Warm slippers" : "Please don't buy more candles"} autoComplete="off" />
      </label>
      <p className="tiny muted" id="wl-count">{text.trim().length} of {wish.TEXT_MAX}. Just say what it is. No prices or shop links.</p>
      {err && <p className="nt-err" role="alert">{err}</p>}
      <button type="submit" className="btn" style={{ alignSelf: "flex-start" }}>Add to my list</button>
    </form>
  );
}

function SuggestForm() {
  const { actions } = useStore();
  const toast = useToast();
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const send = (t: string) => {
    const why = wish.wishProblem(t);
    if (why) { setErr(why); return; }
    actions.suggestWish(t);
    toast("Suggestion sent to Elder");
    setText(""); setErr("");
  };
  return (
    <form className="panel stack" style={gap("10px")} onSubmit={(e) => { e.preventDefault(); send(text); }} noValidate aria-labelledby="wl-sug-h">
      <div>
        <h2 id="wl-sug-h" className="notes-h" style={{ margin: 0 }}>Suggest something for safety</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>Elder sees it as suggested by you, and decides. If she says no thanks, it comes off the list.</p>
      </div>
      <div className="row wrap" style={gap("8px")}>
        {wish.SAFETY_IDEAS.map((idea) => <button key={idea} type="button" className="btn secondary sm" onClick={() => send(idea)}><ShieldCheck size={16} aria-hidden="true" /> {idea}</button>)}
      </div>
      <label className="field"><span>Or write your own</span>
        <input id="wl-sug" className="input" maxLength={wish.TEXT_MAX} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} placeholder="A brighter bulb for the stairs" autoComplete="off" />
      </label>
      {err && <p className="nt-err" role="alert">{err}</p>}
      <button type="submit" className="btn" style={{ alignSelf: "flex-start" }}>Suggest to Elder</button>
    </form>
  );
}

function WishesPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const elder = me === ELDER;
  const guardian = roleOf(state, me) === "guardian";
  const list = wish.wishesFor(state, me);
  const wishes = list.filter((w) => w.kind === "wish");
  const donts = list.filter((w) => w.kind === "dont");
  const declined = guardian ? wish.declinedFor(state, me) : [];
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Holidays" title={elder ? "My wish list" : "Elder's wish list"} icon={Gift} />
      <p className="muted small">{elder ? "Write what you'd like, and what you'd rather not get. Your family sees both." : "Tap \"I'll get this\" so gifts don't double up. Others only see that it's taken, and Elder never sees who."}</p>
      {elder && <WishForm />}
      {guardian && <SuggestForm />}
      {declined.map((d) => <p key={d.id} className="panel flat small s55-neutral" role="status">Elder looked at your suggestion, "{d.text}". {wish.DECLINED_NOTE}</p>)}
      <section className="stack" style={gap("10px")} aria-labelledby="wl-wishes-h">
        <h2 id="wl-wishes-h" className="notes-h" style={{ margin: 0 }}>{elder ? "Things I'd like" : "Things Elder would like"}</h2>
        {!wishes.length && <p className="muted small">Nothing on the list yet.</p>}
        <ul className="s55-list">
          {wishes.map((w) => (
            <li key={w.id} className={`panel flat s55-wish${w.waiting ? " waiting" : ""}`}>
              <div className="grow">
                <p className="s55-wish-text">{w.text}</p>
                {w.suggested && <span className="hn-tag">{wish.SUGGESTED_BY}</span>}
              </div>
              <div className="row wrap" style={gap("8px")}>
                {w.mayAnswer && <>
                  <button type="button" className="btn sm" onClick={() => { actions.answerWishSuggestion(w.id, true); toast("Added to your wish list"); }}><Check size={16} aria-hidden="true" /> Accept</button>
                  <button type="button" className="btn secondary sm" onClick={() => { actions.answerWishSuggestion(w.id, false); toast("Taken off your list"); }}><X size={16} aria-hidden="true" /> No thanks</button>
                </>}
                {w.mayRemove && <button type="button" className="btn ghost sm" onClick={() => { actions.removeWish(w.id); toast("Taken off your list"); }}><Trash2 size={16} aria-hidden="true" /> Remove</button>}
                {w.mayClaim && <button type="button" className="btn sm" onClick={() => { actions.claimWish(w.id); toast("It's yours to get"); }}><HandHeart size={16} aria-hidden="true" /> I'll get this</button>}
                {w.taken && <span className="s55-taken">{wish.TAKEN}</span>}
                {w.mine && <>
                  <span className="s55-mine">{wish.MINE}</span>
                  <button type="button" className="btn ghost sm" onClick={() => { actions.unclaimWish(w.id); toast("Let go"); }}>Let it go</button>
                </>}
                {w.waiting && !elder && <span className="small muted">Waiting for Elder</span>}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="stack" style={gap("10px")} aria-labelledby="wl-donts-h">
        <h2 id="wl-donts-h" className="notes-h" style={{ margin: 0 }}>Please don't</h2>
        {!donts.length && <p className="muted small">Nothing here yet.</p>}
        <ul className="s55-list">
          {donts.map((w) => (
            <li key={w.id} className="panel flat s55-wish dont">
              <p className="s55-wish-text grow">{w.text}</p>
              {w.mayRemove && <button type="button" className="btn ghost sm" onClick={() => { actions.removeWish(w.id); toast("Taken off your list"); }}><Trash2 size={16} aria-hidden="true" /> Remove</button>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-396, CC-397: our year together                                                                                */
/* ---------------------------------------------------------------------------------------------------------------- */

function YearNoteForm() {
  const { state, actions } = useStore();
  const toast = useToast();
  const current = recap.yearMessage(state);
  const [text, setText] = useState(current?.text ?? "");
  const [open, setOpen] = useState(!current);
  if (!open && current) {
    return (
      <div className="row wrap" style={gap("8px")}>
        <button type="button" className="btn secondary" onClick={() => { setText(current.text); setOpen(true); }}>Change my message</button>
        <button type="button" className="btn ghost" onClick={() => { actions.setYearNote(""); toast("Message taken off"); setText(""); setOpen(true); }}>Take it off</button>
      </div>
    );
  }
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || text.trim().length > recap.MESSAGE_MAX) return;
    actions.setYearNote(text);
    toast("Added to the recap");
    setOpen(false);
  };
  return (
    <form className="panel stack" style={gap("10px")} onSubmit={save} noValidate aria-labelledby="yr-msg-h">
      <h2 id="yr-msg-h" className="notes-h" style={{ margin: 0 }}>A message from me</h2>
      <label className="field"><span>Everyone in the circle sees it at the top. You can skip this.</span>
        <textarea className="input" id="yr-text" rows={3} maxLength={recap.MESSAGE_MAX} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="yr-count" placeholder="Thank you all for a lovely year." />
      </label>
      <p className="tiny muted" id="yr-count">{text.trim().length} of {recap.MESSAGE_MAX}</p>
      <button type="submit" className="btn" style={{ alignSelf: "flex-start" }} disabled={!text.trim()}>Add to recap</button>
    </form>
  );
}

function YearPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const r = recap.recapFor(state, me);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker={r ? String(r.counts.year) : "This year"} title={recap.TITLE} icon={Sparkles} />
      {!r ? <p className="muted">This isn't shared with you.</p> : !r.open ? <p className="panel flat">{recap.NOT_YET}</p> : (
        <>
          {r.message && (
            <blockquote className="s55-yr-msg">
              <p>{r.message.text}</p>
              <span className="small muted">From Elder</span>
            </blockquote>
          )}
          <ul className="s55-counts" aria-label="Our year in numbers">
            {recap.recapLines(r.counts).map((l) => (
              <li key={l.key} className="panel s55-count"><span className="s55-num">{l.count}</span><span>{l.label}</span></li>
            ))}
          </ul>
          <p className="small muted">Counts for the whole circle. No one is ranked, and nothing about Elder's health is in here.</p>
          {r.mayWrite && <YearNoteForm />}
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-487: share a photo of the day                                                                                 */
/* ---------------------------------------------------------------------------------------------------------------- */

function PhotosPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [pick, setPick] = useState<PhotoKey>(photo.STOCK[0]);
  const [caption, setCaption] = useState("");
  const [err, setErr] = useState("");
  const mine = photo.sentBy(state, me);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const why = photo.captionProblem(caption);
    if (why) { setErr(why); return; }
    actions.shareDayPhoto(pick, caption);
    toast("Shared to Elder's home for today");
    setCaption(""); setErr("");
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="For Elder's home" title="Photo of the day" icon={Images} />
      <p className="muted small">Your photo shows large on Elder's home for today. In the demo you pick from photos that come with the app.</p>
      <form className="panel stack" style={gap("12px")} onSubmit={submit} noValidate>
        <fieldset className="s55-pick">
          <legend>Pick a photo</legend>
          {photo.STOCK.map((k) => (
            <label key={k} className="s55-pick-item">
              <input type="radio" name="s55-photo" value={k} checked={pick === k} onChange={() => setPick(k)} />
              <img src={photos[k].src()} alt={photos[k].alt} loading="lazy" />
            </label>
          ))}
        </fieldset>
        <label className="field"><span>Caption (optional)</span>
          <input id="dp-caption" className="input" maxLength={photo.CAPTION_MAX} value={caption} onChange={(e) => { setCaption(e.target.value); setErr(""); }} aria-describedby="dp-count" placeholder="Lunch in the park last Sunday" autoComplete="off" />
        </label>
        <p className="tiny muted" id="dp-count">{caption.trim().length} of {photo.CAPTION_MAX}</p>
        {err && <p className="nt-err" role="alert">{err}</p>}
        <button type="submit" className="btn" style={{ alignSelf: "flex-start" }}>Share photo</button>
      </form>
      {mine.length > 0 && (
        <section className="stack" style={gap("10px")} aria-labelledby="dp-mine-h">
          <h2 id="dp-mine-h" className="notes-h" style={{ margin: 0 }}>Photos you shared</h2>
          <ul className="s55-fav-row">
            {mine.map((p) => <li key={p.id}><figure><img src={photo.photoSrc(p)} alt={photo.photoAlt(p)} loading="lazy" /><figcaption>{p.caption || "No caption"} <span className="muted">{fmtShortDay(p.day)}</span></figcaption></figure></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-532, CC-533: dates to remember                                                                                */
/* ---------------------------------------------------------------------------------------------------------------- */

function DateForm() {
  const { actions } = useStore();
  const toast = useToast();
  const [name, setName] = useState("");
  const [day, setDay] = useState(1);
  const [month, setMonth] = useState(1);
  const [kind, setKind] = useState<RememberKind>("birthday");
  const [err, setErr] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = { name, day, month, kind };
    const why = dates.dateProblem(input);
    if (why) { setErr(why); return; }
    actions.addRememberDate(input);
    toast("Date added");
    setName(""); setErr("");
  };
  return (
    <form className="panel stack" style={gap("10px")} onSubmit={submit} noValidate aria-labelledby="rd-add-h">
      <h2 id="rd-add-h" className="notes-h" style={{ margin: 0 }}>Add a date</h2>
      <label className="field"><span>Whose date</span>
        <input id="rd-name" className="input" maxLength={dates.NAME_MAX} value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} placeholder="Aunt June" autoComplete="off" />
      </label>
      <div className="row wrap" style={gap("10px")}>
        <label className="field grow"><span>Month</span>
          <select className="input" id="rd-month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {dates.MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </label>
        <label className="field grow"><span>Day</span>
          <select className="input" id="rd-day" value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
        <label className="field grow"><span>Kind</span>
          <select className="input" id="rd-kind" value={kind} onChange={(e) => setKind(e.target.value as RememberKind)}>
            {dates.KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </label>
      </div>
      <p className="tiny muted">Day and month only. No year is asked or kept.</p>
      {err && <p className="nt-err" role="alert">{err}</p>}
      <button type="submit" className="btn" style={{ alignSelf: "flex-start" }}>Add date</button>
    </form>
  );
}

function DatesPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const role = roleOf(state, me);
  const list = dates.datesFor(state, me);
  const mayWrite = role === "elder" || role === "guardian" || role === "family";
  const on = dates.datesNoteOn(state, me);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="The circle's calendar" title="Dates to remember" icon={CalendarHeart} />
      <div className="list">
        <label className="list-row" style={{ minHeight: 64 }}>
          <span className="grow"><span style={{ fontWeight: 600, display: "block" }}>Remind me 3 days before</span><span className="muted small" style={{ display: "block" }}>One note in the app. In quiet hours it waits until they end.</span></span>
          <Toggle checked={on} onChange={(v) => { actions.setDatesNote(v); toast(v ? "Date notes on" : "Date notes off"); }} label="Remind me 3 days before" />
        </label>
      </div>
      <section className="stack" style={gap("10px")} aria-labelledby="rd-list-h">
        <h2 id="rd-list-h" className="notes-h" style={{ margin: 0 }}>Coming up</h2>
        {!list.length && <p className="muted small">No dates yet.</p>}
        <ol className="s55-list">
          {list.map((d) => (
            <li key={d.id} className="panel flat s55-date">
              <div className="grow">
                <p className="s55-wish-text"><b>{d.name}</b> <span className="muted">{dates.KINDS.find((k) => k.key === d.kind)?.label}</span></p>
                <p className="small" style={{ margin: 0 }}>{dates.dayMonth(d)} <span className="muted">{dates.daysAway(d.next.days)}</span></p>
              </div>
              {(d.by === me || role === "elder" || role === "guardian") && <button type="button" className="btn ghost sm" onClick={() => { actions.removeRememberDate(d.id); toast("Date taken off"); }}><Trash2 size={16} aria-hidden="true" /> Remove</button>}
            </li>
          ))}
        </ol>
      </section>
      {mayWrite && <DateForm />}
    </div>
  );
}

export function S55Page({ path }: { path: S55Path }) {
  switch (path) {
    case "wishes": return <WishesPage />;
    case "year": return <YearPage />;
    case "photos": return <PhotosPage />;
    case "dates": return <DatesPage />;
  }
}
