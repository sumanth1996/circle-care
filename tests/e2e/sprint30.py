"""Sprint 30 "Easier for Elder": browser tests for CC-272 to CC-277.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint30.py

Everyone here is a fictional demo profile. Elder hides a tile on "My home" and hears "Saved. Your home now shows 10
tiles." (speech is recorded by a stand-in, so nothing is played). Guardian suggests a layout from settings; Elder's home
asks her, nothing changes until she says yes, and Guardian is told. A form Elder sends empty says what went wrong and
what to do. Then every Elder screen is checked at 320 px wide and at 200% zoom (no sideways scrolling, nothing cut
off), for tap targets of at least 44 by 44 px (exceptions, with reasons, live in tap-target-exceptions.json), and for
keyboard reach with a visible focus ring. Last, the six tasks of the unassisted task test (CC-277) are walked in the
real app and their taps counted against src/lib/unassistedTest.ts. Each new screen gets an axe pass.

Exits with 1 if any scenario fails or the page throws, so CI can gate on it. The per-screen results are written to
tests/e2e/out/s30-elder-checks.txt.
"""
import datetime
import json
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
AXE = os.path.join(HERE, "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
PT = datetime.timezone(datetime.timedelta(hours=-8))
# Wednesday Jan 13 2027, 8:15 AM Pacific: the 8:00 medicines are due and Caregiver is here until 2.
WEDNESDAY = datetime.datetime(2027, 1, 13, 8, 15, tzinfo=PT)
ALL_TILES = 11

# CC-273, CC-275, CC-276: every screen Elder can open. Screens whose address carries an id are opened by link below.
ELDER_SCREENS = ["/app/elder", "/app/elder/next", "/app/elder/sos", "/app/elder/call", "/app/elder/privacy", "/app/elder/settings",
                 "/app/elder/my-home", "/app/elder/decisions", "/app/elder/card", "/app/elder/chat", "/app/elder/help", "/app/elder/ask",
                 "/app/elder/scam", "/app/elder/questions", "/app/elder/calls", "/app/elder/about-me", "/app/elder/family-decisions",
                 "/app/elder/care-check", "/app/elder/change-notes"]
EXCEPTIONS = json.load(open(os.path.join(HERE, "tap-target-exceptions.json")))["exceptions"]

# CC-277: the tap paths, read from the model so the test and the results page can't drift apart.
SRC = open(os.path.join(HERE, "..", "..", "src", "lib", "unassistedTest.ts")).read()
PATHS = {m.group(1): len(re.findall(r'"[^"]*"', m.group(2))) for m in re.finditer(r'\{ id: "(\w+)", name: "[^"]*", path: \[([^\]]*)\]', SRC)}

SPEECH = """
window.__said = [];
window.SpeechSynthesisUtterance = function (text) { this.text = text; };
const synth = { speak: (u) => window.__said.push(u.text), cancel: () => {}, pause: () => {}, resume: () => {}, getVoices: () => [],
  speaking: false, pending: false, paused: false, addEventListener: () => {}, removeEventListener: () => {} };
Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
"""

# Helpers that run in the page. desc() names an element the way a person can find it in the code.
JS_HELPERS = r"""
window.__cc = {
  desc(el) { let d = el.tagName.toLowerCase(); if (el.id) d += '#' + el.id; const c = (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 2); if (c.length) d += '.' + c.join('.'); return d; },
  name(el) { return (el.getAttribute('aria-label') || el.innerText || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 48); },
  shown(el) { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[aria-hidden="true"]'); },
};
"""

TAPS = r"""() => {
  const { desc, name, shown } = window.__cc;
  const inline = (el) => { if (el.tagName !== 'A' || getComputedStyle(el).display !== 'inline') return false; const p = el.parentElement; return !!p && p.innerText.trim().length > el.innerText.trim().length + 2; };
  const out = [], seen = new Set();
  for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=switch], summary')) {
    if (el.disabled || el.closest('.elder-say-wrap')) continue;
    let t = el;
    const r0 = el.getBoundingClientRect();
    if (el.tagName === 'INPUT' && !el.closest('.switch') && el.closest('label') && (getComputedStyle(el).opacity === '0' || r0.width < 4)) t = el.closest('label');
    if (seen.has(t)) continue; seen.add(t);
    if (!shown(t) || inline(el)) continue;
    const r = t.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) out.push({ el: desc(t), name: name(el), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
}"""

REFLOW = r"""() => {
  const { desc, name, shown } = window.__cc;
  const W = document.documentElement.clientWidth, out = [];
  const sw = document.documentElement.scrollWidth;
  if (sw > W + 1) out.push(`the page scrolls sideways (${sw} px wide in a ${W} px window)`);
  const inScroller = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length && !/^(A|BUTTON|LABEL|INPUT|SELECT|TEXTAREA|H1|H2|H3|P)$/.test(el.tagName)) continue;
    const s = getComputedStyle(el);
    if (s.position === 'fixed' || el.closest('.elder-say-wrap') || !shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 2 && r.height <= 2) continue;
    const off = r.right > W + 1 || (r.left < -1 && s.position !== 'absolute');
    if (off && !inScroller(el)) out.push(`${desc(el)} "${name(el)}" runs off the screen (${Math.round(r.left)} to ${Math.round(r.right)} px)`);
  }
  return out.slice(0, 12);
}"""

MARK = r"""() => {
  const { shown } = window.__cc;
  const els = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [tabindex]')]
    .filter((e) => !e.disabled && e.tabIndex >= 0 && !e.closest('.elder-say-wrap') && (shown(e) || (e.closest('.switch') && shown(e.closest('.switch'))) || (e.closest('label') && shown(e.closest('label')))));
  els.forEach((e, i) => { e.dataset.kb = String(i); });
  return els.map((e) => ({ i: e.dataset.kb, radio: e.type === 'radio' ? e.name : null, el: window.__cc.desc(e), name: window.__cc.name(e) || window.__cc.name(e.closest('label') || e) }));
}"""

FOCUSED = r"""() => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const ring = (x) => { if (!x) return false; const s = getComputedStyle(x); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none'; };
  const r = (el.closest('.switch') || el.closest('label') || el).getBoundingClientRect();
  const seen = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
  const has = ring(el) || (el.closest('.switch') && ring(el.nextElementSibling)) || (el.type === 'radio' && ring(el.closest('label'))) || (el.type === 'checkbox' && ring(el.closest('label')));
  return { i: el.dataset.kb ?? null, el: window.__cc.desc(el), name: window.__cc.name(el), seen, ring: !!has };
}"""

errs = []
results = []
report = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s30-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:600]}"); print(results[-1], flush=True)


def excepted(screen, item):
    return any((x["screen"] in ("*", screen)) and x["element"] == item["el"] and (not x.get("name") or x["name"] == item["name"]) for x in EXCEPTIONS)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    ctx.add_init_script(SPEECH)
    ctx.add_init_script(JS_HELPERS)
    pg = ctx.new_page()
    pg.clock.set_system_time(WEDNESDAY)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    def go(path, page=None):
        q = page or pg
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        q.goto("about:blank")
        q.goto(B + path)
        q.wait_for_timeout(600)

    def axe(label, q=None):
        q = q or pg
        # Let a sheet rise or a notice drop in fully: mid-animation text is faded and fails contrast.
        q.wait_for_timeout(700)
        q.add_script_tag(path=AXE)
        v = q.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def signin(persona):
        go(f"/app/sign-in/{persona}")
        if persona == "elder":
            pg.get_by_role("button", name="Sign in with Face ID").click()
        else:
            pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill("482913")
            pg.get_by_role("button", name="Sign in").click()
        pg.wait_for_url(f"**/app/{persona}", timeout=5000)
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass

    def said():
        return pg.evaluate("window.__said.slice()")

    def confirmation(text, kind="ok"):
        box = pg.locator(f".elder-say.{kind}")
        expect(box).to_have_text(text)
        expect(box).to_have_attribute("role", "alert" if kind == "problem" else "status")
        return box

    def show_prompt(name):
        """CC-331: Elder's home shows what is waiting for her one card at a time ("1 of 3"). Step through the card
        with Next, from the first card, until the prompt called `name` shows, and return it."""
        target = pg.get_by_role("region", name=name)
        stack = pg.get_by_role("region", name="For you", exact=True)
        expect(stack).to_be_visible()
        back = stack.get_by_role("button", name="Back", exact=True)
        nxt = stack.get_by_role("button", name="Next", exact=True)
        for _ in range(10):
            if not back.count() or back.get_attribute("aria-disabled") == "true":
                break
            back.click(); pg.wait_for_timeout(100)
        for _ in range(10):
            if target.count() or not nxt.count() or nxt.get_attribute("aria-disabled") == "true":
                break
            nxt.click(); pg.wait_for_timeout(100)
        expect(target).to_be_visible()
        return target

    # ---------------- CC-272 and CC-274 ----------------

    def my_home():
        signin("elder")
        home = pg.get_by_role("navigation", name="More")
        home.get_by_role("link", name="My home").click()
        pg.wait_for_url("**/app/elder/my-home")
        expect(pg.get_by_role("heading", name="My home", level=1)).to_be_visible()
        expect(pg.get_by_text(f"Your home shows {ALL_TILES} tiles.")).to_be_visible()
        always = pg.get_by_role("region", name="Always on your home")
        expect(always).to_contain_text("Your medicines always stay, so you never miss one.")
        expect(always).to_contain_text("SOS always stays, so help is one tap away.")
        expect(pg.get_by_role("switch", name="My medicines")).to_have_count(0)
        expect(pg.get_by_role("switch", name="SOS")).to_have_count(0)
        axe("My home")
        pg.evaluate("window.__said.length = 0")
        pg.get_by_role("switch", name="Call my person").uncheck()
        box = confirmation("Saved. Your home now shows 10 tiles.")
        shown_at = time.monotonic()  # the confirmation is up; it should last about 4 s from here
        # Large: at least the size of Elder's body text, and spoken with Read aloud on.
        assert float(box.evaluate("e => parseFloat(getComputedStyle(e).fontSize)")) >= 24, "the confirmation isn't large"
        assert said()[-1:] == ["Saved. Your home now shows 10 tiles."], f"heard {said()}"
        axe("My home with a confirmation")
        # Still there 3 s after it appeared. Count from when it showed, not from after the
        # accessibility scan, which can take long enough on a busy runner to pass the 4 s mark.
        pg.wait_for_timeout(max(0, int((3.0 - (time.monotonic() - shown_at)) * 1000)))
        expect(box).to_be_visible(timeout=500)  # still there after 3 s
        expect(pg.locator(".elder-say")).to_have_count(0, timeout=2500)  # gone by about 4 s
        expect(pg.get_by_text("Your home shows 10 tiles.")).to_be_visible()
        pg.get_by_role("button", name="Home").click()
        pg.wait_for_url("**/app/elder")
        expect(pg.get_by_role("link", name=re.compile("Call my person"))).to_have_count(0)
        expect(pg.get_by_role("link", name=re.compile("^SOS"))).to_be_visible()
    step("CC-272/274 Elder hides a tile on My home, sees and hears how many show, and her medicines and SOS stay", my_home)

    def problem():
        go("/app/elder/settings")
        pg.evaluate("window.__said.length = 0")
        pg.get_by_role("button", name="Send suggestion").click()
        want = "Nothing was sent. Type your idea in the box, then tap Send suggestion."
        confirmation(want, "problem")
        assert said()[-1:] == [want], f"heard {said()}"
        axe("A problem on Elder's settings")
        pg.get_by_role("switch", name="High contrast").check()
        confirmation("Saved.")
        pg.get_by_role("switch", name="High contrast").uncheck()
    step("CC-274 a problem says what went wrong, then what to do; a setting says Saved", problem)

    def suggestion():
        signin("guardian")
        go("/app/guardian/settings")
        sec = pg.locator("#elder-home")
        expect(sec).to_contain_text("Elder's home shows 10 tiles")
        sec.get_by_role("button", name="Suggest a layout").click()
        sheet = pg.get_by_role("dialog", name="Suggest a layout for Elder's home")
        sheet.get_by_role("switch", name="Is this a scam?").uncheck()
        sheet.get_by_role("switch", name="This week's tip").uncheck()
        sheet.get_by_role("switch", name="Call my person").check()
        expect(sheet).to_contain_text("Her home would show 9 tiles.")
        axe("Guardian suggests a layout")
        sheet.get_by_role("button", name="Send to Elder").click()
        expect(sec.get_by_role("status")).to_have_text("Waiting for Elder to look at your suggestion: 9 tiles.")
        axe("Guardian's settings with a suggestion waiting")
        signin("elder")
        # 8:15 AM: her 8:00 medicines lead the stack, so she steps to Guardian's suggestion (CC-331).
        prompt = show_prompt("A new layout from Guardian")
        expect(prompt).to_contain_text("Nothing changes unless you say yes.")
        expect(pg.get_by_role("link", name=re.compile("Is this a scam"))).to_be_visible()  # nothing has changed yet
        axe("Elder's home with Guardian's suggestion")
        prompt.get_by_role("link", name="Look at it").click()
        pg.wait_for_url("**/app/elder/my-home")
        offer = pg.get_by_role("region", name="Guardian suggested a new layout")
        expect(offer).to_contain_text("It would hide: Is this a scam? and This week's tip.")
        expect(offer).to_contain_text("It would show again: Call my person.")
        expect(offer).to_contain_text("Your home would show 9 tiles. Nothing changes unless you say yes.")
        axe("Guardian's suggestion on My home")
        offer.get_by_role("button", name="Use this layout").click()
        confirmation("Saved. Your home now shows 9 tiles.")
        expect(offer).to_have_count(0)
        go("/app/elder")
        expect(pg.get_by_role("region", name="A new layout from Guardian")).to_have_count(0)
        expect(pg.get_by_role("link", name=re.compile("Is this a scam"))).to_have_count(0)
        expect(pg.get_by_role("link", name=re.compile("Call my person"))).to_be_visible()
        signin("guardian")
        go("/app/guardian/alerts")
        expect(pg.get_by_text("Elder accepted your home layout. Her home now shows 9 tiles.").first).to_be_visible()
        # Put Elder's home back for the checks below.
        signin("elder")
        go("/app/elder/my-home")
        for name in ["Is this a scam?", "This week's tip"]:
            pg.get_by_role("switch", name=name).check()
        expect(pg.get_by_text(f"Your home shows {ALL_TILES} tiles.")).to_be_visible()
    step("CC-272 Guardian suggests a layout; nothing changes until Elder accepts it, and Guardian is told", suggestion)

    # ---------------- CC-273, CC-275, CC-276: every Elder screen ----------------

    def screens():
        """The Elder screens, plus the ones opened by link, as (label, how to open) pairs."""
        out = [(s, None) for s in ELDER_SCREENS]
        def notes(q):
            q.get_by_role("link", name="Notes for", exact=False).first.click(); q.wait_for_url("**/visit-notes/**", timeout=5000)
        def printed(q):
            q.get_by_role("button", name="Print").first.click(); q.wait_for_url("**/questions/print/**", timeout=5000)
        out += [("/app/elder/visit-notes/:id", ("/app/elder/questions", notes)), ("/app/elder/questions/print/:id", ("/app/elder/questions", printed))]
        return out

    def open_screen(q, label, how):
        if how is None:
            go(label, q)
        else:
            go(how[0], q); how[1](q); q.wait_for_timeout(500)

    SIGN_IN = "/app/sign-in/elder"

    def screen_count():
        return len(screens()) + 1  # her screens, plus her sign-in screen

    def each_screen(fn, viewport, scale=1):
        c = b.new_context(viewport=viewport, device_scale_factor=scale, timezone_id="America/Los_Angeles", locale="en-US", bypass_csp=True)
        c.add_init_script(SPEECH); c.add_init_script(JS_HELPERS)
        q = c.new_page(); q.clock.set_system_time(WEDNESDAY)
        bad = {}
        def check(label, how):
            try:
                open_screen(q, label, how)
                found = fn(q, label)
            except Exception as e:
                found = [f"couldn't check: {str(e).splitlines()[0][:160]}"]
            if found: bad[label] = found
        # Her sign-in screen, signed out. Then she signs in with Face ID in this window (the saved state is encrypted
        # with a key kept in the browser, so it can't be copied from the main window) and every screen is checked.
        check(SIGN_IN, None)
        try:
            go(SIGN_IN, q)
            q.get_by_role("button", name="Sign in with Face ID").click()
            q.wait_for_url("**/app/elder", timeout=8000)
            dlg = q.get_by_role("dialog", name="Getting started")
            try:
                dlg.wait_for(timeout=1500); dlg.get_by_role("button", name="Skip").click()
            except Exception:
                pass
        except Exception as e:
            c.close()
            return {"sign in": [f"couldn't sign in as Elder: {str(e).splitlines()[0][:160]}"]}
        for label, how in screens():
            check(label, how)
        c.close()
        return bad

    def reflow():
        lines = []
        for viewport, scale, what in [({"width": 320, "height": 700}, 1, "320 px wide"), ({"width": 640, "height": 450}, 2, "200% zoom (1280 by 900 at 200%)")]:
            bad = each_screen(lambda q, label: q.evaluate(REFLOW), viewport, scale)
            report.append(f"CC-273 reflow at {what}: {screen_count() - len(bad)} of {screen_count()} screens OK")
            for label, found in bad.items():
                report.append(f"   {label}: " + "; ".join(found))
                lines.append(f"{what} {label}: {found[0]}")
        assert not lines, f"{len(lines)} screen(s) don't reflow: " + " || ".join(lines[:8])
    step("CC-273 every Elder screen reflows at 320 px and at 200% zoom: no sideways scroll, nothing cut off", reflow)

    def tap_targets():
        def check(q, label):
            return [x for x in q.evaluate(TAPS) if not excepted(label, x)]
        bad = each_screen(check, {"width": 390, "height": 844})
        report.append(f"CC-275 tap targets of at least 44 by 44 px: {screen_count() - len(bad)} of {screen_count()} screens OK, {len(EXCEPTIONS)} documented exception(s)")
        lines = []
        for label, found in bad.items():
            for x in found:
                text = x if isinstance(x, str) else f'{x["el"]} "{x["name"]}" is {x["w"]} by {x["h"]} px'
                report.append(f"   {label}: {text}"); lines.append(f"{label}: {text}")
        assert not lines, f"{len(lines)} small tap target(s): " + " || ".join(lines[:10])
    step("CC-275 every tap target on Elder's screens is at least 44 by 44 px, or a documented exception", tap_targets)

    def keyboard():
        def check(q, label):
            marks = q.evaluate(MARK)
            q.evaluate("document.activeElement && document.activeElement.blur()")
            reached, problems, first = set(), [], None
            for _ in range(len(marks) + 15):
                q.keyboard.press("Tab")
                f = q.evaluate(FOCUSED)
                if not f: continue
                key = f["i"] if f["i"] is not None else f["el"] + f["name"]
                if key == first: break
                first = first or key
                if f["i"] is not None: reached.add(f["i"])
                if not f["seen"]: problems.append(f'{f["el"]} "{f["name"]}" has focus but is off the screen')
                elif not f["ring"]: problems.append(f'{f["el"]} "{f["name"]}" shows no focus ring')
            groups = {m["radio"] for m in marks if m["radio"] and m["i"] in reached}
            missed = [m for m in marks if m["i"] not in reached and not (m["radio"] and m["radio"] in groups)]
            problems += [f'{m["el"]} "{m["name"]}" can\'t be reached with Tab' for m in missed]
            return sorted(set(problems))
        bad = each_screen(check, {"width": 390, "height": 844})
        report.append(f"CC-276 keyboard reach and visible focus: {screen_count() - len(bad)} of {screen_count()} screens OK")
        lines = []
        for label, found in bad.items():
            for x in found:
                report.append(f"   {label}: {x}"); lines.append(f"{label}: {x}")
        assert not lines, f"{len(lines)} keyboard problem(s): " + " || ".join(lines[:10])
    step("CC-276 every control on Elder's screens can be reached with Tab and shows where focus is", keyboard)

    # ---------------- CC-277: the six task paths in the real app ----------------

    def task_paths():
        assert sorted(PATHS) == ["coming", "dose", "help", "message", "tile", "undo"], f"tasks read from the model: {PATHS}"
        counted = {}
        # Start from Elder's full home, whatever the steps above left.
        signin("elder")
        go("/app/elder/my-home")
        for sw in pg.get_by_role("region", name="You choose").get_by_role("switch").all():
            if not sw.is_checked():
                sw.check(); pg.wait_for_timeout(150)
        expect(pg.get_by_text(f"Your home shows {ALL_TILES} tiles.")).to_be_visible()
        go("/app/elder")
        # See who's coming: it's on the home, no taps.
        expect(pg.get_by_role("region", name="Coming today")).to_contain_text("Caregiver")
        counted["coming"] = 0
        # Take a dose: the medicines tile, then I took it.
        n = 0
        pg.locator("a.elder-tile.next").click(); n += 1
        pg.get_by_role("button", name="I took it").click(); n += 1
        pg.wait_for_url("**/app/elder", timeout=5000)
        counted["dose"] = n
        # Undo: one tap on the banner.
        pg.get_by_role("region", name="Undo your last dose").get_by_role("button", name="Undo").click()
        confirmation("Undone. It's not marked any more.")
        counted["undo"] = 1
        # Ask for help: the tile, Groceries, Send.
        n = 0
        pg.get_by_role("link", name=re.compile("I could use a hand")).click(); n += 1
        pg.locator(".ask-kinds label", has_text="Groceries").click(); n += 1
        pg.get_by_role("button", name="Send").click(); n += 1
        pg.wait_for_url("**/app/elder", timeout=5000)
        expect(pg.get_by_role("region", name="Help you asked for")).to_contain_text("groceries")
        counted["help"] = n
        # Read a message: Open chat.
        pg.get_by_role("link", name="Open chat").click()
        pg.wait_for_url("**/app/elder/chat", timeout=5000)
        expect(pg.get_by_text("The one with the kite is my favorite.").first).to_be_visible()
        counted["message"] = 1
        # Change a tile: My home, then the switch.
        go("/app/elder")
        n = 0
        pg.get_by_role("navigation", name="More").get_by_role("link", name="My home").click(); n += 1
        pg.get_by_role("switch", name="Call my person").uncheck(); n += 1
        confirmation("Saved. Your home now shows 10 tiles.")
        counted["tile"] = n
        pg.get_by_role("switch", name="Call my person").check()
        report.append("CC-277 tap paths walked in the app: " + ", ".join(f"{k} {v}" for k, v in counted.items()))
        assert counted == PATHS, f"taps in the app {counted} don't match the model's paths {PATHS}"
    step("CC-277 the six task paths work in the app, with the taps the test plan says", task_paths)

    open(os.path.join(OUT, "s30-elder-checks.txt"), "w").write("\n".join(report) + "\n")
    print("\n".join(report))
    b.close()

page_errs = [e for e in errs if "favicon" not in e]
if page_errs:
    results.append("FAIL  page errors: " + " | ".join(page_errs[:5]))
print("\n" + "\n".join(results))
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
sys.exit(1 if failed else 0)
