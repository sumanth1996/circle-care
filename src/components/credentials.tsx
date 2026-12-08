import { useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CalendarPlus, CircleAlert, Clock3, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf, todayOf } from "../data/selectors";
import {
  CREDENTIAL_NAMES, PAGE_TITLE, SOON_DAYS, credentialProblem, credentialsFor, expiredFor, missingFor, paidCaregivers, shiftBlock,
  showsCredentials, soonFor, statusLabel, statusOf,
} from "../data/credentials";
import { fromToday, isDay, shortDate, type ExpiryStatus } from "../data/expiry";
import type { Credential, CredentialName, Member, State } from "../data/types";
import { ymd } from "../lib/time";
import { Avatar, EmptyState, IconTile, Sheet, useToast } from "./ui";
import "./sprint41-guardian.css";

// Sprint 41: Caregiver credentials (CC-171). Guardian's page: one card per paid caregiver with their HCA registration,
// CPR, TB screening and training hours, each with its expiry date and Current, Expires soon or Expired. Only a name and
// a date are entered: no upload, no number, no result. An expired credential is shown on the card with the line that
// says it keeps that caregiver off new shifts.

const BADGE: Record<ExpiryStatus, string> = { current: "green", soon: "yellow", expired: "red" };

/** A small calendar page: the month over the day, tinted by status. The words beside it carry the date for everyone. */
export function DateLeaf({ day, tone }: { day?: string; tone: ExpiryStatus | "none" }) {
  if (!day) return <span className="date-leaf none" aria-hidden="true"><span className="leaf-m">No</span><span className="leaf-d">–</span></span>;
  const d = new Date(`${day}T12:00:00`);
  return (
    <span className={`date-leaf ${tone}`} aria-hidden="true">
      <span className="leaf-m">{d.toLocaleDateString("en-US", { month: "short" })}</span>
      <span className="leaf-d">{d.getDate()}</span>
    </span>
  );
}

/** "Expires Dec 21, in 14 days" or "Expired Dec 4, 3 days ago". */
function dateLine(s: State, c: Credential) {
  const today = todayOf(s);
  return `${statusOf(s, c) === "expired" ? "Expired" : "Expires"} ${shortDate(c.expiresOn, today)}, ${fromToday(today, c.expiresOn)}`;
}

/** "Entered by you, Oct 23" or "Renewed by you, Dec 1". */
function whoLine(s: State, c: Credential, me: string) {
  const by = c.renewedBy ?? c.by;
  const at = c.renewedAt ?? c.at;
  return `${c.renewedBy ? "Renewed" : "Entered"} by ${by === me ? "you" : nameOf(s, by)}, ${shortDate(ymd(new Date(at)), todayOf(s))}`;
}

type Editing = { kind: "add"; m: Member; name: CredentialName } | { kind: "renew"; m: Member; c: Credential };

/** Add a credential's date, or renew one with its new date. Only the name and the date: nothing else is asked. */
function CredentialSheet({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [name, setName] = useState<CredentialName>(editing.kind === "add" ? editing.name : editing.c.name);
  const [day, setDay] = useState("");
  const [err, setErr] = useState("");
  const [removing, setRemoving] = useState(false);
  const who = editing.m.short;
  const names = editing.kind === "add" ? missingFor(state, editing.m.id) : [editing.c.name];
  const save = () => {
    if (editing.kind === "add") {
      const problem = credentialProblem(state, editing.m.id, name, day);
      if (problem) { setErr(problem); return; }
      actions.addCredential(editing.m.id, name, day);
      toast(`${name} date saved`);
    } else {
      if (!isDay(day)) { setErr("Pick the new date it expires."); return; }
      if (day === editing.c.expiresOn) { setErr("That's the date it has now. Pick the new one."); return; }
      actions.renewCredential(editing.c.id, day);
      toast(`New ${name} date saved`);
    }
    onClose();
  };
  return (
    <Sheet title={editing.kind === "add" ? `Add a date for ${who}` : `Renew ${who}'s ${editing.c.name}`} onClose={onClose}>
      <form className="cred-form" aria-label={editing.kind === "add" ? "Add a credential" : "Renew a credential"} onSubmit={(e) => { e.preventDefault(); save(); }}>
        {editing.kind === "renew" && <p className="small" style={{ margin: 0 }}>It's {statusOf(state, editing.c) === "expired" ? "expired since" : "on file until"} {shortDate(editing.c.expiresOn, todayOf(state))}. Enter the date the renewed one expires.</p>}
        {editing.kind === "add" && (
          <label className="field"><span>Credential</span>
            <select className="input" value={name} onChange={(e) => { setName(e.target.value as CredentialName); setErr(""); }}>
              {names.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        <label className="field"><span>{editing.kind === "add" ? "Expires on" : "New expiry date"}</span>
          <input className="input" type="date" value={day} aria-describedby="cred-hint" onChange={(e) => { setDay(e.target.value); setErr(""); }} />
        </label>
        <p className="hint" id="cred-hint" style={{ margin: 0 }}>Only the name and the date are kept. Don't add a document, a number or a result.</p>
        {err && <p className="small cred-error" role="alert">{err}</p>}
        <button className="btn lg block" type="submit" disabled={!day}><CalendarPlus size={18} aria-hidden="true" /> Save date</button>
        {editing.kind === "renew" && (removing ? (
          <div className="stack" style={{ "--gap": "8px" } as CSSProperties}>
            <p className="small" style={{ margin: 0 }}>Take {who}'s {editing.c.name} off the list? Its reminders stop.</p>
            <button type="button" className="btn block danger-soft" onClick={() => { actions.removeCredential(editing.c.id); toast("Taken off the list"); onClose(); }}><Trash2 size={18} aria-hidden="true" /> Take it off</button>
            <button type="button" className="btn block plain" onClick={() => setRemoving(false)}>Keep it</button>
          </div>
        ) : (
          <button type="button" className="btn block plain" onClick={() => setRemoving(true)}>Entered by mistake?</button>
        ))}
      </form>
    </Sheet>
  );
}

/** One paid caregiver's card. An expired credential gives the card a red edge and the line about new shifts. */
function CaregiverCard({ m, onEdit }: { m: Member; onEdit: (e: Editing) => void }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const list = credentialsFor(state, m.id);
  const expired = expiredFor(state, m.id);
  const soon = soonFor(state, m.id);
  const block = shiftBlock(state, m.id);
  const tile = expired.length ? { icon: CircleAlert, color: "var(--red)" } : soon.length ? { icon: Clock3, color: "#ff9f0a" } : { icon: ShieldCheck, color: "var(--green)" };
  const summary = expired.length ? `${expired.length} expired` : soon.length ? `${soon.length} ${soon.length === 1 ? "expires" : "expire"} soon` : list.length === CREDENTIAL_NAMES.length ? "All current" : `${CREDENTIAL_NAMES.length - list.length} to add`;
  const tone = expired.length ? "red" : soon.length ? "yellow" : list.length === CREDENTIAL_NAMES.length ? "green" : "";
  const headId = `cred-${m.id}`;
  return (
    <article className={`panel cred-card ${expired.length ? "has-expired" : ""}`} aria-labelledby={headId} data-member={m.id}>
      <div className="cred-head">
        <Avatar m={m} size={44} />
        <div className="grow">
          <h2 className="t-sm" id={headId}>{m.name}</h2>
          <span className="list-sub">{m.relation}{m.status === "pending" ? ", not joined yet" : ""}</span>
        </div>
        <span className={`badge ${tone}`}>{summary}</span>
        <IconTile icon={tile.icon} color={tile.color} size={40} />
      </div>
      {block && <p className="small cred-block" role="note"><CircleAlert size={16} aria-hidden="true" /> {block}</p>}
      <ul className="cred-rows" aria-label={`${m.short}'s credentials`}>
        {CREDENTIAL_NAMES.map((name) => {
          const c = list.find((x) => x.name === name);
          const st = c ? statusOf(state, c) : null;
          return (
            <li key={name} className={`cred-row ${st ?? "none"}`}>
              <DateLeaf day={c?.expiresOn} tone={st ?? "none"} />
              <span className="grow">
                <span className="list-title" style={{ display: "block" }}>{name}</span>
                <span className="list-sub" style={{ display: "block" }}>{c ? dateLine(state, c) : "No date yet"}</span>
                {c && <span className="tiny" style={{ display: "block" }}>{whoLine(state, c, me)}</span>}
              </span>
              {c && st && <span className={`badge ${BADGE[st]}`}>{statusLabel(state, c)}</span>}
              {c ? (
                <button className={`btn ${st === "current" ? "plain" : "secondary"}`} onClick={() => onEdit({ kind: "renew", m, c })} aria-label={`Renew ${m.short}'s ${name}`}><RotateCcw size={18} aria-hidden="true" /> Renew</button>
              ) : (
                <button className="btn plain" onClick={() => onEdit({ kind: "add", m, name })} aria-label={`Add a date for ${m.short}'s ${name}`}><CalendarPlus size={18} aria-hidden="true" /> Add date</button>
              )}
            </li>
          );
        })}
      </ul>
    </article>
  );
}

/** CC-171: Guardian's caregiver credentials. Nobody else can open it. */
export function CredentialsPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const [editing, setEditing] = useState<Editing | null>(null);
  const me = meId(state.persona);
  if (!showsCredentials(state, me)) {
    return <div className="page narrow stack"><p className="muted">Only Guardian sees caregiver credentials.</p></div>;
  }
  const people = paidCaregivers(state);
  const expired = people.reduce((n, m) => n + expiredFor(state, m.id).length, 0);
  const soon = people.reduce((n, m) => n + soonFor(state, m.id).length, 0);
  const status = expired
    ? `${expired} expired. Whoever it belongs to can't be added to new shifts until it's renewed.`
    : soon ? `${soon} ${soon === 1 ? "expires" : "expire"} in the next ${SOON_DAYS} days.` : "Nothing expires in the next 30 days.";
  return (
    <div className="page narrow stack cred-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back cred-back" onClick={() => nav("/app/guardian/circle")}><ArrowLeft aria-hidden="true" /> Care circle</button>
      <div className="page-head"><div><p className="page-kicker">Paid caregivers</p><h1>{PAGE_TITLE}</h1></div></div>
      {people.length > 0 && <p className="muted small" role="status" style={{ margin: 0 }}>{status}</p>}
      {people.length === 0 && <EmptyState icon={ShieldCheck} text="Paid caregivers you invite to the circle show here, with their credentials." to="/app/guardian/circle" action="Go to Care circle" />}
      {people.map((m) => <CaregiverCard key={m.id} m={m} onEdit={setEditing} />)}
      <p className="tiny cred-note">Only you see this page. Each credential keeps its name, the date it expires and who entered it: no documents, numbers or results. {SOON_DAYS} days before a date, you and that caregiver each get one reminder.</p>
      {editing && <CredentialSheet editing={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** CC-171: the line on a paid caregiver's row in Care circle. Expired shows first, in red. */
export function CredentialLine({ m }: { m: Member }) {
  const { state } = useStore();
  if (m.role !== "pro" || !showsCredentials(state, meId(state.persona))) return null;
  const expired = expiredFor(state, m.id);
  const soon = soonFor(state, m.id);
  const today = todayOf(state);
  const tone = expired.length ? "expired" : soon.length ? "soon" : "";
  const text = expired.length
    ? `${expired.map((c) => c.name).join(", ")} expired ${shortDate(expired[0].expiresOn, today)}`
    : soon.length ? `${soon[0].name} expires ${shortDate(soon[0].expiresOn, today)}` : credentialsFor(state, m.id).length ? "Credentials current" : "Add credentials";
  const Icon = expired.length ? CircleAlert : soon.length ? Clock3 : ShieldCheck;
  return (
    <Link className={`small cred-line ${tone}`} to="/app/guardian/credentials">
      <Icon size={15} aria-hidden="true" /> {text}
    </Link>
  );
}
