import { useEffect, useState } from "react";
import { Plus, Clock, History, AlertCircle, Pause, Play, Ban, Pill, ListChecks, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useStore } from "../../data/store";
import { nameOf } from "../../data/selectors";
import { PillArt, Sheet, Toggle, useToast, IconTile, taskIcons, Segmented, EmptyState } from "../../components/ui";
import { emptyCopy } from "../../components/emptyCopy";
import { fmtTime, uid } from "../../lib/time";
import type { Medication, CareTask } from "../../data/types";
import { SupplyRow } from "../../components/guardianEveryday";
import { StoppedMeds, TodayDoses } from "../../components/saferDoses";
import { stoppedLine, stoppedMatch } from "../../data/saferDoses";
import { MedHistorySheet, PrnLabel, RecordPrnSheet } from "../../components/asNeeded";
import { POC_NOTE } from "../../data/asNeeded";
import { AfterHospitalTag } from "../../components/nothingLeftBehind";
import { PharmacyLine } from "../../components/sprint47"; // Sprint 47, CC-107
import "./guardian.css";
import "../../components/sprint42-lists.css";
import { wouldHold } from "../../data/secondCheck"; // Sprint 52, CC-483
import { CheckedOn } from "../../components/s54Widgets"; // Sprint 54, CC-410
import { SecondCheckTag } from "../../components/sprint52"; // Sprint 52, CC-483
import { ReminderAsk, useNewItem } from "../../components/s62Widgets"; // Sprint 62, CC-577
import { CorrectionMarks } from "../../components/s59Widgets"; // Sprint 59, CC-351
import { SameNameNote, SameNameSheet } from "../../components/s65Widgets"; // Sprint 65, CC-595, CC-596
import { sameNameMatch } from "../../data/sameName"; // Sprint 65, CC-595

const blank = (): Medication => ({ id: uid("med"), name: "", strength: "", dose: "1 tablet", times: ["08:00"], instructions: "", prescriber: "", purpose: "", critical: false, paused: false, pill: { color: "#FFFFFF", shape: "round" }, history: [] });
const pillColors = ["#FFFFFF", "#F7C6A3", "#FFD966", "#D9E7FF", "#C9F0D5", "#F5C2D9"];
/** CC-338: the routine icon picker reads each icon by what it stands for, not by its file name. */
const iconNames: Record<string, string> = { coffee: "Coffee", droplets: "Washing", footprints: "Walk", utensils: "Meal", "glass-water": "Glass of water", phone: "Phone call", pill: "Medicine", heart: "Heart" };

/** CC-36 add medication · CC-37 edit/pause (guardian applies directly) · CC-43 high-priority flag · CC-44 recurring care tasks.
 *  CC-120 – CC-121: pills on hand, days left, refill requests. */
export default function Medications() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [edit, setEdit] = useState<{ med: Medication; isNew: boolean } | null>(null);
  const [history, setHistory] = useState<Medication | null>(null);
  // CC-242: recording a dose of an as-needed medicine.
  const [record, setRecord] = useState<Medication | null>(null);
  // Sprint 57, CC-536: "Add my own" on the empty care tasks list opens the routine form here.
  const [params, setParams] = useSearchParams();
  const [taskSheet, setTaskSheet] = useState(() => params.get("add") === "routine");
  useEffect(() => { if (params.get("add") === "routine") setParams({}, { replace: true }); }, [params, setParams]);
  // CC-246: stopping a medicine, and the "Add it again?" check for a stopped one's name.
  const [stop, setStop] = useState<Medication | null>(null);
  const [stopWhy, setStopWhy] = useState("");
  const [again, setAgain] = useState<{ med: Medication; stopped: Medication } | null>(null);
  // Sprint 65, CC-595: an active medicine already has this name.
  const [twin, setTwin] = useState<{ med: Medication; match: Medication } | null>(null);
  const addNew = (m: Medication) => { actions.saveMed(m, true); setEdit(null); setAgain(null); toast(`${m.name} added`); };

  useEffect(() => { actions.logView("medications"); }, [actions]);

  const active = state.meds.filter((m) => !m.stopped);
  const routines = state.tasks.filter((t) => t.recurrence !== "once");
  const addMed = () => setEdit({ med: blank(), isNew: true });
  // Sprint 62, CC-577: "Want a reminder for this?" for a medicine just added here.
  const fresh = useNewItem("med", state.meds.map((m) => m.id));

  return (
    <div className="page">
      <div className="page-head">
        <div><p className="page-kicker">Elder's plan</p><h1>Medicines & routines</h1></div>
        <button className="btn" onClick={addMed}><Plus size={18} /> Add medicine</button>
      </div>
      <ReminderAsk kind="med" itemId={fresh.itemId} onDone={fresh.done} />
      {/* Sprint 54, CC-410: when the list was last confirmed. */}
      <CheckedOn k="medicines" />

      <label className="row wrap small" style={{ "--gap": "8px", marginTop: -8 } as React.CSSProperties}>
        <span className="muted">Remind me when a medicine has</span>
        <select className="input" style={{ width: "auto", minHeight: 36, padding: "0 10px" }} value={state.settings.refillAlertDays} onChange={(e) => { actions.settings({ refillAlertDays: Number(e.target.value) }); toast(`Refill reminders at ${e.target.value} days`); }} aria-label="Days of supply left before a refill reminder">
          {Array.from({ length: 12 }, (_, i) => i + 3).map((d) => <option key={d} value={d}>{d} days</option>)}
        </select>
        <span className="muted">left</span>
      </label>

      {/* CC-336: with no medicines on the list, say what goes here and open the same form as Add medicine. */}
      {active.length === 0 && <EmptyState icon={Pill} {...emptyCopy("meds", true)} onAction={addMed} />}

      {active.length > 0 && <div className="grid-2">
        {active.map((m) => (
          <article key={m.id} id={`med-card-${m.id}`} tabIndex={-1} aria-label={`${m.name} ${m.strength}`} className="panel stack" style={{ "--gap": "12px", opacity: m.paused ? 0.6 : 1 } as React.CSSProperties}>
            <div className="med-card">
              <PillArt med={m} size={56} />
              <div className="grow">
                <div className="row wrap" style={{ "--gap": "6px" } as React.CSSProperties}>
                  <h2 className="t-sm">{m.name} {m.strength}<AfterHospitalTag med={m} /><SecondCheckTag medId={m.id} /></h2>
                  {m.critical && <span className="badge red"><AlertCircle size={13} /> High priority</span>}
                  {m.paused && <span className="badge">Paused</span>}
                </div>
                <p className="muted small">{m.purpose} · {m.dose} · {m.prescriber}</p>
              </div>
            </div>
            {m.prn ? <PrnLabel med={m} /> : <div className="timechips">{m.times.map((t) => <span key={t} className="timechip"><Clock size={14} /> {fmtTime(t)}</span>)}</div>}
            <SameNameNote med={m} />
            <p className="small">{m.instructions}</p>
            {/* Sprint 59, CC-351: corrected instructions keep the original visible, with who and when. */}
            <CorrectionMarks kind="med" itemId={m.id} ask />
            <SupplyRow med={m} state={state} />
            <PharmacyLine med={m} canEdit />
            <div className="row wrap" style={{ "--gap": "8px" } as React.CSSProperties}>
              {m.prn && !m.paused && <button className="btn sm" onClick={() => setRecord(m)} aria-label={`Record dose: ${m.name}`}><Pill size={14} /> Record dose</button>}
              <button className="btn sm secondary" onClick={() => setEdit({ med: structuredClone(m), isNew: false })}>Edit</button>
              <button className="btn sm plain" onClick={() => { actions.saveMed({ ...m, paused: !m.paused }, false); toast(m.paused ? `${m.name} resumed` : `${m.name} paused`); }}>{m.paused ? <><Play size={14} /> Resume</> : <><Pause size={14} /> Pause</>}</button>
              <button className="btn sm ghost" onClick={() => setHistory(m)}><History size={15} /> History</button>
              <button className="btn sm ghost" onClick={() => { setStopWhy(""); setStop(m); }} aria-label={`Stop ${m.name}`}><Ban size={15} /> Stop</button>
            </div>
          </article>
        ))}
      </div>}

      <StoppedMeds />

      {active.length > 0 && <TodayDoses />}

      <section className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
        <div className="section-head"><h2 className="section-title">Daily routines</h2><button className="btn sm secondary" onClick={() => setTaskSheet(true)}><Plus size={16} /> Add routine</button></div>
        {routines.length === 0 && <EmptyState icon={ListChecks} {...emptyCopy("routines", true)} onAction={() => setTaskSheet(true)} />}
        {routines.length > 0 && <div className="list">
          {routines.map((t) => (
            <div key={t.id} className="list-row has-icon">
              <IconTile icon={taskIcons[t.icon] ?? ListChecks} color="var(--care)" />
              <span className="grow"><span className="list-title" style={{ display: "block" }}>{t.title}</span><span className="list-sub">{fmtTime(t.time)} · {t.recurrence === "daily" ? "Every day" : t.recurrence === "weekdays" ? "Weekdays" : "Weekends"} · {t.assignee === "caregiver" ? "Caregiver on shift" : t.assignee === "elder" ? "Elder" : nameOf(state, t.assignee)}</span></span>
            </div>
          ))}
        </div>}
      </section>

      {edit && !again && !twin && <MedForm med={edit.med} isNew={edit.isNew} onClose={() => setEdit(null)} onSave={(m) => {
        const was = edit.isNew ? stoppedMatch(state, m.name) : undefined;
        const there = edit.isNew ? sameNameMatch(state, m.name) : undefined;
        if (there) { setTwin({ med: m, match: there }); return; }
        if (was) { setAgain({ med: m, stopped: was }); return; }
        if (edit.isNew) { addNew(m); return; }
        const held = wouldHold(state, m, false);
        actions.saveMed(m, false); setEdit(null); toast(held ? `${m.name}: the dose change is waiting for a second check` : `${m.name} updated`);
      }} />}
      {twin && (
        <SameNameSheet med={twin.med} match={twin.match} onClose={() => { setTwin(null); setEdit(null); }}
          onOpen={() => { const id = twin.match.id; setTwin(null); setEdit(null); requestAnimationFrame(() => { const el = document.getElementById(`med-card-${id}`); el?.scrollIntoView({ block: "center" }); el?.focus({ preventScroll: true }); }); }}
          onKept={() => { toast(`${twin.med.name} added. Both show the reason`); setTwin(null); setEdit(null); }} />
      )}
      {again && (
        <Sheet title="Add it again?" onClose={() => setAgain(null)}>
          <div className="stack">
            <p>This was stopped on {stoppedLine(state, again.stopped).replace(/^Stopped on /, "")}. Add it again?</p>
            {again.stopped.stopped?.reason && <p className="small muted">Reason it was stopped: {again.stopped.stopped.reason}</p>}
            <div className="row wrap" style={{ "--gap": "8px" } as React.CSSProperties}>
              <button className="btn" onClick={() => addNew(again.med)}>Add it again</button>
              <button className="btn plain" onClick={() => { setAgain(null); setEdit(null); }}>Don't add</button>
            </div>
          </div>
        </Sheet>
      )}
      {stop && (
        <Sheet title={`Stop ${stop.name}?`} onClose={() => setStop(null)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); actions.stopMed(stop.id, stopWhy); setStop(null); toast(`${stop.name} stopped`); }}>
            <p>It moves to the Stopped list with today's date and your name, and its reminders end. Pause instead if it's only for a while.</p>
            <div className="field"><label htmlFor="stop-why">Why (optional)</label><input id="stop-why" className="input" value={stopWhy} onChange={(e) => setStopWhy(e.target.value)} placeholder="e.g. Doctor stopped it" /></div>
            <button className="btn block">Stop {stop.name}</button>
          </form>
        </Sheet>
      )}
      {/* CC-245: the last 14 days of doses, then the changes. */}
      {history && <MedHistorySheet medId={history.id} onClose={() => setHistory(null)} />}
      {record && <RecordPrnSheet med={record} onClose={() => setRecord(null)} />}
      {taskSheet && <TaskForm onClose={() => setTaskSheet(false)} onSave={(t) => { actions.addTask(t); setTaskSheet(false); toast("Routine added"); }} />}
    </div>
  );
}

function MedForm({ med, isNew, onClose, onSave }: { med: Medication; isNew: boolean; onClose: () => void; onSave: (m: Medication) => void }) {
  const [m, setM] = useState(med);
  const set = <K extends keyof Medication>(k: K, v: Medication[K]) => setM({ ...m, [k]: v });
  // CC-241: "As needed" has no times: the label's limits instead, either of which may be left blank.
  const prn = !!m.prn;
  const whole = (v?: number) => v === undefined || (Number.isInteger(v) && v > 0 && v <= 48);
  const valid = m.name.trim() && m.strength.trim() && m.dose.trim()
    && (prn ? whole(m.prn?.minHours) && whole(m.prn?.max24h) : m.times.length > 0 && m.times.every((t) => /^\d{2}:\d{2}$/.test(t)));
  const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
  const setLimit = (k: "minHours" | "max24h", v: string) => setM({ ...m, prn: { ...(m.prn ?? { by: "", at: "" }), [k]: num(v) } });
  return (
    <Sheet title={isNew ? "Add a medicine" : `Edit ${med.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(m); }}>
        <div className="grid-2">
          <div className="field"><label htmlFor="m-name">Name</label><input id="m-name" className="input" required value={m.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Lisinopril" /></div>
          <div className="field"><label htmlFor="m-str">Strength</label><input id="m-str" className="input" required value={m.strength} onChange={(e) => set("strength", e.target.value)} placeholder="e.g. 10 mg" /></div>
          <div className="field"><label htmlFor="m-dose">Dose</label><input id="m-dose" className="input" required value={m.dose} onChange={(e) => set("dose", e.target.value)} /></div>
          <div className="field"><label htmlFor="m-pur">What it's for</label><input id="m-pur" className="input" value={m.purpose} onChange={(e) => set("purpose", e.target.value)} placeholder="e.g. Blood pressure" /></div>
        </div>
        <Segmented label="When it's taken" value={prn ? "prn" : "scheduled"} onChange={(v) => setM(v === "prn" ? { ...m, prn: m.prn ?? med.prn ?? { by: "", at: "" } } : { ...m, prn: undefined, times: m.times.length ? m.times : med.times.length ? med.times : ["08:00"] })} options={[{ value: "scheduled", label: "Scheduled" }, { value: "prn", label: "As needed" }]} />
        {prn ? (
          <div className="stack prn-fields" style={{ "--gap": "8px" } as React.CSSProperties}>
            <p className="small muted">No reminders. Copy the limits from the pharmacy label, or leave them blank.</p>
            <div className="grid-2">
              <div className="field"><label htmlFor="m-min">Hours apart, from the label</label><input id="m-min" className="input" type="number" inputMode="numeric" min={1} max={48} value={m.prn?.minHours ?? ""} onChange={(e) => setLimit("minHours", e.target.value)} placeholder="e.g. 4" /></div>
              <div className="field"><label htmlFor="m-max">Most in 24 hours, from the label</label><input id="m-max" className="input" type="number" inputMode="numeric" min={1} max={48} value={m.prn?.max24h ?? ""} onChange={(e) => setLimit("max24h", e.target.value)} placeholder="e.g. 3" /></div>
            </div>
            {!m.prn?.minHours && !m.prn?.max24h && <p className="small">Label limits not entered. Circle Care won't warn about timing for this medicine.</p>}
            <p className="tiny muted">{POC_NOTE}</p>
          </div>
        ) : (
        <div className="field">
          <span className="label">Times</span>
          <div className="row wrap" style={{ "--gap": "8px" } as React.CSSProperties}>
            {m.times.map((t, i) => (
              <span key={i} className="row" style={{ "--gap": "4px" } as React.CSSProperties}>
                <input type="time" className="input" style={{ width: 140 }} value={t} onChange={(e) => set("times", m.times.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Time ${i + 1}`} />
                {m.times.length > 1 && <button type="button" className="btn sm plain" aria-label="Remove time" onClick={() => set("times", m.times.filter((_, j) => j !== i))}><X size={16} aria-hidden="true" /></button>}
              </span>
            ))}
            <button type="button" className="btn sm secondary" onClick={() => set("times", [...m.times, "12:00"])}><Plus size={14} /> Time</button>
          </div>
        </div>
        )}
        <div className="field"><label htmlFor="m-ins">Instructions</label><input id="m-ins" className="input" value={m.instructions} onChange={(e) => set("instructions", e.target.value)} placeholder="e.g. Take with food" /></div>
        <div className="field"><label htmlFor="m-pre">Prescriber</label><input id="m-pre" className="input" value={m.prescriber} onChange={(e) => set("prescriber", e.target.value)} /></div>
        <div className="field">
          <span className="label">How it looks</span>
          <div className="row wrap">
            <Segmented label="Shape" value={m.pill.shape} onChange={(v) => set("pill", { ...m.pill, shape: v })} options={[{ value: "round", label: "Round" }, { value: "oval", label: "Oval" }, { value: "capsule", label: "Capsule" }]} />
            <div className="row" style={{ "--gap": "6px" } as React.CSSProperties} role="group" aria-label="Color">
              {pillColors.map((c) => <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={m.pill.color === c} onClick={() => set("pill", { ...m.pill, color: c })} style={{ width: 28, height: 28, borderRadius: "50%", background: c, border: m.pill.color === c ? "3px solid var(--blue)" : "1px solid var(--line)", cursor: "pointer" }} />)}
            </div>
            <PillArt med={m} size={44} />
          </div>
        </div>
        <label className="list-row panel flat" style={{ padding: "12px 16px" }}>
          <span className="grow"><b>High priority</b><span className="list-sub" style={{ display: "block" }}>Missed doses escalate twice as fast and are marked critical.</span></span>
          <Toggle checked={m.critical} onChange={(v) => set("critical", v)} label="High priority" />
        </label>
        <button className="btn lg block" disabled={!valid}>{isNew ? (prn ? "Add as needed" : "Add to schedule") : "Save changes"}</button>
        <p className="hint center">The change is logged and Elder will see it in “Updates about me”.</p>
      </form>
    </Sheet>
  );
}

function TaskForm({ onClose, onSave }: { onClose: () => void; onSave: (t: Omit<CareTask, "id">) => void }) {
  const [t, setT] = useState<Omit<CareTask, "id">>({ title: "", icon: "heart", time: "11:00", recurrence: "daily", assignee: "caregiver" });
  return (
    <Sheet title="Add a routine" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (t.title.trim()) onSave(t); }}>
        <div className="field"><label htmlFor="t-title">What</label><input id="t-title" className="input" required value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} placeholder="e.g. Afternoon stretches" /></div>
        <div className="grid-2">
          <div className="field"><label htmlFor="t-time">When</label><input id="t-time" type="time" className="input" value={t.time} onChange={(e) => setT({ ...t, time: e.target.value })} /></div>
          <div className="field"><label htmlFor="t-rec">Repeats</label><select id="t-rec" className="input" value={t.recurrence} onChange={(e) => setT({ ...t, recurrence: e.target.value as CareTask["recurrence"] })}><option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="weekends">Weekends</option></select></div>
        </div>
        <div className="field"><label htmlFor="t-who">Who</label><select id="t-who" className="input" value={t.assignee} onChange={(e) => setT({ ...t, assignee: e.target.value })}><option value="caregiver">Caregiver on shift</option><option value="elder">Elder</option></select></div>
        <div className="field"><span className="label">Icon</span><div className="row wrap" style={{ "--gap": "8px" } as React.CSSProperties}>{Object.entries(taskIcons).map(([k, I]) => <button type="button" key={k} aria-label={iconNames[k] ?? k} aria-pressed={t.icon === k} onClick={() => setT({ ...t, icon: k })} className="icon-tile icon-pick"><I size={20} aria-hidden="true" /></button>)}</div></div>
        <button className="btn lg block" disabled={!t.title.trim()}>Add routine</button>
      </form>
    </Sheet>
  );
}
