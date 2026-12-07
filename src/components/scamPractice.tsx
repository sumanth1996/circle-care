import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, DoorOpen, GraduationCap, Mail, MessageSquare, PhoneCall, ShieldAlert, ShieldCheck, Volume2, type LucideIcon } from "lucide-react";
import { useStore } from "../data/store";
import {
  PRACTICE_EXAMPLES, PRACTICE_KIND_LABEL, practiceSet, practiceVerdict, practicedLine, practicedToday, toldGuardianToday,
  type PracticeExample, type PracticeKind,
} from "../data/scamPractice";
import { MotionIcon, useSpeech, useToast } from "./ui";
import "./sprint41.css";

// Sprint 41: practice spotting a scam (CC-135), from Elder's "Is this a scam?" page. One made-up example at a time,
// at her text size. Her answers stay on this screen: only today's count is saved, for her own "You practiced 7 today".

const KIND_ICON: Record<PracticeKind, LucideIcon> = { text: MessageSquare, call: PhoneCall, email: Mail, door: DoorOpen };

/** On "Is this a scam?": a calm way in to practice, below the report. */
export function ElderScamPracticeLink() {
  return (
    <Link to="/app/elder/scam-practice" className="elder-tile sp-tile">
      <MotionIcon icon={GraduationCap} size={56} />
      <span className="grow"><span className="v" style={{ display: "block" }}>Practice spotting a scam</span><span className="s" style={{ display: "block" }}>Made-up examples, one at a time</span></span>
    </Link>
  );
}

export function ElderScamPracticePage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const { speak, supported } = useSpeech();
  const [set, setSet] = useState<PracticeExample[]>(() => practiceSet());
  const [i, setI] = useState(0);
  const [said, setSaid] = useState<boolean | null>(null);
  const exampleRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLParagraphElement>(null);
  const endRef = useRef<HTMLHeadingElement>(null);
  const done = i >= set.length;
  const ex = done ? undefined : set[i];
  const KindIcon = ex ? KIND_ICON[ex.kind] : null;
  const n = practicedToday(state);
  const told = toldGuardianToday(state);
  const hasGuardian = state.members.some((m) => m.role === "guardian" && m.status === "active");

  // Keep her place: after an answer, on what it means; after Next, on the new example; at the end, on the summary.
  useEffect(() => { if (said !== null) answerRef.current?.focus({ preventScroll: false }); }, [said]);
  useEffect(() => { if (i > 0 && !done) exampleRef.current?.focus(); if (done) endRef.current?.focus(); }, [i, done]);

  const answer = (scam: boolean) => {
    if (said !== null) return;
    setSaid(scam);
    actions.practiceScam();
  };
  const next = () => { setSaid(null); setI((x) => x + 1); };
  const again = () => { setSet(practiceSet()); setSaid(null); setI(0); requestAnimationFrame(() => exampleRef.current?.focus()); };
  const tell = () => { actions.tellGuardianPracticed(); toast("Guardian will see you practiced today"); };

  return (
    <div className="page stack sp-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost" style={{ alignSelf: "flex-start", fontSize: "inherit", paddingLeft: 0 }} onClick={() => nav("/app/elder/scam")}><ArrowLeft /> Back</button>
      <div className="sp-head">
        <h1 className="sp-h1">Practice spotting a scam</h1>
        {n > 0 && <p className="sp-count" aria-live="polite">{practicedLine(n)}</p>}
      </div>

      {ex && (
        <>
          <p className="sp-of">Example {i + 1} of {set.length}</p>
          <article className={`sp-card ${ex.kind}`} aria-labelledby="sp-kind">
            <div className="sp-card-top">
              <span className="sp-kind-icon" aria-hidden="true">{KindIcon && <KindIcon size={26} />}</span>
              <h2 id="sp-kind" className="sp-kind" ref={exampleRef} tabIndex={-1}>{PRACTICE_KIND_LABEL[ex.kind]}</h2>
              {supported && state.settings.readAloud && (
                <button type="button" className="sp-read" aria-label="Read this to me" onClick={() => speak(`${PRACTICE_KIND_LABEL[ex.kind]}. ${ex.text}`)}><Volume2 size={24} /></button>
              )}
            </div>
            <p className="sp-text">{ex.text}</p>
          </article>

          {said === null ? (
            <div className="sp-answers" role="group" aria-label="What do you think?">
              <button type="button" className="sp-btn safe" onClick={() => answer(false)}><ShieldCheck size={28} aria-hidden="true" /> Looks safe</button>
              <button type="button" className="sp-btn scam" onClick={() => answer(true)}><ShieldAlert size={28} aria-hidden="true" /> Looks like a scam</button>
            </div>
          ) : (
            <section className={`sp-answer ${ex.scam ? "scam" : "safe"}`} aria-label="What to look for">
              <p className="sp-verdict" ref={answerRef} tabIndex={-1}>{practiceVerdict(ex, said)}</p>
              <p className="sp-clue">{ex.clue}</p>
              <button type="button" className="sp-next" onClick={next}>{i + 1 < set.length ? "Next example" : "Finish"}</button>
            </section>
          )}
        </>
      )}

      {done && (
        <section className="sp-end stack" style={{ "--gap": "14px" } as CSSProperties} aria-labelledby="sp-end-h">
          <h2 id="sp-end-h" className="sp-end-h" ref={endRef} tabIndex={-1}>That's all {PRACTICE_EXAMPLES.length}. Well done.</h2>
          <p className="sp-end-p">{practicedLine(n)}. Practice any time; the examples come in a new order.</p>
          <button type="button" className="sp-next" onClick={again}>Practice again</button>
        </section>
      )}

      {/* The one thing practice can send: "Elder practiced spotting scams today", only when she taps it. */}
      {hasGuardian && n > 0 && (
        <section className="sp-share stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Tell Guardian">
          {told
            ? <p className="sp-told" role="status">Guardian will see you practiced today.</p>
            : <button type="button" className="sp-tell" onClick={tell}>Tell Guardian I practiced</button>}
          <p className="sp-fine">Only you see how many you practiced. Guardian hears only that you practiced, and only if you tap.</p>
        </section>
      )}
    </div>
  );
}
