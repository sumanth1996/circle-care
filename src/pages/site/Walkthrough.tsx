// Sprint 62, CC-581: "Watch 60 seconds", a Guardian's day with the demo's dummy profiles. There is no recorded video:
// this is an in-page walkthrough of six timed scenes, drawn with the homepage's own ring and glass cards, about ten
// seconds each. It never plays on its own and has no sound. Each scene has a visible caption and the Demo data tag.
// Pause or Play, Close and Escape work from the keyboard, and closing puts focus back on the Watch button.
// It downloads only after the Watch button is pressed (React.lazy in Sprint62Site.tsx), so the homepage stays small.

import { useEffect, useRef, useState } from "react";
import { BellRing, CalendarHeart, ClipboardCheck, Pause, Pill, Play, RotateCcw, Sun, X, type LucideIcon } from "lucide-react";
import { RingArcs } from "../../components/ring";
import { MotionIcon } from "../../components/ui";
import { DemoImage } from "./Sprint62Site";
import { useT } from "./homeLang";

/** Each scene's length. Six scenes make about 60 seconds. */
export const SCENE_MS = 10_000;

export interface Scene { time: string; title: string; caption: string; closed: number; icon: LucideIcon; tone: string; alt: string }

export const SCENES: Scene[] = [
  { time: "8:00 AM", title: "Elder tapped I'm OK", caption: "8:00 AM. Elder taps I'm OK, so Guardian knows the morning started well.", closed: 1, icon: Sun, tone: "var(--elder)", alt: "Guardian's phone: Elder tapped I'm OK at 8:00 AM, one of four moments closed" },
  { time: "8:02 AM", title: "Caregiver checked in", caption: "8:02 AM. Caregiver checks in at the door, and the visit shows as verified.", closed: 1, icon: ClipboardCheck, tone: "var(--care)", alt: "Guardian's phone: Caregiver checked in at 8:02 AM" },
  { time: "12:31 PM", title: "Lunch dose taken", caption: "12:31 PM. The lunch dose is confirmed. Guardian would only hear if one were missed.", closed: 2, icon: Pill, tone: "var(--care)", alt: "Guardian's phone: lunch dose confirmed at 12:31 PM, two of four moments closed" },
  { time: "3:00 PM", title: "Hand-off sent", caption: "3:00 PM. Caregiver's hand-off arrives, drafted from what was done on the shift.", closed: 3, icon: BellRing, tone: "var(--blue)", alt: "Guardian's phone: Caregiver's hand-off sent at 3:00 PM, three of four moments closed" },
  { time: "5:00 PM", title: "Visit planned", caption: "5:00 PM. Family member plans a visit for Saturday, so the week is covered.", closed: 3, icon: CalendarHeart, tone: "var(--guard)", alt: "Guardian's phone: Family member planned a visit for Saturday" },
  { time: "7:30 PM", title: "The ring closes", caption: "7:30 PM. The ring closes, and Guardian reads one calm recap.", closed: 4, icon: Sun, tone: "var(--guard)", alt: "Guardian's phone: the day's ring closed, four of four moments, with the evening recap" },
];

export default function Walkthrough({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const done = i === SCENES.length - 1 && !playing;

  // Opens with focus on Play: nothing moves until it's pressed.
  useEffect(() => { first.current?.focus(); }, []);
  // One step every SCENE_MS while playing; it stops on the last scene.
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => {
      if (i < SCENES.length - 1) setI(i + 1); else setPlaying(false);
    }, SCENE_MS);
    return () => clearTimeout(id);
  }, [playing, i]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    if (e.key !== "Tab" || !box.current) return;
    // Keep Tab inside the dialog while it's open.
    const f = [...box.current.querySelectorAll<HTMLElement>("button")];
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };

  const s = SCENES[i];
  const toggle = () => {
    if (done) { setI(0); setPlaying(true); return; }
    setPlaying(!playing);
  };
  return (
    <div className="s62-wt-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="s62-wt glass" role="dialog" aria-modal="true" aria-labelledby="s62-wt-h" aria-describedby="s62-wt-note" onKeyDown={onKey}>
        <div className="s62-wt-top">
          <h2 id="s62-wt-h" className="s62-wt-h">{t("A Guardian's day, in 60 seconds")}</h2>
          <button type="button" className="s62-wt-close" onClick={onClose}><X size={18} aria-hidden="true" /> {t("Close")}</button>
        </div>
        <p id="s62-wt-note" className="s62-wt-note">{t("No sound. Every person is a dummy profile.")}</p>
        <DemoImage alt={s.alt} className="s62-wt-stage">
          <span className="s62-wt-ring"><RingArcs total={4} done={s.closed} size={150} stroke={15} glow={s.closed === 4} /></span>
          <span className="s62-wt-card glass" key={i}>
            <span className="s62-wt-icon" style={{ color: s.tone }}><MotionIcon icon={s.icon} size={22} color={s.tone} /></span>
            <span><b>{t(s.title)}</b><small>{s.time}</small></span>
          </span>
        </DemoImage>
        <p className="s62-wt-cap" aria-live="polite">{t(s.caption)}</p>
        <div className="s62-wt-bar">
          <button ref={first} type="button" className="hbtn dark s62-wt-play" onClick={toggle}>
            {playing ? <><Pause size={18} aria-hidden="true" /> {t("Pause")}</> : done ? <><RotateCcw size={18} aria-hidden="true" /> {t("Play again")}</> : <><Play size={18} aria-hidden="true" /> {t("Play")}</>}
          </button>
          <span className="s62-wt-step">{t("Scene {n} of {total}", { n: i + 1, total: SCENES.length })}</span>
        </div>
        <ol className="s62-wt-dots" aria-hidden="true">{SCENES.map((x, n) => <li key={x.time + n} className={n === i ? "on" : n < i ? "seen" : ""} />)}</ol>
      </div>
    </div>
  );
}
