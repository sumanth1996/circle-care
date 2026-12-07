"""Sprint 42 "Market-Ready Polish", Elder slice: browser tests for CC-331 (Elder's SOS and Call always on screen).

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint42_elder.py

Everyone here is a fictional demo profile. On Elder's home, SOS and Call my person sit in a glass bar fixed to the
bottom of the screen. It is measured at 390 by 844 and at 320 by 640, with Larger and Largest text: fixed, at the
bottom, both buttons at least 64 px tall, inside the window without scrolling, side by side without overlapping, and
still there after scrolling to the end of the page, where nothing hides behind it. With Call my person hidden on My
home, SOS fills the bar. At 8:15 AM her medicine and a family note wait: one card says "1 of 2", Next and Back move
through them, and SOS stays on screen. Before she checks in, I'm OK sits inside her day ring; after it, the ring says
how much of her day is done. When the last prompt is done the card goes away. Each state gets an axe pass.

Exits with 1 if any scenario fails or the page throws, so CI can gate on it.
"""
import datetime
import os
import re
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
AXE = os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
EDT = datetime.timezone(datetime.timedelta(hours=-4))
# Wednesday Oct 21 2026. 4:30 PM: Elder checked in at 8:40 and a family note waits. 8:15 AM: she hasn't checked in
# yet, and her 8:00 medicines and the note wait.
AFTERNOON = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=EDT)
MORNING = datetime.datetime(2026, 10, 21, 8, 15, tzinfo=EDT)
MIN_TAP = 64
errs = []
results = []

# The bar and its links, measured in the window the way Elder sees them.
BAR = r"""() => {
  const bar = document.querySelector('nav.eh-bar');
  if (!bar) return null;
  const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; };
  return {
    vw: document.documentElement.clientWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
    position: getComputedStyle(bar).position, bar: box(bar),
    links: [...bar.querySelectorAll('a')].map((a) => ({ name: a.getAttribute('aria-label') || a.innerText.trim().replace(/\s+/g, ' '),
      clipped: a.scrollWidth > a.clientWidth + 1 || a.scrollHeight > a.clientHeight + 1, ...box(a) })),
  };
}"""


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s42-elder-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:400]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def new_page(when):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/New_York", locale="en-US",
                            bypass_csp=True)  # only so axe can be injected, as a11y.py does
        q = ctx.new_page()
        q.clock.set_system_time(when)
        q.on("pageerror", lambda e: errs.append(str(e)))
        q.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
        return q

    pg = new_page(AFTERNOON)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)
        pg.wait_for_timeout(500)

    def axe(label):
        # Let a card or a confirmation slide in fully first.
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def signin():
        go("/app/sign-in/elder")
        pg.get_by_role("button", name="Sign in with Face ID").click()
        pg.wait_for_url("**/app/elder", timeout=8000)
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass

    def bar():
        return pg.get_by_role("navigation", name="Help now")

    def text_size(label):
        go("/app/elder/settings")
        pg.get_by_role("radio", name=re.compile(f"^{label} text")).click()
        expect(pg.get_by_role("radio", name=re.compile(f"^{label} text"))).to_have_attribute("aria-checked", "true")
        go("/app/elder")
        expect(bar()).to_be_visible()

    def check_bar(where, links=2):
        """AC1, AC3: fixed at the bottom, each button at least 64 px, inside the window, side by side, not overlapping."""
        pg.evaluate("window.scrollTo(0, 0)")
        pg.wait_for_timeout(150)
        m = pg.evaluate(BAR)
        assert m, f"{where}: no help bar on Elder's home"
        assert m["position"] == "fixed", f"{where}: the bar is {m['position']}, not fixed"
        bx, vh, vw = m["bar"], m["vh"], m["vw"]
        assert bx["bottom"] <= vh + 0.5 and vh - bx["bottom"] <= 40, f"{where}: the bar isn't at the bottom ({bx['bottom']:.0f} of {vh} px)"
        assert len(m["links"]) == links, f"{where}: {len(m['links'])} buttons in the bar, expected {links}: {[l['name'] for l in m['links']]}"
        for l in m["links"]:
            assert l["height"] >= MIN_TAP - 0.5, f"{where}: \"{l['name']}\" is {l['height']:.0f} px tall, under {MIN_TAP}"
            assert l["top"] >= 0 and l["bottom"] <= vh + 0.5 and l["left"] >= -0.5 and l["right"] <= vw + 0.5, \
                f"{where}: \"{l['name']}\" isn't inside the window without scrolling ({l['left']:.0f},{l['top']:.0f} to {l['right']:.0f},{l['bottom']:.0f} in {vw}x{vh})"
            assert not l["clipped"], f"{where}: the words on \"{l['name']}\" don't fit their button"
        if links == 2:
            a, c = m["links"]
            apart = a["right"] <= c["left"] + 0.5 or c["right"] <= a["left"] + 0.5 or a["bottom"] <= c["top"] + 0.5 or c["bottom"] <= a["top"] + 0.5
            assert apart, f"{where}: SOS and Call my person overlap ({a}, {c})"
        assert m["sw"] <= vw + 1, f"{where}: the page scrolls sideways ({m['sw']} px in a {vw} px window)"
        # It stays put when she scrolls, and the end of the page clears it.
        pg.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
        pg.wait_for_timeout(200)
        after = pg.evaluate(BAR)
        assert abs(after["bar"]["top"] - bx["top"]) < 1, f"{where}: the bar moved when the page scrolled ({bx['top']:.0f} to {after['bar']['top']:.0f})"
        last = pg.get_by_role("navigation", name="More").get_by_role("link", name="Text size").bounding_box()
        assert last and last["y"] + last["height"] <= after["bar"]["top"] + 0.5, f"{where}: the bar covers the end of the page (Text size ends at {last and last['y'] + last['height']:.0f}, bar starts at {after['bar']['top']:.0f})"
        pg.evaluate("window.scrollTo(0, 0)")
        print(f"      ({where}: bar {bx['height']:.0f} px tall; " + ", ".join(f"{l['name']} {l['width']:.0f}x{l['height']:.0f}" for l in m["links"]) + ")", flush=True)

    # ---------------- AC1, AC3: the bar ----------------

    def bar_on_home():
        signin()
        expect(pg.get_by_role("link", name=re.compile("^SOS"))).to_have_count(1)  # one SOS on the screen
        expect(bar().get_by_role("link", name="SOS. Get help now")).to_be_visible()
        call = bar().get_by_role("link", name=re.compile("^Call my person"))
        expect(call).to_be_visible()
        expect(call).to_contain_text("Guardian")
        expect(pg.get_by_text("Call my person")).to_be_visible()  # e2e.py's elder_sos waits for this text
        check_bar("390x844, Largest text")
        axe("Elder's home with the help bar")
        pg.screenshot(path=f"{OUT}/s42-elder-bar.png")
        bar().get_by_role("link", name="SOS. Get help now").click()
        pg.wait_for_url("**/app/elder/sos")
        expect(pg.get_by_role("button", name="Press and hold for 2 seconds to send SOS")).to_be_visible()
        go("/app/elder")
        bar().get_by_role("link", name=re.compile("^Call my person")).click()
        pg.wait_for_url("**/app/elder/call")

    step("CC-331 AC1 SOS and Call my person sit in a fixed bar at the bottom of Elder's home, each at least 64 px", bar_on_home)

    def larger_text():
        text_size("Larger")
        check_bar("390x844, Larger text")
        pg.set_viewport_size({"width": 320, "height": 640})
        try:
            pg.wait_for_timeout(300)
            check_bar("320x640, Larger text")
            pg.screenshot(path=f"{OUT}/s42-elder-bar-320-larger.png")
            axe("Elder's home at 320 px with Larger text")
            text_size("Largest")
            pg.wait_for_timeout(300)
            check_bar("320x640, Largest text")
            pg.screenshot(path=f"{OUT}/s42-elder-bar-320-largest.png")
        finally:
            pg.set_viewport_size({"width": 390, "height": 844})

    step("CC-331 AC3 with Larger text, at 390 and 320 px wide, the bar shows both buttons without overlap", larger_text)

    def call_hidden():
        go("/app/elder/my-home")
        pg.get_by_role("switch", name="Call my person").uncheck()
        go("/app/elder")
        expect(bar().get_by_role("link")).to_have_count(1)
        expect(pg.get_by_role("link", name=re.compile("Call my person"))).to_have_count(0)
        check_bar("390x844, Call my person hidden", links=1)
        m = pg.evaluate(BAR)
        assert m["links"][0]["width"] >= m["bar"]["width"] - 24, f"SOS doesn't fill the bar on its own: {m['links'][0]['width']:.0f} of {m['bar']['width']:.0f} px"
        go("/app/elder/my-home")
        pg.get_by_role("switch", name="Call my person").check()
        go("/app/elder")
        expect(bar().get_by_role("link")).to_have_count(2)

    step("CC-331 with Call my person hidden on My home, SOS fills the bar on its own", call_hidden)

    def last_prompt_done():
        go("/app/elder")
        stack = pg.get_by_role("region", name="For you", exact=True)
        notes = stack.get_by_role("region", name="Notes from your family")
        expect(notes).to_be_visible()
        expect(stack.locator(".eh-pager")).to_have_count(0)  # one prompt: no "1 of 1"
        for _ in range(5):
            if not notes.count():
                break
            notes.get_by_role("button", name="Got it").first.click()
            pg.wait_for_timeout(200)
        expect(stack).to_have_count(0)
        expect(bar().get_by_role("link", name="SOS. Get help now")).to_be_visible()

    step("CC-331 AC2 when the last prompt is done, the card goes away and SOS stays", last_prompt_done)

    pg.context.close()

    # ---------------- 8:15 AM: AC2 and AC4 ----------------
    pg = new_page(MORNING)

    def ok_in_ring():
        signin()
        ring = pg.get_by_role("group", name=re.compile(r"^\d+ of \d+ parts of your day done$"))
        expect(ring).to_be_visible()
        ok = ring.get_by_role("button", name="I'm OK", exact=True)
        expect(ok).to_be_visible()
        expect(pg.get_by_role("button", name="I'm OK", exact=True)).to_have_count(1)
        r, o = ring.bounding_box(), ok.bounding_box()
        assert o["x"] >= r["x"] and o["y"] >= r["y"] and o["x"] + o["width"] <= r["x"] + r["width"] and o["y"] + o["height"] <= r["y"] + r["height"], \
            f"I'm OK isn't inside the ring: button {o}, ring {r}"
        assert o["width"] >= MIN_TAP and o["height"] >= MIN_TAP, f"I'm OK is {o['width']:.0f}x{o['height']:.0f} px, under {MIN_TAP}"
        expect(ok).to_have_accessible_description("Tap to tell Guardian")
        expect(pg.get_by_text("How are you this morning?")).to_be_visible()
        axe("Elder's home before she checks in")
        pg.screenshot(path=f"{OUT}/s42-elder-ring-ok.png")

    step("CC-331 AC4 before Elder checks in, I'm OK sits inside her day ring", ok_in_ring)

    def one_at_a_time():
        stack = pg.get_by_role("region", name="For you", exact=True)
        expect(stack).to_be_visible()
        counter = stack.locator(".eh-of")
        expect(counter).to_have_text(re.compile(r"^1 of [2-9]"))
        total = int(re.match(r"^1 of (\d+)", counter.inner_text()).group(1))
        back = stack.get_by_role("button", name="Back", exact=True)
        nxt = stack.get_by_role("button", name="Next", exact=True)
        expect(back).to_have_attribute("aria-disabled", "true")
        # The 8:00 medicine is first; its tile is the card, not also a tile below.
        expect(stack.locator("a.elder-tile.next")).to_be_visible()
        expect(pg.locator("a.elder-tile.next")).to_have_count(1)
        expect(stack.locator(".eh-card")).to_have_count(1)
        for i in range(2, total + 1):
            nxt.click()
            expect(counter).to_have_text(re.compile(rf"^{i} of {total}"))
            expect(stack.locator(".eh-card")).to_have_count(1)
            expect(bar().get_by_role("link", name="SOS. Get help now")).to_be_in_viewport()
        expect(nxt).to_have_attribute("aria-disabled", "true")
        expect(stack.get_by_role("region", name="Notes from your family")).to_be_visible()  # family notes come last
        # Her medicines stay on her home while another card shows.
        expect(pg.locator("a.elder-tile.next")).to_have_count(1)
        expect(stack.locator("a.elder-tile.next")).to_have_count(0)
        axe("Elder's home on the last prompt")
        for i in range(total - 1, 0, -1):
            back.click()
            expect(counter).to_have_text(re.compile(rf"^{i} of {total}"))
        expect(stack.locator("a.elder-tile.next")).to_be_visible()
        expect(bar().get_by_role("link", name="SOS. Get help now")).to_be_in_viewport()
        expect(bar().get_by_role("link", name=re.compile("^Call my person"))).to_be_in_viewport()

    step("CC-331 AC2 prompts show one at a time with '1 of N'; Next and Back move through them; SOS stays", one_at_a_time)

    def checks_in():
        ring = pg.get_by_role("group", name=re.compile(r"parts of your day done$"))
        before = int(re.match(r"^(\d+) of", ring.get_attribute("aria-label")).group(1))
        ring.get_by_role("button", name="I'm OK", exact=True).click()
        say = pg.locator(".elder-say.ok")
        expect(say).to_have_text("Guardian will see you're OK.")
        # The confirmation rises above the bar instead of covering SOS.
        s, bb = say.bounding_box(), bar().bounding_box()
        assert s["y"] + s["height"] <= bb["y"] + 0.5, f"the confirmation covers the bar: {s} over {bb}"
        expect(pg.get_by_role("button", name="I'm OK", exact=True)).to_have_count(0)
        done = pg.get_by_role("img", name=re.compile(r"^\d+ of \d+ parts of your day done$"))
        expect(done).to_be_visible()
        after = int(re.match(r"^(\d+) of", done.get_attribute("aria-label")).group(1))
        assert after == before + 1, f"checking in should close one part of her day: {before} then {after}"
        expect(pg.get_by_text(re.compile(r"You checked in at \d{1,2}:\d\d"))).to_be_visible()
        axe("Elder's home after she checks in")

    step("CC-331 AC4 I'm OK checks her in: the confirmation clears the bar and the ring closes one more part", checks_in)

    pg.context.close()
    b.close()

page_errs = [e for e in errs if "favicon" not in e]
if page_errs:
    results.append("FAIL  page errors: " + " | ".join(page_errs[:5]))
print("\n" + "\n".join(results))
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
sys.exit(1 if failed else 0)
