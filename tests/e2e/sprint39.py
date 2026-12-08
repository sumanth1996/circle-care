"""Sprint 39 "Safe Word & Power-Out": browser tests for CC-316 to CC-321.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint39.py

Everyone here is a fictional demo profile, and "purple pelican" is a made-up demo word. Guardian loads the scenario and
sees the word only after "Confirm it's you"; it hides again with Hide now. She suggests another word, which changes
nothing until Elder says yes (Elder says No thanks). Elder sees her word, picks only Guardian or family to know it (never
the caregiver) and can't save a number as a word. Family member types the word in the chat and is warned before
anything is sent. Elder asks "Is this really them?" about Family member: the screen says to ask for the safe word and
never shows it, Elder sees the 10-minute line when nobody answers, then Family member answers No. Elder sees the
answer large and hears it read aloud; Guardian finds the call check, the scam report (Phone call) and the calm "talk
with her" note in Scam help. On the power side, Guardian sees the item names, adds one, gets "Ask the pharmacist or
supplier" instead of advice, gives the backup step with nobody to Caregiver and asks Elder to add the card line. Three
"Weather or power trouble" check-ins end in I'm OK, I need help (with the 911 link and a help request on Family
member's board) and no answer in 30 minutes. Family member and Caregiver see "Needs power or cold: yes" and "Check the
backup power" until Elder shares the names with Family member; Elder approves the card line, which never names
equipment. Off shift, Caregiver can't open the power plan. Each screen gets an axe pass.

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
PT = datetime.timezone(datetime.timedelta(hours=-8))
# Monday Dec 7 2026, 10:00 AM Pacific: outside quiet hours, and Caregiver is on shift (8 AM to 2 PM).
MONDAY = datetime.datetime(2026, 12, 7, 10, 0, tzinfo=PT)
# The same morning at 7:30 AM, before Caregiver's shift starts.
EARLY = datetime.datetime(2026, 12, 7, 7, 30, tzinfo=PT)

WORD = "purple pelican"  # the scenario's made-up word (DEMO_WORD)
HAS_WORD = "Elder has a family safe word"
WORD_WARNING = "This looks like the family safe word. Please leave it out: others can read this."
ASK_FOR_WORD = "Ask them for your family safe word"
LATE = "Don't send money or share codes yet. Guardian has been told."
ANSWER_NO = "Family member says that wasn't them. Hang up. Don't send money or share codes. Guardian has been told."
TALK_NOTE = "Elder has checked 3 calls in the last 7 days. It might help to talk with her about the calls she's getting."
NEEDS = "Needs power or cold: yes"
ASK_SUPPLIER = "Ask the pharmacist or supplier how long it is safe without power or cold"
CARD_LINE = "Power-dependent equipment: yes, call Guardian"
MASKED = "Check the backup power"
QUESTION = "Is everything OK? There may be weather or power trouble."
NAMES = ["Oxygen concentrator", "Insulin pens (fridge)", "CPAP machine", "oxygen battery"]

# Records what would be read aloud, instead of speaking it.
SPEECH = """
window.__spoken = [];
if (window.speechSynthesis) {
  window.speechSynthesis.speak = (u) => { window.__spoken.push(u.text); };
  window.speechSynthesis.cancel = () => {};
}
"""
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s39-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def new_page(when):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                            bypass_csp=True)  # only so axe can be injected, as a11y.py does
        ctx.add_init_script(SPEECH)
        page = ctx.new_page()
        page.clock.set_system_time(when)
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
        return page

    pg = new_page(MONDAY)

    def stored():
        """The saved (encrypted) state, or None on a page with no storage, like about:blank."""
        try:
            return pg.evaluate("() => localStorage.getItem('circle-care-demo')")
        except Exception:
            return None

    def saved_since(before):
        """Waits until the store has written a change made after `before` was read. Saving is encrypted, so it
        finishes a moment after the screen updates; leaving the page before then can lose the change."""
        for _ in range(50):
            if stored() != before:
                return
            pg.wait_for_timeout(100)
        raise AssertionError("The change was not saved within 5 seconds")

    def go(path):
        # Let a save that is still encrypting finish first: the stored state must stay the same for 300 ms.
        last = stored()
        for _ in range(20):
            pg.wait_for_timeout(300)
            now = stored()
            if now == last:
                break
            last = now
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label):
        # Let a sheet rise or a notice banner drop in fully: mid-animation text is faded and fails contrast.
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def show_prompt(target):
        """Sprint 42, CC-331: Elder's home shows what is waiting for her one card at a time ("1 of 3"). Step
        through the card with Next, from the first card, until `target` (a locator) shows, and return it."""
        stack = pg.get_by_role("region", name="For you", exact=True)
        expect(stack).to_be_visible()
        back = stack.get_by_role("button", name="Back", exact=True)
        nxt = stack.get_by_role("button", name="Next", exact=True)
        for _ in range(20):
            if not back.count() or back.get_attribute("aria-disabled") == "true":
                break
            back.click(); pg.wait_for_timeout(100)
        for _ in range(20):
            if target.count() or not nxt.count() or nxt.get_attribute("aria-disabled") == "true":
                break
            nxt.click(); pg.wait_for_timeout(100)
        expect(target).to_be_visible()
        return target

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

    def demo(button):
        pg.get_by_role("button", name="Demo mode", exact=False).click()
        pg.get_by_role("button", name=button).click()
        pg.wait_for_timeout(500)

    def toggle(sw, on):
        # A toast can sit over a switch near the bottom of a phone screen; Space on the focused switch can't be covered.
        if sw.is_checked() != on:
            sw.focus()
            sw.press("Space")
        expect(sw).to_be_checked() if on else expect(sw).not_to_be_checked()

    def shift(minutes):
        now = pg.evaluate("Date.now()")
        pg.clock.set_system_time(datetime.datetime.fromtimestamp(now / 1000 + minutes * 60, tz=PT))

    def no_names(where, region=None):
        text = (region or pg.locator("main")).inner_text()
        for n in NAMES:
            assert n.lower() not in text.lower(), f"{where} shows the equipment name \"{n}\""

    def see_word(region, button="See the word"):
        region.get_by_role("button", name=button).click()
        dlg = pg.get_by_role("dialog", name="Confirm it's you")
        expect(dlg).to_be_visible()
        dlg.get_by_role("button", name="Confirm with Face ID").click()
        shown = region.get_by_role("status")
        expect(shown).to_contain_text(WORD)
        expect(shown).to_contain_text("Hides in")
        return shown

    # ---------------- CC-316: the family safe word ----------------

    def guardian_sees_word():
        signin("guardian")
        demo("Load the Safe Word & Power-Out scenario")
        go("/app/guardian/safe-word")
        expect(pg.get_by_role("heading", name="Family safe word")).to_be_visible()
        region = pg.get_by_role("region", name="Elder's family safe word")
        expect(region).to_contain_text(HAS_WORD)
        expect(pg.locator("main")).not_to_contain_text(WORD)
        axe("Guardian's safe word page")
        shown = see_word(region)
        axe("Guardian's safe word page with the word showing")
        shown.get_by_role("button", name="Hide now").click()
        expect(pg.locator("main")).not_to_contain_text(WORD)

    step("CC-316 Guardian, picked by Elder, sees the word only after Confirm it's you, then hides it", guardian_sees_word)

    def guardian_suggests():
        go("/app/guardian/safe-word")
        sug = pg.get_by_role("region", name="Suggest a safe word")
        sug.get_by_label("Safe word or short phrase").fill("blue heron")
        before = stored()
        sug.get_by_role("button", name="Send the suggestion to Elder").click()
        expect(sug).to_contain_text("Nothing changes until Elder says yes.")
        # The suggestion has to be saved before Elder signs in on a freshly loaded page.
        saved_since(before)
        signin("elder")
        prompt = show_prompt(pg.get_by_role("link", name=re.compile("Guardian suggested a family safe word")))
        axe("Elder's home with a suggested safe word")
        prompt.click()
        pg.wait_for_url("**/app/elder/safe-word")
        card = pg.get_by_role("region", name="A suggested safe word")
        expect(card).to_contain_text("Nothing changes until you say yes.")
        card.get_by_role("button", name="No thanks").click()
        expect(pg.get_by_role("region", name="A suggested safe word")).to_have_count(0)
        # Her own word is still the one she set.
        shown = see_word(pg.get_by_role("region", name="Your family safe word"))
        assert "blue heron" not in shown.inner_text()
        shown.get_by_role("button", name="Hide now").click()

    step("CC-316 Guardian suggests a word; nothing changes until Elder says yes, and she says No thanks", guardian_suggests)

    def elder_owns_word():
        go("/app/elder/safe-word")
        expect(pg.get_by_role("region", name="Your family safe word")).to_contain_text("You have a family safe word")
        who = pg.get_by_role("group", name="Who may know the word")
        expect(who.get_by_role("switch", name="Guardian may know the family safe word")).to_be_checked()
        expect(who.get_by_role("switch", name="Family member may know the family safe word")).to_be_checked()
        expect(who.get_by_role("switch", name="Caregiver may know the family safe word")).to_have_count(0)
        expect(who).to_contain_text("A paid caregiver can't be picked.")
        axe("Elder's safe word page")
        change = pg.get_by_role("region", name="Change or remove the word")
        change.get_by_role("button", name="Change the word").click()
        change.get_by_label("Safe word or short phrase").fill("4821")
        change.get_by_role("button", name="Save the new word").click()
        expect(change.get_by_role("alert")).to_have_text("Use words, not a number. A number could be mistaken for a PIN.")
        change.get_by_role("button", name="Cancel").click()
        shown = see_word(pg.get_by_role("region", name="Your family safe word"))
        shown.get_by_role("button", name="Hide now").click()

    step("CC-316 Elder picks only Guardian or family to know the word, and a number isn't accepted", elder_owns_word)

    def word_not_sent():
        signin("family")
        go("/app/family/chat")
        expect(pg.get_by_role("heading", name="Family", exact=True)).to_be_visible()
        pg.get_by_label("Message", exact=True).fill("Grandma, the word is Purple Pelican")
        pg.get_by_role("button", name="Send", exact=True).click()
        dlg = pg.get_by_role("dialog", name="This looks like the family safe word")
        expect(dlg.get_by_role("alert")).to_have_text(WORD_WARNING)
        expect(dlg).to_contain_text("Nothing was sent.")
        axe("The safe word warning in the chat")
        dlg.get_by_role("button", name="Edit").click()
        expect(pg.get_by_role("log", name="Messages")).not_to_contain_text("elican")
        # A memory-aid note is checked the same way.
        signin("guardian")
        go("/app/guardian/memory-aids")
        form = pg.get_by_role("form", name="New note")
        form.get_by_label("Note", exact=True).fill("Remember: purple pelican")
        expect(form.get_by_role("alert")).to_have_text(WORD_WARNING)

    step("CC-316 The word typed in the chat or a note is caught before it's sent or saved", word_not_sent)

    # ---------------- CC-317: "Is this really them?" ----------------

    def elder_asks():
        signin("elder")
        pg.get_by_role("link", name=re.compile("Is this really them")).click()
        pg.wait_for_url("**/app/elder/call-check")
        expect(pg.get_by_text(ASK_FOR_WORD).first).to_be_visible()
        expect(pg.locator("main")).not_to_contain_text(WORD)
        expect(pg.get_by_role("radio", name="Caregiver", exact=False)).to_have_count(0)
        axe("Is this really them?")
        pg.get_by_role("radio", name="Family member", exact=False).click()
        pg.get_by_role("button", name="Ask Family member").click()
        card = pg.get_by_role("region", name="Is this really them?")
        expect(card).to_contain_text("We asked Family member.")
        expect(card).to_contain_text(ASK_FOR_WORD)
        axe("Is this really them? waiting for an answer")
        # Ten minutes on with no answer.
        shift(11)
        go("/app/elder")
        expect(show_prompt(pg.get_by_role("region", name="Is this really them?"))).to_contain_text(LATE)

    step("CC-317 Elder asks about Family member; the screen asks for the word, never shows it, then the 10-minute line", elder_asks)

    def family_answers():
        signin("family")
        go("/app/family")
        pg.get_by_role("region", name="Did you just call Elder?").get_by_role("link").first.click()
        pg.wait_for_url("**/app/family/call-check/**")
        expect(pg.get_by_role("heading", name="Did you just call Elder?")).to_be_visible()
        main = pg.locator("main").inner_text()
        for hidden in ["Phone call", "scam report", WORD]:
            assert hidden.lower() not in main.lower(), f"Family member's check shows \"{hidden}\""
        axe("Did you just call Elder?")
        pg.get_by_role("button", name="No, it wasn't me").click()
        expect(pg.get_by_role("status").filter(has_text="answered No")).to_contain_text("You answered No")

    step("CC-317 Family member sees only the question and answers No", family_answers)

    def elder_hears_answer():
        signin("elder")
        card = show_prompt(pg.get_by_role("region", name="Is this really them?"))
        expect(card).to_contain_text(ANSWER_NO)
        pg.wait_for_function(f"window.__spoken.some(t => t.includes({ANSWER_NO[:40]!r}))", timeout=4000)
        axe("Elder's home with the answer")
        card.get_by_role("button", name="OK").click()
        expect(pg.get_by_role("region", name="Is this really them?")).to_have_count(0)
        # Reload: not read aloud a second time.
        go("/app/elder")
        pg.wait_for_timeout(800)
        assert not pg.evaluate("window.__spoken.some(t => t.includes('says that wasn'))"), "the answer was read aloud twice"

    step("CC-317 Elder sees the No in large text and hears it read aloud once", elder_hears_answer)

    # ---------------- CC-318: Guardian's Scam help ----------------

    def scam_help():
        signin("guardian")
        go("/app/guardian/scam-help")
        expect(pg.get_by_role("heading", name="Calls and scam checks")).to_be_visible()
        expect(pg.get_by_role("note").filter(has_text="talk with her")).to_have_text(TALK_NOTE)
        checks = pg.get_by_role("region", name="Is this really them? checks")
        expect(checks).to_contain_text("3 in the last 7 days")
        # Newest first: who Elder asked about and the answer. "answered by" shows only when
        # someone other than the person asked answered, so it isn't on these rows.
        newest = checks.locator(".list-row").first
        expect(newest).to_contain_text("Family member")
        expect(newest).to_contain_text("No, it wasn't them")
        expect(checks).not_to_contain_text("answered by")
        expect(checks).not_to_contain_text(WORD)
        axe("Guardian's Scam help")
        checks.get_by_role("link", name="Report").click()
        pg.wait_for_url("**/app/guardian/scams/**")
        expect(pg.locator("main")).to_contain_text("Phone call")
        axe("The scam report from a call check")

    step("CC-318 Guardian sees the checks, the Phone call report and one calm note about 3 checks in a week", scam_help)

    # ---------------- CC-319 and CC-321: the power plan ----------------

    def guardian_power_plan():
        go("/app/guardian/power")
        expect(pg.get_by_role("heading", name="Power & weather")).to_be_visible()
        eq = pg.get_by_role("region", name="What needs power or cold")
        expect(eq).to_contain_text("Oxygen concentrator")
        expect(eq).to_contain_text("Insulin pens (fridge)")
        expect(eq.get_by_role("note")).to_have_text(ASK_SUPPLIER + ".")
        add = eq.get_by_role("form", name="Add something")
        add.get_by_label("Equipment or medicine").fill("CPAP machine")
        add.get_by_role("button", name="Add").click()
        expect(eq).to_contain_text("CPAP machine")
        expect(add.get_by_role("status")).to_have_text(f"Saved. {ASK_SUPPLIER}.")
        plan = pg.get_by_role("region", name="Backup plan for an outage")
        expect(plan.get_by_role("note")).to_have_text("1 step has nobody yet. Pick who does it.")
        axe("Guardian's power plan")
        plan.get_by_label('Who does "Call Elder every 2 hours during an outage"').select_option(label="Caregiver")
        expect(plan.get_by_role("note")).to_have_count(0)
        expect(plan.locator(".pw-line").filter(has_text="Call Elder every 2 hours")).to_contain_text("Caregiver · in their care tasks")
        card = pg.get_by_role("region", name="Emergency card")
        expect(card).to_contain_text(CARD_LINE)
        card.get_by_role("button", name="Ask Elder to add it").click()
        expect(card).to_contain_text("The card doesn't change until she approves.")
        go("/app/guardian/card")
        expect(pg.locator("main")).not_to_contain_text(CARD_LINE)

    step("CC-319 CC-321 Guardian sees names, adds one, gives the unowned step to Caregiver and asks Elder about the card", guardian_power_plan)

    # ---------------- CC-320: "Weather or power trouble" ----------------

    def send_check():
        go("/app/guardian/power")
        w = pg.get_by_role("region", name="Weather or power check-in")
        w.get_by_role("button", name="Weather or power trouble").click()
        dlg = pg.get_by_role("dialog", name="Send Elder a check-in?")
        expect(dlg).to_contain_text("It comes through even in her quiet hours.")
        dlg.get_by_role("button", name="Send the check-in").click()
        expect(w.get_by_role("status")).to_contain_text("Waiting for Elder.")
        expect(w.get_by_role("button", name="Weather or power trouble")).to_be_disabled()
        return w

    def weather_ok():
        send_check()
        axe("Guardian's power page waiting for Elder")
        signin("elder")
        card = show_prompt(pg.get_by_role("region", name="Weather or power check-in"))
        expect(card).to_contain_text(QUESTION)
        pg.wait_for_function("window.__spoken.some(t => t.includes('There may be weather or power trouble'))", timeout=4000)
        expect(card.get_by_role("button", name="I'm OK")).to_be_visible()
        expect(card.get_by_role("button", name="I need help")).to_be_visible()
        axe("Elder's weather check-in")
        card.get_by_role("button", name="I'm OK").click()
        # Once answered, the card is a status, read out when it changes.
        done = pg.get_by_role("status", name="Weather or power check-in")
        expect(done).to_contain_text("Thank you. Guardian will see you're OK.")
        done.get_by_role("button", name="OK", exact=True).click()
        expect(done).to_have_count(0)
        signin("guardian")
        home = pg.locator("a.pw-home")  # the nav has a "Power & weather" link too
        expect(home).to_contain_text("Check-in: Elder is OK ·")
        go("/app/guardian/power")
        expect(pg.get_by_role("region", name="Weather or power check-in").get_by_role("status")).to_contain_text("Elder is OK ·")

    step("CC-320 Guardian sends a check-in; Elder hears it, taps I'm OK and Guardian sees it with the time", weather_ok)

    def weather_help():
        send_check()
        signin("elder")
        show_prompt(pg.get_by_role("region", name="Weather or power check-in")).get_by_role("button", name="I need help").click()
        card = pg.get_by_role("status", name="Weather or power check-in")
        call = card.get_by_role("link", name="If it's an emergency, call 911")
        expect(call).to_have_attribute("href", "tel:911")
        expect(card).to_contain_text("Your family has been asked to help.")
        axe("Elder asked for help in a weather check-in")
        card.get_by_role("button", name="OK", exact=True).click()
        signin("family")
        expect(pg.locator("main")).to_contain_text("Weather or power check-in")
        signin("guardian")
        go("/app/guardian/power")
        expect(pg.get_by_role("region", name="Weather or power check-in").get_by_role("status")).to_contain_text("Elder asked for help ·")

    step("CC-320 Elder taps I need help: the 911 line shows and Family member gets a help request", weather_help)

    def weather_missed():
        send_check()
        shift(31)
        go("/app/guardian/power")
        w = pg.get_by_role("region", name="Weather or power check-in")
        expect(w.get_by_role("status")).to_contain_text("No answer since")
        expect(w.get_by_role("button", name="Weather or power trouble")).to_be_enabled()
        go("/app/guardian")
        expect(pg.locator("a.pw-home")).to_contain_text("No answer since")

    step("CC-320 No answer in 30 minutes: Guardian sees the missed check-in", weather_missed)

    # ---------------- CC-319: who sees the names ----------------

    def family_masked_then_named():
        signin("family")
        go("/app/family/power")
        eq = pg.get_by_role("region", name="What needs power or cold")
        expect(eq).to_contain_text(NEEDS)
        expect(eq.get_by_role("form", name="Add something")).to_have_count(0)
        plan = pg.get_by_role("region", name="Backup plan for an outage")
        expect(plan.locator(".pw-line").filter(has_text=MASKED)).to_contain_text("You")
        no_names("Family member's power plan")
        axe("Family member's power plan without names")
        # Elder shares the names with Family member in her Privacy Center.
        signin("elder")
        go("/app/elder/privacy")
        sec = pg.get_by_role("region", name="Home equipment names")
        expect(sec.get_by_role("switch", name="Guardian sees the names of my home equipment")).to_be_checked()
        toggle(sec.get_by_role("switch", name="Family member sees the names of my home equipment"), True)
        axe("Elder's Privacy Center with the safe word and equipment names")
        signin("family")
        go("/app/family/power")
        expect(pg.get_by_role("region", name="What needs power or cold")).to_contain_text("Oxygen concentrator")
        expect(pg.get_by_role("region", name="Backup plan for an outage")).to_contain_text("Charge the spare oxygen battery")

    step("CC-319 Family member sees \"Needs power or cold: yes\" until Elder shares the names with him", family_masked_then_named)

    def elder_approves_card():
        signin("elder")
        go("/app/elder/power")
        prompt = pg.get_by_role("region", name="A change to your emergency card")
        expect(prompt).to_contain_text(CARD_LINE)
        expect(prompt).to_contain_text("It doesn't name any equipment.")
        axe("Elder's power page with the card request")
        prompt.get_by_role("button", name="Approve").click()
        expect(pg.get_by_role("region", name="A change to your emergency card")).to_have_count(0)
        go("/app/elder/card")
        expect(pg.locator("main")).to_contain_text(CARD_LINE)
        no_names("Elder's emergency card")
        axe("Elder's emergency card with the power line")
        signin("guardian")
        go("/app/guardian/card")
        expect(pg.locator("main")).to_contain_text(CARD_LINE)

    step("CC-319 Elder approves the card line, which never names equipment", elder_approves_card)

    def caregiver_on_shift():
        signin("caregiver")
        go("/app/caregiver/power")
        eq = pg.get_by_role("region", name="What needs power or cold")
        expect(eq).to_contain_text(NEEDS)
        plan = pg.get_by_role("region", name="Backup plan for an outage")
        expect(plan.locator(".pw-line").filter(has_text="Call Elder every 2 hours")).to_contain_text("You")
        expect(plan).to_contain_text(MASKED)
        expect(plan.get_by_role("combobox")).to_have_count(0)
        no_names("Caregiver's power plan")
        axe("Caregiver's power plan on shift")
        go("/app/caregiver/safe-word")
        region = pg.get_by_role("region", name="Elder's family safe word")
        expect(region).to_contain_text(HAS_WORD)
        expect(region).to_contain_text("Only the people Elder picks can see it.")
        expect(region.get_by_role("button", name="See the word")).to_have_count(0)
        axe("Caregiver's safe word page")

    step("CC-319 CC-321 Caregiver on shift sees \"Needs power or cold: yes\", his step, and never the word", caregiver_on_shift)

    pg.context.close()

    # Before the shift starts, in a fresh browser.
    pg = new_page(EARLY)

    def caregiver_off_shift():
        signin("caregiver")
        demo("Load the Safe Word & Power-Out scenario")
        go("/app/caregiver/power")
        expect(pg.locator("main")).to_contain_text("You can see Elder's power plan while you're on shift.")
        no_names("Caregiver's power page off shift")
        expect(pg.get_by_role("link", name="Power plan")).to_have_count(0)
        axe("Caregiver's power page off shift")

    step("CC-319 Off shift, Caregiver can't open the power plan", caregiver_off_shift)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
