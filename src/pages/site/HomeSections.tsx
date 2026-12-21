import { useState } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Eye, Smartphone, Glasses, Check, ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import { careTeamsPrice, FAMILY_PRICE, FAMILY_PRICE_TERM } from "./pricing";
import { useT } from "./homeLang"; // Sprint 62, CC-585
import "./sprint42-website.css";

/* Sprint 42, CC-334: the homepage sections under the Full Circle hero that help a family decide without contacting
   anyone: what they can count on, what it costs and answers to the first questions. Every sentence here is true of
   the app today (src/data/policy.ts, the Privacy Center, the Privacy page and the README); nothing promises HIPAA
   compliance, a certification, a feature that doesn't exist or a price the Product Owner hasn't set.
   Everyone shown is a fictional demo profile. */

export type TrustFact = { icon: LucideIcon; color: string; title: string; body: string };

/** AC1: four plain facts, each with one supporting sentence. */
export const TRUST_FACTS: TrustFact[] = [
  {
    icon: ShieldCheck, color: "var(--guard)", title: "Elder decides who sees what",
    // Privacy Center: Elder removes family and Caregivers (not her legal guardian) and pauses sharing (policy.ts).
    body: "She can see who has access, remove family and Caregivers, and pause sharing with one switch.",
  },
  {
    icon: Eye, color: "var(--blue)", title: "Every view is logged",
    // Privacy Center, "Who looked at your information": the audit log of views, with times.
    body: "Her Privacy Center lists who looked at her information, and when.",
  },
  {
    icon: Smartphone, color: "var(--care)", title: "Works on the phone you have",
    // README, "Install on a phone": an installable web app, no app store.
    body: "Add it to the home screen from Safari on iPhone or Chrome on Android, with no app store needed.",
  },
  {
    icon: Glasses, color: "var(--elder)", title: "Made for older eyes",
    // Elder starts on the largest text size (demo.ts), with high contrast in her Settings.
    body: "Elder's screens start with large text and big buttons, and high contrast is one switch away.",
  },
];

/** Right after the hero: the four facts as one quiet row. */
export function TrustFacts() {
  const t = useT();
  return (
    <section className="home-facts" aria-labelledby="facts-title">
      {/* The heading sits one level down: `.home section > *` would make a direct child position: relative,
          and the screen-reader-only heading needs to stay absolutely positioned to stay out of sight. */}
      <div className="home-facts-in">
        <h2 id="facts-title" className="sr-only">{t("What you can count on")}</h2>
        <ul className="home-facts-list">
          {TRUST_FACTS.map((f) => (
            <li key={f.title} className="home-fact">
              <f.icon size={26} style={{ color: f.color }} aria-hidden="true" />
              <h3 className="home-fact-title">{t(f.title)}</h3>
              <p className="home-fact-body">{t(f.body)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export type Plan = { id: string; name: string; who: string; price: string; term?: string; pending?: boolean; features: string[]; cta: string; featured?: boolean };

/** AC2: Family is $0 during the pilot; the Care teams price comes from CARE_TEAMS_PRICE in pricing.ts. */
export function plans(careTeams?: string | null): Plan[] {
  const care = careTeamsPrice(careTeams);
  return [
    {
      id: "family", name: "Family", who: "For one Elder and everyone who helps: Guardian, Family members and Caregivers.",
      price: FAMILY_PRICE, term: FAMILY_PRICE_TERM, featured: true, cta: "Join the pilot",
      features: ["Elder's home with SOS, Call my person and I'm OK", "Medicines, visits and the evening recap", "Privacy Center and the access log"],
    },
    {
      id: "care-teams", name: "Care teams", who: "For home care agencies that send Caregivers to many homes.",
      price: care.text, pending: !care.set, cta: "Ask about the pilot",
      features: ["Everything in Family", "Shift schedule, coverage gaps and hand-offs", "Verified check-in at the door for every shift"],
    },
  ];
}

export function Plans({ carePrice }: { carePrice?: string | null }) {
  // Sprint 62, CC-585: the Spanish draft leaves money lines out, so prices and plan words stay as the English page says.
  const t = useT();
  return (
    <section className="home-sec home-plans" id="plans" aria-labelledby="plans-title">
      <span className="aur aur-plans" aria-hidden="true" />
      <div className="home-head">
        <span className="home-eyebrow home-plans-eyebrow">{t("Plans")}</span>
        <h2 id="plans-title" className="home-h2">{t("Free while we're in pilot.")}</h2>
        <p className="home-sub">{t("Families pay nothing while the pilot runs. Agencies can ask about Care teams.")}</p>
      </div>
      <div className="home-plan-row">
        {plans(carePrice).map((p) => (
          <article key={p.id} className={`home-plan${p.featured ? " glass is-featured" : ""}`} aria-labelledby={`plan-${p.id}`}>
            <h3 id={`plan-${p.id}`} className="home-plan-name">{t(p.name)}</h3>
            <p className="home-plan-who">{t(p.who)}</p>
            <p className="home-plan-price" data-plan-price={p.id}>
              <span className={`home-plan-amount${p.pending ? " is-pending" : ""}`}>{p.price}</span>
              {p.term && <> <span className="home-plan-term">{p.term}</span></>}
            </p>
            <ul className="home-plan-features">
              {p.features.map((f) => <li key={f}><Check size={18} aria-hidden="true" />{t(f)}</li>)}
            </ul>
            <Link to="/pilot" className={`hbtn home-plan-cta ${p.featured ? "is-primary" : "is-quiet"}`}>{t(p.cta)}</Link>
          </article>
        ))}
      </div>
    </section>
  );
}

export type Question = { id: string; q: string; a: string[] };

/** AC3: the first questions families ask, in the Privacy page's words. The SOS answer says plainly to call 911. */
export function questions(careTeams?: string | null): Question[] {
  const care = careTeamsPrice(careTeams);
  return [
    {
      id: "who-sees", q: "Who can see Elder's information?",
      a: [
        "Elder, her verified Guardian, the Family members she approves, and Caregivers, who see today's plan only during their shifts. Elder can see the whole list, and who looked, in her Privacy Center.",
        "If she pauses sharing, family and Caregivers stop seeing new information. SOS alerts still go out.",
      ],
    },
    {
      id: "phones", q: "Which phones does it work on?",
      a: [
        "Circle Care runs in the web browser on iPhone and Android phones, and on tablets and computers too. Open it in Safari on iPhone or Chrome on Android and choose Add to Home Screen. There's nothing to download from an app store.",
      ],
    },
    {
      id: "sos", q: "What does SOS do?",
      a: [
        "Elder holds SOS for two seconds and then has ten seconds to cancel. After that, Circle Care alerts her circle one person at a time, in the order Guardian chose, until someone answers that they're on the way.",
        "SOS does not replace calling 911. In an emergency, call 911. Elder's SOS screen has its own Call 911 button.",
      ],
    },
    {
      id: "agency", q: "Can a Caregiver from a home care agency join?",
      a: [
        "Yes. Guardian invites them as a Caregiver with a link that works once, and Elder is told. A Caregiver sees today's plan only during their shifts, from the moment they check in at the door.",
      ],
    },
    {
      id: "cost", q: "What does it cost?",
      a: [
        `Nothing for families during the pilot: the Family plan is ${FAMILY_PRICE}.`,
        care.set ? `Care teams for home care agencies is ${care.text}.` : "The Care teams price for home care agencies isn't set yet. We'll share it before launch.",
      ],
    },
  ];
}

/** An accordion: each question is a button that opens and closes its answer (Enter or Space from the keyboard). */
export function Questions({ carePrice }: { carePrice?: string | null }) {
  const list = questions(carePrice);
  const t = useT();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([list[0].id]));
  const toggle = (id: string) => setOpen((now) => {
    const next = new Set(now);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  return (
    <section className="home-sec home-qa" id="questions" aria-labelledby="qa-title">
      <div className="home-qa-head">
        <span className="home-eyebrow home-qa-eyebrow">{t("Questions")}</span>
        <h2 id="qa-title" className="home-h2">{t("Questions families ask first.")}</h2>
        <Link to="/privacy" className="home-more">{t("More answers about privacy")} <ChevronRight size={18} aria-hidden="true" /></Link>
      </div>
      <div className="home-qa-list">
        {list.map((item) => {
          const isOpen = open.has(item.id);
          return (
            <div key={item.id} className="home-qa-item">
              <h3 className="home-qa-q">
                <button type="button" id={`qa-${item.id}-q`} aria-expanded={isOpen} aria-controls={`qa-${item.id}`} onClick={() => toggle(item.id)}>
                  <span>{t(item.q)}</span>
                  <ChevronDown size={22} className="home-qa-chev" aria-hidden="true" />
                </button>
              </h3>
              <div id={`qa-${item.id}`} className="home-qa-a" hidden={!isOpen}>
                {item.a.map((line) => <p key={line}>{t(line)}</p>)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
