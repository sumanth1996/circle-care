// Sprint 47, CC-381: when one screen fails to draw, that screen alone shows a calm "This page didn't load" card with
// Reload and Go home. The header, the menu and (for Elder) SOS and Call stay where they are. What's kept is the route
// pattern, the time and the error's type name: never the message, the stack or anything on the page.

import { Component, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CloudOff, Home, Phone, RotateCw, Siren } from "lucide-react";
import { errorRecord, type ClientErrorRecord } from "../lib/clientErrors";
import { isLoadError } from "./lazyRoutes";
import type { Persona } from "../data/types";

export const ERROR_TITLE = "This page didn't load";
export const ERROR_TEXT = "Something on this page went wrong. The rest of Circle Care is working, and nothing you saved is lost.";
/** For tests: when sessionStorage holds this key with the current path, that screen throws once it draws. */
export const BREAK_KEY = "cc-break-screen";

/** Keep the record: on the server when there is one (the demo's static copy just drops it). */
export function sendErrorRecord(rec: ClientErrorRecord) {
  try {
    if (typeof fetch !== "function") return;
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "circle-care" },
      body: JSON.stringify(rec),
      credentials: "same-origin",
      keepalive: true,
    }).catch(() => {});
  } catch { /* never let the record itself break anything */ }
}

const homeOf = (p: Persona) => (p === "family" ? "/app/family" : `/app/${p}`);

/** The card itself. Reload draws this screen again; Go home goes to the role's home. */
export function ScreenErrorCard({ persona, onReload }: { persona: Persona; onReload: () => void }) {
  const nav = useNavigate();
  return (
    <div className="ce-screen" role="alert">
      <div className="ce-card">
        <span className="icon-tile" style={{ "--ic": "var(--blue)" } as CSSProperties} aria-hidden="true"><CloudOff size={26} /></span>
        <h1>{ERROR_TITLE}</h1>
        <p>{ERROR_TEXT}</p>
        <div className="ce-actions">
          <button type="button" className="btn" onClick={onReload}><RotateCw size={18} aria-hidden="true" /> Reload</button>
          <button type="button" className="btn secondary" onClick={() => { onReload(); nav(homeOf(persona)); }}><Home size={18} aria-hidden="true" /> Go home</button>
        </div>
        {persona === "elder" && (
          <div className="ce-actions">
            <Link className="btn danger" to="/app/elder/sos"><Siren size={18} aria-hidden="true" /> SOS</Link>
            <Link className="btn secondary" to="/app/elder/call"><Phone size={18} aria-hidden="true" /> Call</Link>
          </div>
        )}
      </div>
    </div>
  );
}

interface Props { persona: Persona; pathname: string; children: ReactNode }
interface State { error: unknown; path: string | null; round: number }

/** Wraps the screen in AppShell's main area. A different screen (a new path) starts fresh. */
export class ScreenErrorBoundary extends Component<Props, State> {
  state: State = { error: null, path: null, round: 0 };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (state.error !== null && state.path !== null && props.pathname !== state.path) return { error: null, path: null };
    return null;
  }

  componentDidCatch(error: unknown) {
    // A screen that failed to download keeps its own "didn't open" page (CC-327).
    if (isLoadError(error)) return;
    this.setState({ path: this.props.pathname });
    sendErrorRecord(errorRecord(this.props.pathname, error, new Date()));
  }

  reload = () => {
    try { sessionStorage.removeItem(BREAK_KEY); } catch { /* private mode */ }
    this.setState((s) => ({ error: null, path: null, round: s.round + 1 }));
  };

  render() {
    const { error, round } = this.state;
    if (error !== null) {
      if (isLoadError(error)) throw error;
      return <ScreenErrorCard persona={this.props.persona} onReload={this.reload} />;
    }
    return <div key={round} className="ce-host">{this.props.children}</div>;
  }
}

/** The test hook: throws while sessionStorage names this path. Harmless otherwise. */
function BreakProbe() {
  const { pathname } = useLocation();
  let broken = false;
  try { broken = sessionStorage.getItem(BREAK_KEY) === pathname; } catch { /* private mode */ }
  if (broken) throw new TypeError("Test break");
  return null;
}

/** AppShell's screen area: the boundary, keyed to the path, with the test probe inside. */
export function ScreenArea({ persona, children }: { persona: Persona; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <ScreenErrorBoundary persona={persona} pathname={pathname}>
      <BreakProbe />
      {children}
    </ScreenErrorBoundary>
  );
}

/** The last line of defense, around the whole app: the same calm card, with Reload reloading the page. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  componentDidCatch(error: unknown) {
    if (isLoadError(error)) return;
    const path = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") || "/" : "/";
    sendErrorRecord(errorRecord(path, error, new Date()));
  }
  render() {
    if (this.state.error === null) return this.props.children;
    if (isLoadError(this.state.error)) throw this.state.error;
    return (
      <main className="ce-screen" role="alert">
        <div className="ce-card">
          <h1>{ERROR_TITLE}</h1>
          <p>Something went wrong. Nothing you saved is lost.</p>
          <div className="ce-actions">
            <button type="button" className="btn" onClick={() => window.location.reload()}><RotateCw size={18} aria-hidden="true" /> Reload</button>
            <a className="btn secondary" href="#/app"><Home size={18} aria-hidden="true" /> Go home</a>
          </div>
        </div>
      </main>
    );
  }
}

