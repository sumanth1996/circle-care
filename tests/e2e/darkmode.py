"""Sprint 46, CC-339: dark mode that follows the phone.

Opens every screen that a11y.py audits with the browser set to dark (prefers-color-scheme: dark), and checks:
  AC1  the dark tokens are in use: the page background is the dark canvas and the text is light;
  AC2  every piece of text meets 4.5:1 contrast (axe's color-contrast rule, WCAG 2.1 AA; large text 3:1);
  AC3  SOS stays red with white text, at 4.5:1 or more, and stays the strongest button on Elder's home.
The same screens at 200% text size are covered for light mode by longtext.py; this suite is about colour.

    python tests/e2e/darkmode.py                 (all screens)
    DARK_PAGES=/app/elder,/app/guardian python tests/e2e/darkmode.py   (a quick look at a few)
"""
import ast
import datetime
import os
import sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
AXE = os.path.join(HERE, "..", "..", "node_modules", "axe-core", "axe.min.js")


def screens_from_a11y():
    """The screen lists a11y.py audits, read from its source so the two suites never drift apart."""
    tree = ast.parse(open(os.path.join(HERE, "a11y.py"), encoding="utf-8").read())
    found = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name) and node.targets[0].id in ("pages", "signed_out"):
            found[node.targets[0].id] = ast.literal_eval(node.value)
    return found["pages"], found["signed_out"]


def parse_rgb(s):
    nums = [float(x) for x in s[s.index("(") + 1:s.index(")")].replace("/", ",").split(",")[:3]]
    return nums


def luminance(rgb):
    def ch(c):
        c = c / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    hi, lo = sorted([luminance(a), luminance(b)], reverse=True)
    return (hi + 0.05) / (lo + 0.05)


CONTRAST = ("axe.run(document, {runOnly: {type: 'rule', values: ['color-contrast']}}).then(r => r.violations.map(v => "
            "v.id + ' (' + v.nodes.length + '): ' + v.nodes.slice(0, 12).map(n => n.target.join(' ') + ' => ' + "
            "(n.any[0] && n.any[0].data ? n.any[0].data.fgColor + '/' + n.any[0].data.bgColor + ' ' + n.any[0].data.contrastRatio : '')).join(' | ')))")


def main():
    pages, signed_out = screens_from_a11y()
    only = os.environ.get("DARK_PAGES")
    if only:
        wanted = [x.strip() for x in only.split(",") if x.strip()]
        pages = [p for p in pages if p in wanted]
        signed_out = [p for p in signed_out if p in wanted]
    out = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        opts = dict(viewport={"width": 1280, "height": 900}, timezone_id="America/New_York", bypass_csp=True, color_scheme="dark")
        ctx = b.new_context(**opts)
        T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))

        def new_page(c=ctx):
            q = c.new_page(); q.clock.set_system_time(T0); return q

        pg = new_page()
        pg.goto(B + "/app"); pg.wait_for_timeout(500)
        for who in ["guardian", "caregiver", "family"]:
            pg.goto(B + f"/app/sign-in/{who}"); pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill("482913"); pg.get_by_role("button", name="Sign in").click(); pg.wait_for_timeout(800)
            d = pg.get_by_role("dialog", name="Getting started")
            if d.count(): d.get_by_role("button", name="Skip").click()
        pg.goto(B + "/app/sign-in/elder"); pg.get_by_role("button", name="Sign in with Face ID").click()
        pg.wait_for_url("**/app/elder", timeout=8000); pg.wait_for_timeout(600)
        d = pg.get_by_role("dialog", name="Getting started")
        if d.count(): d.get_by_role("button", name="Skip").click()

        # AC1: the dark tokens. The page background is the dark canvas, the text is light, and the browser draws its
        # own controls (scroll bars, form fields) dark.
        pg.goto(B + "/app/guardian"); pg.wait_for_timeout(900)
        tok = pg.evaluate("""() => { const b = getComputedStyle(document.body), r = getComputedStyle(document.documentElement);
            return { bg: b.backgroundColor, ink: b.color, paper: r.getPropertyValue('--paper').trim(), scheme: r.colorScheme }; }""")
        if tok["bg"] != "rgb(0, 0, 0)": out.append(f"AC1: ERR the page background is {tok['bg']}, not the dark canvas rgb(0, 0, 0)")
        if luminance(parse_rgb(tok["ink"])) < 0.8: out.append(f"AC1: ERR the body text is {tok['ink']}, not light")
        if tok["paper"].lower() != "#1c1c1e": out.append(f"AC1: ERR --paper is {tok['paper']}, not the dark surface #1c1c1e")
        if "dark" not in tok["scheme"]: out.append(f"AC1: ERR color-scheme is {tok['scheme']!r}, so form controls stay light")
        out.append(f"AC1 dark tokens: {'OK' if not any(x.startswith('AC1: ERR') for x in out) else ''}")

        # AC3: SOS stays red with white text, and it is the strongest button on Elder's home.
        pg.goto(B + "/app/elder"); pg.wait_for_timeout(900)
        sos = pg.evaluate("""() => { const s = document.querySelector('.eh-sos'); if (!s) return null; const c = getComputedStyle(s);
            const others = [...document.querySelectorAll('main button, main a.btn, main .eh-call')].filter(x => x !== s && !s.contains(x))
              .map(x => getComputedStyle(x).backgroundColor);
            return { bg: c.backgroundColor, ink: c.color, others }; }""")
        if not sos:
            out.append("AC3: ERR no SOS button on Elder's home")
        else:
            bg, ink = parse_rgb(sos["bg"]), parse_rgb(sos["ink"])
            red = bg[0] > 180 and bg[1] < 60 and bg[2] < 60
            ratio = contrast(bg, ink)
            if not red: out.append(f"AC3: ERR SOS is {sos['bg']}, not red")
            if ratio < 4.5: out.append(f"AC3: ERR SOS text is {ratio:.2f}:1 on its red, under 4.5:1")
            canvas = [0, 0, 0]
            mine = contrast(bg, canvas)
            louder = [o for o in sos["others"] if o.startswith("rgb(") and parse_rgb(o)[0] > 150 and parse_rgb(o)[1] < 80 and parse_rgb(o)[2] < 80]
            if louder: out.append(f"AC3: ERR another button is red too ({louder[0]}), so SOS is not the one red button")
            out.append(f"AC3 SOS red, text {ratio:.2f}:1, {mine:.2f}:1 on the canvas: {'OK' if red and ratio >= 4.5 and not louder else ''}")
        pg.close()

        # AC2: every screen, axe's colour contrast rule.
        def audit(q, label):
            q.add_script_tag(path=AXE)
            r = q.evaluate(CONTRAST)
            out.append(f"{label}: {'OK' if not r else ''}")
            out.extend("   " + x for x in r)

        for path in pages:
            q = new_page()
            try:
                q.goto(B + path); q.wait_for_timeout(900); audit(q, path)
            except Exception as e:
                out.append(f"{path}: ERR {str(e).splitlines()[0][:120]}")
            q.close()
        so = b.new_context(**opts)
        for path in signed_out:
            q = new_page(so)
            try:
                q.goto(B + path); q.wait_for_timeout(900); audit(q, path)
            except Exception as e:
                out.append(f"{path}: ERR {str(e).splitlines()[0][:120]}")
            q.close()
        so.close()
        b.close()
    print("\n".join(out))
    bad = [x for x in out if x.startswith("   ") or ": ERR" in x]
    print(f"\n{len(pages) + len(signed_out)} screens checked in dark mode, {len(bad)} problem line(s)")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
