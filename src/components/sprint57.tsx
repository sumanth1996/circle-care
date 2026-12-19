// Sprint 57: Know Where Things Are. Everyday aids and their reminders (CC-505, CC-506), where important papers are kept
// and who sees it (CC-528, CC-529), and past evening recaps with a link on the next visit's list (CC-526, CC-527). Every
// rule lives in the data modules; these screens show what the rules allow and call the actions.

import { useState, type CSSProperties, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Bell, Check, EyeOff, FolderLock, Glasses, History, Trash2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf, todayOf } from "../data/selectors";
import { can } from "../data/policy";
import type { PaperAudience, PaperKind } from "../data/types";
import * as daily from "../data/dailyAids";
import * as papers from "../data/papers";
import * as past from "../data/pastRecaps";
import { fmtShortDay, fmtTime } from "../lib/time";
import { MotionIcon, useToast } from "./ui";
import type { S57Path } from "./s57Paths";
// sprint57.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon, lead }: { kicker: string; title: string; icon: typeof Glasses; lead: string }) {
  return (
    <>
      <div className="page-head s52-head">
        <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
        <div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
      </div>
      <p className="s57-lead">{lead}</p>
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-505, CC-506: everyday aids                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

function AidForm() {
  const { actions } = useStore();
  const toast = useToast();
  const [name, setName] = useState("");
  const [where, setWhere] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = { name, where, ...(note.trim() ? { note } : {}) };
    const why = daily.aidProblem(input);
    if (why) { setErr(why); return; }
    actions.addDailyAid(input);
    toast(`${name.trim()} added`);
    setName(""); setWhere(""); setNote(""); setErr("");
  };
  return (
    <form className="panel stack" style={gap("10px")} onSubmit={submit} noValidate aria-labelledby="s57-aid-add">
      <h2 id="s57-aid-add" className="notes-h" style={{ margin: 0 }}>Add an aid</h2>
      <label className="field"><span>What is it?</span>
        <input className="input" maxLength={daily.NAME_MAX} value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} placeholder="Reading glasses" autoComplete="off" />
      </label>
      <label className="field"><span>Where is it kept?</span>
        <input className="input" maxLength={daily.WHERE_MAX} value={where} onChange={(e) => { setWhere(e.target.value); setErr(""); }} placeholder="Blue case on the hall table" autoComplete="off" />
      </label>
      <label className="field"><span>Anything to know? (optional)</span>
        <input className="input" maxLength={daily.NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Spare batteries in the kitchen drawer" autoComplete="off" />
      </label>
      {err && <p className="nt-err" role="alert">{err}</p>}
      <button type="submit" className="btn" style={{ alignSelf: "flex-start" }}>Add aid</button>
    </form>
  );
}

function ReminderForm({ id, onDone }: { id: string; onDone: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const aid = (state.dailyAids ?? []).find((a) => a.id === id);
  const people = aid ? daily.reminderPeople(state, aid) : [];
  const [every, setEvery] = useState(String(aid?.remindEvery ?? 7));
  const [to, setTo] = useState(aid?.remindTo ?? people[0]?.id ?? "");
  const [err, setErr] = useState("");
  if (!aid) return null;
  const save = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(every);
    if (!Number.isInteger(n) || n < 1 || n > daily.EVERY_MAX) { setErr(`Pick a number of days from 1 to ${daily.EVERY_MAX}.`); return; }
    if (!to) { setErr("Pick who gets the reminder."); return; }
    actions.setDailyAidReminder(aid.id, n, to);
    toast(`Reminder set: ${daily.everyText(n).toLowerCase()}`);
    onDone();
  };
  return (
    <form className="s57-remind stack" style={gap("8px")} onSubmit={save} noValidate aria-label={`Reminder for ${aid.name}`}>
      <div className="s57-row">
        <label className="field"><span>Every how many days?</span>
          <input className="input" type="number" inputMode="numeric" min={1} max={daily.EVERY_MAX} value={every} onChange={(e) => { setEvery(e.target.value); setErr(""); }} />
        </label>
        <label className="field"><span>Who to remind</span>
          <select className="input" value={to} onChange={(e) => { setTo(e.target.value); setErr(""); }}>
            {people.map((m) => <option key={m.id} value={m.id}>{nameOf(state, m.id)}</option>)}
          </select>
        </label>
      </div>
      <p className="tiny muted">The reminder comes once on its day, and waits during quiet hours.</p>
      {err && <p className="nt-err" role="alert">{err}</p>}
      <div className="s57-row">
        <button type="submit" className="btn">Save reminder</button>
        {aid.remindEvery && <button type="button" className="btn ghost" onClick={() => { actions.setDailyAidReminder(aid.id, 0, ""); toast("Reminder off"); onDone(); }}>Turn off</button>}
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function AidsPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const role = state.persona;
  const list = daily.aidsFor(state, me);
  const [editing, setEditing] = useState<string | null>(null);
  const isElder = role === "elder";
  const canRead = can(state, me, "read", "dailyAids");
  const canWrite = can(state, me, "write", "dailyAids");
  const today = todayOf(state);
  return (
    <section className="stack" style={gap("16px")}>
      <Back />
      <Head kicker="Everyday aids" title={isElder ? "My everyday aids" : "Elder's everyday aids"} icon={Glasses}
        lead={isElder ? "Glasses, hearing aids and the like, and where each one is kept." : "What Elder uses every day, and where each one is kept."} />
      {!canRead ? (
        <p className="panel s57-empty">You can see Elder's everyday aids while you're on shift.</p>
      ) : list.length === 0 ? (
        <p className="panel s57-empty">{canWrite ? "No aids yet. Add the first one below." : "No aids yet."}</p>
      ) : (
        <ul className="s57-list" aria-label="Everyday aids">
          {list.map((a) => (
            <li key={a.id} className={`panel s57-aid${a.hidden ? " hidden" : ""}`}>
              <div className="s57-aid-main">
                <p className="s57-aid-name">{a.name}{a.demo && <span className="s57-tag">Example</span>}{a.hidden && <span className="s57-tag quiet"><EyeOff size={14} aria-hidden="true" /> Only Elder and Guardian</span>}</p>
                <p className="s57-where">Kept: {a.where}</p>
                {a.note && <p className="tiny muted">{a.note}</p>}
                {a.remindEvery && (
                  <p className="s57-remind-line"><Bell size={16} aria-hidden="true" /> {daily.everyText(a.remindEvery)}, to {nameOf(state, a.remindTo)}{a.nextOn && <>. Next: {a.nextOn <= today ? "today" : fmtShortDay(a.nextOn)}</>}</p>
                )}
              </div>
              <div className="s57-actions">
                {isElder && (
                  <button type="button" className="btn ghost" aria-pressed={!!a.hidden} onClick={() => { actions.setDailyAidHidden(a.id, !a.hidden); toast(a.hidden ? `${a.name} shows to the circle again` : `${a.name} now shows only to you and Guardian`); }}>
                    {a.hidden ? "Show to circle" : "Hide from circle"}
                  </button>
                )}
                {canWrite && a.remindEvery && a.nextOn && a.nextOn <= today && (
                  <button type="button" className="btn" onClick={() => { actions.dailyAidDone(a.id); toast(`Done. Next reminder in ${a.remindEvery} days`); }}><Check size={18} aria-hidden="true" /> Done</button>
                )}
                {canWrite && <button type="button" className="btn ghost" aria-expanded={editing === a.id} onClick={() => setEditing(editing === a.id ? null : a.id)}><Bell size={18} aria-hidden="true" /> {a.remindEvery ? "Change reminder" : "Set reminder"}</button>}
                {(isElder || role === "guardian") && <button type="button" className="btn plain" aria-label={`Remove ${a.name}`} onClick={() => { actions.removeDailyAid(a.id); toast(`${a.name} removed`); }}><Trash2 size={18} /></button>}
              </div>
              {editing === a.id && <ReminderForm id={a.id} onDone={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
      )}
      {canWrite && <AidForm />}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-528, CC-529: where important papers are kept                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

function AudiencePick({ id, value, locked, label }: { id: string; value: PaperAudience; locked: boolean; label: string }) {
  const { actions } = useStore();
  const toast = useToast();
  return (
    <div className="s57-aud" role="radiogroup" aria-label={label}>
      {papers.AUDIENCES.map((a) => (
        <button key={a.key} type="button" role="radio" aria-checked={value === a.key} disabled={locked} className="s55-speed"
          onClick={() => { if (value !== a.key) { actions.setPaperAudience(id, a.key); toast(`${a.label} can see this now`); } }}>{a.label}</button>
      ))}
    </div>
  );
}

function PaperForm() {
  const { actions } = useStore();
  const toast = useToast();
  const [kind, setKind] = useState<PaperKind>("id");
  const [where, setWhere] = useState("");
  const [err, setErr] = useState("");
  const number = papers.looksLikeNumber(where);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const why = papers.placeProblem(kind, where);
    if (why) { setErr(why); return; }
    actions.addPaperPlace(kind, where);
    toast(`${papers.kindLabel(kind)} added. Only Guardian sees it until you change it.`);
    setWhere(""); setErr("");
  };
  return (
    <form className="panel stack" style={gap("10px")} onSubmit={submit} noValidate aria-labelledby="s57-paper-add">
      <h2 id="s57-paper-add" className="notes-h" style={{ margin: 0 }}>Add where a paper is kept</h2>
      <label className="field"><span>Which paper?</span>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as PaperKind)}>
          {papers.PAPER_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
      </label>
      <label className="field"><span>Where is it kept?</span>
        <input className="input" maxLength={papers.WHERE_MAX} value={where} onChange={(e) => { setWhere(e.target.value); setErr(""); }} aria-describedby="s57-paper-hint" placeholder="Grey folder, top drawer of the desk" autoComplete="off" />
      </label>
      <p className="tiny muted" id="s57-paper-hint">Just the place. Don't add numbers or the papers themselves.</p>
      {number && <p className="s57-warn" role="status">{papers.NUMBER_NOTE}</p>}
      {err && <p className="nt-err" role="alert">{err}</p>}
      <button type="submit" className="btn" style={{ alignSelf: "flex-start" }}>Add</button>
    </form>
  );
}

function PapersPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const role = state.persona;
  const list = papers.papersFor(state, me);
  const isElder = role === "elder";
  const canWrite = isElder || role === "guardian";
  return (
    <section className="stack" style={gap("16px")}>
      <Back />
      <Head kicker="Important papers" title="Where papers are kept" icon={FolderLock}
        lead="Only where each paper is, never the paper or its numbers. Nothing is uploaded here." />
      {list.length === 0 ? (
        <p className="panel s57-empty">{canWrite ? "Nothing yet. Add where the first paper is kept below." : "Nothing has been shared with the circle yet."}</p>
      ) : (
        <ul className="s57-list" aria-label="Where papers are kept">
          {list.map((p) => (
            <li key={p.id} className="panel s57-paper">
              <div className="s57-aid-main">
                <p className="s57-aid-name">{papers.kindLabel(p.kind)}{p.demo && <span className="s57-tag">Example</span>}</p>
                <p className="s57-where">Kept: {p.where}</p>
                {!canWrite && <p className="tiny muted">{p.audience === "circle" ? "Shared with the whole circle" : "Only Guardian"}</p>}
              </div>
              {canWrite && (
                <div className="stack" style={gap("6px")}>
                  <p className="tiny muted" style={{ margin: 0 }}>Who can see this</p>
                  <AudiencePick id={p.id} value={p.audience} locked={!isElder && !!p.elderSet} label={`Who can see where the ${papers.kindLabel(p.kind)} are kept`} />
                  {!isElder && p.elderSet && <p className="tiny muted" style={{ margin: 0 }}>Elder chose this, so it stays as she set it.</p>}
                  <button type="button" className="btn plain" style={{ alignSelf: "flex-start" }} aria-label={`Remove ${papers.kindLabel(p.kind)}`} onClick={() => { actions.removePaperPlace(p.id); toast("Removed"); }}><Trash2 size={18} /> Remove</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && <PaperForm />}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-526, CC-527: past evening recaps                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

const FEELING_WORD: Record<string, string> = { great: "Great", good: "Good", calm: "Calm", okay: "Okay", uneasy: "Uneasy", low: "Low" };

function RecapsPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [params, setParams] = useSearchParams();
  const dates = past.pickableDates(state);
  const asked = params.get("date");
  const date = asked && past.inRange(state, asked) ? asked : dates[1];
  const r = past.recapOn(state, me, date);
  const hidden = past.wellbeingHidden(state, date);
  const visit = past.visitFor(state, me);
  const linked = past.alreadyLinked(state, me, date);
  const add = () => {
    actions.addRecapToVisit(date);
    toast("Added to visit prep");
  };
  return (
    <section className="stack" style={gap("16px")}>
      <Back />
      <Head kicker="Evening recaps" title="Past recaps" icon={History} lead="Look back at any evening in the last 30 days." />
      {/* Sprint 58, CC-549: the month's counts by role, from Recaps. */}
      <Link className="btn secondary" style={{ alignSelf: "flex-start" }} to="/app/guardian/month-recap">Month recap</Link>
      <label className="field s57-date"><span>Which day?</span>
        <select className="input" value={date} onChange={(e) => setParams({ date: e.target.value }, { replace: true })}>
          {dates.map((d, i) => <option key={d} value={d}>{i === 0 ? "Today" : i === 1 ? "Yesterday" : fmtShortDay(d)}</option>)}
        </select>
      </label>
      {!r ? (
        <p className="panel s57-empty" role="status">{past.NONE}</p>
      ) : (
        <article className="panel s57-recap" aria-label={past.linkText(date)}>
          <p className="s57-recap-head">{r.headline}{r.demo && <span className="s57-tag">Example</span>}</p>
          <dl className="s57-facts">
            <div><dt>Doses</dt><dd>{r.doses.taken} of {r.doses.total}</dd></div>
            <div><dt>Tasks</dt><dd>{r.tasks.done} of {r.tasks.total}</dd></div>
            <div><dt>Visits</dt><dd>{r.visits}</dd></div>
            <div><dt>Check-in</dt><dd>{r.checkin ? fmtTime(r.checkin) : "None"}</dd></div>
            {r.log && <>
              {r.log.feeling && <div><dt>Feeling</dt><dd>{FEELING_WORD[r.log.feeling] ?? r.log.feeling}</dd></div>}
              <div><dt>Water</dt><dd>{r.log.water} glasses</dd></div>
              <div><dt>Meals</dt><dd>{r.log.meals}</dd></div>
            </>}
          </dl>
          {hidden && <p className="tiny muted">Elder isn't sharing how she feels right now, so that part stays hidden.</p>}
          <div className="s57-row">
            <button type="button" className="btn" disabled={!visit || linked} aria-describedby="s57-visit-note" onClick={add}>
              {linked ? "On visit prep" : "Add to visit prep"}
            </button>
            <span id="s57-visit-note" className="tiny muted">{!visit ? "No appointment yet" : linked ? `Already on the list for ${fmtShortDay(visit.date)}` : `Adds a link to the ${fmtShortDay(visit.date)} visit`}</span>
          </div>
        </article>
      )}
    </section>
  );
}

export function S57Page({ path }: { path: S57Path }) {
  switch (path) {
    case "aids": return <AidsPage />;
    case "papers": return <PapersPage />;
    case "recaps": return <RecapsPage />;
  }
}
