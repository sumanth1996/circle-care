"""Sprint 61: browser tests for Care Words, Item Links & Private Notes.

The care words page from the Help menu, with its search and polite count (CC-490); a listed care word in a note opening
its plain meaning in a small popover that Escape and a tap outside close, with the note's text unchanged (CC-489); Copy
link on a Help board task and the small card a pasted link shows in the family chat (CC-563); a link opened by someone
who can't see the item, and by someone signed out, who signs in first and goes on to it (CC-564); and My notes, with the
lock, the empty line, and Share with circle after a confirm that Cancel undoes (CC-567, CC-568). Every person is a
clearly labelled dummy profile. The rules behind each one are in src/__tests__/sprint61-data.test.ts; this file checks
that people can use the screens and that each passes axe. Kept lean: one scenario per story group, short waits only.

Exits with 1 if any scenario fails or the page throws, so CI can gate on it.
"""
import datetime
import os
import re
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get("E2E_BASE", "http://127.0.0.1:4173")
B = BASE + "/#"
AXE = os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
PT = datetime.timezone(datetime.timedelta(hours=-8))
# Monday Dec 21 2026, 10:00 AM Pacific. The seeded "Company" request (Family only) is due Saturday.
MONDAY = datetime.datetime(2026, 12, 21, 10, 0, tzinfo=PT)
NETWORK = ("Failed to fetch", "ERR_INTERNET_DISCONNECTED", "NetworkError", "Failed to load resource", "unsplash")
NOTE = "Dummy profile note: the PRN list is on the fridge."
PRIVATE = "Dummy profile note: the spare blanket is in the hall closet."
ASK = "Ask the care team about Elder's own care."

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s61-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)
        print("      " + " | ".join(str(e).splitlines()[1:6])[:600], flush=True)
        try: print("      main: " + pg.locator("main").first.aria_snapshot()[:1500].replace("\n", " / "), flush=True)
        except Exception: pass


def page_errors(p):
    p.on("pageerror", lambda e: errs.append(str(e)) if not any(n in str(e) for n in NETWORK) else None)
    p.on("console", lambda m: errs.append(m.text) if m.type == "error" and not any(n in m.text for n in NETWORK) else None)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    # CC-563: Copy link writes to the clipboard, and the test reads it back.
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    pg = ctx.new_page()
    pg.clock.set_system_time(MONDAY)
    page_errors(pg)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label):
        pg.wait_for_timeout(500)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def skip_guide():
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass

    def code_step():
        pg.get_by_role("button", name="Continue").click()
        pg.get_by_label("6-digit code").fill("482913")
        pg.get_by_role("button", name="Sign in").click()

    def signin(persona):
        go(f"/app/sign-in/{persona}")
        if persona == "elder":
            pg.get_by_role("button", name="Sign in with Face ID").click()
        else:
            code_step()
        pg.wait_for_url(f"**/app/{persona}", timeout=5000)
        skip_guide()

    def toast(text):
        # Look at the toast itself, so a line elsewhere with the same words can't answer for it.
        expect(pg.locator(".toast")).to_contain_text(text, timeout=4000)

    def heading(text):
        expect(pg.get_by_role("heading", level=1, name=text, exact=True)).to_be_visible(timeout=6000)

    # ---------------- CC-490: care words, from the Help menu ----------------

    def care_words():
        signin("guardian")
        pg.get_by_role("button", name=re.compile("^Help")).click()
        pg.get_by_role("menuitem", name="Care words").click()
        heading("Care words")
        count = pg.locator("#s61-cw-count")
        expect(count).to_have_attribute("aria-live", "polite")
        expect(count).to_have_text("31 care words, A to Z")
        terms = pg.locator("dt.s61-term")
        expect(terms).to_have_count(31)
        expect(pg.locator(".s61-ask")).to_have_text(ASK)
        axe("Care words, A to Z")
        box = pg.get_by_role("searchbox", name="Search care words")
        box.fill("resp")
        expect(count).to_have_text("1 care word matches")
        expect(terms).to_have_text(["Respite care"])
        box.fill("zzzz")
        expect(count).to_have_text("No care word matches. Try a shorter word.")
        expect(terms).to_have_count(0)
        axe("Care words with no match")

    step("CC-490 Care words opens from the Help menu, A to Z; the search narrows it and says when nothing matches", care_words)

    # ---------------- CC-489: a care word in a note ----------------

    def note_words():
        go("/app/guardian/notes")
        heading("Notes & documents")
        pg.get_by_label("New note", exact=True).fill(NOTE)
        pg.get_by_role("button", name="Post note").click()
        toast("Note posted")
        # Find the row by its Edit button: while a meaning is open its text sits inside the note's line, so the note's
        # own words are no longer one run of text that has_text could match.
        row = pg.locator(".list-row").filter(has=pg.get_by_role("button", name=re.compile(r"^Edit note: Dummy profile note: the PRN"))).first
        para = row.locator("p").first
        expect(para).to_have_text(NOTE)
        expect(para.get_by_role("button")).to_have_count(1)
        word = para.get_by_role("button", name="PRN", exact=True)
        expect(word).to_have_attribute("aria-expanded", "false")
        word.click()
        pop = para.locator(".cw-pop")
        expect(pop).to_contain_text("As needed.")
        expect(pop).to_contain_text(ASK)
        expect(word).to_have_attribute("aria-expanded", "true")
        expect(para.locator("[aria-live=polite]")).to_contain_text("PRN: As needed.")
        axe("A care word's meaning in a note")
        pg.keyboard.press("Escape")
        expect(pop).to_have_count(0)
        expect(word).to_be_focused()
        pg.keyboard.press("Enter")
        expect(pop).to_be_visible()
        pg.get_by_role("heading", level=1, name="Notes & documents").click()
        expect(pop).to_have_count(0)
        expect(para).to_have_text(NOTE)

    step("CC-489 A listed word in a note is a button; its meaning opens and closes with Escape or a tap outside; the note is unchanged", note_words)

    # ---------------- CC-563: Copy link, and the card in the chat ----------------

    def copy_link():
        go("/app/guardian/help")
        heading("Help board")
        card = pg.get_by_role("article", name="Company", exact=True)
        card.get_by_role("button", name="Copy link").click()
        toast("Link copied")
        link = pg.evaluate("navigator.clipboard.readText()")
        assert link.endswith("#/app/open/task/help-company"), link
        assert "Sit with" not in link and "Saturday" not in link, link
        go("/app/guardian/chat")
        pg.locator("#chat-input").fill(f"Who can do this one? {link}")
        pg.get_by_role("button", name="Send", exact=True).click()
        lc = pg.get_by_role("log", name="Messages").locator(".s61-card").last
        expect(lc).to_contain_text("Company")
        expect(lc).to_have_attribute("href", re.compile(r"/app/guardian/item/task/help-company$"))
        axe("A task link's card in the chat")
        lc.click()
        heading("Company")
        pg.get_by_role("link", name="Open on the Help board").click()
        expect(pg.get_by_role("article", name="Company", exact=True)).to_contain_text("From a shared link")

    step("CC-563 Copy link copies only the task's id; pasted in the chat it shows a card that opens the task", copy_link)

    # ---------------- CC-564: no access, and signed out ----------------

    def no_access():
        signin("caregiver")
        go("/app/open/task/help-company")
        pg.wait_for_url("**/app/caregiver/item/task/help-company", timeout=6000)
        heading("You don't have access to this")
        main = pg.locator("main").first
        expect(main).not_to_contain_text("Company")
        expect(main).not_to_contain_text("Sit with Mom")
        axe("No access to a linked task")

    step("CC-564 Someone who can't see the task gets You don't have access to this, with no title or detail", no_access)

    def signed_out():
        signin("guardian")
        go("/app/guardian/privacy")
        pg.get_by_role("button", name="Sign out everywhere", exact=False).click()
        pg.wait_for_timeout(600)  # the demo saves its state a moment after a change
        go("/app/open/task/help-company")
        pg.wait_for_url("**/app/sign-in/guardian", timeout=6000)
        code_step()
        pg.wait_for_url("**/app/guardian/item/task/help-company", timeout=6000)
        skip_guide()
        heading("Company")

    step("CC-564 Signed out, a link goes to sign-in first and then on to the task", signed_out)

    # ---------------- CC-567, CC-568: My notes ----------------

    def my_notes():
        go("/app/guardian/my-notes")
        heading("My notes")
        expect(pg.locator(".s61-empty")).to_have_text("Jot something down. Only you will see it.")
        form = pg.get_by_role("form", name="New private note")
        expect(form.locator(".s61-lock")).to_have_text("Only you can see this")
        axe("My notes, empty")
        form.get_by_label("New private note").fill(PRIVATE)
        form.get_by_role("button", name="Save note").click()
        toast("Note saved")
        item = pg.get_by_role("list", name="My notes").get_by_role("listitem").first
        expect(item.locator(".s61-note-text")).to_have_text(PRIVATE)
        expect(item.locator(".s61-lock")).to_have_text("Only you can see this")
        item.get_by_role("button", name="Share with circle").click()
        dlg = pg.get_by_role("dialog", name="Share this note with the circle?")
        axe("Share a note with the circle, confirm")
        dlg.get_by_role("button", name="Cancel", exact=True).click()
        expect(dlg).to_have_count(0)
        expect(item).not_to_contain_text("Shared on")
        item.get_by_role("button", name="Share with circle").click()
        dlg.get_by_role("button", name="Share with circle").click()
        toast("Shared with the circle")
        expect(item).to_contain_text("Shared on Mon, Dec 21")
        expect(item.locator(".s61-note-text")).to_have_text(PRIVATE)
        axe("My notes with a shared note")
        go("/app/guardian/chat")
        expect(pg.get_by_role("log", name="Messages").get_by_text(PRIVATE, exact=True)).to_have_count(1)
        pg.wait_for_timeout(600)
        signin("elder")
        go("/app/elder/my-notes")
        heading("My notes")
        expect(pg.locator(".s61-empty")).to_have_text("Jot something down. Only you will see it.")
        expect(pg.locator("main").first).not_to_contain_text("spare blanket")

    step("CC-567 CC-568 My notes shows the lock; Cancel shares nothing; Share with circle posts one copy; Elder can't see it", my_notes)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
