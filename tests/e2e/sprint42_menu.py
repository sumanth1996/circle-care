"""Sprint 42 "Market-Ready Polish": browser tests for CC-330, Guardian's menu in five groups instead of 27 links.

Runs against the production build, like e2e.py (no server needed):
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint42_menu.py

Everyone here is a fictional demo profile. On a desktop, Guardian's side menu shows Home, Approvals and Chat, then the
Care, Circle and Records groups, then one "Plan ahead and more tools" link, then Privacy Center and Settings, with
nothing collapsed. That link opens a page that lists every tool from the old menu, grouped, and a search box that
filters as you type, says when nothing matches and keeps the search when you come back. On a phone the tab bar has five
labelled tabs (Home, Health, Calendar, Chat, More) on frosted glass; Approvals moved behind More, which carries its
count. A keyboard user sees a focus ring on every menu link and tab. Each screen gets an axe pass.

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
# A Wednesday at 4:30 PM in New York, as in a11y.py.
T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
DESKTOP = {"width": 1280, "height": 900}
PHONE = {"width": 390, "height": 844}
TOOLS = "Plan ahead and more tools"
BLUE = "rgb(0, 102, 204)"  # var(--blue)

# Every tool in Guardian's menu before CC-330, by route and name. None may get lost.
OLD_MENU = [
    ("/app/guardian", "Home"), ("/app/guardian/health", "Health"), ("/app/guardian/calendar", "Calendar"),
    ("/app/guardian/chat", "Chat"), ("/app/guardian/approvals", "Approvals"), ("/app/guardian/meds", "Medications"),
    ("/app/guardian/schedule", "Shift schedule"), ("/app/guardian/rota", "Rota & coverage"), ("/app/guardian/circle", "Care circle"),
    ("/app/guardian/feed", "Activity"), ("/app/guardian/digest", "Weekly digest"), ("/app/guardian/help", "Help board"),
    ("/app/guardian/coming-home", "Coming home"), ("/app/guardian/questions", "Visit questions"), ("/app/guardian/calls", "Call log"),
    ("/app/guardian/about-me", "What matters to Elder"), ("/app/guardian/memory-aids", "Memory aids"), ("/app/guardian/away", "Away mode"),
    ("/app/guardian/breaks", "Weekly break"), ("/app/guardian/plan-b", "Plan B"), ("/app/guardian/family-decisions", "Family decisions"),
    ("/app/guardian/care-check", "3-month check"), ("/app/guardian/tasks", "Care tasks"), ("/app/guardian/notes", "Notes & documents"),
    ("/app/guardian/card", "Emergency card"), ("/app/guardian/privacy", "Privacy Center"), ("/app/guardian/settings", "Settings"),
]
SIDE_ORDER = ["Home", "Approvals", "Chat", "Care", "Circle", "Records", TOOLS, "Privacy Center", "Settings"]
GROUPS = {
    "Care": ["Health", "Medications", "Calendar", "Care tasks", "Checklists"],  # Sprint 51, CC-493
    "Circle": ["Care circle", "Shift schedule", "Rota & coverage", "Family by text", "Visits", "Help board"],
    "Records": ["Notes & documents", "Emergency card", "Activity", "Weekly digest"],
}
TOOL_SECTIONS = ["Plan ahead", "More tools", "Everyday", "Care", "Circle", "Records", "Privacy and settings"]

# The side menu's entries, top to bottom: a link's name, or a group's title for the links under it.
SIDE_ENTRIES = r"""(aside) => [...aside.querySelector('nav').children].flatMap((c) =>
  c.matches('.side-group') ? [c.querySelector('.side-group-title').textContent.trim()]
  : [...c.querySelectorAll(':scope > li > a .grow')].map((s) => s.textContent.trim()))"""
# Where focus is and how its ring looks.
FOCUSED = r"""() => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const s = getComputedStyle(el);
  return { side: !!el.closest('aside[aria-label="Sections"] nav'), tabs: !!el.closest('nav[aria-label="Tabs"]'),
           name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 60), visible: el.matches(':focus-visible'),
           style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: parseFloat(s.outlineOffset) };
}"""
# Each tab's icon and label boxes, to check the label sits under the icon and shows.
TAB_BOXES = r"""(bar) => [...bar.querySelectorAll(':scope > .tab')].map((t) => {
  const i = t.querySelector('.tab-icon').getBoundingClientRect(), l = t.querySelector('.tab-label').getBoundingClientRect();
  return { label: t.querySelector('.tab-label').textContent.trim(), iconBottom: i.bottom, labelTop: l.top, labelHeight: l.height, labelWidth: l.width };
})"""
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s42-menu-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport=DESKTOP, timezone_id="America/New_York", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(T0)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)
        pg.locator("main#main").wait_for()

    def axe(label):
        # Let a sheet rise fully: mid-animation text is faded and fails contrast.
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def signin(persona):
        pg.goto("about:blank")
        pg.goto(B + f"/app/sign-in/{persona}")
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

    def side():
        return pg.get_by_role("complementary", name="Sections")

    def check_ring(f, where):
        assert f["visible"], f"{where}: \"{f['name']}\" has focus but no :focus-visible"
        assert f["style"] != "none" and f["width"] >= 2, f"{where}: \"{f['name']}\" shows no focus ring ({f['style']} {f['width']}px)"
        assert f["color"] == BLUE, f"{where}: \"{f['name']}\" ring is {f['color']}, not the action blue"
        assert f["offset"] >= 1, f"{where}: \"{f['name']}\" ring has no offset"

    # ---------------- AC1: the side menu on a desktop ----------------

    def side_menu_order():
        pg.set_viewport_size(DESKTOP)
        signin("guardian")
        menu = side()
        expect(menu).to_be_visible()
        order = menu.evaluate(SIDE_ENTRIES)
        assert order == SIDE_ORDER, f"side menu reads {order}"
        for title, names in GROUPS.items():
            group = menu.get_by_role("list", name=title, exact=True)
            expect(group.get_by_role("link")).to_have_count(len(names))
            for n in names:
                expect(group.get_by_role("link", name=n, exact=True)).to_be_visible()
        # Approvals keeps its count, read out with its name.
        expect(menu.get_by_role("link", name=re.compile(r"^Approvals, \d+ waiting$"))).to_be_visible()
        # Nothing is collapsed: every link in the side menu shows.
        links = menu.get_by_role("link")
        assert links.count() == len(SIDE_ORDER) - 3 + sum(len(n) for n in GROUPS.values()), f"{links.count()} links in the side menu"
        for link in links.all():
            expect(link).to_be_visible()
        axe("Guardian's home with the grouped side menu")
        pg.screenshot(path=f"{OUT}/s42-menu-desktop.png")
    step("CC-330 AC1 desktop side menu: Home, Approvals, Chat, Care, Circle, Records, Plan ahead and more tools, Privacy Center, Settings", side_menu_order)

    # ---------------- AC2: every tool, searchable ----------------

    def tools_page_lists_everything():
        side().get_by_role("link", name=TOOLS).click()
        pg.wait_for_url("**/app/guardian/tools")
        main = pg.get_by_role("main")
        expect(main.get_by_role("heading", level=1, name=TOOLS)).to_be_visible()
        expect(main.get_by_role("searchbox", name="Search tools")).to_be_visible()
        expect(side().get_by_role("link", name=TOOLS)).to_have_attribute("aria-current", "page")
        headings = [h.strip() for h in main.get_by_role("heading", level=2).all_inner_texts()]
        assert headings == TOOL_SECTIONS, f"tool groups read {headings}"
        for route, label in OLD_MENU:
            row = main.locator(f'a.tools-row[href="#{route}"]')
            expect(row).to_have_count(1)
            expect(row.locator(".menu-label")).to_have_text(label)
        assert main.locator("a.tools-row").count() >= len(OLD_MENU), "fewer tools than the old menu had"
        # Each tool is named by its title, with its one line as the description.
        away = main.get_by_role("link", name="Away mode. Your away dates and who covers", exact=True)
        expect(away.locator(".tools-hint")).to_have_text("Your away dates and who covers")
        axe("Plan ahead and more tools")
        pg.screenshot(path=f"{OUT}/s42-menu-tools.png", full_page=True)
    step("CC-330 AC2 Plan ahead and more tools lists every tool from the old menu, grouped", tools_page_lists_everything)

    def search_filters():
        main = pg.get_by_role("main")
        box = main.get_by_role("searchbox", name="Search tools")
        everything = main.locator("a.tools-row").count()
        box.press_sequentially("away", delay=40)
        expect(main.get_by_role("link", name=re.compile(r"^Away mode\."))).to_be_visible()
        expect(main.get_by_role("link", name=re.compile(r"^Medications\b"))).to_have_count(0)
        expect(pg.get_by_role("status").filter(has_text=re.compile(r"(match|matches) .away.$"))).to_have_count(1)
        box.fill("pills")
        expect(main.get_by_role("link", name=re.compile(r"^Medications\b"))).to_be_visible()
        # Sprint 50 added "What pills look like", which matches too.
        expect(main.get_by_role("link", name=re.compile(r"^What pills look like\b"))).to_be_visible()
        expect(main.locator("a.tools-row")).to_have_count(2)
        # The search stays in the address, so Back from a tool comes back to the same results.
        box.fill("away")
        pg.wait_for_url(re.compile(r"/app/guardian/tools\?q=away$"))
        main.get_by_role("link", name=re.compile(r"^Away mode\.")).click()
        pg.wait_for_url("**/app/guardian/away")
        # While a tool from behind the link is open, the link shows it.
        expect(side().get_by_role("link", name=TOOLS)).to_have_class(re.compile(r"\bwithin\b"))
        pg.go_back()
        pg.wait_for_url(re.compile(r"/app/guardian/tools\?q=away$"))
        expect(box).to_have_value("away")
        expect(main.get_by_role("link", name=re.compile(r"^Away mode\."))).to_be_visible()
        # Nothing matches: it says so and offers to clear the search.
        box.fill("zzzz")
        expect(main.get_by_text("No tools match “zzzz”. Check the spelling, or try one word such as medicines.")).to_be_visible()
        expect(main.locator("a.tools-row")).to_have_count(0)
        axe("Plan ahead and more tools, nothing found")
        main.get_by_role("button", name="Clear search").click()
        expect(box).to_have_value("")
        expect(box).to_be_focused()
        expect(main.locator("a.tools-row")).to_have_count(everything)
    step("CC-330 AC2 the search filters as you type, keeps the search on Back and says when nothing matches", search_filters)

    # ---------------- AC4: focus on a desktop ----------------

    def keyboard_side_menu():
        go("/app/guardian")
        total = side().get_by_role("link").count()
        pg.evaluate("document.activeElement && document.activeElement.blur()")
        seen = []
        for _ in range(total + 40):
            pg.keyboard.press("Tab")
            f = pg.evaluate(FOCUSED)
            if f and f["side"]:
                check_ring(f, "side menu")
                seen.append(f["name"])
            elif seen:
                break
        assert len(seen) == total, f"Tab reached {len(seen)} of {total} side menu links: {seen}"
        assert seen[0] == "Home" and seen[-1] == "Settings", f"Tab order in the side menu: {seen}"
    step("CC-330 AC4 Tab reaches every side menu link in order, each with a visible blue ring", keyboard_side_menu)

    # ---------------- AC3: the phone tab bar ----------------

    def phone_tab_bar():
        pg.set_viewport_size(PHONE)
        go("/app/guardian")
        expect(side()).to_be_hidden()
        bar = pg.get_by_role("navigation", name="Tabs")
        expect(bar).to_be_visible()
        expect(bar.locator(":scope > a, :scope > button")).to_have_count(5)
        boxes = bar.evaluate(TAB_BOXES)
        assert [t["label"] for t in boxes] == ["Home", "Health", "Calendar", "Chat", "More"], f"tabs read {[t['label'] for t in boxes]}"
        for t in boxes:
            assert t["labelHeight"] > 0 and t["labelWidth"] > 0, f"{t['label']}: its label doesn't show"
            assert t["labelTop"] >= t["iconBottom"] - 1, f"{t['label']}: its label isn't under the icon"
        expect(bar.get_by_role("link", name="Approvals")).to_have_count(0)
        look = bar.evaluate("""(el) => { const s = getComputedStyle(el);
            return { bg: s.backgroundColor, filter: s.backdropFilter || s.webkitBackdropFilter, top: parseFloat(s.borderTopWidth), bottom: el.getBoundingClientRect().bottom }; }""")
        assert look["bg"] == "rgba(255, 255, 255, 0.68)", f"tab bar background is {look['bg']}"
        assert "blur(24px)" in look["filter"] and "saturate(1.6)" in look["filter"], f"tab bar backdrop is {look['filter']}"
        assert look["top"] > 0, "tab bar has no top edge"
        assert abs(look["bottom"] - PHONE["height"]) < 1, "tab bar isn't at the bottom of the screen"
        axe("Guardian's home on a phone")
        pg.screenshot(path=f"{OUT}/s42-menu-phone.png")
    step("CC-330 AC3 phone: five labelled tabs, Home, Health, Calendar, Chat and More, on frosted glass", phone_tab_bar)

    def more_has_approvals():
        bar = pg.get_by_role("navigation", name="Tabs")
        more = bar.get_by_role("button", name=re.compile(r"^More"))
        # The name lists every count behind More, Approvals first, such as "More, 2 waiting in Approvals, 1 new in Care supplies".
        label = more.get_attribute("aria-label") or ""
        m = re.fullmatch(r"More, (\d+) waiting in Approvals((?:, \d+ [a-z ]+ in [A-Za-z ]+)*)", label)
        assert m, f"the More tab is named {label!r}, without the Approvals count first"
        n = m.group(1)
        total = sum(int(x) for x in re.findall(r"(\d+) [a-z ]+ in ", label))
        expect(more.locator(".dot-count")).to_have_attribute("data-count", str(total) if total < 100 else "99+")  # CC-671
        more.click()
        sheet = pg.get_by_role("dialog", name="More")
        approvals = sheet.get_by_role("link", name=f"Approvals, {n} waiting", exact=True)
        expect(approvals).to_be_visible()
        expect(approvals.locator(".menu-badge")).to_have_text(n)
        expect(approvals).to_be_focused()  # the sheet takes focus, on its first row
        for title in GROUPS:
            expect(sheet.get_by_role("heading", name=title, exact=True)).to_be_visible()
        for on_bar in ["Home", "Health", "Calendar", "Chat"]:
            expect(sheet.get_by_role("link", name=on_bar, exact=True)).to_have_count(0)
        for name in ["Medications", "Care circle", "Notes & documents", TOOLS, "Privacy Center", "Settings"]:
            expect(sheet.get_by_role("link", name=name, exact=True)).to_be_visible()
        axe("Guardian's More sheet")
        pg.screenshot(path=f"{OUT}/s42-menu-more.png")
        approvals.click()
        pg.wait_for_url("**/app/guardian/approvals")
        expect(sheet).to_have_count(0)
        expect(more).to_have_class(re.compile(r"\bactive\b"))  # More reads as the current tab
        # The tools page is one row away on a phone too.
        more.click()
        sheet.get_by_role("link", name=TOOLS, exact=True).click()
        pg.wait_for_url("**/app/guardian/tools")
        expect(pg.get_by_role("heading", level=1, name=TOOLS)).to_be_visible()
        axe("Plan ahead and more tools on a phone")
    step("CC-330 AC3 phone: More carries the Approvals count and shows Approvals first, with its badge", more_has_approvals)

    # ---------------- AC4: focus on a phone ----------------

    def keyboard_tab_bar():
        go("/app/guardian")
        pg.evaluate("document.activeElement && document.activeElement.blur()")
        seen = []
        for _ in range(400):  # everything on Guardian's home comes before the tab bar
            pg.keyboard.press("Tab")
            f = pg.evaluate(FOCUSED)
            if f and f["tabs"]:
                check_ring(f, "tab bar")
                seen.append(f["name"])
            elif seen:
                break
        assert len(seen) == 5, f"Tab reached {len(seen)} of 5 tabs: {seen}"
        assert seen[-1].startswith("More"), f"the last tab reached is {seen[-1]}"
        # More opens from the keyboard, focus goes into the sheet, and Escape brings it back to More.
        # Step back onto More, whether focus left the page or wrapped to its top.
        for _ in range(3):
            pg.keyboard.press("Shift+Tab")
            f = pg.evaluate(FOCUSED)
            if f and f["tabs"]:
                break
        assert f and f["name"].startswith("More"), f"Shift+Tab after the tab bar lands on {f and f['name']}"
        pg.keyboard.press("Enter")
        sheet = pg.get_by_role("dialog", name="More")
        expect(sheet).to_be_visible()
        f = pg.evaluate(FOCUSED)
        assert f and f["name"].startswith("Approvals"), f"focus after opening More is on {f and f['name']}"
        check_ring(f, "More sheet")
        pg.keyboard.press("Escape")
        expect(sheet).to_have_count(0)
        expect(pg.get_by_role("navigation", name="Tabs").get_by_role("button", name=re.compile(r"^More"))).to_be_focused()
    step("CC-330 AC4 phone: Tab reaches all five tabs with a visible ring; More opens and closes from the keyboard", keyboard_tab_bar)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
