"""Sprint 41, Elder slice: browser tests for CC-135 (practice spotting a scam), CC-137 (call or confirm by voice) and
CC-141 (a regular weekly call from family).

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint41_elder.py

Everyone here is a fictional demo profile, and every practice example is made up.

CC-135: from "Is this a scam?" Elder opens Practice spotting a scam, answers all ten examples one at a time with Looks
safe or Looks like a scam, and after each one reads a kind two-sentence clue that never says wrong or failed. Only she
sees "You practiced 10 today"; the access log doesn't grow; the examples come in a new order each time; and Tell
Guardian I practiced sends Guardian only "Elder practiced spotting scams today".

CC-137: a fake speech recogniser stands in for the browser's. Where it says on-device speech is available, Elder's home
shows Speak. "Call Family member" shows and says "Calling Family member" and opens the phone link after 3 seconds;
tapping Stop, or saying "Stop", stops it; "Help" opens the SOS screen with nothing sent; a name nobody on her call
screen has says "I didn't catch that. Tap who you'd like to call." and opens her call screen. Where recognition
wouldn't stay on the device there is no Speak button at all. Phone links are recorded, never opened.

CC-141: Family member calls Elder every Sunday at 5 PM (the demo's weekly call). Guardian sets her own and sees both on
her calendar. On Sunday Elder's home shows the call with the caller's picture, says "Family member calls you in 10
minutes" ten minutes before, and the line opens her call screen with them first; Family member gets a reminder.
"Can't make it this week" tells Elder when they'll call next. Stopping it takes it off Elder's home, next week too,
and the access log says who and when.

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
EST = datetime.timezone(datetime.timedelta(hours=-5))
# Wednesday Oct 21 2026 at 4:30 PM, the other suites' time. The demo's weekly call is Sundays at 5 PM: Sunday Oct 25
# (still daylight time) and Sunday Nov 1 (standard time from 2 AM that day).
WED = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=EDT)
SUN_MORNING = datetime.datetime(2026, 10, 25, 9, 0, tzinfo=EDT)
SUN_SOON = datetime.datetime(2026, 10, 25, 16, 50, tzinfo=EDT)
SUN_SOON_2 = datetime.datetime(2026, 10, 25, 16, 52, tzinfo=EDT)
NEXT_SUN = datetime.datetime(2026, 11, 1, 16, 50, tzinfo=EST)
MIN_TAP = 44
DIDNT_CATCH = "I didn't catch that. Tap who you'd like to call."
PRACTICE_NOTE = "Elder practiced spotting scams today"
FAMILY_TEL = "tel:+14155550119"
errs = []
results = []

# A stand-in for the browser's speech recogniser, and a recorder for what would be read aloud or dialled. Each time
# listening starts it hears the next phrase in window.__heard; with none left it keeps listening quietly, like a quiet
# room, until it is stopped. AVAILABLE is what it says about on-device speech: "available", another answer, or "none"
# for a recogniser that can't say (its speech would go to the internet).
FAKE = """
window.__heard = []; window.__tel = []; window.__spoken = []; window.__local = [];
class FakeRec {
  constructor() { this.lang = ''; this.processLocally = false; this.onresult = null; this.onerror = null; this.onend = null; this._t = 0; this._done = false; }
  start() {
    window.__local.push(this.processLocally === true);
    const said = window.__heard.shift();
    if (said === undefined) return;
    this._t = setTimeout(() => {
      if (this._done) return;
      this._done = true;
      if (this.onresult) this.onresult({ results: [[{ transcript: said }]] });
      if (this.onend) this.onend();
    }, 600);
  }
  abort() { clearTimeout(this._t); if (this._done) return; this._done = true; if (this.onend) this.onend(); }
  stop() { this.abort(); }
}
if ('AVAILABLE' !== 'none') FakeRec.available = async () => 'AVAILABLE';
window.SpeechRecognition = FakeRec;
window.webkitSpeechRecognition = FakeRec;
const click = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function () {
  if (String(this.href).startsWith('tel:')) { window.__tel.push(this.href); return; }
  return click.call(this);
};
document.addEventListener('click', (e) => {
  const a = e.target && e.target.closest && e.target.closest('a[href^="tel:"]');
  if (a) { e.preventDefault(); window.__tel.push(a.href); }
}, true);
if (window.speechSynthesis) {
  window.speechSynthesis.speak = (u) => { window.__spoken.push(u.text); };
  window.speechSynthesis.cancel = () => {};
}
"""


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s41-elder-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:400]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def new_page(when, available="available"):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/New_York", locale="en-US",
                            bypass_csp=True)  # only so axe can be injected, as a11y.py does
        ctx.add_init_script(FAKE.replace("AVAILABLE", available))
        q = ctx.new_page()
        q.clock.set_system_time(when)
        q.on("pageerror", lambda e: errs.append(str(e)))
        q.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
        return q

    pg = new_page(WED)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)
        pg.wait_for_timeout(500)

    def axe(label):
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def signin(persona):
        go(f"/app/sign-in/{persona}")
        if persona == "elder":
            pg.get_by_role("button", name="Sign in with Face ID").click()
        else:
            pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill("482913")
            pg.get_by_role("button", name="Sign in").click()
        pg.wait_for_url(f"**/app/{persona}", timeout=8000)
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass

    def at(when):
        pg.clock.set_system_time(when)

    def tall(loc, label, least=MIN_TAP):
        box = loc.bounding_box()
        assert box and box["height"] >= least - 0.5, f"{label} is {box and box['height']:.0f} px tall, under {least}"

    def base_px():
        return pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.app-elder')).fontSize)")

    def size_is(loc, x, label):
        """Elder's text sizes are multiples of her base size (CC-325)."""
        got = loc.evaluate("el => parseFloat(getComputedStyle(el).fontSize)")
        want = base_px() * x
        assert abs(got - want) <= 0.5, f"{label} is {got:.1f}px; at her text size it should be {want:.1f}px"

    def log_count():
        """How many entries the access log has, as Elder's Privacy Center counts them.

        CC-398: since Sprint 46 the data layer downloads with the /app screens (CC-375), so the Privacy Center's own
        "viewed" entry and its encrypted save can land after a fixed 500 ms. Reading the count then, and reloading,
        lost that entry some of the time and made practice look like it logged something. Wait until the count has
        held still for a second (the visit's entry is in, and saved) before reading it.
        """
        go("/app/elder/privacy")
        label = pg.get_by_text(re.compile(r"\d+ access-log entries"))
        expect(label).to_be_visible()
        read = lambda: int(re.search(r"(\d+) access-log entries", label.inner_text()).group(1))
        last, still = read(), 0
        for _ in range(40):
            pg.wait_for_timeout(250)
            now = read()
            still = still + 1 if now == last else 0
            last = now
            if still >= 4:
                break
        return last

    # ================================ CC-135: practice spotting a scam ================================

    def practice_all_ten():
        signin("elder")
        before = log_count()
        again = log_count()
        per_visit = again - before  # opening the Privacy Center may log itself; practice must add nothing
        go("/app/elder/scam")
        link = pg.get_by_role("link", name=re.compile("^Practice spotting a scam"))
        expect(link).to_be_visible()
        link.click()
        pg.wait_for_url("**/app/elder/scam-practice")
        expect(pg.get_by_role("heading", level=1, name="Practice spotting a scam")).to_be_visible()
        expect(pg.get_by_text("You practiced", exact=False)).to_have_count(0)
        axe("Practice spotting a scam, first example")
        texts = []
        for i in range(10):
            expect(pg.get_by_text(f"Example {i + 1} of 10", exact=True)).to_be_visible()
            card = pg.locator("article.sp-card")
            expect(card).to_have_count(1)
            texts.append(card.locator(".sp-text").inner_text())
            if i == 0:
                size_is(card.locator(".sp-text"), 1.2, "The example")
            safe = pg.get_by_role("button", name="Looks safe", exact=True)
            scam = pg.get_by_role("button", name="Looks like a scam", exact=True)
            tall(safe, "Looks safe"); tall(scam, "Looks like a scam")
            (scam if i % 2 == 0 else safe).click()
            answer = pg.get_by_role("region", name="What to look for")
            expect(answer).to_be_visible()
            words = answer.inner_text()
            assert not re.search(r"\b(wrong|fail|failed|incorrect)\b", words, re.I), f"the answer to example {i + 1} says: {words}"
            verdict = answer.locator(".sp-verdict").inner_text()
            assert re.search(r"This one is (safe|a scam)\.$", verdict), f"the answer doesn't say what it was: {verdict}"
            clue = answer.locator(".sp-clue").inner_text()
            assert len([s for s in re.split(r"(?<=[.!?])\s+", clue.strip()) if s]) == 2, f"the clue isn't two sentences: {clue}"
            expect(pg.get_by_text(f"You practiced {i + 1} today", exact=True)).to_be_visible()
            if i == 0:
                axe("Practice spotting a scam, after an answer")
            nxt = answer.get_by_role("button", name="Finish" if i == 9 else "Next example", exact=True)
            tall(nxt, "Next example")
            nxt.click()
        assert len(set(texts)) == 10, f"an example came twice: {texts}"
        expect(pg.get_by_role("heading", name="That's all 10. Well done.")).to_be_visible()
        expect(pg.get_by_text("You practiced 10 today", exact=False).first).to_be_visible()
        axe("Practice spotting a scam, the end")
        after = log_count()
        assert after - again == per_visit, f"practice changed the access log: {again} entries before, {after} after"

    step("CC-135 Elder answers ten made-up examples one at a time, with a kind clue after each, and nothing is logged", practice_all_ten)

    def practice_new_order():
        firsts = set()
        for _ in range(5):
            go("/app/elder/scam-practice")
            firsts.add(pg.locator("article.sp-card .sp-text").inner_text())
        assert len(firsts) > 1, "the first example was the same five times: the examples aren't shuffled"
        # Her count stays from before.
        expect(pg.get_by_text("You practiced 10 today", exact=True)).to_be_visible()

    step("CC-135 the examples come in a new order each time", practice_new_order)

    def tell_guardian():
        go("/app/elder/scam-practice")
        share = pg.get_by_role("region", name="Tell Guardian")
        btn = share.get_by_role("button", name="Tell Guardian I practiced", exact=True)
        tall(btn, "Tell Guardian I practiced")
        btn.click()
        expect(share.get_by_role("status")).to_have_text("Guardian will see you practiced today.")
        expect(share.get_by_role("button", name="Tell Guardian I practiced")).to_have_count(0)
        signin("guardian")
        go("/app/guardian/alerts")
        alert = pg.get_by_role("button").filter(has_text=PRACTICE_NOTE).first
        expect(alert).to_be_visible()
        said = alert.inner_text()
        assert "You practiced" not in said and not re.search(r"practiced \d|\d+ (examples?|today)", said), f"Guardian's update says more than that she practiced: {said}"
        signin("family")
        go("/app/family")
        expect(pg.get_by_text("practiced", exact=False)).to_have_count(0)

    step("CC-135 Tell Guardian I practiced sends only 'Elder practiced spotting scams today'; no one else sees the count", tell_guardian)

    pg.context.close()

    # ================================ CC-137: call or confirm by voice ================================

    pg = new_page(WED)

    def hear(*phrases):
        pg.evaluate("(p) => { window.__heard = p; }", list(phrases))

    def speak_button():
        return pg.get_by_role("button", name=re.compile(r"^Speak\b"))

    def voice_call():
        signin("elder")
        go("/app/elder")
        expect(speak_button()).to_be_visible()
        tall(speak_button(), "Speak")
        axe("Elder's home with Speak")
        hear("Call Family member")
        speak_button().click()
        dlg = pg.get_by_role("alertdialog", name="Calling Family member")
        expect(dlg).to_be_visible(timeout=3000)
        assert "Calling Family member" in pg.evaluate("window.__spoken"), "'Calling Family member' wasn't said"
        stop = dlg.get_by_role("button", name="Stop", exact=True)
        expect(stop).to_be_focused()
        tall(stop, "Stop", 64)
        expect(dlg.get_by_role("img", name=re.compile(r"^Calling in [123] seconds?$"))).to_be_visible()
        pg.wait_for_timeout(1500)
        assert pg.evaluate("window.__tel") == [], "the call opened before 3 seconds"
        expect(dlg).to_be_hidden(timeout=4000)
        assert pg.evaluate("window.__tel") == [FAMILY_TEL], f"the call didn't open: {pg.evaluate('window.__tel')}"
        assert all(pg.evaluate("window.__local")), "a recogniser was started without asking to stay on the device"

    step("CC-137 'Call Family member': Calling Family member, seen and heard, and the phone opens after 3 seconds", voice_call)

    def voice_stop_tap():
        go("/app/elder")
        hear("Call Guardian")
        speak_button().click()
        dlg = pg.get_by_role("alertdialog", name="Calling Guardian")
        expect(dlg).to_be_visible(timeout=3000)
        dlg.get_by_role("button", name="Stop", exact=True).click()
        expect(dlg).to_be_hidden()
        expect(pg.get_by_text("Call stopped")).to_be_visible()
        pg.wait_for_timeout(3500)
        assert pg.evaluate("window.__tel") == [], "the call opened after Stop"

    step("CC-137 tapping Stop stops the call", voice_stop_tap)

    def voice_stop_said():
        go("/app/elder")
        hear("Call Guardian", "Stop")
        speak_button().click()
        dlg = pg.get_by_role("alertdialog", name="Calling Guardian")
        expect(dlg).to_be_visible(timeout=3000)
        expect(dlg).to_be_hidden(timeout=2500)
        pg.wait_for_timeout(3000)
        assert pg.evaluate("window.__tel") == [], "the call opened after she said Stop"

    step("CC-137 saying 'Stop' stops the call", voice_stop_said)

    def voice_help():
        go("/app/elder")
        hear("Help")
        speak_button().click()
        pg.wait_for_url("**/app/elder/sos", timeout=3000)
        expect(pg.get_by_role("heading", name="Press and hold for help")).to_be_visible()
        expect(pg.get_by_text("Help is on the way")).to_have_count(0)
        go("/app/elder")
        hear("Emergency")
        speak_button().click()
        pg.wait_for_url("**/app/elder/sos", timeout=3000)
        expect(pg.get_by_role("button", name="Press and hold for 2 seconds to send SOS")).to_be_visible()

    step("CC-137 'Help' or 'Emergency' opens the SOS screen, and nothing is sent until she confirms", voice_help)

    def voice_unknown():
        go("/app/elder")
        hear("Call the plumber")
        speak_button().click()
        pg.wait_for_url(re.compile(r".*/app/elder/call\?heard=unknown$"), timeout=3000)
        expect(pg.get_by_role("status").filter(has_text=DIDNT_CATCH)).to_be_visible()
        assert DIDNT_CATCH in pg.evaluate("window.__spoken"), "'I didn't catch that' wasn't said"
        expect(pg.get_by_role("link", name="Call Family member")).to_be_visible()
        axe("Elder's call screen after an unknown name")

    step("CC-137 a name nobody on her screen has: 'I didn't catch that. Tap who you'd like to call.' and her call screen", voice_unknown)

    pg.context.close()

    def no_speak(available, label):
        global pg
        pg = new_page(WED, available)
        signin("elder")
        go("/app/elder")
        pg.wait_for_timeout(1000)
        expect(speak_button()).to_have_count(0)
        pg.context.close()

    step("CC-137 AC5 no Speak button where on-device speech isn't ready", lambda: no_speak("downloadable", "downloadable"))
    step("CC-137 AC5 no Speak button where recognition would go to the internet", lambda: no_speak("none", "cloud only"))

    # ================================ CC-141: a regular weekly call ================================

    pg = new_page(WED)

    def family_page():
        signin("family")
        go("/app/family/weekly-call")
        expect(pg.get_by_role("heading", level=1, name="Your weekly call with Elder")).to_be_visible()
        mine = pg.get_by_role("region", name="Your weekly call")
        expect(mine).to_contain_text("Sundays at 5 PM")
        expect(mine).to_contain_text("Call with Family member at 5 PM")
        weeks = pg.get_by_role("list").filter(has_text="Sunday, October 25")
        expect(weeks.get_by_role("listitem")).to_have_count(4)
        expect(pg.get_by_role("button", name="Can't make it this week")).to_have_count(1)
        axe("Family member's weekly call")

    step("CC-141 AC1 Family member's weekly call: Sundays at 5 PM, the coming weeks, and what Elder will see", family_page)

    def guardian_sets_one():
        signin("guardian")
        go("/app/guardian/weekly-call")
        form = pg.get_by_role("form", name="Weekly call")
        form.get_by_label("Day").select_option(label="Saturday")
        form.get_by_label("Time").fill("10:00")
        form.get_by_role("button", name="Save weekly call").click()
        expect(pg.get_by_text("Weekly call saved")).to_be_visible()
        expect(pg.get_by_role("region", name="Your weekly call")).to_contain_text("Saturdays at 10 AM")
        expect(pg.get_by_role("heading", name="Also calling Elder")).to_be_visible()
        expect(pg.get_by_text("Sundays at 5 PM")).to_be_visible()
        axe("Guardian's weekly call")
        go("/app/guardian/calendar")
        sat = pg.locator('button[aria-label^="Saturday, October 24"]')
        expect(sat).to_have_attribute("aria-label", re.compile(r"weekly call 10:00\s?AM"))
        expect(sat.locator(".chip-call .cal-chip-n")).to_have_attribute("data-t", "Weekly call")
        expect(pg.locator('button[aria-label^="Sunday, October 25"]')).to_have_attribute("aria-label", re.compile(r"weekly call 5:00\s?PM"))
        sat.click()
        call = pg.get_by_role("link").filter(has_text="Weekly call, 10 AM")
        expect(call).to_contain_text("You call Elder")
        axe("Guardian's calendar with weekly calls")

    step("CC-141 AC1 Guardian sets Saturdays at 10 AM, and both calls show on her calendar", guardian_sets_one)

    def line(text):
        return pg.get_by_role("region", name="Calls today").get_by_role("link").filter(has_text=text)

    def elder_sees_it():
        at(SUN_MORNING)
        signin("elder")
        go("/app/elder")
        expect(line("Call with Family member at 5 PM")).to_be_visible()
        expect(line("Guardian")).to_have_count(0)  # Guardian's call is on Saturdays
        at(SUN_SOON)
        go("/app/elder")
        soon = line("Family member calls you in 10 minutes")
        expect(soon).to_be_visible()
        size_is(soon.locator(".v"), 1.35, "The weekly call line")
        expect(soon.locator(".avatar")).to_have_count(1)
        tall(soon, "The weekly call line")
        axe("Elder's home with a weekly call soon")
        soon.click()
        pg.wait_for_url(re.compile(r".*/app/elder/call\?first=m-family$"))
        expect(pg.locator(".call-card").first).to_have_attribute("aria-label", re.compile(r"^Call Family member, "))
        assert pg.locator(".call-card").first.get_attribute("href") == FAMILY_TEL

    step("CC-141 AC2, AC3, AC5 Sunday: the call on Elder's home with their picture, '10 minutes', and it opens her call screen", elder_sees_it)

    def family_reminder():
        at(SUN_SOON_2)
        signin("family")
        go("/app/family/alerts")
        expect(pg.get_by_role("button").filter(has_text="Your weekly call with Elder is at 5 PM.").first).to_be_visible()

    step("CC-141 AC3 Family member gets an in-app reminder 10 minutes before", family_reminder)

    def skip_week():
        go("/app/family/weekly-call")
        pg.get_by_role("button", name="Can't make it this week").click()
        expect(pg.get_by_text("Skipped this week only")).to_be_visible()
        expect(pg.get_by_text("Skipped this week. Elder sees you'll call the week after.")).to_be_visible()
        signin("elder")
        go("/app/elder")
        skipped = line("Family member can't call today and will call next Sunday.")
        expect(skipped).to_be_visible()
        expect(skipped).to_contain_text("You can still call them")
        axe("Elder's home with a skipped week")
        signin("family")
        go("/app/family/weekly-call")
        pg.get_by_role("button", name="I can call after all").click()
        expect(pg.get_by_text("Back on for this week")).to_be_visible()
        signin("elder")
        go("/app/elder")
        expect(line(re.compile(r"Family member calls you in \d+ minutes?"))).to_be_visible()

    step("CC-141 AC4 Can't make it this week: Elder is told they'll call next Sunday, and it can be put back", skip_week)

    def stop_it():
        signin("family")
        go("/app/family/weekly-call")
        pg.get_by_role("region", name="Your weekly call").get_by_role("button", name="Stop weekly call").click()
        sheet = pg.get_by_role("dialog", name="Stop your weekly call?")
        expect(sheet).to_be_visible()
        sheet.get_by_role("button", name="Stop weekly call").click()
        expect(pg.get_by_text("Weekly call stopped")).to_be_visible()
        expect(pg.get_by_role("button", name="Save weekly call")).to_be_visible()
        signin("elder")
        go("/app/elder")
        expect(pg.get_by_role("region", name="Calls today")).to_have_count(0)
        at(NEXT_SUN)
        go("/app/elder")
        expect(pg.get_by_role("region", name="Calls today")).to_have_count(0)
        go("/app/elder/privacy")
        entry = pg.get_by_text("removed a weekly call with Elder").first
        expect(entry).to_be_visible()
        expect(entry).to_contain_text("Family member")

    step("CC-141 AC6 Family member stops it: off Elder's home now and next week, and the log says who", stop_it)

    pg.context.close()
    b.close()

page_errs = [e for e in errs if "favicon" not in e]
if page_errs:
    results.append("FAIL  page errors: " + " | ".join(page_errs[:5]))
print("\n" + "\n".join(results))
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
sys.exit(1 if failed else 0)
