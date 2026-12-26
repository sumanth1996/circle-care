import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Lock, Eye, Pill, Sun, Volume2, Clock3, Phone, ChevronRight, ClipboardCheck, HeartHandshake, CalendarClock, BellRing } from "lucide-react";
import { SiteNav, SiteFooter } from "../components/Site";
import { SkipToContent, TwoDoors } from "./site/Sprint50Site";
import { RingArcs } from "../components/ring";
import { TrustFacts, Plans, Questions } from "./site/HomeSections";
import { BuildFactsStrip } from "./site/Sprint51Site";
import { ForMe, WeekStories } from "./site/Sprint57Site"; // Sprint 57, CC-534, CC-535
// Sprint 62: the front door (CC-571 – CC-576, CC-581 – CC-583) and the homepage in Spanish (CC-584, CC-585).
import { DemoImage, HeaderDemoButton, HowItWorksCards, PromiseLine, TryDemoButton, TryDemoRow, WatchOrStill, WhyIBuiltThis } from "./site/Sprint62Site";
import { HomeLangProvider, LanguageSwitch, useT, type HomeLang } from "./site/homeLang";
import "./landing.css";
import "./home.css";

/* Homepage, Direction A "Full Circle" (picked Nov 28, 2026).
   The day is a ring of four moments: I'm OK, doses, the caregiver visit and the evening recap.
   Everyone shown is a fictional demo profile. */

/** A ring of four arcs. `closed` arcs are full; `partial` (0..1) fills the next one.
    CC-328: drawn by the shared closing ring, so the app's rings match this one exactly. */
export function DayRing({ size, stroke, closed = 4, partial = 0, glow = false }: { size: number; stroke: number; closed?: number; partial?: number; glow?: boolean }) {
  return <RingArcs total={4} done={closed} partial={partial} size={size} stroke={stroke} glow={glow} />;
}

const TEXT_KEY = "cc-home-large-text";

type Person = "elder" | "caregiver" | "guardian";
// CC-307: each tab shows the role once, with who they are as the detail.
const PEOPLE: { id: Person; name: string; detail: string }[] = [
  { id: "elder", name: "Elder", detail: "80, at home" },
  { id: "caregiver", name: "Caregiver", detail: "Home care aide" },
  { id: "guardian", name: "Guardian", detail: "Daughter" },
];

/** Sprint 62, CC-584: the homepage in the language picked here (English unless Español is picked). */
export default function Landing({ lang, es }: { lang?: HomeLang; es?: Readonly<Record<string, string>> } = {}) {
  // `lang` and `es` are for tests: in the browser the pick comes from this browser's storage.
  return <HomeLangProvider initial={lang} es={es}><LandingPage /></HomeLangProvider>;
}

function LandingPage() {
  const t = useT();
  const [large, setLarge] = useState(false);
  const [who, setWho] = useState<Person>("elder");
  const tabs = useRef<Record<Person, HTMLButtonElement | null>>({ elder: null, caregiver: null, guardian: null });

  useEffect(() => {
    try { setLarge(localStorage.getItem(TEXT_KEY) === "1"); } catch { /* storage blocked: keep the default */ }
  }, []);
  const toggleText = () => {
    const next = !large;
    setLarge(next);
    try { localStorage.setItem(TEXT_KEY, next ? "1" : "0"); } catch { /* not remembered, still applied */ }
  };

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = PEOPLE.findIndex((p) => p.id === who);
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % PEOPLE.length;
    if (e.key === "ArrowLeft") n = (i + PEOPLE.length - 1) % PEOPLE.length;
    if (e.key === "Home") n = 0;
    if (e.key === "End") n = PEOPLE.length - 1;
    if (n < 0) return;
    e.preventDefault();
    setWho(PEOPLE[n].id);
    tabs.current[PEOPLE[n].id]?.focus();
  };

  return (
    <div className={`lp home${large ? " home-large" : ""}`}>
      {/* Sprint 50, CC-455: the first Tab stop on the home page. */}
      <SkipToContent />
      {/* Sprint 62, CC-572: the small Try the demo, once the hero has scrolled away. */}
      <SiteNav extra={<HeaderDemoButton />} />

      <div className="home-textbar">
        {/* Sprint 62, CC-584: English or Español, for the homepage only. */}
        <LanguageSwitch />
        <button type="button" className="home-aa" aria-pressed={large} onClick={toggleText}>
          <span aria-hidden="true">Aa</span> {t(large ? "Standard text" : "Larger text")}
        </button>
      </div>

      <main>
        {/* ---------- Hero ---------- */}
        <section className="home-hero" aria-labelledby="home-title">
          <span className="aur aur-blue" aria-hidden="true" />
          <span className="aur aur-peach" aria-hidden="true" />
          <span className="aur aur-mint" aria-hidden="true" />
          <div className="home-hero-copy">
            <span className="home-chip glass"><span className="home-dot" aria-hidden="true" />{t("Now in private pilot")}</span>
            <h1 id="home-title" className="home-h1">{t("Care that comes")}<br /> {t("full circle.")}</h1>
            {/* Sprint 62, CC-575: one plain promise, read right after the headline. */}
            <PromiseLine />
            <p className="home-lede">{t("One private circle for an older adult, their caregivers and family. Elder decides who sees what. Everyone else sees exactly what they need to help.")}</p>
            <div className="home-ctas">
              <TryDemoButton />
              <Link to="/how-it-works" className="hbtn glass">{t("See how it works")} <ChevronRight size={18} aria-hidden="true" /></Link>
            </div>
            {/* Sprint 62, CC-581, CC-582: Watch 60 seconds, or a still and three captions when motion is reduced. */}
            <WatchOrStill />
            <TwoDoors className="home-doors" />
            <ul className="home-trust">
              <li><ShieldCheck size={17} aria-hidden="true" />{t("Designed to HIPAA standards")}</li>
              <li><Lock size={17} aria-hidden="true" />{t("Elder-controlled sharing")}</li>
              <li><Eye size={17} aria-hidden="true" />{t("Every view logged")}</li>
            </ul>
          </div>

          <DemoImage as="figure" className="home-ringfig" alt="Elder's day as a ring of four moments: morning check-in, medication, caregiver visit and evening recap. Three of four are closed.">
            <div className="home-ring">
              <DayRing size={520} stroke={30} closed={3} partial={0.62} glow />
              <div className="home-ring-center glass">
                <span className="home-k">{t("Elder's day")}</span>
                <span className="home-big">{t("3 of 4")}</span>
                <span className="home-s">{t("moments closed")}</span>
                <span className="home-next"><span className="home-dot lav" aria-hidden="true" />{t("Evening recap at 7:30 PM")}</span>
              </div>
            </div>
            <div className="home-toast glass t1"><span className="av" style={{ background: "#127A8C" }} aria-hidden="true">C</span><span><b>{t("Caregiver checked in")}</b><small>{t("8:02 AM · verified visit")}</small></span></div>
            <div className="home-toast glass t2"><span className="ic mint" aria-hidden="true"><Pill size={19} /></span><span><b>{t("Lunch dose taken")}</b><small>{t("12:31 PM · confirmed")}</small></span></div>
            <div className="home-toast glass t3"><span className="ic peach" aria-hidden="true"><Sun size={19} /></span><span><b>{t("Elder tapped I'm OK")}</b><small>8:00 AM</small></span></div>
            <div className="home-toast glass t4"><span className="av" style={{ background: "#5E5CE6" }} aria-hidden="true">G</span><span><b>{t("Nothing needs Guardian today")}</b><small>{t("Recap arrives at 7:30 PM")}</small></span></div>
          </DemoImage>
        </section>

        {/* ---------- What you can count on (CC-334) ---------- */}
        <TrustFacts />
        <BuildFactsStrip />
        {/* Sprint 57: "Is this for me?" (CC-534) and a week with Circle Care (CC-535). */}
        <ForMe />
        <WeekStories />
        {/* Sprint 62, CC-573, CC-574: How it works, in three numbered cards. */}
        <HowItWorksCards />

        {/* ---------- One circle, three views ---------- */}
        <section className="home-sec" id="views" aria-labelledby="views-title">
          <span className="aur aur-lav" aria-hidden="true" />
          <div className="home-head">
            <h2 id="views-title" className="home-h2">{t("One circle. Three views.")}</h2>
            <p className="home-sub">{t("Each person sees what they need to help, and nothing more.")}</p>
            <div className="home-tabs glass" role="tablist" aria-label={t("Choose a person")}>
              {PEOPLE.map((p) => (
                <button key={p.id} ref={(el) => { tabs.current[p.id] = el; }} type="button" role="tab" id={`tab-${p.id}`} aria-controls={`panel-${p.id}`} aria-selected={who === p.id} tabIndex={who === p.id ? 0 : -1} onClick={() => setWho(p.id)} onKeyDown={onTabKey}>
                  {t(p.name)} <span>{t(p.detail)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="home-panel glass" role="tabpanel" id={`panel-${who}`} aria-labelledby={`tab-${who}`}>
            {who === "elder" && (
              <>
                <div className="home-panel-copy">
                  <span className="home-eyebrow" style={{ color: "var(--elder)" }}>{t("For Elder, 80")}</span>
                  <h3 className="home-h3">{t("Three big buttons.")}<br />{t("Nothing to learn.")}</h3>
                  <p>{t("What's next, SOS and Call my person. Large type by default, reminders read aloud, and her privacy screen one tap away.")}</p>
                  <ul className="home-points">
                    <li><span><Volume2 size={18} aria-hidden="true" /></span>{t("Reminders read aloud, on her phone")}</li>
                    <li><span><Clock3 size={18} aria-hidden="true" /></span>{t("One thing at a time, never a list")}</li>
                    <li><span><Eye size={18} aria-hidden="true" /></span>{t("She sees who looked at her records")}</li>
                  </ul>
                </div>
                <DemoImage className="home-phone" alt="Elder's home screen">
                  <div className="home-screen warm">
                    <p className="hp-hello">{t("Good afternoon,")}<br /><b>{t("Elder")}</b></p>
                    <div className="hp-card hp-next"><span className="hp-k">{t("Up next · 12:30 PM")}</span><b>{t("Vitamin D3")}</b><span>{t("1 softgel with lunch")}</span><span className="hp-pill">{t("Read aloud")}</span></div>
                    <div className="hp-sos"><b>SOS</b><span>{t("Press and hold")}</span></div>
                    <div className="hp-card hp-call"><span className="av" style={{ background: "var(--guard)" }} aria-hidden="true">G</span><span><b>{t("Call Guardian")}</b><small>{t("Your daughter")}</small></span></div>
                  </div>
                </DemoImage>
              </>
            )}
            {who === "caregiver" && (
              <>
                <div className="home-panel-copy">
                  <span className="home-eyebrow" style={{ color: "var(--care)" }}>{t("For Caregiver, home care aide")}</span>
                  <h3 className="home-h3">{t("Know what this")}<br />{t("shift needs.")}</h3>
                  <p>{t("Check in, see today's doses and tasks in order, and hand off with a note that writes itself from what she did.")}</p>
                  <ul className="home-points care">
                    <li><span><CalendarClock size={18} aria-hidden="true" /></span>{t("Verified check-in at the door")}</li>
                    <li><span><ClipboardCheck size={18} aria-hidden="true" /></span>{t("Today's plan only, not a medical history")}</li>
                    <li><span><HeartHandshake size={18} aria-hidden="true" /></span>{t("Hand-off drafted at check-out")}</li>
                  </ul>
                </div>
                <DemoImage className="home-phone" alt="Caregiver's shift screen">
                  <div className="home-screen">
                    <p className="hp-hello">{t("Your shift")}<br /><b>{t("Elder · 8 AM to 4 PM")}</b></p>
                    <div className="hp-row done"><span className="hp-tick" aria-hidden="true" />{t("Breakfast dose")}<small>8:30 AM</small></div>
                    <div className="hp-row done"><span className="hp-tick" aria-hidden="true" />{t("Walk to the mailbox")}<small>10:00 AM</small></div>
                    <div className="hp-row"><span className="hp-tick" aria-hidden="true" />{t("Lunch dose")}<small>12:30 PM</small></div>
                    <div className="hp-card hp-handoff"><span className="hp-k" style={{ color: "var(--care)" }}>{t("Hand-off · drafted for you")}</span><span>{t("Lunch dose given at 12:31 PM. We walked to the mailbox.")}</span></div>
                  </div>
                </DemoImage>
              </>
            )}
            {who === "guardian" && (
              <>
                <div className="home-panel-copy">
                  <span className="home-eyebrow" style={{ color: "var(--guard)" }}>{t("For Guardian, her daughter")}</span>
                  <h3 className="home-h3">{t("Peace of mind,")}<br />{t("at a glance.")}</h3>
                  <p>{t("Today's status in seconds, approvals for the decisions that matter, and one calm recap each evening.")}</p>
                  <ul className="home-points guard">
                    <li><span><BellRing size={18} aria-hidden="true" /></span>{t("Alerts only when something is missed")}</li>
                    <li><span><ShieldCheck size={18} aria-hidden="true" /></span>{t("Big decisions come to her for approval")}</li>
                    <li><span><Lock size={18} aria-hidden="true" /></span>{t("She sees what Elder chooses to share")}</li>
                  </ul>
                </div>
                <DemoImage className="home-phone" alt="Guardian's view of the same day">
                  <div className="home-screen">
                    <p className="hp-hello">{t("Today")}<br /><b>{t("Elder · demo profile")}</b></p>
                    <div className="hp-ring"><DayRing size={130} stroke={13} closed={3} partial={0.62} /><b>{t("3 of 4")}</b></div>
                    <div className="hp-line"><span style={{ background: "#FF9F6B" }} />{t("I'm OK at 8:00 AM")}</div>
                    <div className="hp-line"><span style={{ background: "#2BB59A" }} />{t("Lunch dose confirmed")}</div>
                    <div className="hp-line"><span style={{ background: "#4F8DFF" }} />{t("Caregiver's hand-off sent")}</div>
                    <div className="hp-line"><span style={{ background: "#8B7BF5" }} />{t("Recap at 7:30 PM")}</div>
                  </div>
                </DemoImage>
              </>
            )}
          </div>
        </section>

        {/* Sprint 62, CC-571: the same Try the demo, right after the role views. */}
        <TryDemoRow />

        {/* ---------- A day, closed with calm ---------- */}
        <section className="home-sec" id="day" aria-labelledby="day-title">
          <span className="aur aur-peach2" aria-hidden="true" />
          <div className="home-head">
            <h2 id="day-title" className="home-h2">{t("A day, closed with calm.")}</h2>
            <p className="home-sub">{t("Four small moments replace a dozen worried phone calls.")}</p>
          </div>
          <ol className="home-day">
            {[
              { t: "8:00 AM", h: "Elder taps I'm OK.", p: "One tap each morning replaces the check-up call. If it doesn't come, Guardian knows to ring." },
              { t: "12:30 PM", h: "Every dose, confirmed.", p: "Elder hears the reminder and Caregiver checks it off. Guardian hears only if a dose is missed." },
              { t: "3:00 PM", h: "Hand-offs write themselves.", p: "At check-out, Caregiver's note is drafted from what she did. She adds a line and sends." },
              { t: "7:30 PM", h: "The ring closes.", p: "Guardian gets one calm recap. On a quiet day it simply says all is well." },
            ].map((m, i) => (
              <li key={m.t} className="glass">
                <DayRing size={84} stroke={11} closed={i + 1} glow={i === 3} />
                <span className="home-time" style={{ color: ["var(--elder)", "var(--care)", "var(--home-blue, #2F64C8)", "var(--guard)"][i] }}>{m.t}</span>
                <h3>{t(m.h)}</h3>
                <p>{t(m.p)}</p>
              </li>
            ))}
          </ol>
          <div className="home-sos glass">
            <span className="home-sos-ic" aria-hidden="true"><Phone size={24} /></span>
            <div><b>{t("And when something is wrong, SOS keeps asking until someone answers.")}</b><p>{t("Alerts go down the family's list every two minutes until someone taps I'm on my way.")}</p></div>
            <span className="home-sos-tag">{t("Hold to send · 10-second cancel")}</span>
          </div>
          {/* Sprint 58, CC-554: what quiet hours do, in one plain line, with the alert settings in the demo. */}
          <p className="s58-held-line">{t("Routine updates are held during quiet hours, and urgent ones still come through.")} <Link to="/app/guardian/settings">{t("See the alert settings in the demo")}</Link></p>
        </section>

        {/* ---------- Privacy ---------- */}
        <section className="home-sec home-split" id="privacy" aria-labelledby="privacy-title">
          <div className="home-split-copy">
            <span className="home-eyebrow" style={{ color: "var(--guard)" }}>{t("Privacy")}</span>
            <h2 id="privacy-title" className="home-h2">{t("Elder holds")}<br />{t("the key.")}</h2>
            <p className="home-sub left">{t("Circle Care is built around the elder, not the app. She decides who is in her circle and what each person can see.")}</p>
            <ul className="home-promises">
              <li><span><Eye size={19} aria-hidden="true" /></span><span><b>{t("See who sees you.")}</b>{t("Every view of her records is listed in her Privacy Center.")}</span></li>
              <li><span><Lock size={19} aria-hidden="true" /></span><span><b>{t("Pause sharing anytime.")}</b>{t("One switch pauses everything except emergencies.")}</span></li>
              <li><span><ShieldCheck size={19} aria-hidden="true" /></span><span><b>{t("Guardians are verified.")}</b>{t("Power-of-attorney papers are checked before access.")}</span></li>
            </ul>
            <Link to="/privacy" className="home-more">{t("How we protect Elder's data")} <ChevronRight size={18} aria-hidden="true" /></Link>
          </div>
          <DemoImage className="home-lock" alt="Example lock screen: the notification names no medication">
            <span className="aur aur-lock1" aria-hidden="true" />
            <span className="aur aur-lock2" aria-hidden="true" />
            <div className="hl-time"><span>{t("Thursday, November 20")}</span><b>9:41</b></div>
            <div className="hl-note glass"><DayRing size={36} stroke={6} /><span><b>Circle Care</b><small>{t("You have a reminder")}</small></span><small className="hl-now">{t("now")}</small></div>
            <div className="hl-note glass"><span><b>{t("Share with Caregiver")}</b><small>{t("During her shifts only")}</small></span><span className="hl-switch" aria-hidden="true"><span /></span></div>
            <p className="hl-cap">{t("No medication names on the lock screen. Ever.")}</p>
          </DemoImage>
        </section>

        {/* ---------- Accessibility ---------- */}
        <section className="home-sec home-split rev" id="a11y" aria-labelledby="a11y-title">
          <DemoImage className="home-sizes glass" alt="The same reminder at 100, 150 and 200 percent text size">
            <div><small>100%</small><span style={{ fontSize: 17 }}>{t("Vitamin D3 at lunch")}</span></div>
            <div><small>150%</small><span style={{ fontSize: 25 }}>{t("Vitamin D3 at lunch")}</span></div>
            <div><small>200%</small><span style={{ fontSize: 34 }}>{t("Vitamin D3 at lunch")}</span></div>
          </DemoImage>
          <div className="home-split-copy">
            <span className="home-eyebrow" style={{ color: "var(--elder)" }}>{t("Accessibility")}</span>
            <h2 id="a11y-title" className="home-h2">{t("Built for 80,")}<br />{t("not 20.")}</h2>
            <p className="home-sub left">{t("Large text is the default, not a setting. Reminders are read aloud on her phone, and buttons are sized for unsteady hands.")}</p>
            <div className="home-tags"><span className="glass">{t("Text up to 200%")}</span><span className="glass">{t("Read aloud")}</span><span className="glass">{t("High contrast")}</span></div>
          </div>
        </section>

        {/* ---------- Plans and questions (CC-334) ---------- */}
        <Plans />
        <Questions />

        {/* ---------- Closing ---------- */}
        <section className="home-close" aria-labelledby="close-title">
          <span className="aur aur-blue" aria-hidden="true" />
          <span className="aur aur-peach" aria-hidden="true" />
          <DayRing size={76} stroke={13} glow />
          <h2 id="close-title" className="home-h2">{t("Start your circle.")}</h2>
          <p className="home-sub">{t("Free during the pilot. Demo profiles only, so no real health data goes in.")}</p>
          <div className="home-ctas center">
            <TryDemoButton />
            <Link to="/pilot" className="hbtn glass">{t("Join the pilot")}</Link>
          </div>
        </section>

        {/* Sprint 62, CC-583: the Product Owner's short note, in the section before the footer. */}
        <WhyIBuiltThis />
      </main>

      {/* Sprint 62, CC-571: the same Try the demo, in the footer. */}
      <SiteFooter demo={<TryDemoButton />} />
    </div>
  );
}

