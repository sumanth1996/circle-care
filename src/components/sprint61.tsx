// Sprint 61: Care Words, Item Links & Private Notes. The care words glossary (CC-490), an item opened from a shared link
// (CC-563, CC-564) and My notes, with sharing a copy with the circle (CC-567, CC-568). Every rule lives in the data
// modules; these screens show what the rules allow and call the actions.

import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, CalendarClock, HandHeart, Lock, MessageCircleHeart, NotebookPen, Pencil, ShieldOff, Stethoscope, Trash2 } from "lucide-react";
import { useStore } from "../data/store";
import { clock, meId } from "../data/selectors";
import { phiHint } from "../data/everyday";
import * as cw from "../data/careWords";
import * as il from "../data/itemLinks";
import * as pn from "../data/privateNotes";
import type { PrivateNote } from "../data/types";
import { relative } from "../lib/time";
import { HealthHint } from "./chat";
import { CareText } from "./s61Widgets";
import { MotionIcon, Sheet, useToast } from "./ui";
import type { S61Path } from "./s61Paths";
// sprint61.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back no-print" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon, lead }: { kicker: string; title: string; icon: typeof BookOpen; lead?: string }) {
  return (
    <>
      <div className="page-head s52-head">
        <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
        <div className="s61-head-text"><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
      </div>
      {lead && <p className="s61-lead">{lead}</p>}
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-490: care words, A to Z                                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

function CareWordsPage() {
  const [q, setQ] = useState("");
  const words = cw.searchCareWords(q);
  return (
    <section className="stack s61-page" style={gap("16px")}>
      <Back />
      <Head kicker="Help" title={cw.CARE_WORDS_TITLE} icon={BookOpen}
        lead="Plain meanings of words you may see in care notes. Each is a general meaning, not advice." />
      <div className="panel s61-search">
        <label className="field" htmlFor="s61-cw-q"><span>Search care words</span>
          <input id="s61-cw-q" className="input" type="search" value={q} autoComplete="off" spellCheck={false} aria-describedby="s61-cw-count"
            onChange={(e) => setQ(e.target.value)} />
        </label>
        {/* AC4: how many words show is said by a polite live region after each change. */}
        <p id="s61-cw-count" className={`s61-count${words.length ? "" : " none"}`} role="status" aria-live="polite">{cw.resultsLine(words.length, q)}</p>
      </div>
      {words.length > 0 && (
        <dl className="s61-words">
          {words.map((w) => (
            <div key={w.term} className="panel s61-word">
              <dt className="s61-term">{w.term}{w.full && !w.meaning.startsWith(w.full) && <span className="s61-full"> ({w.full})</span>}</dt>
              <dd className="s61-meaning">{w.meaning}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* AC3: the page ends by sending people to the care team for anything about Elder herself. */}
      <p className="s61-ask"><MotionIcon icon={Stethoscope} size={18} /> <span>{cw.ASK_CARE_TEAM}</span></p>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-563, CC-564: an item opened from a shared link                                                                */
/* ---------------------------------------------------------------------------------------------------------------- */

const HELP_BOARD: Record<string, string> = { elder: "/app/elder/help", guardian: "/app/guardian/help", family: "/app/family", caregiver: "/app/caregiver/help" };

function ItemPage() {
  const { state, actions } = useStore();
  const { kind, id } = useParams();
  const p = state.persona ?? "guardian";
  const item = il.resolveItem(state, meId(state.persona), kind, id);
  // CC-564 AC1: every open is in the access log, a refusal too. Never with the title.
  useEffect(() => { actions.openItemLink(String(kind ?? ""), String(id ?? "")); }, [actions, kind, id]);
  if (!item) {
    return (
      <section className="stack s61-page" style={gap("16px")}>
        <Head kicker="Shared link" title={il.NO_ACCESS} icon={ShieldOff} />
        <p className="panel s61-calm">{il.NO_ACCESS_LINE}</p>
        <Link className="btn secondary" style={{ alignSelf: "flex-start" }} to={`/app/${p}`}>Go to my home</Link>
      </section>
    );
  }
  const place = item.kind === "task" && item.onBoard ? { to: `${HELP_BOARD[p]}?link=${item.id}`, label: "Open on the Help board" }
    : item.kind === "appt" && p === "guardian" ? { to: "/app/guardian/calendar", label: "Open the calendar" } : null;
  return (
    <section className="stack s61-page" style={gap("16px")}>
      <Back />
      <Head kicker="Shared link" title={item.title} icon={item.kind === "task" ? HandHeart : CalendarClock} />
      <article className="panel s61-item" aria-label={item.title}>
        <p className="s61-tag">{il.KIND_LABEL[item.kind]}</p>
        <p className="s61-when">{item.when}</p>
        {place && <Link className="btn sm secondary" to={place.to}>{place.label}</Link>}
      </article>
      <p className="tiny muted">Times are Pacific time. A link opens only for people who can already see what it points to.</p>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-567, CC-568: My notes                                                                                         */
/* ---------------------------------------------------------------------------------------------------------------- */

function OnlyYou() {
  return <span className="s61-lock"><MotionIcon icon={Lock} size={16} /> {pn.ONLY_YOU}</span>;
}

function EditSheet({ note, onClose }: { note: PrivateNote; onClose: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [text, setText] = useState(note.text);
  return (
    <Sheet title="Edit note" onClose={onClose}>
      <form className="stack" style={gap("12px")} onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; actions.editPrivateNote(note.id, text); toast("Note saved"); onClose(); }}>
        <label className="field" htmlFor="s61-edit"><span>Note</span>
          <textarea id="s61-edit" className="input" rows={4} maxLength={pn.NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <OnlyYou />
        <div className="s61-row">
          <button type="submit" className="btn" disabled={!text.trim()}>Save</button>
          <button type="button" className="btn plain" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  );
}

function ShareSheet({ note, onClose, onEdit }: { note: PrivateNote; onClose: () => void; onEdit: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [why, setWhy] = useState("");
  const [spotted, setSpotted] = useState<string[] | null>(null);
  const share = () => { actions.sharePrivateNote(note.id); toast(pn.SHARED_TOAST); onClose(); };
  // AC2: the chat's own rules first, then the health-word check every chat message gets.
  const confirm = () => {
    const reason = pn.cantShare(state, me, note);
    if (reason) { setWhy(reason); return; }
    const hits = phiHint(state, note.text);
    if (hits.length) { setSpotted(hits); return; }
    share();
  };
  if (spotted) {
    return (
      <HealthHint text={note.text} spotted={spotted} canNote={false} onNote={() => undefined} onSend={share} onEdit={onEdit}
        sendLabel="Share anyway" intro="Everyone in the family chat can read this. Health details are safer on Elder's record, where her sharing choices decide who sees them."
        noNoteText="Edit the note to leave the health detail out, or share it anyway." />
    );
  }
  return (
    <Sheet title={pn.SHARE_TITLE} onClose={onClose}>
      <div className="stack" style={gap("12px")}>
        <p>{pn.SHARE_BODY}</p>
        <blockquote className="s61-quote">{note.text}</blockquote>
        {why && <p className="s61-why" role="alert">{why}</p>}
        <div className="s61-row">
          <button type="button" className="btn" onClick={confirm}><MotionIcon icon={MessageCircleHeart} size={18} /> {pn.SHARE}</button>
          {/* AC3: Cancel posts nothing. */}
          <button type="button" className="btn plain" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Sheet>
  );
}

function MyNotesPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const notes = pn.myNotes(state, me);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<PrivateNote | null>(null);
  const [removing, setRemoving] = useState<PrivateNote | null>(null);
  const [sharing, setSharing] = useState<PrivateNote | null>(null);
  const now = clock(state);
  useEffect(() => { actions.logView("my notes"); }, [actions]);
  const save = () => {
    if (!text.trim()) return;
    actions.addPrivateNote(text);
    setText("");
    toast("Note saved");
  };
  return (
    <section className="stack s61-page" style={gap("16px")}>
      <Back />
      <Head kicker="Just for you" title="My notes" icon={NotebookPen} lead="Notes only you can see. Nobody else in the circle can open them, Elder included." />
      <form className="panel s61-add" aria-label="New private note" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field" htmlFor="s61-note"><span>New private note</span>
          <textarea id="s61-note" className="input" rows={3} maxLength={pn.NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {/* AC1: a lock and the words, before anything is saved. */}
        <OnlyYou />
        <button type="submit" className="btn" style={{ justifySelf: "start" }} disabled={!text.trim()}>Save note</button>
      </form>
      {notes.length ? (
        <ul className="s61-notes" aria-label="My notes">
          {notes.map((n) => (
            <li key={n.id} className="panel s61-note">
              <p className="s61-note-text"><CareText text={n.text} /></p>
              <p className="s61-meta">
                <OnlyYou />
                <span className="s61-when-sm">{n.updatedAt ? `Edited ${relative(n.updatedAt, now)}` : `Added ${relative(n.at, now)}`}</span>
                {n.sharedAt && <span className="s61-tag">{pn.sharedLine(n)}</span>}
              </p>
              <div className="s61-row">
                <button type="button" className="btn sm secondary" onClick={() => setSharing(n)}><MotionIcon icon={MessageCircleHeart} size={16} /> {pn.SHARE}</button>
                <button type="button" className="btn sm plain" onClick={() => setEditing(n)}><Pencil size={16} aria-hidden="true" /> Edit</button>
                <button type="button" className="btn sm plain" onClick={() => setRemoving(n)}><Trash2 size={16} aria-hidden="true" /> Delete</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="panel s61-calm s61-empty">{pn.EMPTY}</p>}
      <p className="tiny muted">My notes stay out of the activity log, downloads and search. If you leave the circle, they're deleted with your access.</p>
      {editing && <EditSheet note={editing} onClose={() => setEditing(null)} />}
      {sharing && <ShareSheet note={sharing} onClose={() => setSharing(null)} onEdit={() => { const n = sharing; setSharing(null); setEditing(n); }} />}
      {removing && (
        <Sheet title="Delete this note?" onClose={() => setRemoving(null)}>
          <div className="stack" style={gap("12px")}>
            <p>It's gone for good. Nobody else ever saw it{removing.sharedAt ? ", apart from the copy you shared in the chat" : ""}.</p>
            <div className="s61-row">
              <button type="button" className="btn danger" onClick={() => { actions.deletePrivateNote(removing.id); setRemoving(null); toast("Note deleted"); }}>Delete note</button>
              <button type="button" className="btn plain" onClick={() => setRemoving(null)}>Keep it</button>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

export function S61Page({ path }: { path: S61Path | "item" }) {
  switch (path) {
    case "care-words": return <CareWordsPage />;
    case "my-notes": return <MyNotesPage />;
    case "item": return <ItemPage />;
  }
}
