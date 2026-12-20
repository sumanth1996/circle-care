// Sprint 53: the small pieces that live inside existing screens (the header, settings, Elder's home and the notes box).
// The new pages themselves are in sprint53.tsx, loaded on first use.
// CC-511, CC-512: a preferred name and how to say it. CC-435, CC-436: keyboard shortcuts and the ? sheet.
// CC-464: Elder's day clock switch. CC-466: a draft kept through a timeout sign-in. CC-470: the What's new badge.
// CC-519: the goal ring on Elder's home.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { BookOpen, CircleHelp, Keyboard, Smartphone, Sparkles, Target, X } from "lucide-react";
import { useStore } from "../data/store";
import { meId } from "../data/selectors";
import * as prefs from "../data/memberPrefs";
import * as goals from "../data/weeklyGoal";
import type { Persona } from "../data/types";
import { clearDrafts, draftKey, draftStore } from "../lib/drafts";
import { MotionIcon, Toggle, useToast } from "./ui";
import { HomeScreenSheet } from "./homeScreenSheet"; // Sprint 60, CC-569

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-511: preferred name, CC-435: shortcuts on or off, CC-464: Elder's day clock                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

export function PreferredNameSection({ large = false }: { large?: boolean }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = state.members.find((m) => m.id === meId(state.persona));
  const [name, setName] = useState(me?.preferredName ?? "");
  const [hint, setHint] = useState(me?.soundsLike ?? "");
  const [error, setError] = useState("");
  useEffect(() => { setName(me?.preferredName ?? ""); setHint(me?.soundsLike ?? ""); }, [me?.preferredName, me?.soundsLike]);
  if (!me) return null;
  const save = () => {
    const why = prefs.nameProblem(name, hint);
    if (why) { setError(why); return; }
    setError("");
    actions.setPreferredName(name, hint);
    toast(name.trim() ? "Name saved" : "Name cleared");
  };
  const clear = () => { setName(""); setHint(""); setError(""); actions.setPreferredName("", ""); toast("Name cleared"); };
  return (
    <section className={`panel stack pn-panel${large ? " pn-large" : ""}`} style={gap("10px")} aria-labelledby="pn-h">
      <div>
        <h2 id="pn-h" className="notes-h" style={{ margin: 0 }}>What the circle calls me</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>Your full name stays on your card. Everyone else sees this name in chat, tasks and greetings.</p>
      </div>
      <div className="field"><label htmlFor="pn-name">Name I go by</label><input id="pn-name" className="input" maxLength={prefs.NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Gran" autoComplete="off" /></div>
      <div className="field"><label htmlFor="pn-hint">How to say it (optional)</label><input id="pn-hint" className="input" maxLength={prefs.NAME_MAX} value={hint} onChange={(e) => setHint(e.target.value)} placeholder="For example: GRAN, rhymes with van" autoComplete="off" /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="row wrap" style={gap("8px")}>
        <button type="button" className="btn" onClick={save}>Save name</button>
        {(me.preferredName || me.soundsLike) && <button type="button" className="btn secondary" onClick={clear}>Clear</button>}
      </div>
    </section>
  );
}

export function ShortcutsSetting() {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  if (state.persona === "elder") return null;
  return (
    <section className="stack" style={gap("8px")} aria-labelledby="ks-h">
      <h2 id="ks-h" className="section-title">Keyboard shortcuts</h2>
      <div className="list">
        <label className="list-row" style={{ minHeight: 60 }}>
          <span className="grow">Use keyboard shortcuts<span className="list-sub" style={{ display: "block" }}>Press ? to see them. This setting follows you to every device.</span></span>
          <Toggle checked={prefs.shortcutsOn(state, me)} onChange={(v) => actions.setShortcuts(v)} label="Use keyboard shortcuts" />
        </label>
      </div>
    </section>
  );
}

export function DayClockSetting() {
  const { state, actions } = useStore();
  const toast = useToast();
  if (state.persona !== "elder") return null;
  return (
    <div className="list">
      <label className="list-row" style={{ minHeight: 72 }}>
        <span className="grow"><span style={{ fontWeight: 600, display: "block" }}>Show the day and time on my home</span><span className="muted" style={{ fontSize: "0.8em", display: "block" }}>Only you can change this.</span></span>
        <Toggle checked={prefs.dayClockOn(state)} onChange={(v) => { actions.setDayClock(v); toast("Saved"); }} label="Show the day and time on my home" />
      </label>
    </div>
  );
}

/** Everything Sprint 53 adds to a settings page. */
export function S53Settings({ large = false }: { large?: boolean }) {
  return (
    <>
      <PreferredNameSection large={large} />
      <DayClockSetting />
      <ShortcutsSetting />
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-466: drafts kept through a timeout sign-in                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

export { clearDrafts };

/**
 * CC-466: keep what's typed in this tab only (never sent anywhere until it's saved). When the form opens empty and a
 * kept draft is waiting, `waiting` holds it so the page can offer "Put my note back" or "Discard it".
 */
export function useDraft(formId: string, text: string) {
  const { state } = useStore();
  const me = meId(state.persona);
  const key = draftKey(me, formId);
  const [waiting, setWaiting] = useState<string | null>(() => draftStore()?.getItem(key) || null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const s = draftStore();
    if (!s) return;
    if (text.trim()) s.setItem(key, text); else if (!waiting) s.removeItem(key);
  }, [key, text, waiting]);
  const discard = useCallback(() => { draftStore()?.removeItem(key); setWaiting(null); }, [key]);
  const restored = useCallback(() => setWaiting(null), []);
  /** Call after the form is saved. */
  const saved = useCallback(() => { draftStore()?.removeItem(key); setWaiting(null); }, [key]);
  return { waiting: text ? null : waiting, discard, restored, saved };
}

export function DraftBanner({ draft, onRestore }: { draft: ReturnType<typeof useDraft>; onRestore: (text: string) => void }) {
  if (!draft.waiting) return null;
  const text = draft.waiting;
  return (
    <div className="draft-banner" role="status">
      <p style={{ margin: 0 }}><b>You were writing a note before you were signed out.</b> It stayed on this device only.</p>
      <div className="row wrap" style={gap("8px")}>
        <button type="button" className="btn sm" onClick={() => { onRestore(text); draft.restored(); }}>Put my note back</button>
        <button type="button" className="btn sm secondary" onClick={draft.discard}>Discard it</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-435, CC-436: keyboard shortcuts and the ? sheet                                                               */
/* ---------------------------------------------------------------------------------------------------------------- */

export interface Shortcut { id: "new" | "search" | "today" | "help"; keys: string[]; label: string }

/** One list feeds both the key handler and the sheet, so they can't drift apart. */
export const SHORTCUTS: readonly Shortcut[] = [
  { id: "new", keys: ["N"], label: "Write a new note" },
  { id: "search", keys: ["/"], label: "Search" },
  { id: "today", keys: ["G", "T"], label: "Go to Today" },
  { id: "help", keys: ["?"], label: "Show keyboard shortcuts" },
];

const HAS_NOTES: Persona[] = ["guardian", "caregiver"];
const HAS_SEARCH: Persona[] = ["guardian", "caregiver", "family"];

/** The shortcuts this persona can use. Elder's screens have none. */
export function shortcutsFor(p: Persona | null): Shortcut[] {
  if (!p || p === "elder") return [];
  return SHORTCUTS.filter((s) => (s.id === "new" ? HAS_NOTES.includes(p) : s.id === "search" ? HAS_SEARCH.includes(p) : true));
}

export const CHORD_MS = 1000;

/** True when the key press is meant for a field, so shortcuts stay out of the way. */
export function typingIn(el: EventTarget | null) {
  const e = el as HTMLElement | null;
  if (!e || typeof e.closest !== "function") return false;
  return !!e.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']");
}

function focusSoon(selector: string) {
  let tries = 0;
  const go = () => {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) { el.focus(); return; }
    if (++tries < 20) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
}

export function ShortcutsSheet({ list, onClose }: { list: Shortcut[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector<HTMLElement>("button")?.focus(); }, []);
  // Keep Tab inside the sheet; Escape closes it.
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab") return;
    const all = [...(box.current?.querySelectorAll<HTMLElement>("button, a[href]") ?? [])];
    if (!all.length) return;
    const first = all[0], last = all[all.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="sheet ks-sheet" role="dialog" aria-modal="true" aria-labelledby="ks-title" onKeyDown={onKey}>
        <div className="sheet-head">
          <h2 id="ks-title" className="t-md"><MotionIcon icon={Keyboard} size={20} /> Keyboard shortcuts</h2>
          <button type="button" className="btn plain sm" style={{ width: 34, padding: 0 }} onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <dl className="ks-list">
          {list.map((s) => (
            <div key={s.id} className="ks-row">
              <dt>{s.keys.map((k, i) => <span key={k}>{i > 0 && <span className="ks-then"> then </span>}<kbd>{k}</kbd></span>)}</dt>
              <dd>{s.label}</dd>
            </div>
          ))}
        </dl>
        <p className="tiny" style={{ margin: "12px 0 0" }}>Shortcuts don't work while you're typing in a box. Turn them off in Settings.</p>
      </div>
    </div>
  );
}

/** CC-435: the key handler for the signed-in app. Renders the ? sheet when it's open. */
export function ShortcutsLayer({ persona, open, setOpen }: { persona: Persona; open: boolean; setOpen: (v: boolean) => void }) {
  const { state } = useStore();
  const nav = useNavigate();
  const on = prefs.shortcutsOn(state, meId(persona));
  const list = shortcutsFor(persona);
  const pendingG = useRef(0);
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!on || !list.length) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || typingIn(e.target) || open) return;
      if (document.querySelector("[role=dialog][aria-modal=true]")) return;
      const k = e.key;
      const has = (id: Shortcut["id"]) => list.some((s) => s.id === id);
      if (k === "?" && has("help")) { e.preventDefault(); back.current = document.activeElement as HTMLElement | null; setOpen(true); return; }
      if (k === "/" && has("search")) { e.preventDefault(); nav(`/app/${persona}/search`); focusSoon("#cc-search"); return; }
      if ((k === "n" || k === "N") && !e.shiftKey && has("new")) { e.preventDefault(); nav(`/app/${persona}/notes`); focusSoon("#note"); return; }
      if (k === "g" || k === "G") { pendingG.current = Date.now(); return; }
      if ((k === "t" || k === "T") && Date.now() - pendingG.current <= CHORD_MS && has("today")) { e.preventDefault(); pendingG.current = 0; nav(`/app/${persona}`); return; }
      pendingG.current = 0;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, list, nav, persona, open, setOpen]);
  if (!open || !on) return null;
  return <ShortcutsSheet list={list} onClose={() => { setOpen(false); (back.current ?? document.querySelector<HTMLElement>(".help-btn"))?.focus(); }} />;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-470: the help menu with its "New" badge                                                                       */
/* ---------------------------------------------------------------------------------------------------------------- */

export function HelpMenu({ persona, openShortcuts }: { persona: Persona; openShortcuts: () => void }) {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false); // Sprint 60, CC-569
  const btn = useRef<HTMLButtonElement>(null);
  const isNew = prefs.hasNew(state, meId(persona));
  const keys = prefs.shortcutsOn(state, meId(persona)) && shortcutsFor(persona).length > 0;
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className="help-wrap">
      <button ref={btn} type="button" className="icon-btn help-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        aria-label={`Help${isNew ? ", something new to read" : ""}`}>
        <CircleHelp size={22} />
        {isNew && <span className="new-badge" aria-hidden="true">New</span>}
      </button>
      {open && (
        <div className="help-menu" role="menu" aria-label="Help">
          <button type="button" role="menuitem" className="help-item" onClick={() => { actions.markWhatsNewSeen(); setOpen(false); nav("/whats-new"); }}>
            <MotionIcon icon={Sparkles} size={18} /> <span className="grow">What's new</span>{isNew && <span className="new-badge inline">New</span>}
          </button>
          {keys && (
            <button type="button" role="menuitem" className="help-item" onClick={() => { setOpen(false); openShortcuts(); }}>
              <MotionIcon icon={Keyboard} size={18} /> <span className="grow">Keyboard shortcuts</span><kbd>?</kbd>
            </button>
          )}
          {/* Sprint 61, CC-490: plain meanings of care words, A to Z. */}
          <button type="button" role="menuitem" className="help-item" onClick={() => { setOpen(false); nav(`/app/${persona}/care-words`); }}>
            <MotionIcon icon={BookOpen} size={18} /> <span className="grow">Care words</span>
          </button>
          {/* Sprint 60, CC-569: step by step, for the phone in hand. */}
          <button type="button" role="menuitem" className="help-item" onClick={() => { setOpen(false); setSheet(true); }}>
            <MotionIcon icon={Smartphone} size={18} /> <span className="grow">Add to home screen</span>
          </button>
        </div>
      )}
      {sheet && <HomeScreenSheet onClose={() => { setSheet(false); btn.current?.focus(); }} />}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-519: the goal ring on Elder's home                                                                            */
/* ---------------------------------------------------------------------------------------------------------------- */

export function GoalRingCard() {
  const { state } = useStore();
  const g = goals.currentGoal(state);
  const toClose = goals.goalToClose(state);
  const cheers = g?.cheers.length ?? 0;
  return (
    <Link to="/app/elder/weekly-goal" className="goal-card">
      <span className={`goal-ring${g ? " on" : ""}`} aria-hidden="true"><MotionIcon icon={Target} size={26} /></span>
      <span className="grow">
        <span className="goal-kicker">{g ? "My goal this week" : toClose ? "Last week's goal is waiting" : "One small goal"}</span>
        <span className="goal-text">{g ? g.text : toClose ? "Mark it done or let it go" : "Set a goal for this week"}</span>
        {g && cheers > 0 && <span className="goal-cheers">{cheers === 1 ? "1 cheer" : `${cheers} cheers`} from your circle</span>}
      </span>
    </Link>
  );
}
