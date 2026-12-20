// Sprint 60, CC-569: "Add to home screen", a step-by-step sheet. It opens from the website footer and the app's Help
// menu. The steps for the visitor's browser show first (iPhone Safari or Android Chrome, from the user agent), with the
// other a tab away. Opened from the home screen already, it says so. No store, no server and no app store: the website
// footer draws it too.

import { useRef, useState, type KeyboardEvent } from "react";
import { Smartphone } from "lucide-react";
import { MotionIcon, Sheet } from "./ui";
import { useT } from "../pages/site/homeLang";
import * as hs from "../data/homeScreen";

const ua = () => (typeof navigator === "undefined" ? "" : navigator.userAgent);
const standaloneNow = () => hs.isStandalone(typeof window === "undefined" ? undefined : (window as never));

/** CC-569 AC1–AC3: the steps, as an ordered list under two tabs. */
export function HomeScreenSheet({ onClose, kind, standalone }: { onClose: () => void; kind?: hs.PhoneKind; standalone?: boolean }) {
  const [tab, setTab] = useState<hs.PhoneKind>(() => kind ?? hs.phoneKind(ua()));
  const added = standalone ?? standaloneNow();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const keys = hs.TABS.map((t) => t.key);
    const i = keys.indexOf(tab);
    const next = e.key === "Home" ? keys[0] : e.key === "End" ? keys[keys.length - 1] : keys[(i + (e.key === "ArrowRight" ? 1 : keys.length - 1)) % keys.length];
    setTab(next);
    refs.current[next]?.focus();
  };
  return (
    <Sheet title={hs.SHEET_TITLE} onClose={onClose}>
      <div className="s60-hs stack">
        {added ? (
          <p className="s60-hs-done" role="status"><MotionIcon icon={Smartphone} size={22} /> {hs.ALREADY_ADDED}</p>
        ) : (
          <>
            <p className="s60-hs-lead">Open Circle Care from your home screen like an app. There's nothing to download.</p>
            <div className="s60-tabs" role="tablist" aria-label="Your phone">
              {hs.TABS.map((t) => (
                <button key={t.key} ref={(el) => { refs.current[t.key] = el; }} type="button" role="tab" id={`s60-tab-${t.key}`} aria-controls={`s60-panel-${t.key}`}
                  aria-selected={tab === t.key} tabIndex={tab === t.key ? 0 : -1} className={`s60-tab${tab === t.key ? " on" : ""}`} onClick={() => setTab(t.key)} onKeyDown={move}>
                  {t.label}
                </button>
              ))}
            </div>
            {hs.TABS.map((t) => (
              <div key={t.key} role="tabpanel" id={`s60-panel-${t.key}`} aria-labelledby={`s60-tab-${t.key}`} hidden={tab !== t.key} className="s60-panel">
                <ol className="s60-steps" aria-label={`Steps for ${t.label}`}>
                  {hs.STEPS[t.key].map((step) => <li key={step}>{step}</li>)}
                </ol>
              </div>
            ))}
          </>
        )}
        <button type="button" className="btn block" onClick={onClose}>Done</button>
      </div>
    </Sheet>
  );
}

/** CC-569 AC1: the website footer's way in. A button, because it opens the sheet on the same page. */
export function HomeScreenFooterButton() {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const t = useT(); // Sprint 62, CC-585: Spanish on the homepage only; the sheet itself stays English
  return (
    <div className="foot-home-screen">
      <button ref={btn} type="button" className="foot-hs-btn" onClick={() => setOpen(true)}>
        <MotionIcon icon={Smartphone} size={16} /> {t("Add to home screen")}
      </button>
      {open && <HomeScreenSheet onClose={() => { setOpen(false); btn.current?.focus(); }} />}
    </div>
  );
}
