"""Sprint 41 Platform: browser tests for CC-326 (a link that doesn't exist) and CC-327 (pages load quickly on a slow phone).

Runs against the production build, like e2e.py (no server needed):
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint41_platform.py

Everyone here is a fictional demo profile.

CC-326, at 390px and 1280px: a public link that doesn't exist (#/no-such-page) and one under the app
(#/app/guardian/no-such-screen, signed in as Guardian) open the "We can't find that page" page in the website's header
and footer, with focus on its heading, Back to my circle first inside the app, then Home and Sign in, each at least
44px tall. The address stays as typed, nothing is sent to the server, the buttons and the website's links still go
where they should, and axe finds nothing (WCAG 2.1 A and AA).

CC-327: the website's pages download only the first download (the script index.html loads and what it imports), never
an /app screen; a deep link straight to an app screen opens it, and the rest of the app follows in the background. On
a slow phone connection (Lighthouse's slow 4G: 150 ms round trip, 1.6 Mbps down, 750 Kbps up) at 390px, Home's heading
and its Join the pilot button show within 3 seconds. That check serves dist/ itself, gzipped as a real host serves it,
when the build is on disk (vite preview may send files uncompressed), and leaves out the fonts and photos from other
sites, so a slow third party can't fail it. It prints the time and what was downloaded.

Exits with 1 if any scenario fails or a page throws, so CI can gate on it.
"""
import datetime
import gzip
import http.server
import os
import re
import sys
import threading
import urllib.request

from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get("E2E_BASE", "http://127.0.0.1:4173")
B = BASE + "/#"
DIST = os.path.normpath(os.path.join(HERE, "..", "..", "dist"))
AXE = os.path.join(HERE, "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
# A Wednesday at 4:30 PM in New York, like e2e.py, so the run doesn't depend on when it happens.
T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
WIDTHS = [(390, 844), (1280, 800)]

TITLE = "We can't find that page"
NOTICE = "Everyone shown is a fictional demo profile."
SITE = ["/", "/how-it-works", "/features", "/who-its-for", "/privacy", "/pilot"]
# Lighthouse's slow 4G (the throttling its mobile runs use): 150 ms round trip, 1.6 Mbps down, 750 Kbps up.
SLOW_4G = {"offline": False, "latency": 150, "downloadThroughput": 1.6 * 1024 * 1024 / 8, "uploadThroughput": 750 * 1024 / 8}
FAST_LIMIT_MS = 3000
THIRD_PARTY = ["*fonts.googleapis.com*", "*fonts.gstatic.com*", "*images.unsplash.com*"]

errs = []
results = []


def why(e):
    # The first line of a failed expect says only "expected to be visible"; add the locator it waited for.
    lines = [l.strip() for l in str(e).splitlines() if l.strip()]
    wait = next((l for l in lines if l.startswith("- waiting for") or l.startswith("waiting for")), "")
    return (lines[0][:300] if lines else repr(e)) + (f" ({wait[:200]})" if wait else "")


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s41-platform-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {why(e)}"); print(results[-1], flush=True)


# ---------- What the first download is, read from the build the way a browser reads it ----------

STATIC_IMPORT = re.compile(r"""(?:^|[^\w$.])(?:import|export)\s*(?:[\w$*{},\s]*?\bfrom\s*)?["'](\.{1,2}/[^"']+?\.js)["']""")
# A built chunk can name the screens it loads later in more than one way: import("./X.js"), or Vite's preload list
# (__vite__mapDeps), which names them from the site root as "assets/X.js". Any quoted script path counts, as long as
# it's a file in dist/assets.
CHUNK_NAME = re.compile(r"""["'`]((?:\.{1,2}/|/)?(?:[\w.-]+/)*[\w.-]+\.js)["'`]""")


HOME_EXTRAS = ("Walkthrough-", "homeEs-")  # homepage-only chunks loaded on demand (Sprint 62)


def fetch(base, path):
    with urllib.request.urlopen(f"{base}/{path.lstrip('/')}", timeout=20) as r:
        return r.read().decode("utf-8", "replace")


def join(file, dep):
    parts = os.path.dirname(file).split("/") if "/" in file else []
    for seg in dep.split("/"):
        if seg == "..":
            parts = parts[:-1]
        elif seg not in (".", ""):
            parts.append(seg)
    return "/".join(parts)


def first_download(base):
    """The scripts index.html loads or preloads and everything they import before running (as scripts/check-bundle-size.mjs
    counts them), and the app screens they can load later with import()."""
    html = fetch(base, "/")
    queue = re.findall(r'<script\b[^>]*\bsrc="([^"]+\.js)"', html)
    queue += [m for tag in re.findall(r'<link\b[^>]*\brel="modulepreload"[^>]*>', html) for m in re.findall(r'\bhref="([^"]+\.js)"', tag)]
    queue = [q.lstrip("/") for q in queue if not re.match(r"^(https?:)?//", q)]
    first, later = [], set()
    while queue:
        f = queue.pop(0)
        if f in first:
            continue
        first.append(f)
        code = fetch(base, f)
        queue += [join(f, d) for d in STATIC_IMPORT.findall(code)]
        for d in CHUNK_NAME.findall(code):
            path = join(f, d) if d.startswith(".") else d.lstrip("/")
            if path.startswith("assets/") and os.path.isfile(os.path.join(DIST, path)):
                later.add(path)
    return set(first), later - set(first)


def path_of(url):
    m = re.match(r"^https?://[^/]+/([^?#]*)", url)
    return m.group(1) if m else url


# ---------- dist/ served gzipped, for the slow-phone timing ----------

class GzipDist(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *a, **k):
        super().__init__(*a, directory=DIST, **k)

    def log_message(self, *a):
        pass

    def do_GET(self):
        path = self.translate_path(self.path.split("?")[0].split("#")[0])
        if os.path.isdir(path):
            path = os.path.join(path, "index.html")
        if not os.path.isfile(path):
            self.send_error(404); return
        body = open(path, "rb").read()
        zipped = "gzip" in (self.headers.get("Accept-Encoding") or "")
        if zipped:
            body = gzip.compress(body, 6)
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(path))
        if zipped:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def serve_dist():
    """dist/ on a port of its own, gzipped. None when there's no build on disk (E2E_BASE then serves the timing too)."""
    if not os.path.isfile(os.path.join(DIST, "index.html")):
        return None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), GzipDist)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


# Records when Home's heading and its Join the pilot button are first on screen, from the start of the page load.
SHOWN = """(() => {
  const ok = (el) => !!el && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && el.getBoundingClientRect().width > 0;
  const tick = () => {
    const h = document.getElementById('home-title');
    const j = [...document.querySelectorAll('.home-close a')].find((a) => a.textContent.trim() === 'Join the pilot');
    if (ok(h) && ok(j)) { window.__s41Shown = performance.now(); return; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();"""

SCRIPTS_DOWNLOADED = """() => performance.getEntriesByType('resource')
  .filter((e) => /\\.js(\\?|$)/.test(e.name))
  .map((e) => ({ name: e.name, transfer: e.transferSize, body: e.encodedBodySize }))"""


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    # bypass_csp only so axe can be injected, as a11y.py does. The service worker is kept out so every file is
    # really downloaded (it would otherwise answer from its cache on a second visit).
    opts = dict(timezone_id="America/New_York", locale="en-US", bypass_csp=True, service_workers="block")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, **opts)
    pg = ctx.new_page()
    pg.clock.set_system_time(T0)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
    requests = []
    pg.on("request", lambda r: requests.append((r.method, r.url)))

    def size(w, h):
        pg.set_viewport_size({"width": w, "height": h})

    def go(path, wait="footer.lp-footer"):
        pg.goto("about:blank")
        pg.goto(B + path)
        pg.locator(wait).first.wait_for(timeout=15000)

    def axe(label):
        pg.wait_for_timeout(400)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def sign_in(q, who):
        """Signs in the way a11y.py does."""
        q.goto(B + f"/app/sign-in/{who}"); q.get_by_role("button", name="Continue").click()
        q.get_by_label("6-digit code").fill("482913"); q.get_by_role("button", name="Sign in").click(); q.wait_for_timeout(800)
        d = q.get_by_role("dialog", name="Getting started")
        if d.count(): d.get_by_role("button", name="Skip").click()

    def no_cache(q):
        """Every file really downloads (and shows as a request), even one this browser fetched before."""
        cdp = q.context.new_cdp_session(q)
        cdp.send("Network.enable")
        cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
        return cdp

    def settled(q):
        """Waits until the store has loaded and no screen is still downloading."""
        q.wait_for_function("""() => { const r = document.getElementById('root');
          return !!r && !r.querySelector('.boot, .route-wait') && r.innerText.trim().length > 40; }""", timeout=15000)

    def nf_buttons():
        area = pg.locator(".nf-actions")
        return [(a.inner_text().strip(), a.get_attribute("href")) for a in area.get_by_role("link").all()]

    # ---------- CC-326 ----------

    def unknown_public(w, h):
        def run():
            size(w, h); go("/no-such-page", ".nf")
            assert pg.url.endswith("#/no-such-page"), f"the address changed to {pg.url}; it should stay as typed"
            heading = pg.get_by_role("heading", level=1)
            expect(heading).to_have_text(TITLE)
            expect(pg.locator("#nf-title")).to_be_focused()
            buttons = nf_buttons()
            assert [t for t, _ in buttons] == ["Go home", "Sign in"], f"buttons: {buttons}"
            assert buttons[0][1] == "#/", f"Home goes to {buttons[0][1]}"
            assert buttons[1][1] in ("#/app/login", "#/app"), f"Sign in goes to {buttons[1][1]}"
            # Tab from the heading reaches the page's own buttons first, in order.
            pg.keyboard.press("Tab")
            expect(pg.locator(".nf-actions a").first).to_be_focused()
            pg.keyboard.press("Tab")
            expect(pg.locator(".nf-actions a").nth(1)).to_be_focused()
            # The website's header and footer, with its fine print once.
            expect(pg.get_by_role("navigation", name="Main")).to_be_visible()
            expect(pg.get_by_role("contentinfo")).to_be_attached()
            assert pg.locator("body").inner_text().count(NOTICE) == 1, "the demo-profile line should show once, in the footer"
            sizes(w)
            no_sideways_scroll(f"/no-such-page at {w}px")
            axe(f"/no-such-page ({w}px)")
        return run

    def unknown_in_app(w, h):
        def run():
            size(w, h); go("/app/guardian/no-such-screen", ".nf")
            assert pg.url.endswith("#/app/guardian/no-such-screen"), f"the address changed to {pg.url}"
            expect(pg.get_by_role("heading", level=1)).to_have_text(TITLE)
            expect(pg.locator("#nf-title")).to_be_focused()
            labels = [t for t, _ in nf_buttons()]
            assert labels == ["Back to my circle", "Go home", "Sign in"], f"buttons: {nf_buttons()}"
            assert nf_buttons()[0][1] == "#/app/guardian", f"Back to my circle goes to {nf_buttons()[0][1]}"
            expect(pg.get_by_role("navigation", name="Main")).to_be_visible()
            sizes(w)
            no_sideways_scroll(f"/app/guardian/no-such-screen at {w}px")
            axe(f"/app/guardian/no-such-screen ({w}px)")
            # Back to my circle opens Guardian's home.
            pg.locator(".nf-actions").get_by_role("link", name="Back to my circle").click()
            pg.wait_for_url(re.compile(r"#/app/guardian$"), timeout=10000)
            expect(pg.locator(".nf")).to_have_count(0)
            # The circle the link names, even when someone else is signed in.
            go("/app/elder/nope", ".nf")
            assert nf_buttons()[0] == ("Back to my circle", "#/app/elder"), f"buttons: {nf_buttons()}"
        return run

    def sizes(w):
        """Buttons at least 44px tall and wide; the heading at the shared Large title size."""
        for a in pg.locator(".nf-actions a").all():
            box = a.bounding_box()
            assert box["height"] >= 43.5 and box["width"] >= 43.5, f"{a.inner_text()} is {box['width']:.0f}x{box['height']:.0f}px; it should be at least 44px"
        px = float(pg.locator("#nf-title").evaluate("el => parseFloat(getComputedStyle(el).fontSize)"))
        want = 40 if w < 700 else 64
        assert abs(px - want) < 0.6, f"the heading is {px}px at {w}px; the Large title size is {want}px"

    def no_sideways_scroll(where):
        over = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert over <= 1, f"{where} scrolls sideways by {over}px"

    def records_nothing():
        size(390, 844); go("/", "#home-title")
        pg.wait_for_timeout(500)
        before = len(requests)
        pg.evaluate("location.hash = '#/still-no-such-page'")
        expect(pg.get_by_role("heading", level=1)).to_have_text(TITLE)
        expect(pg.locator("#nf-title")).to_be_focused()
        pg.wait_for_timeout(1200)
        sent = [(m, u) for m, u in requests[before:] if m != "GET" or "/api/" in u or "/vault/" in u]
        assert not sent, f"opening a link that doesn't exist sent {sent}"

    def known_links_still_work():
        size(1280, 800); go("/no-such-page", ".nf")
        pg.locator(".nf-actions").get_by_role("link", name="Go home").click()
        pg.wait_for_url(re.compile(r"#/$"), timeout=10000)
        expect(pg.locator("#home-title")).to_be_visible()
        for path in SITE[1:]:
            go(path)
            expect(pg.locator(".nf")).to_have_count(0)
            expect(pg.get_by_role("heading", level=1).first).to_be_visible()
        # App screens, and a screen with an id in its address.
        for path in ["/app", "/app/caregiver", "/app/guardian/tasks/t-bath", "/app/guardian/tools", "/app/guardian/meds", "/app/guardian"]:
            pg.goto("about:blank"); pg.goto(B + path)
            settled(pg)
            expect(pg.locator(".nf")).to_have_count(0)
            assert pg.url.endswith("#" + path), f"{path} moved to {pg.url}"
        # A redirect: /app/sos opens the SOS page of whoever is using the app (Guardian, just above).
        pg.goto("about:blank"); pg.goto(B + "/app/sos"); settled(pg)
        assert re.search(r"#/app/guardian/sos$", pg.url), f"/app/sos opened {pg.url}"
        expect(pg.locator(".nf")).to_have_count(0)

    # ---------- CC-327 ----------

    try:
        first, later = first_download(BASE)
    except Exception as e:
        first, later = set(), set()
        print(f"Couldn't read the first download from {BASE}: {e}", flush=True)
    print(f"First download: {len(first)} script(s); {len(later)} app screen(s) load later with import()", flush=True)

    def public_pages_skip_the_app():
        assert first, "couldn't read the first download from index.html"
        assert len(later) >= 20, f"only {len(later)} screens load with import(); the app screens should download separately"
        # A visitor who has never opened the app, in a browser of their own with nothing cached.
        c = b.new_context(viewport={"width": 390, "height": 844}, **opts)
        q = c.new_page(); q.clock.set_system_time(T0); no_cache(q)
        seen = []
        q.on("request", lambda r: seen.append(r.url))
        try:
            for w, h in WIDTHS:
                q.set_viewport_size({"width": w, "height": h})
                for path in SITE + ["/no-such-page"]:
                    start = len(seen)
                    q.goto("about:blank"); q.goto(B + path)
                    q.locator("footer.lp-footer").wait_for(timeout=15000)
                    q.wait_for_timeout(1500)  # long enough for anything fetched in the background to show
                    scripts = {path_of(u) for u in seen[start:] if path_of(u).endswith(".js")}
                    assert scripts, f"no scripts seen on {path}; the check isn't watching downloads"
                    extra = sorted(scripts - first)
                    assert not extra, f"{path} at {w}px downloaded app code: {extra[:8]}"
        finally:
            c.close()

    def deep_link_then_the_rest():
        # Signed in, a link straight to a screen in a new tab: the screen opens where the link points.
        c = b.new_context(viewport={"width": 390, "height": 844}, **opts)
        q = c.new_page(); q.clock.set_system_time(T0)
        try:
            sign_in(q, "guardian")
            q.close()
            q = c.new_page(); q.clock.set_system_time(T0); no_cache(q)
            seen = []
            q.on("request", lambda r: seen.append(r.url))
            q.goto(B + "/app/guardian/meds")
            expect(q.get_by_role("heading", level=1, name="Medicines & routines")).to_be_visible(timeout=15000)
            assert q.url.endswith("#/app/guardian/meds"), f"the deep link moved to {q.url}"
            scripts = {path_of(u) for u in seen if path_of(u).endswith(".js")}
            assert scripts - first, "an app screen opened without downloading its own code (check App.tsx uses appPage)"
            # The rest of the app downloads in the background, so screens open quickly, and offline later.
            # Sprint 62: the walkthrough player and the Spanish homepage copy are homepage extras that load only when a
            # visitor taps Watch or picks Espanol. They are not app screens, so the app doesn't fetch them ahead.
            screens = {p for p in later if not os.path.basename(p).startswith(HOME_EXTRAS)}
            missing = screens
            for _ in range(48):
                q.wait_for_timeout(250)
                missing = screens - {path_of(u) for u in seen}
                if not missing:
                    break
            assert not missing, f"{len(missing)} app screen(s) weren't fetched in the background: {sorted(missing)[:6]}"
            # Signed out, the same link opens the sign-in page, as before.
            c2 = b.new_context(viewport={"width": 390, "height": 844}, **opts)
            q2 = c2.new_page(); q2.clock.set_system_time(T0)
            q2.goto(B + "/app/guardian/meds")
            q2.wait_for_url(re.compile(r"#/app/sign-in/guardian$"), timeout=15000)
            c2.close()
        finally:
            c.close()

    def fast_on_slow_4g():
        srv = serve_dist()
        base = f"http://127.0.0.1:{srv.server_address[1]}" if srv else BASE
        try:
            c = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, **opts)
            q = c.new_page()
            q.add_init_script(SHOWN)
            cdp = c.new_cdp_session(q)
            cdp.send("Network.enable")
            cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
            cdp.send("Network.setBlockedURLs", {"urls": THIRD_PARTY})
            cdp.send("Network.emulateNetworkConditions", SLOW_4G)
            seen = []
            q.on("request", lambda r: seen.append(r.url))
            q.goto(base + "/#/", wait_until="commit")
            q.wait_for_function("window.__s41Shown !== undefined", timeout=20000, polling=100)
            shown = q.evaluate("window.__s41Shown")
            scripts = q.evaluate(SCRIPTS_DOWNLOADED)
            got = {path_of(s["name"]) for s in scripts}
            kb = sum(s["transfer"] or s["body"] for s in scripts) / 1024
            print(f"      slow 4G at 390px: heading and Join the pilot showed after {shown:.0f} ms; "
                  f"{len(scripts)} script(s), {kb:.0f} KB transferred ({'dist/ gzipped' if srv else base})", flush=True)
            extra = sorted(got - first)
            assert not extra, f"Home downloaded app code: {extra[:8]}"
            assert shown <= FAST_LIMIT_MS, f"Home's heading and Join the pilot showed after {shown:.0f} ms on slow 4G; the limit is {FAST_LIMIT_MS} ms"
            c.close()
        finally:
            if srv:
                srv.shutdown()

    # Guardian signed in for the app links; the public pages look the same signed in or out.
    sign_in(pg, "guardian")
    sign_in(pg, "caregiver")
    sign_in(pg, "guardian")
    for w, h in WIDTHS:
        step(f"CC-326 a public link that doesn't exist opens the friendly page ({w}px)", unknown_public(w, h))
        step(f"CC-326 inside the app, Back to my circle comes first ({w}px)", unknown_in_app(w, h))
    step("CC-326 opening a link that doesn't exist sends nothing to the server", records_nothing)
    step("CC-326 Home, the website's pages and the app's links still open as before", known_links_still_work)
    step("CC-327 the website's pages never download an /app screen", public_pages_skip_the_app)
    step("CC-327 a deep link opens its screen, and the rest of the app follows in the background", deep_link_then_the_rest)
    step(f"CC-327 on slow 4G, Home's heading and Join the pilot show within {FAST_LIMIT_MS / 1000:g}s (390px)", fast_on_slow_4g)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
