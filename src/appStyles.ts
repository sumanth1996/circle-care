// Sprint 41, CC-327: every stylesheet of the website and the app, loaded with the first page, in the order they
// had when the whole app was one bundle. The app screens now download only when someone opens them (App.tsx), but
// their styles stay here: a stylesheet that came with a screen's download would land after src/styles.css and could
// win where it lost before, so a page would look different. App.tsx imports this file first; src/main.tsx still
// imports src/styles.css last.
//
// A new stylesheet goes at the end of this list. src/__tests__/sprint41-platform.test.tsx fails if one is missing, or if the ones above change order.
import "./components/ring.css";
import "./components/icon-motion.css";
import "./pages/landing.css";
import "./pages/site/sprint42-website.css";
import "./pages/home.css";
import "./components/demoTour/demo-start.css";
import "./components/demoTour/demo-tour.css";
import "./pages/welcome.css";
import "./pages/account/account.css";
import "./components/sprint39.css";
import "./components/shell.css";
import "./components/everyday.css";
import "./components/chat.css";
import "./components/sprint42-lists.css";
import "./components/sprint33.css";
import "./components/sprint18.css";
import "./components/sprint20.css";
import "./components/sprint34.css";
import "./components/sprint22.css";
import "./components/sprint35.css";
import "./pages/elder/elder.css";
import "./pages/elder/sprint42-elder.css";
import "./components/sprint19.css";
import "./components/sprint40.css";
import "./components/sprint29.css";
import "./pages/caregiver/caregiver.css";
import "./pages/caregiver/sprint42-caregiver.css";
import "./pages/guardian/guardian.css";
import "./components/sprint32.css";
import "./pages/guardian/health.css";
import "./pages/guardian/calendar.css";
import "./pages/guardian/tools.css";
import "./components/help.css";
import "./components/sprint17.css";
import "./pages/internal/internal.css";
import "./pages/account/sprint42-login.css";
// Sprint 41, CC-326 and CC-327: the page for a link that doesn't exist, and the wait while a screen downloads.
import "./pages/site/sprint41-platform.css";
// Sprint 41: Guardian's credentials and renewal dates (CC-171, CC-157), the Caregiver's ask and hours (CC-149,
// CC-152), and Elder's practice, voice calls and weekly calls (CC-135, CC-137, CC-141).
import "./components/sprint41-guardian.css";
import "./components/askCircle.css";
import "./components/hours.css";
import "./components/sprint41.css";
// Sprint 45: Nothing Left Behind (CC-215, CC-216, CC-220, CC-223 – CC-225).
import "./components/sprint45.css";
import "./components/sprint46.css";
// Sprint 47: Thanks, Previews and a Steadier Site (CC-107, CC-352, CC-364 – CC-367, CC-379 – CC-391, CC-404, CC-405).
import "./components/sprint47.css";
// Sprint 48: Care Plan, Catch-up & Clear Chat (CC-158, CC-159, CC-348, CC-417, CC-418, CC-421 – CC-426).
import "./components/sprint48.css";
// Sprint 49: Contacts, Medicine History & Safe Undo (CC-109 – CC-447).
import "./components/sprint49.css";
import "./components/sprint50.css";
// Sprint 51: Calm Motion, Reach Me & Shared Changes. A member's Calm or Off wins through !important and
// html[data-calm] selectors, so logo-motion.css can stay last as Sprint 44 set it.
import "./components/sprint51.css";
// Sprint 52: the Christmas privacy stories.
import "./components/sprint52.css";
// Sprint 53: announcements, weekly goal, help menu, shortcuts and drafts.
import "./components/sprint53.css";
import "./components/sprint54.css";
import "./components/sprint55.css";
// Sprint 56: the load board (CC-368) and who can confirm a dose change (CC-484).
import "./components/sprint56.css";
// Sprint 57: everyday aids, where papers are kept, past recaps, examples on empty screens and "Is this for me?".
import "./components/sprint57.css";
import "./pages/site/sprint57-site.css";
// Sprint 58: calm saves, on-call evenings, the month recap, holiday invite cards, test alerts and fair shares.
import "./components/sprint58.css";
// Sprint 59: the week ahead, quiet members, the next-shift preview and corrections to a record.
import "./components/sprint59.css";
// Sprint 60: running late, waiting on someone, quick add and adding Circle Care to a phone's home screen.
import "./components/sprint60.css";
// Sprint 61: care words, Copy link and the chat's link cards, an item opened from a link, and My notes.
import "./components/sprint61.css";
// Sprint 62: "Want a reminder for this?", the Ask about reminders switch and today's hand-off, ready to print.
import "./components/sprint62.css";
// Sprint 62: the homepage's front door: Try the demo, How it works, Demo data tags, the walkthrough and Language.
import "./pages/site/sprint62-site.css";
// Sprint 65: the morning card, rest check, food and moving notes, circle starters, the sitter link and who looked.
import "./components/sprint65.css";
// Sprint 66: the case study page.
import "./pages/site/case-study.css";
// Sprint 71: large displays, from 1800px. After every screen's own sheet, so its sizes win there.
import "./wide.css";
import "./components/calm-motion.css";
// Sprint 44, CC-354 and CC-355: the logo moves and glows wherever it shows.
import "./components/logo-motion.css";
