import { useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CalendarCheck, Check, Plus, Volume2, X } from "lucide-react";
import { useStore } from "../data/store";
import { meId, todayOf } from "../data/selectors";
import { can } from "../data/policy";
import {
  AFTER_LATER, ANSWER_MAX, CONTINUE, DEMO_BANNER, FOOTER, HEADING, LATER, NOTHING, QUESTIONS, REMINDER, STEP_MAX, STEP_WHERE, UNDER_HEADING,
  answerCandidates, answersFor, answersPeople, askedPeople, canLater, careCounts, checkToAnswer, countLines, currentCheck, myAnswers, nextDue,
  questionText, showsReminder, stepLine, stepOwners, stepProblem, whoSeesLine,
} from "../data/careCheck";
import { OPTION_MAX } from "../data/decisions";
import { ELDER, GUARDIAN } from "../data/demo";
import type { CareCheck, CareCheckStep, CareQuestion } from "../data/types";
import { Avatar, Segmented, Toggle, useSpeech, useToast } from "./ui";
import { fmtShortDay } from "../lib/time";
import "./sprint35.css";

const list = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** CC-303 – CC-305: the 3-month check. Guardian reviews it; Elder and family answer the three questions. */
export function CareCheckPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  return (
    <div className="page narrow stack care-check" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      {me === GUARDIAN ? <GuardianReview /> : me === ELDER ? <ElderQuestions /> : <CircleQuestions />}
    </div>
  );
}

/* ---------------- CC-303: Guardian's review ---------------- */

function GuardianReview() {
  const { state, actions } = useStore();
  const c = currentCheck(state);
  const head = <div className="page-head"><div><p className="page-kicker">3-month check</p><h1>{HEADING}</h1></div></div>;
  if (!c || !c.remindedAt) {
    const due = nextDue(state);
    return (
      <>
        {head}
        <section className="panel"><p className="muted" style={{ margin: 0 }}>No 3-month check is open right now.{due ? ` The next one is due ${fmtShortDay(due)}.` : ""}</p></section>
      </>
    );
  }
  const lines = countLines(careCounts(state, c));
  const waiting = !!c.laterAt && !c.remindedAgainAt;
  return (
    <>
      {head}
      {c.demo && <p className="cc-demo" role="note">{DEMO_BANNER}</p>}
      <p className="muted" style={{ margin: 0 }}>{UNDER_HEADING}</p>
      <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Counts">
        {lines.length
          ? <ul className="cc-counts">{lines.map(([bold, rest]) => <li key={bold}><b>{bold}</b>{rest}</li>)}</ul>
          : <p style={{ margin: 0 }}>{NOTHING}</p>}
        <p className="tiny" style={{ margin: 0 }}>{fmtShortDay(c.from)} to {fmtShortDay(c.to)}</p>
      </section>
      <p className="small cc-footer">{FOOTER}</p>
      {!c.continuedAt ? (
        <>
          <div className="row" style={{ "--gap": "10px" } as CSSProperties}>
            <button className="btn" onClick={() => actions.continueCareCheck(c.id)}>{CONTINUE}</button>
            {canLater(c) && <button className="btn secondary" onClick={() => actions.laterCareCheck(c.id)}>{LATER}</button>}
          </div>
          {waiting && <p className="small cc-later" role="status">{AFTER_LATER}</p>}
        </>
      ) : (
        <>
          <CircleAnswers c={c} />
          <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="cc-mine">
            <h2 id="cc-mine" className="t-sm" style={{ margin: 0 }}>Your answers</h2>
            <QuestionsForm c={c} note="Elder sees your answers too." />
          </section>
          <NextSteps c={c} />
          <FinishCheck c={c} />
        </>
      )}
    </>
  );
}

/** CC-304 criteria 1, 3 and 4: Elder's answers first, then each person's with their name. Skipped questions show nothing. */
function CircleAnswers({ c }: { c: CareCheck }) {
  const { state, me } = useStore();
  const groups = answersFor(state, me, c).filter((g) => g.by !== me);
  const others = askedPeople(state).filter((m) => m.id !== me).map((m) => m.short);
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="cc-said">
      <h2 id="cc-said" className="t-sm" style={{ margin: 0 }}>What Elder and the circle said</h2>
      {groups.length === 0
        ? <p className="muted small" style={{ margin: 0 }}>{others.length ? `${list(others)} ${others.length === 1 ? "was" : "were"} asked three questions. Their answers show here once they reply.` : "Nobody else has been asked yet."}</p>
        : groups.map((g) => (
          <article key={g.by} className={`cc-answers ${g.by === ELDER ? "elder" : ""}`} aria-label={`${g.name}'s answers`}>
            <h3 className="small" style={{ margin: 0 }}>{g.by === ELDER ? "Elder" : g.name}</h3>
            {g.answers.map((a) => <p key={a.question} style={{ margin: 0 }}><span className="muted">{questionText(a.question)}</span> {a.text}</p>)}
          </article>
        ))}
      <p className="tiny" style={{ margin: 0 }}>Elder's answers show only to the people she picks. Paid caregivers aren't asked and don't see answers.</p>
    </section>
  );
}

/** CC-305: next steps. Before each saves, the app says who will be able to see it there. */
function NextSteps({ c }: { c: CareCheck }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const today = todayOf(state);
  const [text, setText] = useState("");
  const [to, setTo] = useState<CareCheckStep["to"]>("visit");
  const [owner, setOwner] = useState<string>(GUARDIAN);
  const [date, setDate] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [problem, setProblem] = useState<string | null>(null);
  const add = () => {
    const input = { text, to, ...(to === "task" ? { owner, date } : {}), ...(to === "decision" ? { options } : {}) };
    const p = stepProblem(state, input);
    if (p) { setProblem(p); return; }
    actions.addCareCheckStep(c.id, input);
    toast(to === "visit" ? "Added to the next visit's questions" : to === "task" ? "Care task added" : "Posted. Elder is asked first");
    setText(""); setDate(""); setOptions(["", ""]); setProblem(null);
  };
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="cc-steps">
      <h2 id="cc-steps" className="t-sm" style={{ margin: 0 }}>Next steps</h2>
      {c.steps.length > 0 && (
        <ul className="cc-steps">
          {c.steps.map((st) => <li key={st.id}><Check size={16} color="var(--green)" aria-hidden="true" /> <span><b>{st.text}</b><br /><span className="small muted">{stepLine(state, st)}</span></span></li>)}
        </ul>
      )}
      <form className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Add a next step" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label className="field"><span>Next step</span><input className="input" aria-label="Next step" maxLength={STEP_MAX} value={text} onChange={(e) => { setText(e.target.value); setProblem(null); }} placeholder="e.g. Ask about in-home help" /></label>
        <Segmented label="Where it goes" value={to} onChange={(v) => { setTo(v); setProblem(null); }} options={(["visit", "task", "decision"] as const).map((v) => ({ value: v, label: STEP_WHERE[v] }))} />
        {to === "task" && (
          <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
            <label className="field grow"><span>Who</span>
              <select className="input" aria-label="Who" value={owner} onChange={(e) => setOwner(e.target.value)}>
                {stepOwners(state).map((m) => <option key={m.id} value={m.id}>{m.id === GUARDIAN ? "You" : m.short}</option>)}
              </select>
            </label>
            <label className="field grow"><span>Day</span><input className="input" type="date" aria-label="Day" min={today} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          </div>
        )}
        {to === "decision" && (
          <fieldset className="stack cc-options" style={{ "--gap": "8px" } as CSSProperties}>
            <legend className="small"><b>Options</b> <span className="muted">(2 or 3)</span></legend>
            {options.map((o, i) => (
              <div key={i} className="row" style={{ "--gap": "8px" } as CSSProperties}>
                <input className="input grow" aria-label={`Option ${i + 1}`} maxLength={OPTION_MAX} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
                {options.length > 2 && <button type="button" className="btn ghost sm" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions(options.filter((_, j) => j !== i))}><X size={16} /></button>}
              </div>
            ))}
            {options.length < 3 && <button type="button" className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={() => setOptions([...options, ""])}><Plus size={16} /> Add an option</button>}
          </fieldset>
        )}
        <p className="small cc-who" role="note">{whoSeesLine(state, to)}</p>
        {problem && <p className="small away-note" role="alert">{problem}</p>}
        <button className="btn secondary" style={{ alignSelf: "flex-start" }}><Plus size={16} /> Add step</button>
      </form>
    </section>
  );
}

function FinishCheck({ c }: { c: CareCheck }) {
  const { actions } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  return (
    <div className="stack" style={{ "--gap": "6px" } as CSSProperties}>
      <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { actions.finishCareCheck(c.id); toast("Check finished. The next one is in 3 months"); nav("/app/guardian"); }}>Finish the check</button>
      <p className="tiny" style={{ margin: 0 }}>Answers that come in later still show here until you finish.</p>
    </div>
  );
}

/* ---------------- CC-304: the three questions ---------------- */

/** The three questions as plain text boxes, for Guardian and family. Leaving one empty skips it. */
function QuestionsForm({ c, note }: { c: CareCheck; note: string }) {
  const { actions, me } = useStore();
  const toast = useToast();
  const saved = myAnswers(c, me);
  const [draft, setDraft] = useState<Partial<Record<CareQuestion, string>>>(saved);
  const save = () => {
    for (const q of QUESTIONS) if ((draft[q.key] ?? "").trim() !== (saved[q.key] ?? "")) actions.answerCareCheck(c.id, q.key, draft[q.key] ?? "");
    toast("Answers saved");
  };
  return (
    <form className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Your answers" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {QUESTIONS.map((q) => (
        <label key={q.key} className="field"><span>{q.text}</span>
          <textarea className="input" rows={2} aria-label={q.text} maxLength={ANSWER_MAX} value={draft[q.key] ?? ""} onChange={(e) => setDraft({ ...draft, [q.key]: e.target.value })} />
        </label>
      ))}
      <p className="tiny" style={{ margin: 0 }}>Leave a question empty to skip it. {note}</p>
      <button className="btn" style={{ alignSelf: "flex-start" }}>Save answers</button>
    </form>
  );
}

/** Family member: the three questions. Guardian and Elder see his answers. */
function CircleQuestions() {
  const { state, me } = useStore();
  const c = checkToAnswer(state, me);
  return (
    <>
      <div className="page-head"><div><p className="page-kicker">3-month check</p><h1>How are things going?</h1></div></div>
      {!c
        ? <section className="panel"><p className="muted" style={{ margin: 0 }}>{can(state, me, "read", "careCheck") ? "There's no 3-month check open right now." : "The 3-month check isn't shared with you right now."}</p></section>
        : (
          <>
            <p className="muted" style={{ margin: 0 }}>Guardian looks back over the last 3 months with Elder. Three short questions about how things are going for Elder.</p>
            <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Three questions">
              <QuestionsForm c={c} note="Guardian and Elder will see your answers." />
            </section>
            <CircleAnswersForMe c={c} />
          </>
        )}
    </>
  );
}

/** For Family member: Elder's answers, if she picked him. */
function CircleAnswersForMe({ c }: { c: CareCheck }) {
  const { state, me } = useStore();
  const elder = answersFor(state, me, c).find((g) => g.by === ELDER);
  if (!elder) return null;
  return (
    <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties} aria-label="Elder's answers">
      <h2 className="t-sm" style={{ margin: 0 }}>Elder said</h2>
      {elder.answers.map((a) => <p key={a.question} style={{ margin: 0 }}><span className="muted">{questionText(a.question)}</span> {a.text}</p>)}
    </section>
  );
}

/** CC-304 criteria 1, 2 and 4: Elder's large-button questions, read aloud, and who sees her answers. */
function ElderQuestions() {
  const { state, actions } = useStore();
  const toast = useToast();
  const { speak, supported } = useSpeech();
  const read = supported && state.settings.readAloud;
  const c = checkToAnswer(state, ELDER);
  const [open, setOpen] = useState<CareQuestion | null>(null);
  const [text, setText] = useState("");
  if (!c) {
    return (
      <>
        <div className="page-head"><div><p className="page-kicker">3-month check</p><h1>Three questions from Guardian</h1></div></div>
        <section className="panel"><p className="muted" style={{ margin: 0 }}>There's nothing to answer right now.</p></section>
        <ElderAnswersTo />
      </>
    );
  }
  const mine = myAnswers(c, ELDER);
  const start = (q: CareQuestion) => { setOpen(q); setText(mine[q] ?? ""); if (read) speak(questionText(q)); };
  const next = (q: CareQuestion) => { const i = QUESTIONS.findIndex((x) => x.key === q); const n = QUESTIONS[i + 1]; if (n && !mine[n.key]) start(n.key); else setOpen(null); };
  const save = (q: CareQuestion) => {
    actions.answerCareCheck(c.id, q, text);
    toast(text.trim() ? "Saved" : "Skipped");
    if (read) speak(text.trim() ? "Saved." : "Skipped.");
    next(q);
  };
  return (
    <>
      <div className="page-head"><div><p className="page-kicker">3-month check</p><h1>Three questions from Guardian</h1></div></div>
      <div className="row">
        <p className="grow covering-line cc-elder-intro">Answer as many as you like. You can skip any of them.</p>
        {read && <button className="btn secondary" style={{ width: 48, height: 48, padding: 0, flex: "none" }} aria-label="Read this to me" onClick={() => speak(`Guardian would like to hear how things are going. ${QUESTIONS.map((q) => q.text).join(" ")} You can skip any of them.`)}><Volume2 size={24} /></button>}
      </div>
      {open ? (
        <section className="panel stack elder-cc-question" style={{ "--gap": "12px" } as CSSProperties} aria-label={questionText(open)}>
          <div className="row">
            <p className="grow covering-line">{questionText(open)}</p>
            {read && <button className="btn secondary" style={{ width: 48, height: 48, padding: 0, flex: "none" }} aria-label="Read the question to me" onClick={() => speak(questionText(open))}><Volume2 size={24} /></button>}
          </div>
          <textarea className="input elder-cc-text" rows={3} aria-label="Your answer" maxLength={ANSWER_MAX} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn lg" onClick={() => save(open)}>Save</button>
          <button className="btn lg secondary" onClick={() => { if (!mine[open]) toast("Skipped"); next(open); }}>Skip</button>
        </section>
      ) : (
        <div className="stack elder-cc-list" style={{ "--gap": "10px" } as CSSProperties} role="group" aria-label="The three questions">
          {QUESTIONS.map((q) => (
            <button key={q.key} className={`btn lg ${mine[q.key] ? "" : "secondary"}`} onClick={() => start(q.key)}>
              {mine[q.key] && <Check size={24} aria-hidden="true" />} {q.text}
            </button>
          ))}
        </div>
      )}
      {!open && QUESTIONS.some((q) => mine[q.key]) && (
        <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties} aria-label="Your answers">
          {QUESTIONS.filter((q) => mine[q.key]).map((q) => <p key={q.key} style={{ margin: 0 }}><span className="muted">{q.text}</span> {mine[q.key]}</p>)}
        </section>
      )}
      <ElderAnswersTo />
    </>
  );
}

/** CC-304 criterion 2: Elder picks who sees her answers, Guardian only until she changes it. */
function ElderAnswersTo() {
  const { state, actions } = useStore();
  const toast = useToast();
  const people = answersPeople(state);
  return (
    <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="cc-who">
      <b id="cc-who">Who sees your answers</b>
      {answerCandidates(state).map((m) => {
        const on = people.includes(m.id);
        return (
          <div key={m.id} className="row">
            <Avatar m={m} size={36} />
            <span className="grow">{m.short} <span className="tiny">{m.relation}</span></span>
            <Toggle checked={on} onChange={(v) => { actions.setCareCheckAnswersTo(v ? [...people, m.id] : people.filter((x) => x !== m.id)); toast(v ? `${m.short} will see your answers` : `${m.short} won't see your answers`); }} label={`${m.short} sees my answers`} />
          </div>
        );
      })}
      <p className="tiny" style={{ margin: 0 }}>Your answers show first. Paid caregivers are never asked and never see them.</p>
    </section>
  );
}

/* ---------------- Home cards ---------------- */

/** CC-303 criterion 1: the reminder on Guardian's home. Hidden after Later until it asks again. */
export function GuardianCareCheckCard() {
  const { state } = useStore();
  const c = currentCheck(state);
  if (!c || !showsReminder(state)) return null;
  return (
    <section className="panel row cc-home" aria-label="3-month check">
      <CalendarCheck size={30} color="var(--guard)" style={{ flex: "none" }} aria-hidden="true" />
      <div className="grow">
        <p style={{ margin: 0 }}><b>{REMINDER}</b></p>
        {c.demo && <p className="tiny" style={{ margin: "2px 0 0" }}>{DEMO_BANNER}</p>}
      </div>
      <Link to="/app/guardian/care-check" className="btn sm">{c.continuedAt ? "Open" : "Start"}</Link>
    </section>
  );
}

/** CC-304 criterion 1: on Elder's home, until she has answered something. */
export function ElderCareCheckPrompt() {
  const { state } = useStore();
  const c = checkToAnswer(state, ELDER);
  if (!c || c.answers.some((a) => a.by === ELDER)) return null;
  return (
    <section className="elder-covering panel" aria-label="Three questions from Guardian">
      <p className="covering-line">Guardian would like to hear how things are going. Three short questions.</p>
      <Link to="/app/elder/care-check" className="btn lg">Answer the questions</Link>
    </section>
  );
}

/** CC-304 criterion 3: on Family member's board, until he has answered something. */
export function FamilyCareCheckCard() {
  const { state, me } = useStore();
  const c = checkToAnswer(state, me);
  if (!c || c.answers.some((a) => a.by === me)) return null;
  return (
    <section className="panel row cc-home" aria-label="Guardian's 3-month check">
      <CalendarCheck size={26} color="var(--blue)" style={{ flex: "none" }} aria-hidden="true" />
      <div className="grow">
        <p style={{ margin: 0 }}><b>Guardian's 3-month check</b></p>
        <p className="small muted" style={{ margin: 0 }}>Three short questions about how things are going for Elder. Guardian and Elder will see your answers.</p>
      </div>
      <Link to="/app/family/care-check" className="btn sm">Answer</Link>
    </section>
  );
}

/** CC-304 criterion 2: in the Privacy Center, who sees Elder's 3-month check answers. */
export function PrivacyCareCheck() {
  const { state, actions } = useStore();
  const toast = useToast();
  const isElder = state.persona === "elder";
  if (!isElder && state.persona !== "guardian") return null;
  const people = answersPeople(state);
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-carecheck">
      <div className="row">
        <CalendarCheck size={30} color="var(--blue)" style={{ flex: "none" }} aria-hidden="true" />
        <div className="grow"><b id="pc-carecheck">3-month check answers</b><p className="muted small">Every 3 months Guardian asks how things are going. {isElder ? "Your" : "Elder's"} answers show only to the people {isElder ? "you pick" : "she picks"}. Paid caregivers are never asked and never see answers.</p></div>
      </div>
      <div className="stack" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-label="Who sees the answers">
        {answerCandidates(state).map((m) => {
          const on = people.includes(m.id);
          return (
            <div key={m.id} className="row">
              <Avatar m={m} size={30} />
              <span className="grow">{m.short} <span className="tiny">{m.relation}</span></span>
              {isElder
                ? <Toggle checked={on} onChange={(v) => { actions.setCareCheckAnswersTo(v ? [...people, m.id] : people.filter((x) => x !== m.id)); toast(v ? `${m.short} will see your 3-month check answers` : `${m.short} won't see your 3-month check answers`); }} label={`${m.short} sees my 3-month check answers`} />
                : <span className={`badge ${on ? "green" : ""}`}>{on ? "Sees them" : "Doesn't"}</span>}
            </div>
          );
        })}
        {!isElder && <p className="tiny" style={{ margin: 0 }}>Only Elder can change this.</p>}
      </div>
    </section>
  );
}
