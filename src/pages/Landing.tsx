import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Lock, Eye, Pill, Sun, Volume2, Clock3, Phone, ChevronRight, ClipboardCheck, HeartHandshake, CalendarClock, BellRing } from "lucide-react";
import { SiteNav, SiteFooter } from "../components/Site";
import { SkipToContent, TwoDoors } from "./site/Sprint50Site";
import { RingArcs } from "../components/ring";
import { TrustFacts, Plans, Questions } from "./site/HomeSections";
import { BuildFactsStrip } from "./site/Sprint51Site";
import { ForMe, WeekStories } from "./site/Sprint57Site"; // Sprint 57, CC-534, CC-535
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

export default function Landing() {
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
      <SiteNav />

      <div className="home-textbar">
        <button type="button" className="home-aa" aria-pressed={large} onClick={toggleText}>
          <span aria-hidden="true">Aa</span> {large ? "Standard text" : "Larger text"}
        </button>
      </div>

      <main>
        {/* ---------- Hero ---------- */}
        <section className="home-hero" aria-labelledby="home-title">
          <span className="aur aur-blue" aria-hidden="true" />
          <span className="aur aur-peach" aria-hidden="true" />
          <span className="aur aur-mint" aria-hidden="true" />
          <div className="home-hero-copy">
            <span className="home-chip glass"><span className="home-dot" aria-hidden="true" />Now in private pilot</span>
            <h1 id="home-title" className="home-h1">Care that comes<br /> full circle.</h1>
            <p className="home-lede">One private circle for an older adult, their caregivers and family. Elder decides who sees what. Everyone else sees exactly what they need to help.</p>
            <div className="home-ctas">
              <Link to="/app" className="hbtn dark">Try the demo</Link>
              <Link to="/how-it-works" className="hbtn glass">See how it works <ChevronRight size={18} aria-hidden="true" /></Link>
            </div>
            <TwoDoors className="home-doors" />
            <ul className="home-trust">
              <li><ShieldCheck size={17} aria-hidden="true" />Designed to HIPAA standards</li>
              <li><Lock size={17} aria-hidden="true" />Elder-controlled sharing</li>
              <li><Eye size={17} aria-hidden="true" />Every view logged</li>
            </ul>
          </div>

          <figure className="home-ringfig" aria-label="Elder's day as a ring of four moments: morning check-in, medication, caregiver visit and evening recap. Three of four are closed.">
            <div className="home-ring">
              <DayRing size={520} stroke={30} closed={3} partial={0.62} glow />
              <div className="home-ring-center glass">
                <span className="home-k">Elder's day</span>
                <span className="home-big">3 of 4</span>
                <span className="home-s">moments closed</span>
                <span className="home-next"><span className="home-dot lav" aria-hidden="true" />Evening recap at 7:30 PM</span>
              </div>
            </div>
            <div className="home-toast glass t1"><span className="av" style={{ background: "#127A8C" }} aria-hidden="true">C</span><span><b>Caregiver checked in</b><small>8:02 AM · verified visit</small></span></div>
            <div className="home-toast glass t2"><span className="ic mint" aria-hidden="true"><Pill size={19} /></span><span><b>Lunch dose taken</b><small>12:31 PM · confirmed</small></span></div>
            <div className="home-toast glass t3"><span className="ic peach" aria-hidden="true"><Sun size={19} /></span><span><b>Elder tapped I'm OK</b><small>8:00 AM</small></span></div>
            <div className="home-toast glass t4"><span className="av" style={{ background: "#5E5CE6" }} aria-hidden="true">G</span><span><b>Nothing needs Guardian today</b><small>Recap arrives at 7:30 PM</small></span></div>
          </figure>
        </section>

        {/* ---------- What you can count on (CC-334) ---------- */}
        <TrustFacts />
        <BuildFactsStrip />
        {/* Sprint 57: "Is this for me?" (CC-534) and a week with Circle Care (CC-535). */}
        <ForMe />
        <WeekStories />

        {/* ---------- One circle, three views ---------- */}
        <section className="home-sec" id="views" aria-labelledby="views-title">
          <span className="aur aur-lav" aria-hidden="true" />
          <div className="home-head">
            <h2 id="views-title" className="home-h2">One circle. Three views.</h2>
            <p className="home-sub">Each person sees what they need to help, and nothing more.</p>
            <div className="home-tabs glass" role="tablist" aria-label="Choose a person">
              {PEOPLE.map((p) => (
                <button key={p.id} ref={(el) => { tabs.current[p.id] = el; }} type="button" role="tab" id={`tab-${p.id}`} aria-controls={`panel-${p.id}`} aria-selected={who === p.id} tabIndex={who === p.id ? 0 : -1} onClick={() => setWho(p.id)} onKeyDown={onTabKey}>
                  {p.name} <span>{p.detail}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="home-panel glass" role="tabpanel" id={`panel-${who}`} aria-labelledby={`tab-${who}`}>
            {who === "elder" && (
              <>
                <div className="home-panel-copy">
                  <span className="home-eyebrow" style={{ color: "var(--elder)" }}>For Elder, 80</span>
                  <h3 className="home-h3">Three big buttons.<br />Nothing to learn.</h3>
                  <p>What's next, SOS and Call my person. Large type by default, reminders read aloud, and her privacy screen one tap away.</p>
                  <ul className="home-points">
                    <li><span><Volume2 size={18} aria-hidden="true" /></span>Reminders read aloud, on her phone</li>
                    <li><span><Clock3 size={18} aria-hidden="true" /></span>One thing at a time, never a list</li>
                    <li><span><Eye size={18} aria-hidden="true" /></span>She sees who looked at her records</li>
                  </ul>
                </div>
                <div className="home-phone" aria-label="Elder's home screen">
                  <div className="home-screen warm">
                    <p className="hp-hello">Good afternoon,<br /><b>Elder</b></p>
                    <div className="hp-card hp-next"><span className="hp-k">Up next · 12:30 PM</span><b>Vitamin D3</b><span>1 softgel with lunch</span><span className="hp-pill">Read aloud</span></div>
                    <div className="hp-sos"><b>SOS</b><span>Press and hold</span></div>
                    <div className="hp-card hp-call"><span className="av" style={{ background: "var(--guard)" }} aria-hidden="true">G</span><span><b>Call Guardian</b><small>Your daughter</small></span></div>
                  </div>
                </div>
              </>
            )}
            {who === "caregiver" && (
              <>
                <div className="home-panel-copy">
                  <span className="home-eyebrow" style={{ color: "var(--care)" }}>For Caregiver, home care aide</span>
                  <h3 className="home-h3">Know what this<br />shift needs.</h3>
                  <p>Check in, see today's doses and tasks in order, and hand off with a note that writes itself from what she did.</p>
                  <ul className="home-points care">
                    <li><span><CalendarClock size={18} aria-hidden="true" /></span>Verified check-in at the door</li>
                    <li><span><ClipboardCheck size={18} aria-hidden="true" /></span>Today's plan only, not a medical history</li>
                    <li><span><HeartHandshake size={18} aria-hidden="true" /></span>Hand-off drafted at check-out</li>
                  </ul>
                </div>
                <div className="home-phone" aria-label="Caregiver's shift screen">
                  <div className="home-screen">
                    <p className="hp-hello">Your shift<br /><b>Elder · 8 AM to 4 PM</b></p>
                    <div className="hp-row done"><span className="hp-tick" aria-hidden="true" />Breakfast dose<small>8:30 AM</small></div>
                    <div className="hp-row done"><span className="hp-tick" aria-hidden="true" />Walk to the mailbox<small>10:00 AM</small></div>
                    <div className="hp-row"><span className="hp-tick" aria-hidden="true" />Lunch dose<small>12:30 PM</small></div>
                    <div className="hp-card hp-handoff"><span className="hp-k" style={{ color: "var(--care)" }}>Hand-off · drafted for you</span><span>Lunch dose given at 12:31 PM. We walked to the mailbox.</span></div>
                  </div>
                </div>
              </>
            )}
            {who === "guardian" && (
              <>
                <div className="home-panel-copy">
                  <span className="home-eyebrow" style={{ color: "var(--guard)" }}>For Guardian, her daughter</span>
                  <h3 className="home-h3">Peace of mind,<br />at a glance.</h3>
                  <p>Today's status in seconds, approvals for the decisions that matter, and one calm recap each evening.</p>
                  <ul className="home-points guard">
                    <li><span><BellRing size={18} aria-hidden="true" /></span>Alerts only when something is missed</li>
                    <li><span><ShieldCheck size={18} aria-hidden="true" /></span>Big decisions come to her for approval</li>
                    <li><span><Lock size={18} aria-hidden="true" /></span>She sees what Elder chooses to share</li>
                  </ul>
                </div>
                <div className="home-phone" aria-label="Guardian's view of the same day">
                  <div className="home-screen">
                    <p className="hp-hello">Today<br /><b>Elder · demo profile</b></p>
                    <div className="hp-ring"><DayRing size={130} stroke={13} closed={3} partial={0.62} /><b>3 of 4</b></div>
                    <div className="hp-line"><span style={{ background: "#FF9F6B" }} />I'm OK at 8:00 AM</div>
                    <div className="hp-line"><span style={{ background: "#2BB59A" }} />Lunch dose confirmed</div>
                    <div className="hp-line"><span style={{ background: "#4F8DFF" }} />Caregiver's hand-off sent</div>
                    <div className="hp-line"><span style={{ background: "#8B7BF5" }} />Recap at 7:30 PM</div>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>

        {/* ---------- A day, closed with calm ---------- */}
        <section className="home-sec" id="day" aria-labelledby="day-title">
          <span className="aur aur-peach2" aria-hidden="true" />
          <div className="home-head">
            <h2 id="day-title" className="home-h2">A day, closed with calm.</h2>
            <p className="home-sub">Four small moments replace a dozen worried phone calls.</p>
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
                <h3>{m.h}</h3>
                <p>{m.p}</p>
              </li>
            ))}
          </ol>
          <div className="home-sos glass">
            <span className="home-sos-ic" aria-hidden="true"><Phone size={24} /></span>
            <div><b>And when something is wrong, SOS keeps asking until someone answers.</b><p>Alerts go down the family's list every two minutes until someone taps I'm on my way.</p></div>
            <span className="home-sos-tag">Hold to send · 10-second cancel</span>
          </div>
          {/* Sprint 58, CC-554: what quiet hours do, in one plain line, with the alert settings in the demo. */}
          <p className="s58-held-line">Routine updates are held during quiet hours, and urgent ones still come through. <Link to="/app/guardian/settings">See the alert settings in the demo</Link></p>
        </section>

        {/* ---------- Privacy ---------- */}
        <section className="home-sec home-split" id="privacy" aria-labelledby="privacy-title">
          <div className="home-split-copy">
            <span className="home-eyebrow" style={{ color: "var(--guard)" }}>Privacy</span>
            <h2 id="privacy-title" className="home-h2">Elder holds<br />the key.</h2>
            <p className="home-sub left">Circle Care is built around the elder, not the app. She decides who is in her circle and what each person can see.</p>
            <ul className="home-promises">
              <li><span><Eye size={19} aria-hidden="true" /></span><span><b>See who sees you.</b>Every view of her records is listed in her Privacy Center.</span></li>
              <li><span><Lock size={19} aria-hidden="true" /></span><span><b>Pause sharing anytime.</b>One switch pauses everything except emergencies.</span></li>
              <li><span><ShieldCheck size={19} aria-hidden="true" /></span><span><b>Guardians are verified.</b>Power-of-attorney papers are checked before access.</span></li>
            </ul>
            <Link to="/privacy" className="home-more">How we protect Elder's data <ChevronRight size={18} aria-hidden="true" /></Link>
          </div>
          <div className="home-lock" aria-label="Example lock screen: the notification names no medication">
            <span className="aur aur-lock1" aria-hidden="true" />
            <span className="aur aur-lock2" aria-hidden="true" />
            <div className="hl-time"><span>Thursday, November 20</span><b>9:41</b></div>
            <div className="hl-note glass"><DayRing size={36} stroke={6} /><span><b>Circle Care</b><small>You have a reminder</small></span><small className="hl-now">now</small></div>
            <div className="hl-note glass"><span><b>Share with Caregiver</b><small>During her shifts only</small></span><span className="hl-switch" role="img" aria-label="On"><span /></span></div>
            <p className="hl-cap">No medication names on the lock screen. Ever.</p>
          </div>
        </section>

        {/* ---------- Accessibility ---------- */}
        <section className="home-sec home-split rev" id="a11y" aria-labelledby="a11y-title">
          <div className="home-sizes glass" aria-label="The same reminder at 100, 150 and 200 percent text size">
            <div><small>100%</small><span style={{ fontSize: 17 }}>Vitamin D3 at lunch</span></div>
            <div><small>150%</small><span style={{ fontSize: 25 }}>Vitamin D3 at lunch</span></div>
            <div><small>200%</small><span style={{ fontSize: 34 }}>Vitamin D3 at lunch</span></div>
          </div>
          <div className="home-split-copy">
            <span className="home-eyebrow" style={{ color: "var(--elder)" }}>Accessibility</span>
            <h2 id="a11y-title" className="home-h2">Built for 80,<br />not 20.</h2>
            <p className="home-sub left">Large text is the default, not a setting. Reminders are read aloud on her phone, and buttons are sized for unsteady hands.</p>
            <div className="home-tags"><span className="glass">Text up to 200%</span><span className="glass">Read aloud</span><span className="glass">High contrast</span></div>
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
          <h2 id="close-title" className="home-h2">Start your circle.</h2>
          <p className="home-sub">Free during the pilot. Demo profiles only, so no real health data goes in.</p>
          <div className="home-ctas center">
            <Link to="/app" className="hbtn dark">Try the demo</Link>
            <Link to="/pilot" className="hbtn glass">Join the pilot</Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

