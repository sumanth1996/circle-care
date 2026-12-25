// Sprint 65: Morning Card, Food & Moving Notes, Sitter Link. The pages: Elder's food notes (CC-587), How to help me move
// (CC-597), My rest check (CC-593), Circle starters (CC-602, CC-603), Sitter link and the read-only week it opens
// (CC-604, CC-605), and Who looked this week (CC-606, CC-607). Every rule lives in the data modules; these screens show
// what the rules allow and call the actions.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Armchair, ArrowLeft, CalendarHeart, Check, Copy, Eye, Footprints, HandHeart, House, IdCard, Link2, Link2Off, ListPlus, Lock, MessageCircleQuestion, Pencil, Phone, Plane, Repeat, Soup, Sparkles, Trash2, type LucideIcon } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf } from "../data/selectors";
import { aboutCandidates } from "../data/aboutMe";
import { telOf } from "../data/contacts";
import { ELDER, GUARDIAN } from "../data/demo";
import { repeatLabel } from "../data/standingJobs";
import * as starters from "../data/circleStarters";
import * as food from "../data/foodNotes";
import * as moves from "../data/moveNotes";
import * as rest from "../data/restCheck";
import * as sitter from "../data/sitterLink";
import * as looked from "../data/whoLooked";
import type { FoodKind, FoodNote, MoveKey, RestLevel, SitterLink } from "../data/types";
import { fmtDay, fmtShortDay, fmtTime } from "../lib/time";
import { FoodLine, RestCheckCard, RestFace } from "./s65Widgets";
import { fullLink } from "./s61Widgets";
import { ReadAloudButton } from "./sprint49";
import { Avatar, MotionIcon, Sheet, Toggle, useToast } from "./ui";
import type { S65Path } from "./s65Paths";
// sprint65.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;
const stamp = (iso: string) => `${fmtShortDay(iso)}, ${fmtTime(new Date(iso))}`;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back no-print" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon, lead }: { kicker: string; title: string; icon: LucideIcon; lead?: string }) {
  return (
    <>
      <div className="page-head s52-head">
        <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
        <div className="s65-head-text"><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
      </div>
      {lead && <p className="s65-lead">{lead}</p>}
    </>
  );
}

/** Elder's switches for who sees one note. She alone can change them; everyone else reads a line of names. */
function WhoSees({ what, ids, onChange }: { what: string; ids: string[]; onChange: (ids: string[]) => void }) {
  const { state } = useStore();
  const toast = useToast();
  return (
    <fieldset className="s65-who">
      <legend className="small">Who sees this</legend>
      {aboutCandidates(state).map((m) => {
        const on = ids.includes(m.id);
        return (
          <div key={m.id} className="row s65-who-row">
            <Avatar m={m} size={28} />
            <span className="grow small">{m.short} <span className="tiny">{m.role === "pro" ? "during shifts" : m.relation}</span></span>
            <Toggle checked={on} label={`${m.short} sees ${what}`} onChange={(v) => { onChange(v ? [...ids, m.id] : ids.filter((x) => x !== m.id)); toast(v ? `${m.short} can see it` : `${m.short} can't see it`); }} />
          </div>
        );
      })}
    </fieldset>
  );
}

const Nothing = ({ children }: { children: string }) => <p className="panel s65-calm">{children}</p>;

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-587: Elder's food notes                                                                                       */
/* ---------------------------------------------------------------------------------------------------------------- */

function FoodForm({ start, onSave, onCancel, save }: { start?: FoodNote; onSave: (k: FoodKind, t: string) => void; onCancel?: () => void; save: string }) {
  const { state } = useStore();
  const [kind, setKind] = useState<FoodKind | "">(start?.kind ?? "");
  const [text, setText] = useState(start?.text ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const id = start?.id ?? "new";
  const submit = () => {
    const p = food.noteProblem(state, kind, text);
    // A full list only matters for a new note.
    if (p && !(start && p.startsWith("There's room"))) { setProblem(p); return; }
    onSave(kind as FoodKind, text);
    if (!start) { setKind(""); setText(""); }
    setProblem(null);
  };
  return (
    <form className="stack" style={gap("10px")} noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <fieldset className="s65-kinds"><legend className="small">What kind of note is it?</legend>
        {food.KINDS.map((k) => (
          <label key={k.key} className={`s65-kind-pick ${k.key}`}><input type="radio" name={`fk-${id}`} value={k.key} checked={kind === k.key} onChange={() => { setKind(k.key); setProblem(null); }} /> <span>{k.label}</span></label>
        ))}
      </fieldset>
      <label className="field" htmlFor={`ft-${id}`}><span>The food, in a few words</span>
        <input id={`ft-${id}`} className="input" maxLength={food.FOOD_MAX} value={text} placeholder={food.KINDS.find((k) => k.key === kind)?.hint ?? ""} autoComplete="off" onChange={(e) => { setText(e.target.value); setProblem(null); }} />
      </label>
      {problem && <p className="s65-problem" role="alert">{problem}</p>}
      <div className="s65-row">
        <button type="submit" className="btn">{save}</button>
        {onCancel && <button type="button" className="btn plain" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

function FoodNotesPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const isElder = me === ELDER;
  const notes = food.visibleNotes(state, me);
  const adds = food.mayAdd(state, me);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<FoodNote | null>(null);
  const [savedAllergy, setSavedAllergy] = useState(false);
  // What Guardian changed, captured as the page opens, then marked seen.
  const changes = useRef<FoodNote[] | null>(null);
  if (changes.current === null) changes.current = isElder ? food.changedForElder(state).map((n) => ({ ...n })) : [];
  useEffect(() => { actions.logView("What matters to me"); if (isElder) actions.seenFood(); }, [actions, isElder]);
  return (
    <section className="stack s65-page" style={gap("16px")}>
      <Back />
      <Head kicker={isElder ? "What matters to me" : "What matters to Elder"} title={isElder ? "My food notes" : "Elder's food notes"} icon={Soup}
        lead={isElder ? "What you can't eat, and what you like. You pick who sees each note." : "In Elder's words. You see the notes she shares with you."} />
      {isElder && changes.current.length > 0 && (
        <section className="panel s65-changes" aria-label="Changes since you last looked">
          <b>Changes since you last looked</b>
          <ul className="s65-food">
            {changes.current.map((n) => <li key={n.id}><FoodLine n={n} /> <span className="tiny">{n.before ? `Guardian changed it. It said ${n.before}.` : "Guardian added it."}</span></li>)}
          </ul>
        </section>
      )}
      {adds && (
        <section className="panel s65-add" aria-labelledby="fn-add">
          <h2 id="fn-add" className="notes-h">Add a food note</h2>
          <FoodForm save="Save note" onSave={(k, t) => { actions.addFood(k, t); setSavedAllergy(k === "allergy"); toast(isElder ? "Saved. Only you see it until you choose who can" : "Saved. Only you and Elder see it until she chooses who else can"); }} />
          {savedAllergy && <p className="s65-card-line" role="status">{food.CARD_LINE} <Link to={`/app/${state.persona}/card`}>{food.CARD_LINK}</Link></p>}
        </section>
      )}
      {notes.length ? (
        <ul className="s65-notes" aria-label="Food notes">
          {notes.map((n) => (
            <li key={n.id} className={`panel s65-note ${n.kind}`}>
              {editing === n.id ? (
                <FoodForm start={n} save="Save" onCancel={() => setEditing(null)} onSave={(k, t) => { actions.editFood(n.id, k, t); setEditing(null); toast("Saved"); }} />
              ) : (
                <>
                  <p className="s65-note-text"><FoodLine n={n} /></p>
                  <p className="tiny s65-shared"><Lock size={13} aria-hidden="true" /> {food.sharedLine(state, me, n)}</p>
                  {isElder && <WhoSees what={`${food.kindLabel(n.kind)}, ${n.text}`} ids={n.sharedWith} onChange={(ids) => actions.shareFood(n.id, ids)} />}
                  {food.mayChange(state, me, n) && (
                    <div className="s65-row">
                      <button type="button" className="btn sm plain" onClick={() => setEditing(n.id)} aria-label={`Change ${n.text}`}><Pencil size={16} aria-hidden="true" /> Change</button>
                      {isElder && <button type="button" className="btn sm plain" onClick={() => setRemoving(n)} aria-label={`Remove ${n.text}`}><Trash2 size={16} aria-hidden="true" /> Remove</button>}
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : <Nothing>{isElder ? "No food notes yet. Add the first one above." : "Nothing shared with you right now."}</Nothing>}
      {!isElder && notes.length > 0 && <p className="tiny s65-line">{food.ASK_IF_UNSURE}</p>}
      {removing && (
        <Sheet title="Remove this note?" onClose={() => setRemoving(null)}>
          <div className="stack" style={gap("12px")}>
            <p>Nobody will see it from now on.</p>
            <div className="s65-row">
              <button type="button" className="btn danger" onClick={() => { actions.removeFood(removing.id); setRemoving(null); toast("Note removed"); }}>Remove note</button>
              <button type="button" className="btn plain" onClick={() => setRemoving(null)}>Keep it</button>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-597: How to help me move                                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

function MovingNotesPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const isElder = me === ELDER;
  const view = moves.moveView(state, me);
  const [editing, setEditing] = useState<MoveKey | null>(null);
  const [text, setText] = useState("");
  useEffect(() => { actions.logView("What matters to me"); }, [actions]);
  return (
    <section className="stack s65-page" style={gap("16px")}>
      <Back />
      <Head kicker={isElder ? "What matters to me" : "What matters to Elder"} title={moves.MOVE_TITLE} icon={Footprints}
        lead={isElder ? "Tell helpers how you like to be helped. You pick who sees each part." : moves.OWN_WORDS} />
      {isElder && <p className="s65-line">These are your own words about what you like. They aren't care instructions.</p>}
      {view.length === 0 && <Nothing>Nothing shared with you right now.</Nothing>}
      {view.map((v) => (
        <section key={v.key} className="panel s65-move" aria-labelledby={`mv-${v.key}`}>
          <div className="s65-visit-head">
            <h2 id={`mv-${v.key}`} className="notes-h">{v.title}</h2>
            {v.canWrite && editing !== v.key && <button type="button" className="btn sm secondary" onClick={() => { setEditing(v.key); setText((isElder ? v.note?.text ?? v.draft?.text : v.draft?.text ?? v.note?.text) ?? ""); }} aria-label={`${v.note || v.draft ? "Change" : "Write"} ${v.title}`}><Pencil size={16} aria-hidden="true" /> {v.note || v.draft ? "Change" : "Write"}</button>}
          </div>
          {editing === v.key ? (
            <form className="stack" style={gap("10px")} onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim() && !isElder) return;
              actions.saveMove(v.key, text);
              setEditing(null);
              toast(!text.trim() ? "Note removed" : isElder ? "Saved" : "Saved. It waits for Elder to say it looks right");
            }}>
              <label className="field" htmlFor={`mt-${v.key}`}><span>{v.hint}</span>
                <textarea id={`mt-${v.key}`} className="input" rows={3} maxLength={moves.MOVE_MAX} value={text} placeholder={v.placeholder} onChange={(e) => setText(e.target.value)} />
              </label>
              <div className="s65-row"><button type="submit" className="btn">Save</button><button type="button" className="btn plain" onClick={() => setEditing(null)}>Cancel</button></div>
            </form>
          ) : (
            <>
              {v.note ? <p className="s65-move-text">{v.note.text}</p> : !v.draft && <p className="s65-line">{v.hint}. Not written yet.</p>}
              {v.draft && (
                <div className="s65-draft" role="group" aria-label={`Guardian's words for ${v.title}`}>
                  <p className="s65-tag">{isElder ? "New from Guardian" : "Waiting for Elder"}</p>
                  <p className="s65-move-text">{v.draft.text}</p>
                  {isElder ? (
                    <div className="s65-row">
                      <button type="button" className="btn sm" onClick={() => { actions.answerMove(v.key, true); toast("Saved in your notes"); }}><Check size={16} aria-hidden="true" /> {moves.LOOKS_RIGHT}</button>
                      <button type="button" className="btn sm plain" onClick={() => { actions.answerMove(v.key, false); toast("Left out"); }}>Leave it out</button>
                    </div>
                  ) : <p className="tiny">Helpers don't see this until Elder says it looks right.</p>}
                </div>
              )}
              {v.note && (isElder ? <WhoSees what={`${moves.MOVE_TITLE}, ${v.title}`} ids={v.note.sharedWith} onChange={(ids) => actions.shareMove(v.key, ids)} /> : <p className="tiny s65-shared"><Lock size={13} aria-hidden="true" /> {moves.moveSharedLine(state, me, v.note)}</p>)}
            </>
          )}
        </section>
      ))}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-593: My rest check                                                                                            */
/* ---------------------------------------------------------------------------------------------------------------- */

const ROW: Record<RestLevel, number> = { rested: 0, okay: 1, worn: 2 };

/** The last 8 weeks as a simple line. A skipped week is a gap. The list under it says the same in words. */
function RestWeeks({ weeks }: { weeks: ReturnType<typeof rest.weeks> }) {
  const W = 300, x = (i: number) => 18 + (i * (W - 36)) / (weeks.length - 1), y = (l: RestLevel) => 20 + ROW[l] * 34;
  const lines = weeks.slice(1).flatMap((w, i) => (w.level && weeks[i].level ? [[i, i + 1]] : []));
  return (
    <figure className="s65-weeks">
      <div className="s65-weeks-chart">
        <ul className="s65-weeks-key" aria-hidden="true">{rest.LEVELS.map((l) => <li key={l.key}><RestFace level={l.key} size={20} /> {l.label}</li>)}</ul>
        <svg viewBox={`0 0 ${W} 108`} className="s65-weeks-svg" aria-hidden="true" preserveAspectRatio="none">
          {[0, 1, 2].map((r) => <line key={r} x1="6" x2={W - 6} y1={20 + r * 34} y2={20 + r * 34} className="s65-grid" />)}
          {lines.map(([a, b]) => <line key={a} x1={x(a)} y1={y(weeks[a].level!)} x2={x(b)} y2={y(weeks[b].level!)} className="s65-path" />)}
          {weeks.map((w, i) => (w.level ? <circle key={w.date} cx={x(i)} cy={y(w.level)} r="6.5" className={`s65-dot ${w.level}`} /> : null))}
        </svg>
      </div>
      <figcaption>
        <ul className="s65-weeks-list">{weeks.map((w) => <li key={w.date}><span>{fmtShortDay(w.date)}</span> <b>{rest.levelLabel(w.level)}</b></li>)}</ul>
      </figcaption>
    </figure>
  );
}

function RestCheckPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const c = rest.myCheck(state, me);
  const [asking, setAsking] = useState(false);
  const weeks = rest.weeks(state, me);
  const any = !!c?.answers.length;
  return (
    <section className="stack s65-page" style={gap("16px")}>
      <Back />
      <Head kicker="Just for you" title={rest.TITLE} icon={Armchair} lead="Once a week, one tap: how rested are you?" />
      <p className="s65-only-line"><MotionIcon icon={Lock} size={16} /> <span>{rest.PRIVATE_LINE}</span></p>
      <section className="panel s65-set" aria-label="Weekly rest check">
        <div className="row"><b className="grow">Ask me every week</b><Toggle checked={!!c?.on} label="Ask me every week" onChange={(v) => { actions.setRestCheck(v, c?.day ?? 0); toast(v ? "Your rest check is on" : "Your rest check is off"); }} /></div>
        {c?.on && (
          <label className="field" htmlFor="rc-day"><span>On</span>
            <select id="rc-day" className="input" value={c.day} onChange={(e) => actions.setRestCheck(true, Number(e.target.value))}>{rest.DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
          </label>
        )}
      </section>
      <RestCheckCard />
      {any && (
        <section className="panel s65-set" aria-labelledby="rc-weeks">
          <h2 id="rc-weeks" className="notes-h">Last {rest.WEEKS} weeks</h2>
          <RestWeeks weeks={weeks} />
          <button type="button" className="btn sm plain s65-start" onClick={() => setAsking(true)}><Trash2 size={16} aria-hidden="true" /> Delete my answers</button>
        </section>
      )}
      <p className="tiny s65-line">{rest.DEMO_LINE} If you leave the circle, your answers are deleted.</p>
      {asking && (
        <Sheet title="Delete all your answers?" onClose={() => setAsking(false)}>
          <div className="stack" style={gap("12px")}>
            <p>They're gone for good. Nobody else ever saw them.</p>
            <div className="s65-row">
              <button type="button" className="btn danger" onClick={() => { actions.deleteRestAnswers(); setAsking(false); toast("Your answers are deleted"); }}>Delete my answers</button>
              <button type="button" className="btn plain" onClick={() => setAsking(false)}>Keep them</button>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-602, CC-603: circle starters                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

const STARTER_ICON: Record<starters.StarterKey, LucideIcon> = { surgery: House, far: Plane, memory: Sparkles };

function CircleStartersPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const me = meId(state.persona);
  const st = starters.starterOf(params.get("list"));
  const [ticked, setTicked] = useState<string[]>([]);
  const list = useRef<HTMLHeadingElement>(null);
  const picked = st ? ticked.filter((id) => st.items.some((i) => i.id === id && !starters.alreadyAdded(state, i))) : [];
  const pick = (key: starters.StarterKey) => { setTicked([]); setParams({ list: key }, { replace: true }); requestAnimationFrame(() => list.current?.focus()); };
  const add = () => {
    if (!st || !picked.length) return;
    const n = { tasks: picked.filter((id) => st.items.some((i) => i.id === id && i.kind === "task")).length, jobs: picked.filter((id) => st.items.some((i) => i.id === id && i.kind === "job")).length };
    actions.addStarter(st.key, picked);
    setTicked([]);
    toast(starters.addedLine(n));
  };
  if (!starters.mayUseStarters(state, me)) return <section className="stack s65-page"><Back /><Nothing>Guardian sets up the circle's lists.</Nothing></section>;
  const group = (kind: "task" | "job", title: string, icon: LucideIcon, note: string) => (
    <fieldset className="s65-items">
      <legend className="notes-h"><MotionIcon icon={icon} size={18} /> {title}</legend>
      <p className="tiny s65-line">{note}</p>
      {st!.items.filter((i) => i.kind === kind).map((i) => {
        const there = starters.alreadyAdded(state, i);
        return (
          <label key={i.id} className={`s65-item ${there ? "there" : ""}`}>
            <input type="checkbox" checked={ticked.includes(i.id) && !there} disabled={there} onChange={(e) => setTicked((t) => (e.target.checked ? [...t, i.id] : t.filter((x) => x !== i.id)))} />
            <span className="grow">{i.title}{i.kind === "job" && <span className="tiny"> {repeatLabel(i.repeat)}</span>}</span>
            {there && <span className="s65-tag">{starters.ADDED}</span>}
          </label>
        );
      })}
    </fieldset>
  );
  return (
    <section className="stack s65-page" style={gap("16px")}>
      <Back />
      <Head kicker="Set up the circle" title={starters.STARTERS_TITLE} icon={ListPlus} lead={starters.STARTERS_LINE} />
      <p className="s65-tag s65-start">Dummy data for the demo</p>
      <div className="s65-starters" role="group" aria-label="Pick a starter" data-tour="starters">
        {starters.STARTERS.map((x) => (
          <button key={x.key} type="button" className="panel s65-starter" aria-pressed={st?.key === x.key} onClick={() => pick(x.key)}>
            <MotionIcon icon={STARTER_ICON[x.key]} size={26} />
            <span className="s65-starter-t">{x.title}</span> <span className="s65-starter-l">{x.line}</span>
          </button>
        ))}
      </div>
      {st && (
        <section className="panel s65-review" aria-labelledby="st-h">
          <h2 id="st-h" className="s65-review-h" ref={list} tabIndex={-1}>{st.title}</h2>
          {group("task", "Tasks", HandHeart, "These go on the Help board.")}
          {group("job", "Standing jobs", Repeat, "These come round again on their own.")}
          <p className="tiny s65-line">{starters.NO_OWNER}</p>
          <div className="s65-row">
            <button type="button" className="btn" disabled={!picked.length} onClick={add}>{picked.length ? `Add ${picked.length} to the circle` : "Tick what you need"}</button>
            <Link className="btn plain" to="/app/guardian/help">Help board</Link>
            <Link className="btn plain" to="/app/guardian/jobs">Standing jobs</Link>
          </div>
        </section>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-604, CC-605: a sitter link                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function Opens({ link }: { link: SitterLink }) {
  if (!link.opens.length) return <p className="s65-line">Not opened yet.</p>;
  return (
    <div>
      <p className="small s65-line"><b>Opened</b></p>
      <ul className="s65-opens">{[...link.opens].reverse().map((o) => <li key={o}>{stamp(o)}</li>)}</ul>
    </div>
  );
}

function WeekView({ week }: { week: sitter.SitterWeek }) {
  const block = (title: string, lines: string[]) => lines.length > 0 && <div><h4>{title}</h4><ul>{lines.map((l, i) => <li key={i}>{l}</li>)}</ul></div>;
  return (
    <div className="s65-week">
      <section className="panel s65-sitter-call" aria-labelledby="sw-call">
        <h2 id="sw-call" className="notes-h"><MotionIcon icon={Phone} size={18} /> Who to call</h2>
        <ul>{week.contacts.map((c) => <li key={c.role + c.phone}><span>{c.role}</span> <a href={telOf(c.phone)}>{c.phone}</a></li>)}</ul>
        <p className="tiny s65-line">In an emergency, call 911 first.</p>
      </section>
      <ol className="s65-days">
        {week.days.map((d) => (
          <li key={d.date} className="panel s65-day">
            <h3>{fmtDay(d.date)}</h3>
            {block("Visits", d.visits)}
            {block("Tasks", d.tasks)}
            {block("Medicines", d.meds)}
            {!d.visits.length && !d.tasks.length && !d.meds.length && <p className="s65-line">Nothing planned.</p>}
          </li>
        ))}
      </ol>
      {week.notes.length > 0 && <section className="panel s65-day" aria-labelledby="sw-notes"><h2 id="sw-notes" className="notes-h">Notes</h2><ul>{week.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></section>}
    </div>
  );
}

function SitterLinkPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const isElder = me === ELDER;
  const link = sitter.currentLink(state, me);
  const past = sitter.pastLinks(state, me);
  const [n, setN] = useState(3);
  const [extra, setExtra] = useState({ meds: false, notes: false });
  const [ending, setEnding] = useState(false);
  const [failed, setFailed] = useState(false);
  const live = !!link && sitter.isLive(state, link);
  const url = link && live ? fullLink(sitter.sitterPath(link.code)) : "";
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("No clipboard here");
      await navigator.clipboard.writeText(url);
      setFailed(false);
      toast("Link copied");
    } catch { setFailed(true); }
  };
  const extras = (cur: { meds: boolean; notes: boolean }, set: (e: { meds?: boolean; notes?: boolean }) => void) => (
    <fieldset className="s65-who">
      <legend className="small">Also show, only if you want</legend>
      <div className="row s65-who-row"><span className="grow small">My medicines and their times</span><Toggle checked={cur.meds} label="Show my medicines to the sitter" onChange={(v) => set({ meds: v })} /></div>
      <div className="row s65-who-row"><span className="grow small">This week's shared care notes</span><Toggle checked={cur.notes} label="Show care notes to the sitter" onChange={(v) => set({ notes: v })} /></div>
    </fieldset>
  );
  return (
    <section className="stack s65-page" style={gap("16px")}>
      <Back />
      <Head kicker={isElder ? "Your week, for a sitter" : "Elder's week, for a sitter"} title={sitter.TITLE} icon={Link2}
        lead={isElder ? "A sitter can see the plan without joining your circle. Nothing opens unless you say yes." : "A sitter sees the plan without joining the circle. Elder says yes first."} />
      {!link && !isElder && me === GUARDIAN && (
        <form className="panel s65-set" onSubmit={(e) => { e.preventDefault(); actions.askSitterLink(n); toast("Asked Elder"); }}>
          <label className="field" htmlFor="sl-days"><span>How long should it work?</span>
            <select id="sl-days" className="input" value={n} onChange={(e) => setN(Number(e.target.value))}>{Array.from({ length: sitter.MAX_DAYS }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{days(d)}</option>)}</select>
          </label>
          <p className="s65-line">{sitter.WHAT_IT_SHOWS} Only Elder can add medicines or notes.</p>
          <button type="submit" className="btn s65-start">Ask Elder</button>
        </form>
      )}
      {!link && isElder && <Nothing>No sitter link right now. If Guardian asks for one, you'll choose here.</Nothing>}
      {link?.status === "asked" && (isElder ? (
        <section className="panel s65-ask" aria-labelledby="sl-ask">
          <h2 id="sl-ask" className="s65-review-h">Share your week with a sitter for {days(link.days)}?</h2>
          <p>{sitter.WHAT_IT_SHOWS} You can end it whenever you like.</p>
          {extras(extra, (e) => setExtra({ ...extra, ...e }))}
          <div className="s65-row">
            <button type="button" className="btn lg" onClick={() => { actions.answerSitterLink(link.id, true, extra); toast("Guardian can copy the link now"); }}>Yes, share it</button>
            <button type="button" className="btn lg secondary" onClick={() => { actions.answerSitterLink(link.id, false); toast("Nothing was shared"); }}>No, thank you</button>
          </div>
          <details className="s65-details"><summary>See exactly what it shows</summary><WeekView week={sitter.weekFor(state, { ...link, ...extra })} /></details>
        </section>
      ) : (
        <section className="panel s65-ask" aria-label="Waiting for Elder">
          <p className="s65-tag s65-start">Waiting for Elder</p>
          <p>You asked for {days(link.days)}. The link works once Elder says yes.</p>
          <button type="button" className="btn sm plain s65-start" onClick={() => { actions.endSitterLink(link.id); toast("Taken back"); }}>Take it back</button>
        </section>
      ))}
      {link && live && (
        <section className="panel s65-ask" aria-labelledby="sl-live">
          <h2 id="sl-live" className="s65-review-h">The link works until {stamp(link.endsAt!)}</h2>
          <p className="s65-line">{sitter.DEVICE_LINE}</p>
          <div className="s65-row">
            <button type="button" className="btn" onClick={() => void copy()}><MotionIcon icon={Copy} size={18} /> Copy link</button>
            <Link className="btn secondary" to={sitter.sitterPath(link.code)}>Open it</Link>
            <button type="button" className="btn plain" onClick={() => setEnding(true)}><MotionIcon icon={Link2Off} size={18} /> End link</button>
          </div>
          {failed && <p className="s65-line" role="status">This browser wouldn't copy it. Select the link to copy it yourself: <span className="s61-link-text">{url}</span></p>}
          {isElder ? extras(link, (e) => { actions.setSitterExtra(link.id, e); toast("Changed at once"); }) : <p className="s65-line">Shows visits, tasks and contacts{link.meds ? ", with medicines" : ""}{link.notes ? ", with notes" : ""}.</p>}
          <Opens link={link} />
        </section>
      )}
      {past.length > 0 && (
        <section className="panel s65-set" aria-labelledby="sl-past">
          <h2 id="sl-past" className="notes-h">Earlier links</h2>
          <ul className="s65-past">
            {past.map((l) => <li key={l.id}><p><b>{days(l.days)}, from {fmtShortDay(l.agreedAt!)}</b> {l.endedBy ? `Ended by ${nameOf(state, l.endedBy)}, ${stamp(l.endedAt!)}` : `Ended ${stamp(l.endsAt!)}`}</p><Opens link={l} /></li>)}
          </ul>
        </section>
      )}
      {ending && link && (
        <Sheet title="End this link?" onClose={() => setEnding(false)}>
          <div className="stack" style={gap("12px")}>
            <p>It stops working at once.</p>
            <div className="s65-row">
              <button type="button" className="btn danger" onClick={() => { actions.endSitterLink(link.id); setEnding(false); toast("The link has ended"); }}>End link</button>
              <button type="button" className="btn plain" onClick={() => setEnding(false)}>Keep it</button>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/** What the link opens: no account, no menu, nothing to change. */
export function SitterWeekPage() {
  const { state, actions } = useStore();
  const { code } = useParams();
  const v = sitter.sitterView(state, code);
  const open = v.state === "open";
  useEffect(() => { if (open && code) actions.openSitterLink(code); }, [actions, code, open]);
  return (
    <main className="page narrow stack s65-page s65-sitter" style={gap("16px")} id="main">
      {v.state === "open" ? (
        <>
          <Head kicker="For the sitter, reading only" title="Elder's week" icon={CalendarHeart} lead={`This link works until ${stamp(v.week.until)}.`} />
          <p className="s65-tag s65-start">Demo with dummy data</p>
          <WeekView week={v.week} />
        </>
      ) : (
        <>
          <h1>{v.state === "paused" ? sitter.PAUSED : sitter.ENDED}</h1>
          <p>{sitter.ENDED_LINE}</p>
        </>
      )}
    </main>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-606, CC-607: Who looked this week                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

function WhoLookedPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const lines = looked.whoLooked(state, meId(state.persona));
  const byDay = [...new Set(lines.map((l) => l.day))];
  if (state.persona !== "elder") return <section className="stack s65-page"><Back /><Nothing>Only Elder can open this page.</Nothing></section>;
  return (
    <section className="stack s65-page" style={gap("16px")}>
      <Back />
      <Head kicker="Privacy Center" title={looked.LOOKED_TITLE} icon={Eye} lead="Who opened your medicines, notes or contacts in the last 7 days." />
      <ReadAloudButton id="who-looked" text={looked.readAloudText(lines)} label={looked.LOOKED_TITLE} />
      {!lines.length && <Nothing>{looked.NOBODY}</Nothing>}
      {byDay.map((d) => (
        <section key={d} className="s65-look-day" aria-labelledby={`wl-${d}`}>
          <h2 id={`wl-${d}`} className="notes-h">{fmtDay(d)}</h2>
          <ul className="s65-looks">
            {lines.filter((l) => l.day === d).map((l) => (
              <li key={l.key} className="panel s65-look">
                <p className="s65-look-t">{l.text}</p>
                <div className="s65-row">
                  {l.asked ? <span className="s65-tag"><Check size={14} aria-hidden="true" /> {looked.ASKED}</span>
                    : <button type="button" className="btn secondary" onClick={() => { actions.askAboutView(l.memberId, l.day, l.area); toast("Guardian will talk with you about it"); }} aria-label={`${looked.ASK}: ${l.text}`}><MotionIcon icon={MessageCircleQuestion} size={18} /> {looked.ASK}</button>}
                </div>
                {l.canChange ? (
                  <div className="row s65-who-row"><span className="grow small">{l.role} can see {looked.AREA_WORD[l.area]}</span>
                    <Toggle checked={!l.stopped} label={`${l.role} can see ${looked.AREA_WORD[l.area]}`} onChange={(on) => { if (on) actions.resumeSharing(l.memberId, looked.resourceFor(l.area)); else actions.stopSharing(l.memberId, looked.resourceFor(l.area)); toast(on ? `${l.role} can see ${looked.AREA_WORD[l.area]} again` : `${l.role} can't see ${looked.AREA_WORD[l.area]} now`); }} />
                  </div>
                ) : <p className="tiny s65-line">Guardian is your legal guardian. Her access can't be changed here.</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="tiny s65-line"><IdCard size={14} aria-hidden="true" /> The emergency card stays open to your circle for emergencies. Times and every other opening are in your Privacy Center.</p>
    </section>
  );
}

export function S65Page({ path }: { path: S65Path }) {
  switch (path) {
    case "food-notes": return <FoodNotesPage />;
    case "moving-notes": return <MovingNotesPage />;
    case "rest-check": return <RestCheckPage />;
    case "circle-starters": return <CircleStartersPage />;
    case "sitter-link": return <SitterLinkPage />;
    case "who-looked": return <WhoLookedPage />;
  }
}
