// Sprint 54: small pieces that sit on existing screens. The welcome guide for a new member (CC-415, CC-416), the
// gentle "still correct?" card and "Checked on" lines (CC-409, CC-410), the check-in pattern card (CC-366) and the
// "Good fit" hint on help requests (CC-392). Every rule lives in the data modules; these only show what they allow.

import { useState, type CSSProperties } from "react";
import { ClipboardCheck, HandHeart, Sparkles, Users } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf } from "../data/selectors";
import { HELP_KINDS } from "../data/help";
import { GUARDIAN, ELDER } from "../data/demo";
import type { HelpRequest, KeyInfo } from "../data/types";
import * as welcome from "../data/welcomeGuide";
import * as review from "../data/keyReview";
import * as trends from "../data/checkinTrends";
import * as fit from "../data/helpFit";
import { fmtShortDay, fmtTime } from "../lib/time";
import { MotionIcon, Ring, Sheet, useToast } from "./ui";

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;
const kindLabel = (k: HelpRequest["kind"]) => HELP_KINDS.find((x) => x.key === k)?.label ?? "Help";

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-415, CC-416: the welcome guide                                                                                */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The three steps, built from what `memberId` can already see. */
export function WelcomeGuideSheet({ memberId, onDone, preview }: { memberId: string; onDone: () => void; preview?: boolean }) {
  const { state, actions } = useStore();
  const [step, setStep] = useState(0);
  const g = welcome.guideFor(state, memberId);
  const finish = () => { if (!preview) actions.finishWelcomeGuide(memberId); onDone(); };
  const last = step === welcome.STEPS.length - 1;
  return (
    <Sheet title="Welcome to the circle" onClose={finish}>
      <div className="stack wg-guide" style={gap("14px")} data-testid="welcome-guide">
        <div className="row wg-progress" style={gap("10px")}>
          <Ring value={(step + 1) / welcome.STEPS.length} size={40} stroke={5} glow label={`Step ${step + 1} of ${welcome.STEPS.length}`} />
          <h3 className="wg-step-title">{welcome.STEPS[step]}</h3>
        </div>
        {step === 0 && (
          <>
            <blockquote className="wg-note">{g.note}<span className="tiny muted">From {nameOf(state, GUARDIAN)}</span></blockquote>
            {g.people.length > 0 && (
              <ul className="wg-people" aria-label="People in the circle">
                {g.people.map((p) => <li key={p.id}><b>{nameOf(state, p.id)}</b> <span className="muted small">{p.role}{p.you ? " (you)" : ""}</span></li>)}
              </ul>
            )}
          </>
        )}
        {step === 1 && (
          g.help.length
            ? <ul className="wg-help" aria-label="Open help requests">{g.help.map((h) => <li key={h.id}><MotionIcon icon={HandHeart} size={18} /> <span><b>{kindLabel(h.kind)}</b> <span className="muted small">{fmtShortDay(h.date)} at {fmtTime(h.time)}</span></span></li>)}</ul>
            : <p className="muted">Nothing open right now. When someone asks for help, it shows on the Help board.</p>
        )}
        {step === 2 && (
          g.shared.length
            ? <ul className="wg-shared" aria-label="What Elder shares with you">{g.shared.map((x) => <li key={x}>{x}</li>)}</ul>
            : <p className="muted">Elder hasn't shared anything else with you yet. She can change that any time.</p>
        )}
        {step === 2 && <p className="tiny muted">This is everything you can see today. Elder decides, and it can change.</p>}
        <div className="row between" style={gap("8px")}>
          {step > 0 ? <button type="button" className="btn secondary" onClick={() => setStep(step - 1)}>Back</button> : <button type="button" className="btn plain" onClick={finish}>Skip</button>}
          {last ? <button type="button" className="btn" onClick={finish}>Finish</button> : <button type="button" className="btn" onClick={() => setStep(step + 1)}>Next</button>}
        </div>
      </div>
    </Sheet>
  );
}

/** Shown once, the first time someone opens Circle Care after accepting an invite. */
export function WelcomeGuideGate() {
  const { state } = useStore();
  const me = meId(state.persona);
  const [closed, setClosed] = useState(false);
  if (closed || !welcome.guideDue(state, me)) return null;
  return <WelcomeGuideSheet memberId={me} onDone={() => setClosed(true)} />;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-409, CC-410: is this still correct?                                                                           */
/* ---------------------------------------------------------------------------------------------------------------- */

export function KeyReviewCard() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const due = review.dueItems(state, me);
  if (!due.length) return null;
  return (
    <section className="panel stack kr-card" style={gap("10px")} aria-labelledby="kr-h" data-testid="key-review">
      <div className="row" style={gap("10px")}>
        <span className="s52-badge" aria-hidden="true"><MotionIcon icon={ClipboardCheck} size={20} /></span>
        <h2 id="kr-h" className="notes-h" style={{ margin: 0 }}>Worth a quick look</h2>
      </div>
      <ul className="kr-list">
        {due.map((d) => (
          <li key={d.key} className="kr-row">
            <span className="grow"><b>{d.label}</b><span className="small muted" style={{ display: "block" }}>{d.sinceLabel ? `Last checked or changed ${d.sinceLabel}` : "Not checked yet"}</span></span>
            <span className="row wrap" style={gap("6px")}>
              <button type="button" className="btn sm" onClick={() => { actions.markKeyInfoCorrect(d.key); toast(`${d.label} marked still correct`); }} aria-label={`Still correct: ${d.label}`}>Still correct</button>
              <button type="button" className="btn sm plain" onClick={() => { actions.snoozeKeyReview(d.key); toast("We'll ask again in 30 days"); }} aria-label={`Not now: ${d.label}`}>Not now</button>
            </span>
          </li>
        ))}
      </ul>
      <p className="tiny muted">Every few months, so the people helping Elder have the right details. Nobody else is told.</p>
    </section>
  );
}

/** CC-410: "Checked on" for a page, with "Still correct" for Guardian. */
export function CheckedOn({ k }: { k: KeyInfo }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const on = review.checkedOn(state, k);
  const mayCheck = review.canReview(state, me);
  if (!on && !mayCheck) return null;
  const label = review.ITEMS.find((x) => x.key === k)!.label;
  return (
    <p className="small kr-checked row wrap" style={gap("8px")} data-testid={`checked-${k}`}>
      <span>{on ? `Checked on ${on}` : "Not checked yet"}</span>
      {mayCheck && <button type="button" className="btn sm plain" onClick={() => { actions.markKeyInfoCorrect(k); toast(`${label} marked still correct`); }} aria-label={`Still correct: ${label}`}>Still correct</button>}
    </p>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-366: a pattern from visit check-ins                                                                           */
/* ---------------------------------------------------------------------------------------------------------------- */

export function TrendCards() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const list = trends.trendsFor(state, me);
  if (!list.length) return null;
  const next = trends.nextVisitFor(state, me);
  return (
    <>
      {list.map((t) => (
        <section key={t.item} className="panel stack tr-card" style={gap("8px")} aria-labelledby={`tr-${t.item}`} data-testid={`trend-${t.item}`}>
          <h2 id={`tr-${t.item}`} className="notes-h" style={{ margin: 0 }}>{t.label}: noticed {t.dates.length} times lately</h2>
          <p className="small" style={{ margin: 0 }}>On {t.dates.join(", ")}. It may be nothing, and it may be worth asking about.</p>
          {next
            ? <button type="button" className="btn sm secondary" style={{ alignSelf: "flex-start" }} onClick={() => { actions.askTrendAtVisit(t.item); toast("Added to the next visit's questions"); }}>Ask at the next visit</button>
            : <p className="tiny muted" style={{ margin: 0 }}>There's no visit planned yet to add a question to.</p>}
        </section>
      ))}
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-392: who is a good fit for a request                                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

export function FitList({ r }: { r: HelpRequest }) {
  const { state } = useStore();
  const me = meId(state.persona);
  if (r.status !== "open") return null;
  if (me === GUARDIAN || me === ELDER) {
    const list = fit.fitList(state, r);
    if (!list.some((x) => x.fit)) return null;
    return (
      <div className="fit-list" aria-label="Who it went to">
        <p className="tiny muted" style={{ margin: 0 }}><Users size={14} aria-hidden="true" /> Who it went to</p>
        <ul>
          {list.map((x) => <li key={x.id}>{nameOf(state, x.id)}{x.fit && <span className="fit-badge"><Sparkles size={12} aria-hidden="true" /> Good fit</span>}</li>)}
        </ul>
      </div>
    );
  }
  if (!fit.isGoodFit(state, me, r)) return null;
  return <p className="small fit-you"><span className="fit-badge"><Sparkles size={12} aria-hidden="true" /> Good fit</span> Your help profile says you can, and you're usually free that day.</p>;
}
