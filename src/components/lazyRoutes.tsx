import { Component, lazy, useEffect, type ComponentType, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Logo } from "./Logo";

/* Sprint 41, CC-327: pages load quickly on a slow phone.
   The website (Home, How it works, Features, Who it's for, Privacy, Join the pilot) is in the first download. Every
   screen under /app is its own download, fetched the first time it's needed, so a visit to the website never fetches
   them. Once someone opens /app, the rest of the app screens download quietly in the background, so moving around
   the app stays as quick as before and the installed app still opens screens offline (the service worker keeps
   whatever was fetched). Every stylesheet stays in the first download (src/appStyles.ts), so nothing looks different.

   In App.tsx, one line per app screen:
     const ElderHome = appPage(() => import("./pages/elder/ElderHome"));
   and for a named export:
     const ChatView = appPage(() => import("./components/chat").then((m) => ({ default: m.ChatView })));
   The <Route> lines stay as they were. */

const loaders: (() => Promise<unknown>)[] = [];

/** An app screen, downloaded the first time it's shown (or in the background once someone opens /app). */
export function appPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  loaders.push(load);
  return lazy(load);
}

let warmed = false;

/** Fetches every app screen that hasn't been fetched yet. A screen that fails here loads again when it's opened. */
export function warmAppScreens() {
  if (warmed) return;
  warmed = true;
  for (const load of loaders) load().catch(() => { /* offline, or a newer build is out: the screen tries again when opened */ });
}

/** How long after the first app screen shows the rest start downloading, so they don't slow that screen down. */
export const WARM_AFTER_MS = 1200;

/** Mounted once in App.tsx. Starts the background download the first time someone is on an /app page. */
export function AppScreensWarmer() {
  const { pathname } = useLocation();
  const inApp = /^\/app(\/|$)/.test(pathname);
  useEffect(() => {
    if (!inApp) return;
    const t = window.setTimeout(warmAppScreens, WARM_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [inApp]);
  return null;
}

/** Shown while a screen downloads. Most of the time it's gone before it fades in. */
export function RouteWait() {
  return (
    <div className="route-wait" role="status" aria-label="Opening the page">
      <Logo size={40} motion="loop" />
    </div>
  );
}

/** A screen whose download failed: the browser's words for it in Chrome, Firefox and Safari. */
export function isLoadError(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg);
}

/**
 * When a screen can't download (no connection, or the site was updated while the page was open), says so calmly
 * with a way to try again, instead of a blank page. Any other error is passed on unchanged, as before.
 */
export class ScreenLoadBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    if (!isLoadError(error)) throw error;
    return (
      <main className="route-wait route-failed">
        <Logo size={40} />
        <h1 className="t-sm">This page didn't open</h1>
        <p className="muted">Check your connection, then try again.</p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>Try again</button>
      </main>
    );
  }
}
