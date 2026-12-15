import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
// Sprint 46, CC-339: dark mode, generated from the stylesheets by scripts/build-dark-css.mjs. It loads last.
import "./dark.css";
import { hashFromPath } from "./lib/hashFromPath";

// Sprint 50, CC-467: the app's pages live after the #. A typed address like /features or /no-such-page reaches this
// file with the page in the path instead (the server answers 404 for one it doesn't know). Move the path behind the #
// without reloading, so the right page, or the friendly not-found page, shows instead of the home page.
const moved = hashFromPath(location.pathname, location.search, location.hash);
if (moved) history.replaceState(null, "", moved);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Installable app: register the service worker in production builds.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
