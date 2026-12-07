"""CC-325 "Every page's text sizes checked against the design": browser tests for text sizes.

Runs against the production build, like a11y.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/textsizes.py
The account screens need the real server, so CI runs them in a second pass:
    E2E_BASE=http://127.0.0.1:4180 TEXTSIZE_ACCOUNTS_ONLY=1 python tests/e2e/textsizes.py

Everyone here is a fictional demo profile. The pages are the ones the accessibility sweep opens: this suite reads the
page lists straight out of a11y.py, so a screen added there is size-checked here too. Each page opens at 390px and
1280px wide and every visible text on it is measured in the browser, the way the reader sees it:

- Named roles (type-scale.json): each text role measures within 0.5px of its design size. The homepage's sizes come
  from the Full Circle design canvas; every other page uses the shared type scale in styles.css; Elder's screens
  scale from her text-size setting.
- Every other visible text uses a size on the type scale.
- No text is under 12px.
Anything that is allowed to differ is listed in text-size-exceptions.json with a reason, the same pattern as
tap-target-exceptions.json. A failure names the page, the width, the text, the measured size and the design size, and
saves a full-page screenshot in tests/e2e/out/.

The homepage is checked again with Larger text on (reading text 1.22 times, fine print still smaller than body text),
and Elder's screens again at her smallest text size.

TEXTSIZE_DISCOVER=1 measures and writes out/textsizes-discovery.json without failing, to see every size in use.

Exits with 1 if any check fails, so CI can gate on it.
"""
import ast
import datetime
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
ACCOUNTS = os.environ.get("E2E_BASE") is not None
ACCOUNTS_ONLY = ACCOUNTS and os.environ.get("TEXTSIZE_ACCOUNTS_ONLY") == "1"
DISCOVER = os.environ.get("TEXTSIZE_DISCOVER") == "1"
WIDTHS = [(390, 844), (1280, 900)]
SPEC = json.load(open(os.path.join(HERE, "type-scale.json")))
EXC = json.load(open(os.path.join(HERE, "text-size-exceptions.json")))["exceptions"]
SHOTS = 25  # full-page screenshots kept for failures, so a bad run can't fill the disk


def sweep_pages():
    """The page lists from a11y.py, read without running it: signed-in pages, signed-out pages, account pages."""
    tree = ast.parse(open(os.path.join(HERE, "a11y.py")).read())
    found = {"pages": [], "signed_out": [], "accounts": []}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) \
                and node.targets[0].id in ("pages", "signed_out") and isinstance(node.value, ast.List):
            found[node.targets[0].id] = ast.literal_eval(node.value)
    for node in ast.walk(tree):  # the account screens are added with `pages += [...]` when the server is up
        if isinstance(node, ast.AugAssign) and isinstance(node.target, ast.Name) and node.target.id == "pages" \
                and isinstance(node.value, ast.List):
            found["accounts"] += ast.literal_eval(node.value)
    assert found["pages"] and found["signed_out"], "couldn't read the page lists from a11y.py"
    return found["pages"], found["signed_out"], found["accounts"]


def in_scope(scope, path):
    """A spec or exception entry's pages: a list of paths, or site (the website), app, elder, homepage, *.
    A leading ! means every page but those, as in !elder."""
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


# Every visible text on the page, and every named role, measured the way the reader sees it.
COLLECT = r"""({exc, roles}) => {
  const cls = (el) => ((typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal)) || '')
    .trim().split(/\s+/).filter(Boolean);
  const desc = (el) => {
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
  const text = (el) => ((el.value !== undefined && typeof el.value === 'string' && el.value) || el.placeholder
    || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const fields = ['INPUT', 'TEXTAREA', 'SELECT'];
  const items = [];
  for (const el of document.querySelectorAll('body *')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) continue;
    let has = false;
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { has = true; break; }
    if (!has && !(fields.includes(el.tagName) && !['hidden', 'checkbox', 'radio', 'range', 'color', 'file'].includes(el.type))) continue;
    if (!seen(el)) continue;
    const ex = exc.findIndex((sel) => { try { return !!el.closest(sel); } catch (e) { return false; } });
    items.push({ size: parseFloat(getComputedStyle(el).fontSize), desc: desc(el), text: text(el), exc: ex });
  }
  const measured = roles.map((sel) => [...document.querySelectorAll(sel)].filter(seen)
    .map((el) => ({ size: parseFloat(getComputedStyle(el).fontSize), text: text(el), exc: exc.findIndex((s) => { try { return !!el.closest(s); } catch (e) { return false; } }) })));
  return { items, roles: measured, body: parseFloat(getComputedStyle(document.body).fontSize) };
}"""

results, fails, shots = [], [], [0]
discovery = []
# Every problem once, with the pages it shows on, for the summary at the end of the run.
summary = {}


def note(kind, what, size, want, text, label, width):
    e = summary.setdefault((kind, what, size, want), {"text": text, "where": []})
    e["where"].append(f"{label}@{width}")


def near(a, b, tol):
    return abs(a - b) <= tol


def role_size(role, width, base=None, scale=1.0):
    """A role's design size at this width: a fixed px size, or a multiple of Elder's base size."""
    if "x" in role:
        return round(base * role["x"], 2)
    px = role["px"]
    v = px[str(width)] if isinstance(px, dict) else px
    return round(v * (scale if role.get("larger") else 1.0), 2)


def allowed(path, width, base):
    """The sizes on the type scale for this page and width: the shared scale, the page's roles, and on Elder's screens
    every multiple of her base size that her screens use."""
    sizes = set(SPEC["scale"]["px"])
    for role in SPEC["roles"]:
        if in_scope(role.get("pages"), path):
            sizes.add(role_size(role, width))
    if base is not None and in_scope("elder", path):
        sizes |= {round(base * m, 2) for m in SPEC["elder"]["multipliers"]}
    return sizes


def check_page(pg, path, width, label, base=None, scale=1.0, roles_only=False):
    """Measure one page at one width and check it. Returns the number of problems found."""
    exc = [e for e in EXC if in_scope(e.get("pages"), path) and (not e.get("widths") or width in e["widths"])]
    roles = [r for r in SPEC["roles"] if in_scope(r.get("pages"), path)]
    if base is not None and in_scope("elder", path):
        roles += [dict(r, pages="elder") for r in SPEC["elder"]["roles"]]
    if scale != 1.0:
        roles = [r for r in roles if r.get("larger")]
    data = pg.evaluate(COLLECT, {"exc": [e["selector"] for e in exc], "roles": [r["selector"] for r in roles]})
    where = f"{label} at {width}px"
    problems = []
    if DISCOVER:
        discovery.append({"page": label, "width": width, "base": base, "scale": scale, "body": data["body"],
                          "items": data["items"], "problems": problems,
                          "roles": [{"role": r["role"], "selector": r["selector"], "design": role_size(r, width, base, scale),
                                     "measured": m} for r, m in zip(roles, data["roles"])]})
    for role, found in zip(roles, data["roles"]):
        want = role_size(role, width, base, scale)
        found = [m for m in found if m["exc"] < 0 or "role" not in exc[m["exc"]].get("checks", ["role"])]
        if not found and role.get("required") and in_scope(role.get("required"), path):
            problems.append(f"{where}: {role['role']} ({role['selector']}) isn't on the page")
            note("missing", role["selector"], 0, 0, role["role"], label, width)
        for m in found:
            if not near(m["size"], want, 0.5):
                problems.append(f"{where}: {role['role']} \"{m['text']}\" is {m['size']:g}px; the design size is {want:g}px")
                note("role", role["selector"], m["size"], want, m["text"], label, width)
    if not roles_only:
        ok = allowed(path, width, base)
        if scale != 1.0:
            # With Larger text on, reading text grows 1.22 times and everything else keeps its standard size.
            ok = ok | {round(s * scale, 2) for s in ok}
        off = {}
        for it in data["items"]:
            checks = exc[it["exc"]].get("checks", ["floor", "scale"]) if it["exc"] >= 0 else []
            if it["size"] < 12 - 0.01 and "floor" not in checks:
                problems.append(f"{where}: \"{it['text']}\" ({it['desc']}) is {it['size']:g}px, under the 12px floor")
                note("floor", it["desc"], it["size"], 12, it["text"], label, width)
            elif not any(near(it["size"], s, 0.05) for s in ok) and "scale" not in checks:
                off.setdefault((it["desc"], it["size"]), it["text"])
        for (d, size), t in off.items():
            nearest = min(ok, key=lambda s: abs(s - size))
            problems.append(f"{where}: \"{t}\" ({d}) is {size:g}px, which isn't on the type scale (nearest {nearest:g}px)")
            note("scale", d, size, nearest, t, label, width)
    if problems and not DISCOVER:
        fails.extend(problems)
        if shots[0] < SHOTS:
            shots[0] += 1
            safe = re.sub(r"[^a-z0-9]+", "-", f"{label}-{width}".lower()).strip("-")
            try: pg.screenshot(path=f"{OUT}/textsize-fail-{shots[0]:02d}-{safe}.png", full_page=True)
            except Exception: pass
    results.append(f"{'FAIL' if problems and not DISCOVER else 'OK  '}  {where}" + (f" ({len(problems)} problem(s))" if problems else ""))
    return len(problems)


def run():
    pages, signed_out, account_pages = sweep_pages()
    if ACCOUNTS_ONLY:
        pages, signed_out = [], []
    T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="America/New_York", locale="en-US")

        def new_page(context=ctx):
            q = context.new_page(); q.clock.set_system_time(T0); return q

        def open_at(q, path, width, height):
            q.set_viewport_size({"width": width, "height": height})
            q.goto("about:blank"); q.goto(B + path); q.wait_for_timeout(900)

        pg = new_page()
        pg.goto(B + "/app"); pg.wait_for_timeout(500)
        if pages:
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
        if ACCOUNTS:
            account_signin(pg)
            pages = pages + account_pages
        base_default = SPEC["elder"]["base"][SPEC["elder"]["default"]]
        pg.close()

        # AC2, AC3, AC5: every page the accessibility sweep opens, at 390px and 1280px.
        for path in pages:
            q = new_page()
            for w, h in WIDTHS:
                try:
                    open_at(q, path, w, h)
                    check_page(q, path, w, path, base=base_default)
                except Exception as e:
                    fails.append(f"{path} at {w}px: ERR {str(e).splitlines()[0][:160]}"); results.append(f"ERR   {path} at {w}px")
            q.close()
        if signed_out:
            so = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="America/New_York", locale="en-US")
            for path in signed_out:
                q = new_page(so)
                for w, h in WIDTHS:
                    try:
                        open_at(q, path, w, h)
                        check_page(q, path, w, f"{path} (signed out)")
                    except Exception as e:
                        fails.append(f"{path} at {w}px: ERR {str(e).splitlines()[0][:160]}"); results.append(f"ERR   {path} at {w}px")
                q.close()
            so.close()

        if not ACCOUNTS_ONLY:
            # AC4: Larger text on the homepage. Reading text is 1.22 times its standard size; fine print stays smaller.
            q = new_page()
            for w, h in WIDTHS:
                try:
                    open_at(q, "/", w, h)
                    q.get_by_role("button", name="Larger text").click()
                    expect(q.get_by_role("button", name="Standard text")).to_have_attribute("aria-pressed", "true")
                    q.wait_for_timeout(300)
                    check_page(q, "/", w, "/ (Larger text)", scale=SPEC["larger_text"])
                    fine = q.evaluate("[...document.querySelectorAll('.fine-print')].map(e => parseFloat(getComputedStyle(e).fontSize))")
                    body = q.evaluate("parseFloat(getComputedStyle(document.querySelector('.home-lede')).fontSize)")
                    if not fine or max(fine) >= body:
                        fails.append(f"/ (Larger text) at {w}px: fine print {max(fine or [0]):g}px isn't smaller than the intro line {body:g}px")
                    q.get_by_role("button", name="Standard text").click()
                except Exception as e:
                    fails.append(f"/ (Larger text) at {w}px: ERR {str(e).splitlines()[0][:160]}"); results.append(f"ERR   / (Larger text) at {w}px")
            q.close()

            # AC4: Elder's screens scale from her base size, at her smallest text size as well as Largest (above).
            small = SPEC["elder"]["smallest"]
            q = new_page()
            try:
                q.goto(B + "/app/elder/settings"); q.wait_for_timeout(600)
                q.get_by_role("radio", name=re.compile(SPEC["elder"]["labels"][small])).click(); q.wait_for_timeout(300)
                for path in [x for x in pages if in_scope("elder", x)]:
                    open_at(q, path, *WIDTHS[0])
                    check_page(q, path, WIDTHS[0][0], f"{path} (Elder's {small} text)", base=SPEC["elder"]["base"][small])
            except Exception as e:
                fails.append(f"Elder at her smallest text size: ERR {str(e).splitlines()[0][:160]}"); results.append("ERR   Elder smallest text")
            finally:
                try:
                    q.goto(B + "/app/elder/settings"); q.wait_for_timeout(600)
                    q.get_by_role("radio", name=re.compile(SPEC["elder"]["labels"][SPEC["elder"]["default"]])).click()
                except Exception: pass
                q.close()
        b.close()


def account_signin(pg):
    """The account screens need a signed-in guardian with two-step sign-in set up, as in a11y.py."""
    import time
    from totp_helper import Authenticator
    POST = """([url, body]) => fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'circle-care'}, body: JSON.stringify(body)})
        .then(async r => ({status: r.status, body: await r.json().catch(() => null)}))"""
    stamp = int(time.time())
    pg.evaluate(POST, ["/api/auth/signup", {"role": "guardian", "firstName": "Test", "lastName": "Guardian", "phone": "4155550143",
                                            "email": f"textsize.{stamp}@example.com", "password": "blue-heron-sunrise-42", "acceptTerms": True}])
    setup = pg.evaluate(POST, ["/api/auth/mfa/enrol/start", {}])
    done = pg.evaluate(POST, ["/api/auth/mfa/enrol/confirm", {"code": Authenticator(setup["body"]["secret"]).code()}])
    if done["status"] != 200:
        fails.append(f"account screens: two-step set-up answered {done['status']}")


if __name__ == "__main__":
    run()
    print("\n".join(results))
    if DISCOVER:
        json.dump(discovery, open(os.path.join(OUT, "textsizes-discovery.json"), "w"))
        sizes = {}
        for d in discovery:
            for it in d["items"]:
                sizes[it["size"]] = sizes.get(it["size"], 0) + 1
        print("\nSizes in use:", ", ".join(f"{k:g}px x{v}" for k, v in sorted(sizes.items())))
        print(f"\n{len(fails)} problem line(s) (discovery run: not failing)")
        sys.exit(0)
    if summary:
        # One line per problem, with every page and width it shows on, so a long run reads at a glance.
        print("\nSummary (kind | text or selector | measured px | design or nearest px | pages):")
        for (kind, what, size, want), e in sorted(summary.items(), key=lambda kv: (kv[0][0], -len(kv[1]["where"]))):
            print(f"TSZ|{kind}|{what}|{size:g}|{want:g}|{len(e['where'])}|{e['text']}|{' '.join(e['where'][:12])}")
    if fails:
        print("\nText sizes that miss the design:")
        print("\n".join("  " + f for f in fails))
    checked = len([r for r in results if not r.startswith("ERR")])
    print(f"\n{checked} page views checked, {len(fails)} problem(s)")
    sys.exit(1 if fails else 0)
