// Sprint 42, CC-334: under the unchanged Full Circle hero, the homepage now shows four trust facts, two plans and
// the first questions families ask, and every website page ends with a full footer that says, once, that everyone
// shown is a fictional demo profile. These checks draw the real components and fail if a fact, a price, an answer,
// a footer link or the hero changes in a way the story doesn't allow. tests/e2e/sprint42_website.py checks the same
// in a browser, at 390 and 1280 px.
import { describe, it, expect } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join, relative } from "node:path";
import Landing from "../pages/Landing";
import Features from "../pages/site/Features";
import HowItWorks from "../pages/site/HowItWorks";
import WhoItsFor from "../pages/site/WhoItsFor";
import Privacy from "../pages/site/Privacy";
import Pilot from "../pages/site/Pilot";
import CaseStudy from "../pages/site/CaseStudy";
import { AccountProvider } from "../data/account";
import { SiteFooter, FOOTER_COLUMNS } from "../components/Site";
import { TrustFacts, Plans, Questions, TRUST_FACTS, plans, questions } from "../pages/site/HomeSections";
import { CARE_TEAMS_PRICE, PRICE_PENDING, FAMILY_PRICE, careTeamsPrice } from "../pages/site/pricing";
import { seed } from "../data/demo";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const NOTICE = "Everyone shown is a fictional demo profile.";
/** The hero's source as Sprint 62 left it (see "has the same source as before Sprint 42"). */
const SPRINT62_HERO = "c676a99c1db2b97de855785b62c8d5349d91807204273c5a0ead055131e50555";

/** Draws a page the way the app does: inside the router and the account provider (which does nothing until mounted). */
const render = (el: ReactElement, path = "/") =>
  renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, el)));

/** The words a reader sees, with tags dropped and the entities React writes turned back into characters. */
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const count = (hay: string, needle: string) => hay.split(needle).length - 1;

/** One element's markup, from its opening tag to the matching close (no nesting of the same tag inside). */
function block(html: string, open: string, tag = "section") {
  const start = html.indexOf(open);
  expect(start, `${open} is on the page`).toBeGreaterThanOrEqual(0);
  return html.slice(start, html.indexOf(`</${tag}>`, start) + tag.length + 3);
}

const HOME = render(createElement(Landing));
const SITE: { path: string; page: () => ReactElement }[] = [
  { path: "/", page: () => createElement(Landing) },
  { path: "/how-it-works", page: () => createElement(HowItWorks) },
  { path: "/features", page: () => createElement(Features) },
  { path: "/who-its-for", page: () => createElement(WhoItsFor) },
  { path: "/privacy", page: () => createElement(Privacy) },
  { path: "/pilot", page: () => createElement(Pilot) },
  { path: "/case-study", page: () => createElement(CaseStudy) }, // Sprint 66, CC-673
];

/** Things the website must never say: no compliance claims, certifications, invented prices, trials or discounts. */
const NO_PROMISES = /HIPAA|certif|complian|guarantee|24\/7|monitored|free trial|discount|% off|free for life|money[- ]back/i;

describe("CC-334 AC1: four plain facts right after the hero", () => {
  it("names the four facts in the story, each with a line icon and one supporting sentence", () => {
    expect(TRUST_FACTS.map((f) => f.title)).toEqual(["Elder decides who sees what", "Every view is logged", "Works on the phone you have", "Made for older eyes"]);
    for (const f of TRUST_FACTS) {
      expect(f.body, f.title).toMatch(/^[A-Z][^.]*\.$/);
      expect(f.body.length, f.title).toBeLessThan(110);
    }
    const html = render(createElement(TrustFacts));
    expect(html).toContain('<h2 id="facts-title" class="sr-only">What you can count on</h2>');
    expect(count(html, '<li class="home-fact">')).toBe(4);
    expect(count(html, 'class="lucide')).toBe(4);
    expect(html.match(/<svg[^>]*class="lucide[^>]*>/g)!.every((svg) => svg.includes('aria-hidden="true"'))).toBe(true);
    for (const f of TRUST_FACTS) expect(words(html)).toContain(`${f.title} ${f.body}`);
  });

  it("says only what the app does today, and promises no compliance or certification", () => {
    for (const f of TRUST_FACTS) expect(`${f.title} ${f.body}`).not.toMatch(NO_PROMISES);
    // Elder removes family and Caregivers (her legal guardian stays), and one switch pauses sharing.
    const privacyCenter = read("src/pages/shared/PrivacyCenter.tsx");
    expect(privacyCenter).toContain('isElder && m.role !== "guardian"');
    expect(privacyCenter).toContain("Pause sharing");
    // Every view is logged, and Elder reads who looked.
    expect(privacyCenter).toContain('actions.logView("the Privacy Center")');
    expect(privacyCenter).toMatch(/Who looked at \{isElder \? "your" : "her"\} information/);
    // An installable web app: Safari or Chrome, Add to Home Screen.
    expect(read("README.md")).toMatch(/Safari \(iOS\) or Chrome \(Android\), then choose \*\*Share → Add to Home Screen\*\*/);
    expect(read("public/manifest.webmanifest")).toContain('"display": "standalone"');
    // Large text first, high contrast one switch away.
    expect(seed().settings.textSize).toBe("xxl");
    expect(read("src/pages/elder/ElderSettings.tsx")).toContain('label="High contrast"');
  });

  it("comes straight after the hero, before One circle. Three views.", () => {
    const hero = HOME.indexOf('<section class="home-hero"');
    const facts = HOME.indexOf('<section class="home-facts"');
    const views = HOME.indexOf('<section class="home-sec" id="views"');
    expect(hero).toBeGreaterThan(0);
    expect(facts).toBeGreaterThan(hero);
    expect(views).toBeGreaterThan(facts);
    expect(HOME).toContain('</figure></section><section class="home-facts" aria-labelledby="facts-title">');
  });
});

describe("CC-334 AC2: plans with no invented price or promise", () => {
  it("Family is $0 during the pilot", () => {
    const html = words(render(createElement(Plans, { carePrice: null })));
    expect(FAMILY_PRICE).toBe("$0");
    expect(html).toContain("Family For one Elder and everyone who helps");
    expect(html).toContain("$0 during the pilot");
  });

  it("Care teams shows the placeholder while the price is not set, and the Product Owner's price once it is", () => {
    const unset = words(render(createElement(Plans, { carePrice: null })));
    expect(unset).toContain(`Care teams For home care agencies that send Caregivers to many homes. ${PRICE_PENDING}`);
    expect(PRICE_PENDING).toBe("Price shared before launch");
    const set = words(render(createElement(Plans, { carePrice: "PRICE FROM THE PO" })));
    expect(set).toContain("Care teams For home care agencies that send Caregivers to many homes. PRICE FROM THE PO");
    expect(set).not.toContain(PRICE_PENDING);
    expect(careTeamsPrice(null)).toEqual({ text: PRICE_PENDING, set: false });
    expect(careTeamsPrice("  ")).toEqual({ text: PRICE_PENDING, set: false });
    expect(careTeamsPrice("PRICE FROM THE PO")).toEqual({ text: "PRICE FROM THE PO", set: true });
  });

  it("the homepage takes the Care teams price from the one exported constant", () => {
    const shown = words(block(HOME, '<section class="home-sec home-plans"'));
    if (CARE_TEAMS_PRICE === null) expect(shown).toContain(PRICE_PENDING);
    else expect(shown).toContain(CARE_TEAMS_PRICE);
    const definitions = files("src").filter((f) => /CARE_TEAMS_PRICE\s*(:[^=]+)?=/.test(read(f)));
    expect(definitions).toEqual(["src/pages/site/pricing.ts"]);
  });

  it("shows no other price, trial, discount or promise anywhere on the homepage", () => {
    const page = words(HOME);
    // The Family plan's $0 and the cost answer's $0; any other amount can only be the Product Owner's Care teams price.
    const prices = page.match(/\$\s?\d+(?:[.,]\d+)*/g) ?? [];
    if (CARE_TEAMS_PRICE === null) expect(prices).toEqual(["$0", "$0"]);
    else for (const p of prices) expect(p === "$0" || CARE_TEAMS_PRICE.includes(p), p).toBe(true);
    const added = [...plans(null), ...plans("x")].flatMap((p) => [p.name, p.who, p.price, p.term ?? "", ...p.features, p.cta]).join(" ")
      + " " + questions(null).flatMap((q) => [q.q, ...q.a]).join(" ");
    expect(added).not.toMatch(NO_PROMISES);
  });

  it("lists only features the app has", () => {
    // Each feature named on a plan, and where the app does it.
    const evidence: Record<string, [string, string][]> = {
      "Elder's home with SOS, Call my person and I'm OK": [["src/pages/elder/ElderSos.tsx", "Press and hold for help"], ["src/pages/elder/ElderCall.tsx", "Who would you like to call?"], ["src/data/store.tsx", "elderCheckin: "]],
      "Medicines, visits and the evening recap": [["src/pages/guardian/Medications.tsx", "export default function Medications"], ["src/data/policy.ts", "v.checkIn && !v.checkOut"], ["src/components/guardianEveryday.tsx", "export function EveningRecap"]],
      "Privacy Center and the access log": [["src/pages/shared/PrivacyCenter.tsx", "Access log is intact"], ["src/data/audit.ts", "Tamper-evident audit log"]],
      "Everything in Family": [],
      "Shift schedule, coverage gaps and hand-offs": [["src/pages/guardian/Rota.tsx", "export default function Rota"], ["src/data/rota.ts", "export function postGap"], ["src/pages/caregiver/CaregiverHandoff.tsx", "export default function CaregiverHandoff"]],
      "Verified check-in at the door for every shift": [["src/data/policy.ts", "export function onShift"], ["src/data/policy.ts", '"pro@shift"']],
    };
    const named = plans(null).flatMap((p) => p.features);
    expect(named.sort()).toEqual(Object.keys(evidence).sort());
    for (const [feature, where] of Object.entries(evidence)) for (const [file, text] of where) expect(read(file), `${feature}: ${file}`).toContain(text);
  });

  it("both plans lead to the pilot page", () => {
    const html = render(createElement(Plans, { carePrice: null }));
    expect(html).toMatch(/<a class="hbtn home-plan-cta is-primary" href="\/pilot"[^>]*>Join the pilot<\/a>/);
    expect(html).toMatch(/<a class="hbtn home-plan-cta is-quiet" href="\/pilot"[^>]*>Ask about the pilot<\/a>/);
    expect(count(html, '<article class="home-plan')).toBe(2);
  });
});

describe("CC-334 AC3: questions families ask first", () => {
  const list = questions(null);

  it("answers at least five: who sees Elder's information, phones, SOS, agency Caregivers and cost", () => {
    expect(list.length).toBeGreaterThanOrEqual(5);
    expect(list.map((q) => q.id)).toEqual(expect.arrayContaining(["who-sees", "phones", "sos", "agency", "cost"]));
    const by = Object.fromEntries(list.map((q) => [q.id, `${q.q} ${q.a.join(" ")}`]));
    expect(by["who-sees"]).toMatch(/Who can see Elder's information\?/);
    expect(by.phones).toMatch(/iPhone and Android/);
    expect(by.agency).toMatch(/home care agency/);
    expect(by.cost).toMatch(/\$0/);
  });

  it("says plainly that SOS does not replace 911, and to call 911 in an emergency", () => {
    const sos = list.find((q) => q.id === "sos")!.a.join(" ");
    expect(sos).toContain("SOS does not replace calling 911.");
    expect(sos).toContain("In an emergency, call 911.");
    expect(words(HOME)).toContain("SOS does not replace calling 911. In an emergency, call 911.");
  });

  it("uses the Privacy page's words for who can see what", () => {
    const privacy = read("src/pages/site/Privacy.tsx").toLowerCase();
    const who = list.find((q) => q.id === "who-sees")!.a.join(" ").toLowerCase();
    for (const phrase of ["verified", "family members she approves", "only during their shifts", "privacy center", "sos alerts still go out"]) {
      expect(privacy, `Privacy page: ${phrase}`).toContain(phrase);
      expect(who, `homepage answer: ${phrase}`).toContain(phrase);
    }
    const sosPage = read("src/pages/elder/ElderSos.tsx");
    expect(sosPage).toContain("It is not a monitored emergency service");
    expect(sosPage).toContain('href="tel:911"');
  });

  it("takes the cost answer from the same price as the plans", () => {
    expect(questions(null).find((q) => q.id === "cost")!.a.join(" ")).toContain("isn't set yet. We'll share it before launch.");
    expect(questions("PRICE FROM THE PO").find((q) => q.id === "cost")!.a.join(" ")).toContain("Care teams for home care agencies is PRICE FROM THE PO.");
  });

  it("is an accordion of buttons that say whether they're open, with each answer in the page", () => {
    const html = render(createElement(Questions, { carePrice: null }));
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(list.length);
    buttons.forEach((b, i) => {
      expect(b).toContain('type="button"');
      expect(b).toContain(`aria-expanded="${i === 0}"`);
      const panel = b.match(/aria-controls="([^"]+)"/)![1];
      expect(html).toContain(`<div id="${panel}" class="home-qa-a"${i === 0 ? "" : ' hidden=""'}>`);
    });
    expect(count(html, '<h3 class="home-qa-q"><button')).toBe(list.length);
    // Nothing clickable inside a question's button.
    for (const inner of html.match(/<button[^>]*>([\s\S]*?)<\/button>/g) ?? []) expect(inner.slice(7)).not.toMatch(/<(a|button|input)\b/);
    for (const q of list) for (const line of q.a) expect(words(html)).toContain(line);
  });
});

describe("CC-334 AC4: every website page ends with the full footer", () => {
  it("has Product, Pilot and Trust columns that reach every website page and the demo", () => {
    expect(FOOTER_COLUMNS.map((c) => [c.title, c.links.map((l) => `${l.label} ${l.to}`)])).toEqual([
      ["Product", ["Features /features", "How it works /how-it-works", "Who it's for /who-its-for"]],
      ["Pilot", ["Join the pilot /pilot", "Try the demo /app"]],
      // Sprint 50, CC-455, CC-469: Accessibility and What's new join Trust.
      // Sprint 51, CC-481: Status joins Trust.
      ["Trust", ["Privacy /privacy", "Accessibility /accessibility", "What's new /whats-new", "Status /status"]],
    ]);
    const html = render(createElement(SiteFooter));
    expect(html).toContain('<nav class="foot-nav" aria-label="Footer">');
    for (const c of FOOTER_COLUMNS) {
      expect(html).toContain(`<h2 id="foot-${c.id}" class="foot-h">${c.title}</h2><ul aria-labelledby="foot-${c.id}">`);
      for (const l of c.links) expect(html).toContain(`href="${l.to}"`);
    }
    expect(html).toMatch(/<a class="foot-home" href="\/"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg> Circle Care<\/a>/);
    // Every page in the app's site routes can be reached from the footer.
    const routes = [...read("src/App.tsx").matchAll(/<Route path="(\/[a-z-]*)" element=\{<(Landing|HowItWorks|Features|WhoItsFor|Privacy|Pilot) \/>\}/g)].map((m) => m[1]);
    expect(routes.sort()).toEqual(SITE.map((s) => s.path).sort());
    for (const r of routes) expect(html, r).toContain(`href="${r}"`);
  });

  it("says once, as fine print, that everyone shown is a fictional demo profile, with the disclaimer and photo credits", () => {
    const html = render(createElement(SiteFooter));
    expect(count(html, NOTICE)).toBe(1);
    expect(html).toContain(`<p class="fine-print foot-demo-note">${NOTICE}</p>`);
    expect(html).toContain('<p class="fine-print foot-disclaimer"><b>Circle Care</b> is a product concept.');
    expect(html).toContain('<p class="fine-print foot-credits">Photos from Unsplash');
  });

  for (const { path, page } of SITE) {
    it(`${path} ends with the footer, and names the demo profiles exactly once, in the footer`, () => {
      const html = render(page(), path);
      expect(count(html, '<footer class="lp-footer">')).toBe(1);
      expect(html.trimEnd().endsWith("</footer></div>")).toBe(true);
      expect(count(html, NOTICE)).toBe(1);
      expect(block(html, '<footer class="lp-footer">', "footer")).toContain(NOTICE);
      expect(html).toContain('<nav class="foot-nav" aria-label="Footer">');
    });
  }

  it("is on every page that uses the website's layout", () => {
    const users = files("src/pages").filter((f) => f.endsWith(".tsx") && /<(SitePage|SiteFooter)\b/.test(read(f)));
    // Sprint 41, CC-326: the page for a link that doesn't exist uses the website's layout too. Its footer is checked
    // in sprint41-platform.test.tsx, which draws it with the store it reads.
    expect(users.sort()).toEqual(["src/pages/Landing.tsx", "src/pages/site/CaseStudy.tsx", "src/pages/site/Features.tsx", "src/pages/site/HowItWorks.tsx", "src/pages/site/NotFound.tsx", "src/pages/site/Pilot.tsx", "src/pages/site/Privacy.tsx", "src/pages/site/Sprint50Site.tsx", "src/pages/site/Sprint51Site.tsx", "src/pages/site/WhoItsFor.tsx"]);
  });
});

describe("CC-334 AC5: the Full Circle hero is unchanged", () => {
  it("keeps every word, link and ring of the hero", () => {
    const hero = block(HOME, '<section class="home-hero"');
    const seen = words(hero);
    for (const text of [
      "Now in private pilot", "Care that comes full circle.",
      "One private circle for an older adult, their caregivers and family. Elder decides who sees what. Everyone else sees exactly what they need to help.",
      "Try the demo", "See how it works", "Designed to HIPAA standards", "Elder-controlled sharing", "Every view logged",
      "Elder's day 3 of 4 moments closed Evening recap at 7:30 PM",
      "Caregiver checked in 8:02 AM · verified visit", "Lunch dose taken 12:31 PM · confirmed", "Elder tapped I'm OK 8:00 AM",
      "Nothing needs Guardian today Recap arrives at 7:30 PM",
    ]) expect(seen).toContain(text);
    expect(hero).toContain('<h1 id="home-title" class="home-h1">Care that comes<br/> full circle.</h1>');
    expect(hero).toMatch(/<a class="hbtn dark" href="\/app"[^>]*>Try the demo<\/a>/);
    expect(hero).toMatch(/<a class="hbtn glass" href="\/how-it-works"[^>]*>See how it works/);
    // Sprint 62, CC-576: every homepage picture's description ends with "(demo data)".
    expect(hero).toContain('aria-label="Elder&#x27;s day as a ring of four moments: morning check-in, medication, caregiver visit and evening recap. Three of four are closed. (demo data)"');
    expect(hero).toMatch(/<svg class="dr"[^>]*width="520" height="520"/);
    expect(hero).toContain('stroke-width="30"');
  });

  it("has the same source as before Sprint 42, less the demo note that moved to the footer", () => {
    // The hero as it stood at 150df22 (Sprint 31 "Full Circle"), with one line moved to the footer for CC-334:
    // `<p className="fine-print home-demo-note">Everyone shown is a fictional demo profile.</p>`. The footer is now
    // the only place each page says it (the homepage test in e2e.py needs it exactly once). Any other change to
    // the hero changes this hash: the story says the hero must not change.
    const src = read("src/pages/Landing.tsx");
    const start = src.indexOf('<section className="home-hero"');
    // Sprint 50, CC-454 adds one line, the two doors under the buttons; everything else stays exactly as it was.
    const doors = '\n            <TwoDoors className="home-doors" />';
    const full = src.slice(start, src.indexOf("</section>", start) + "</section>".length);
    expect(full).toContain(doors);
    const hero = full.replace(doors, "");
    expect(hero).not.toContain("fictional demo profile");
    // Sprint 62 changes the hero by story, and only so: the shared Try the demo button (CC-571), the promise under the
    // headline (CC-575), the Demo data wrapper on the ring picture (CC-576), Watch 60 seconds or its still (CC-581,
    // CC-582), and every line through t() for the Spanish homepage (CC-585). Every English word, link and ring is
    // unchanged (the test above). This hash pins the hero as Sprint 62 left it; any other change still fails here.
    expect(createHash("sha256").update(hero).digest("hex")).toBe(SPRINT62_HERO);
  });
});

/** Every file under a folder, as a path from the repo root. */
function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(resolve(ROOT, dir))) {
    const p = join(dir, name);
    if (statSync(resolve(ROOT, p)).isDirectory()) { if (name !== "__tests__") out.push(...files(p)); }
    else if (/\.(ts|tsx)$/.test(name)) out.push(relative(".", p).split("\\").join("/"));
  }
  return out;
}
