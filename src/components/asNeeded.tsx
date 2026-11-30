// Sprint 26 part 2 screens: as-needed medicines with their label limits (CC-241), recording a dose with label
// warnings (CC-242), one medicine's dose history (CC-245) and "Ask at the next visit" (CC-247).
// Label and warning wording is a proof-of-concept draft, marked with POC_NOTE until a pharmacist reviews it.

import { useState, type CSSProperties } from "react";
import { AlertTriangle, History, Pill, ListChecks, Info } from "lucide-react";
import { useStore } from "../data/store";
import { can } from "../data/policy";
import { clock, nameOf, todayOf, yesterdayOf } from "../data/selectors";
import { GUARDIAN } from "../data/demo";
import {
  POC_NOTE, NO_LIMITS, ONLY_OWNERS, labelLine, copiedLine, hasLimits, canEditLimits, lastGivenLine, checkPrn,
  tooSoonDetail, overMaxDetail, historyFor, historyText, canSeeHistory, nextVisit, warningWords, HISTORY_DAYS,
  isPrn, waitingFor,
} from "../data/asNeeded";
import { DEMO_LABEL } from "../data/saferDoses";
import { askedByLine } from "../data/training";
import type { Medication } from "../data/types";
import { PillArt, Sheet, useSpeech, useToast } from "./ui";
import { fmtShortDay, fmtTime } from "../lib/time";

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

/** CC-241: the label limits, who copied them, and when it was last given. Used on every as-needed card. */
export function PrnLabel({ med }: { med: Medication }) {
  const { state, me } = useStore();
  return (
    <div className="stack prn-label" style={gap("4px")}>
      <p className="small"><span className="badge blue">As needed</span> {hasLimits(med) ? labelLine(med) : NO_LIMITS}</p>
      {hasLimits(med) && <p className="tiny muted">{copiedLine(state, med)}</p>}
      <p className="small prn-last">{lastGivenLine(state, med.id)}</p>
      {!canEditLimits(state, me) && <p className="tiny muted">{ONLY_OWNERS}</p>}
      <p className="tiny muted prn-poc"><Info size={12} aria-hidden="true" /> {med.prn?.demo ? `${DEMO_LABEL}. ` : ""}{POC_NOTE}</p>
    </div>
  );
}

/** A card for one as-needed medicine, with Record dose for anyone who can record doses. */
export function PrnCard({ med }: { med: Medication }) {
  const { state, me } = useStore();
  const [rec, setRec] = useState(false);
  const [hist, setHist] = useState(false);
  return (
    <article className="list-row prn-card" style={{ alignItems: "flex-start" }} aria-label={`${med.name}, as needed`}>
      <PillArt med={med} size={44} />
      <div className="grow stack" style={gap("6px")}>
        <span className="list-title">{med.name} {med.strength}</span>
        <span className="list-sub">{med.dose} · {med.instructions}</span>
        <PrnLabel med={med} />
        <span className="row wrap" style={gap("6px")}>
          {can(state, me, "write", "doses") && <button className="btn sm" onClick={() => setRec(true)} aria-label={`Record dose: ${med.name}`}><Pill size={15} /> Record dose</button>}
          {canSeeHistory(state, me) && <button className="btn sm ghost" onClick={() => setHist(true)} aria-label={`History: ${med.name}`}><History size={15} /> History</button>}
        </span>
      </div>
      {rec && <RecordPrnSheet med={med} onClose={() => setRec(false)} />}
      {hist && <MedHistorySheet medId={med.id} onClose={() => setHist(false)} />}
    </article>
  );
}

/** As-needed medicines, for Guardian, Family member and Caregiver on shift. */
export function PrnList() {
  const { state } = useStore();
  const meds = state.meds.filter((m) => isPrn(m) && !m.stopped && !m.paused);
  if (!meds.length) return null;
  return (
    <section className="stack" style={gap("10px")} aria-label="As-needed medicines">
      <h2 className="section-title">As needed</h2>
      <div className="list">{meds.map((m) => <PrnCard key={m.id} med={m} />)}</div>
    </section>
  );
}

/**
 * CC-242: "Record dose". It shows when it was last given and who gave it. Too soon or over the 24-hour maximum,
 * it warns first ("Record anyway" or "Go back"); it never blocks, and Guardian is told.
 */
export function RecordPrnSheet({ med, onClose, elder = false }: { med: Medication; onClose: () => void; elder?: boolean }) {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const { speak } = useSpeech();
  const c = checkPrn(state, med.id);
  const warn = c.tooSoon || c.overMax;
  const title = c.tooSoon ? "Sooner than the label says" : c.overMax ? "More than the label says" : `Record ${med.name}`;
  const save = () => {
    actions.recordPrn(med.id);
    const t = fmtTime(clock(state));
    const said = elder ? `Saved. You took one at ${t}.` : `Saved. ${med.name} recorded at ${t}.`;
    toast(said);
    if (elder && state.settings.readAloud) speak(said);
    onClose();
  };
  const told = me === GUARDIAN ? "" : elder ? "Guardian will see this." : "Guardian will be told.";
  return (
    <Sheet title={title} onClose={onClose}>
      <div className={`stack ${elder ? "prn-elder" : ""}`} style={gap("12px")}>
        {warn ? (
          <>
            <p className="prn-warning" role="alert"><AlertTriangle size={elder ? 28 : 18} aria-hidden="true" /> <b>{med.name}</b></p>
            {c.tooSoon && <p>{tooSoonDetail(state, med, c)}</p>}
            {c.overMax && <p>{c.tooSoon ? "It would also be more than the label says. " : ""}{overMaxDetail(med, c)}</p>}
            {told && <p className="small"><b>{told}</b></p>}
          </>
        ) : (
          <>
            <p>{lastGivenLine(state, med.id)}.</p>
            <p className="small muted">{hasLimits(med) ? labelLine(med) : NO_LIMITS}</p>
          </>
        )}
        <p className="tiny muted">{POC_NOTE}</p>
        <div className="row wrap" style={gap("8px")}>
          <button className={`btn ${elder ? "lg" : ""}`} onClick={save}>{warn ? "Record anyway" : elder ? "I took one" : "Record dose"}</button>
          <button className={`btn plain ${elder ? "lg" : ""}`} onClick={onClose}>Go back</button>
        </div>
      </div>
    </Sheet>
  );
}

/** CC-242: Elder's "I took one" for each as-needed medicine, on her home. */
export function ElderPrn() {
  const { state, me, actions } = useStore();
  const toast = useToast();
  const { speak } = useSpeech();
  const [warnFor, setWarnFor] = useState<Medication | null>(null);
  const meds = state.meds.filter((m) => isPrn(m) && !m.stopped && !m.paused);
  if (!meds.length || !can(state, me, "write", "doses")) return null;
  const took = (m: Medication) => {
    const c = checkPrn(state, m.id);
    if (c.tooSoon || c.overMax) { setWarnFor(m); return; }
    actions.recordPrn(m.id);
    const said = `Saved. You took one at ${fmtTime(clock(state))}.`;
    toast(said);
    if (state.settings.readAloud) speak(said);
  };
  return (
    <>
      {meds.map((m) => (
        <section key={m.id} className="elder-prn panel stack" style={gap("10px")} aria-label={`${m.name}, as needed`}>
          <div className="row" style={gap("12px")}>
            <PillArt med={m} size={56} />
            <div className="grow">
              <b className="elder-prn-name">{m.name}</b>
              <p className="muted" style={{ fontSize: "0.85em" }}>{hasLimits(m) ? labelLine(m) : `As needed. ${NO_LIMITS}`}</p>
            </div>
          </div>
          <p>{lastGivenLine(state, m.id)}.</p>
          <button className="btn lg block" style={{ background: "var(--elder)" }} onClick={() => took(m)}>I took one</button>
          <p className="tiny muted">{m.prn?.demo ? `${DEMO_LABEL}. ` : ""}{POC_NOTE}</p>
        </section>
      ))}
      {warnFor && <RecordPrnSheet med={warnFor} elder onClose={() => setWarnFor(null)} />}
    </>
  );
}

const dayLabel = (s: Parameters<typeof todayOf>[0], d: string) => (d === todayOf(s) ? "Today" : d === yesterdayOf(s) ? "Yesterday" : fmtShortDay(d));

/**
 * CC-245: the last 14 days of one medicine, and its changes. Caregiver sees only the days she worked. A warning can go on
 * the next visit's questions (CC-247), without the medicine's name.
 */
export function MedHistorySheet({ medId, onClose }: { medId: string; onClose: () => void }) {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const med = state.meds.find((m) => m.id === medId);
  const [waiting, setWaiting] = useState(false);
  if (!med) return null;
  const rows = historyFor(state, me, med.id);
  const days = [...new Set(rows.map((r) => r.date))];
  const isPro = state.members.find((m) => m.id === me)?.role === "pro";
  const canAsk = can(state, me, "write", "questions");
  const ask = (prnId: string) => {
    const v = nextVisit(state, me);
    actions.askAtVisit(prnId);
    if (v) toast(`Added to the questions for ${v.title}, ${fmtShortDay(v.date)}`);
    else { setWaiting(true); toast("No visit booked yet. The question is waiting for the next one."); }
  };
  return (
    <Sheet title={`${med.name} history`} onClose={onClose}>
      <div className="stack med-history" style={gap("14px")}>
        {canSeeHistory(state, me) ? (
          <section className="stack" style={gap("8px")} aria-label="Doses">
            <h3 className="section-title">Doses, last {HISTORY_DAYS} days</h3>
            {isPro && <p className="tiny muted">Only the days you worked.</p>}
            {isPrn(med) && <PrnLabel med={med} />}
            {waiting && <p className="small" role="status"><ListChecks size={15} aria-hidden="true" /> No visit booked yet. The question waits on the list and joins the next visit when one is booked.</p>}
            {rows.length === 0 && <p className="muted small">Nothing recorded in the last {HISTORY_DAYS} days.</p>}
            {days.map((d) => (
              <div key={d} className="stack" style={gap("4px")}>
                <h4 className="tiny muted history-day">{dayLabel(state, d)}</h4>
                <ul className="list history-list">
                  {rows.filter((r) => r.date === d).map((r) => (
                    <li key={r.key} className={`list-row history-${r.kind}`} style={{ alignItems: "flex-start" }}>
                      <span className="grow">
                        <span style={{ display: "block" }}>{historyText(state, r)}</span>
                        {r.note && <span className={`list-sub ${r.prn ? "prn-warn-line" : ""}`} style={{ display: "block" }}>{r.prn ? <><AlertTriangle size={13} aria-hidden="true" /> {warningWords(r.prn)}</> : `“${r.note}”`}</span>}
                        {r.prn?.demo && <span className="tiny muted" style={{ display: "block" }}>{DEMO_LABEL}</span>}
                        {r.prn?.warnings?.length && r.prn.askedAt
                          ? <span className="tiny muted" style={{ display: "block" }}>Asked for the next visit by {nameOf(state, r.prn.askedBy)}</span>
                          : r.prn?.warnings?.length && canAsk
                            ? <button className="btn sm secondary" style={{ marginTop: 6 }} onClick={() => ask(r.prn!.id)} aria-label={`Ask at the next visit about ${fmtTime(r.at)}, ${dayLabel(state, r.date)}`}><ListChecks size={15} /> Ask at the next visit</button>
                            : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ) : <p className="muted">This medicine's history isn't shared with you right now.</p>}
        {can(state, me, "write", "meds") && med.history.length > 0 && (
          <section className="stack" style={gap("8px")} aria-label="Changes">
            <h3 className="section-title">Changes</h3>
            <div className="list">
              {[...med.history].reverse().map((h, i) => <div key={i} className="list-row" style={{ alignItems: "flex-start" }}><span className="grow"><b>{h.change}</b><span className="list-sub" style={{ display: "block" }}>{nameOf(state, h.by)} · {fmtShortDay(h.at)}, {fmtTime(h.at)}</span></span></div>)}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}

/** CC-245: History for each medicine, for Family member and for Caregiver on shift. Nothing without medicine access. */
export function MedHistoryLinks() {
  const { state, me } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  if (!canSeeHistory(state, me)) return null;
  const meds = state.meds.filter((m) => !m.stopped && !isPrn(m));
  if (!meds.length) return null;
  return (
    <section className="stack" style={gap("10px")} aria-label="Medicine history">
      <h2 className="section-title">Medicine history</h2>
      <div className="list">
        {meds.map((m) => (
          <div key={m.id} className="list-row">
            <PillArt med={m} size={36} />
            <span className="grow list-title">{m.name} {m.strength}</span>
            <button className="btn sm ghost" onClick={() => setOpen(m.id)} aria-label={`History: ${m.name}`}><History size={15} /> History</button>
          </div>
        ))}
      </div>
      {open && <MedHistorySheet medId={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** CC-247: questions waiting for a visit to be booked. */
export function WaitingQuestions() {
  const { state, me } = useStore();
  const list = waitingFor(state, me);
  if (!list.length) return null;
  return (
    <section className="panel stack" style={gap("8px")} aria-label="Waiting for a visit">
      <b>No visit booked yet</b>
      <p className="small muted">These wait here and join the next doctor visit's list when one is booked.</p>
      <ul className="stack" style={gap("6px")}>
        {list.map((q) => <li key={q.id} className="small">{q.text} <span className="muted">· {q.taskId ? askedByLine(state, q) : nameOf(state, q.by)}</span></li>)}
      </ul>
    </section>
  );
}
