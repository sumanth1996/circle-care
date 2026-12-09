import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { CalendarClock, CalendarPlus, RotateCcw, Trash2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId, todayOf } from "../data/selectors";
import {
  NAME_HINT, NAME_MAX, SECTION_TITLE, THRESHOLDS, dateProblem, nameProblem, renewalLabel, renewalLine, renewalStatus,
  showsRenewals, sortedRenewals,
} from "../data/docRenewals";
import { shortDate, type ExpiryStatus } from "../data/expiry";
import type { DocRenewal } from "../data/types";
import { MotionIcon, Sheet, useToast } from "./ui";
import { DateLeaf } from "./credentials";
import "./sprint41-guardian.css";

// Sprint 41: Renewal reminders for documents (CC-157). Shown inside Guardian's Documents list (Notes & documents).
// A document is added by its name and renewal date only: no upload, no photo, no number field. Renewed takes a new
// date, which stops the old reminders and starts new ones. Only Guardian sees this; nothing in the app shares it yet.
// Every button is at least 44px high, each field has a visible label, and the rows wrap at 200% text.

const BADGE: Record<ExpiryStatus, string> = { current: "green", soon: "yellow", expired: "red" };

/** CC-157 criterion 3: Renewed, with the new date. */
function RenewedSheet({ r, onClose }: { r: DocRenewal; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [day, setDay] = useState("");
  const [err, setErr] = useState("");
  const save = () => {
    const problem = dateProblem(state, day) ?? (day <= r.renewOn ? `Pick a date after ${shortDate(r.renewOn, todayOf(state))}.` : null);
    if (problem) { setErr(problem); return; }
    actions.renewDoc(r.id, day);
    toast(`${r.name}: new date saved`);
    onClose();
  };
  return (
    <Sheet title={`Renewed ${r.name}`} onClose={onClose}>
      <form className="cred-form" aria-label={`Renewed ${r.name}`} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field"><span>Next renewal date</span>
          <input className="input" type="date" value={day} min={r.renewOn} aria-describedby="rn-renew-hint" onChange={(e) => { setDay(e.target.value); setErr(""); }} />
        </label>
        <p className="hint" id="rn-renew-hint" style={{ margin: 0 }}>The reminders for {shortDate(r.renewOn, todayOf(state))} stop. New ones come {THRESHOLDS.join(", ").replace(/, (\d+)$/, " and $1")} days before the new date.</p>
        {err && <p className="small rn-error" role="alert">{err}</p>}
        <button className="btn lg block" type="submit" disabled={!day}><CalendarPlus size={18} aria-hidden="true" /> Save new date</button>
      </form>
    </Sheet>
  );
}

/** CC-157: Guardian's renewal dates. Renders nothing for anyone else. */
export function DocRenewals() {
  const { state, actions } = useStore();
  const toast = useToast();
  const location = useLocation();
  const box = useRef<HTMLElement>(null);
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [err, setErr] = useState("");
  const [renewing, setRenewing] = useState<DocRenewal | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const me = meId(state.persona);
  const shows = showsRenewals(state, me);
  // A reminder opens Notes & documents at #renewals: bring the list into view.
  useEffect(() => { if (shows && location.hash === "#renewals") box.current?.scrollIntoView({ block: "start" }); }, [shows, location.hash]);
  if (!shows) return null;
  const list = sortedRenewals(state);
  const today = todayOf(state);
  const add = () => {
    const problem = nameProblem(state, name) ?? dateProblem(state, day);
    if (problem) { setErr(problem); return; }
    actions.addDocRenewal(name, day);
    toast(`${name.trim()} added`);
    setName(""); setDay(""); setErr("");
  };
  return (
    <section ref={box} id="renewals" className="panel rn-panel" aria-labelledby="rn-h">
      <h3 id="rn-h" className="t-sm"><MotionIcon icon={CalendarClock} size={20} color="var(--warn-ink)" /> {SECTION_TITLE}</h3>
      <p className="small muted" style={{ margin: 0 }}>Only you see this list. You get a calm reminder 60, 30 and 7 days before each date, and it shows on your Calendar.</p>
      {list.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>No renewal dates yet. Add one below.</p>
      ) : (
        <ul className="rn-rows" aria-label={SECTION_TITLE}>
          {list.map((r) => {
            const st = renewalStatus(state, r);
            return (
              <li key={r.id} className={`rn-row ${st}`}>
                <DateLeaf day={r.renewOn} tone={st} />
                <span className="grow">
                  <span className="list-title" style={{ display: "block" }}>{r.name}</span>
                  <span className="list-sub">{renewalLine(state, r)}</span>
                </span>
                <span className={`badge ${BADGE[st]}`}>{renewalLabel(state, r)}</span>
                {removing === r.id ? (
                  <span className="rn-actions" role="group" aria-label={`Remove ${r.name}?`}>
                    <button className="btn danger-soft" onClick={() => { actions.removeDocRenewal(r.id); setRemoving(null); toast("Taken off the list"); }}>Remove</button>
                    <button className="btn plain" onClick={() => setRemoving(null)}>Keep</button>
                  </span>
                ) : (
                  <span className="rn-actions">
                    <button className="btn secondary" onClick={() => setRenewing(r)} aria-label={`Renewed ${r.name}`}><RotateCcw size={18} aria-hidden="true" /> Renewed</button>
                    <button className="btn plain rn-remove" onClick={() => setRemoving(r.id)} aria-label={`Remove ${r.name}`}><Trash2 size={18} aria-hidden="true" /></button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <form className="rn-form" aria-label="Add a renewal date" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label className="field"><span>Document name</span>
          <input className="input" value={name} maxLength={NAME_MAX} autoComplete="off" placeholder="Elder's photo ID" aria-describedby="rn-name-hint" onChange={(e) => { setName(e.target.value); setErr(""); }} />
        </label>
        <label className="field"><span>Renewal date</span>
          <input className="input" type="date" value={day} min={today} onChange={(e) => { setDay(e.target.value); setErr(""); }} />
        </label>
        <p className="hint rn-wide" id="rn-name-hint" style={{ margin: 0 }}>{NAME_HINT} Up to {NAME_MAX} characters.</p>
        {err && <p className="small rn-error rn-wide" role="alert">{err}</p>}
        <button className="btn rn-wide" type="submit" disabled={!name.trim() || !day}><CalendarPlus size={18} aria-hidden="true" /> Add renewal date</button>
      </form>
      {renewing && <RenewedSheet r={renewing} onClose={() => setRenewing(null)} />}
    </section>
  );
}
