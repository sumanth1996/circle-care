// Sprint 62 screens and the homepage, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint62.py presses the buttons in a real browser.
import { afterEach, describe, it, expect, vi } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { StoreCtx } from "../data/storeContext";
import { AccountProvider } from "../data/account";
import { ToastProvider } from "../components/ui";
import { clock, todayOf } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import { grade as readingGrade, check as readingCheck } from "../lib/readingLevel";
import type { Medication, Persona, State } from "../data/types";
import Landing from "../pages/Landing";
import { SiteFooter } from "../components/Site";
import { DEMO_ALT_END, DEMO_TAG, HOW_STEPS, PROMISE, STILL_CAPTIONS, TRY_DEMO, WATCH, WHY_NOTE, WatchOrStill } from "../pages/site/Sprint62Site";
import Walkthrough, { SCENES, SCENE_MS } from "../pages/site/Walkthrough";
import { HomeLangProvider, LANGUAGE_LABEL, ONLY_HOME, translate } from "../pages/site/homeLang";
import { ES } from "../pages/site/homeEs";
import { factTemplates } from "../pages/site/Sprint51Site";
import { AskRemindersToggle, PrintHandoffLink, ReminderAsk } from "../components/s62Widgets";
import { HandoffPrintPage, HandoffSheetView } from "../components/sprint62";
import { handoffSheet, sheetLines, NOT_SHARED_TASKS } from "../data/handoffPrint";
import { S62_FOR } from "../components/s62Paths";
import { s62Items } from "../components/s62Menu";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";
import { ROLE_ROUTES } from "../components/demoTour/roleSwitch";
import { MySettingsPage } from "../components/sprint49";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();
const decode = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"");

const at = (persona: Persona, prep?: (s: State) => void) => {
  const s = seed();
  prep?.(s);
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
/** Caregiver hasn't checked in today, whatever the real time and day of the run (Sprint 63; see sprint62-data.test.ts). */
const offShift = (s: State) => { for (const v of s.visits) if (v.caregiverId === CAREGIVER && v.date === todayOf(s)) delete v.checkIn; };
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];

function draw(s: State, el: ReactElement, path = "/app") {
  const inner = createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))));
}
const site = (el: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ["/"] }, createElement(AccountProvider, null, el)));

const HOME = site(createElement(Landing));
const HOME_ES = site(createElement(Landing, { lang: "es", es: ES }));

/** Every element with this opening tag pattern, as its opening tag. */
const tags = (html: string, re: RegExp) => html.match(re) ?? [];

describe("CC-571: one Try the demo button, in the hero, after the role views, at the close and in the footer", () => {
  it("draws the same button, words and look in each place, all to the demo start page", () => {
    const buttons = tags(HOME, /<a class="hbtn dark" href="\/app"[^>]*>Try the demo<\/a>/g);
    expect(buttons).toHaveLength(4);
    expect(HOME.indexOf('<section class="home-hero"')).toBeLessThan(HOME.indexOf(buttons[0]));
    // One after the role views, before the next section.
    const views = HOME.indexOf('id="views"');
    const day = HOME.indexOf('id="day"');
    const row = HOME.indexOf('<div class="home-ctas center s62-demo-row"><a class="hbtn dark" href="/app"');
    expect(row).toBeGreaterThan(views);
    expect(row).toBeLessThan(day);
    expect(HOME.indexOf('<div class="foot-demo"><a class="hbtn dark" href="/app"')).toBeGreaterThan(HOME.indexOf('<footer class="lp-footer">'));
  });

  it("comes from one component, so no page writes the button by hand", () => {
    const src = read("src/pages/Landing.tsx");
    expect(src.match(/<TryDemoButton \/>/g)).toHaveLength(3);
    expect(src).toContain("<SiteFooter demo={<TryDemoButton />} />");
    expect(src).not.toMatch(/>Try the demo</);
    expect(TRY_DEMO).toBe("Try the demo");
    // Other website pages keep their footer without the button.
    expect(site(createElement(SiteFooter))).not.toContain('class="foot-demo"');
  });
});

describe("CC-572: the header's small Try the demo", () => {
  it("watches the hero with an IntersectionObserver, never a scroll listener, and is hidden while the hero shows", () => {
    const src = read("src/pages/site/Sprint62Site.tsx");
    expect(src).toContain("new IntersectionObserver(");
    expect(src).not.toMatch(/addEventListener\(["']scroll/);
    expect(src).toMatch(/<TryDemoButton compact \/>/);
    // Drawn before the hero has been measured: not there, so never two side by side.
    expect(block(HOME, '<nav class="lp-nav"', "nav")).not.toContain("Try the demo</a>");
    const css = read("src/pages/site/sprint62-site.css");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.s62-head-demo \{ animation: none !important; \} \}/);
    expect(css).toContain(".s62-head-demo:not(.is-still) { animation:");
    // The skip link still comes first, before the header.
    expect(HOME.indexOf('data-testid="skip-to-content"')).toBeLessThan(HOME.indexOf('<nav class="lp-nav"'));
  });
});

describe("CC-573, CC-574: How it works", () => {
  const sec = () => block(HOME, '<section class="home-sec s62-how"');
  it("shows three numbered cards with one short sentence each and a glowing, moving icon", () => {
    expect(HOW_STEPS.map((s) => s.title)).toEqual(["Start a circle", "Elder chooses who sees what", "Close the day together"]);
    const html = sec();
    expect(html).toContain('<h2 id="how-title" class="home-h2">How it works</h2>');
    expect(tags(html, /<li class="s62-how-card glass">/g)).toHaveLength(3);
    for (const s of HOW_STEPS) {
      expect(html).toContain(`<span class="s62-how-n" aria-hidden="true">${s.n}</span>`);
      expect(html).toContain(`<h3 id="how-${s.see}" class="s62-how-h">${s.title}</h3>`);
      expect(s.text.split(/[.!?](\s|$)/).filter((x) => x && x.trim()).length).toBe(1);
      expect(readingCheck(s.text)).toBeNull();
    }
    expect(tags(html, /class="lucide[^"]*ic-motion"/g)).toHaveLength(3);
    const css = read("src/pages/site/sprint62-site.css");
    expect(css).toMatch(/\.s62-how-list \{[^}]*minmax\(min\(15em, 100%\), 1fr\)/);
    expect(css).toMatch(/\.s62-how-card > \* \{ min-width: 0; overflow-wrap: anywhere; \}/);
    expect(text(html)).not.toMatch(/HIPAA|doctor|diagnos|treat|legal|price|\$/i);
  });

  it("each See it opens its demo screen as a labelled dummy person, named by its card", () => {
    const html = sec();
    for (const [see, title] of [["setup", "Start a circle"], ["sharing", "Elder chooses who sees what"], ["ring", "Close the day together"]]) {
      expect(html).toContain(`<a class="s62-see" aria-describedby="how-${see} how-${see}-as" href="/app/see/${see}" data-discover="true">See it</a>`);
      expect(html).toContain(`id="how-${see}"`);
      expect(title.length).toBeGreaterThan(0);
    }
    expect(text(html)).toContain("Opens the setup checklist as the dummy Guardian.");
    expect(text(html)).toContain("Opens the sharing settings as the dummy Elder.");
    expect(text(html)).toContain("Opens the day ring as the dummy Guardian.");
    expect(read("src/App.tsx")).toContain('<Route path="/app/see/:screen" element={<SeeGate />} />');
  });
});

describe("CC-575: the promise under the headline", () => {
  it("is the one plain line, read right after the headline, and passes the reading-level check", () => {
    expect(PROMISE).toBe("The Elder decides who sees what. The family closes the day together.");
    expect(HOME).toContain(`full circle.</h1><p class="s62-promise">${PROMISE}</p>`);
    expect(readingCheck(PROMISE)).toBeNull();
    expect(readingGrade(PROMISE)).toBeLessThanOrEqual(6);
    expect(PROMISE).not.toMatch(/HIPAA|health|legal|price|free|\$/i);
    expect(read("src/pages/site/sprint62-site.css")).toMatch(/\.s62-promise \{[^}]*overflow-wrap: anywhere/);
  });
});

describe("CC-576: Demo data on every homepage picture", () => {
  it("draws every picture through DemoImage: a description ending (demo data) and a Demo data tag", () => {
    const pics = tags(HOME, /<(div|figure)[^>]*role="img"[^>]*>/g);
    // The ring, today's role view, the lock screen, the text sizes.
    expect(pics.length).toBeGreaterThanOrEqual(4);
    for (const p of pics) {
      expect(p, p).toContain('data-demo-image=""');
      expect(decode(p.match(/aria-label="([^"]*)"/)![1]).endsWith(` ${DEMO_ALT_END}`), p).toBe(true);
    }
    expect(tags(HOME, /<span class="s62-demo-tag" aria-hidden="true">Demo data<\/span>/g)).toHaveLength(pics.length);
    // No picture outside the wrapper: no <img>, and no other labelled picture.
    expect(HOME).not.toMatch(/<img\b/);
    expect(tags(HOME, /<svg[^>]*role="img"/g)).toEqual([]);
    expect(DEMO_TAG).toBe("Demo data");
  });

  it("fails a homepage picture drawn without the wrapper", () => {
    const src = read("src/pages/Landing.tsx");
    // The ring, the three role views, the lock screen and the text sizes are each a DemoImage, never a bare element.
    expect(src).not.toMatch(/<(figure|div) className="home-(ringfig|phone|lock|sizes)\b/);
    expect(src).not.toMatch(/role="img"/);
    expect(src.match(/<DemoImage /g)!.length).toBeGreaterThanOrEqual(6);
  });

  it("tags with dark ink on near-white, well above 4.5:1 on light glass", () => {
    const css = read("src/pages/site/sprint62-site.css");
    expect(css).toMatch(/\.s62-demo-img > \.s62-demo-tag \{[^}]*color: #1d1d1f; background: rgba\(255, 255, 255, 0\.95\)/);
    // #1d1d1f on #f2f2f2 (white at 95% over the palest glass) is about 15:1.
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    expect((lum("#f2f2f2") + 0.05) / (lum("#1d1d1f") + 0.05)).toBeGreaterThan(4.5);
  });
});

describe("CC-581: Watch 60 seconds", () => {
  it("is a button beside the hero's buttons, and the walkthrough downloads only after the tap", () => {
    const hero = block(HOME, '<section class="home-hero"');
    expect(hero).toContain(`aria-haspopup="dialog"`);
    expect(text(hero)).toContain(WATCH);
    const src = read("src/pages/site/Sprint62Site.tsx");
    expect(src).toContain('const Walkthrough = lazy(() => import("./Walkthrough"));');
    expect(src).toMatch(/\{host && createPortal\(\s*<Suspense/); // Sprint 67, CC-689: drawn above the page
    for (const f of ["src/pages/Landing.tsx", "src/pages/site/Sprint62Site.tsx", "src/components/Site.tsx"]) expect(read(f)).not.toMatch(/^import[^\n]*\.\/Walkthrough"/m);
  });

  it("is about 60 seconds of six captioned scenes, a Guardian's day on dummy profiles, never playing on its own", () => {
    expect(SCENES).toHaveLength(6);
    expect(SCENES.length * SCENE_MS).toBe(60_000);
    for (const sc of SCENES) {
      expect(sc.caption.length).toBeGreaterThan(20);
      expect(`${sc.caption} ${sc.alt}`).not.toMatch(/HIPAA|diagnos|price|\$/i);
    }
    const html = renderToStaticMarkup(createElement(HomeLangProvider, { initial: "en" }, createElement(Walkthrough, { onClose: () => undefined })));
    expect(html).toMatch(/role="dialog" aria-modal="true" aria-labelledby="s62-wt-h"/);
    expect(html).toContain('<h2 id="s62-wt-h" class="s62-wt-h">A Guardian&#x27;s day, in 60 seconds</h2>');
    expect(html).toContain("No sound. Every person is a dummy profile.");
    expect(html).toContain(`<p class="s62-wt-cap" aria-live="polite">${SCENES[0].caption.replace(/'/g, "&#x27;")}</p>`);
    expect(html).toMatch(/<button type="button" class="hbtn dark s62-wt-play">[^]*Play<\/button>/);
    expect(html).toMatch(/<button type="button" class="s62-wt-close">[^]*Close<\/button>/);
    expect(html).toContain('data-demo-image=""');
    expect(html).toContain("Scene 1 of 6");
    expect(html).not.toMatch(/<audio|<video|autoplay/i);
    const src = read("src/pages/site/Walkthrough.tsx");
    expect(src).toContain('const [playing, setPlaying] = useState(false);');
    expect(src).toContain('if (e.key === "Escape") { e.preventDefault(); onClose(); return; }');
    expect(read("src/pages/site/Sprint62Site.tsx")).toContain("requestAnimationFrame(() => watch.current?.focus())");
  });
});

describe("CC-582: with motion reduced, a still picture and three captions", () => {
  afterEach(() => vi.unstubAllGlobals());
  const still = () => renderToStaticMarkup(createElement(HomeLangProvider, { initial: "en" }, createElement(WatchOrStill)));

  it("replaces the Watch button when the device asks for less motion", () => {
    vi.stubGlobal("window", { matchMedia: (q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} }) });
    const html = still();
    expect(html).not.toContain(WATCH);
    expect(html).toContain('data-testid="walkthrough-still"');
    expect(html).toContain('data-demo-image=""');
    expect(html).toContain('<span class="s62-demo-tag" aria-hidden="true">Demo data</span>');
    expect(tags(html, /<li>/g)).toHaveLength(3);
    expect(STILL_CAPTIONS).toHaveLength(3);
    expect(html).toMatch(/<ol class="s62-still-caps">/);
  });

  it("does the same when the in-app switch is Calm or Off", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "cc-motion" ? "off" : null), setItem() {} });
    expect(still()).toContain('data-testid="walkthrough-still"');
    vi.stubGlobal("localStorage", { getItem: () => "full", setItem() {} });
    expect(still()).toContain(WATCH);
    expect(read("src/components/sprint51.tsx")).toContain("rememberMotion(motion)");
  });
});

describe("CC-583: Why I built this", () => {
  it("sits in the section before the footer: 3 to 5 sentences, signed, with the case study link", () => {
    const html = block(HOME, '<section class="home-sec s62-why"');
    const after = HOME.slice(HOME.indexOf('<section class="home-sec s62-why"') + html.length);
    expect(after.trimStart().startsWith("</main><footer")).toBe(true);
    const sentences = WHY_NOTE.lines.join(" ").split(/(?<=\.)\s/);
    expect(sentences.length).toBeGreaterThanOrEqual(3);
    expect(sentences.length).toBeLessThanOrEqual(5);
    expect(text(html)).toContain("portfolio demo");
    expect(text(html)).toContain("dummy profile");
    expect(text(html)).toContain("the elder choosing who sees what");
    expect(html).toContain('<p class="s62-why-sign">Sumanth, Product Owner</p>');
    // Sprint 66: the link opens the case study on this site, not on another address.
    expect(WHY_NOTE.link.to).toBe("/case-study");
    expect(html).toMatch(/<a class="s62-why-link" href="\/case-study"[^>]*>Read the case study<\/a>/);
    expect(read("src/pages/site/sprint62-site.css")).toMatch(/\.s62-why-link \{[^}]*text-decoration: underline/);
    expect(text(html)).not.toMatch(/HIPAA|health|diagnos|legal|price|cost|\$|free/i);
    expect(read("src/pages/site/Sprint62Site.tsx")).toMatch(/DRAFT for the Product Owner to edit/);
  });
});

describe("CC-584: the Language switch", () => {
  it("is a real select named Language, with English and Español and the plain note that only the homepage is translated", () => {
    const html = block(HOME, '<div class="s62-lang"', "div");
    expect(html).toContain(`<label for="home-lang" class="s62-lang-k" lang="en">${LANGUAGE_LABEL}</label>`);
    expect(html).toMatch(/<select id="home-lang" class="s62-lang-pick" aria-describedby="home-lang-note">/);
    expect(html).toContain('<option value="en" lang="en" selected="">English</option><option value="es" lang="es">Español</option>');
    expect(html).toContain(`<span id="home-lang-note" class="s62-lang-note" lang="en">${ONLY_HOME}</span>`);
    expect(html).not.toContain("aria-label");
    // At the top of the homepage, beside Larger text, before the hero.
    expect(HOME.indexOf('class="s62-lang"')).toBeLessThan(HOME.indexOf('class="home-aa"'));
    expect(HOME.indexOf('class="s62-lang"')).toBeLessThan(HOME.indexOf('<main'));
  });

  it("remembers the pick in this browser only, sets the page language, and keeps the app English", () => {
    const src = read("src/pages/site/homeLang.tsx");
    expect(src).toContain('export const LANG_KEY = "cc-home-lang";');
    expect(src).toContain("localStorage.setItem(LANG_KEY, l)");
    expect(src).toContain("document.documentElement.lang = shown;");
    expect(src).toContain('return () => { document.documentElement.lang = "en"; };');
    expect(src).toContain('import("./homeEs")');
    // Nothing loads the Spanish copy up front.
    for (const f of ["src/pages/Landing.tsx", "src/pages/site/Sprint62Site.tsx", "src/components/Site.tsx", "src/App.tsx"]) expect(read(f)).not.toContain("homeEs");
    expect(read("src/App.tsx")).not.toContain("homeLang");
  });
});

describe("CC-585: the Spanish homepage", () => {
  it("names the roles Persona mayor, Cuidador, Tutor legal and Familiar, and sets the switch to Español", () => {
    const t = text(HOME_ES);
    for (const role of ["Persona mayor", "Cuidador", "Tutor legal", "Familiar"]) expect(t.toLowerCase()).toContain(role.toLowerCase());
    expect(ES.Elder).toBe("Persona mayor");
    expect(ES.Caregiver).toBe("Cuidador");
    expect(ES.Guardian).toBe("Tutor legal");
    expect(ES["Family member"]).toBe("Familiar");
    expect(HOME_ES).toContain('<option value="es" lang="es" selected="">Español</option>');
    expect(t).toContain("Solo la página de inicio está traducida.");
    expect(t).toContain("La persona mayor decide quién ve qué. La familia cierra el día unida.");
    expect(t).toContain("Probar la demo");
    expect(HOME_ES).toContain("(datos de demostración)");
  });

  // Sprint 66, CC-688: the Product Owner's 28 wording fixes, and the four that needed code.
  it("names the switch Idioma, the menu link Programa piloto and the release day in Spanish, and leaves English as it was", () => {
    expect(HOME_ES).toContain('<label for="home-lang" class="s62-lang-k" lang="es">Idioma</label>');
    const nav = block(HOME_ES, '<div class="lp-links"', "div");
    expect(nav).toContain(">Programa piloto</a>");
    expect(nav).not.toContain("Únase");
    expect(HOME_ES).toContain("Únase al programa piloto");
    expect(block(HOME, '<div class="lp-links"', "div")).toContain(">Join the pilot</a>");
    expect(HOME + HOME_ES).not.toContain("Pilot program");
    expect(HOME_ES).toContain("<b>Vitamina D3</b>");
    expect(HOME).toContain("<b>Vitamin D3</b>");
    const facts = { released: "2026-12-25", sprint: 66, checks: 3300, screens: 90 };
    const day = (lang?: "en" | "es") => factTemplates(facts, lang).find((l) => l.id === "built")!;
    expect(translate(day("es").line, ES, day("es").vars)).toBe("Última versión: 25 dic 2026, Sprint 66");
    expect(translate(day().line, null, day().vars)).toBe("Last release Dec 25, 2026, Sprint 66");
    expect(read("src/pages/site/Sprint51Site.tsx")).toContain("factTemplates(facts, shown)");
    // The shift note is "nota del turno" everywhere, and the recap comes at night.
    for (const [k, v] of Object.entries(ES)) if (/hand-off/i.test(k)) expect(v, k).not.toMatch(/\bentregas?\b/i);
  });

  it("translates every heading, line, button and picture description, apart from the lines kept in English on purpose", () => {
    const nodes = (html: string) => new Set((html.replace(/<(script|style)[^]*?<\/\1>/g, "").match(/>([^<]+)</g) ?? []).map((m) => decode(m.slice(1, -1)).trim()).filter((x) => /[A-Za-z]{3}/.test(x)));
    const labels = (html: string) => new Set((html.match(/aria-label="([^"]+)"/g) ?? []).map((m) => decode(m.slice(12, -1))));
    const en = new Set([...nodes(HOME), ...labels(HOME)]);
    const left = [...nodes(HOME_ES), ...labels(HOME_ES)].filter((x) => en.has(x));
    // Kept in English: names, times, and every money, HIPAA and product-disclaimer line (see the note in homeEs.ts).
    const KEPT = /^(Circle Care|SOS|Aa|English|Español|Vitaly Gariev|litoon dev|Centre for Ageing Better|Age Cymru|Anita Monteiro|Sumanth, Product Owner|Unsplash|.*\b(AM|PM)\b.*|\d.*%?)$|HIPAA|\$0|pilot|Pilot|Plans|Care teams|Family|price|launch|agencies|cost|Free|product concept|Unsplash License|Ask about the pilot|Everything in Family|Shift schedule, coverage gaps|Verified check-in at the door for every shift|Elder's home with SOS|Medicines, visits and the evening recap|Privacy Center and the access log|For one Elder and everyone who helps|For home care agencies/;
    const notKept = left.filter((x) => !KEPT.test(x));
    expect(notKept).toEqual([]);
  });

  it("falls back to English for any line with no draft, never an empty one", () => {
    expect(translate("A line with no Spanish draft", ES)).toBe("A line with no Spanish draft");
    expect(translate("Try the demo", { "Try the demo": "  " })).toBe("Try the demo");
    expect(translate("Question {n} of {total}", ES, { n: 2, total: 3 })).toBe("Pregunta 2 de 3");
    for (const [k, v] of Object.entries(ES)) {
      expect(v.trim(), k).not.toBe("");
      // Placeholders survive the translation.
      expect((v.match(/\{\w+\}/g) ?? []).sort(), k).toEqual((k.match(/\{\w+\}/g) ?? []).sort());
    }
  });

  it("claims nothing beyond the English page: no money, HIPAA, legal or medical-advice words", () => {
    for (const [k, v] of Object.entries(ES)) {
      expect(k, k).not.toMatch(/HIPAA|\$|price|cost|pay|free/i);
      expect(v, k).not.toMatch(/HIPAA|\$|precio|cuesta|gratis|gratuit|pagar|pago|garantiz|certific|cumplimiento|ley\b|leyes|diagn|tratamiento|recomend/i);
    }
  });

  it("lives in its own file, marked as a machine-drafted draft for the Product Owner's review", () => {
    const src = read("src/pages/site/homeEs.ts");
    expect(src.slice(0, 400)).toMatch(/DRAFT FOR THE PRODUCT OWNER'S REVIEW\. Machine-drafted Spanish/);
  });
});

describe("CC-586: keyboard and focus on the homepage", () => {
  it("keeps a visible focus ring, reading order, and the accessibility statement in the footer", () => {
    expect(read("src/styles.css")).toMatch(/:focus-visible \{ outline: 3px solid/);
    expect(read("src/pages/site/sprint62-site.css")).not.toMatch(/outline: (none|0)/);
    // Reading order: skip link, header, Language and Larger text, the hero, How it works, the views, the close, the note.
    const order = ['data-testid="skip-to-content"', '<nav class="lp-nav"', 'id="home-lang"', 'class="home-aa"', 'id="home-title"', 'class="s62-promise"', 'aria-haspopup="dialog"', 'id="how-title"', 'id="views-title"', 'id="close-title"', 'id="why-title"', '<footer'];
    const pos = order.map((o) => HOME.indexOf(o));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(block(HOME, '<footer class="lp-footer">', "footer")).toContain('href="/accessibility"');
    // No tabindex that would change the order, and nothing hidden from the keyboard but focusable.
    expect(HOME).not.toMatch(/tabindex="[1-9]/);
  });
});

/* ---------------- The app side ---------------- */

const newMed = (s: State) => { const m: Medication = { ...structuredClone(s.meds[0]), id: "med-new-demo", name: "Dummy medicine" }; s.meds.push(m); return m; };

describe("CC-577: the reminder card, right by the save", () => {
  it("asks once, with the alert style already picked, Yes and Not now", () => {
    const s = at("guardian");
    const m = newMed(s);
    const html = draw(s, createElement(ReminderAsk, { kind: "med", itemId: m.id, onDone: () => undefined }));
    expect(html).toContain('<h2 id="s62-rem-h-med" class="s62-rem-q">Want a reminder for this?</h2>');
    expect(text(html)).toMatch(/Calm alerts, (quiet from .+ to .+|quiet hours off)\. You can change these in your settings\./);
    expect(html).toContain(">Yes, remind me</button>");
    expect(html).toContain(">Not now</button>");
  });

  it("isn't there for someone who can't add it, once answered, or with the switch off", () => {
    const f = at("family");
    expect(draw(f, createElement(ReminderAsk, { kind: "med", itemId: newMed(f).id, onDone: () => undefined }))).toBe("");
    const g = at("guardian", (x) => { const m = newMed(x); m.reminderAsk = "declined"; });
    expect(draw(g, createElement(ReminderAsk, { kind: "med", itemId: "med-new-demo", onDone: () => undefined }))).toBe("");
    const o = at("guardian", (x) => { newMed(x); x.members.find((mm) => mm.id === GUARDIAN)!.askReminders = false; });
    expect(draw(o, createElement(ReminderAsk, { kind: "med", itemId: "med-new-demo", onDone: () => undefined }))).toBe("");
  });

  it("sits by the save on Medicines, the Help board and Visits, never at the top of a home", () => {
    const by = (f: string, head: RegExp) => {
      const src = read(f);
      const i = src.indexOf("<ReminderAsk ");
      expect(i, f).toBeGreaterThan(0);
      expect(head.test(src.slice(Math.max(0, i - 400), i)), f).toBe(true);
    };
    by("src/pages/guardian/Medications.tsx", /Add medicine<\/button>\s*<\/div>\s*$/);
    by("src/components/help.tsx", /New request<\/button>\}\s*<\/div>\s*$/);
    by("src/components/visits.tsx", /Plan a visit<\/button>\}\s*<\/div>\s*$/);
    for (const home of ["src/pages/caregiver/CaregiverToday.tsx", "src/pages/elder/ElderHome.tsx", "src/pages/guardian/GuardianHome.tsx"]) expect(read(home)).not.toContain("ReminderAsk");
  });
});

describe("CC-578: Ask about reminders in each person's own settings", () => {
  it("is a switch named by its words, on unless turned off, for Guardian, family and caregivers but not Elder", () => {
    const on = draw(at("guardian"), createElement(AskRemindersToggle));
    expect(on).toContain('<input type="checkbox" role="switch" aria-label="Ask about reminders" checked=""/>');
    expect(text(on)).toContain("After you add a medicine, a Help board task or a visit, we ask if you want a reminder.");
    const off = draw(at("family", (x) => { x.members.find((m) => m.id === FAMILY)!.askReminders = false; }), createElement(AskRemindersToggle));
    expect(off).toContain('<input type="checkbox" role="switch" aria-label="Ask about reminders"/>');
    expect(text(off)).toContain("New items save with no question. You can still set reminders by hand.");
    expect(draw(at("elder"), createElement(AskRemindersToggle))).toBe("");
    expect(text(draw(at("caregiver"), createElement(MySettingsPage)))).toContain("Ask about reminders");
    expect(read("src/pages/guardian/GuardianSettings.tsx")).toMatch(/<IncludeMeToggle \/>\s*\{\/\*[^\n]*\*\/\}\s*<AskRemindersToggle \/>/);
  });
});

describe("CC-579, CC-580: printing today's hand-off", () => {
  it("prints exactly what each person's screen shows, by Elder's sharing rules", () => {
    for (const p of ["guardian", "family", "caregiver"] as const) {
      for (const hide of [false, true]) {
        const s = at(p, (x) => { if (hide) x.settings.stopShared = { ...(x.settings.stopShared ?? {}), [idOf(p)]: ["appointments"] }; });
        const sheet = handoffSheet(s, idOf(p))!;
        const screen = text(draw(s, createElement(HandoffPrintPage), `/app/${p}/handoff-print`));
        const printed = text(draw(s, createElement(HandoffSheetView, { sheet })));
        // The printed sheet is the screen's sheet, line for line.
        expect(printed, `${p} ${hide}`).toBe(sheetLines(sheet).join(" "));
        expect(screen, `${p} ${hide}`).toContain(printed);
        if (hide) {
          const appt = s.appointments.find((a) => a.date === sheet.date && a.status === "scheduled");
          if (appt && p !== "guardian") expect(printed).not.toContain(appt.title);
          if (appt && p !== "guardian") expect(printed).toContain("Appointment, ");
        }
      }
    }
    expect(text(draw(at("caregiver", offShift), createElement(HandoffPrintPage)))).toContain(NOT_SHARED_TASKS);
    expect(text(draw(at("elder"), createElement(HandoffPrintPage)))).toContain("The hand-off isn't shared with you.");
  });

  it("has the date, Demo data and large text, and no menus or buttons on paper", () => {
    const s = at("guardian");
    const sheet = handoffSheet(s, GUARDIAN)!;
    const html = draw(s, createElement(HandoffSheetView, { sheet }));
    expect(html).toContain(`<p class="s62-sheet-date">${sheet.dateLabel}</p>`);
    expect(html).toContain('<p class="s62-sheet-tag">Demo data</p>');
    expect(html).not.toMatch(/<(button|nav|a|input|select)\b/);
    const page = draw(s, createElement(HandoffPrintPage));
    expect(page).toMatch(/<button type="button" class="btn ghost notes-back no-print">/);
    expect(page).toMatch(/<div class="no-print stack"[^>]*><button type="button" class="btn lg">[^]*Print<\/button>/);
    const css = read("src/components/sprint62.css");
    expect(css).toMatch(/@media print \{[^]*\.no-print, \.app-top[^]*\.side-nav[^]*\{ display: none !important; \}/);
    expect(css).toMatch(/@media print \{[^]*\.s62-sheet p, \.s62-sheet li \{ font-size: 14pt;/);
    expect(css).toMatch(/break-inside: avoid/);
    expect(read("src/components/sprint62.tsx")).toContain("actions.printedHandoff(); window.print?.();");
  });

  it("opens from the caregiver's Hand-off screen, Guardian's schedule and each person's menu", () => {
    expect(read("src/pages/caregiver/CaregiverHandoff.tsx").match(/<PrintHandoffLink \/>/g)).toHaveLength(2);
    expect(read("src/pages/guardian/Schedule.tsx")).toContain("<PrintHandoffLink />");
    expect(draw(at("caregiver"), createElement(PrintHandoffLink))).toContain('href="/app/caregiver/handoff-print"');
    expect(draw(at("elder"), createElement(PrintHandoffLink))).toBe("");
    for (const p of ["guardian", "family", "caregiver"] as const) {
      expect(S62_FOR[p]).toEqual(["handoff-print"]);
      expect(ROLE_ROUTES[p]).toContain("handoff-print");
    }
    expect(s62Items("family")).toEqual([expect.objectContaining({ to: "/app/family/handoff-print", label: "Print today's hand-off" })]);
    expect(Object.keys(GUARDIAN_TOOLS)).toContain("/app/guardian/handoff-print");
    expect(read("src/App.tsx").match(/<Route path="handoff-print" element=\{<HandoffPrintPage \/>\} \/>/g)).toHaveLength(3);
  });
});

describe("Sprint 62 wiring", () => {
  it("loads its styles with the app and runs its browser test after Sprint 61's", () => {
    expect(read("src/appStyles.ts")).toContain("./components/sprint62.css");
    expect(read("src/appStyles.ts")).toContain("./pages/site/sprint62-site.css");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("(sprint62.py)");
    expect(wf.indexOf("sprint62.py")).toBeGreaterThan(wf.indexOf("sprint61.py"));
    for (const css of ["src/components/sprint62.css", "src/pages/site/sprint62-site.css"]) {
      expect(read(css)).not.toMatch(/minmax\(\d/);
      expect(read(css)).not.toContain("pre-wrap");
    }
  });
});

/** One element's markup, from its opening tag to the matching close (no nesting of the same tag inside). */
function block(html: string, open: string, tag = "section") {
  const start = html.indexOf(open);
  expect(start, `${open} is on the page`).toBeGreaterThanOrEqual(0);
  // Count nested tags of the same name so a div inside a div is closed at the right place.
  const re = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return html.slice(start);
}
