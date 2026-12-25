// Sprint 65: small pieces that sit on existing screens. The morning card (CC-591, CC-592), the weekly rest check's card
// and its offer of cover (CC-593, CC-594), Elder's food and moving notes on a visit day (CC-588, CC-598), the allergies
// on a grocery run (CC-588), Leave by (CC-589), the same-name check and note on a medicine (CC-595, CC-596), and a
// pasted hospital list (CC-609, CC-610). Every rule lives in the data modules; these show what they allow.

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Armchair, CalendarHeart, Car, ClipboardPaste, Footprints, ListChecks, Phone, Pill, Plus, Soup, Sunrise, Trash2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId } from "../data/selectors";
import { ASK_LINE, type DischargeInput } from "../data/medChanges";
import * as food from "../data/foodNotes";
import * as leave from "../data/leaveBy";
import * as morning from "../data/morningCard";
import * as moves from "../data/moveNotes";
import * as paste from "../data/pasteMeds";
import * as rest from "../data/restCheck";
import * as twin from "../data/sameName";
import type { Appointment, ComingHome, ErrandRun, FoodNote, Medication, RestLevel } from "../data/types";
import { fmtTime } from "../lib/time";
import { ClosingRing } from "./ring";
import { MotionIcon, Segmented, Sheet, useToast } from "./ui";
// sprint65.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-591, CC-592: the morning card                                                                                 */
/* ---------------------------------------------------------------------------------------------------------------- */

/** `onOpen` is Caregiver Today's own jump to Now; elsewhere Open Today goes to the page that holds the day. */
export function MorningCard({ onOpen, to }: { onOpen?: () => void; to?: string }) {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const card = morning.morningCard(state, meId(state.persona));
  if (!card) return null;
  const col = (icon: typeof Pill, title: string, lines: { key: string; time: string; text: string; done?: boolean }[]) => lines.length > 0 && (
    <div className="s65-am-col">
      <h3 className="s65-am-h"><MotionIcon icon={icon} size={18} /> {title}</h3>
      <ul className="s65-am-list">
        {lines.map((l) => (
          <li key={l.key} className={l.done ? "done" : ""}><span className="s65-am-t">{l.time === "23:59" ? "Any time" : fmtTime(l.time)}</span> <span className="s65-am-x">{l.text}{l.done && <span className="s65-am-ok"> Given</span>}</span></li>
        ))}
      </ul>
    </div>
  );
  return (
    <section className="panel s65-am" aria-labelledby="s65-am-h" data-testid="morning-card">
      <div className="s65-am-head">
        {card.doses.length > 0 ? (
          <ClosingRing className="s65-am-ring" size={64} stroke={7} glow total={card.doses.length} done={card.given} label={morning.ringLabel(card)}>
            <b className="s65-am-count">{card.given}/{card.doses.length}</b>
          </ClosingRing>
        ) : <span className="s52-badge s65-am-sun" aria-hidden="true"><MotionIcon icon={Sunrise} size={24} /></span>}
        <h2 id="s65-am-h" className="s65-am-title">{morning.MORNING_TITLE}</h2>
      </div>
      <div className="s65-am-cols">
        {col(Pill, "Doses", card.doses.map((d) => ({ key: d.key, time: d.time, text: d.name, done: d.given })))}
        {col(ListChecks, "My tasks", card.tasks.map((t) => ({ key: t.key, time: t.time, text: t.title })))}
        {card.visits.length > 0 && (
          <div className="s65-am-col">
            <h3 className="s65-am-h"><MotionIcon icon={CalendarHeart} size={18} /> Visits</h3>
            <ul className="s65-am-list">{card.visits.map((v) => <li key={v.key}><span className="s65-am-x">{v.title}</span></li>)}</ul>
          </div>
        )}
      </div>
      <div className="s65-row">
        {(onOpen || to) && <button type="button" className="btn sm" onClick={() => (onOpen ? onOpen() : nav(to!))}>{morning.OPEN_TODAY}</button>}
        <button type="button" className="btn sm plain" onClick={() => actions.hideMorning()}>{morning.HIDE}</button>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-593, CC-594: the weekly rest check                                                                            */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Our own three faces: eyes open and a smile, level, and eyes closed. Drawn, so the label always carries the meaning. */
export function RestFace({ level, size = 34 }: { level: RestLevel; size?: number }) {
  return (
    <svg className={`s65-face ${level}`} width={size} height={size} viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <circle cx="20" cy="20" r="16" />
      {level === "worn" ? <g className="s65-eyes"><path d="M11 17.5q3 2.6 6 0" /><path d="M23 17.5q3 2.6 6 0" /></g>
        : <g className="s65-eyes"><path d="M14.5 15.5v2.6" /><path d="M25.5 15.5v2.6" /></g>}
      {level === "rested" ? <path d="M13 23.5q7 7 14 0" /> : level === "okay" ? <path d="M14 26h12" /> : <path d="M16 27.5q4-2.6 8 0" />}
    </svg>
  );
}

/** One card on the chosen day. After the lowest answer it offers cover, once, with nothing filled in. */
export function RestCheckCard() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const me = meId(state.persona);
  const [offer, setOffer] = useState(false);
  const offerRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (offer) offerRef.current?.focus(); }, [offer]);
  if (!state.persona || state.persona === "elder") return null;
  if (offer) {
    return (
      <section className="panel s65-rest" aria-labelledby="s65-offer-h" data-testid="rest-offer">
        <h2 id="s65-offer-h" className="s65-rest-q" tabIndex={-1} ref={offerRef}>{rest.OFFER_TITLE}</h2>
        <p className="s65-line">{rest.OFFER_BODY}</p>
        <div className="s65-row">
          <button type="button" className="btn sm" onClick={() => { setOffer(false); nav(rest.coverPath(state, me)); }}>{rest.ASK_COVER}</button>
          <button type="button" className="btn sm secondary" onClick={() => setOffer(false)}>{rest.NOT_NOW}</button>
        </div>
      </section>
    );
  }
  if (!rest.cardShows(state, me)) return null;
  const pick = (l: RestLevel) => { actions.answerRestCheck(l); if (l === "worn") setOffer(true); else toast("Saved, just for you"); };
  return (
    <section className="panel s65-rest" aria-labelledby="s65-rest-h" data-testid="rest-card">
      <h2 id="s65-rest-h" className="s65-rest-q"><MotionIcon icon={Armchair} size={22} color="var(--care)" /> {rest.QUESTION}</h2>
      <div className="s65-faces">
        {rest.LEVELS.map((l) => <button key={l.key} type="button" className="s65-face-btn" onClick={() => pick(l.key)}><RestFace level={l.key} /><span>{l.label}</span></button>)}
      </div>
      <div className="s65-row">
        <button type="button" className="btn sm plain" onClick={() => actions.answerRestCheck()}>{rest.SKIP}</button>
        <span className="tiny s65-only">Only you see this.</span>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-588, CC-598: Elder's food and moving notes, on a visit day                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The type in words first, so a screen reader says "Allergy, peanuts" and colour is never the only sign. */
export function FoodLine({ n }: { n: Pick<FoodNote, "kind" | "text"> }) {
  return <span className="s65-food-line"><span className={`s65-kind ${n.kind}`}>{food.kindLabel(n.kind)}<span className="sr-only">, </span></span> <span className="s65-food-text">{n.text}</span></span>;
}

export function VisitFoodNotes() {
  const { state } = useStore();
  const p = state.persona;
  if (!p || p === "elder") return null;
  const notes = food.visibleNotes(state, meId(p));
  if (!notes.length) return null;
  return (
    <section className="panel s65-visit" aria-labelledby="s65-food-h" data-testid="visit-food">
      <div className="s65-visit-head"><h2 id="s65-food-h" className="notes-h"><MotionIcon icon={Soup} size={20} color="var(--elder)" /> {food.HELPER_TITLE}</h2><Link className="link small" to={`/app/${p}/food-notes`} aria-label="Open Elder's food notes">Open</Link></div>
      <ul className="s65-food">{notes.map((n) => <li key={n.id}><FoodLine n={n} /></li>)}</ul>
      <p className="tiny s65-line">{food.ASK_IF_UNSURE}</p>
    </section>
  );
}

export function VisitMoveNotes() {
  const { state } = useStore();
  const p = state.persona;
  if (!p || p === "elder") return null;
  const notes = moves.helperMoves(state, meId(p));
  if (!notes.length) return null;
  return (
    <section className="panel s65-visit s65-move-card" aria-labelledby="s65-move-h" data-testid="visit-moves">
      <h2 id="s65-move-h" className="notes-h"><MotionIcon icon={Footprints} size={20} color="var(--care)" /> {moves.MOVE_TITLE}</h2>
      <dl className="s65-moves">{notes.map((n) => <div key={n.key}><dt>{moves.partTitle(n.key)}</dt><dd>{n.text}</dd></div>)}</dl>
      <p className="tiny s65-line">{moves.OWN_WORDS}</p>
    </section>
  );
}

/** On the runner's own grocery list, and nobody else's. */
export function ErrandFoodNotes({ run }: { run: Pick<ErrandRun, "by" | "place"> }) {
  const { state } = useStore();
  const p = state.persona;
  const notes = p ? food.runNotes(state, meId(p), run) : null;
  if (!notes) return null;
  return (
    <div className={`s65-run ${notes.allergies.length ? "allergy" : ""}`} data-testid="errand-food">
      {notes.allergies.length > 0 && (
        <>
          <p className="s65-run-h"><b>{food.CHECK_LABELS}</b></p>
          <ul className="s65-food">{notes.allergies.map((n) => <li key={n.id}><FoodLine n={n} /></li>)}</ul>
        </>
      )}
      {notes.others > 0 && <Link className="link small" to={`/app/${p}/food-notes`}>See what else Elder likes and doesn't</Link>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-589: Leave by                                                                                                 */
/* ---------------------------------------------------------------------------------------------------------------- */

export function LeaveBy({ appt }: { appt: Pick<Appointment, "date" | "time" | "travelMin"> }) {
  const text = leave.leaveByText(appt);
  return text ? <span className="s65-leave"><MotionIcon icon={Car} size={16} /> {text}</span> : null;
}

/** Travel time as typed. The form keeps the text so a wrong number stays in the box beside its message. */
export function TravelField({ value, onChange, problem }: { value: string; onChange: (v: string) => void; problem?: string }) {
  return (
    <div className="field">
      <label htmlFor="ap-travel">Travel time in minutes (optional)</label>
      <input id="ap-travel" className="input" inputMode="numeric" autoComplete="off" value={value} placeholder="e.g. 40" aria-invalid={!!problem} aria-describedby={problem ? "ap-travel-p" : "ap-travel-h"} onChange={(e) => onChange(e.target.value)} />
      {problem ? <p id="ap-travel-p" className="s65-problem" role="alert">{problem}</p> : <p id="ap-travel-h" className="tiny">Whoever drives sees when to leave.</p>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-595, CC-596: the same name twice                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

export function SameNameSheet({ med, match, onOpen, onKept, onClose }: { med: Medication; match: Medication; onOpen: () => void; onKept: () => void; onClose: () => void }) {
  const { actions } = useStore();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const card = useRef<HTMLParagraphElement>(null);
  const box = useRef<HTMLInputElement>(null);
  // AC3: focus moves to the message, then to the reason when it's asked for.
  useEffect(() => { (asking ? box.current : card.current)?.focus(); }, [asking]);
  const keep = () => {
    const p = twin.reasonProblem(reason);
    setProblem(p);
    if (p) { box.current?.focus(); return; }
    actions.keepBothMeds(med, reason);
    onKept();
  };
  return (
    <Sheet title={twin.SAME_NAME} onClose={onClose}>
      <div className="stack" style={gap("12px")} data-testid="same-name">
        <p ref={card} tabIndex={-1} className="s65-twin"><b>{match.name} {match.strength}</b> is there already. {twin.SAME_NAME_BODY}</p>
        {asking ? (
          <form className="stack" style={gap("10px")} noValidate onSubmit={(e) => { e.preventDefault(); keep(); }}>
            <div className="field">
              <label htmlFor="twin-why">{twin.REASON_LABEL}</label>
              <input id="twin-why" ref={box} className="input" maxLength={twin.REASON_MAX} value={reason} placeholder={twin.REASON_PLACEHOLDER} aria-invalid={!!problem} aria-describedby={problem ? "twin-p" : undefined} onChange={(e) => { setReason(e.target.value); setProblem(null); }} />
              {problem && <p id="twin-p" className="s65-problem" role="alert">{problem}</p>}
            </div>
            <div className="s65-row">
              <button type="submit" className="btn">{twin.KEEP_BOTH}</button>
              <button type="button" className="btn plain" onClick={onClose}>Don't add</button>
            </div>
          </form>
        ) : (
          <div className="s65-row">
            <button type="button" className="btn" onClick={onOpen}>{twin.OPEN_IT}</button>
            <button type="button" className="btn secondary" onClick={() => setAsking(true)}>{twin.ADD_ANYWAY}</button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export function SameNameNote({ med }: { med: Medication }) {
  const { state } = useStore();
  const why = twin.sameNameNote(state, meId(state.persona), med);
  if (!why) return null;
  return <p className="s65-same small"><span className="s65-tag">{twin.NOTE_TAG}</span> {why} <span className="tiny">{twin.sameNameWho(state, med)}</span></p>;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-609, CC-610: paste the hospital's list                                                                        */
/* ---------------------------------------------------------------------------------------------------------------- */

export function PasteMedList({ plan }: { plan: ComingHome }) {
  const [open, setOpen] = useState(false);
  if (plan.discharge?.confirmedAt || paste.roomOn(plan) <= 0) return null;
  return (
    <>
      <button type="button" className="btn secondary" onClick={() => setOpen(true)}><MotionIcon icon={ClipboardPaste} size={18} /> Paste a list</button>
      {open && <PasteSheet plan={plan} onClose={() => setOpen(false)} />}
    </>
  );
}

const AskPharmacist = (): ReactNode => <p className="nlb-ask small"><MotionIcon icon={Phone} size={16} /> {ASK_LINE}</p>;

function PasteSheet({ plan, onClose }: { plan: ComingHome; onClose: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [text, setText] = useState("");
  const [sample, setSample] = useState(false);
  const [rows, setRows] = useState<paste.PastedRow[] | null>(null);
  const left = useRef<HTMLParagraphElement>(null);
  const room = paste.roomOn(plan);
  const read = () => {
    // The words are dropped as soon as they're read; only the rows stay, and only while this sheet is open.
    setRows(paste.parseMedList(text));
    setText("");
    requestAnimationFrame(() => left.current?.focus());
  };
  const set = (id: string, change: Partial<paste.PastedRow>) => setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...change } : r)));
  if (!rows) {
    return (
      <Sheet title="Paste the hospital's list" onClose={onClose}>
        <form className="stack" style={gap("12px")} onSubmit={(e) => { e.preventDefault(); if (text.trim()) read(); }}>
          <p className="s65-line">One medicine on each line works best. The list is read on this device and nothing is sent anywhere.</p>
          <label className="field" htmlFor="pm-text"><span>Medicine list{sample && <span className="s65-tag s65-tag-in">{paste.SAMPLE_LABEL}</span>}</span>
            <textarea id="pm-text" className="input" rows={7} maxLength={paste.PASTE_MAX} value={text} spellCheck={false} onChange={(e) => { setText(e.target.value); setSample(false); }} />
          </label>
          <AskPharmacist />
          <div className="s65-row">
            <button type="submit" className="btn" disabled={!text.trim()}>Read the list</button>
            <button type="button" className="btn plain" onClick={() => { setText(paste.SAMPLE_LIST); setSample(true); }}>Use the sample list</button>
          </div>
        </form>
      </Sheet>
    );
  }
  const meds = paste.medsOf(rows);
  const tooMany = meds.length > room;
  return (
    <Sheet title="Check each line" onClose={onClose}>
      <div className="stack" style={gap("12px")} data-testid="paste-review">
        <p className="s65-line">Compare each line with the papers. Nothing is added until you say so.</p>
        <p ref={left} tabIndex={-1} className={`s65-left${paste.leftCount(rows) ? " todo" : ""}`} role="status" aria-live="polite">{paste.leftLine(rows)}</p>
        <ol className="s65-rows">
          {rows.map((r) => <PastedLine key={r.id} row={r} dupe={!r.skipped && paste.onHospitalList(plan, r.med.name)} onChange={(c) => set(r.id, c)} />)}
        </ol>
        <AskPharmacist />
        {tooMany && <p className="s65-problem" role="alert">There's room for {room} more on the hospital list.</p>}
        <div className="s65-row">
          <button type="button" className="btn" disabled={!paste.canContinue(rows, room)} onClick={() => { actions.addDischargeMeds(plan.id, meds); onClose(); toast(`${meds.length} ${meds.length === 1 ? "medicine" : "medicines"} added to the hospital list`); }}>
            Add {meds.length || ""} to the hospital list
          </button>
          <button type="button" className="btn plain" onClick={() => { setRows(null); setSample(false); }}>Start over</button>
        </div>
      </div>
    </Sheet>
  );
}

function PastedLine({ row, dupe, onChange }: { row: paste.PastedRow; dupe: boolean; onChange: (c: Partial<paste.PastedRow>) => void }) {
  const base = useId();
  const [edit, setEdit] = useState(false);
  const m = row.med;
  const problem = paste.rowProblem(row);
  const put = (c: Partial<DischargeInput>) => onChange({ med: { ...m, ...c } });
  const times = m.times.length ? m.times : [""];
  // A read line that still needs a time opens its times at once; one that wasn't read opens when Guardian picks Fill it in.
  const form = !row.skipped && (edit || (row.read && !!problem));
  if (row.skipped) {
    return (
      <li className="s65-pasted skipped">
        <p className="s65-pasted-line">{row.line}</p>
        <div className="s65-row"><span className="s65-tag">{paste.NOT_A_MED}</span><button type="button" className="btn sm plain" onClick={() => onChange({ skipped: false })} aria-label={`Put back: ${row.line}`}>Put it back</button></div>
      </li>
    );
  }
  return (
    <li className={`s65-pasted ${problem ? "todo" : "ok"}`}>
      <p className="s65-pasted-line"><span className="tiny">On the list:</span> {row.line}</p>
      {!row.read && <p className="s65-pasted-why"><span className="s65-tag warn">{paste.NOT_READ}</span> {row.why}</p>}
      {row.read && !form && <p className="s65-pasted-got"><b>{m.name}</b> {m.status === "stop" ? "Stop" : [m.strength, m.dose, m.times.map((t) => fmtTime(t)).join(", ")].filter(Boolean).join(", ")}</p>}
      {row.read && problem && <p className="s65-problem">{problem}</p>}
      {dupe && <p className="s65-problem">This name is on the hospital list already.</p>}
      {form && (
        <div className="stack s65-pasted-form" style={gap("10px")}>
          <Segmented<DischargeInput["status"]> label="Take or stop" value={m.status} onChange={(v) => put({ status: v })} options={[{ value: "take", label: "Take" }, { value: "stop", label: "Stop" }]} />
          <div className="field"><label htmlFor={`${base}-n`}>Medicine name</label><input id={`${base}-n`} className="input" maxLength={60} value={m.name} onChange={(e) => put({ name: e.target.value })} /></div>
          {m.status === "take" && (
            <>
              <div className="s65-two">
                <div className="field"><label htmlFor={`${base}-s`}>Strength</label><input id={`${base}-s`} className="input" maxLength={30} value={m.strength} onChange={(e) => put({ strength: e.target.value })} /></div>
                <div className="field"><label htmlFor={`${base}-d`}>Dose</label><input id={`${base}-d`} className="input" maxLength={30} value={m.dose} onChange={(e) => put({ dose: e.target.value })} /></div>
              </div>
              <fieldset className="field s65-times"><legend>Times</legend>
                {times.map((t, i) => (
                  <div key={i} className="s65-row">
                    <input className="input" type="time" aria-label={`Time ${i + 1} for ${m.name || "this medicine"}`} value={t} onChange={(e) => put({ times: times.map((x, j) => (j === i ? e.target.value : x)) })} />
                    {times.length > 1 && <button type="button" className="btn plain sm" aria-label={`Remove time ${i + 1}`} onClick={() => put({ times: times.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>}
                  </div>
                ))}
                {times.length < 4 && <button type="button" className="btn plain sm" onClick={() => put({ times: [...times, ""] })}><Plus size={16} aria-hidden="true" /> Add a time</button>}
              </fieldset>
            </>
          )}
          {!row.read && (
            <button type="button" className="btn sm" disabled={!!paste.rowProblem({ ...row, read: true })} onClick={() => { onChange({ read: true }); setEdit(false); }}>This line is right now</button>
          )}
          {row.read && edit && !problem && <button type="button" className="btn sm" onClick={() => setEdit(false)}>Done</button>}
        </div>
      )}
      <div className="s65-row">
        {!form && <button type="button" className="btn sm secondary" onClick={() => setEdit(true)} aria-label={`${row.read ? "Change" : "Fill in"}: ${row.line}`}>{row.read ? "Change" : "Fill it in"}</button>}
        <button type="button" className="btn sm plain" onClick={() => { setEdit(false); onChange({ skipped: true }); }} aria-label={`${paste.NOT_A_MED}: ${row.line}`}>{paste.NOT_A_MED}</button>
      </div>
    </li>
  );
}
