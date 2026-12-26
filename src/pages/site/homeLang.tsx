// Sprint 62, CC-584 and CC-585: English or Español on the public homepage. The English words are the keys: every line on
// the homepage goes through t(), which shows the Spanish draft when Español is picked and there is one, and the English
// line otherwise, so a line is never empty. The Spanish copy (homeEs.ts) downloads only once Español is picked, so the
// homepage's first download stays the same size. The pick is kept in this browser only. App screens stay English.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type HomeLang = "en" | "es";
export const LANG_KEY = "cc-home-lang";
export type Vars = Record<string, string | number>;

/** Puts {name} values into a line: "Question {n} of {total}". */
export const fill = (line: string, vars?: Vars) => (vars ? line.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : line);

/** The line to show: the Spanish draft when there is one, else the English line. Never empty. */
export function translate(en: string, map: Readonly<Record<string, string>> | null, vars?: Vars) {
  const es = map?.[en];
  return fill(es && es.trim() ? es : en, vars);
}

interface LangCtx { lang: HomeLang; shown: HomeLang; t: (en: string, vars?: Vars) => string; setLang: (l: HomeLang) => void }

const English: LangCtx = { lang: "en", shown: "en", t: (en, vars) => fill(en, vars), setLang: () => undefined };
const Ctx = createContext<LangCtx>(English);

/** The words for the page. Outside the homepage (every other website page) it is always English. */
export const useT = () => useContext(Ctx).t;
export const useHomeLang = () => useContext(Ctx);

function storedLang(): HomeLang {
  try { return localStorage.getItem(LANG_KEY) === "es" ? "es" : "en"; } catch { return "en"; }
}

/**
 * Wraps the homepage. `es` is for tests and the first paint after a reload: the map to use right away. In the browser
 * the map downloads with import() the first time Español is picked.
 */
export function HomeLangProvider({ children, initial, es: given }: { children: ReactNode; initial?: HomeLang; es?: Readonly<Record<string, string>> }) {
  const [lang, setLangState] = useState<HomeLang>(initial ?? "en");
  const [es, setEs] = useState<Readonly<Record<string, string>> | null>(given ?? null);
  // The pick remembered in this browser, read once the page is open.
  useEffect(() => { if (initial === undefined) setLangState(storedLang()); }, [initial]);
  useEffect(() => {
    if (lang !== "es" || es) return;
    let live = true;
    import("./homeEs").then((m) => { if (live) setEs(m.ES); }, () => { /* offline: the page stays English */ });
    return () => { live = false; };
  }, [lang, es]);
  const shown: HomeLang = lang === "es" && es ? "es" : "en";
  // The page's language follows what is shown, and goes back to English when the homepage closes (the app is English).
  useEffect(() => {
    document.documentElement.lang = shown;
    return () => { document.documentElement.lang = "en"; };
  }, [shown]);
  const setLang = useCallback((l: HomeLang) => {
    setLangState(l);
    try { localStorage.setItem(LANG_KEY, l); } catch { /* not remembered, still shown */ }
  }, []);
  const value = useMemo<LangCtx>(() => ({ lang, shown, setLang, t: (en, vars) => translate(en, shown === "es" ? es : null, vars) }), [lang, shown, es, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const LANGUAGE_LABEL = "Language";
export const ONLY_HOME = "Only the homepage is translated.";

/** CC-584: the switch. A real select named "Language" ("Idioma" once the page is in Spanish), reached with Tab; the screen reader says the current pick. */
export function LanguageSwitch() {
  const { lang, setLang, t, shown } = useHomeLang();
  const [said, setSaid] = useState("");
  return (
    <div className="s62-lang">
      <label htmlFor="home-lang" className="s62-lang-k" lang={shown}>{t(LANGUAGE_LABEL)}</label>
      <select id="home-lang" className="s62-lang-pick" value={lang} aria-describedby="home-lang-note"
        onChange={(e) => { const l = e.target.value === "es" ? "es" : "en"; setLang(l); setSaid(l === "es" ? "Español. Solo la página de inicio está traducida." : "English."); }}>
        <option value="en" lang="en">English</option>
        <option value="es" lang="es">Español</option>
      </select>
      <span id="home-lang-note" className="s62-lang-note" lang={shown}>{t(ONLY_HOME)}</span>
      <span className="sr-only" role="status" lang={lang}>{said}</span>
    </div>
  );
}
