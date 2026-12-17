// Sprint 54: house notes for stand-in helpers (CC-413, CC-414), Elder's life story (CC-371), the printable care binder
// and Elder's choices for it (CC-393, CC-394), and Guardian's welcome note for new members (CC-416). Every rule lives in
// the data modules; these screens show what the rules allow and call the actions.

import { useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, BookHeart, Check, House, Pencil, Printer, Sparkles, Trash2, Users } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf } from "../data/selectors";
import { roleOf } from "../data/policy";
import { ELDER, GUARDIAN } from "../data/demo";
import type { HouseNote, HouseRoom, LifeSection } from "../data/types";
import * as house from "../data/houseNotes";
import * as life from "../data/lifeStory";
import * as binder from "../data/careBinder";
import * as welcome from "../data/welcomeGuide";
import { fmtTime } from "../lib/time";
import { MotionIcon, Sheet, useToast } from "./ui";
import { WelcomeGuideSheet } from "./s54Widgets";
import type { S54Path } from "./s54Paths";
// sprint54.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon }: { kicker: string; title: string; icon: typeof House }) {
  return (
    <div className="page-head s52-head">
      <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
      <div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-413, CC-414: house notes, by room                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

function HouseNoteForm({ initial, onDone }: { initial?: HouseNote; onDone: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [room, setRoom] = useState<HouseRoom>(initial?.room ?? "kitchen");
  const [text, setText] = useState(initial?.text ?? "");
  const [familyOnly, setFamilyOnly] = useState(initial?.audience === "family");
  const [err, setErr] = useState("");
  const id = initial ? `hn-${initial.id}` : "hn-new";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const why = house.houseNoteProblem(text);
    if (why) { setErr(why); return; }
    const audience = familyOnly ? "family" : "everyone";
    if (initial) actions.editHouseNote(initial.id, text, audience); else actions.addHouseNote(room, text, audience);
    toast(initial ? "House note saved" : "House note added");
    setText(""); setErr(""); setFamilyOnly(false);
    onDone();
  };
  return (
    <form className="stack" style={gap("10px")} onSubmit={submit} noValidate>
      {!initial && (
        <label className="field">
          <span>Room</span>
          <select className="input" id={`${id}-room`} value={room} onChange={(e) => setRoom(e.target.value as HouseRoom)}>
            {house.ROOMS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </label>
      )}
      <label className="field">
        <span>The note</span>
        <textarea className="input" id={`${id}-text`} rows={3} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} aria-describedby={`${id}-count`} placeholder="The spare light bulbs are in the hall cupboard, top shelf." />
      </label>
      <p className="tiny muted" id={`${id}-count`}>{text.trim().length} of {house.TEXT_MAX}. Never write a code or password here: write who to ask.</p>
      <label className="row hn-only" style={gap("8px")}>
        <input type="checkbox" checked={familyOnly} onChange={(e) => setFamilyOnly(e.target.checked)} />
        <span>Family only <span className="small muted">(paid caregivers won't see it)</span></span>
      </label>
      {err && <p className="nt-err" role="alert">{err}</p>}
      <button type="submit" className="btn">{initial ? "Save note" : "Add note"}</button>
    </form>
  );
}

function HouseNoteRow({ n, mayWrite }: { n: HouseNote; mayWrite: boolean }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  return (
    <li className="hn-note" data-testid={`house-note-${n.id}`}>
      <p className="hn-text">{n.text}</p>
      <p className="tiny muted row wrap" style={gap("6px")}>
        {n.audience === "family" && <span className="hn-tag"><Users size={12} aria-hidden="true" /> Family only</span>}
        <span>From {nameOf(state, n.by)}{n.editedAt ? " (edited)" : ""}</span>
      </p>
      {mayWrite && (
        <div className="row" style={gap("6px")}>
          <button type="button" className="btn sm secondary" onClick={() => setEditing(true)} aria-label={`Edit note: ${n.text.slice(0, 40)}`}><Pencil size={14} aria-hidden="true" /> Edit</button>
          <button type="button" className="btn sm plain" onClick={() => { actions.removeHouseNote(n.id); toast("House note removed"); }} aria-label={`Remove note: ${n.text.slice(0, 40)}`}><Trash2 size={14} aria-hidden="true" /> Remove</button>
        </div>
      )}
      {editing && (
        <Sheet title="Edit house note" onClose={() => setEditing(false)}>
          <HouseNoteForm initial={n} onDone={() => setEditing(false)} />
        </Sheet>
      )}
    </li>
  );
}

function HouseNotesPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const groups = house.notesByRoom(state, me);
  const mayWrite = house.canWriteHouseNotes(state, me);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Elder's home" title="House notes" icon={House} />
      <p className="muted small">Where things are and how the house works, so anyone helping finds their way without a phone call.</p>
      {mayWrite && (
        <section className="panel stack" style={gap("10px")} aria-labelledby="hn-add">
          <h2 id="hn-add" className="notes-h" style={{ margin: 0 }}>Add a note</h2>
          <HouseNoteForm onDone={() => undefined} />
        </section>
      )}
      {groups.length ? groups.map((g) => (
        <section key={g.room} className="panel stack hn-room" style={gap("8px")} aria-labelledby={`hn-${g.room}`}>
          <h2 id={`hn-${g.room}`} className="notes-h" style={{ margin: 0 }}>{house.roomLabel(g.room)}</h2>
          <ul className="hn-list">{g.notes.map((n) => <HouseNoteRow key={n.id} n={n} mayWrite={mayWrite} />)}</ul>
        </section>
      )) : <p className="muted s52-empty">{house.EMPTY}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-371: Elder's life story                                                                                       */
/* ---------------------------------------------------------------------------------------------------------------- */

function ShareSheet({ x, onClose }: { x: LifeSection; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const people = life.lifeCandidates(state);
  const [picked, setPicked] = useState<string[]>(x.sharedWith);
  return (
    <Sheet title="Who sees this part" onClose={onClose}>
      <div className="stack" style={gap("10px")}>
        <p className="small" style={{ margin: 0 }}>“{x.title}”. Only the people you tick will see it.</p>
        <ul className="ls-pick" aria-label="People">
          {people.map((m) => (
            <li key={m.id}>
              <label className="row" style={gap("8px")}>
                <input type="checkbox" checked={picked.includes(m.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, m.id] : p.filter((y) => y !== m.id)))} />
                <span>{nameOf(state, m.id)}</span>
              </label>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={() => { actions.approveLifeSection(x.id, picked); toast(x.approvedAt ? "Sharing saved" : "Approved and shared"); onClose(); }}>{x.approvedAt ? "Save who sees it" : "Approve and share"}</button>
      </div>
    </Sheet>
  );
}

function LifeCard({ x, me }: { x: LifeSection; me: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [sharing, setSharing] = useState(false);
  const elder = me === ELDER;
  const who = x.sharedWith.map((id) => nameOf(state, id));
  return (
    <li className={`panel stack ls-card${x.approvedAt ? "" : " waiting"}`} style={gap("6px")} data-testid={`life-${x.id}`}>
      <h3 className="ls-title">{x.title}</h3>
      <p className="ls-text">{x.text}</p>
      <p className="tiny muted" style={{ margin: 0 }}>
        Written by {nameOf(state, x.by)}.{" "}
        {!x.approvedAt ? "Waiting for Elder. Nobody else sees it yet." : (elder || x.by === me) ? (who.length ? `Shared with ${who.join(", ")}.` : "Shared with nobody yet.") : ""}
      </p>
      {(elder || (x.by === me && !x.approvedAt)) && (
        <div className="row wrap" style={gap("6px")}>
          {elder && <button type="button" className="btn sm" onClick={() => setSharing(true)}>{x.approvedAt ? <><Users size={14} aria-hidden="true" /> Who sees it</> : <><Check size={14} aria-hidden="true" /> Approve</>}</button>}
          <button type="button" className="btn sm plain" onClick={() => { actions.removeLifeSection(x.id); toast("Removed"); }} aria-label={`Remove ${x.title}`}><Trash2 size={14} aria-hidden="true" /> Remove</button>
        </div>
      )}
      {sharing && <ShareSheet x={x} onClose={() => setSharing(false)} />}
    </li>
  );
}

function LifeStoryPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const list = life.lifeFor(state, me);
  const mayWrite = life.canWriteLife(state, me);
  const elder = me === ELDER;
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !text.trim()) { setErr("Give it a short title and a few words."); return; }
    if (title.trim().length > life.TITLE_MAX || text.trim().length > life.TEXT_MAX) { setErr("That's a little long. Please shorten it."); return; }
    actions.addLifeSection(title, text);
    toast(elder ? "Added to your story" : "Sent to Elder to approve");
    setTitle(""); setText(""); setErr("");
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker={elder ? "Just for me" : "Elder's story"} title={elder ? "My life story" : "Elder's life story"} icon={BookHeart} />
      <p className="muted small">{elder ? "Your work, the places you lived, the people you love. Nobody sees a part until you approve it and choose who." : "A few words about Elder's life help everyone talk with her. Elder approves each part and chooses who sees it."}</p>
      {mayWrite && (
        <section className="panel stack" style={gap("10px")} aria-labelledby="ls-add">
          <h2 id="ls-add" className="notes-h" style={{ margin: 0 }}>Add a part</h2>
          <form className="stack" style={gap("10px")} onSubmit={add} noValidate>
            <label className="field"><span>Title</span><input className="input" id="ls-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Teaching in Sacramento" /></label>
            <label className="field"><span>The story</span><textarea className="input" id="ls-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} /></label>
            {err && <p className="nt-err" role="alert">{err}</p>}
            <button type="submit" className="btn">{elder ? "Add to my story" : "Send to Elder"}</button>
          </form>
        </section>
      )}
      <section aria-labelledby="ls-list" className="stack" style={gap("10px")}>
        <h2 id="ls-list" className="notes-h" style={{ margin: 0 }}>{elder ? "My story" : "What Elder shares with you"}</h2>
        {list.length ? <ul className="ls-list">{list.map((x) => <LifeCard key={x.id} x={x} me={me} />)}</ul> : <p className="muted s52-empty">{elder ? "Nothing here yet." : "Elder hasn't shared any part with you yet."}</p>}
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-393, CC-394: the printable care binder                                                                        */
/* ---------------------------------------------------------------------------------------------------------------- */

function ElderBinder() {
  const { state, actions } = useStore();
  const toast = useToast();
  const rows = binder.binderStatus(state);
  return (
    <section className="panel stack" style={gap("10px")} aria-labelledby="bn-choose">
      <h2 id="bn-choose" className="notes-h" style={{ margin: 0 }}>What may go on paper</h2>
      <p className="small muted" style={{ margin: 0 }}>A printed binder helps someone standing in for Guardian. Choose each part. You can change your mind any time.</p>
      <ul className="bn-list">
        {rows.map((r) => (
          <li key={r.key} className="bn-row" data-testid={`binder-${r.key}`}>
            <span className="grow"><b>{r.title}</b><span className="small muted" style={{ display: "block" }}>{r.ask}</span>
              <span className="tiny" style={{ display: "block" }}>{r.choice === "approved" ? "You approved this" : r.choice === "left-out" ? "You left this out" : "Not chosen yet"}</span></span>
            <span className="row wrap" style={gap("6px")}>
              <button type="button" className={`btn sm${r.choice === "approved" ? "" : " secondary"}`} aria-pressed={r.choice === "approved"} onClick={() => { actions.answerBinder(r.key, "approved"); toast(`${r.title}: approved`); }} aria-label={`Approve ${r.title}`}>Approve</button>
              <button type="button" className={`btn sm${r.choice === "left-out" ? "" : " secondary"}`} aria-pressed={r.choice === "left-out"} onClick={() => { actions.answerBinder(r.key, "left-out"); toast(`${r.title}: left out`); }} aria-label={`Leave out ${r.title}`}>Leave out</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BinderPreview() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const v = binder.binderView(state, me);
  const rows = binder.binderStatus(state);
  if (!v) return null;
  const waiting = rows.filter((r) => !r.choice);
  return (
    <>
      <section className="panel stack" style={gap("10px")} aria-labelledby="bn-ask">
        <h2 id="bn-ask" className="notes-h" style={{ margin: 0 }}>Elder's choices</h2>
        <ul className="bn-list">
          {rows.map((r) => <li key={r.key} className="bn-row small"><b className="grow">{r.title}</b><span>{r.choice === "approved" ? "Approved" : r.choice === "left-out" ? "Left out" : r.asked ? "Asked, waiting for Elder" : "Not asked yet"}</span></li>)}
        </ul>
        {waiting.some((r) => !r.asked) && <button type="button" className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={() => { actions.askBinder(); toast("Asked Elder"); }}>Ask Elder</button>}
      </section>
      <section className="panel stack bn-paper" style={gap("12px")} aria-labelledby="bn-paper" data-testid="binder-preview">
        <div className="row between wrap" style={gap("8px")}>
          <h2 id="bn-paper" className="notes-h" style={{ margin: 0 }}>Care binder</h2>
          <span className="small">Prepared on {v.preparedOn}</span>
        </div>
        {!v.keys.length && <p className="muted small">Nothing to print until Elder approves a part.</p>}
        {v.contacts && (
          <div><h3 className="bn-h">Contacts</h3>{v.contacts.length ? <ul className="bn-items">{v.contacts.map((c) => <li key={c.id}><b>{c.name}</b> <span className="muted">{c.phone}</span></li>)}</ul> : <p className="small muted">No shared contacts yet.</p>}</div>
        )}
        {v.routine !== undefined && <div><h3 className="bn-h">Daily routine</h3><p className="small">{v.routine || "Elder hasn't written her day yet."}</p></div>}
        {v.medicines && (
          <div><h3 className="bn-h">Medicines</h3><ul className="bn-items">{v.medicines.map((m) => <li key={m.id}><b>{m.name} {m.strength}</b> <span className="muted">{m.dose}{m.times.length ? `, ${m.times.map((t) => fmtTime(t)).join(" and ")}` : ", as needed"}</span></li>)}</ul></div>
        )}
        {me === GUARDIAN && v.keys.length > 0 && (
          <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { actions.printBinder(); toast("Printing the binder"); window.print(); }}><Printer size={18} aria-hidden="true" /> Print binder</button>
        )}
      </section>
    </>
  );
}

function BinderPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const elder = roleOf(state, me) === "elder";
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="For a stand-in helper" title="Care binder" icon={Printer} />
      {elder ? <ElderBinder /> : <BinderPreview />}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-416: Guardian's welcome note                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

function WelcomeNotePage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [text, setText] = useState(state.welcomeNote?.text ?? "");
  const [preview, setPreview] = useState(false);
  const may = me === GUARDIAN;
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim().length > welcome.NOTE_MAX) return;
    actions.setWelcomeNote(text);
    toast(text.trim() ? "Welcome note saved" : "Back to the plain welcome");
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="New members" title="Welcome note" icon={Sparkles} />
      <p className="muted small">New members see this first, then who's in the circle, where they can help and what Elder shares with them. Leave it empty for the plain welcome.</p>
      {may && (
        <form className="panel stack" style={gap("10px")} onSubmit={save} noValidate>
          <label className="field"><span>Your welcome</span><textarea className="input" id="wn-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="wn-count" placeholder={welcome.DEFAULT_WELCOME} /></label>
          <p className="tiny muted" id="wn-count">{text.trim().length} of {welcome.NOTE_MAX}</p>
          <div className="row wrap" style={gap("8px")}>
            <button type="submit" className="btn">Save welcome note</button>
            <button type="button" className="btn secondary" onClick={() => setPreview(true)}>See what they see</button>
          </div>
        </form>
      )}
      {preview && <WelcomeGuideSheet memberId="m-family" preview onDone={() => setPreview(false)} />}
    </div>
  );
}

export function S54Page({ path }: { path: S54Path }) {
  switch (path) {
    case "house-notes": return <HouseNotesPage />;
    case "life-story": return <LifeStoryPage />;
    case "binder": return <BinderPage />;
    case "welcome-note": return <WelcomeNotePage />;
  }
}
