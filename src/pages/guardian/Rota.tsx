import { useEffect, useState } from "react";
import { Plus, CalendarX2, Repeat, ArrowUp, ArrowDown, Trash2, HandHeart, UserPlus, Pill, CheckCircle2 } from "lucide-react";
import { useStore, GUARDIAN } from "../../data/store";
import { member, nameOf, todayOf } from "../../data/selectors";
import { Segmented, Sheet, useToast } from "../../components/ui";
import { fmtShortDay, fmtTime, dayNames } from "../../lib/time";
import {
  coverage, coverageGapCount, dayLine, livePatterns, patternLine, patternProblem, previewPattern, previewSplit, shiftPeople,
  templateFor, personTag, RULE_LABEL, SHIFT_TYPES, TYPE_LABEL, COVERAGE_DAYS, type PatternInput, type ShiftChange,
} from "../../data/rota";
import type { RotaRule, RotaShift, ShiftType } from "../../data/types";
import "./guardian.css";
// Sprint 41, CC-171: an expired credential keeps someone off new shifts; shifts they already have are flagged.
import { shiftBlock, shiftFlag } from "../../data/credentials";
import "../../components/sprint41-guardian.css";

/**
 * Sprint 28 "Shift Patterns & Coverage": Guardian's repeating rotas (CC-264), changing one shift or all after it
 * (CC-265), four weeks of coverage with gaps first (CC-268) and a task list for each shift type (CC-269).
 */
export default function Rota() {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const [newOpen, setNewOpen] = useState(false);
  const [edit, setEdit] = useState<RotaShift | null>(null);
  const [ask, setAsk] = useState<RotaShift | null>(null);
  const [type, setType] = useState<ShiftType>("morning");
  const [ending, setEnding] = useState<string | null>(null);
  const days = coverage(state).filter((d) => d.slots.length);
  const gaps = coverageGapCount(state);
  const patterns = livePatterns(state);
  const guardian = me === GUARDIAN;

  useEffect(() => { actions.logView("the rota and coverage"); }, [actions]);

  return (
    <div className="page stack">
      <div className="page-head">
        <div><p className="page-kicker">Caregivers</p><h1>Rota &amp; coverage</h1></div>
        {guardian && <button className="btn" onClick={() => setNewOpen(true)}><Plus size={18} /> New repeating rota</button>}
      </div>

      <section className="stack" style={{ "--gap": "10px" } as React.CSSProperties} aria-labelledby="cov-h">
        <h2 className="section-title" id="cov-h">Coverage, next 4 weeks</h2>
        <p className="muted small" role="status">{gaps === 0 ? `Every shift is covered for the next ${COVERAGE_DAYS / 7} weeks.` : `${gaps} uncovered ${gaps === 1 ? "shift" : "shifts"} in the next ${COVERAGE_DAYS / 7} weeks. Gaps are listed first on each day.`}</p>
        {days.length === 0 && <div className="panel muted">No repeating rota yet. Set one up and its shifts appear here.</div>}
        <div className="list rota-days">
          {days.map((d) => (
            <div key={d.date} className="list-row rota-day" role="group" aria-label={dayLine(state, d)}>
              <span className="rota-date" aria-hidden="true">{d.date === todayOf(state) ? "Today" : fmtShortDay(d.date)}</span>
              <span className="grow row wrap" style={{ "--gap": "6px" } as React.CSSProperties}>
                {d.slots.map(({ shift, gap, soon }) => (
                  <span key={shift.id} className={`shift-chip ${gap ? "gap" : ""}`} data-testid={gap ? "rota-gap" : "rota-shift"}>
                    <span aria-hidden="true">{TYPE_LABEL[shift.type]} {fmtTime(shift.start)}–{fmtTime(shift.end)} · {gap ? "Uncovered" : nameOf(state, shift.caregiverId)}</span>
                    {soon && <span className="badge yellow" style={{ marginLeft: 6 }}>Soon</span>}
                    {shift.changed && !gap && <span className="tiny"> · changed</span>}
                    {!gap && shiftFlag(state, shift.caregiverId) && <span className="tiny cred-flag"> · {shiftFlag(state, shift.caregiverId)}</span>}
                    {gap && shift.askedTo && <span className="tiny"> · asked {nameOf(state, shift.askedTo)}</span>}
                    {gap && shift.helpId && <span className="tiny"> · on the Help board</span>}
                    {guardian && (
                      <span className="row" style={{ "--gap": "4px", marginTop: 4 } as React.CSSProperties}>
                        <button className="btn sm plain" onClick={() => setEdit(structuredClone(shift))} aria-label={`Change the ${fmtShortDay(shift.date)} ${TYPE_LABEL[shift.type].toLowerCase()} shift`}><Repeat size={14} /> Change</button>
                        {gap && <button className="btn sm plain" onClick={() => setAsk(shift)} aria-label={`Ask someone to cover the ${fmtShortDay(shift.date)} ${TYPE_LABEL[shift.type].toLowerCase()} shift`}><UserPlus size={14} /> Ask</button>}
                        {gap && !shift.helpId && <button className="btn sm plain" onClick={() => { actions.postGap(shift.id); toast("Posted to the Help board"); }} aria-label={`Post the ${fmtShortDay(shift.date)} ${TYPE_LABEL[shift.type].toLowerCase()} shift to the Help board`}><HandHeart size={14} /> Post</button>}
                      </span>
                    )}
                  </span>
                ))}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="stack" style={{ "--gap": "10px" } as React.CSSProperties} aria-labelledby="pat-h">
        <h2 className="section-title" id="pat-h">Repeating rotas</h2>
        <div className="list">
          {patterns.map((p) => (
            <div key={p.id} className="list-row">
              <CalendarX2 size={20} color="var(--blue)" aria-hidden="true" />
              <span className="grow"><b>{TYPE_LABEL[p.type]} · {p.caregiverId ? nameOf(state, p.caregiverId) : "Not assigned"}</b>{personTag(state, member(state, p.caregiverId)) && <span className="badge" style={{ marginLeft: 6 }}>{personTag(state, member(state, p.caregiverId))}</span>}<span className="list-sub" style={{ display: "block" }}>{patternLine(p)} · from {fmtShortDay(p.from)}</span></span>
              {guardian && <button className="btn sm plain" onClick={() => setEnding(p.id)}>End</button>}
            </div>
          ))}
          {patterns.length === 0 && <div className="list-row muted">No repeating rotas yet.</div>}
        </div>
      </section>

      <section className="stack" style={{ "--gap": "10px" } as React.CSSProperties} aria-labelledby="tpl-h">
        <h2 className="section-title" id="tpl-h">Task lists for each shift</h2>
        <p className="muted small">Changes reach shifts from tomorrow on. Today's shifts keep their list.</p>
        <Segmented label="Shift type" value={type} onChange={setType} options={SHIFT_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} />
        <TemplateList type={type} guardian={guardian} />
      </section>

      {newOpen && <PatternSheet onClose={() => setNewOpen(false)} onSave={(input) => { actions.createPattern(input); setNewOpen(false); toast("Repeating rota saved"); }} />}
      {edit && <ChangeSheet shift={edit} onClose={() => setEdit(null)} onSave={(scope, ch) => { actions.changeRotaShift(edit.id, scope, ch); setEdit(null); toast(scope === "one" ? "This shift changed" : "This and later shifts changed"); }} />}
      {ask && <AskSheet shift={ask} onClose={() => setAsk(null)} onAsk={(to) => { actions.askToCover(ask.id, to); setAsk(null); toast(`Asked ${nameOf(state, to)}`); }} />}
      {ending && (
        <Sheet title="End this rota?" onClose={() => setEnding(null)}>
          <div className="stack">
            <p>Shifts after today are removed. Today's and past shifts stay.</p>
            <button className="btn lg block danger" onClick={() => { actions.endPattern(ending); setEnding(null); toast("Rota ended"); }}>End rota</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function TemplateList({ type, guardian }: { type: ShiftType; guardian: boolean }) {
  const { state, actions } = useStore();
  const [title, setTitle] = useState("");
  const [meds, setMeds] = useState(false);
  const items = templateFor(state, type);
  return (
    <>
      <ol className="list" aria-label={`${TYPE_LABEL[type]} shift tasks`}>
        {items.map((t, i) => (
          <li key={t.id} className="list-row">
            {t.medicines ? <Pill size={18} color="var(--blue)" aria-hidden="true" /> : <CheckCircle2 size={18} color="var(--muted)" aria-hidden="true" />}
            <span className="grow">{t.title}</span>
            {guardian && (
              <>
                <button className="btn sm plain" disabled={i === 0} onClick={() => actions.moveTemplateItem(t.id, -1)} aria-label={`Move ${t.title} up`}><ArrowUp size={14} /></button>
                <button className="btn sm plain" disabled={i === items.length - 1} onClick={() => actions.moveTemplateItem(t.id, 1)} aria-label={`Move ${t.title} down`}><ArrowDown size={14} /></button>
                <button className="btn sm plain" onClick={() => actions.removeTemplateItem(t.id)} aria-label={`Remove ${t.title}`}><Trash2 size={14} /></button>
              </>
            )}
          </li>
        ))}
        {items.length === 0 && <li className="list-row muted">No tasks on this list.</li>}
      </ol>
      {guardian && (
        <form className="row wrap" style={{ "--gap": "8px" } as React.CSSProperties} onSubmit={(e) => { e.preventDefault(); if (!meds && !title.trim()) return; actions.addTemplateItem(type, title, meds); setTitle(""); setMeds(false); }}>
          <label className="sr-only" htmlFor="tpl-new">New {TYPE_LABEL[type].toLowerCase()} task</label>
          <input id="tpl-new" className="input grow" maxLength={80} value={meds ? "" : title} disabled={meds} onChange={(e) => setTitle(e.target.value)} placeholder={meds ? "Points to the medicine schedule" : "e.g. Water the plants"} />
          <label className="row" style={{ "--gap": "6px" } as React.CSSProperties}><input type="checkbox" checked={meds} onChange={(e) => setMeds(e.target.checked)} style={{ width: 20, height: 20 }} /> Medicine reminder</label>
          <button className="btn">Add task</button>
        </form>
      )}
    </>
  );
}

function PatternSheet({ onClose, onSave }: { onClose: () => void; onSave: (p: PatternInput) => void }) {
  const { state } = useStore();
  const tomorrow = new Date(`${todayOf(state)}T12:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const [p, setP] = useState<PatternInput>({ rule: "weekly", days: [1, 2, 3, 4, 5], on: 2, off: 1, from: tomorrow.toISOString().slice(0, 10), start: "08:00", end: "12:00", type: "morning", caregiverId: null });
  const problem = patternProblem(state, p);
  const dates = previewPattern(state, p);
  const people = shiftPeople(state);
  return (
    <Sheet title="New repeating rota" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!problem) onSave(p); }}>
        <Segmented label="Repeats" value={p.rule} onChange={(rule: RotaRule) => setP({ ...p, rule })} options={(Object.keys(RULE_LABEL) as RotaRule[]).map((r) => ({ value: r, label: RULE_LABEL[r] }))} />
        {p.rule === "onoff" ? (
          <div className="grid-2">
            <div className="field"><label htmlFor="rp-on">Days on</label><input id="rp-on" type="number" min={1} max={14} className="input" value={p.on} onChange={(e) => setP({ ...p, on: Number(e.target.value) })} /></div>
            <div className="field"><label htmlFor="rp-off">Days off</label><input id="rp-off" type="number" min={1} max={14} className="input" value={p.off} onChange={(e) => setP({ ...p, off: Number(e.target.value) })} /></div>
          </div>
        ) : (
          <div className="field"><span className="label">On these days</span>
            <div className="row wrap" style={{ "--gap": "6px" } as React.CSSProperties}>
              {dayNames.map((d, i) => <button type="button" key={d} aria-pressed={p.days.includes(i)} onClick={() => setP({ ...p, days: p.days.includes(i) ? p.days.filter((x) => x !== i) : [...p.days, i].sort() })} className="btn sm" style={{ background: p.days.includes(i) ? "var(--blue)" : "var(--mist)", color: p.days.includes(i) ? "var(--paper)" : "var(--ink)", minWidth: 52 }}>{d}</button>)}
            </div>
          </div>
        )}
        <div className="grid-2">
          <div className="field"><label htmlFor="rp-from">Starting</label><input id="rp-from" type="date" className="input" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} /></div>
          <div className="field"><label htmlFor="rp-type">Shift type</label>
            <select id="rp-type" className="input" value={p.type} onChange={(e) => setP({ ...p, type: e.target.value as ShiftType })}>{SHIFT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select>
          </div>
          <div className="field"><label htmlFor="rp-s">Starts</label><input id="rp-s" type="time" className="input" value={p.start} onChange={(e) => setP({ ...p, start: e.target.value })} /></div>
          <div className="field"><label htmlFor="rp-e">Ends</label><input id="rp-e" type="time" className="input" value={p.end} onChange={(e) => setP({ ...p, end: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="rp-c">Caregiver</label>
          <select id="rp-c" className="input" value={p.caregiverId ?? ""} onChange={(e) => setP({ ...p, caregiverId: e.target.value || null })}>
            <option value="">Not assigned yet</option>
            {people.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.relation})</option>)}
          </select>
        </div>
        <section aria-labelledby="rp-prev" className="stack" style={{ "--gap": "6px" } as React.CSSProperties}>
          <h3 id="rp-prev" className="label">Next 6 weeks: {dates.length} {dates.length === 1 ? "shift" : "shifts"}</h3>
          {problem ? <p className="hint" role="alert">{problem}</p> : <p className="tiny" data-testid="rota-preview">{dates.map((d) => fmtShortDay(d)).join(", ")}</p>}
        </section>
        <button className="btn lg block" disabled={!!problem}>Save rota</button>
      </form>
    </Sheet>
  );
}

function ChangeSheet({ shift, onClose, onSave }: { shift: RotaShift; onClose: () => void; onSave: (scope: "one" | "after", ch: ShiftChange) => void }) {
  const { state } = useStore();
  const [scope, setScope] = useState<"one" | "after">("one");
  const [ch, setCh] = useState<ShiftChange>({ start: shift.start, end: shift.end, caregiverId: shift.caregiverId });
  const preview = scope === "after" ? previewSplit(state, shift.id, ch) : [];
  const blocked = ch.caregiverId !== shift.caregiverId ? shiftBlock(state, ch.caregiverId) : null; // Sprint 41, CC-171
  return (
    <Sheet title={`${TYPE_LABEL[shift.type]} shift, ${fmtShortDay(shift.date)}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!blocked) onSave(scope, ch); }}>
        <Segmented label="Change" value={scope} onChange={setScope} options={[{ value: "one", label: "Just this shift" }, { value: "after", label: "This and all after" }]} />
        <div className="grid-2">
          <div className="field"><label htmlFor="cs-s">Starts</label><input id="cs-s" type="time" className="input" value={ch.start} onChange={(e) => setCh({ ...ch, start: e.target.value })} /></div>
          <div className="field"><label htmlFor="cs-e">Ends</label><input id="cs-e" type="time" className="input" value={ch.end} onChange={(e) => setCh({ ...ch, end: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="cs-c">Caregiver</label>
          <select id="cs-c" className="input" value={ch.caregiverId ?? ""} onChange={(e) => setCh({ ...ch, caregiverId: e.target.value || null })}>
            <option value="">Uncovered</option>
            {shiftPeople(state).map((m) => <option key={m.id} value={m.id}>{m.name} ({m.relation})</option>)}
          </select>
          <span className="hint">The shift's open tasks go with it to whoever covers.</span>
          {blocked && <p className="hint cred-block" role="alert">{blocked}</p>}
        </div>
        {scope === "after" && (
          <table className="rota-preview" aria-label="What changes">
            <thead><tr><th scope="col">Date</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
            <tbody>{preview.map((r) => <tr key={r.date}><th scope="row">{fmtShortDay(r.date)}</th><td>{r.before}</td><td>{r.after}</td></tr>)}</tbody>
          </table>
        )}
        <button className="btn lg block" disabled={!!blocked}>Save change</button>
      </form>
    </Sheet>
  );
}

function AskSheet({ shift, onClose, onAsk }: { shift: RotaShift; onClose: () => void; onAsk: (to: string) => void }) {
  const { state } = useStore();
  const people = shiftPeople(state).filter((m) => m.id !== shift.unavailableBy);
  const [to, setTo] = useState(people[0]?.id ?? "");
  const blocked = shiftBlock(state, to); // Sprint 41, CC-171
  return (
    <Sheet title="Ask someone to cover" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (to && !blocked) onAsk(to); }}>
        <p className="muted">{TYPE_LABEL[shift.type]} shift, {fmtShortDay(shift.date)}, {fmtTime(shift.start)} to {fmtTime(shift.end)}. They can say yes or no.</p>
        <fieldset className="list flat" style={{ border: 0, padding: 0 }}>
          <legend className="sr-only">Who to ask</legend>
          {people.map((m) => (
            <label key={m.id} className="list-row" style={{ cursor: "pointer" }}>
              <span className="grow">{m.name} <span className="list-sub">· {m.relation}</span></span>
              <input type="radio" name="ask-to" checked={to === m.id} onChange={() => setTo(m.id)} style={{ width: 20, height: 20 }} />
            </label>
          ))}
        </fieldset>
        {blocked && <p className="hint cred-block" role="alert">{blocked}</p>}
        <button className="btn lg block" disabled={!to || !!blocked}>Send request</button>
      </form>
    </Sheet>
  );
}
