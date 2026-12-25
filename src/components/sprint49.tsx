// Sprint 49: Contacts, Medicine History & Safe Undo. The screens for read aloud (CC-447), both clocks (CC-442), the
// care team contacts book (CC-406, CC-407), medicine change history (CC-419), Recently deleted and Restore (CC-429,
// CC-430), one search box (CC-412), Elder's private visits (CC-109), Stop sharing from the preview (CC-384), the
// caregiver's weekly check-in (CC-148), calendar feeds (CC-388, CC-390), when updates arrive (CC-411), the doctor
// visit report (CC-118) and, on My account, signed-in devices and time zone (CC-431, CC-432, CC-441).
// Every rule lives in the data modules and the server; these screens show what the rules allow and call the actions.

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, BookUser, CalendarClock, CalendarPlus, Check, Clock, Copy, Download, EyeOff, HeartHandshake, History, Laptop,
  Lock, Mail, MonitorSmartphone, Phone, Pill, Printer, RotateCcw, Search, Smartphone, Tablet, Trash2, Volume2, VolumeX,
} from "lucide-react";
import { useStore } from "../data/store";
import { chatMessages } from "../data/everyday";
import { dosesFor, meId, member, nameOf, tasksFor, todayOf, clock } from "../data/selectors";
import { can, roleOf, type Resource } from "../data/policy";
import type { CareContact, ContactRole, ContactVisibility, FeedKind, MedChangeKind, ReportRecipient, UpdatesCadence } from "../data/types";
import * as apptPrivacy from "../data/apptPrivacy";
import * as cb from "../data/contacts";
import * as mh from "../data/medHistory";
import * as trash from "../data/trash";
import * as find from "../data/search";
import * as wb from "../data/wellbeingCheckin";
import * as feeds from "../data/calendarFeed";
import * as digest from "../data/digest";
import * as report from "../data/doctorReport";
import { CIRCLE_DEFAULT_ZONE, allZones, browserZone, dualTime, zoneLabel } from "../lib/timeZones";
import { DEVICE_LABEL } from "../lib/devices";
import { speak, stopSpeaking, useHasVoice } from "../lib/readAloud";
import { api } from "../lib/api";
import { fmtShortDay, fmtTime } from "../lib/time";
import { EmptyState, MotionIcon, Sheet, Toggle, download, useToast } from "./ui";
import { EXAMPLES } from "../data/examples"; // Sprint 57, CC-536
import { lookFor, lookWords } from "../data/pillLook"; // Sprint 50, CC-460
import { PillLookChip } from "./sprint50"; // Sprint 50, CC-460
import { DisplaySection, ReachMePanel } from "./sprint51"; // Sprint 51, CC-497, CC-499
import { S53Settings } from "./s53Widgets"; // Sprint 53, CC-511, CC-435
import { LeaveCircleSection } from "./sprint52"; // Sprint 52, CC-438
import { CheckedOn } from "./s54Widgets"; // Sprint 54, CC-410
import type { PillLook } from "../data/types";
import { AskRemindersToggle } from "./s62Widgets"; // Sprint 62, CC-578
import { IncludeMeToggle } from "./s58Widgets"; // Sprint 58, CC-548
// sprint49.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;
const baseOf = (persona: string | null) => `/app/${persona ?? "guardian"}`;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title }: { kicker: string; title: string }) {
  return <div className="page-head"><div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div></div>;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-447: Read aloud, one button per item                                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

// Only one item reads at a time. Each button listens for which one is speaking so the others go back to "Read aloud".
let speakingId: string | null = null;
const SPEAK_EVENT = "cc-read-aloud";
function setSpeaking(id: string | null) {
  speakingId = id;
  window.dispatchEvent(new CustomEvent(SPEAK_EVENT));
}

/**
 * A 48px button that reads `text` slowly (rate 0.8). Tapping it again stops. Hidden on a device with no voice.
 * `label` names the item for screen readers, such as "your 9 AM medicine".
 */
export function ReadAloudButton({ id, text, label, large = true }: { id: string; text: string; label: string; large?: boolean }) {
  const hasVoice = useHasVoice();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(speakingId === id);
    window.addEventListener(SPEAK_EVENT, sync);
    return () => window.removeEventListener(SPEAK_EVENT, sync);
  }, [id]);
  useEffect(() => () => { if (speakingId === id) { stopSpeaking(); speakingId = null; } }, [id]);
  if (!hasVoice) return null;
  const toggle = () => {
    if (speakingId === id) { stopSpeaking(); setSpeaking(null); return; }
    setSpeaking(id);
    speak(text, () => { if (speakingId === id) setSpeaking(null); });
  };
  return (
    <button type="button" className={`ra-btn ${large ? "lg" : ""} ${on ? "on" : ""}`} aria-pressed={on} onClick={toggle}
      aria-label={on ? `Stop reading ${label}` : `Read aloud: ${label}`}>
      {on ? <VolumeX size={large ? 24 : 18} aria-hidden="true" /> : <Volume2 size={large ? 24 : 18} aria-hidden="true" />}
      <span className="ra-text">{on ? "Stop" : "Read aloud"}</span>
    </button>
  );
}

/** On Elder's Home: today's reminders still to do and the latest messages, each with its own Read aloud button. */
export function ElderReadAloudCard() {
  const { state } = useStore();
  const hasVoice = useHasVoice();
  const me = state.elderId ?? meId("elder");
  const today = todayOf(state);
  const reminders = [
    ...dosesFor(state, today).filter((d) => !d.log).map((d) => {
      // Sprint 50, CC-460: what the pill looks like is shown beside the name and read out too.
      const look = lookFor(state, me, d.med);
      return { id: `dose-${d.key}`, time: d.time, title: `${d.med.name} ${d.med.strength}`, look, say: `At ${fmtTime(d.time)}, take your ${d.med.name}, ${d.med.dose ?? ""}.`.replace(", .", ".") + (look ? ` It's the ${lookWords(look)}.` : "") };
    }),
    ...tasksFor(state, today).filter((t) => !t.done).map((t) => ({ id: `task-${t.task.id}`, time: t.task.time, title: t.task.title, look: undefined as PillLook | undefined, say: `At ${fmtTime(t.task.time)}: ${t.task.title}.` })),
  ].sort((a, b) => a.time.localeCompare(b.time)).slice(0, 4);
  const messages = chatMessages(state, me).filter((m) => !m.removedAt && m.by !== me).slice(-3).reverse();
  if (!hasVoice || (!reminders.length && !messages.length)) return null;
  return (
    <section className="panel ra-card stack" style={gap("10px")} aria-labelledby="ra-card-h">
      <h2 id="ra-card-h" className="ra-card-h"><MotionIcon icon={Volume2} size={24} color="var(--blue)" /> Hear it read to you</h2>
      {reminders.length > 0 && (
        <ul className="ra-list" aria-label="Reminders">
          {reminders.map((r) => (
            <li key={r.id}>
              <span className="grow"><b>{fmtTime(r.time)}</b> {r.title}{r.look && <> <PillLookChip look={r.look} /></>}</span>
              <ReadAloudButton id={r.id} text={r.say} label={`${r.title} at ${fmtTime(r.time)}`} />
            </li>
          ))}
        </ul>
      )}
      {messages.length > 0 && (
        <ul className="ra-list" aria-label="Messages">
          {messages.map((m) => (
            <li key={m.id}>
              <span className="grow"><b>{nameOf(state, m.by)}</b> {m.text.length > 60 ? `${m.text.slice(0, 60)}…` : m.text}</span>
              <ReadAloudButton id={`msg-${m.id}`} text={`${nameOf(state, m.by)} says: ${m.text}`} label={`message from ${nameOf(state, m.by)}`} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-442: both clocks                                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The zones a time is shown in: Elder's (or the circle default, labelled) and this person's. */
export function useZones() {
  const { state } = useStore();
  const elder = state.members.find((m) => m.id === state.elderId);
  const elderZone = elder?.timeZone ?? CIRCLE_DEFAULT_ZONE;
  const elderLabel = elder?.timeZone ? "Elder" : "Elder (circle time)";
  const mine = member(state, state.persona ? meId(state.persona) : null);
  const myZone = mine?.timeZone ?? elderZone;
  return { elderZone, elderLabel, myZone, isElder: state.persona === "elder" };
}

/** A time set in Elder's zone. One time when both clocks agree, otherwise "9:00 AM for Elder · 12:00 PM for you". */
export function TimeFor({ date, time }: { date: string; time: string }) {
  const z = useZones();
  if (z.isElder) return <>{fmtTime(time)}</>;
  const t = dualTime(date, time, z.elderZone, z.myZone, z.elderLabel);
  return t.same ? <>{fmtTime(time)}</> : <span className="dual-time" title={`${zoneLabel(z.elderZone)} and ${zoneLabel(z.myZone)}`}>{t.text}</span>;
}

/** Only the two-clock line, or nothing when both clocks agree. For places that already show the time once. */
export function BothTimes({ date, time }: { date: string; time: string }) {
  const z = useZones();
  if (z.isElder) return null;
  const t = dualTime(date, time, z.elderZone, z.myZone, z.elderLabel);
  return t.same ? null : <span className="dual-time small" style={{ display: "block" }}>{t.text}</span>;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-406, CC-407: the care team contacts book                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

const EMPTY: cb.ContactInput = { name: "", role: "doctor", phone: "", email: "", note: "" };

export function ContactsPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [editing, setEditing] = useState<{ id?: string; c: cb.ContactInput } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Sprint 65, CC-606: opening the contacts is in the access log, like medicines and notes.
  useEffect(() => { actions.logView("contacts"); }, [actions]);
  if (!state.persona) return null;
  if (!can(state, me, "read", "contacts")) return <Navigate to={baseOf(state.persona)} replace />;
  const groups = cb.contactsFor(state, me);
  const people = cb.emergencyPeople(state, me);
  const canWrite = can(state, me, "write", "contacts");
  const isElder = roleOf(state, me) === "elder";
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const p = cb.contactProblem(editing.c);
    setProblem(p);
    if (p) return;
    if (editing.id) actions.editContact(editing.id, editing.c); else actions.addContact(editing.c);
    toast(editing.id ? "Contact saved" : "Contact added");
    setEditing(null);
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Elder's care team" title="Contacts" />
      {/* Sprint 54, CC-410: when the list was last confirmed. */}
      <CheckedOn k="contacts" />
      <p className="muted small">Doctors, the pharmacy and the people to call, in one place. Tap a number to call it.</p>
      {people.length > 0 && (
        <section className="panel stack" style={gap("8px")} aria-labelledby="ct-em">
          <h2 id="ct-em" className="ct-h">In an emergency</h2>
          <ul className="ct-list">
            {people.map((p) => (
              <li key={p.id}>
                <span className="grow"><b>{p.name}</b><span className="small muted" style={{ display: "block" }}>{p.relation ?? "In Elder's circle"}</span></span>
                {p.phone && <a className="btn sm secondary" href={cb.telOf(p.phone)} aria-label={`Call ${p.name}`}><Phone size={16} aria-hidden="true" /> Call</a>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {groups.map((g) => (
        <section key={g.role} className="panel stack" style={gap("8px")} aria-labelledby={`ct-${g.role}`}>
          <h2 id={`ct-${g.role}`} className="ct-h">{g.label}</h2>
          <ul className="ct-list">
            {g.items.map((c) => <ContactRow key={c.id} c={c} canWrite={canWrite} isElder={isElder} onEdit={() => { setProblem(null); setEditing({ id: c.id, c: { name: c.name, role: c.role, phone: c.phone, email: c.email ?? "", note: c.note ?? "" } }); }} />)}
          </ul>
        </section>
      ))}
      {/* Sprint 57, CC-536: Guardian's empty contacts show a purpose line and examples; "Add my own" opens the add form. */}
      {!groups.length && (state.persona === "guardian" && canWrite
        ? <EmptyState icon={BookUser} text="No contacts yet. Add the doctor and the pharmacy first." action="Add a contact" onAction={() => { setProblem(null); setEditing({ c: { ...EMPTY } }); }} examples={EXAMPLES.contacts} />
        : <p className="panel flat muted">No contacts{canWrite ? " yet. Add the doctor and the pharmacy first." : " shared with you yet."}</p>)}
      {canWrite && <button type="button" className="btn lg" onClick={() => { setProblem(null); setEditing({ c: { ...EMPTY } }); }}><BookUser size={20} aria-hidden="true" /> Add a contact</button>}
      {!isElder && <p className="tiny">Elder decides who sees each contact.</p>}
      {editing && (
        <Sheet title={editing.id ? "Edit contact" : "Add a contact"} onClose={() => setEditing(null)}>
          <form className="stack" style={gap("12px")} onSubmit={save} noValidate>
            <label className="field"><span>Name</span><input className="input" value={editing.c.name} onChange={(e) => setEditing({ ...editing, c: { ...editing.c, name: e.target.value } })} required /></label>
            <label className="field"><span>Type</span>
              <select className="input" value={editing.c.role} onChange={(e) => setEditing({ ...editing, c: { ...editing.c, role: e.target.value as ContactRole } })}>
                {cb.ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select>
            </label>
            <label className="field"><span>Phone</span><input className="input" type="tel" inputMode="tel" value={editing.c.phone} onChange={(e) => setEditing({ ...editing, c: { ...editing.c, phone: e.target.value } })} required /></label>
            <label className="field"><span>Email (optional)</span><input className="input" type="email" value={editing.c.email} onChange={(e) => setEditing({ ...editing, c: { ...editing.c, email: e.target.value } })} /></label>
            <label className="field"><span>Note (optional)</span><input className="input" maxLength={200} value={editing.c.note} onChange={(e) => setEditing({ ...editing, c: { ...editing.c, note: e.target.value } })} /></label>
            {problem && <p role="alert" className="small ct-problem">{problem}</p>}
            <button className="btn lg">Save contact</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}

function ContactRow({ c, canWrite, isElder, onEdit }: { c: CareContact; canWrite: boolean; isElder: boolean; onEdit: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  return (
    <li className="ct-row">
      <div className="row wrap" style={gap("8px")}>
        <span className="grow"><b>{c.name}</b>{c.note && <span className="small muted" style={{ display: "block" }}>{c.note}</span>}</span>
        <a className="btn sm secondary" href={cb.telOf(c.phone)} aria-label={`Call ${c.name}, ${c.phone}`}><Phone size={16} aria-hidden="true" /> {c.phone}</a>
        {c.email && <a className="btn sm plain" href={`mailto:${c.email}`} aria-label={`Email ${c.name}`}><Mail size={16} aria-hidden="true" /> Email</a>}
        {canWrite && <button type="button" className="btn sm plain" onClick={onEdit} aria-label={`Edit ${c.name}`}>Edit</button>}
      </div>
      {isElder ? (
        <fieldset className="ct-vis">
          <legend className="small">Who sees {c.name}</legend>
          {cb.VISIBILITY.map((v) => (
            <label key={v.key} className="ct-vis-opt">
              <input type="radio" name={`vis-${c.id}`} checked={c.visibility === v.key} onChange={() => { actions.setContactVisibility(c.id, v.key as ContactVisibility); toast(`${c.name}: ${v.label}`); }} />
              <span><b>{v.label}</b><span className="tiny" style={{ display: "block" }}>{v.hint}</span></span>
            </label>
          ))}
        </fieldset>
      ) : <span className="tiny"><Lock size={12} aria-hidden="true" /> {cb.visibilityLabel(c.visibility)}</span>}
    </li>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-419: medicine change history                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

export function MedHistoryPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [medId, setMedId] = useState(state.meds[0]?.id ?? "");
  const [form, setForm] = useState<mh.ChangeInput | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { actions.logView("medicine history"); }, [actions]); // Sprint 65, CC-606
  if (!state.persona) return null;
  if (!can(state, me, "read", "medHistory")) {
    return <div className="page narrow stack" style={gap("18px")}><Back /><Head kicker="Medicines" title="Medicine history" /><p className="panel flat muted">Elder hasn't shared her medicine history with you right now.</p></div>;
  }
  const canWrite = can(state, me, "write", "medHistory");
  const list = mh.timeline(state, me, medId);
  const med = state.meds.find((m) => m.id === medId);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const p = mh.changeProblem(state, form);
    setProblem(p);
    if (p) return;
    actions.recordMedChange(form);
    toast("Change recorded");
    setMedId(form.medId);
    setForm(null);
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Medicines" title="Medicine history" />
      <p className="muted small">When each medicine started, changed or stopped, and why.</p>
      <label className="field"><span>Medicine</span>
        <select className="input" value={medId} onChange={(e) => setMedId(e.target.value)}>
          {state.meds.map((m) => <option key={m.id} value={m.id}>{m.name} {m.strength}</option>)}
        </select>
      </label>
      <section className="panel stack" style={gap("8px")} aria-label={`History of ${med?.name ?? "this medicine"}`}>
        {list.length ? (
          <ol className="mh-line">
            {list.map((r) => (
              <li key={r.id}>
                <span className="mh-dot" aria-hidden="true"><Pill size={14} /></span>
                <span className="grow"><b>{fmtShortDay(r.date)}</b> · {mh.changeLine(r)}<span className="small muted" style={{ display: "block" }}>{r.reason} · recorded by {nameOf(state, r.by)}</span></span>
              </li>
            ))}
          </ol>
        ) : <p className="muted" style={{ margin: 0 }}>No changes recorded for {med?.name ?? "this medicine"} yet.</p>}
      </section>
      {canWrite && <button type="button" className="btn secondary" onClick={() => { setProblem(null); setForm({ medId, kind: "dose", date: todayOf(state), reason: "", from: "", to: "" }); }}><History size={18} aria-hidden="true" /> Record a change</button>}
      {form && (
        <Sheet title="Record a change" onClose={() => setForm(null)}>
          <form className="stack" style={gap("12px")} onSubmit={submit} noValidate>
            <p className="small muted" style={{ margin: 0 }}>{mh.RECORD_ONLY}</p>
            <label className="field"><span>Medicine</span>
              <select className="input" value={form.medId} onChange={(e) => setForm({ ...form, medId: e.target.value })}>
                {state.meds.map((m) => <option key={m.id} value={m.id}>{m.name} {m.strength}</option>)}
              </select>
            </label>
            <label className="field"><span>What changed</span>
              <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as MedChangeKind })}>
                {mh.KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
            </label>
            {form.kind === "dose" && (
              <div className="row wrap" style={gap("8px")}>
                <label className="field grow"><span>From</span><input className="input" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></label>
                <label className="field grow"><span>To</span><input className="input" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></label>
              </div>
            )}
            <label className="field"><span>When</span><input className="input" type="date" max={todayOf(state)} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
            <label className="field"><span>Why</span><input className="input" maxLength={200} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="For example, the doctor changed it at the check-up" /></label>
            {problem && <p role="alert" className="small ct-problem">{problem}</p>}
            <button className="btn lg">Save change</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-429, CC-430: delete to Recently deleted, and Restore                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

/** A Delete button for a care task or note. It asks first, then moves the item to Recently deleted. */
export function DeleteButton({ kind, id, title }: { kind: "task" | "note"; id: string; title: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const me = meId(state.persona);
  const allowed = kind === "task" ? trash.canDeleteTask(state, me) : trash.canDeleteNote(state, me, id);
  if (!allowed) return null;
  const go = () => {
    if (kind === "task") actions.deleteTask(id); else actions.deleteNote(id);
    setAsking(false);
    toast(`Moved to Recently deleted. You can restore it for ${trash.KEEP_DAYS} days.`);
  };
  return (
    <>
      <button type="button" className="btn sm plain del-btn" onClick={() => setAsking(true)} aria-label={`Delete ${title}`}><Trash2 size={16} aria-hidden="true" /> Delete</button>
      {asking && (
        <Sheet title={kind === "task" ? "Delete this care task?" : "Delete this note?"} onClose={() => setAsking(false)}>
          <div className="stack" style={gap("12px")}>
            <blockquote className="hint-quote">{title}</blockquote>
            <p style={{ margin: 0 }}>It moves to Recently deleted. Anyone who could edit it can restore it for {trash.KEEP_DAYS} days.</p>
            <button type="button" className="btn danger lg" onClick={go}><Trash2 size={18} aria-hidden="true" /> Delete</button>
            <button type="button" className="btn plain" onClick={() => setAsking(false)}>Keep it</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

export function RecentlyDeletedPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  if (!state.persona) return null;
  const items = trash.recentlyDeleted(state, me);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Safe undo" title="Recently deleted" />
      <p className="muted small">Deleted care tasks and notes stay here for {trash.KEEP_DAYS} days, then they're removed for good.</p>
      {items.length ? (
        <ul className="ct-list panel">
          {items.map((t) => {
            const line = trash.deletedLine(state, t);
            return (
              <li key={t.id}>
                <span className="grow"><b>{trash.trashTitle(t)}</b><span className="small muted" style={{ display: "block" }}>{t.kind === "task" ? "Care task" : "Note"} · deleted by {line.by}, {fmtShortDay(t.deletedAt)} · removed for good on {fmtShortDay(line.purgeOn)}</span></span>
                {trash.canRestore(state, me, t) && <button type="button" className="btn sm secondary" onClick={() => { actions.restoreDeleted(t.id); toast(t.kind === "task" ? "Restored. The task is back on the list." : "Restored. The note is back."); }} aria-label={`Restore ${trash.trashTitle(t)}`}><RotateCcw size={16} aria-hidden="true" /> Restore</button>}
              </li>
            );
          })}
        </ul>
      ) : <p className="panel flat muted">Nothing deleted in the last {trash.KEEP_DAYS} days.</p>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-412: one search box                                                                                           */
/* ---------------------------------------------------------------------------------------------------------------- */

export function SearchPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const [q, setQ] = useState("");
  const base = baseOf(state.persona);
  const all = useMemo(() => find.search(state, me, q, base), [state, me, q, base]);
  // Sprint 54, CC-420: narrow the results to one type. Only types that have results get a chip.
  const [only, setOnly] = useState<find.SearchSource | "all">("all");
  const groups = only === "all" ? all : all.filter((g) => g.source === only);
  const total = groups.reduce((n, g) => n + g.hits.length, 0);
  const allTotal = all.reduce((n, g) => n + g.hits.length, 0);
  const typed = q.trim();
  const onlyLabel = only === "all" ? "" : (find.SOURCE_LABEL[only] ?? only).toLowerCase();
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Find anything" title="Search" />
      <div role="search" className="stack" style={gap("6px")}>
        <label htmlFor="cc-search" className="small">Search tasks, notes, contacts, the family chat and appointments</label>
        <div className="sr-field"><Search size={18} aria-hidden="true" /><input id="cc-search" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try pharmacy or Tuesday" autoComplete="off" autoFocus /></div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{typed.length >= find.MIN_QUERY ? `${total} result${total === 1 ? "" : "s"}` : ""}</p>
      {typed.length >= find.MIN_QUERY && (all.length > 1 || only !== "all") && (
        <div className="sr-chips" role="group" aria-label="Show only">
          <button type="button" className={`chip${only === "all" ? " on" : ""}`} aria-pressed={only === "all"} onClick={() => setOnly("all")}>All ({allTotal})</button>
          {find.SOURCES.map((src) => {
            const g = all.find((x) => x.source === src);
            if (!g && only !== src) return null;
            return <button key={src} type="button" className={`chip${only === src ? " on" : ""}`} aria-pressed={only === src} onClick={() => setOnly(src)}>{find.SOURCE_LABEL[src]} ({g?.hits.length ?? 0})</button>;
          })}
        </div>
      )}
      {typed.length >= find.MIN_QUERY && !allTotal && <p className="panel flat muted">Nothing you can see matches “{typed}”.</p>}
      {typed.length >= find.MIN_QUERY && !!allTotal && !total && (
        <div className="panel flat stack sr-none" style={gap("8px")}>
          <p className="muted" style={{ margin: 0 }}>No {onlyLabel} match “{typed}”. Clear the filter to see all {allTotal} result{allTotal === 1 ? "" : "s"}.</p>
          <button type="button" className="btn sm secondary" onClick={() => setOnly("all")}>Clear filter</button>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.source} className="panel stack" style={gap("6px")} aria-labelledby={`sr-${g.source}`}>
          <h2 id={`sr-${g.source}`} className="ct-h">{g.label} <span className="tiny">({g.hits.length})</span></h2>
          <ul className="ct-list">
            {g.hits.map((h) => (
              <li key={h.id}><Link to={h.link} className="sr-hit"><b>{h.title}</b>{h.detail && <span className="small muted" style={{ display: "block" }}>{h.detail}</span>}</Link></li>
            ))}
          </ul>
        </section>
      ))}
      <p className="tiny">Search only shows what you're allowed to see.</p>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-109: Elder keeps a doctor visit to herself                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

export function ElderVisitsPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  if (state.persona !== "elder") return null;
  const places = apptPrivacy.clinics(state);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="My privacy" title="My doctor visits" />
      <p className="muted">Keep a clinic or specialist to yourself and no one else in your circle sees its visits, their reminders or their notes. You still see them, marked Only you.</p>
      {places.length ? (
        <ul className="ct-list panel">
          {places.map((c) => (
            <li key={c.provider} className="ev-clinic">
              <div className="ev-row">
                <span className="grow"><b>{c.provider}</b>{c.private && <span className="ev-private"><EyeOff size={14} aria-hidden="true" /> Only you</span>}</span>
                <Toggle label={`Keep visits at ${c.provider} to myself`} checked={c.private} onChange={(on) => { actions.setClinicPrivate(c.provider, on); toast(on ? "Only you can see these visits now" : "Your circle can see these visits again"); }} />
              </div>
              {c.visits.length ? (
                <ul className="ev-visits small muted">
                  {c.visits.map((a) => <li key={a.id}>{a.title}, {fmtShortDay(a.date)} at {fmtTime(a.time)}</li>)}
                </ul>
              ) : <p className="small muted">No visits coming up here.</p>}
            </li>
          ))}
        </ul>
      ) : <p className="panel flat muted">No doctor visits on your calendar.</p>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-384: Stop sharing this, from See what they see                                                                */
/* ---------------------------------------------------------------------------------------------------------------- */

/** In Elder's preview: a "Stop sharing this" button for one section, with a confirm. */
export function StopSharingButton({ memberId, resource, title }: { memberId: string; resource: Resource; title: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  if (state.persona !== "elder" || !apptPrivacy.STOPPABLE.includes(resource)) return null;
  const who = nameOf(state, memberId);
  return (
    <>
      <button type="button" className="btn sm plain" onClick={() => setAsking(true)} aria-label={`Stop sharing this: ${title.toLowerCase()} with ${who}`}><EyeOff size={16} aria-hidden="true" /> Stop sharing this</button>
      {asking && (
        <Sheet title={`Stop sharing ${title.toLowerCase()} with ${who}?`} onClose={() => setAsking(false)}>
          <div className="stack" style={gap("12px")}>
            <p style={{ margin: 0 }}>{who} won't see {title.toLowerCase()} from now on. You can share it again from this page.</p>
            <button type="button" className="btn lg" onClick={() => { actions.stopSharing(memberId, resource); setAsking(false); toast(`${who} no longer sees ${title.toLowerCase()}`); }}>Stop sharing</button>
            <button type="button" className="btn plain" onClick={() => setAsking(false)}>Keep sharing</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** In Elder's preview: what she's stopped sharing with this person, each with "Share again". */
export function StoppedList({ memberId, titleOf }: { memberId: string; titleOf: (r: Resource) => string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const stopped = apptPrivacy.stoppedFor(state, memberId);
  if (state.persona !== "elder" || !stopped.length) return null;
  const who = nameOf(state, memberId);
  return (
    <section className="panel flat stack" style={gap("6px")} aria-label={`You stopped sharing with ${who}`}>
      <b>You stopped sharing with {who}</b>
      <ul className="ct-list">
        {stopped.map((r) => (
          <li key={r}><span className="grow">{titleOf(r)}</span><button type="button" className="btn sm secondary" onClick={() => { actions.resumeSharing(memberId, r); toast(`${who} sees ${titleOf(r).toLowerCase()} again`); }} aria-label={`Share ${titleOf(r).toLowerCase()} with ${who} again`}>Share again</button></li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-148: the caregiver's own weekly check-in                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

/** On the caregiver's Home (and the others who look after Elder): Friday evening's four short questions. */
export function WellbeingCard() {
  const { state } = useStore();
  const me = meId(state.persona);
  if (!state.persona || !wb.cardShows(state, me)) return null;
  return (
    <Link to={`${baseOf(state.persona)}/my-checkin`} className="panel wb-card">
      <MotionIcon icon={HeartHandshake} size={26} color="var(--care)" />
      <span className="grow"><b>How was your week?</b>{" "}<span className="small muted" style={{ display: "block" }}>Four questions, just for you. No one else sees your answers.</span></span>
    </Link>
  );
}

export function WellbeingCheckinPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const asked = !!state.persona && wb.isAsked(state, me);
  const done = asked ? wb.myCheckins(state, me).find((c) => c.week === wb.weekOf(state).friday) : undefined;
  const [a, setA] = useState<Partial<wb.Answers>>(done ? { ...done } : {});
  if (!state.persona) return null;
  // No redirect: on a page load the role can catch up a moment after the first draw, and a redirect would lose the page.
  if (!asked) return <div className="page narrow stack" style={gap("12px")}><Back /><Head kicker="Just for you" title="Your weekly check-in" /><p className="panel flat muted">The weekly check-in is for the people who look after Elder.</p></div>;
  const complete = wb.QUESTIONS.every((q) => typeof a[q.key] === "number");
  const points = wb.trend(state, me);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Just for you" title="Your weekly check-in" />
      <p className="muted"><Lock size={14} aria-hidden="true" /> Only you see these answers. They aren't shared with Elder or anyone in the circle.</p>
      <form className="stack" style={gap("14px")} onSubmit={(e) => { e.preventDefault(); if (!complete) return; actions.saveWellbeingCheckin(a as wb.Answers); toast("Saved. Thank you for looking after yourself too."); }}>
        {wb.QUESTIONS.map((q) => (
          <fieldset key={q.key} className="panel wb-q">
            <legend><b>{q.label}</b></legend>
            <div className="wb-scale" role="radiogroup" aria-label={q.label}>
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className={`wb-pt ${a[q.key] === n ? "on" : ""}`}>
                  <input type="radio" name={q.key} value={n} checked={a[q.key] === n} onChange={() => setA({ ...a, [q.key]: n })} aria-label={`${n}${n === 1 ? `, ${q.low}` : n === 5 ? `, ${q.high}` : ""}`} />
                  <span aria-hidden="true">{n}</span>
                </label>
              ))}
            </div>
            <div className="row between tiny"><span>{q.low}</span><span>{q.high}</span></div>
          </fieldset>
        ))}
        <button className="btn lg" disabled={!complete}>{done ? "Update my answers" : "Save my answers"}</button>
      </form>
      <section className="panel stack" style={gap("8px")} aria-labelledby="wb-trend-h">
        <h2 id="wb-trend-h" className="ct-h">Your last 8 weeks</h2>
        <div className="wb-trend" role="img" aria-label={`Your weekly score: ${points.map((p) => (p.score === undefined ? "no answer" : `${p.score} out of 5`)).join(", ")}`}>
          {points.map((p) => (
            <span key={p.week} className={`wb-bar ${p.score !== undefined && p.score < wb.LOW ? "low" : ""}`} style={{ "--h": `${((p.score ?? 0) / 5) * 100}%` } as CSSProperties} title={`${fmtShortDay(p.week)}: ${p.score ?? "no answer"}`} />
          ))}
        </div>
        <p className="tiny" style={{ margin: 0 }}>Higher is better. Stress counts the other way round.</p>
      </section>
      {wb.respiteShows(state, me) && (
        <section className="panel wb-respite stack" style={gap("8px")} aria-labelledby="wb-resp-h">
          <h2 id="wb-resp-h" className="ct-h">It's been a heavy few weeks</h2>
          <p style={{ margin: 0 }}>Looking after someone is a lot. A short break can help, and these groups offer support for caregivers.</p>
          <ul className="ct-list">
            {wb.SUPPORT_LINKS.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer" className="link">{l.name}</a></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-388, CC-390: calendar feeds                                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

export function CalendarFeedPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [shown, setShown] = useState<string | null>(null);
  if (!state.persona) return null;
  if (!can(state, me, "read", "calendarFeed")) return <Navigate to={baseOf(state.persona)} replace />;
  const on = feeds.feedOn(state, me);
  const isElder = state.persona === "elder";
  const isGuardian = state.persona === "guardian";
  const activity = feeds.feedActivity(state, me, 10);
  const kinds = feeds.feedKinds(state);
  const link = shown ? `${window.location.origin}${window.location.pathname}#/app/calendar-feed/${shown}` : null;
  const turnOn = () => {
    const token = feeds.newFeedToken();
    actions.turnOnFeed(token);
    setShown(token);
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Your own calendar" title="Calendar feed" />
      <p className="muted">See Elder's appointments and visits in Google, Apple or Outlook Calendar. The feed looks {feeds.DAYS_AHEAD} days ahead and only holds what you're allowed to see.</p>
      <section className="panel stack" style={gap("10px")}>
        {on ? <p style={{ margin: 0 }}><Check size={16} aria-hidden="true" /> Your feed is on.</p> : <p style={{ margin: 0 }}>Your feed is off.</p>}
        {link && (
          <div className="stack" style={gap("6px")}>
            <label htmlFor="feed-link" className="small"><b>Your private link.</b> It's shown once. Add it to your calendar app as a subscription.</label>
            <div className="row" style={gap("6px")}>
              <input id="feed-link" className="input grow" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="btn secondary" onClick={() => { void navigator.clipboard?.writeText(link); toast("Link copied"); }}><Copy size={16} aria-hidden="true" /> Copy</button>
            </div>
            <p className="tiny" style={{ margin: 0 }}>Anyone with this link can read the feed. Turn it off to stop it working.</p>
          </div>
        )}
        <div className="row wrap" style={gap("8px")}>
          <button type="button" className="btn" onClick={() => { const wasOn = on; turnOn(); if (wasOn) toast(feeds.RESET_DONE); }}><CalendarPlus size={18} aria-hidden="true" /> {on ? feeds.RESET_LABEL : "Turn on my feed"}</button>
          {on && <button type="button" className="btn plain" onClick={() => { actions.turnOffFeed(); setShown(null); toast("Feed turned off. The old link no longer works."); }}>Turn off</button>}
        </div>
        {on && !link && <p className="tiny" style={{ margin: 0 }}>Lost the link, or shared it by mistake? Reset it. The old one stops working at once.</p>}
      </section>
      {/* Sprint 52, CC-389: when links were made, reset or stopped. Never the link itself. */}
      {activity.length > 0 && (
        <section className="panel flat stack" style={gap("6px")} aria-labelledby="feed-log-h">
          <h2 id="feed-log-h" className="ct-h">{isGuardian ? "Feed activity in the circle" : "Your feed activity"}</h2>
          <ul className="ct-list">
            {activity.map((e) => (
              <li key={e.id} className="small">{fmtShortDay(e.at)} at {fmtTime(e.at)}: {e.memberId === me ? "You" : nameOf(state, e.memberId)} {feeds.FEED_WHAT[e.what]}{e.by !== e.memberId ? ` (by ${nameOf(state, e.by)})` : ""}</li>
            ))}
          </ul>
        </section>
      )}
      {isElder ? (
        <section className="panel stack" style={gap("8px")} aria-labelledby="feed-kinds-h">
          <h2 id="feed-kinds-h" className="ct-h">What goes in your circle's feeds</h2>
          {feeds.KINDS.map((k) => (
            <div key={k.key} className="row between">
              <span>{k.label}</span>
              <Toggle label={`${k.label} in calendar feeds`} checked={kinds.includes(k.key)} onChange={(v) => { actions.setFeedKind(k.key as FeedKind, v); toast(v ? `${k.label} are in the feeds` : `${k.label} are out of the feeds`); }} />
            </div>
          ))}
          <p className="tiny" style={{ margin: 0 }}>Turn them all off to pause every feed.</p>
        </section>
      ) : kinds.length === 0 ? <p className="panel flat muted">{feeds.PAUSED}</p> : null}
    </div>
  );
}

/** /app/calendar-feed/:token. The feed itself. In this demo it reads this browser's data; the real feed is served. */
export function FeedViewPage() {
  const { state } = useStore();
  const { token = "" } = useParams();
  const owner = feeds.ownerOf(state, token);
  if (!owner) return (
    <main className="page narrow stack" style={gap("12px")}>
      <h1>Calendar feed</h1>
      <p>This link doesn't work. It may have been turned off.</p>
      <p className="muted small">Each person in the circle makes their own link under Calendar feed. A new link replaces the old one.</p>
      <Link to="/app" className="btn secondary">Open Circle Care</Link>
    </main>
  );
  const ics = feeds.toIcs(feeds.feedEvents(state, owner), clock(state));
  return (
    <main className="page narrow stack" style={gap("12px")}>
      <h1>Calendar feed</h1>
      <p className="muted small">Your calendar app reads this link. In this demo it's built from this browser's data.</p>
      <button type="button" className="btn" onClick={() => download("circle-care.ics", ics, "text/calendar")}><Download size={18} aria-hidden="true" /> Download .ics</button>
      <pre className="feed-pre" aria-label="Feed contents" tabIndex={0}>{ics}</pre>
    </main>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-411, CC-441 (demo): my time zone and when updates arrive                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

export function MyTimeAndUpdates() {
  const { state, actions } = useStore();
  const toast = useToast();
  const p = state.persona;
  const me = member(state, p ? meId(p) : null);
  const [zone, setZone] = useState(me?.timeZone ?? "");
  const zones = useMemo(() => allZones(), []);
  if (!p || !me) return null;
  const device = browserZone();
  const saved = me.timeZone;
  const cadence = digest.cadenceOf(state, p);
  const waiting = digest.waitingFor(state, p).length;
  return (
    <>
      <section className="panel stack" style={gap("10px")} aria-labelledby="tz-h">
        <h2 id="tz-h" className="ct-h"><MotionIcon icon={CalendarClock} size={20} color="var(--blue)" /> My time zone</h2>
        <p className="small muted" style={{ margin: 0 }}>{saved ? `Times show in ${zoneLabel(saved)}.` : `Not set. Times show in the circle's time, ${zoneLabel(CIRCLE_DEFAULT_ZONE)}.`}</p>
        {device && device !== saved && (
          <p className="tz-suggest small" role="status">Your device says {zoneLabel(device)}.{" "}
            <button type="button" className="btn sm secondary" onClick={() => { actions.setMyTimeZone(device); setZone(device); toast("Time zone saved"); }}>Keep it</button>{" "}
            <button type="button" className="btn sm plain" onClick={() => document.getElementById("tz-pick")?.focus()}>Choose another</button>
          </p>
        )}
        <form className="row wrap" style={gap("8px")} onSubmit={(e) => { e.preventDefault(); if (!zone) return; actions.setMyTimeZone(zone); toast("Time zone saved"); }}>
          <label className="field grow"><span>Time zone</span>
            <select id="tz-pick" className="input" value={zone} onChange={(e) => setZone(e.target.value)}>
              <option value="">Pick a time zone</option>
              {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
            </select>
          </label>
          <button className="btn" disabled={!zone || zone === saved}>Save time zone</button>
        </form>
      </section>
      <section className="panel stack" style={gap("8px")} aria-labelledby="cad-h">
        <h2 id="cad-h" className="ct-h"><MotionIcon icon={Clock} size={20} color="var(--care)" /> When updates arrive</h2>
        <div role="radiogroup" aria-labelledby="cad-h" className="stack" style={gap("6px")}>
          {digest.CADENCES.map((c) => (
            <label key={c.key} className={`cad-opt ${cadence === c.key ? "on" : ""}`}>
              <input type="radio" name="cadence" checked={cadence === c.key} onChange={() => { actions.setUpdatesCadence(c.key as UpdatesCadence); toast(`Updates: ${c.label}`); }} />
              <span><b>{c.label}</b><span className="tiny" style={{ display: "block" }}>{c.hint}</span></span>
            </label>
          ))}
        </div>
        <p className="tiny" style={{ margin: 0 }}>Urgent alerts, like SOS and missed doses, always come right away.</p>
        {cadence !== "now" && <p className="small muted" style={{ margin: 0 }}>{waiting ? `${waiting} update${waiting === 1 ? "" : "s"} waiting. ` : ""}Next batch {digest.nextSlotLabel(state, me.id, cadence)}.</p>}
      </section>
    </>
  );
}

/** /app/{caregiver,family}/my-settings: the two settings above, for the people without a Settings page. */
export function MySettingsPage() {
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Just for you" title="My settings" />
      <MyTimeAndUpdates />
      <DisplaySection />
      <ReachMePanel />
      {/* Sprint 53: preferred name (CC-511) and keyboard shortcuts (CC-435). */}
      <S53Settings />
      {/* Sprint 58, CC-548: whether they may be suggested when Guardian adds a task. */}
      <IncludeMeToggle />
      {/* Sprint 62, CC-578: whether to ask about a reminder after adding something. */}
      <AskRemindersToggle />
      <LeaveCircleSection />
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-118: the doctor visit report                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

export function DoctorReportPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const { apptId = "" } = useParams();
  const me = meId(state.persona);
  const [to, setTo] = useState<ReportRecipient>("print");
  if (state.persona !== "guardian") return null;
  const r = report.buildReport(state, me, apptId);
  if (!r) return <Navigate to="/app/guardian/calendar" replace />;
  const not = <p className="muted small" style={{ margin: 0 }}>{report.NOT_SHARED}</p>;
  return (
    <div className="page narrow stack dr-page" style={gap("14px")}>
      <div className="no-print"><Back /></div>
      <header className="dr-head">
        <p className="page-kicker">Visit summary</p>
        <h1>{r.appt.title}</h1>
        <p className="small" style={{ margin: 0 }}>{r.appt.provider} · {fmtShortDay(r.appt.date)} at {fmtTime(r.appt.time)} · prepared {fmtShortDay(r.preparedAt)} by {r.preparedBy}</p>
      </header>
      <section className="dr-sec" aria-labelledby="dr-meds"><h2 id="dr-meds">Current medicines</h2>
        {r.meds.shared ? <table className="dr-table"><thead><tr><th>Medicine</th><th>Dose</th><th>When</th></tr></thead><tbody>{r.meds.value!.map((m) => <tr key={m.name}><td>{m.name} {m.strength}</td><td>{m.dose}</td><td>{m.times}</td></tr>)}</tbody></table> : not}
      </section>
      <section className="dr-sec" aria-labelledby="dr-ch"><h2 id="dr-ch">Changes in the last 90 days</h2>
        {r.changes.shared ? (r.changes.value!.length ? <ul>{r.changes.value!.map((c) => <li key={c.date + c.name}>{fmtShortDay(c.date)}: {c.line}</li>)}</ul> : <p className="small" style={{ margin: 0 }}>None recorded.</p>) : not}
      </section>
      <section className="dr-sec" aria-labelledby="dr-doses"><h2 id="dr-doses">Doses on time, last 30 days</h2>
        {r.doses.shared ? <p style={{ margin: 0 }}>{r.doses.value!.pct === null ? "No doses logged." : `${r.doses.value!.onTime} of ${r.doses.value!.total} (${r.doses.value!.pct}%) within ${report.ON_TIME_MIN} minutes.`}</p> : not}
      </section>
      <section className="dr-sec" aria-labelledby="dr-v"><h2 id="dr-v">Health readings, last 30 days</h2>
        {r.vitals.shared ? <p style={{ margin: 0 }}>Heart rate {r.vitals.value!.hr[0]}–{r.vitals.value!.hr[1]}, oxygen {r.vitals.value!.spo2[0]}–{r.vitals.value!.spo2[1]}%.{r.vitals.value!.unusual.length ? ` Unusual: ${r.vitals.value!.unusual.join("; ")}.` : ""}</p> : not}
      </section>
      <section className="dr-sec" aria-labelledby="dr-w"><h2 id="dr-w">Weight</h2>
        {r.weight.shared ? <p style={{ margin: 0 }}>{r.weight.value!.first} to {r.weight.value!.last} ({r.weight.value!.change > 0 ? "+" : ""}{r.weight.value!.change}) between {fmtShortDay(r.weight.value!.from)} and {fmtShortDay(r.weight.value!.to)}.</p> : not}
      </section>
      <section className="dr-sec" aria-labelledby="dr-n"><h2 id="dr-n">Notes for the doctor</h2>
        {r.notes.shared ? (r.notes.value!.length ? <ul>{r.notes.value!.map((n) => <li key={n.at}>{fmtShortDay(n.at)}: {n.text}</li>)}</ul> : <p className="small" style={{ margin: 0 }}>None.</p>) : not}
      </section>
      <p className="tiny dr-foot">{report.FOOTER}</p>
      <div className="panel flat stack no-print" style={gap("8px")}>
        <label className="field"><span>Who it's for</span>
          <select className="input" value={to} onChange={(e) => setTo(e.target.value as ReportRecipient)}>
            {report.RECIPIENTS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
        </label>
        <button type="button" className="btn lg" onClick={() => { actions.recordVisitReport(apptId, to); toast("Opening print"); window.print?.(); }}><Printer size={18} aria-hidden="true" /> Print or save as PDF</button>
        <p className="tiny" style={{ margin: 0 }}>Sections Elder hasn't shared say "{report.NOT_SHARED}". Printing is written to the privacy log.</p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-431, CC-432, CC-441: signed-in devices and time zone on My account (server)                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

interface DeviceView { id: string; browser: string; device: "phone" | "tablet" | "computer"; signedInAt: string; lastActiveAt: string; current: boolean }
const DEVICE_ICON = { phone: Smartphone, tablet: Tablet, computer: Laptop } as const;
const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function SignedInDevices({ onSignedOutHere }: { onSignedOutHere: () => void }) {
  const toast = useToast();
  const [list, setList] = useState<DeviceView[] | null>(null);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState<DeviceView | null>(null);
  const load = () => api<{ devices: DeviceView[] }>("/api/me/sessions").then((r) => { setList(r.devices); setError(""); }, (e) => setError(errText(e, "We couldn't load your devices.")));
  useEffect(() => { void load(); }, []);
  const signOut = async (d: DeviceView) => {
    setAsking(null);
    try {
      await api(`/api/me/sessions/${d.id}/sign-out`, { method: "POST", body: {} });
      if (d.current) { onSignedOutHere(); return; }
      toast(`Signed out the ${DEVICE_LABEL[d.device].toLowerCase()}`);
      void load();
    } catch (e) { setError(errText(e, "We couldn't sign that device out.")); void load(); }
  };
  return (
    <section className="panel" aria-labelledby="dev-h">
      <h2 id="dev-h" className="t-sm"><MonitorSmartphone size={18} aria-hidden="true" /> Signed-in devices</h2>
      {error && <p role="alert" className="small ct-problem">{error}</p>}
      {!list && !error && <p className="muted small" role="status">Loading…</p>}
      {list && (
        <ul className="ct-list">
          {list.map((d) => {
            const I = DEVICE_ICON[d.device];
            return (
              <li key={d.id}>
                <I size={20} aria-hidden="true" />
                <span className="grow"><b>{d.browser} on a {DEVICE_LABEL[d.device].toLowerCase()}</b>{d.current && <span className="badge green" style={{ marginLeft: 6 }}>This device</span>}
                  <span className="small muted" style={{ display: "block" }}>Signed in {new Date(d.signedInAt).toLocaleString()} · last active {new Date(d.lastActiveAt).toLocaleString()}</span></span>
                <button type="button" className="btn sm plain" onClick={() => setAsking(d)} aria-label={`Sign out ${d.current ? "this device" : `${d.browser} on a ${DEVICE_LABEL[d.device].toLowerCase()}`}`}>{d.current ? "Sign out this device" : "Sign out"}</button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="tiny">We don't keep your location or IP address here.</p>
      {asking && (
        <Sheet title={asking.current ? "Sign out this device?" : "Sign out that device?"} onClose={() => setAsking(null)}>
          <div className="stack" style={gap("12px")}>
            <p style={{ margin: 0 }}>{asking.current ? "You'll be signed out here right away." : `${asking.browser} on the ${DEVICE_LABEL[asking.device].toLowerCase()} will be signed out right away.`}</p>
            <button type="button" className="btn danger lg" onClick={() => void signOut(asking)}>Sign out</button>
            <button type="button" className="btn plain" onClick={() => setAsking(null)}>Cancel</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

export function AccountTimeZone() {
  const toast = useToast();
  const [zone, setZone] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState("");
  const zones = useMemo(() => allZones(), []);
  useEffect(() => { api<{ timeZone: string | null }>("/api/me/time-zone").then((r) => { setSaved(r.timeZone); setZone(r.timeZone ?? browserZone() ?? ""); }, () => undefined); }, []);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await api<{ timeZone: string }>("/api/me/time-zone", { method: "PUT", body: { timeZone: zone } });
      setSaved(r.timeZone); setError(""); toast("Time zone saved");
    } catch (err) { setError(errText(err, "We couldn't save that time zone.")); }
  };
  return (
    <section className="panel" aria-labelledby="atz-h">
      <h2 id="atz-h" className="t-sm"><CalendarClock size={18} aria-hidden="true" /> Time zone</h2>
      <p className="small muted">{saved ? `Saved: ${zoneLabel(saved)}.` : "Not saved yet. We'll use your device's time zone until you save one."}</p>
      <form className="row wrap" style={gap("8px")} onSubmit={save}>
        <label className="field grow"><span>Time zone</span>
          <select className="input" value={zone} onChange={(e) => setZone(e.target.value)} aria-describedby={error ? "atz-err" : undefined}>
            <option value="">Pick a time zone</option>
            {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
          </select>
        </label>
        <button className="btn" disabled={!zone || zone === saved}>Save time zone</button>
      </form>
      {error && <p id="atz-err" role="alert" className="small ct-problem">{error}</p>}
    </section>
  );
}
