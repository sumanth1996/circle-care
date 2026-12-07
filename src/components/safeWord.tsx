import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, EyeOff, KeyRound, Phone, PhoneIncoming, ScanFace, ShieldAlert, ShieldCheck, ShieldQuestion, Trash2, Volume2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member, nameOf } from "../data/selectors";
import { canRevealSafeWord, roleOf } from "../data/policy";
import { ELDER } from "../data/demo";
import {
  ASK_FOR_WORD, CHECK_TITLE, HAS_WORD, NO_WORD, PICK_NOTE, SHOW_SECONDS, TALK_COUNT, TALK_NOTE, WORD_MAX, WORD_WARNING,
  answerLine, callCheckLog, callCheckPeople, checksThisWeek, checksToAnswer, elderCallChecks, hasSafeWord, lateLine,
  questionFor, safeWordCandidates, safeWordPeople, waitingLine, wordProblem,
} from "../data/safeWord";
import { SCAM_KINDS, openScams, scamGuardians } from "../data/scams";
import { getFile, putFile } from "../lib/secureStorage";
import { fmtShortDay, fmtTime, uid } from "../lib/time";
import { Avatar, Sheet, Toggle, useSpeech, useToast } from "./ui";
import "./sprint39.css";

// Sprint 39: Safe Word & Power-Out, the scam half (CC-316 – CC-318). The word is written, encrypted, to the device's
// file store and read back only after "Confirm it's you". The state keeps a salted hash and never the word.

const fmtWhen = (iso: string) => `${fmtShortDay(new Date(iso))} at ${fmtTime(new Date(iso))}`;
const telOf = (phone?: string) => `tel:${(phone ?? "").replace(/[^+\d]/g, "")}`;

/** Writes a word to the encrypted file store and returns its id. */
export async function storeWord(word: string) {
  const id = uid("sw");
  await putFile(id, new TextEncoder().encode(word.trim()));
  return id;
}

async function readWord(fileId: string) {
  const buf = await getFile(fileId);
  return buf ? new TextDecoder().decode(buf) : null;
}

/** CC-316 criterion 2: the same check the Privacy Center uses before a download. */
export function ConfirmItsYou({ why, onConfirm, onClose }: { why: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet title="Confirm it's you" onClose={onClose}>
      <div className="stack center">
        <ScanFace size={56} color="var(--blue)" style={{ margin: "0 auto" }} />
        <p>{why}</p>
        <button className="btn lg block" onClick={onConfirm}>Confirm with Face ID</button>
      </div>
    </Sheet>
  );
}

/** CC-316 criterion 2: shows a stored word for 30 seconds, then hides it. */
function RevealWord({ fileId, label, onHide }: { fileId: string; label: string; onHide: () => void }) {
  const [word, setWord] = useState<string | null>();
  const [left, setLeft] = useState(SHOW_SECONDS);
  useEffect(() => {
    let gone = false;
    readWord(fileId).then((w) => { if (!gone) setWord(w); }).catch(() => { if (!gone) setWord(null); });
    return () => { gone = true; };
  }, [fileId]);
  useEffect(() => {
    const t = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (left <= 0) onHide(); }, [left, onHide]);
  return (
    <div className="sw-reveal" role="status" aria-label={label}>
      {word === undefined ? <p className="muted">Opening</p> : word === null ? <p>This word isn't stored on this device.</p> : <p className="sw-word">{word}</p>}
      <p className="small muted" style={{ margin: 0 }}>Hides in {Math.max(left, 0)} seconds. Don't write it down where others can see it.</p>
      <button type="button" className="btn secondary" onClick={onHide}><EyeOff size={18} /> Hide now</button>
    </div>
  );
}

/** Opens a stored word after "Confirm it's you". `onOpen` audits the view. */
function SeeWordButton({ fileId, label, button, onOpen }: { fileId: string; label: string; button: string; onOpen: () => void }) {
  const [step, setStep] = useState<"idle" | "confirm" | "shown">("idle");
  if (step === "shown") return <RevealWord fileId={fileId} label={label} onHide={() => setStep("idle")} />;
  return (
    <>
      <button type="button" className="btn" onClick={() => setStep("confirm")}><KeyRound size={18} /> {button}</button>
      {step === "confirm" && <ConfirmItsYou why={`Seeing the family safe word needs a quick check. It shows for ${SHOW_SECONDS} seconds.`} onClose={() => setStep("idle")} onConfirm={() => { onOpen(); setStep("shown"); }} />}
    </>
  );
}

/** Elder picks who knows the word: guardians and family only. */
function PeoplePicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { state } = useStore();
  return (
    <div className="stack" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-label="Who may know the word">
      <b className="small">Who may know it</b>
      {safeWordCandidates(state).map((m) => (
        <div key={m.id} className="row">
          <Avatar m={m} size={30} />
          <span className="grow">{m.short} <span className="tiny">{m.relation}</span></span>
          <Toggle checked={value.includes(m.id)} onChange={(v) => onChange(v ? [...value, m.id] : value.filter((x) => x !== m.id))} label={`${m.short} may know the family safe word`} />
        </div>
      ))}
      <p className="tiny" style={{ margin: 0 }}>{PICK_NOTE}</p>
    </div>
  );
}

/** A word field with the rules shown as you type. */
function WordForm({ submit, cta, people }: { submit: (word: string) => Promise<void>; cta: string; people?: ReactNode }) {
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const problem = wordProblem(word);
  return (
    <form className="stack" style={{ "--gap": "10px" } as CSSProperties} onSubmit={async (e) => {
      e.preventDefault();
      setTried(true);
      if (problem || busy) return;
      setBusy(true);
      try { await submit(word); setWord(""); setTried(false); } finally { setBusy(false); }
    }}>
      <label className="field"><span>Safe word or short phrase</span>
        <input className="input" value={word} maxLength={WORD_MAX + 10} autoComplete="off" spellCheck={false} onChange={(e) => setWord(e.target.value)} placeholder="Something only your family would know" />
      </label>
      <p className="tiny" style={{ margin: 0 }}>Pick something easy to say on the phone and hard to guess. Not a PIN, a password or a pet's name everyone knows.</p>
      {tried && problem && <p className="small sw-error" role="alert">{problem}</p>}
      {people}
      <button className="btn" type="submit" disabled={busy}>{busy ? "Saving" : cta}</button>
    </form>
  );
}

/** CC-316: the family safe word, for each person. Elder sets it; the people she picks can see it. */
export function SafeWordPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const me = meId(state.persona);
  const isElder = me === ELDER;
  const w = state.safeWord;
  const sug = state.safeWordSuggestion;
  const [people, setPeople] = useState<string[]>(() => safeWordPeople(state));
  const [changing, setChanging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [sugPeople, setSugPeople] = useState<string[]>(() => (sug ? [sug.by] : []));
  const back = isElder ? "/app/elder" : state.persona === "family" ? "/app/family" : `/app/${state.persona}`;
  const canSuggest = roleOf(state, me) === "guardian";

  return (
    <div className={`page ${isElder ? "" : "narrow"} stack sw-page`} style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" style={isElder ? { fontSize: "inherit" } : undefined} onClick={() => nav(back)}><ArrowLeft /> {isElder ? "Home" : "Back"}</button>
      <div className="page-head"><div><p className="page-kicker">Scam safety</p><h1>Family safe word</h1></div>{w ? <span className="badge green">Set</span> : <span className="badge">Not set</span>}</div>
      <p className="muted">{isElder
        ? "If someone calls sounding like family and asks for money or a code, ask them for this word. A real family member will know it."
        : "If someone calls Elder sounding like family, she can ask them for this word. A real family member will know it."}</p>

      {/* Elder: set it, see it, change who knows it, change or remove it. */}
      {isElder && !w && (
        <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Set a family safe word">
          <h2 className="section-title" style={{ margin: 0 }}>Set a family safe word</h2>
          <WordForm cta="Save the safe word" people={<PeoplePicker value={people} onChange={setPeople} />} submit={async (word) => {
            const fileId = await storeWord(word);
            actions.setSafeWord(word, fileId, people);
            toast(people.length ? "Saved. The people you picked have been told, without the word" : "Saved. Nobody else knows it yet");
          }} />
        </section>
      )}
      {isElder && w && (
        <>
          <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Your family safe word">
            <p className="sw-line"><ShieldCheck size={22} aria-hidden="true" /> {HAS_WORD.replace("Elder has", "You have")}</p>
            <p className="tiny" style={{ margin: 0 }}>Set {fmtWhen(w.setAt)}{w.changedAt ? ` · changed ${fmtWhen(w.changedAt)}` : ""}</p>
            <SeeWordButton fileId={w.fileId} label="Your family safe word" button="See the word" onOpen={() => actions.viewSafeWord()} />
          </section>
          <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Who knows it">
            <PeoplePicker value={safeWordPeople(state)} onChange={(ids) => { actions.setSafeWordPeople(ids); setPeople(ids); toast("Saved"); }} />
          </section>
          <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Change or remove the word">
            {changing ? (
              <>
                <h2 className="section-title" style={{ margin: 0 }}>A new safe word</h2>
                <WordForm cta="Save the new word" submit={async (word) => {
                  const fileId = await storeWord(word);
                  actions.setSafeWord(word, fileId, safeWordPeople(state));
                  setChanging(false);
                  toast("Changed. The people who know it have been told, without the word");
                }} />
                <button type="button" className="btn plain" onClick={() => setChanging(false)}>Cancel</button>
              </>
            ) : (
              <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
                <button type="button" className="btn secondary" onClick={() => setChanging(true)}>Change the word</button>
                <button type="button" className="btn plain" onClick={() => setRemoving(true)}><Trash2 size={18} /> Remove it</button>
              </div>
            )}
          </section>
        </>
      )}
      {isElder && sug && (
        <section className="panel stack sw-suggestion" style={{ "--gap": "12px" } as CSSProperties} aria-label="A suggested safe word">
          <p className="sw-line"><KeyRound size={22} aria-hidden="true" /> {nameOf(state, sug.by)} suggested a family safe word. Nothing changes until you say yes.</p>
          <SeeWordButton fileId={sug.fileId} label="The suggested word" button="See the suggestion" onOpen={() => actions.viewSafeWordSuggestion()} />
          <PeoplePicker value={sugPeople} onChange={setSugPeople} />
          <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
            <button type="button" className="btn" onClick={() => { actions.acceptSafeWordSuggestion(sugPeople); toast("Saved as your family safe word"); }}>Use this word</button>
            <button type="button" className="btn secondary" onClick={() => { actions.declineSafeWordSuggestion(); toast(`${nameOf(state, sug.by)} will be told. Nothing changed`); }}>No thanks</button>
          </div>
        </section>
      )}

      {/* Everyone else: the word if Elder picked them; otherwise only that there is one. */}
      {!isElder && (
        <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Elder's family safe word">
          <p className="sw-line"><ShieldCheck size={22} aria-hidden="true" /> {w ? HAS_WORD : NO_WORD}</p>
          {w && canRevealSafeWord(state, me) && (
            <>
              <p className="tiny" style={{ margin: 0 }}>Elder picked you to know it. Seeing it is recorded in her access history: who and when, never the word.</p>
              <SeeWordButton fileId={w.fileId} label="Elder's family safe word" button="See the word" onOpen={() => actions.viewSafeWord()} />
            </>
          )}
          {w && !canRevealSafeWord(state, me) && <p className="small muted" style={{ margin: 0 }}>Only the people Elder picks can see it.</p>}
        </section>
      )}
      {canSuggest && (
        <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Suggest a safe word">
          <h2 className="section-title" style={{ margin: 0 }}>Suggest a word to Elder</h2>
          {sug ? <p className="small muted" style={{ margin: 0 }}>You suggested a word {fmtWhen(sug.at)}. Nothing changes until Elder says yes.</p> : (
            <>
              <p className="small muted" style={{ margin: 0 }}>Elder decides. Nothing is saved as her safe word until she says yes, and she picks who knows it.</p>
              <WordForm cta="Send the suggestion to Elder" submit={async (word) => {
                const fileId = await storeWord(word);
                actions.suggestSafeWord(word, fileId);
                toast("Sent to Elder to decide");
              }} />
            </>
          )}
        </section>
      )}

      {removing && (
        <Sheet title="Remove the safe word?" onClose={() => setRemoving(false)}>
          <div className="stack">
            <p>The word is deleted from this device. The people who knew it are told it changed, without the word.</p>
            <button className="btn lg block danger" onClick={() => { actions.removeSafeWord(); setRemoving(false); toast("The safe word was removed"); }}><Trash2 size={20} /> Remove it</button>
            <button className="btn lg block plain" onClick={() => setRemoving(false)}>Keep it</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** CC-316 criterion 4: shown instead of sending when a message or note holds the family safe word. */
export function SafeWordWarning({ onEdit }: { onEdit: () => void }) {
  return (
    <Sheet title="This looks like the family safe word" onClose={onEdit}>
      <div className="hint big-targets stack" style={{ "--gap": "14px" } as CSSProperties}>
        <div className="hint-icon"><KeyRound size={26} /></div>
        <p role="alert">{WORD_WARNING}</p>
        <button type="button" className="btn lg" onClick={onEdit}>Edit</button>
        <p className="tiny center">Only you see this check. Nothing was sent.</p>
      </div>
    </Sheet>
  );
}

/* ---------------- CC-317: "Is this really them?" ---------------- */

/** Elder's home: the one-tap check, next to "Is this a scam?". */
export function ElderCallCheckTile() {
  return (
    <Link to="/app/elder/call-check" className="elder-tile sw-check-tile">
      <PhoneIncoming size={56} aria-hidden="true" />
      <span className="grow"><span className="v" style={{ display: "block" }}>Is this really them?</span><span className="s" style={{ display: "block" }}>A caller says they're family</span></span>
    </Link>
  );
}

/** Elder's cards: waiting, the answer (large and read aloud once), or the 10-minute line. */
export function ElderCallChecks() {
  const { state, actions } = useStore();
  const { speak, supported } = useSpeech();
  const list = elderCallChecks(state);
  const readAloud = state.settings.readAloud && supported;
  const toSay = list.find((c) => c.answer && !c.spokenAt);
  // CC-317 criterion 2: the answer is read aloud once, as soon as it arrives.
  useEffect(() => {
    if (!toSay) return;
    if (readAloud) speak(answerLine(state, toSay));
    actions.spokeCallCheck(toSay.id);
  }, [toSay?.id, readAloud]);
  if (!list.length) return null;
  return (
    <section className="stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Is this really them?">
      {list.map((c) => {
        const answered = !!c.answer;
        const text = answered ? answerLine(state, c) : c.lateAt ? lateLine(state) : waitingLine(state, c);
        return (
          <article key={c.id} className={`panel sw-elder-card ${c.answer === "no" || (!answered && c.lateAt) ? "warn" : answered ? "ok" : ""}`} aria-live="polite">
            {c.answer === "yes" ? <CheckCircle2 size={36} aria-hidden="true" /> : <ShieldAlert size={36} aria-hidden="true" />}
            <div className="grow stack" style={{ "--gap": "10px" } as CSSProperties}>
              <p className="sw-elder-answer">{text}</p>
              {!answered && hasSafeWord(state) && <p className="sw-ask-word">{ASK_FOR_WORD}</p>}
              <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
                {answered && readAloud && <button className="btn secondary lg" onClick={() => speak(text)}><Volume2 size={22} /> Read again</button>}
                {(answered || c.lateAt) && <button className="btn lg" onClick={() => actions.seeCallCheck(c.id)}>OK</button>}
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}

/** CC-317: Elder picks who the caller said they were and asks them. The safe word hint shows, never the word. */
export function ElderCallCheckPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const [who, setWho] = useState<string>();
  const [asked, setAsked] = useState(false);
  const people = callCheckPeople(state);
  const g = scamGuardians(state)[0];
  return (
    <div className="page stack sw-call-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost" style={{ alignSelf: "flex-start", fontSize: "inherit", paddingLeft: 0 }} onClick={() => nav("/app/elder")}><ArrowLeft /> Home</button>
      <h1 style={{ fontSize: "1.8em" }}>Is this really them?</h1>
      {hasSafeWord(state) && <p className="sw-ask-word big"><ShieldQuestion size={28} aria-hidden="true" /> {ASK_FOR_WORD}</p>}
      {asked ? (
        <>
          <ElderCallChecks />
          <button className="btn secondary lg block" onClick={() => nav("/app/elder")}>Back to home</button>
        </>
      ) : (
        <>
          <p className="muted">Who did the caller say they were? We'll ask that person{g ? ` and ${g.short}` : ""} straight away. Circle Care never listens to or records the call.</p>
          <div className="stack" role="radiogroup" aria-label="Who did they say they were?" style={{ "--gap": "10px" } as CSSProperties}>
            {people.map((m) => (
              <button key={m.id} role="radio" aria-checked={who === m.id} className={`list-row cc22-kind ${who === m.id ? "on" : ""}`} onClick={() => setWho(m.id)}>
                <Avatar m={m} size={44} />
                <span className="grow">{m.short} <span className="muted" style={{ fontSize: "0.8em" }}>{m.relation}</span></span>
                {who === m.id && <span className="badge blue">Selected</span>}
              </button>
            ))}
          </div>
          {people.length === 0 && <p>There's nobody to ask yet. Hang up and call someone you trust.</p>}
          {who && <button className="btn lg block" onClick={() => { actions.startCallCheck(who); setAsked(true); }}>Ask {member(state, who)?.short}</button>}
          <p className="small muted">Don't send money or share a code while you wait.</p>
        </>
      )}
    </div>
  );
}

/** CC-317: the person asked (or a guardian) answers Yes or No. They see only the question. */
export function CallCheckAnswerPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const { id } = useParams();
  const me = meId(state.persona);
  const q = id ? questionFor(state, me, id) : null;
  const elder = member(state, ELDER);
  if (!q) {
    return (
      <div className="page narrow stack" style={{ "--gap": "16px" } as CSSProperties}>
        <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
        <h1>{CHECK_TITLE}</h1>
        <p className="muted">This check isn't for you, or it isn't here any more.</p>
      </div>
    );
  }
  const who = q.mine ? "you" : nameOf(state, q.askedId);
  return (
    <div className="page narrow stack" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      <div className="page-head"><div><p className="page-kicker">Is this really them? · {fmtTime(new Date(q.at))}</p><h1>{q.mine ? CHECK_TITLE : `Did ${who} just call Elder?`}</h1></div></div>
      <p>Elder got a call from someone saying they're {who}. {q.mine ? "Answer so she knows if it's really you." : `${nameOf(state, q.askedId)} was asked too. The first answer counts.`}</p>
      {q.answer ? (
        <section className="panel sw-answered" role="status">
          <CheckCircle2 size={24} aria-hidden="true" />
          <p className="grow" style={{ margin: 0 }}>{q.answeredBy === me ? "You" : nameOf(state, q.answeredBy)} answered {q.answer === "yes" ? "Yes" : "No"} at {fmtTime(new Date(q.answeredAt!))}. Elder sees it on her home.</p>
        </section>
      ) : (
        <div className="grid-2">
          <button className="btn lg" onClick={() => { actions.answerCallCheck(q.id, "yes"); toast("Elder will see your answer"); }}>Yes, {q.mine ? "it was me" : `it was ${who}`}</button>
          <button className="btn lg danger" onClick={() => { actions.answerCallCheck(q.id, "no"); toast("Elder and Guardian have been told"); }}>No, {q.mine ? "it wasn't me" : `it wasn't ${who}`}</button>
        </div>
      )}
      <a href={telOf(elder?.phone)} className="btn secondary lg block"><Phone size={20} /> Call Elder</a>
      <p className="tiny">Circle Care never records or listens to Elder's calls.</p>
    </div>
  );
}

/** Guardian's home, and Family member's Help board: checks waiting for their answer. */
export function CallChecksToAnswer() {
  const { state } = useStore();
  const me = meId(state.persona);
  const list = checksToAnswer(state, me);
  if (!list.length) return null;
  const base = state.persona === "family" ? "/app/family" : `/app/${state.persona}`;
  return (
    <section className="panel stack sw-to-answer" style={{ "--gap": "10px" } as CSSProperties} aria-label="Did you just call Elder?">
      <h2 className="section-title" style={{ margin: 0 }}><PhoneIncoming size={20} aria-hidden="true" /> {CHECK_TITLE}</h2>
      {list.map((c) => (
        <Link key={c.id} className="list-row" to={`${base}/call-check/${c.id}`}>
          <span className="grow"><b>Someone saying they're {c.askedId === me ? "you" : nameOf(state, c.askedId)}</b><span className="list-sub" style={{ display: "block" }}>Asked at {fmtTime(new Date(c.at))}</span></span>
          <span className="badge orange">Answer</span>
        </Link>
      ))}
    </section>
  );
}

/* ---------------- CC-318: Guardian's Scam help ---------------- */

/** Guardian's Scam help: open scam reports and every "Is this really them?" check. Nobody else has this page. */
export function ScamHelpPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  if (roleOf(state, me) !== "guardian") {
    return (
      <div className="page narrow stack" style={{ "--gap": "16px" } as CSSProperties}>
        <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
        <h1>Scam help</h1>
        <p className="muted">Only Elder's guardians can open this.</p>
      </div>
    );
  }
  const scams = openScams(state);
  const log = callCheckLog(state, me);
  const week = checksThisWeek(state);
  return (
    <div className="page narrow stack" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav("/app/guardian")}><ArrowLeft /> Home</button>
      <div className="page-head"><div><p className="page-kicker">Scam help</p><h1>Calls and scam checks</h1></div></div>
      <CallChecksToAnswer />
      {week >= TALK_COUNT && <p className="sw-talk" role="note">{TALK_NOTE}</p>}

      <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Is this really them? checks">
        <div className="section-head"><h2 className="section-title">"Is this really them?" checks</h2><span className="tiny">{week} in the last 7 days</span></div>
        <p className="small muted" style={{ margin: 0 }}>When, who Elder asked about and the answer. Circle Care never records the call itself.</p>
        {log.length === 0 && <p className="muted">No checks yet.</p>}
        <div className="list">
          {log.map((c) => (
            <div key={c.id} className="list-row">
              <span className="grow"><b>{c.asked}</b><span className="list-sub" style={{ display: "block" }}>{fmtWhen(c.at)}{c.answeredBy ? ` · answered by ${c.answeredBy}` : ""}</span></span>
              <span className={`badge ${c.tone}`}>{c.answer}</span>
              {c.scamId && <Link className="btn sm secondary" to={`/app/guardian/scams/${c.scamId}`}>Report</Link>}
            </div>
          ))}
        </div>
      </section>

      <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Open scam reports">
        <h2 className="section-title">Open scam reports</h2>
        {scams.length === 0 && <p className="muted">None open.</p>}
        <div className="list">
          {scams.map((r) => (
            <Link key={r.id} className="list-row" to={`/app/guardian/scams/${r.id}`}>
              <span className="grow"><b>{SCAM_KINDS.find((k) => k.kind === r.kind)?.label}</b><span className="list-sub" style={{ display: "block" }}>{fmtWhen(r.at)}{r.callCheckId ? " · from an \"Is this really them?\" check" : ""}</span></span>
              <span className="badge orange">Open</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ---------------- Home and Privacy Center pieces ---------------- */

/** Elder's home: Guardian suggested a word. */
export function ElderSafeWordPrompt() {
  const { state } = useStore();
  const sug = state.safeWordSuggestion;
  if (!sug) return null;
  return (
    <Link to="/app/elder/safe-word" className="panel sw-prompt">
      <KeyRound size={30} aria-hidden="true" />
      <span className="grow"><b style={{ display: "block" }}>{nameOf(state, sug.by)} suggested a family safe word</b><span className="muted">Nothing changes until you say yes.</span></span>
    </Link>
  );
}

/** Privacy Center: the safe word, which only Elder sets. */
export function PrivacySafeWord() {
  const { state } = useStore();
  const nav = useNavigate();
  const isElder = state.persona === "elder";
  const n = safeWordPeople(state).length;
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-safeword">
      <div className="row">
        <KeyRound size={30} color="var(--blue)" style={{ flex: "none" }} />
        <div className="grow"><b id="pc-safeword">Family safe word</b><p className="muted small">{state.safeWord
          ? `${isElder ? "You have" : "Elder has"} one. ${n === 0 ? "Nobody else knows it." : `${n} ${n === 1 ? "person" : "people"} ${isElder ? "you picked" : "she picked"} can see it.`} It's stored encrypted and never appears in alerts, recaps, the access history or downloads.`
          : `${isElder ? "You haven't" : "Elder hasn't"} set one. Only ${isElder ? "you" : "she"} can, and only ${isElder ? "you pick" : "she picks"} who knows it.`}</p></div>
        <button className="btn sm secondary" onClick={() => nav(isElder ? "/app/elder/safe-word" : `/app/${state.persona}/safe-word`)}>{isElder ? (state.safeWord ? "Open" : "Set one") : "Open"}</button>
      </div>
    </section>
  );
}

/** Whether the "Is this really them?" nav item shows for a family member. */
export const hasCheckToAnswer = (state: Parameters<typeof checksToAnswer>[0], me: string) => checksToAnswer(state, me).length > 0;
