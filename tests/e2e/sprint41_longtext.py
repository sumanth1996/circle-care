"""Sprint 41 Platform, CC-111 "Room for longer translated text": browser tests with a longer test-only language.

Runs against the production build, like a11y.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint41_longtext.py

Everyone here is a fictional demo profile. Translations run longer than English (German and French often by a third or
more), so this suite makes every word on the page 40% longer and checks that nothing breaks. The longer language
exists only here: this script rewrites the text in the browser after the page has drawn, leaving alone what a
translation wouldn't change (anything marked translate="no", and initials standing in for a photo). The app has no switch for it,
no file of it and no way to reach it (src/__tests__/sprint41-platform.test.tsx checks that nothing under src knows of
it).

The pages are the ones the accessibility sweep opens: the page lists are read straight out of a11y.py, as textsizes.py
does, so a screen added there is checked here too. Each page opens at 390px and 1280px. The page is measured first as
it is, then with every word 40% longer (each word grows from its own letters, so long words stay long and wrap the way
real ones do), and only what the longer text breaks is reported:

- clipped: text cut off by a box that hides what doesn't fit (not text that ends in "..." on purpose);
- spills: text running out of its own box;
- overlap: text drawn over other text;
- scroll: the page now scrolls sideways.

At 390px it also checks 200% text size (every text size and line height doubled, as a phone's largest text setting
does) before the longer words go in: every primary button that was on screen must still fit across the screen, with
no sideways scrolling.

A failure names the screen, the width, what broke and the text, outlines it in red on a full-page screenshot in
tests/e2e/out/, and suggests an entry for longtext-exceptions.json. Anything allowed to differ is listed there with a
reason, the same pattern as text-size-exceptions.json. LONGTEXT_DISCOVER=1 reports without failing, to tune the list.
LONGTEXT_WIDTHS=390 checks one width only.

CC-671: Guardian's home also opens with exactly 10 and exactly 100 unread alerts, whatever the demo raises that day. The
number on the bell must sit inside its badge on one line, at normal and at 200% text, and 100 or more must read 99+.

The account screens need the real server and aren't opened here; nor are the screens a11y.py reaches by a link
(visit notes, printed questions, scam reports, call checks).

Exits with 1 if any check fails, so CI can gate on it.
"""
import ast
import datetime
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
DISCOVER = os.environ.get("LONGTEXT_DISCOVER") == "1"
HEIGHTS = {390: 844, 1280: 900}
WIDTHS = [int(w) for w in os.environ.get("LONGTEXT_WIDTHS", "390,1280").split(",") if w.strip()]
TEXT_200_WIDTH = 390
EXPANSION = 1.4  # every word 40% longer
EXC = json.load(open(os.path.join(HERE, "longtext-exceptions.json")))["exceptions"]
SHOTS = 25  # full-page screenshots kept for failures, so a bad run can't fill the disk
KINDS = {
    "clipped": "text is cut off",
    "spills": "text runs out of its box",
    "overlap": "text is drawn over other text",
    "scroll": "the page scrolls sideways",
    "text200": "at 200% text size a primary button runs off the screen",
}
# Text that a translation leaves as it is: anything marked translate="no", and a person's initials in place of a photo.
KEEP = '[translate="no"], .avatar, .me-avatar'
# The main action on a screen: filled buttons, not the quieter secondary, plain, ghost or soft ones.
PRIMARY = ".btn:not(.secondary):not(.plain):not(.ghost):not(.danger-soft), .hbtn.dark, .nf-btn.dark, button[type=submit]"


def sweep_pages():
    """The page lists from a11y.py, read without running it: signed-in pages and signed-out pages."""
    tree = ast.parse(open(os.path.join(HERE, "a11y.py")).read())
    found = {"pages": [], "signed_out": []}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) \
                and node.targets[0].id in found and isinstance(node.value, ast.List):
            found[node.targets[0].id] = ast.literal_eval(node.value)
    assert found["pages"] and found["signed_out"], "couldn't read the page lists from a11y.py"
    return found["pages"], found["signed_out"]


def in_scope(scope, path):
    """An exception's pages, as in textsizes.py: a list of paths, or site, app, elder, homepage, *; !x for all but x."""
    if scope in (None, "*"):
        return True
    if isinstance(scope, str) and scope.startswith("!"):
        return not in_scope(scope[1:], path)
    if isinstance(scope, list):
        return any(in_scope(s, path) for s in scope)
    if scope == "site":
        return not path.startswith("/app")
    if scope == "app":
        return path.startswith("/app")
    if scope == "elder":
        return path == "/app/elder" or path.startswith("/app/elder/")
    if scope == "homepage":
        return path == "/"
    return scope == path


# Shared by the scripts below: a stable id for each element (the same element keeps its id when its words change),
# a short description of it for the report, and whether a reader can see it.
HELPERS = r"""
  window.__lt = window.__lt || { ids: new WeakMap(), els: new Map(), next: 1 };
  const LT = window.__lt;
  const idOf = (el) => { if (!LT.ids.has(el)) { LT.ids.set(el, LT.next); LT.els.set(LT.next, el); LT.next++; } return LT.ids.get(el); };
  const cls = (el) => ((typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal)) || '')
    .trim().split(/\s+/).filter(Boolean);
  const desc = (el) => {
    if (el === document.documentElement) return 'html';
    const own = el.tagName.toLowerCase() + cls(el).slice(0, 2).map((c) => '.' + c).join('');
    let a = el.parentElement, ctx = '';
    for (let i = 0; a && i < 8; i++, a = a.parentElement) { const c = cls(a); if (c.length) { ctx = '.' + c[0]; break; } }
    return ctx ? ctx + ' ' + own : own;
  };
  const seen = (el) => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    const s = getComputedStyle(el);
    return s.clip !== 'rect(0px, 0px, 0px, 0px)' && s.clipPath !== 'inset(50%)';
  };
  const words = (el) => ((el.value !== undefined && typeof el.value === 'string' && el.value) || el.placeholder
    || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const excOf = (el, exc) => exc.map((sel, i) => { try { return el.closest(sel) ? i : -1; } catch (e) { return -1; } }).filter((i) => i >= 0);
"""

# Makes every word longer: each word gains 40% more letters, taken from its own letters, so "Sign in" becomes
# "Signsi ini". Numbers, punctuation and spaces stay. Text in drawings (SVG), code and form values is left alone, and
# so is text a translation wouldn't change (KEEP).
LENGTHEN = r"""({factor, keep}) => {
  const longer = (s) => s.replace(/\p{L}+/gu, (w) => {
    const extra = Math.max(1, Math.ceil(w.length * (factor - 1)));
    let add = '';
    for (let i = 0; add.length < extra; i++) add += w[i % w.length].toLowerCase();
    return w + add;
  });
  const skip = (n) => { const p0 = n.parentElement; if (p0 && p0.closest(keep)) return true;
    for (let p = p0; p; p = p.parentElement) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'CODE'].includes(p.tagName) || p instanceof SVGElement) return true; } return false; };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) { const n = walker.currentNode; if (n.nodeValue.trim() && !skip(n)) nodes.push(n); }
  for (const n of nodes) n.nodeValue = longer(n.nodeValue);
  for (const el of document.querySelectorAll('input[placeholder], textarea[placeholder]')) el.placeholder = longer(el.placeholder);
  for (const el of document.querySelectorAll('input[type=button], input[type=submit]')) el.value = longer(el.value);
  return nodes.length;
}"""

# What's wrong with the text on the page now: each problem with the element's id, so two measurements can be compared.
FIND = r"""({exc}) => {""" + HELPERS + r"""
  const out = [];
  const vw = document.documentElement.clientWidth;
  const pageScrolls = document.documentElement.scrollWidth > vw + 1;
  const add = (kind, el, extra) => out.push(Object.assign({ kind, key: kind + '|' + idOf(el), id: idOf(el), desc: desc(el), text: words(el), exc: excOf(el, exc) }, extra || {}));
  const pinned = (el) => { for (let a = el; a && a !== document.body; a = a.parentElement) { const p = getComputedStyle(a).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const cuts = (el) => { const s = getComputedStyle(el); return s.textOverflow === 'ellipsis' || (s.webkitLineClamp && s.webkitLineClamp !== 'none'); };
  const items = [];
  for (const el of document.querySelectorAll('body *')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA'].includes(el.tagName) || el instanceof SVGElement) continue;
    const texts = [...el.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim());
    if (!texts.length || !seen(el)) continue;
    const rects = [];
    for (const t of texts) { const r = document.createRange(); r.selectNodeContents(t); for (const q of r.getClientRects()) if (q.width > 0.5 && q.height > 0.5) rects.push(q); }
    if (!rects.length) continue;
    const s = getComputedStyle(el);
    const fs = parseFloat(s.fontSize) || 16;
    const vtol = Math.max(2, fs * 0.3);  // a glyph's box can stand a little outside a tight line height
    const box = el.getBoundingClientRect();
    if (s.display !== 'inline' && !cuts(el)
        && rects.some((q) => q.right > box.right + 2 || q.left < box.left - 2 || q.bottom > box.bottom + vtol || q.top < box.top - vtol)) {
      add('spills', el);
    }
    // Cut off by a box that hides what doesn't fit, in each direction until a box that scrolls that way (the rest can
    // be scrolled to), and in the end by the edge of the screen if the page itself can't scroll sideways to it.
    let checkX = true, checkY = true, cut = null;
    for (let a = el; a && a !== document.body && a !== document.documentElement && (checkX || checkY) && !cut; a = a.parentElement) {
      const as = getComputedStyle(a);
      if (cuts(a) || cuts(el)) { checkX = checkY = false; break; }  // ends in "..." on purpose
      const hx = checkX && (as.overflowX === 'hidden' || as.overflowX === 'clip');
      const hy = checkY && (as.overflowY === 'hidden' || as.overflowY === 'clip');
      if (hx || hy) {
        const r = a.getBoundingClientRect();
        const L = r.left + a.clientLeft, T = r.top + a.clientTop, R = L + a.clientWidth, Bt = T + a.clientHeight;
        if (rects.some((q) => (hx && (q.right > R + 2 || q.left < L - 2)) || (hy && (q.bottom > Bt + vtol || q.top < T - vtol)))) cut = desc(a);
      }
      if (/auto|scroll/.test(as.overflowX)) checkX = false;
      if (/auto|scroll/.test(as.overflowY)) checkY = false;
    }
    if (!cut && checkX && !pageScrolls && rects.some((q) => q.right > vw + 2 || q.left < -2)) cut = 'the edge of the screen';
    if (cut) add('clipped', el, { by: cut });
    // CC-343: lines a line clamp ("...") hides aren't drawn, so they can't be drawn over other text: only the part of
    // the text inside the clamped box counts for overlap.
    let clip = null;
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      if (cuts(a)) { const cs = getComputedStyle(a); if (/hidden|clip/.test(cs.overflowY) || /hidden|clip/.test(cs.overflowX)) clip = a.getBoundingClientRect(); break; }
    }
    const shown = rects.map((q) => clip ? [Math.max(q.left, clip.left), Math.max(q.top, clip.top), Math.min(q.right, clip.right), Math.min(q.bottom, clip.bottom)]
                                        : [q.left, q.top, q.right, q.bottom]).filter((r) => r[2] - r[0] > 0.5 && r[3] - r[1] > 0.5);
    if (shown.length) items.push({ el, fs, pinned: pinned(el), rects: shown });
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.pinned !== b.pinned || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const vtol = Math.max(2, Math.min(a.fs, b.fs) * 0.25);
      const hit = a.rects.some((p) => b.rects.some((q) => Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > 2 && Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > vtol));
      if (hit) {
        const [x, y] = idOf(a.el) < idOf(b.el) ? [a.el, b.el] : [b.el, a.el];
        out.push({ kind: 'overlap', key: 'overlap|' + idOf(x) + '|' + idOf(y), id: idOf(x), other: idOf(y), desc: desc(x) + ' / ' + desc(y),
                   text: words(x).slice(0, 30) + ' / ' + words(y).slice(0, 30), exc: [...new Set([...excOf(x, exc), ...excOf(y, exc)])] });
      }
    }
  }
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (over > 1) out.push({ kind: 'scroll', key: 'scroll|page', id: 0, desc: 'html', text: over + 'px', exc: excOf(document.documentElement, exc) });
  return out;
}"""

# The primary buttons on screen, with where they sit across it.
BUTTONS = r"""({sel, exc}) => {""" + HELPERS + r"""
  const vw = document.documentElement.clientWidth;
  return [...document.querySelectorAll(sel)].filter(seen).map((el) => {
    const r = el.getBoundingClientRect();
    return { id: idOf(el), desc: desc(el), text: words(el), left: r.left, right: r.right, vw, exc: excOf(el, exc),
             scroll: document.documentElement.scrollWidth - vw };
  });
}"""

# 200% text size: every element's text size and line height doubled from what it is now, or put back as it was.
TEXT200 = r"""(on) => {
  if (on) {
    const els = [...document.querySelectorAll('body, body *')].filter((el) => !(el instanceof SVGElement));
    const plan = els.map((el) => { const s = getComputedStyle(el); return [el, parseFloat(s.fontSize), s.lineHeight]; });
    window.__ltSaved = els.map((el) => [el, el.style.getPropertyValue('font-size'), el.style.getPropertyPriority('font-size'),
                                         el.style.getPropertyValue('line-height'), el.style.getPropertyPriority('line-height')]);
    for (const [el, fs, lh] of plan) {
      if (fs > 0) el.style.setProperty('font-size', (fs * 2) + 'px', 'important');
      if (lh.endsWith('px')) el.style.setProperty('line-height', (parseFloat(lh) * 2) + 'px', 'important');
    }
  } else {
    for (const [el, fs, fp, lh, lp] of window.__ltSaved || []) {
      if (fs) el.style.setProperty('font-size', fs, fp); else el.style.removeProperty('font-size');
      if (lh) el.style.setProperty('line-height', lh, lp); else el.style.removeProperty('line-height');
    }
    window.__ltSaved = null;
  }
}"""

OUTLINE = r"""(ids) => { for (const id of ids) { const el = window.__lt && window.__lt.els.get(id); if (el) { el.style.outline = '3px solid #d70015'; el.style.outlineOffset = '1px'; } } }"""
FRAMES = "() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))"

results, fails, shots = [], [], [0]
summary = {}


def allowed(finding, kind, exc):
    """True when an exception for this page covers this problem."""
    return any(kind in exc[i].get("checks", list(KINDS)) for i in finding.get("exc", []))


def note(kind, what, text, label, width):
    e = summary.setdefault((kind, what), {"text": text, "where": []})
    e["where"].append(f"{label}@{width}")


def settle(page):
    """The store has loaded, no screen is still downloading, the web font is in, and images have stopped moving things."""
    page.wait_for_function("""() => { const r = document.getElementById('root');
      return !!r && !r.querySelector('.boot, .route-wait') && r.innerText.trim().length > 20; }""", timeout=15000)
    try:
        page.wait_for_load_state("networkidle", timeout=4000)
    except Exception:
        pass
    page.evaluate("document.fonts.ready.then(() => true)")
    page.evaluate(FRAMES)


def check_page(page, path, width, label):
    """Measure one page as it is, then at 200% text (390px), then with every word 40% longer. Returns the problem count."""
    exc = [e for e in EXC if in_scope(e.get("pages"), path) and (not e.get("widths") or width in e["widths"])]
    sels = [e["selector"] for e in exc]
    where = f"{label} at {width}px"
    problems, marked = [], []

    before = {f["key"]: f for f in page.evaluate(FIND, {"exc": sels})}

    if width == TEXT_200_WIDTH:
        start = [b for b in page.evaluate(BUTTONS, {"sel": PRIMARY, "exc": sels}) if b["left"] >= -1 and b["right"] <= b["vw"] + 1]
        page.evaluate(TEXT200, True); page.evaluate(FRAMES)
        now = {b["id"]: b for b in page.evaluate(BUTTONS, {"sel": PRIMARY, "exc": sels})}
        for b in start:
            a = now.get(b["id"])
            if a is None:
                continue  # hidden at 200% (a menu closed, say): nothing on screen to scroll to
            if (a["left"] < -1 or a["right"] > a["vw"] + 1) and not allowed(a, "text200", exc):
                problems.append(f"{where}, text at 200%: the primary button \"{b['text']}\" ({b['desc']}) spans {a['left']:.0f} to "
                                f"{a['right']:.0f}px on a {a['vw']}px screen" + (f"; the page scrolls sideways by {a['scroll']}px" if a["scroll"] > 1 else ""))
                note("text200", b["desc"], b["text"], label, width); marked.append(b["id"])
        page.evaluate(TEXT200, False); page.evaluate(FRAMES)

    changed = page.evaluate(LENGTHEN, {"factor": EXPANSION, "keep": KEEP})
    page.evaluate(FRAMES)
    after = page.evaluate(FIND, {"exc": sels})
    for f in after:
        if f["key"] in before or allowed(f, f["kind"], exc):
            continue
        how = f" (cut off by {f['by']})" if f.get("by") else ""
        problems.append(f"{where}: {KINDS[f['kind']]}: \"{f['text']}\" ({f['desc']}){how}")
        note(f["kind"], f["desc"], f["text"], label, width)
        marked += [f["id"]] + ([f["other"]] if f.get("other") else [])
    if changed < SHORT_PAGES.get(label, 3):
        problems.append(f"{where}: only {changed} piece(s) of text were made longer; the page may not have drawn")

    if problems and not DISCOVER:
        fails.extend(problems)
        if shots[0] < SHOTS:
            shots[0] += 1
            safe = re.sub(r"[^a-z0-9]+", "-", f"{label}-{width}".lower()).strip("-")
            try:
                page.evaluate(OUTLINE, [i for i in marked if i])
                page.screenshot(path=f"{OUT}/longtext-fail-{shots[0]:02d}-{safe}.png", full_page=True)
            except Exception:
                pass
    results.append(f"{'FAIL' if problems and not DISCOVER else 'OK  '}  {where}" + (f" ({len(problems)} problem(s))" if problems else ""))
    if problems and DISCOVER:
        fails.extend(problems)
    return len(problems)


# CC-671: the saved demo with exactly `n` unread alerts for Guardian. Every other alert is kept as read, so the alert
# rules know they've already gone out and add nothing. Alerts here are made up and say nothing about anyone's health.
# Pages that say only this much on purpose: a sitter link that has ended is a heading and one line (CC-604).
SHORT_PAGES = {"/sitter/not-a-real-code": 2}

SET_ALERTS = r"""(n) => {
  const s = JSON.parse(localStorage.getItem('circle-care-demo'));
  for (const a of s.alerts) a.read = [...a.to];
  const at = s.alerts.length ? s.alerts[0].at : new Date().toISOString();
  for (let i = 0; i < n; i++) s.alerts.push({ id: 'badge-' + i, key: 'badge-' + i, at, to: ['guardian'], severity: 'info', title: 'Dummy alert ' + (i + 1), detail: 'A dummy alert for this check.', read: [] });
  localStorage.setItem('circle-care-demo', JSON.stringify(s));
}"""
BADGE = r"""() => { const e = document.querySelector('.icon-btn .dot-count'); if (!e) return null; const r = e.getBoundingClientRect(), s = getComputedStyle(e, '::after');
  const c = document.createElement('canvas').getContext('2d'); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  return { shown: e.dataset.count, name: e.closest('a').getAttribute('aria-label'), left: r.left, right: r.right, width: e.clientWidth, height: r.height,
           text: c.measureText(e.dataset.count).width, line: parseFloat(s.fontSize), vw: document.documentElement.clientWidth }; }"""


def alert_counts(b, opts, t0):
    """CC-671: the alert count with 10 and with 100 alerts, at 390px."""
    ctx = b.new_context(viewport={"width": TEXT_200_WIDTH, "height": 844}, **opts)
    # Without Web Crypto the demo saves itself as plain JSON, so this check can set the alerts exactly.
    ctx.add_init_script("Object.defineProperty(Crypto.prototype, 'subtle', { get: () => undefined })")
    page = ctx.new_page(); page.clock.set_system_time(t0)
    page.goto(B + "/app/sign-in/guardian"); page.get_by_role("button", name="Continue").click()
    page.get_by_label("6-digit code").fill("482913"); page.get_by_role("button", name="Sign in").click()
    page.wait_for_url("**/app/guardian", timeout=8000); page.wait_for_timeout(600)
    d = page.get_by_role("dialog", name="Getting started")
    if d.count(): d.get_by_role("button", name="Skip").click()
    page.wait_for_timeout(600)
    for n in (10, 100):
        page.goto(B[:-2] + "/manifest.webmanifest")  # the same address with no app running, so nothing saves over the change
        page.evaluate(SET_ALERTS, n)
        page.goto(B + "/app/guardian"); settle(page)
        label = f"/app/guardian with {n} alerts"
        for size in ("normal", "200%"):
            if size == "200%":
                page.evaluate(TEXT200, True)
                page.add_style_tag(content=".dot-count { font-size: 24px !important; }")
                page.evaluate(FRAMES)
            m = page.evaluate(BADGE)
            # The demo can raise an alert of its own while this runs (a dose falls due), so the badge is held to the count
            # the button reads out, which has to be the alerts put in, or a few more.
            count = int(re.search(r", (\d+) unread", m["name"]).group(1)) if m and re.search(r", (\d+) unread", m["name"]) else -1
            ok = n <= count <= n + 5 and m["shown"] == ("99+" if count > 99 else str(count)) and m["text"] <= m["width"] + 0.5 and m["line"] <= m["height"] + 1 \
                and m["left"] >= -1 and m["right"] <= m["vw"] + 1
            results.append(f"{'OK  ' if ok else 'FAIL'}  {label}, {size} text")
            if not ok:
                fails.append(f"{label}, {size} text: the count on the bell is wrong or doesn't fit its badge: {m}")
        page.goto("about:blank"); page.goto(B + "/app/guardian"); settle(page)
        check_page(page, "/app/guardian", TEXT_200_WIDTH, label)
    ctx.close()


def run():
    pages, signed_out = sweep_pages()
    T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        # Reduced motion, so nothing is mid-animation while it's measured.
        opts = dict(timezone_id="America/New_York", locale="en-US", reduced_motion="reduce", service_workers="block",
                    bypass_csp=True)  # the page's CSP blocks string scripts, and the measuring runs as one, as in a11y.py
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, **opts)

        def new_page(context=ctx):
            q = context.new_page(); q.clock.set_system_time(T0); return q

        def open_at(q, path, width):
            q.set_viewport_size({"width": width, "height": HEIGHTS.get(width, 900)})
            q.goto("about:blank"); q.goto(B + path)
            settle(q)

        pg = new_page()
        pg.goto(B + "/app"); pg.wait_for_timeout(500)
        # Sign in all four the way a11y.py does.
        for who in ["guardian", "caregiver", "family"]:
            pg.goto(B + f"/app/sign-in/{who}"); pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill("482913"); pg.get_by_role("button", name="Sign in").click(); pg.wait_for_timeout(800)
            d = pg.get_by_role("dialog", name="Getting started")
            if d.count(): d.get_by_role("button", name="Skip").click()
        pg.goto(B + "/app/sign-in/elder"); pg.get_by_role("button", name="Sign in with Face ID").click()
        pg.wait_for_url("**/app/elder", timeout=8000); pg.wait_for_timeout(600)
        d = pg.get_by_role("dialog", name="Getting started")
        if d.count(): d.get_by_role("button", name="Skip").click()
        pg.close()

        for path in pages:
            page = new_page()
            for w in WIDTHS:
                try:
                    open_at(page, path, w)
                    check_page(page, path, w, path)
                except Exception as e:
                    fails.append(f"{path} at {w}px: ERR {str(e).splitlines()[0][:160]}"); results.append(f"ERR   {path} at {w}px")
            page.close()
        so = b.new_context(viewport={"width": 1280, "height": 900}, **opts)
        for path in signed_out:
            page = new_page(so)
            for w in WIDTHS:
                try:
                    open_at(page, path, w)
                    check_page(page, path, w, f"{path} (signed out)")
                except Exception as e:
                    fails.append(f"{path} at {w}px: ERR {str(e).splitlines()[0][:160]}"); results.append(f"ERR   {path} at {w}px")
            page.close()
        so.close()
        try:
            alert_counts(b, opts, T0)
        except Exception as e:
            fails.append(f"alert counts: ERR {str(e).splitlines()[0][:200]}"); results.append("ERR   alert counts")
        b.close()


if __name__ == "__main__":
    run()
    print("\n".join(results))
    if summary:
        # One line per problem, with every screen and width it shows on, so a long run reads at a glance.
        print("\nSummary (kind | element | screens | text | where):")
        for (kind, what), e in sorted(summary.items(), key=lambda kv: (kv[0][0], -len(kv[1]["where"]))):
            print(f"LTX|{kind}|{what}|{len(e['where'])}|{e['text']}|{' '.join(e['where'][:12])}")
        # Ready to paste into longtext-exceptions.json, for anything that is fine as it is. Write the reason.
        print("\nSuggested longtext-exceptions.json entries, only for what is fine as it is (fix the rest):")
        for (kind, what), e in sorted(summary.items()):
            screens = sorted({w.rsplit("@", 1)[0].replace(" (signed out)", "") for w in e["where"]})
            print("  " + json.dumps({"pages": screens, "selector": what, "checks": [kind], "reason": "Why this is fine: ..."}))
    if fails:
        print("\nWhat longer text breaks:" if not DISCOVER else "\nWhat longer text breaks (discovery run: not failing):")
        print("\n".join("  " + f for f in fails))
    checked = len([r for r in results if not r.startswith("ERR")])
    print(f"\n{checked} page views checked, {len(fails)} problem(s)")
    sys.exit(0 if DISCOVER else (1 if fails else 0))
