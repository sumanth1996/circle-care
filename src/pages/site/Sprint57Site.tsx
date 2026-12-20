// Sprint 57: on the homepage, "Is this for me?" (CC-534) asks three questions one at a time and opens the demo in the
// matching role; "A week with Circle Care" (CC-535) shows three short dummy-profile stories, one per role. Answers stay
// in this component's state only: they are never stored or sent anywhere.

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";
import { DEMO_LABEL, FOR_ME, FOR_ME_BUTTON, ROLE_LABEL, SKIP_TO_DEMO, WEEK_STORIES, demoLink, matchRole } from "../../data/forMe";
import { MotionIcon } from "../../components/ui";
import { useT } from "./homeLang"; // Sprint 62, CC-585
import "./sprint57-site.css";

export function ForMe() {
  const t = useT(); // Sprint 62, CC-585
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState<number[]>([]);
  const q = FOR_ME[picks.length];
  const head = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (open) head.current?.focus(); }, [open, picks.length]);
  const answer = (n: number) => {
    const next = [...picks, n];
    if (next.length === FOR_ME.length) { nav(demoLink(matchRole(next))); return; }
    setPicks(next);
  };
  return (
    <section className="home-sec" id="for-me" aria-labelledby="for-me-title">
      <div className="home-head">
        <h2 id="for-me-title" className="home-h2">{t(FOR_ME_BUTTON)}</h2>
        <p className="home-sub">{t("Three quick questions, and we'll open the demo as the person most like you. Nothing you pick is saved.")}</p>
      </div>
      <div className="panel s57-forme" style={{ margin: "28px auto 0", maxWidth: 640 }}>
        {!open ? (
          <button type="button" className="btn lg" onClick={() => setOpen(true)}><MotionIcon icon={Compass} size={20} /> {t(FOR_ME_BUTTON)}</button>
        ) : q ? (
          <>
            <p className="s57-forme-step">{t("Question {n} of {total}", { n: picks.length + 1, total: FOR_ME.length })}</p>
            <p className="s57-forme-q" ref={head} tabIndex={-1} id="for-me-q">{t(q.text)}</p>
            <div className="s57-forme-answers" role="group" aria-labelledby="for-me-q">
              {q.answers.map((a, n) => <button key={a.label} type="button" className="s57-forme-answer" onClick={() => answer(n)}>{t(a.label)}</button>)}
            </div>
            <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
              {picks.length > 0 && <button type="button" className="btn plain" onClick={() => setPicks(picks.slice(0, -1))}><ArrowLeft size={16} aria-hidden="true" /> {t("Back")}</button>}
              <Link className="btn plain" to="/app">{t(SKIP_TO_DEMO)}</Link>
            </div>
          </>
        ) : null}
        {!open && <Link className="btn plain" to="/app">{t(SKIP_TO_DEMO)}</Link>}
      </div>
    </section>
  );
}

export function WeekStories() {
  const t = useT(); // Sprint 62, CC-585
  return (
    <section className="home-sec" id="week" aria-labelledby="week-title">
      <div className="home-head">
        <h2 id="week-title" className="home-h2">{t("A week with Circle Care")}</h2>
        <p className="home-sub">{t("Three short stories from the demo's dummy profiles, one for each person in the circle.")}</p>
      </div>
      <div className="s57-weeks" style={{ marginTop: 28 }}>
        {WEEK_STORIES.map((w) => (
          <article key={w.role} className="panel s57-week" aria-labelledby={`week-${w.role}`}>
            <span className="s57-tag">{t(DEMO_LABEL)}</span>
            <h3 id={`week-${w.role}`}>{t(w.title)}</h3>
            <ol>{w.days.map((d) => <li key={d.day}><b>{t(d.day)}</b><span>{t(d.text)}</span></li>)}</ol>
            <Link className="btn secondary" to={demoLink(w.role)} aria-label={t("See it in the demo as {role}", { role: t(ROLE_LABEL[w.role]) })}>{t("See it in the demo")}</Link>
          </article>
        ))}
      </div>
    </section>
  );
}
