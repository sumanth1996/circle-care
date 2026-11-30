import { useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Scale, Volume2, X } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf, todayOf } from "../data/selectors";
import {
  IN_PERSON, NOT_SURE, OPTIONS_PROBLEM, OPTION_MAX, QUESTION_MAX, RECORD_NOTE, WHY_MAX, FOLLOW_UP_MAX,
  canSeeDecisions, decideProblem, decisionCandidates, decisionProblem, decisionsFor, decisionsPeople, followUpOwners, elderDeadline,
  elderLine, picksOf, waitingForElder, waitingOnElder, whoSeesTasks,
} from "../data/decisions";
import { ELDER, GUARDIAN } from "../data/demo";
import type { FamilyDecision } from "../data/types";
import { Avatar, Toggle, useSpeech, useToast } from "./ui";
import { fmtShortDay, ymd } from "../lib/time";
import "./sprint34.css";

const list = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** CC-297 – CC-299: family decisions. Guardian asks, Elder gives her view first, the people she adds weigh in. */
export function FamilyDecisionsPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const isElder = me === ELDER;
  const isGuardian = me === GUARDIAN;
  const mine = decisionsFor(state, me);
  const people = decisionsPeople(state).map((id) => nameOf(state, id));
  return (
    <div className="page narrow stack decisions-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      <div className="page-head"><div><p className="page-kicker">Family decisions</p><h1>{isElder ? "Decisions about me" : "Family decisions"}</h1></div></div>
      <p className="muted small">
        {isElder
          ? "When Guardian asks the family about something in your life, you're asked first. Your view shows at the top for everyone."
          : `${isGuardian ? "Ask the family about a bigger choice for Elder." : "Guardian asks the family about bigger choices for Elder."} Elder is asked first, and her view shows at the top. ${people.length ? `${list(people)} ${people.length === 1 ? "sees" : "see"} each decision once Elder has given her view, or after 3 days.` : "Only Elder and Guardian see decisions until Elder adds someone in her Privacy Center."}`}
      </p>
      {isGuardian && <AskForm />}
      {!canSeeDecisions(state, me)
        ? <section className="panel"><p className="muted" style={{ margin: 0 }}>Elder hasn't added you to family decisions.</p></section>
        : mine.length === 0
          ? <section className="panel"><p className="muted" style={{ margin: 0 }}>{isGuardian ? "No decisions yet." : isElder ? "Guardian hasn't asked about anything yet." : "Nothing to weigh in on yet."}</p></section>
          : mine.map((d) => (isElder ? <ElderDecision key={d.id} d={d} /> : <DecisionCard key={d.id} d={d} />))}
    </div>
  );
}

/** CC-297 criteria 1 and 4: Guardian writes the question and 2 or 3 options. */
function AskForm() {
  const { actions } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [problem, setProblem] = useState<string | null>(null);
  const reset = () => { setQuestion(""); setOptions(["", ""]); setProblem(null); setOpen(false); };
  if (!open) return <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}><Plus size={18} /> Ask the family</button>;
  const post = () => {
    const p = decisionProblem({ question, options });
    if (p) { setProblem(p); return; }
    actions.postDecision({ question, options });
    toast("Posted. Elder is asked first");
    reset();
  };
  const add = () => {
    if (options.length >= 3) { setProblem(OPTIONS_PROBLEM); return; }
    setOptions([...options, ""]);
    setProblem(null);
  };
  return (
    <form className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Ask the family" onSubmit={(e) => { e.preventDefault(); post(); }}>
      <label className="field"><span>Question</span><input className="input" aria-label="Question" maxLength={QUESTION_MAX} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. Where should Elder spend the winter?" /></label>
      <fieldset className="stack decision-options-edit" style={{ "--gap": "8px" } as CSSProperties}>
        <legend className="small"><b>Options</b> <span className="muted">(2 or 3)</span></legend>
        {options.map((o, i) => (
          <div key={i} className="row" style={{ "--gap": "8px" } as CSSProperties}>
            <input className="input grow" aria-label={`Option ${i + 1}`} maxLength={OPTION_MAX} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
            {options.length > 1 && <button type="button" className="btn ghost sm" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions(options.filter((_, j) => j !== i))}><X size={16} /></button>}
          </div>
        ))}
        <button type="button" className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={add}><Plus size={16} /> Add an option</button>
      </fieldset>
      {problem && <p className="small away-note" role="alert">{problem}</p>}
      <p className="tiny">Elder is asked first. Phones show only “a family decision needs your view”, never the question.</p>
      <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
        <button className="btn">Post</button>
        <button type="button" className="btn ghost" onClick={reset}>Cancel</button>
      </div>
    </form>
  );
}

/** CC-298 criterion 1: Elder's view, at the top of every decision. */
function ElderView({ d }: { d: FamilyDecision }) {
  const line = elderLine(d);
  return (
    <div className={`decision-elder ${d.elder ? "" : "waiting"}`}>
      <span className="tiny">Elder's view</span>
      <b>{line}</b>
    </div>
  );
}

function DecisionCard({ d }: { d: FamilyDecision }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const picks = picksOf(state, d);
  const mine = d.picks.find((p) => p.by === me)?.optionId;
  return (
    <article className="panel stack decision" style={{ "--gap": "12px" } as CSSProperties} aria-label={d.question}>
      <div className="row">
        <Scale size={22} color="var(--blue)" aria-hidden="true" style={{ flex: "none" }} />
        <div className="grow"><h2 className="notes-h" style={{ margin: 0 }}>{d.question}</h2><span className="tiny">Asked by {nameOf(state, d.by)}, {fmtShortDay(d.at)}</span></div>
        <span className={`badge ${d.status === "decided" ? "green" : ""}`}>{d.status === "decided" ? "Decided" : "Open"}</span>
      </div>
      <ElderView d={d} />
      {d.status === "open" && (
        <>
          <div className="stack" style={{ "--gap": "6px" } as CSSProperties} role="group" aria-label="Your pick">
            <b className="small">Your pick</b>
            <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
              {d.options.map((o) => (
                <button key={o.id} className={`btn sm ${mine === o.id ? "" : "secondary"}`} aria-pressed={mine === o.id} onClick={() => { actions.pickDecision(d.id, o.id); toast("Your pick is shared with the family"); }}>{o.text}</button>
              ))}
            </div>
          </div>
          {picks.length > 0 && (
            <div className="stack" style={{ "--gap": "6px" } as CSSProperties}>
              <b className="small">What the family said</b>
              <ul className="decision-picks">{picks.map((p) => <li key={p.by}><b>{p.name}</b>: {p.option}</li>)}</ul>
            </div>
          )}
          {me === GUARDIAN && <DecideForm d={d} />}
        </>
      )}
      {d.status === "decided" && d.decided && <Record d={d} picks={picks} />}
      {d.reopenedAt && d.status === "open" && <p className="tiny" style={{ margin: 0 }}>Elder reopened this on {fmtShortDay(d.reopenedAt)}.</p>}
    </article>
  );
}

/** CC-299 criteria 1 and 4: the record, seen by the same people as the decision. */
function Record({ d, picks }: { d: FamilyDecision; picks: ReturnType<typeof picksOf> }) {
  const { state } = useStore();
  const dec = d.decided!;
  const option = d.options.find((o) => o.id === dec.optionId)?.text ?? "";
  return (
    <section className="stack decision-record" style={{ "--gap": "8px" } as CSSProperties} aria-label="Decision record">
      <div><span className="tiny">Decided</span><b style={{ display: "block" }}>{option}</b></div>
      <dl className="decision-facts">
        <dt>Date</dt><dd>{fmtShortDay(dec.at)}, by {nameOf(state, dec.by)}</dd>
        <dt>Elder's view</dt><dd>{dec.elderView}</dd>
        <dt>Why</dt><dd>{dec.why}</dd>
        {picks.length > 0 && <><dt>The family said</dt><dd>{picks.map((p) => `${p.name}: ${p.option}`).join(". ")}</dd></>}
      </dl>
      {(d.followUps ?? []).length > 0 && (
        <div className="stack" style={{ "--gap": "4px" } as CSSProperties}>
          <b className="small">Follow-ups</b>
          <ul className="decision-picks">{d.followUps!.map((f) => <li key={f.taskId}>{f.text}, {nameOf(state, f.owner)}, {fmtShortDay(f.date)}</li>)}</ul>
        </div>
      )}
      <p className="tiny" style={{ margin: 0 }}>{RECORD_NOTE}</p>
    </section>
  );
}

type FollowUpRow = { text: string; owner: string; date: string };

/** CC-298 criteria 2 and 5, CC-299 criteria 1 and 2: Guardian marks it decided, with a why and any follow-ups. */
function DecideForm({ d }: { d: FamilyDecision }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const today = todayOf(state);
  const owners = followUpOwners(state, d);
  const [open, setOpen] = useState(false);
  const [optionId, setOptionId] = useState(d.elder && d.options.some((o) => o.id === d.elder!.answer) ? d.elder.answer : "");
  const [why, setWhy] = useState("");
  const [rows, setRows] = useState<FollowUpRow[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  if (waitingForElder(state, d)) {
    return <p className="small away-note" role="status">Give Elder a chance to say first. You can decide without her view from {fmtShortDay(ymd(elderDeadline(d)))}.</p>;
  }
  if (!open) return <button className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>Mark decided</button>;
  const save = () => {
    const input = { optionId, why, followUps: rows };
    const p = decideProblem(state, d, input);
    if (p) { setProblem(p); return; }
    actions.decideFamily(d.id, input);
    toast("Saved. Elder has been told");
  };
  const label = (id: string) => (id === GUARDIAN ? "Me" : nameOf(state, id));
  return (
    <form className="stack decision-decide" style={{ "--gap": "10px" } as CSSProperties} aria-label="Mark decided" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {!d.elder && <p className="small away-note">Elder hasn't given her view. The record will say “Decided without Elder's view”, and she'll be told what was decided.</p>}
      <fieldset className="stack away-who" style={{ "--gap": "6px" } as CSSProperties}>
        <legend className="small"><b>What was decided</b></legend>
        {d.options.map((o) => (
          <label key={o.id} className="row away-pick">
            <input type="radio" name={`dec-${d.id}`} checked={optionId === o.id} onChange={() => setOptionId(o.id)} aria-label={o.text} />
            <span className="grow">{o.text}</span>
          </label>
        ))}
      </fieldset>
      <label className="field"><span>Why</span><textarea className="input" aria-label="Why" rows={2} maxLength={WHY_MAX} value={why} onChange={(e) => setWhy(e.target.value)} /></label>
      <fieldset className="stack" style={{ "--gap": "8px", border: 0, padding: 0, margin: 0 } as CSSProperties}>
        <legend className="small"><b>Follow-ups</b> <span className="muted">(optional)</span></legend>
        {rows.map((r, i) => (
          <div key={i} className="stack decision-follow" style={{ "--gap": "6px" } as CSSProperties}>
            <label className="field"><span>Follow-up {i + 1}</span><input className="input" aria-label={`Follow-up ${i + 1}`} maxLength={FOLLOW_UP_MAX} value={r.text} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} placeholder="e.g. Book a visit to Rosewood" /></label>
            <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
              <label className="field grow"><span>Who</span>
                <select className="input" aria-label={`Who does follow-up ${i + 1}`} value={r.owner} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, owner: e.target.value } : x)))}>
                  {owners.map((m) => <option key={m.id} value={m.id}>{label(m.id)}</option>)}
                </select>
              </label>
              <label className="field grow"><span>When</span><input className="input" type="date" aria-label={`When for follow-up ${i + 1}`} min={today} value={r.date} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} /></label>
              <button type="button" className="btn ghost sm" aria-label={`Remove follow-up ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={16} /></button>
            </div>
          </div>
        ))}
        {rows.length < 3 && <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setRows([...rows, { text: "", owner: owners[0]?.id ?? GUARDIAN, date: today }])}><Plus size={16} /> Add a follow-up</button>}
        {rows.length > 0 && <p className="tiny decision-tasks-note">Each follow-up becomes a care task for that person. Care tasks are seen by {list(whoSeesTasks(state))}.</p>}
      </fieldset>
      {problem && <p className="small away-note" role="alert">{problem}</p>}
      <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
        <button className="btn sm">Save decision</button>
        <button type="button" className="btn ghost sm" onClick={() => { setOpen(false); setProblem(null); }}>Cancel</button>
      </div>
    </form>
  );
}

/** CC-297 criterion 2, CC-298 criterion 3, CC-299 criterion 3: Elder's large-button view, read aloud, and Reopen. */
function ElderDecision({ d }: { d: FamilyDecision }) {
  const { state, actions } = useStore();
  const { speak, supported } = useSpeech();
  const toast = useToast();
  const read = supported && state.settings.readAloud;
  const say = d.status === "decided" && d.decided
    ? `The family decided ${d.options.find((o) => o.id === d.decided!.optionId)?.text}, for ${d.question}. You can reopen it if you'd like to talk again.`
    : `Guardian would like your view: ${d.question} The choices are: ${d.options.map((o) => o.text).join(", ")}.`;
  const answer = (a: string, label: string) => {
    actions.answerDecision(d.id, a);
    toast("Thank you. Guardian will see your view");
    if (read) speak(`You said: ${label}.`);
  };
  return (
    <article className="panel stack elder-decision" style={{ "--gap": "12px" } as CSSProperties} aria-label={d.question}>
      <div className="row">
        <p className="grow covering-line">{d.question}</p>
        {read && <button className="btn secondary" style={{ width: 48, height: 48, padding: 0 }} aria-label="Read this to me" onClick={() => speak(say)}><Volume2 size={24} /></button>}
      </div>
      {d.status === "open" ? (
        <>
          {d.elder && <p className="small" style={{ margin: 0 }}>You said: <b>{elderLine(d)}</b>. You can change it.</p>}
          <div className="stack" style={{ "--gap": "10px" } as CSSProperties} role="group" aria-label="Your view">
            {d.options.map((o) => (
              <button key={o.id} className={`btn lg ${d.elder?.answer === o.id ? "" : "secondary"}`} aria-pressed={d.elder?.answer === o.id} onClick={() => answer(o.id, o.text)}>{o.text}</button>
            ))}
            <button className={`btn lg ${d.elder?.answer === NOT_SURE ? "" : "secondary"}`} aria-pressed={d.elder?.answer === NOT_SURE} onClick={() => answer(NOT_SURE, "Not sure yet")}>Not sure yet</button>
            <button className={`btn lg ${d.elder?.answer === IN_PERSON ? "" : "secondary"}`} aria-pressed={d.elder?.answer === IN_PERSON} onClick={() => answer(IN_PERSON, "Talk to me in person")}>Talk to me in person</button>
          </div>
        </>
      ) : d.decided && (
        <>
          <p className="small" style={{ margin: 0 }}>The family decided: <b>{d.options.find((o) => o.id === d.decided!.optionId)?.text}</b>, on {fmtShortDay(d.decided.at)}.</p>
          <p className="small" style={{ margin: 0 }}>Why: {d.decided.why}</p>
          <button className="btn lg" onClick={() => { actions.reopenDecision(d.id); toast("Reopened. Guardian has been told"); }}>Reopen</button>
          <p className="tiny" style={{ margin: 0 }}>{RECORD_NOTE}</p>
        </>
      )}
    </article>
  );
}

/** CC-297 criterion 2: on Elder's home, a decision waiting for her view. */
export function ElderDecisionPrompt() {
  const { state } = useStore();
  const waiting = waitingOnElder(state);
  if (!waiting.length) return null;
  return (
    <section className="elder-covering panel" aria-label="A family decision needs your view">
      <p className="covering-line">Guardian would like your view on {waiting.length === 1 ? "a family decision" : `${waiting.length} family decisions`}.</p>
      <Link to="/app/elder/family-decisions" className="btn lg">Give my view</Link>
    </section>
  );
}

/** CC-297 criteria 1 and 5: in the Privacy Center, Elder adds who sees family decisions. Guardian always does. */
export function PrivacyDecisions() {
  const { state, actions } = useStore();
  const toast = useToast();
  const isElder = state.persona === "elder";
  const people = decisionsPeople(state);
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-decisions">
      <div className="row">
        <Scale size={30} color="var(--blue)" style={{ flex: "none" }} />
        <div className="grow"><b id="pc-decisions">Family decisions</b><p className="muted small">Bigger choices Guardian asks the family about. {isElder ? "You're" : "Elder is"} asked first. Only {isElder ? "you" : "Elder"}, Guardian and the people {isElder ? "you add" : "Elder adds"} see them, and caregivers only during their shifts.</p></div>
      </div>
      <div className="stack" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-labelledby="pc-decisions-who">
        <b id="pc-decisions-who" className="small">Who sees family decisions</b>
        {decisionCandidates(state).map((m) => {
          const on = people.includes(m.id);
          return (
            <div key={m.id} className="row">
              <Avatar m={m} size={30} />
              <span className="grow">{m.short} <span className="tiny">{m.role === "pro" ? "Paid caregiver" : m.relation}</span></span>
              {isElder
                ? <Toggle checked={on} onChange={(v) => { actions.setDecisionsTo(v ? [...people, m.id] : people.filter((x) => x !== m.id)); toast(v ? `${m.short} will see family decisions` : `${m.short} won't see family decisions`); }} label={`${m.short} sees family decisions`} />
                : <span className={`badge ${on ? "green" : ""}`}>{on ? "Sees them" : "Doesn't"}</span>}
            </div>
          );
        })}
        <p className="tiny">{isElder ? "Guardian always sees them." : "Only Elder can change this. You always see them."}</p>
      </div>
    </section>
  );
}
