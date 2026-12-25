import { useEffect, useRef, useState, type CSSProperties } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate, Link } from "react-router-dom";
import {
  Bell, Home, Pill, CheckCircle2, Users, CalendarDays, Activity, BarChart3, StickyNote, Shield, Settings, MoreHorizontal, IdCard, Siren, Lock, ScanFace, PauseCircle, ChevronDown, HeartPulse, CalendarHeart, MessageCircleHeart, HandHeart,
  HousePlus, ListChecks, Phone, Heart, Plane, NotebookPen, Package,
  CalendarRange, Coffee, ClipboardCheck, LifeBuoy, Scale, CalendarCheck,
  ShieldQuestion, KeyRound, CloudLightning, PhoneIncoming, ShieldCheck,
  // Sprint 41, CC-141
  PhoneCall,
  // Sprint 45: advance-care papers (CC-220) and family by text (CC-223 – CC-225).
  FileText, MessageSquareText,
} from "lucide-react";
import { Clock as HoursIcon } from "lucide-react"; // Sprint 41, CC-152
import { useStore } from "../data/store";
import { activeSos, alertsFor, alertLink, member, meId, nameOf, pendingApprovals, unreadCount, clock } from "../data/selectors";
import type { Persona, Alert, State } from "../data/types";
import { Avatar, Sheet } from "./ui";
import { Logo } from "./Logo";
import PersonaSheet from "./PersonaSheet";
import { PrivacyShield, WelcomeTour, NpsCard } from "./Extras";
import { fmtTime } from "../lib/time";
import { inChat, unreadChat } from "../data/everyday";
import { coverView } from "../data/away";
import { myCover } from "../data/breaks";
import { showsPlanB } from "../data/planB";
import { expiredCount } from "../data/credentials"; // Sprint 41, CC-171
import { lowCount, showsSupplies } from "../data/careSupplies";
import { callView } from "../data/checkinCalls";
import { canSeeDecisions } from "../data/decisions";
import { checkToAnswer } from "../data/careCheck";
import { checksToAnswer, hasSafeWord } from "../data/safeWord";
import { powerShows } from "../data/powerOut";
import { canSetWeekly } from "../data/weeklyCalls"; // Sprint 41, CC-141
import { Repeat } from "lucide-react"; // Sprint 46
import { gapCount } from "../data/standingJobs"; // Sprint 46, CC-363
import { canPlanVisits } from "../data/visits"; // Sprint 46, CC-357
import { Gift, Timer, UserRound } from "lucide-react"; // Sprint 47
import { myThanks } from "../data/thanks"; // Sprint 47, CC-387
import { checkinsFor, visitsToCheckIn } from "../data/visitCheckins"; // Sprint 47, CC-364, CC-365
import { BookUser, CalendarPlus, HeartHandshake, History, Search, Trash2 } from "lucide-react"; // Sprint 49
import { MotionRoot } from "./sprint51"; // Sprint 51, CC-497, CC-498
import { s52Items } from "./s52Menu"; // Sprint 52
import { canConfirm as canConfirmDoses, toCheck as toCheckDoses } from "../data/secondCheck"; // Sprint 56, CC-484
import { BedDouble, DoorOpen, Footprints, Hospital, Mic, Printer, Repeat2, ShoppingBag, Syringe, Utensils } from "lucide-react"; // Sprint 52
import { Megaphone, Target } from "lucide-react"; // Sprint 53
import { s53Items } from "./s53Menu"; // Sprint 53
import { s54Items } from "./s54Menu"; // Sprint 54
import { s55Items } from "./s55Menu"; // Sprint 55
import { s57Items } from "./s57Menu"; // Sprint 57
import { s58Items } from "./s58Menu"; // Sprint 58
import { s59Items } from "./s59Menu"; // Sprint 59
import { s61Items } from "./s61Menu"; // Sprint 61
import { s62Items } from "./s62Menu"; // Sprint 62
import { s65Items } from "./s65Menu"; // Sprint 65
import { OfflineBanner } from "./s58Widgets"; // Sprint 58, CC-551
import { ReadPrefsSync } from "./s55Widgets"; // Sprint 55, CC-448
import { WelcomeGuideGate } from "./s54Widgets"; // Sprint 54, CC-415
import { HelpMenu, ShortcutsLayer } from "./s53Widgets"; // Sprint 53, CC-470, CC-435
import { Car, Pill as PillIcon } from "lucide-react"; // Sprint 50
import { can } from "../data/policy"; // Sprint 49
import { recentlyDeleted } from "../data/trash"; // Sprint 49, CC-429
import { isAsked } from "../data/wellbeingCheckin"; // Sprint 49, CC-148
import { DemoBanner, DoseConflictToasts } from "./saferDoses";
import { ElderSayProvider } from "./elderSay";
import { ScreenArea } from "./screenError"; // Sprint 47, CC-381
import { guardianMenu, badgeCount, badgeName, moreTab, isAt, TOOLS_ROUTE, type NavItem, type ShellContext } from "./guardianMenu";
import { SideLink, GuardianSideNav, GuardianMoreMenu } from "./guardianNav";
import "./shell.css";

export default function AppShell({ persona }: { persona: Persona }) {
  const { state, actions } = useStore();
  const loc = useLocation();
  const nav = useNavigate();
  const [switcher, setSwitcher] = useState(false);
  const [more, setMore] = useState(false);
  const [locked, setLocked] = useState(false);
  const [shortcuts, setShortcuts] = useState(false); // Sprint 53, CC-435
  const me = member(state, meId(persona));
  const sos = activeSos(state);

  // CC-330: the More sheet takes focus when it opens and gives it back to the More tab when it closes without
  // going anywhere, so a keyboard user isn't left behind the sheet.
  const moreTabRef = useRef<HTMLButtonElement>(null);
  const moreSheetRef = useRef<HTMLDivElement>(null);
  const backToMore = useRef(false);
  useEffect(() => {
    if (more) {
      moreSheetRef.current?.querySelector<HTMLElement>("a[href], button")?.focus();
    } else if (backToMore.current) {
      backToMore.current = false;
      moreTabRef.current?.focus();
    }
  }, [more]);
  const closeMore = (back: boolean) => { backToMore.current = back; setMore(false); };

  useEffect(() => { if (state.persona !== persona) actions.setPersona(persona); }, [persona, state.persona, actions]);

  const [npsNow, setNpsNow] = useState(false);
  useEffect(() => {
    const show = () => setNpsNow(true);
    window.addEventListener("cc:nps", show);
    return () => window.removeEventListener("cc:nps", show);
  }, []);

  // Session timeout (CC-14): lock after inactivity. Caregiver & guardian always;
  // the elder app only if she (or Guardian, with her) turns it on.
  const lockMin = persona === "elder" ? state.settings.elderLockMin : state.settings.sessionLockMin;
  useEffect(() => {
    let last = Date.now();
    const bump = () => { last = Date.now(); };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => { if (lockMin > 0 && Date.now() - last > lockMin * 60000) setLocked(true); }, 15000);
    const lockNow = () => setLocked(true);
    window.addEventListener("cc:lock", lockNow);
    return () => { events.forEach((e) => window.removeEventListener(e, bump)); clearInterval(t); window.removeEventListener("cc:lock", lockNow); };
  }, [persona, lockMin]);

  // Notification banners for alerts that arrive while the app is open.
  // Only alerts created after this screen opened get a banner; older ones live in Alerts.
  const seen = useRef<Set<string>>(new Set());
  const openedAt = useRef(clock(state).getTime());
  const [banner, setBanner] = useState<Alert | null>(null);
  useEffect(() => {
    const mine = alertsFor(state, persona);
    const fresh = mine.find((a) => !seen.current.has(a.id) && new Date(a.at).getTime() >= openedAt.current - 1000);
    mine.forEach((a) => seen.current.add(a.id));
    // Sprint 65, CC-590: a silent one is on the list and the bell, with no banner.
    if (fresh && !fresh.silent) setBanner(fresh);
  }, [state, persona]);
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 7000);
    return () => clearTimeout(t);
  }, [banner]);

  if (!state.signedIn[persona]) return <Navigate to={`/app/sign-in/${persona}`} replace />;

  // CC-330: Guardian's menu is grouped by route in guardianMenu.ts (Care, Circle, Records, then "Plan ahead and more
  // tools"). Add a Guardian item here as usual; until guardianMenu.ts names its route, it lands behind that link.
  const items: NavItem[] =
    persona === "guardian"
      ? [
          { to: "/app/guardian", label: "Home", icon: Home, tab: true },
          { to: "/app/guardian/health", label: "Health", icon: HeartPulse, tab: true },
          { to: "/app/guardian/calendar", label: "Calendar", icon: CalendarHeart, tab: true },
          { to: "/app/guardian/chat", label: "Chat", icon: MessageCircleHeart, badge: unreadChat(state, meId("guardian")), tab: true },
          { to: "/app/guardian/approvals", label: "Approvals", icon: CheckCircle2, badge: pendingApprovals(state).length },
          { to: "/app/guardian/meds", label: "Medications", icon: Pill },
          { to: "/app/guardian/schedule", label: "Shift schedule", icon: CalendarDays },
          // CC-264, CC-268: repeating rotas and four weeks of coverage.
          { to: "/app/guardian/rota", label: "Rota & coverage", icon: CalendarRange },
          { to: "/app/guardian/circle", label: "Care circle", icon: Users },
          // Sprint 41, CC-171: paid caregivers' credentials, with how many have expired.
          { to: "/app/guardian/credentials", label: "Caregiver credentials", icon: ShieldCheck, badge: expiredCount(state) },
          { to: "/app/guardian/feed", label: "Activity", icon: Activity },
          { to: "/app/guardian/digest", label: "Weekly digest", icon: BarChart3 },
          { to: "/app/guardian/help", label: "Help board", icon: HandHeart },
          // CC-322: the shared care supplies list, with how many are running low.
          { to: "/app/guardian/supplies", label: "Care supplies", icon: Package, badge: lowCount(state, meId("guardian")) },
          // CC-285: Elder's daily check-in call.
          { to: "/app/guardian/check-in-call", label: "Check-in call", icon: PhoneIncoming },
          // Sprint 41, CC-141: Guardian's regular weekly call to Elder.
          { to: "/app/guardian/weekly-call", label: "Weekly call", icon: PhoneCall },
          // Sprint 46: the shared visit plan with holidays (CC-357, CC-358), and standing jobs with their gaps (CC-361 – CC-363).
          { to: "/app/guardian/visits", label: "Visits", icon: CalendarHeart },
          { to: "/app/guardian/jobs", label: "Standing jobs", icon: Repeat, badge: gapCount(state, meId("guardian")) },
          { to: "/app/guardian/coming-home", label: "Coming home", icon: HousePlus },
          // Sprint 45, CC-220: where Elder's advance-care papers are. CC-223: family who use Circle Care only by text.
          { to: "/app/guardian/advance-care", label: "Advance-care papers", icon: FileText },
          { to: "/app/guardian/text-members", label: "Family by text", icon: MessageSquareText },
          { to: "/app/guardian/questions", label: "Visit questions", icon: ListChecks },
          { to: "/app/guardian/calls", label: "Call log", icon: Phone },
          { to: "/app/guardian/about-me", label: "What matters to Elder", icon: Heart },
          // CC-138: notes on Elder's home.
          { to: "/app/guardian/memory-aids", label: "Memory aids", icon: NotebookPen },
          // CC-229: Guardian's away dates and who covers.
          { to: "/app/guardian/away", label: "Away mode", icon: Plane },
          // CC-279: a regular weekly break, covered by family.
          { to: "/app/guardian/breaks", label: "Weekly break", icon: Coffee },
          // CC-300: one family member who takes over if Guardian can't be reached.
          { to: "/app/guardian/plan-b", label: "Plan B", icon: LifeBuoy },
          // CC-297: bigger choices, with Elder's view first.
          { to: "/app/guardian/family-decisions", label: "Family decisions", icon: Scale },
          // CC-303: every 3 months, a short look back.
          { to: "/app/guardian/care-check", label: "3-month check", icon: CalendarCheck },
          // CC-282 – CC-284: each care task's steps and training.
          { to: "/app/guardian/tasks", label: "Care tasks", icon: ClipboardCheck },
          // Sprint 51, CC-493: checklists to add to any care task.
          { to: "/app/guardian/checklists", label: "Checklists", icon: ListChecks },
          // CC-317, CC-318: "Is this really them?" checks and scam reports.
          { to: "/app/guardian/scam-help", label: "Scam help", icon: ShieldQuestion, badge: checksToAnswer(state, meId("guardian")).length },
          // CC-316: the family safe word. CC-319 – CC-321: storms and outages.
          { to: "/app/guardian/safe-word", label: "Family safe word", icon: KeyRound },
          { to: "/app/guardian/power", label: "Power & weather", icon: CloudLightning },
          // Sprint 47: visit check-ins (CC-364), my help profile (CC-391), my thanks (CC-387), my week (CC-367).
          { to: "/app/guardian/visit-checkins", label: "Visit check-ins", icon: ClipboardCheck, badge: visitsToCheckIn(state, meId("guardian")).length },
          { to: "/app/guardian/profile", label: "My profile", icon: UserRound },
          { to: "/app/guardian/thanks", label: "My thanks", icon: Gift, badge: myThanks(state, meId("guardian")).filter((t) => !t.seenAt).length },
          { to: "/app/guardian/my-week", label: "My week", icon: Timer },
          // Sprint 56, CC-368: everyone's coordination minutes this week, and one suggested hand-off.
          { to: "/app/guardian/load-board", label: "Load board", icon: Scale },
          // Sprint 49: contacts (CC-406), medicine history (CC-419), Recently deleted (CC-429), search (CC-412),
          // her own weekly check-in (CC-148) and the calendar feed (CC-388).
          { to: "/app/guardian/search", label: "Search", icon: Search },
          { to: "/app/guardian/contacts", label: "Contacts", icon: BookUser },
          { to: "/app/guardian/med-history", label: "Medicine history", icon: History },
          // Sprint 50: rides to appointments (CC-461) and what pills look like (CC-459).
          { to: "/app/guardian/rides", label: "Rides", icon: Car },
          { to: "/app/guardian/pill-looks", label: "What pills look like", icon: PillIcon },
          { to: "/app/guardian/recently-deleted", label: "Recently deleted", icon: Trash2 },
          { to: "/app/guardian/my-checkin", label: "My weekly check-in", icon: HeartHandshake },
          { to: "/app/guardian/calendar-feed", label: "Calendar feed", icon: CalendarPlus },
          // Sprint 52: the Christmas privacy stories.
          { to: "/app/guardian/vaccines", label: "Vaccines", icon: Syringe },
          { to: "/app/guardian/usual-day", label: "Elder's usual day", icon: BedDouble },
          { to: "/app/guardian/meals-sleep", label: "Meals and sleep", icon: Utensils },
          { to: "/app/guardian/voice-notes", label: "Voice notes", icon: Mic },
          { to: "/app/guardian/med-chart", label: "Medicine chart", icon: Printer },
          { to: "/app/guardian/hospital", label: "Hospital stay", icon: Hospital },
          { to: "/app/guardian/falls", label: "Falls", icon: Footprints },
          { to: "/app/guardian/spare-keys", label: "Spare keys", icon: KeyRound },
          { to: "/app/guardian/visit-swaps", label: "Swap a visit", icon: Repeat2 },
          { to: "/app/guardian/errands", label: "Errand runs", icon: ShoppingBag },
          { to: "/app/guardian/second-check", label: "Second check", icon: ShieldCheck },
          { to: "/app/guardian/circle-changes", label: "Circle changes", icon: DoorOpen },
          // Sprint 53: the announcements board (CC-530) and Elder's weekly goal (CC-520).
          { to: "/app/guardian/notices", label: "Announcements", icon: Megaphone },
          { to: "/app/guardian/weekly-goal", label: "Weekly goal", icon: Target },
          // Sprint 54: house notes (CC-413), life story (CC-371), care binder (CC-393) and the welcome note (CC-416).
          ...s54Items("guardian"),
          // Sprint 55: wish list (CC-369), our year together (CC-396), photo of the day (CC-487), dates (CC-532).
          ...s55Items("guardian"),
          ...s57Items("guardian"),
          // Sprint 58: on-call evenings (CC-537), the month recap (CC-549) and tasks while visiting (CC-543).
          ...s58Items("guardian"),
          // Sprint 59: the week ahead (CC-541, CC-542) and corrections to a record (CC-351).
          ...s59Items("guardian"),
          // Sprint 61: care words (CC-490) and My notes (CC-567).
          ...s61Items("guardian"),
          // Sprint 62: today's hand-off, ready to print (CC-579).
          ...s62Items("guardian"),
          // Sprint 65: food and moving notes, My rest check, circle starters and the sitter link.
          ...s65Items("guardian"),
          { to: "/app/guardian/notes", label: "Notes & documents", icon: StickyNote },
          { to: "/app/guardian/card", label: "Emergency card", icon: IdCard },
          { to: "/app/guardian/privacy", label: "Privacy Center", icon: Shield },
          { to: "/app/guardian/settings", label: "Settings", icon: Settings },
        ]
      : persona === "caregiver"
        ? [
            { to: "/app/caregiver", label: "Today", icon: Home, tab: true },
            { to: "/app/caregiver/schedule", label: "Schedule", icon: CalendarDays, tab: true },
            // Sprint 41, CC-152: her hours from check-in and check-out, under More.
            { to: "/app/caregiver/hours", label: "My hours", icon: HoursIcon },
            { to: "/app/caregiver/notes", label: "Notes", icon: StickyNote, tab: true },
            { to: "/app/caregiver/card", label: "Emergency card", icon: IdCard, tab: true },
            // CC-165: Caregiver gets a Chat tab only once Elder or Guardian adds her.
            ...(inChat(state, meId("caregiver")) ? [{ to: "/app/caregiver/chat", label: "Chat", icon: MessageCircleHeart, badge: unreadChat(state, meId("caregiver")), tab: true }] : []),
            // CC-209: the Help board, under More.
            { to: "/app/caregiver/help", label: "Help board", icon: HandHeart },
            // CC-322: the care supplies list, only while on shift.
            ...(showsSupplies(state, meId("caregiver")) ? [{ to: "/app/caregiver/supplies", label: "Care supplies", icon: Package }] : []),
            // CC-217: the visit question list, while on shift.
            { to: "/app/caregiver/questions", label: "Visit questions", icon: ListChecks },
            // CC-219, CC-226: during shifts, what Elder shares with Caregiver.
            { to: "/app/caregiver/about-me", label: "What matters to Elder", icon: Heart },
            { to: "/app/caregiver/calls", label: "Call log", icon: Phone },
            { to: "/app/caregiver/memory-aids", label: "Memory aids", icon: NotebookPen },
            // CC-297: only once Elder adds Caregiver, and only during her shifts.
            ...(canSeeDecisions(state, meId("caregiver")) ? [{ to: "/app/caregiver/family-decisions", label: "Family decisions", icon: Scale }] : []),
            // CC-319, CC-321: Elder's power plan, during shifts, once there's one.
            ...(powerShows(state, meId("caregiver")) ? [{ to: "/app/caregiver/power", label: "Power plan", icon: CloudLightning }] : []),
            // Sprint 47: visit check-ins (CC-364), my help profile (CC-391), my thanks (CC-387).
            ...(checkinsFor(state, meId("caregiver")).length || visitsToCheckIn(state, meId("caregiver")).length ? [{ to: "/app/caregiver/visit-checkins", label: "Visit check-ins", icon: ClipboardCheck, badge: visitsToCheckIn(state, meId("caregiver")).length }] : []),
            { to: "/app/caregiver/profile", label: "My profile", icon: UserRound },
            { to: "/app/caregiver/thanks", label: "My thanks", icon: Gift, badge: myThanks(state, meId("caregiver")).filter((t) => !t.seenAt).length },
            // Sprint 49: search, contacts, medicine history (on shift), Recently deleted, her check-in, calendar feed, settings.
            ...sprint49Items(state, "caregiver"),
          ]
        : persona === "family"
          ? [
              { to: "/app/family", label: "Help", icon: HandHeart, tab: true },
              { to: "/app/family/chat", label: "Chat", icon: MessageCircleHeart, badge: unreadChat(state, meId("family")), tab: true },
              // CC-243: today's doses, with who marked each one.
              { to: "/app/family/doses", label: "Today's doses", icon: Pill },
              // CC-322: the care supplies list. Without the names, only "Care supplies" and how many are low.
              ...(showsSupplies(state, meId("family")) ? [{ to: "/app/family/supplies", label: "Care supplies", icon: Package }] : []),
              // CC-285: Elder's check-in call, once one is set up, with the number masked.
              ...(callView(state, meId("family")) ? [{ to: "/app/family/check-in-call", label: "Check-in call", icon: PhoneIncoming }] : []),
              // Sprint 41, CC-141: Family member's regular weekly call to Elder, while Elder's sharing allows it.
              ...(canSetWeekly(state, meId("family")) ? [{ to: "/app/family/weekly-call", label: "Weekly call", icon: PhoneCall }] : []),
              // Sprint 46: the shared visit plan (CC-357), while Elder's sharing allows it, and standing jobs (CC-361, CC-362).
              ...(canPlanVisits(state, meId("family")) ? [{ to: "/app/family/visits", label: "Visits", icon: CalendarHeart }] : []),
              { to: "/app/family/jobs", label: "Standing jobs", icon: Repeat },
              { to: "/app/family/shifts", label: "My shifts", icon: CalendarDays },
              { to: "/app/family/questions", label: "Questions", icon: ListChecks, tab: true },
              { to: "/app/family/card", label: "Emergency card", icon: IdCard, tab: true },
              { to: "/app/family/about-me", label: "What matters to Elder", icon: Heart },
              { to: "/app/family/calls", label: "Call log", icon: Phone },
              { to: "/app/family/memory-aids", label: "Memory aids", icon: NotebookPen },
              // CC-229: when Guardian asks someone to cover for her.
              ...(coverView(state, meId("family")) ? [{ to: "/app/family/away", label: "Covering for Guardian", icon: Plane }] : []),
              // CC-280: a break they cover, now or one they've taken.
              ...((() => { const c = myCover(state, meId("family")); return c.active || c.claimed.length || c.last; })() ? [{ to: "/app/family/breaks", label: "Guardian's break", icon: Coffee }] : []),
              // CC-300: when Guardian asks Family member to be her Plan B.
              ...(showsPlanB(state, meId("family")) ? [{ to: "/app/family/plan-b", label: "Plan B", icon: LifeBuoy }] : []),
              // CC-297: once Elder adds Family member to family decisions.
              ...(canSeeDecisions(state, meId("family")) ? [{ to: "/app/family/family-decisions", label: "Family decisions", icon: Scale }] : []),
              // CC-304: while Guardian's 3-month check asks Family member three questions.
              ...(checkToAnswer(state, meId("family")) ? [{ to: "/app/family/care-check", label: "3-month check", icon: CalendarCheck }] : []),
              // CC-317: "Did you just call Elder?", while a check waits for Family member.
              ...((() => { const c = checksToAnswer(state, meId("family"))[0]; return c ? [{ to: `/app/family/call-check/${c.id}`, label: "Did you just call Elder?", icon: PhoneIncoming }] : []; })()),
              // CC-316: once Elder has a family safe word. CC-319, CC-321: once there's a power plan.
              ...(hasSafeWord(state) ? [{ to: "/app/family/safe-word", label: "Family safe word", icon: KeyRound }] : []),
              ...(powerShows(state, meId("family")) ? [{ to: "/app/family/power", label: "Power plan", icon: CloudLightning }] : []),
              // Sprint 47: visit check-ins (CC-364), my help profile (CC-391), my thanks (CC-387), my week (CC-367).
              { to: "/app/family/visit-checkins", label: "Visit check-ins", icon: ClipboardCheck, badge: visitsToCheckIn(state, meId("family")).length },
              { to: "/app/family/profile", label: "My profile", icon: UserRound },
              { to: "/app/family/thanks", label: "My thanks", icon: Gift, badge: myThanks(state, meId("family")).filter((t) => !t.seenAt).length },
              { to: "/app/family/my-week", label: "My week", icon: Timer },
              // Sprint 56, CC-484: once Guardian picks Family member to confirm dose changes.
              ...(canConfirmDoses(state, meId("family")) ? [{ to: "/app/family/second-check", label: "Second check", icon: ShieldCheck, badge: toCheckDoses(state, meId("family")).length }] : []),
              // Sprint 49: search, contacts, medicine history, Recently deleted, his check-in, calendar feed, settings.
              ...sprint49Items(state, "family"),
            ]
          : [];

  const tabs = items.filter((i) => i.tab);
  const extra = items.filter((i) => !i.tab);
  const menu = persona === "guardian" ? guardianMenu(items) : null;
  const moreInfo = moreTab(extra);
  // The More tab reads as the current one while a screen from behind it is open.
  const inMore = !tabs.some((i) => isAt(loc.pathname, i.to)) && (loc.pathname === TOOLS_ROUTE || extra.some((i) => isAt(loc.pathname, i.to)));
  const tabText = (i: NavItem) => (i.label === "Medications" ? "Meds" : i.label === "Emergency card" ? "Card" : i.label);
  const shell: ShellContext = { navItems: items };
  const paused = state.settings.sharingPaused && persona === "caregiver" && !loc.pathname.endsWith("/sos");
  const elderStyle = persona === "elder" ? ({ "--text-base": state.settings.textSize === "large" ? "19px" : state.settings.textSize === "xl" ? "22px" : "26px" } as CSSProperties) : undefined;
  const unread = unreadCount(state, persona);

  return (
    <div className={`app app-${persona} ${persona === "elder" && state.settings.highContrast ? "hc" : ""} ${items.length ? "has-nav" : ""}`} style={elderStyle}>
      <header className="app-top">
        <Link to={persona === "elder" ? "/app/elder" : `/app/${persona}`} className="app-brand" aria-label="Circle Care home"><Logo size={26} /><span>Circle Care</span></Link>
        <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
          {/* Sprint 53, CC-470: help with What's new and keyboard shortcuts. */}
          <HelpMenu persona={persona} openShortcuts={() => setShortcuts(true)} />
          <button className="demo-pill" onClick={() => setSwitcher(true)} aria-label={`Demo · ${me?.short}. Demo mode. Viewing as ${me?.short}. Switch person`}>
            <span className="demo-dot" /> Demo · {me?.short} <ChevronDown size={16} />
          </button>
          {persona !== "elder" && (
            <NavLink to={`/app/${persona}/alerts`} className="icon-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
              <Bell size={22} />
              {/* CC-671: drawn like the tab counts, 99+ at 100 or more. The link's name carries the full number. */}
              {unread > 0 && <span className="dot-count" aria-hidden="true" data-count={badgeCount(unread)} />}
            </NavLink>
          )}
        </div>
      </header>
      {/* Sprint 53, CC-435: keyboard shortcuts, off for Elder and for anyone who turned them off. */}
      <ShortcutsLayer persona={persona} open={shortcuts} setOpen={setShortcuts} />
      <WelcomeGuideGate />
      {/* Sprint 55, CC-448: Read aloud uses Elder's speed and voice while she is signed in. */}
      <ReadPrefsSync />

      {items.length > 0 && (
        <aside className="app-side" aria-label="Sections">
          <div className="side-me"><Avatar m={me} size={40} /><div><b>{me?.name}</b><span className="tiny" style={{ display: "block" }}>{me?.relation}</span></div></div>
          {menu ? (
            <GuardianSideNav menu={menu} path={loc.pathname} />
          ) : (
            <nav className="side-nav">
              {items.map((i) => <SideLink key={i.to} i={i} path={loc.pathname} />)}
            </nav>
          )}
        </aside>
      )}

      <main className="app-main" id="main">
        {sos && persona !== "elder" && !loc.pathname.endsWith("/sos") && (
          <button className="sos-bar" onClick={() => nav(`/app/${persona}/sos`)}>
            <Siren size={22} />
            <span className="grow"><b>{sos.status === "active" ? "Elder pressed SOS" : `${nameOf(state, sos.responderId)} is responding to Elder's SOS`}</b> <span className="sos-time">at {fmtTime(sos.startedAt)}</span></span>
            <span className="sos-cta">{sos.status === "active" ? "Respond" : "View"}</span>
          </button>
        )}
        {state.settings.sharingPaused && persona === "guardian" && (
          <div className="info-bar"><PauseCircle size={20} /> Elder has paused sharing. You still have access as her legal guardian; other members only receive emergency alerts.</div>
        )}
        {/* Sprint 58, CC-551: a calm note on every screen while the browser is offline; it closes on its own. */}
        <OfflineBanner />
        {!paused && (npsNow || loc.pathname === `/app/${persona}`) && <div className="page narrow" style={{ paddingBottom: 0 }}><NpsCard persona={persona} force={npsNow} onDone={() => setNpsNow(false)} /></div>}
        {state.demoScenario && <div className="page narrow" style={{ paddingBottom: 0 }}><DemoBanner /></div>}
        {/* Sprint 51, CC-497, CC-498: the member's motion and glow pick on the page, and the one-time Calm note. */}
        <MotionRoot />
        <DoseConflictToasts />
        {/* CC-381: a screen that fails to draw shows a calm card; the header, menu and tabs stay. */}
        <ScreenArea persona={persona}>{paused ? <PausedScreen /> : persona === "elder" ? <ElderSayProvider readAloud={state.settings.readAloud}><Outlet /></ElderSayProvider> : <Outlet context={shell} />}</ScreenArea>
      </main>

      {tabs.length > 0 && (
        <nav className="tabbar" aria-label="Tabs">
          {tabs.map((i) => (
            <NavLink key={i.to} to={i.to} end className="tab" aria-label={badgeName(tabText(i), i)}>
              <span className="tab-icon"><i.icon size={24} />{!!i.badge && <span className="dot-count sm" aria-hidden="true" data-count={badgeCount(i.badge)} />}</span>
              <span className="tab-label">{tabText(i)}</span>
            </NavLink>
          ))}
          {extra.length > 0 && (
            <button ref={moreTabRef} type="button" className={`tab${inMore ? " active" : ""}`} onClick={() => setMore(true)}
              aria-haspopup="dialog" aria-expanded={more} aria-label={moreInfo.count ? moreInfo.name : undefined}>
              <span className="tab-icon"><MoreHorizontal size={24} />{moreInfo.count > 0 && <span className="dot-count sm" aria-hidden="true" data-count={badgeCount(moreInfo.count)} />}</span>
              <span className="tab-label">More</span>
            </button>
          )}
        </nav>
      )}

      {more && (
        <Sheet title="More" onClose={() => closeMore(true)}>
          <div ref={moreSheetRef}>
            {menu ? (
              <GuardianMoreMenu menu={menu} onTabBar={tabs} onGo={() => closeMore(false)} />
            ) : (
              <div className="list">
                {extra.map((i) => (
                  <button key={i.to} className="list-row has-icon" onClick={() => { closeMore(false); nav(i.to); }}>
                    <i.icon size={22} color="var(--blue)" /> <span className="list-title grow">{i.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Sheet>
      )}

      {banner && (
        <div className="banner-stack" aria-live="assertive">
          <button className={`banner ${banner.severity === "critical" ? "critical" : ""}`} onClick={() => {
            setBanner(null);
            // /app/sos, /app/chat and /app/help open that page for whoever is signed in.
            const to = alertLink(persona, banner.link);
            nav(to ?? (persona === "elder" ? "/app/elder" : `/app/${persona}/alerts`));
          }}>
            <Logo size={34} />
            <span className="grow">
              <span className="row between"><b style={{ fontSize: 15 }}>Circle Care</b><span className="tiny">now</span></span>
              <span style={{ display: "block", fontSize: 15 }}>{banner.title}</span>
              <span className="tiny" style={{ display: "block", marginTop: 2 }}>Lock-screen text above has no health details. Tap to see more.</span>
            </span>
          </button>
        </div>
      )}

      {locked && (
        <div className="lock-screen" role="dialog" aria-modal="true" aria-label="Circle Care is locked">
          <Lock size={40} color="var(--blue)" />
          <h2 className="t-lg">Circle Care is locked</h2>
          <p className="muted center balance" style={{ maxWidth: 360 }}>We lock the app after {lockMin} minute{lockMin === 1 ? "" : "s"} without activity so others can't see {persona === "elder" ? "your" : "Elder's"} information.</p>
          <button className="btn lg" onClick={() => setLocked(false)}><ScanFace size={22} /> Unlock with {persona === "elder" ? "your face" : "Face ID"}</button>
          <p className="tiny">Locked at {fmtTime(clock(state))}</p>
        </div>
      )}

      {switcher && <PersonaSheet onClose={() => setSwitcher(false)} />}
      {!switcher && !locked && <WelcomeTour persona={persona} />}
      <PrivacyShield />
    </div>
  );
}

function PausedScreen() {
  return (
    <div className="page center" style={{ paddingTop: 64 }}>
      <PauseCircle size={56} color="var(--elder)" style={{ margin: "0 auto" }} />
      <h1 className="t-lg" style={{ marginTop: 16 }}>Elder has paused sharing</h1>
      <p className="lede balance" style={{ maxWidth: 480, margin: "12px auto 0" }}>You'll still get her SOS alerts right away. Everything else will come back when she turns sharing on again.</p>
    </div>
  );
}

/** Sprint 49: the same seven screens for Caregiver and Family member, each only while its rules let them in. */
function sprint49Items(state: State, persona: "caregiver" | "family"): NavItem[] {
  const me = meId(persona);
  const base = `/app/${persona}`;
  return [
    { to: `${base}/search`, label: "Search", icon: Search },
    ...(can(state, me, "read", "contacts") ? [{ to: `${base}/contacts`, label: "Contacts", icon: BookUser }] : []),
    ...(can(state, me, "read", "medHistory") ? [{ to: `${base}/med-history`, label: "Medicine history", icon: History }] : []),
    // Sprint 50: rides to appointments (CC-461) and what pills look like (CC-459).
    ...(can(state, me, "read", "appointments") ? [{ to: `${base}/rides`, label: "Rides", icon: Car }] : []),
    ...(can(state, me, "read", "meds") ? [{ to: `${base}/pill-looks`, label: "What pills look like", icon: PillIcon }] : []),
    ...(recentlyDeleted(state, me).length ? [{ to: `${base}/recently-deleted`, label: "Recently deleted", icon: Trash2 }] : []),
    ...(isAsked(state, me) ? [{ to: `${base}/my-checkin`, label: "My weekly check-in", icon: HeartHandshake }] : []),
    // Sprint 51, CC-493: the circle's checklists, for a caregiver who writes care tasks.
    ...(persona === "caregiver" && can(state, me, "read", "tasks") ? [{ to: `${base}/checklists`, label: "Checklists", icon: ListChecks }] : []),
    { to: `${base}/calendar-feed`, label: "Calendar feed", icon: CalendarPlus },
    // Sprint 52: the Christmas privacy stories.
    ...s52Items(persona),
    // Sprint 53: announcements and Elder's weekly goal.
    ...s53Items(persona),
    // Sprint 54: house notes and Elder's life story.
    ...s54Items(persona),
    // Sprint 55: wish list, our year together, photo of the day and dates to remember.
    ...s55Items(persona),
    ...s57Items(persona),
    ...s58Items(persona),
    ...s59Items(persona),
    ...s61Items(persona),
    ...s62Items(persona),
    ...s65Items(persona),
    { to: `${base}/my-settings`, label: "My settings", icon: Settings },
  ];
}
