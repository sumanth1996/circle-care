import { Link } from "react-router-dom";
import { UserRound, HeartHandshake, ShieldCheck, Users, Clock, BadgeCheck, Eye, KeyRound, ClipboardList } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { SitePage, PageHero } from "../../components/Site";
import { MotionIcon } from "../../components/ui";
import { RingArcs } from "../../components/ring";
import { useTitle } from "./Sprint50Site";

/* Sprint 66, CC-673: the case study, on Circle Care's own site. The words came from the product wiki's front page, which the
   homepage's "Read the case study" link used to open on another site; that address now sends people here (overrides/moved.html).
   What changed: "this wiki" reads "this page", links to wiki pages are left out because those pages aren't published
   here, and the wiki's own housekeeping (how to navigate it, how to edit it) stays in the wiki. Add no legal, price or
   compliance wording here without the Product Owner's review. Every person is a dummy profile. */

const tone = (t: string) => ({ ["--ic" as string]: t, color: t }) as CSSProperties;

const GLANCE: { k: string; v: ReactNode }[] = [
  { k: "What", v: "One app with three experiences — elder, caregiver and legal guardian — plus a marketing website. Installable on a phone as a Progressive Web App (PWA)." },
  { k: "Who", v: "Five dummy profiles, named by role: the Elder (80, lives alone in San Francisco), her daughter and healthcare power of attorney, the Legal guardian (Guardian for short), her home care aide, the Caregiver, her grandson, the Family member, and a time-limited Respite caregiver." },
  { k: "Problem", v: "Care for an older adult at home is split across texts, paper notes, phone calls and memory. Doses get missed or doubled, nobody knows who is covering tonight, and the older adult loses privacy and control." },
  { k: "Answer", v: "A shared daily plan, gentle reminders, verified caregiver check-ins, a self-drafting shift hand-off, a hold-to-send SOS that escalates until someone answers, and a Privacy Center where the elder sees and controls access." },
  { k: "Principles", v: "Privacy-first · Elder in control · Minimum necessary access." },
  { k: "Status", v: <><b>Working prototype</b>, live on this site. Care data runs entirely in the browser with encrypted demo data; an accounts server handles sign-in, profiles and test payment methods. No real notifications, not for real patients.</> },
  { k: "North Star", v: <><em>Verified care tasks completed on time per week</em> — tracked by the product team (since Sprint 42 it is no longer shown on the guardian's home screen or weekly digest).</> },
];

const PROBLEMS: { k: string; v: string }[] = [
  { k: "Medicines", v: " are the highest-risk part of the day. A missed blood-pressure tablet or a double dose of a diabetes medicine is easy when three people are involved and nobody can see what the others did." },
  { k: "Coverage", v: " is fragile. A late or absent caregiver is often discovered hours later. Uncovered evening shifts go unnoticed until they arrive." },
  { k: "Emergencies", v: " depend on one phone call being answered. If the first person doesn't pick up, there is no automatic next step." },
  { k: "Privacy and dignity", v: " are an afterthought. Existing tools tend to treat the older adult as a patient being monitored, not as the person whose information it is." },
  { k: "Decision-makers are remote.", v: " A legal guardian who lives two hours away learns about problems days later, from someone else." },
];

const SERVES: { id: string; name: string; icon: typeof UserRound; tone: string; value: string; gets: ReactNode[] }[] = [
  {
    id: "elder", name: "Elder", icon: UserRound, tone: "var(--elder)", value: "Value: independence with a safety net.",
    gets: [
      <>A home screen with exactly three large actions: <b>What's next</b>, <b>SOS</b>, <b>Call my person</b>.</>,
      "Spoken reminders, three text sizes, high contrast and 48 px+ touch targets.",
      <>A one-tap daily <b>"I'm OK"</b> check-in instead of a worried phone call.</>,
      <>A <b>Privacy Center</b> to see who has access, who looked at her information, pause sharing and remove people.</>,
      "Sees every decision made about her care and can ask a question.",
    ],
  },
  {
    id: "caregiver", name: "Caregiver", icon: HeartHandshake, tone: "var(--care)", value: "Value: know exactly what this shift needs.",
    gets: [
      "Check in at the door; today's medicines and tasks unlock only for the shift.",
      <>Doses in time order with <em>Due now / Late / Overdue</em> states and high-priority medicines called out.</>,
      "Reads the previous caregiver's hand-off before starting.",
      <>At check-out the hand-off note is <b>drafted automatically</b> from what was logged.</>,
      "Two-week schedule, shift offers and swap requests.",
    ],
  },
  {
    id: "guardian", name: "Legal guardian", icon: ShieldCheck, tone: "var(--guard)", value: "Value: peace of mind from a distance, without micromanaging.",
    gets: [
      <><b>Today at a glance</b>: check-in, doses, tasks, who is with Elder now, health and next appointment.</>,
      "A day ring and one short list of what needs you, each with one action, instead of a stream of notifications.",
      <><b>Approvals</b> for medicine changes, new members and shift swaps — Elder sees every decision.</>,
      "Health readings (only while Elder shares them), a medication-appointment calendar and a weekly digest.",
      "Care circle management, SOS order, alert timing and quiet hours.",
    ],
  },
];

/** The wiki draws this as a diagram. Here each person says how they connect, so it reads the same out loud. */
const CIRCLE: { id: string; name: string; who: string; icon: typeof UserRound; tone: string; links: [string, string][] }[] = [
  { id: "guardian", name: "Legal guardian", who: "Daughter · Healthcare POA (verified)", icon: ShieldCheck, tone: "var(--guard)", links: [["With Elder", "approves circle · sees decisions"], ["For Caregiver", "approves changes · manages circle"], ["For Family member", "approves changes"]] },
  { id: "caregiver", name: "Caregiver", who: "Home care aide · Professional caregiver", icon: HeartHandshake, tone: "var(--care)", links: [["With Elder", "daily plan during shifts only"]] },
  { id: "family", name: "Family member", who: "Grandson · Family", icon: Users, tone: "var(--blue)", links: [["With Elder", "today's plan · notes · SOS"]] },
  { id: "respite", name: "Respite caregiver", who: "Time-limited cover · Professional, 14-day access (pending)", icon: Clock, tone: "var(--care)", links: [["With Elder", "time-limited, ends automatically"]] },
  { id: "review", name: "Review team", who: "Internal Trust & Safety", icon: BadgeCheck, tone: "var(--green)", links: [["For Legal guardian", "verifies legal authority"]] },
];

const PRINCIPLES: { id: string; title: string; icon: typeof UserRound; tone: string; text: ReactNode }[] = [
  { id: "privacy", title: "1. Privacy-first", icon: Eye, tone: "var(--blue)", text: "Health information stays inside the app. Lock-screen notifications and emails never name a medicine, condition or note. Data is encrypted on the device, every access is logged in a tamper-evident chain, and exports are passphrase-protected." },
  { id: "control", title: "2. The elder is in control", icon: UserRound, tone: "var(--elder)", text: "The circle is built around one person. Elder confirms members, sees who looked at her information, can pause sharing with one switch (SOS still works), decides whether her health readings are shared, and is told about every decision made about her. Refusing a medicine is recorded as her choice, not as an error." },
  { id: "minimum", title: "3. Minimum necessary", icon: KeyRound, tone: "var(--guard)", text: <>Each role sees only what it needs. Professional caregivers see medicines and tasks <b>only while checked in</b> to a shift. Notes can be shared with everyone or with the guardian only. Guardian powers depend on verified legal documents. One permission matrix (<code>src/data/policy.ts</code>) decides most reads and writes; a few steps, such as accepting an invitation, don't go through it yet.</> },
];

/* CC-675: checked against main and the live site on December 25, 2026. When one of these changes, change it here and move the
   date on the page (STATUS_AS_OF) in the same pull request. */
const STATUS_AS_OF = "December 25, 2026, after Sprint 66";
const BUILT = "In the prototype (real code, demo data)";
const NOT_BUILT = "Simulated or not built";
const STATUS: { area: string; built: ReactNode; not: ReactNode }[] = [
  {
    area: "Users and sign-in",
    built: "Working accounts for elders, caregivers and guardians: sign-up, a password with a 5-attempt lockout, two-step sign-in with an authenticator app, recovery codes and passkeys. The demo itself needs no account.",
    not: <>The demo's own sign-in is pretend: its code is always <code>482913</code> and its Face ID is an animation. Accounts take only test Social Security, bank and card numbers.</>,
  },
  {
    area: "Data",
    built: "The full domain model, rules engine, permission checks and audit chain run in the browser. Accounts are kept on a server, in a PostgreSQL database.",
    not: "Care circles aren't on the server yet: each browser has its own demo copy, and an account isn't linked to a circle.",
  },
  {
    area: "Security",
    built: "In the browser: AES-256-GCM encryption at rest with a non-extractable key, a SHA-256 hash-chained audit log and passphrase export. On the server: HTTPS, hashed passwords, encrypted Social Security numbers, sign-in rate limits and an append-only audit log.",
    not: "No managed key service, outside security review or penetration test",
  },
  { area: "Notifications", built: "In-app banners and an Alerts list with PHI-free titles", not: "No push, text or email is delivered, and that includes account emails such as password reset links" },
  { area: "Health readings", built: "Charts, detection rules, sharing consent", not: "Readings are generated, not read from a watch" },
  { area: "Location", built: "Check-in flow and manual fallback", not: "No GPS is read" },
  { area: "Calls and 911", built: <><code>tel:</code> links</>, not: "No call routing or emergency-service integration" },
];

export const CASE_STUDY_PATH = "/case-study";
export const SOURCE_CODE = "https://github.com/sumanth1996/circle-care";

export default function CaseStudy() {
  useTitle("Case study");
  return (
    <SitePage>
      <PageHero kicker="Case study" title="Care, in one circle." lede="Circle Care is a privacy-first care-coordination app for an older adult who lives at home, the professional and family caregivers who help them, and the legal guardian who makes decisions with them." />
      <div className="lp-wrap case">
        <section className="case-sec case-intro" aria-label="About this page">
          <p className="case-p">It puts everyone on the same daily plan — medicines, tasks, visits, check-ins and emergencies — while the older adult stays in charge of who can see what. This page covers why it exists, who it serves and how far the working prototype goes.</p>
          <div className="case-card case-note">
            <span className="icon-tile" style={tone("var(--blue)")} aria-hidden="true"><MotionIcon icon={ClipboardList} size={20} color="var(--blue)" /></span>
            <p className="case-p"><b>Concept product — fictional people and data.</b> Circle Care is a portfolio and training product created by <b>Sumanth</b> (Product Owner, Certified Scrum Product Owner) from a CSPO course assignment. Every person, phone number, address, medicine and health reading in the prototype and on this page is <b>fictional</b>. No real health information is collected, stored or sent anywhere.</p>
          </div>
        </section>

        <section className="case-sec" aria-labelledby="case-glance">
          <h2 id="case-glance" className="t-lg">Circle Care in 30 seconds</h2>
          <dl className="case-card case-facts">
            {GLANCE.map((g) => <div key={g.k} className="case-fact"><dt>{g.k}</dt><dd>{g.v}</dd></div>)}
          </dl>
          <figure className="case-fig">
            <img src="/case-study-home.webp" width={1440} height={900} loading="lazy" decoding="async" alt="Circle Care website home page with the headline &quot;Care that comes full circle.&quot; and buttons &quot;Try the demo&quot; and &quot;See how it works&quot;" />
            <figcaption className="case-cap">The public website introduces the product and links into the demo app. Picture taken Monday, November 30, 2026, so it can differ from what you see live.</figcaption>
          </figure>
        </section>

        <section className="case-sec" aria-labelledby="case-problem">
          <h2 id="case-problem" className="t-lg">The problem</h2>
          <p className="case-p">Most older adults want to keep living in their own home. Doing that safely usually depends on a small, informal team: an adult child who handles medical and legal decisions, a paid home care aide for a few hours a day, and other relatives who help on weekends. That team rarely shares one source of truth.</p>
          <ul className="case-list">
            {PROBLEMS.map((p) => <li key={p.k}><b>{p.k}</b>{p.v}</li>)}
          </ul>
          <p className="case-p">Circle Care's research plan frames these as hypotheses to validate with interviews; the prototype exists to make those conversations concrete.</p>
        </section>

        <section className="case-sec" aria-labelledby="case-serves">
          <h2 id="case-serves" className="t-lg">Who it serves and what each person gets</h2>
          <div className="case-grid">
            {SERVES.map((s) => (
              <article key={s.id} className="case-card" data-testid={`case-${s.id}`}>
                <span className="icon-tile lg" style={tone(s.tone)} aria-hidden="true"><MotionIcon icon={s.icon} size={24} color={s.tone} /></span>
                <h3 className="t-sm">{s.name}</h3>
                <p className="case-p"><b>{s.value}</b></p>
                <ul className="case-list">{s.gets.map((g, i) => <li key={i}>{g}</li>)}</ul>
              </article>
            ))}
          </div>
        </section>

        <section className="case-sec" aria-labelledby="case-circle">
          <h2 id="case-circle" className="t-lg">The care circle</h2>
          <div className="case-hub">
            <span className="case-hub-ring" aria-hidden="true"><RingArcs total={4} done={4} size={196} stroke={12} glow className="dr" /></span>
            <p className="case-hub-text"><b>Elder</b><span>80, lives at home</span><em>owns her data</em></p>
          </div>
          <ul className="case-people">
            {CIRCLE.map((c) => (
              <li key={c.id} className="case-card case-person">
                <span className="icon-tile" style={tone(c.tone)} aria-hidden="true"><MotionIcon icon={c.icon} size={20} color={c.tone} /></span>
                <h3 className="t-sm">{c.name}</h3>
                <p className="case-who">{c.who}</p>
                {c.links.map(([k, v]) => <p key={k} className="case-link"><b>{k}:</b> {v}</p>)}
              </li>
            ))}
          </ul>
        </section>

        <section className="case-sec" aria-labelledby="case-principles">
          <h2 id="case-principles" className="t-lg">Product principles</h2>
          <div className="case-grid">
            {PRINCIPLES.map((p) => (
              <article key={p.id} className="case-card">
                <span className="icon-tile lg" style={tone(p.tone)} aria-hidden="true"><MotionIcon icon={p.icon} size={24} color={p.tone} /></span>
                <h3 className="t-sm">{p.title}</h3>
                <p className="case-p">{p.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="case-sec" aria-labelledby="case-status">
          <h2 id="case-status" className="t-lg">Current status</h2>
          <p className="case-p">As of {STATUS_AS_OF}. Circle Care is a portfolio project: the people in the demo are dummy profiles, and it isn't for real patients or real care.</p>
          <ul className="case-status">
            {STATUS.map((s) => (
              <li key={s.area} className="case-card case-area">
                <h3 className="t-sm">{s.area}</h3>
                <p className="case-half"><b>{BUILT}</b><span>{s.built}</span></p>
                <p className="case-half"><b>{NOT_BUILT}</b><span>{s.not}</span></p>
              </li>
            ))}
          </ul>
          <p className="case-p">See <Link to="/whats-new" className="case-a">What's new</Link> for what changed lately.</p>
        </section>

        <section className="case-sec" aria-labelledby="case-links">
          <h2 id="case-links" className="t-lg">Quick links</h2>
          <dl className="case-card case-facts">
            <div className="case-fact"><dt>Live demo</dt><dd><Link to="/app" className="case-a">Try the demo</Link> (dummy profiles and test data only)</dd></div>
            <div className="case-fact"><dt>Source code</dt><dd><a href={SOURCE_CODE} className="case-a">github.com/sumanth1996/circle-care</a></dd></div>
            <div className="case-fact"><dt>Demo MFA code</dt><dd><code>482913</code></dd></div>
          </dl>
        </section>
      </div>
    </SitePage>
  );
}
