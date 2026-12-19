// Sprint 59: Week Ahead, Quiet Members, Shift Preview & Corrections. The week ahead and the days that need someone
// (CC-541, CC-542), corrections to a record (CC-351) and the next-shift preview (CC-237). Every rule lives in the data
// modules; these screens show what the rules allow and call the actions.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarClock, CalendarDays, CalendarHeart, Car, ClipboardList, FilePen, HandHeart, Stethoscope, Sunset } from "lucide-react";
import { useStore } from "../data/store";
import { meId } from "../data/selectors";
import { roleOf } from "../data/policy";
import * as wa from "../data/weekAhead";
import * as cr from "../data/corrections";
import * as sp from "../data/shiftPreview";
import type { CorrectionKind, CorrectionRequest } from "../data/types";
import { DUMMY_PROFILE } from "./demoTour/roleSwitch";
import { fmtShortDay, fmtTime, ymd } from "../lib/time";
import { MotionIcon, Sheet, useToast } from "./ui";
import { CorrectionMarks } from "./s59Widgets";
import type { S59Path } from "./s59Paths";
// sprint59.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back no-print" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon, lead }: { kicker: string; title: string; icon: typeof CalendarDays; lead: string }) {
  return (
    <>
      <div className="page-head s52-head">
        <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
        <div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
      </div>
      <p className="s59-lead">{lead}</p>
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-541, CC-542: the week ahead                                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

const ITEM_ICON: Record<wa.WeekItem["kind"], typeof CalendarDays> = { visit: CalendarHeart, shift: CalendarClock, appointment: Stethoscope, task: ClipboardList };

function WeekDayCard({ d }: { d: wa.WeekDay }) {
  const needs = d.needs.length > 0;
  return (
    <li className={`panel s59-day${needs ? " needs" : ""}`}>
      <div className="s59-day-head">
        <h2 className="s59-day-h">{d.label}</h2>
        {needs && <span className="s59-tag warm">{wa.NEEDS_SOMEONE}</span>}
        {d.quiet && <span className="s59-tag quiet">Elder would like a quiet day</span>}
      </div>
      {d.items.length ? (
        <ul className="s59-items" aria-label={`Planned, ${d.label}`}>
          {d.items.map((it) => {
            const Icon = ITEM_ICON[it.kind];
            return (
              <li key={`${it.kind}-${it.id}`} className={`s59-item ${it.kind}`}>
                <Icon size={18} aria-hidden="true" />
                <span className="s59-item-text">{it.title}{it.kind === "task" && it.status === "claimed" && !it.mine ? " (taken)" : ""}{it.kind === "task" && it.mine ? " (yours)" : ""}</span>
              </li>
            );
          })}
        </ul>
      ) : <p className="s59-calm">{wa.NOTHING_PLANNED}</p>}
      {needs && (
        <ul className="s59-needs" aria-label={`Needs someone, ${d.label}`}>
          {d.needs.map((n) => (
            <li key={`${n.kind}-${"id" in n ? n.id : n.date}`} className="s59-need">
              <span className="s59-need-text">{n.kind === "visit" ? <HandHeart size={18} aria-hidden="true" /> : <Car size={18} aria-hidden="true" />} {wa.needWords(n)}</span>
              <Link className="btn sm secondary" to={wa.helpLink(n)}>{wa.I_CAN_HELP}</Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function WeekAheadPage() {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const days = wa.weekAhead(state, me);
  useEffect(() => { actions.logView("the week ahead"); }, [actions]);
  return (
    <section className="stack" style={gap("16px")}>
      <Back />
      <Head kicker="Plans" title="Week ahead" icon={CalendarDays}
        lead="The next 7 days, by day: visits, appointments and open tasks. A day that needs someone is marked, with a way to help." />
      <ol className="s59-week" aria-label="The next 7 days">
        {days.map((d) => <WeekDayCard key={d.date} d={d} />)}
      </ol>
      <p className="tiny muted">Times are Pacific time. You see only what you can already see elsewhere, as Elder's sharing allows.</p>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-351: asking for a correction to a record                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

const STATUS_WORDS: Record<CorrectionRequest["status"], string> = { waiting: "Waiting for an answer", accepted: cr.CORRECTED, declined: "Not changed" };

function AskSheet({ kind, itemId, onClose }: { kind: CorrectionKind; itemId: string; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const guardian = roleOf(state, me) === "guardian";
  const fields = cr.fieldsOf(state, kind, itemId).filter((f) => !cr.waitingOn(state, kind, itemId, f.key));
  const [field, setField] = useState(fields[0]?.key ?? "");
  const [what, setWhat] = useState("");
  const [withElder, setWithElder] = useState(false);
  const to = cr.responderFor(state, kind, itemId);
  const now = field ? cr.recordText(state, kind, itemId, field) : null;
  const ready = !!what.trim() && !!field && (!guardian || withElder);
  const send = () => {
    if (!ready) return;
    actions.askCorrection({ kind, itemId, field, what, ...(guardian ? { withElder: true } : {}) });
    toast(`Sent to ${cr.whoFor(state, me, to)}`);
    onClose();
  };
  return (
    <Sheet title={cr.ASK} onClose={onClose}>
      <form className="stack" style={gap("12px")} aria-label={cr.ASK} onSubmit={(e) => { e.preventDefault(); send(); }}>
        <p className="s59-sub">{cr.recordLabel(state, kind, itemId)}</p>
        {fields.length > 1 ? (
          <label className="field"><span>Which part?</span>
            <select className="input" value={field} onChange={(e) => setField(e.target.value)}>
              {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
          </label>
        ) : fields[0] && <p className="small muted">{fields[0].label}</p>}
        {now !== null && <p className="s59-quote">{now || "Nothing written yet."}</p>}
        <label className="field"><span>What's wrong?</span>
          <textarea className="input" rows={3} maxLength={cr.WHAT_MAX} value={what} onChange={(e) => setWhat(e.target.value)} />
        </label>
        {guardian && (
          <label className="s59-check"><input type="checkbox" checked={withElder} onChange={(e) => setWithElder(e.target.checked)} /> <span>Elder is with me and asked for this</span></label>
        )}
        <p className="tiny muted">It goes to {cr.whoFor(state, me, to)}, who can change this record. The original stays visible if it's corrected.</p>
        <button type="submit" className="btn" style={{ alignSelf: "flex-start" }} disabled={!ready}>Send</button>
      </form>
    </Sheet>
  );
}

/** One request, as the viewer may see it. The person it's for answers here. */
function RequestCard({ r }: { r: CorrectionRequest }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [mode, setMode] = useState<null | "fix" | "decline" | "statement">(null);
  const current = cr.recordText(state, r.kind, r.itemId, r.field) ?? "";
  const [text, setText] = useState("");
  const overdue = cr.isOverdue(state, r);
  const answering = cr.canAnswer(state, me, r);
  const mayState = r.status === "declined" && !r.statement && (roleOf(state, me) === "elder" || (roleOf(state, me) === "guardian" && r.by === me));
  const label = cr.recordLabel(state, r.kind, r.itemId);
  const open = (m: "fix" | "decline" | "statement") => { setMode(m); setText(m === "fix" ? current : ""); };
  const submit = () => {
    if (!text.trim()) return;
    if (mode === "fix") { actions.acceptCorrection(r.id, text); toast("Corrected. Elder has been told."); }
    if (mode === "decline") { actions.declineCorrection(r.id, text); toast("Answer sent to Elder"); }
    if (mode === "statement") { actions.addCorrectionStatement(r.id, text); toast("Your statement is kept with the record"); }
    setMode(null);
  };
  return (
    <article className={`panel s59-req ${r.status}${overdue ? " overdue" : ""}`} aria-label={label}>
      <div className="s59-day-head">
        <h3 className="s59-req-h">{label}</h3>
        {overdue ? <span className="s59-tag warm">{cr.OVERDUE}</span> : <span className={`s59-tag${r.status === "waiting" ? " quiet" : ""}`}>{STATUS_WORDS[r.status]}</span>}
        {r.demo && <span className="s59-tag quiet">{DUMMY_PROFILE}</span>}
      </div>
      <p className="small muted">{cr.fieldLabel(state, r.kind, r.itemId, r.field)} · asked by {r.by === me ? "you" : r.withElder ? "Guardian, with Elder" : "Elder"} on {fmtShortDay(ymd(new Date(r.at)))} · for {cr.whoFor(state, me, r.to)}</p>
      <p className="s59-what"><b>What's wrong:</b> {r.what}</p>
      {overdue && <p className="small s59-overdue">{cr.OVERDUE_LINE}</p>}
      {r.status === "accepted" && <CorrectionMarks kind={r.kind} itemId={r.itemId} only={r.id} />}
      {r.status === "declined" && (
        <>
          <p className="s59-reason"><b>Their reason:</b> {r.reason}</p>
          {r.statement && <p className="s59-statement"><b>{r.statement.by === me ? "Your statement" : "Elder's statement"}:</b> {r.statement.text}</p>}
        </>
      )}
      {r.status === "waiting" && r.to === me && !answering && <p className="small muted">You can answer this when you can see the record again, such as on your next shift.</p>}
      {answering && mode === null && (
        <>
          <p className="s59-quote">{current || "Nothing written yet."}</p>
          <div className="s59-row">
            <button type="button" className="btn sm" onClick={() => open("fix")}>Correct it</button>
            <button type="button" className="btn sm plain" onClick={() => open("decline")}>Leave it as it is</button>
          </div>
        </>
      )}
      {mayState && mode === null && <button type="button" className="btn sm secondary" style={{ alignSelf: "flex-start" }} onClick={() => open("statement")}>Add my statement</button>}
      {mode && (
        <form className="stack" style={gap("8px")} aria-label={mode === "fix" ? "Correct the record" : mode === "decline" ? "Say why" : "Add my statement"} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label className="field"><span>{mode === "fix" ? "The corrected words" : mode === "decline" ? "Why it stays as it is" : "My statement"}</span>
            <textarea className="input" rows={3} maxLength={mode === "decline" ? cr.REASON_MAX : cr.STATEMENT_MAX} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="s59-row">
            <button type="submit" className="btn sm" disabled={!text.trim() || (mode === "fix" && text.trim() === current)}>{mode === "fix" ? "Save correction" : mode === "decline" ? "Send answer" : "Save statement"}</button>
            <button type="button" className="btn sm plain" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </form>
      )}
    </article>
  );
}

function CorrectionsPage() {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const [params, setParams] = useSearchParams();
  const asker = roleOf(state, me) === "elder" || roleOf(state, me) === "guardian";
  const records = asker ? cr.askableRecords(state, me).filter((x) => cr.canAsk(state, me, x.kind, x.itemId)) : [];
  const mine = cr.askedOf(state, me);
  const rest = cr.requestsFor(state, me).filter((r) => !mine.includes(r));
  // ?ask=note:<id> from a record elsewhere opens the sheet for it.
  const asked = params.get("ask");
  const [ask, setAsk] = useState<{ kind: CorrectionKind; itemId: string } | null>(() => {
    if (!asked) return null;
    const [kind, itemId] = asked.split(":") as [CorrectionKind, string];
    return records.some((x) => x.kind === kind && x.itemId === itemId) ? { kind, itemId } : null;
  });
  const logged = useRef(false);
  useEffect(() => { if (!logged.current) { logged.current = true; actions.logView("corrections to records"); } }, [actions]);
  const close = () => { setAsk(null); if (asked) setParams({}, { replace: true }); };
  return (
    <section className="stack" style={gap("16px")}>
      <Back />
      <Head kicker="Records" title="Corrections" icon={FilePen}
        lead={asker ? "If something in a record is wrong, ask the person who can change it. The original stays visible, marked Corrected." : "Elder can ask for a correction to something you wrote. Answer here."} />
      {mine.length > 0 && (
        <section className="stack" style={gap("10px")} aria-labelledby="s59-mine-h">
          <h2 id="s59-mine-h" className="help-h">Asked of you</h2>
          {mine.map((r) => <RequestCard key={r.id} r={r} />)}
        </section>
      )}
      <section className="stack" style={gap("10px")} aria-labelledby="s59-reqs-h">
        <h2 id="s59-reqs-h" className="help-h">{asker ? "Requests" : "Answered"}</h2>
        {rest.length ? rest.map((r) => <RequestCard key={r.id} r={r} />) : <p className="panel s59-calm">{asker ? "No requests yet." : "Nothing answered yet."}</p>}
      </section>
      {asker && (
        <section className="stack" style={gap("10px")} aria-labelledby="s59-records-h">
          <h2 id="s59-records-h" className="help-h">Ask about a record</h2>
          {records.length ? (
            <ul className="s59-records" aria-label="Records you can ask about">
              {records.map((x) => (
                <li key={`${x.kind}-${x.itemId}`} className="panel s59-record">
                  <span className="s59-record-text">{cr.recordLabel(state, x.kind, x.itemId)}</span>
                  <button type="button" className="btn sm secondary" onClick={() => setAsk(x)}>{cr.ASK}</button>
                </li>
              ))}
            </ul>
          ) : <p className="panel s59-calm">Nothing here to ask about right now.</p>}
        </section>
      )}
      <p className="tiny muted">A request with no answer after {cr.OVERDUE_DAYS} days shows as {cr.OVERDUE}, as a reminder. Nothing leaves the app.</p>
      {ask && <AskSheet kind={ask.kind} itemId={ask.itemId} onClose={close} />}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-237: the next-shift preview                                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

function NextShiftPage() {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const st = sp.previewState(state, me);
  const date = st.kind === "preview" ? st.preview.date : null;
  // CC-237: every view of a preview is in the access log, once each time the page opens on one.
  useEffect(() => { if (date) actions.viewShiftPreview(); }, [actions, date]);
  return (
    <section className="stack" style={gap("16px")}>
      <Back />
      <Head kicker="Shifts" title="Next shift" icon={Sunset} lead="From 5 PM the evening before a shift, a read-only look at tomorrow's tasks." />
      {st.kind === "preview" ? (
        <article className="panel s59-preview" aria-labelledby="s59-preview-h">
          <h2 id="s59-preview-h" className="s59-day-h">{sp.PREVIEW_TITLE}, {fmtShortDay(st.preview.date)}</h2>
          <p className="s59-sub">{sp.previewSpan(st.preview)}</p>
          {st.preview.tasks.length ? (
            <ul className="s59-items" aria-label="Tomorrow's tasks">
              {st.preview.tasks.map((t, i) => (
                <li key={`${t.title}-${i}`} className="s59-item">
                  <span className="s59-time">{t.time ? fmtTime(t.time) : "During the shift"}</span>
                  <span className="s59-item-text">{t.title}</span>
                </li>
              ))}
            </ul>
          ) : <p className="s59-calm">No tasks on tomorrow's list yet.</p>}
          <p className="tiny muted">{sp.PREVIEW_LINE}</p>
        </article>
      ) : (
        <p className="panel s59-calm" role="status">
          {st.kind === "off" ? sp.PREVIEW_OFF : st.kind === "none" ? sp.PREVIEW_NONE : st.kind === "notYet" ? sp.PREVIEW_NOT_YET : "Shift previews are for caregivers."}
        </p>
      )}
      <Link className="btn plain" style={{ alignSelf: "flex-start" }} to="/app/caregiver/schedule"><CalendarClock size={18} aria-hidden="true" /> My schedule</Link>
    </section>
  );
}

export function S59Page({ path }: { path: S59Path }) {
  switch (path) {
    case "week-ahead": return <WeekAheadPage />;
    case "corrections": return <CorrectionsPage />;
    case "next-shift": return <NextShiftPage />;
  }
}
