// Sprint 41, CC-327: every stylesheet first, in the order the single bundle had (see appStyles.ts).
import "./appStyles";
import { HashRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { Suspense, lazy, useEffect } from "react";
import { useLocation, useParams } from "react-router-dom";
import { ToastProvider } from "./components/ui";
import Landing from "./pages/Landing";
import HowItWorks from "./pages/site/HowItWorks";
import Features from "./pages/site/Features";
import WhoItsFor from "./pages/site/WhoItsFor";
import Privacy from "./pages/site/Privacy";
import Pilot from "./pages/site/Pilot";
// Sprint 66: the case study, on this site.
import CaseStudy from "./pages/site/CaseStudy";
// Sprint 41, CC-326: the page for a link that doesn't exist.
// Sprint 46, CC-375: part of the website, so it reads only the small route and store-context modules, never the data layer.
import NotFound from "./pages/site/NotFound";
import { Accessibility, WhatsNew, Invited } from "./pages/site/Sprint50Site";
import { Status } from "./pages/site/Sprint51Site";
import { AccountProvider } from "./data/account";
// Sprint 41, CC-327: the website above is in the first download. Every screen below is under /app and downloads
// the first time it's needed: one appPage line per screen (src/components/lazyRoutes.tsx says how).
import { AppScreensWarmer, RouteWait, ScreenLoadBoundary, appPage } from "./components/lazyRoutes";
import { IdleWatch } from "./components/idleWarning"; // Sprint 50, CC-465
import { RecoveryWatch } from "./components/recoveryWatch"; // Sprint 69, CC-699
import { AppErrorBoundary } from "./components/screenError"; // Sprint 47, CC-381
// Sprint 46, CC-375: the data layer (the store and every data module) and the guided demo download with the /app
// screens, not with the homepage. The website never needed them; /app waits for them behind the same loading screen.
const StoreProvider = lazy(() => import("./data/store").then((m) => ({ default: m.StoreProvider })));
const DemoNotice = lazy(() => import("./components/demoTour/DemoTour").then((m) => ({ default: m.DemoNotice })));
const DemoTourCoach = lazy(() => import("./components/demoTour/DemoTour").then((m) => ({ default: m.DemoTourCoach })));
const Welcome = appPage(() => import("./pages/Welcome"));
const SignIn = appPage(() => import("./pages/SignIn"));
const TwoStep = appPage(() => import("./pages/account/TwoStep"));
const ForgotPassword = appPage(() => import("./pages/account/PasswordReset").then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = appPage(() => import("./pages/account/PasswordReset").then((m) => ({ default: m.ResetPassword })));
const CancelTwoStepReset = appPage(() => import("./pages/account/RecoverTwoStep").then((m) => ({ default: m.CancelTwoStepReset })));
const RecoverTwoStep = appPage(() => import("./pages/account/RecoverTwoStep").then((m) => ({ default: m.RecoverTwoStep })));
const RecoverWithSheet = appPage(() => import("./pages/account/RecoverWithSheet").then((m) => ({ default: m.RecoverWithSheet })));
const ConfirmEmail = appPage(() => import("./pages/account/emailAddress").then((m) => ({ default: m.ConfirmEmail }))); // Sprint 70, CC-705
const UndoRecovery = appPage(() => import("./pages/account/RecoverWithSheet").then((m) => ({ default: m.UndoRecovery })));
const AppShell = appPage(() => import("./components/AppShell"));
const ElderHome = appPage(() => import("./pages/elder/ElderHome"));
const ElderNext = appPage(() => import("./pages/elder/ElderNext"));
const ElderSos = appPage(() => import("./pages/elder/ElderSos"));
const ElderCall = appPage(() => import("./pages/elder/ElderCall"));
const PrivacyCenter = appPage(() => import("./pages/shared/PrivacyCenter"));
const ElderSettings = appPage(() => import("./pages/elder/ElderSettings"));
const ElderDecisions = appPage(() => import("./pages/elder/ElderDecisions"));
const ElderMyHome = appPage(() => import("./pages/elder/ElderMyHome"));
const CaregiverToday = appPage(() => import("./pages/caregiver/CaregiverToday"));
const CaregiverHandoff = appPage(() => import("./pages/caregiver/CaregiverHandoff"));
const CaregiverSchedule = appPage(() => import("./pages/caregiver/CaregiverSchedule"));
const GuardianHome = appPage(() => import("./pages/guardian/GuardianHome"));
const Medications = appPage(() => import("./pages/guardian/Medications"));
const Approvals = appPage(() => import("./pages/guardian/Approvals"));
const Circle = appPage(() => import("./pages/guardian/Circle"));
const Schedule = appPage(() => import("./pages/guardian/Schedule"));
const Rota = appPage(() => import("./pages/guardian/Rota"));
const MyShifts = appPage(() => import("./components/rota").then((m) => ({ default: m.MyShifts })));
const Feed = appPage(() => import("./pages/guardian/Feed"));
const FamilyDoses = appPage(() => import("./pages/shared/FamilyDoses"));
const Digest = appPage(() => import("./pages/guardian/Digest"));
const GuardianSettings = appPage(() => import("./pages/guardian/GuardianSettings"));
const Health = appPage(() => import("./pages/guardian/Health"));
const Calendar = appPage(() => import("./pages/guardian/Calendar"));
const GuardianTools = appPage(() => import("./pages/guardian/Tools"));
const Notes = appPage(() => import("./pages/shared/Notes"));
const EmergencyCard = appPage(() => import("./pages/shared/EmergencyCard"));
const SosResponder = appPage(() => import("./pages/shared/SosResponder"));
const Alerts = appPage(() => import("./pages/shared/Alerts"));
const Invite = appPage(() => import("./pages/Invite"));
const ChatView = appPage(() => import("./components/chat").then((m) => ({ default: m.ChatView })));
const HelpBoard = appPage(() => import("./components/help").then((m) => ({ default: m.HelpBoard })));
const ElderChangeNotesPage = appPage(() => import("./components/changes").then((m) => ({ default: m.ElderChangeNotesPage })));
const VisitQuestions = appPage(() => import("./components/questions").then((m) => ({ default: m.VisitQuestions })));
const QuestionsPrint = appPage(() => import("./components/questions").then((m) => ({ default: m.QuestionsPrint })));
const CallLogPage = appPage(() => import("./components/callLog").then((m) => ({ default: m.CallLogPage })));
const AboutMePage = appPage(() => import("./components/aboutMe").then((m) => ({ default: m.AboutMePage })));
const VisitNotesPage = appPage(() => import("./components/visitNotes").then((m) => ({ default: m.VisitNotesPage })));
const AwayPage = appPage(() => import("./components/away").then((m) => ({ default: m.AwayPage })));
const BreaksPage = appPage(() => import("./components/breaks").then((m) => ({ default: m.BreaksPage })));
const PlanBPage = appPage(() => import("./components/planB").then((m) => ({ default: m.PlanBPage })));
const CareSuppliesPage = appPage(() => import("./components/careSupplies").then((m) => ({ default: m.CareSuppliesPage })));
const CheckinCallPage = appPage(() => import("./components/checkinCalls").then((m) => ({ default: m.CheckinCallPage })));
const FamilyDecisionsPage = appPage(() => import("./components/decisions").then((m) => ({ default: m.FamilyDecisionsPage })));
const CareCheckPage = appPage(() => import("./components/careCheck").then((m) => ({ default: m.CareCheckPage })));
const TaskPage = appPage(() => import("./components/training").then((m) => ({ default: m.TaskPage })));
const CareTasksPage = appPage(() => import("./components/training").then((m) => ({ default: m.CareTasksPage })));
const ElderScamPage = appPage(() => import("./components/confident").then((m) => ({ default: m.ElderScamPage })));
const MemoryAidsPage = appPage(() => import("./components/confident").then((m) => ({ default: m.MemoryAidsPage })));
const ScamReportPage = appPage(() => import("./components/confident").then((m) => ({ default: m.ScamReportPage })));
const CallCheckAnswerPage = appPage(() => import("./components/safeWord").then((m) => ({ default: m.CallCheckAnswerPage })));
const ElderCallCheckPage = appPage(() => import("./components/safeWord").then((m) => ({ default: m.ElderCallCheckPage })));
const SafeWordPage = appPage(() => import("./components/safeWord").then((m) => ({ default: m.SafeWordPage })));
const ScamHelpPage = appPage(() => import("./components/safeWord").then((m) => ({ default: m.ScamHelpPage })));
const PowerPage = appPage(() => import("./components/powerOut").then((m) => ({ default: m.PowerPage })));
// Sprint 41: caregiver hours (CC-152), credentials (CC-171), scam practice (CC-135) and weekly calls (CC-141).
const CaregiverHours = appPage(() => import("./pages/caregiver/CaregiverHours"));
const CredentialsPage = appPage(() => import("./components/credentials").then((m) => ({ default: m.CredentialsPage })));
const ElderScamPracticePage = appPage(() => import("./components/scamPractice").then((m) => ({ default: m.ElderScamPracticePage })));
const WeeklyCallPage = appPage(() => import("./components/weeklyCalls").then((m) => ({ default: m.WeeklyCallPage })));
// Sprint 46: holiday visits (CC-357 – CC-359) and standing jobs (CC-361 – CC-363).
const VisitsPage = appPage(() => import("./components/visits").then((m) => ({ default: m.VisitsPage })));
const StandingJobsPage = appPage(() => import("./components/standingJobs").then((m) => ({ default: m.StandingJobsPage })));
const ElderAsk = appPage(() => import("./pages/elder/ElderAsk"));
const ComingHome = appPage(() => import("./pages/guardian/ComingHome"));
// Sprint 45: advance-care papers (CC-220) and family by text (CC-223 – CC-225).
const AdvanceCarePage = appPage(() => import("./components/nothingLeftBehind").then((m) => ({ default: m.AdvanceCarePage })));
const TextMembersPage = appPage(() => import("./components/nothingLeftBehind").then((m) => ({ default: m.TextMembersPage })));
const Review = appPage(() => import("./pages/internal/Review"));
const PilotDashboard = appPage(() => import("./pages/internal/PilotDashboard"));
const AccessGuard = appPage(() => import("./components/Extras").then((m) => ({ default: m.AccessGuard })));
const Join = appPage(() => import("./pages/account/Join"));
const Login = appPage(() => import("./pages/account/Login"));
// Sprint 52: one lazy chunk for the Christmas privacy pages.
const S52Page = appPage(() => import("./components/sprint52").then((m) => ({ default: m.S52Page })));
const S53Page = appPage(() => import("./components/sprint53").then((m) => ({ default: m.S53Page })));
const S54Page = appPage(() => import("./components/sprint54").then((m) => ({ default: m.S54Page })));
const S55Page = appPage(() => import("./components/sprint55").then((m) => ({ default: m.S55Page })));
const S57Page = appPage(() => import("./components/sprint57").then((m) => ({ default: m.S57Page })));
const S58Page = appPage(() => import("./components/sprint58").then((m) => ({ default: m.S58Page })));
const S59Page = appPage(() => import("./components/sprint59").then((m) => ({ default: m.S59Page })));
const S61Page = appPage(() => import("./components/sprint61").then((m) => ({ default: m.S61Page })));
// Sprint 65: Morning Card, Food & Moving Notes, Sitter Link.
const s65 = () => import("./components/sprint65");
const S65Page = appPage(() => s65().then((m) => ({ default: m.S65Page })));
const SitterWeekPage = appPage(() => s65().then((m) => ({ default: m.SitterWeekPage })));
// Sprint 62, CC-579, CC-580: today's hand-off, ready to print.
const HandoffPrintPage = appPage(() => import("./components/sprint62").then((m) => ({ default: m.HandoffPrintPage })));
// Sprint 56, CC-368: Guardian's weekly load board.
const LoadBoardPage = appPage(() => import("./components/sprint56").then((m) => ({ default: m.LoadBoardPage })));
const MyAccount = appPage(() => import("./pages/account/MyAccount"));
// Sprint 47: Thanks, Previews and a Steadier Site.
const s47 = () => import("./components/sprint47");
const VisitCheckinsPage = appPage(() => s47().then((m) => ({ default: m.VisitCheckinsPage })));
const MyThanksPage = appPage(() => s47().then((m) => ({ default: m.MyThanksPage })));
const HelpProfilePage = appPage(() => s47().then((m) => ({ default: m.HelpProfilePage })));
const MyWeekPage = appPage(() => s47().then((m) => ({ default: m.MyWeekPage })));
const PreviewPage = appPage(() => s47().then((m) => ({ default: m.PreviewPage })));
// Sprint 48: Care Plan, Catch-up & Clear Chat.
const s48 = () => import("./components/sprint48");
const CarePlanPage = appPage(() => s48().then((m) => ({ default: m.CarePlanPage })));
const EmergencyAccessPage = appPage(() => s48().then((m) => ({ default: m.EmergencyAccessPage })));
// Sprint 49: Contacts, Medicine History & Safe Undo.
const s49 = () => import("./components/sprint49");
const ContactsPage = appPage(() => s49().then((m) => ({ default: m.ContactsPage })));
const MedHistoryPage = appPage(() => s49().then((m) => ({ default: m.MedHistoryPage })));
const RecentlyDeletedPage = appPage(() => s49().then((m) => ({ default: m.RecentlyDeletedPage })));
const SearchPage = appPage(() => s49().then((m) => ({ default: m.SearchPage })));
const ElderVisitsPage = appPage(() => s49().then((m) => ({ default: m.ElderVisitsPage })));
const WellbeingCheckinPage = appPage(() => s49().then((m) => ({ default: m.WellbeingCheckinPage })));
const CalendarFeedPage = appPage(() => s49().then((m) => ({ default: m.CalendarFeedPage })));
const FeedViewPage = appPage(() => s49().then((m) => ({ default: m.FeedViewPage })));
const MySettingsPage = appPage(() => s49().then((m) => ({ default: m.MySettingsPage })));
const DoctorReportPage = appPage(() => s49().then((m) => ({ default: m.DoctorReportPage })));
// Sprint 50: Call-backs, Pill Looks & Kind Errors.
const s50 = () => import("./components/sprint50");
const RidesPage = appPage(() => s50().then((m) => ({ default: m.RidesPage })));
const PillLooksPage = appPage(() => s50().then((m) => ({ default: m.PillLooksPage })));
// Sprint 51: Calm Motion, Reach Me & Shared Changes (CC-493: the circle's checklists).
const s51 = () => import("./components/sprint51");
const ChecklistsPage = appPage(() => s51().then((m) => ({ default: m.ChecklistsPage })));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { if (!pathname.startsWith("/#")) window.scrollTo(0, 0); }, [pathname]);
  return null;
}

/** Every /app screen, inside the store, with the demo line above and the guided demo's coach over it. */
function AppData() {
  return (
    <StoreProvider>
      {/* CC-333: the fictional-demo line on every demo screen, and the guided demo's coach over the demo apps. */}
      <DemoNotice />
      <Outlet />
      <DemoTourCoach />
    </StoreProvider>
  );
}

export default function App() {
  return (
      <ToastProvider>
        <HashRouter>
          <ScrollTop />
          {/* Sprint 47, CC-381: the last line of defense, the same calm card as a single screen's. */}
          <AppErrorBoundary>
          <AccountProvider>
          {/* Sprint 50, CC-465: two minutes before an idle account is signed out, ask "Stay signed in?". */}
          <IdleWatch />
          {/* Sprint 69, CC-699: someone used this account's recovery sheet. On every page, for anyone signed in. */}
          <RecoveryWatch />
          {/* Sprint 41, CC-327: app screens download when first shown; the rest follow once someone opens /app. */}
          <AppScreensWarmer />
          <ScreenLoadBoundary>
          <Suspense fallback={<RouteWait />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/features" element={<Features />} />
            <Route path="/who-its-for" element={<WhoItsFor />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/pilot" element={<Pilot />} />
            <Route path="/case-study" element={<CaseStudy />} />
            <Route path="/accessibility" element={<Accessibility />} />
            <Route path="/whats-new" element={<WhatsNew />} />
            <Route path="/invited" element={<Invited />} />
            <Route path="/status" element={<Status />} />
            <Route element={<AppData />}>
            <Route path="/app" element={<Welcome />} />
            <Route path="/app/join" element={<Join />} />
            <Route path="/app/join/:role" element={<Join />} />
            <Route path="/app/login" element={<Login />} />
            <Route path="/app/account" element={<MyAccount />} />
            <Route path="/app/two-step" element={<TwoStep />} />
            <Route path="/app/forgot-password" element={<ForgotPassword />} />
            <Route path="/app/reset-password" element={<ResetPassword />} />
            <Route path="/app/recover-with-sheet" element={<RecoverWithSheet />} />
            <Route path="/app/confirm-email" element={<ConfirmEmail />} />
            <Route path="/app/undo-recovery" element={<UndoRecovery />} />
            <Route path="/app/recover-two-step" element={<RecoverTwoStep />} />
            <Route path="/app/recover-two-step/cancel" element={<CancelTwoStepReset />} />
            <Route path="/app/sign-in/:persona" element={<SignIn />} />
            <Route path="/app/invite/:memberId" element={<Invite />} />
            <Route path="/app/review" element={<Review />} />
            <Route path="/app/pilot" element={<PilotDashboard />} />
            {/* Sprint 49, CC-388: a calendar feed link, outside every shell. */}
            <Route path="/app/calendar-feed/:token" element={<FeedViewPage />} />
            <Route path="/app/elder" element={<AppShell persona="elder" />}>
              <Route index element={<ElderHome />} />
              <Route path="next" element={<ElderNext />} />
              <Route path="sos" element={<ElderSos />} />
              <Route path="call" element={<ElderCall />} />
              <Route path="privacy" element={<PrivacyCenter />} />
              <Route path="settings" element={<ElderSettings />} />
              {/* Sprint 30: Easier for Elder. CC-272: Elder picks the tiles on her home. */}
              <Route path="my-home" element={<ElderMyHome />} />
              <Route path="decisions" element={<ElderDecisions />} />
              {/* Sprint 40: Shared Care Supplies (CC-322 – CC-324). */}
              <Route path="supplies" element={<CareSuppliesPage />} />
              {/* Sprint 33: Phone Check-in (CC-285 – CC-287). Her daily check-in call. */}
              <Route path="check-in-call" element={<CheckinCallPage />} />
              <Route path="card" element={<EmergencyCard />} />
              <Route path="chat" element={<ChatView large />} />
              <Route path="help" element={<HelpBoard />} />
              <Route path="ask" element={<ElderAsk />} />
              <Route path="scam" element={<ElderScamPage />} />
              {/* Sprint 41, CC-135: practice spotting a scam, from "Is this a scam?". */}
              <Route path="scam-practice" element={<ElderScamPracticePage />} />
              {/* Sprint 39: Safe Word & Power-Out (CC-316 – CC-321). */}
              <Route path="safe-word" element={<SafeWordPage />} />
              <Route path="call-check" element={<ElderCallCheckPage />} />
              {/* Sprint 45, CC-220: where her advance-care papers are. */}
              <Route path="advance-care" element={<AdvanceCarePage />} />
              <Route path="power" element={<PowerPage />} />
              <Route path="questions" element={<VisitQuestions />} />
              <Route path="visit-notes/:id" element={<VisitNotesPage />} />
              <Route path="calls" element={<CallLogPage />} />
              <Route path="about-me" element={<AboutMePage />} />
              <Route path="family-decisions" element={<FamilyDecisionsPage />} />
              {/* Sprint 35: 3-Month Care Check (CC-303 – CC-305). */}
              <Route path="care-check" element={<CareCheckPage />} />
              <Route path="change-notes" element={<ElderChangeNotesPage />} />
              <Route path="questions/print/:id" element={<QuestionsPrint />} />
              {/* Sprint 47: visit notes to decide (CC-365), who helps with what (CC-391) and See what they see (CC-383). */}
              <Route path="visit-checkins" element={<VisitCheckinsPage />} />
              <Route path="helpers" element={<HelpProfilePage />} />
              <Route path="preview/:memberId" element={<PreviewPage />} />
              {/* Sprint 49: contacts (CC-406, CC-407), medicine history (CC-419), private visits (CC-109), calendar feeds (CC-390). */}
              <Route path="contacts" element={<ContactsPage />} />
              <Route path="med-history" element={<MedHistoryPage />} />
              <Route path="rides" element={<RidesPage />} />
              <Route path="pill-looks" element={<PillLooksPage />} />
              <Route path="my-visits" element={<ElderVisitsPage />} />
              <Route path="calendar-feed" element={<CalendarFeedPage />} />
              {/* Sprint 52: the Christmas privacy stories. */}
              <Route path="vaccines" element={<S52Page path="vaccines" />} />
              <Route path="notices" element={<S53Page path="notices" />} />
              <Route path="weekly-goal" element={<S53Page path="weekly-goal" />} />
              {/* Sprint 54: house notes, life story, care binder and welcome note. */}
              <Route path="house-notes" element={<S54Page path="house-notes" />} />
              <Route path="life-story" element={<S54Page path="life-story" />} />
              <Route path="binder" element={<S54Page path="binder" />} />
              <Route path="wishes" element={<S55Page path="wishes" />} />
              <Route path="year" element={<S55Page path="year" />} />
              <Route path="dates" element={<S55Page path="dates" />} />
              <Route path="corrections" element={<S59Page path="corrections" />} />
              <Route path="care-words" element={<S61Page path="care-words" />} />
              <Route path="my-notes" element={<S61Page path="my-notes" />} />
              <Route path="food-notes" element={<S65Page path="food-notes" />} />
              <Route path="moving-notes" element={<S65Page path="moving-notes" />} />
              <Route path="sitter-link" element={<S65Page path="sitter-link" />} />
              <Route path="who-looked" element={<S65Page path="who-looked" />} />
              <Route path="item/:kind/:id" element={<S61Page path="item" />} />
              <Route path="aids" element={<S57Page path="aids" />} />
              <Route path="papers" element={<S57Page path="papers" />} />
              <Route path="usual-day" element={<S52Page path="usual-day" />} />
              <Route path="meals-sleep" element={<S52Page path="meals-sleep" />} />
              <Route path="voice-notes" element={<S52Page path="voice-notes" />} />
              <Route path="med-chart" element={<S52Page path="med-chart" />} />
              <Route path="hospital" element={<S52Page path="hospital" />} />
              <Route path="falls" element={<S52Page path="falls" />} />
              <Route path="spare-keys" element={<S52Page path="spare-keys" />} />
              <Route path="errands" element={<S52Page path="errands" />} />
              <Route path="second-check" element={<S52Page path="second-check" />} />
              <Route path="circle-changes" element={<S52Page path="circle-changes" />} />
            </Route>
            <Route path="/app/caregiver" element={<AppShell persona="caregiver" />}>
              <Route index element={<CaregiverToday />} />
              <Route path="handoff" element={<CaregiverHandoff />} />
              <Route path="schedule" element={<CaregiverSchedule />} />
              {/* Sprint 41, CC-152: My hours, from check-in and check-out. */}
              <Route path="hours" element={<CaregiverHours />} />
              <Route path="notes" element={<AccessGuard resource="notes"><Notes /></AccessGuard>} />
              <Route path="card" element={<EmergencyCard />} />
              <Route path="alerts" element={<Alerts />} />
              <Route path="sos" element={<SosResponder />} />
              <Route path="chat" element={<ChatView />} />
              <Route path="help" element={<HelpBoard />} />
              {/* Sprint 40: the care supplies list, during shifts. */}
              <Route path="supplies" element={<CareSuppliesPage />} />
              <Route path="questions" element={<VisitQuestions />} />
              <Route path="visit-notes/:id" element={<VisitNotesPage />} />
              <Route path="calls" element={<CallLogPage />} />
              <Route path="about-me" element={<AboutMePage />} />
              <Route path="tasks/:id" element={<TaskPage />} />
              <Route path="checklists" element={<ChecklistsPage />} />
              <Route path="memory-aids" element={<MemoryAidsPage />} />
              <Route path="family-decisions" element={<FamilyDecisionsPage />} />
              {/* Sprint 39: the safe word line only, and the power plan during shifts. */}
              <Route path="safe-word" element={<SafeWordPage />} />
              <Route path="power" element={<PowerPage />} />
              {/* Sprint 47: visit notes shared with the caregiver, profile and thanks (CC-365, CC-391, CC-387). */}
              <Route path="visit-checkins" element={<VisitCheckinsPage />} />
              <Route path="profile" element={<HelpProfilePage />} />
              <Route path="thanks" element={<MyThanksPage />} />
              {/* Sprint 48, CC-348: break-glass emergency access, read-only, for 60 minutes. */}
              <Route path="emergency-access" element={<EmergencyAccessPage />} />
              {/* Sprint 49: contacts, medicine history, Recently deleted, search, weekly check-in, calendar feed, settings. */}
              <Route path="contacts" element={<ContactsPage />} />
              <Route path="med-history" element={<MedHistoryPage />} />
              <Route path="rides" element={<RidesPage />} />
              <Route path="pill-looks" element={<PillLooksPage />} />
              <Route path="recently-deleted" element={<RecentlyDeletedPage />} />
              <Route path="search" element={<SearchPage />} />
              <Route path="my-checkin" element={<WellbeingCheckinPage />} />
              <Route path="calendar-feed" element={<CalendarFeedPage />} />
              <Route path="my-settings" element={<MySettingsPage />} />
              {/* Sprint 52: the Christmas privacy stories. */}
              <Route path="vaccines" element={<S52Page path="vaccines" />} />
              <Route path="notices" element={<S53Page path="notices" />} />
              <Route path="weekly-goal" element={<S53Page path="weekly-goal" />} />
              {/* Sprint 54: house notes, life story, care binder and welcome note. */}
              <Route path="house-notes" element={<S54Page path="house-notes" />} />
              <Route path="life-story" element={<S54Page path="life-story" />} />
              <Route path="year" element={<S55Page path="year" />} />
              <Route path="dates" element={<S55Page path="dates" />} />
              <Route path="week-ahead" element={<S59Page path="week-ahead" />} />
              <Route path="corrections" element={<S59Page path="corrections" />} />
              <Route path="care-words" element={<S61Page path="care-words" />} />
              <Route path="my-notes" element={<S61Page path="my-notes" />} />
              <Route path="food-notes" element={<S65Page path="food-notes" />} />
              <Route path="moving-notes" element={<S65Page path="moving-notes" />} />
              <Route path="rest-check" element={<S65Page path="rest-check" />} />
              <Route path="item/:kind/:id" element={<S61Page path="item" />} />
              {/* Sprint 62, CC-579, CC-580: today's hand-off, ready to print. */}
              <Route path="handoff-print" element={<HandoffPrintPage />} />
              <Route path="next-shift" element={<S59Page path="next-shift" />} />
              <Route path="aids" element={<S57Page path="aids" />} />
              <Route path="papers" element={<S57Page path="papers" />} />
              <Route path="on-call" element={<S58Page path="on-call" />} />
              <Route path="visit-tasks" element={<S58Page path="visit-tasks" />} />
              <Route path="usual-day" element={<S52Page path="usual-day" />} />
              <Route path="meals-sleep" element={<S52Page path="meals-sleep" />} />
              <Route path="voice-notes" element={<S52Page path="voice-notes" />} />
              <Route path="med-chart" element={<S52Page path="med-chart" />} />
              <Route path="hospital" element={<S52Page path="hospital" />} />
              <Route path="falls" element={<S52Page path="falls" />} />
              <Route path="spare-keys" element={<S52Page path="spare-keys" />} />
              <Route path="errands" element={<S52Page path="errands" />} />
            </Route>
            {/* CC-209, CC-210: Family member. The Help board is his home. */}
            <Route path="/app/family" element={<AppShell persona="family" />}>
              <Route index element={<HelpBoard />} />
              <Route path="chat" element={<ChatView />} />
              {/* Sprint 40: Shared Care Supplies (CC-322, CC-323). */}
              <Route path="supplies" element={<CareSuppliesPage />} />
              {/* Sprint 33: Elder's check-in call, with the number masked (CC-285). */}
              <Route path="check-in-call" element={<CheckinCallPage />} />
              {/* Sprint 41, CC-141: Family member's regular weekly call to Elder. */}
              <Route path="weekly-call" element={<WeeklyCallPage />} />
              {/* Sprint 46: the shared visit plan (CC-357, CC-358) and standing jobs (CC-361 – CC-363). */}
              <Route path="visits" element={<VisitsPage />} />
              <Route path="jobs" element={<StandingJobsPage />} />
              <Route path="card" element={<EmergencyCard />} />
              <Route path="alerts" element={<Alerts />} />
              <Route path="sos" element={<SosResponder />} />
              <Route path="questions" element={<VisitQuestions />} />
              <Route path="visit-notes/:id" element={<VisitNotesPage />} />
              <Route path="calls" element={<CallLogPage />} />
              <Route path="about-me" element={<AboutMePage />} />
              <Route path="breaks" element={<BreaksPage />} />
              <Route path="tasks/:id" element={<TaskPage />} />
              <Route path="away" element={<AwayPage />} />
              <Route path="plan-b" element={<PlanBPage />} />
              <Route path="family-decisions" element={<FamilyDecisionsPage />} />
              {/* Sprint 35: 3-Month Care Check (CC-303 – CC-305). */}
              <Route path="care-check" element={<CareCheckPage />} />
              <Route path="memory-aids" element={<MemoryAidsPage />} />
              <Route path="doses" element={<FamilyDoses />} />
              {/* Sprint 39: Safe Word & Power-Out (CC-316, CC-317, CC-319 – CC-321). */}
              <Route path="safe-word" element={<SafeWordPage />} />
              <Route path="call-check/:id" element={<CallCheckAnswerPage />} />
              <Route path="power" element={<PowerPage />} />
              {/* CC-266, CC-267: Family member's rota shifts, if Guardian puts him on one. */}
              {/* Sprint 47: visit check-ins, profile, thanks and my week (CC-364, CC-391, CC-387, CC-367). */}
              <Route path="visit-checkins" element={<VisitCheckinsPage />} />
              <Route path="profile" element={<HelpProfilePage />} />
              <Route path="thanks" element={<MyThanksPage />} />
              <Route path="my-week" element={<MyWeekPage />} />
              <Route path="shifts" element={<div className="page narrow stack"><div className="page-head"><div><p className="page-kicker">Next two weeks</p><h1>My shifts</h1></div></div><MyShifts empty /></div>} />
              {/* Sprint 49: contacts, medicine history, Recently deleted, search, weekly check-in, calendar feed, settings. */}
              <Route path="contacts" element={<ContactsPage />} />
              <Route path="med-history" element={<MedHistoryPage />} />
              <Route path="rides" element={<RidesPage />} />
              <Route path="pill-looks" element={<PillLooksPage />} />
              <Route path="recently-deleted" element={<RecentlyDeletedPage />} />
              <Route path="search" element={<SearchPage />} />
              <Route path="my-checkin" element={<WellbeingCheckinPage />} />
              <Route path="calendar-feed" element={<CalendarFeedPage />} />
              <Route path="my-settings" element={<MySettingsPage />} />
              {/* Sprint 52: the Christmas privacy stories. */}
              <Route path="vaccines" element={<S52Page path="vaccines" />} />
              <Route path="notices" element={<S53Page path="notices" />} />
              <Route path="weekly-goal" element={<S53Page path="weekly-goal" />} />
              {/* Sprint 54: house notes, life story, care binder and welcome note. */}
              <Route path="house-notes" element={<S54Page path="house-notes" />} />
              <Route path="life-story" element={<S54Page path="life-story" />} />
              <Route path="wishes" element={<S55Page path="wishes" />} />
              <Route path="year" element={<S55Page path="year" />} />
              <Route path="photos" element={<S55Page path="photos" />} />
              <Route path="dates" element={<S55Page path="dates" />} />
              <Route path="week-ahead" element={<S59Page path="week-ahead" />} />
              <Route path="corrections" element={<S59Page path="corrections" />} />
              <Route path="care-words" element={<S61Page path="care-words" />} />
              <Route path="my-notes" element={<S61Page path="my-notes" />} />
              <Route path="food-notes" element={<S65Page path="food-notes" />} />
              <Route path="moving-notes" element={<S65Page path="moving-notes" />} />
              <Route path="rest-check" element={<S65Page path="rest-check" />} />
              <Route path="item/:kind/:id" element={<S61Page path="item" />} />
              {/* Sprint 62, CC-579, CC-580: today's hand-off, ready to print. */}
              <Route path="handoff-print" element={<HandoffPrintPage />} />
              <Route path="aids" element={<S57Page path="aids" />} />
              <Route path="papers" element={<S57Page path="papers" />} />
              <Route path="on-call" element={<S58Page path="on-call" />} />
              <Route path="visit-tasks" element={<S58Page path="visit-tasks" />} />
              <Route path="usual-day" element={<S52Page path="usual-day" />} />
              <Route path="meals-sleep" element={<S52Page path="meals-sleep" />} />
              <Route path="voice-notes" element={<S52Page path="voice-notes" />} />
              <Route path="med-chart" element={<S52Page path="med-chart" />} />
              <Route path="hospital" element={<S52Page path="hospital" />} />
              <Route path="falls" element={<S52Page path="falls" />} />
              <Route path="spare-keys" element={<S52Page path="spare-keys" />} />
              <Route path="visit-swaps" element={<S52Page path="visit-swaps" />} />
              <Route path="errands" element={<S52Page path="errands" />} />
              {/* Sprint 56, CC-484: a family member Guardian picked to confirm dose changes. The page checks the pick. */}
              <Route path="second-check" element={<S52Page path="second-check" />} />
            </Route>
            <Route path="/app/guardian" element={<AppShell persona="guardian" />}>
              <Route index element={<GuardianHome />} />
              <Route path="meds" element={<Medications />} />
              <Route path="health" element={<Health />} />
              <Route path="calendar" element={<Calendar />} />
              <Route path="approvals" element={<Approvals />} />
              <Route path="circle" element={<Circle />} />
              <Route path="schedule" element={<Schedule />} />
              <Route path="rota" element={<Rota />} />
              <Route path="feed" element={<Feed />} />
              <Route path="digest" element={<Digest />} />
              <Route path="notes" element={<Notes />} />
              <Route path="privacy" element={<PrivacyCenter />} />
              <Route path="card" element={<EmergencyCard />} />
              <Route path="settings" element={<GuardianSettings />} />
              {/* Sprint 48, CC-158: the guided care-plan setup. */}
              <Route path="care-plan" element={<CarePlanPage />} />
              {/* Sprint 49: contacts, medicine history, Recently deleted, search, weekly check-in, calendar feed, visit report. */}
              <Route path="contacts" element={<ContactsPage />} />
              <Route path="med-history" element={<MedHistoryPage />} />
              <Route path="rides" element={<RidesPage />} />
              <Route path="pill-looks" element={<PillLooksPage />} />
              <Route path="recently-deleted" element={<RecentlyDeletedPage />} />
              <Route path="search" element={<SearchPage />} />
              <Route path="my-checkin" element={<WellbeingCheckinPage />} />
              <Route path="calendar-feed" element={<CalendarFeedPage />} />
              <Route path="report/:apptId" element={<DoctorReportPage />} />
              {/* Sprint 42, CC-330: every Guardian tool, behind "Plan ahead and more tools". */}
              <Route path="tools" element={<GuardianTools />} />
              <Route path="alerts" element={<Alerts />} />
              <Route path="sos" element={<SosResponder />} />
              <Route path="chat" element={<ChatView />} />
              <Route path="help" element={<HelpBoard />} />
              {/* Sprint 40: Shared Care Supplies (CC-322 – CC-324). */}
              <Route path="supplies" element={<CareSuppliesPage />} />
              {/* Sprint 41, CC-171: paid caregivers' credentials, Guardian only. */}
              <Route path="credentials" element={<CredentialsPage />} />
              {/* Sprint 33: Phone Check-in (CC-285 – CC-287). Guardian sets up Elder's daily call. */}
              <Route path="check-in-call" element={<CheckinCallPage />} />
              {/* Sprint 41, CC-141: Guardian's regular weekly call to Elder. */}
              <Route path="weekly-call" element={<WeeklyCallPage />} />
              {/* Sprint 46: the shared visit plan (CC-357, CC-358) and standing jobs (CC-361 – CC-363). */}
              <Route path="visits" element={<VisitsPage />} />
              <Route path="jobs" element={<StandingJobsPage />} />
              <Route path="coming-home" element={<ComingHome />} />
              {/* Sprint 45: advance-care papers (CC-220) and family by text (CC-223 – CC-225). */}
              <Route path="advance-care" element={<AdvanceCarePage />} />
              <Route path="text-members" element={<TextMembersPage />} />
              <Route path="questions" element={<VisitQuestions />} />
              <Route path="visit-notes/:id" element={<VisitNotesPage />} />
              <Route path="calls" element={<CallLogPage />} />
              <Route path="about-me" element={<AboutMePage />} />
              <Route path="breaks" element={<BreaksPage />} />
              <Route path="tasks" element={<CareTasksPage />} />
              <Route path="tasks/:id" element={<TaskPage />} />
              <Route path="checklists" element={<ChecklistsPage />} />
              <Route path="away" element={<AwayPage />} />
              <Route path="plan-b" element={<PlanBPage />} />
              <Route path="family-decisions" element={<FamilyDecisionsPage />} />
              {/* Sprint 35: 3-Month Care Check (CC-303 – CC-305). */}
              <Route path="care-check" element={<CareCheckPage />} />
              <Route path="memory-aids" element={<MemoryAidsPage />} />
              <Route path="scams/:id" element={<ScamReportPage />} />
              {/* Sprint 39: Safe Word & Power-Out (CC-316 – CC-321). */}
              <Route path="scam-help" element={<ScamHelpPage />} />
              <Route path="safe-word" element={<SafeWordPage />} />
              <Route path="call-check/:id" element={<CallCheckAnswerPage />} />
              <Route path="power" element={<PowerPage />} />
              <Route path="questions/print/:id" element={<QuestionsPrint />} />
              {/* Sprint 47: visit check-ins, profile, thanks and my week (CC-364, CC-391, CC-387, CC-367). */}
              <Route path="visit-checkins" element={<VisitCheckinsPage />} />
              <Route path="profile" element={<HelpProfilePage />} />
              <Route path="thanks" element={<MyThanksPage />} />
              <Route path="my-week" element={<MyWeekPage />} />
              {/* Sprint 52: the Christmas privacy stories. */}
              <Route path="vaccines" element={<S52Page path="vaccines" />} />
              <Route path="notices" element={<S53Page path="notices" />} />
              <Route path="weekly-goal" element={<S53Page path="weekly-goal" />} />
              {/* Sprint 54: house notes, life story, care binder and welcome note. */}
              <Route path="house-notes" element={<S54Page path="house-notes" />} />
              <Route path="life-story" element={<S54Page path="life-story" />} />
              <Route path="binder" element={<S54Page path="binder" />} />
              <Route path="welcome-note" element={<S54Page path="welcome-note" />} />
              <Route path="wishes" element={<S55Page path="wishes" />} />
              <Route path="year" element={<S55Page path="year" />} />
              <Route path="photos" element={<S55Page path="photos" />} />
              <Route path="dates" element={<S55Page path="dates" />} />
              <Route path="week-ahead" element={<S59Page path="week-ahead" />} />
              <Route path="corrections" element={<S59Page path="corrections" />} />
              <Route path="care-words" element={<S61Page path="care-words" />} />
              <Route path="my-notes" element={<S61Page path="my-notes" />} />
              <Route path="food-notes" element={<S65Page path="food-notes" />} />
              <Route path="moving-notes" element={<S65Page path="moving-notes" />} />
              <Route path="rest-check" element={<S65Page path="rest-check" />} />
              <Route path="circle-starters" element={<S65Page path="circle-starters" />} />
              <Route path="sitter-link" element={<S65Page path="sitter-link" />} />
              <Route path="item/:kind/:id" element={<S61Page path="item" />} />
              {/* Sprint 62, CC-579, CC-580: today's hand-off, ready to print. */}
              <Route path="handoff-print" element={<HandoffPrintPage />} />
              <Route path="aids" element={<S57Page path="aids" />} />
              <Route path="papers" element={<S57Page path="papers" />} />
              <Route path="recaps" element={<S57Page path="recaps" />} />
              <Route path="on-call" element={<S58Page path="on-call" />} />
              <Route path="month-recap" element={<S58Page path="month-recap" />} />
              <Route path="visit-tasks" element={<S58Page path="visit-tasks" />} />
              <Route path="usual-day" element={<S52Page path="usual-day" />} />
              <Route path="meals-sleep" element={<S52Page path="meals-sleep" />} />
              <Route path="voice-notes" element={<S52Page path="voice-notes" />} />
              <Route path="med-chart" element={<S52Page path="med-chart" />} />
              <Route path="hospital" element={<S52Page path="hospital" />} />
              <Route path="falls" element={<S52Page path="falls" />} />
              <Route path="spare-keys" element={<S52Page path="spare-keys" />} />
              <Route path="visit-swaps" element={<S52Page path="visit-swaps" />} />
              <Route path="errands" element={<S52Page path="errands" />} />
              <Route path="second-check" element={<S52Page path="second-check" />} />
              <Route path="circle-changes" element={<S52Page path="circle-changes" />} />
              <Route path="load-board" element={<LoadBoardPage />} />
            </Route>
            <Route path="/app/sos" element={<SosRedirect />} />
            <Route path="/app/chat" element={<SosRedirect to="chat" />} />
            <Route path="/app/help" element={<SosRedirect to="help" />} />
            <Route path="/app/family-decisions" element={<SosRedirect to="family-decisions" />} />
            <Route path="/app/care-check" element={<SosRedirect to="care-check" />} />
            <Route path="/app/safe-word" element={<SosRedirect to="safe-word" />} />
            <Route path="/app/call-check/:id" element={<SosRedirect to="call-check" />} />
            {/* Sprint 52: alert links open the page for whoever is signed in. */}
            <Route path="/app/vaccines" element={<SosRedirect to="vaccines" />} />
            <Route path="/app/voice-notes" element={<SosRedirect to="voice-notes" />} />
            <Route path="/app/errands" element={<SosRedirect to="errands" />} />
            <Route path="/app/second-check" element={<SosRedirect to="second-check" />} />
            <Route path="/app/visit-swaps" element={<SosRedirect to="visit-swaps" />} />
            <Route path="/app/meals-sleep" element={<SosRedirect to="meals-sleep" />} />
            <Route path="/app/hospital" element={<SosRedirect to="hospital" />} />
            <Route path="/app/med-chart" element={<SosRedirect to="med-chart" />} />
            <Route path="/app/falls" element={<SosRedirect to="falls" />} />
            <Route path="/app/spare-keys" element={<SosRedirect to="spare-keys" />} />
            <Route path="/app/usual-day" element={<SosRedirect to="usual-day" />} />
            <Route path="/app/circle-changes" element={<SosRedirect to="circle-changes" />} />
            <Route path="/app/notices" element={<SosRedirect to="notices" />} />
            <Route path="/app/weekly-goal" element={<SosRedirect to="weekly-goal" />} />
            <Route path="/app/house-notes" element={<SosRedirect to="house-notes" />} />
            <Route path="/app/life-story" element={<SosRedirect to="life-story" />} />
            <Route path="/app/binder" element={<SosRedirect to="binder" />} />
            <Route path="/app/wishes" element={<SosRedirect to="wishes" />} />
            <Route path="/app/year" element={<SosRedirect to="year" />} />
            <Route path="/app/photos" element={<SosRedirect to="photos" />} />
            <Route path="/app/dates" element={<SosRedirect to="dates" />} />
            <Route path="/app/aids" element={<SosRedirect to="aids" />} />
            <Route path="/app/papers" element={<SosRedirect to="papers" />} />
            <Route path="/app/recaps" element={<SosRedirect to="recaps" />} />
            <Route path="/app/on-call" element={<SosRedirect to="on-call" />} />
            <Route path="/app/month-recap" element={<SosRedirect to="month-recap" />} />
            <Route path="/app/visit-tasks" element={<SosRedirect to="visit-tasks" />} />
            <Route path="/app/week-ahead" element={<SosRedirect to="week-ahead" />} />
            <Route path="/app/corrections" element={<SosRedirect to="corrections" />} />
            <Route path="/app/next-shift" element={<SosRedirect to="next-shift" />} />
            <Route path="/app/care-words" element={<SosRedirect to="care-words" />} />
            <Route path="/app/my-notes" element={<SosRedirect to="my-notes" />} />
            <Route path="/app/food-notes" element={<SosRedirect to="food-notes" />} />
            <Route path="/app/moving-notes" element={<SosRedirect to="moving-notes" />} />
            <Route path="/app/rest-check" element={<SosRedirect to="rest-check" />} />
            <Route path="/app/circle-starters" element={<SosRedirect to="circle-starters" />} />
            <Route path="/app/sitter-link" element={<SosRedirect to="sitter-link" />} />
            <Route path="/app/who-looked" element={<SosRedirect to="who-looked" />} />
            {/* Sprint 61, CC-563, CC-564: a copied link to a task or appointment. Signed out, sign in first. */}
            <Route path="/app/open/:kind/:id" element={<ItemLinkGate />} />
            {/* Sprint 62, CC-574: "See it" on the homepage's How it works cards. */}
            <Route path="/app/see/:screen" element={<SeeGate />} />
            {/* Sprint 65, CC-604: a sitter's read-only week, outside every shell and with no sign-in. */}
            <Route path="/sitter/:code" element={<SitterWeekPage />} />
            {/* Sprint 41, CC-326: a link that doesn't exist says so, instead of jumping to Home without a word. */}
            <Route path="/app/*" element={<NotFound />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </ScreenLoadBoundary>
          </AccountProvider>
          </AppErrorBoundary>
        </HashRouter>
      </ToastProvider>
  );
}

import { useStore } from "./data/storeContext";
import { S52_FOR, S52_PATHS, type S52Path as S52Link } from "./components/s52Paths";
import { S53_FOR, S53_PATHS, type S53Path as S53Link } from "./components/s53Paths";
import { S54_FOR, S54_PATHS, type S54Path as S54Link } from "./components/s54Paths";
import { S55_FOR, S55_PATHS, type S55Path as S55Link } from "./components/s55Paths";
import { S57_FOR, S57_PATHS, type S57Path as S57Link } from "./components/s57Paths";
import { S58_FOR, S58_PATHS, type S58Path as S58Link } from "./components/s58Paths";
import { S59_FOR, S59_PATHS, type S59Path as S59Link } from "./components/s59Paths";
import { S61_FOR, S61_PATHS, type S61Path as S61Link } from "./components/s61Paths";
import { S65_FOR, S65_PATHS, type S65Path as S65Link } from "./components/s65Paths";
import { isSeeKey, parseItemPath, rememberOpen, rememberSee, SEE_TARGETS } from "./lib/itemLink";
/** Alert links like /app/sos, /app/chat and /app/help open the same page for whoever is signed in. */
function SosRedirect({ to = "sos" }: { to?: "sos" | "chat" | "help" | "family-decisions" | "care-check" | "safe-word" | "call-check" | S52Link | S53Link | S54Link | S55Link | S57Link | S58Link | S59Link | S61Link | S65Link }) {
  const { state } = useStore();
  const { id } = useParams();
  const p = state.persona ?? "guardian";
  // Family member's Help board is his home page.
  // A paid caregiver is never part of the 3-month check (CC-304).
  if (to === "care-check" && p === "caregiver") return <Navigate to="/app/caregiver" replace />;
  // CC-317: "Did you just call Elder?" opens the answer page. Elder's own checks are on her home; a caregiver is never asked.
  if (to === "call-check") return <Navigate to={p === "elder" || p === "caregiver" ? `/app/${p}` : `/app/${p}/call-check/${id}`} replace />;
  // Sprint 56, CC-484: a family member picked to confirm dose changes opens the second check from its alert.
  // The page itself checks that he was picked, so the router needn't load the rules.
  if (to === "second-check" && p === "family") return <Navigate to="/app/family/second-check" replace />;
  // Sprint 52: a page this persona doesn't have opens their home instead.
  if ((S52_PATHS as readonly string[]).includes(to) && !(S52_FOR[p as keyof typeof S52_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  if ((S53_PATHS as readonly string[]).includes(to) && !(S53_FOR[p as keyof typeof S53_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  if ((S54_PATHS as readonly string[]).includes(to) && !(S54_FOR[p as keyof typeof S54_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  if ((S55_PATHS as readonly string[]).includes(to) && !(S55_FOR[p as keyof typeof S55_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  if ((S57_PATHS as readonly string[]).includes(to) && !(S57_FOR[p as keyof typeof S57_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  if ((S58_PATHS as readonly string[]).includes(to) && !(S58_FOR[p as keyof typeof S58_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  if ((S59_PATHS as readonly string[]).includes(to) && !(S59_FOR[p as keyof typeof S59_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  if ((S61_PATHS as readonly string[]).includes(to) && !(S61_FOR[p as keyof typeof S61_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  if ((S65_PATHS as readonly string[]).includes(to) && !(S65_FOR[p as keyof typeof S65_FOR] as readonly string[] | undefined)?.includes(to)) return <Navigate to={`/app/${p}`} replace />;
  return <Navigate to={p === "family" && to === "help" ? "/app/family" : `/app/${p}/${to}`} replace />;
}

/**
 * Sprint 61, CC-564: a copied link (`/app/open/task/<id>`) opens the item inside the app of whoever is signed in, where
 * the item's own rule decides what they see. Signed out, it goes to sign-in first and on to the item after (AC2). Only
 * an id we make, on an in-app path, is read; anything else is the page for a link that doesn't exist.
 */
function ItemLinkGate() {
  const { state } = useStore();
  const { kind, id } = useParams();
  const path = `/app/open/${kind ?? ""}/${id ?? ""}`;
  const item = parseItemPath(path);
  if (!item) return <NotFound />;
  const p = state.persona;
  if (!p || !state.signedIn[p]) {
    rememberOpen(path);
    return <Navigate to={p ? `/app/sign-in/${p}` : "/app"} replace />;
  }
  return <Navigate to={`/app/${p}/item/${item.kind}/${item.id}`} replace />;
}

/**
 * Sprint 62, CC-574: "See it" on a How it works card opens one demo screen as one labelled dummy person: the setup
 * checklist as Guardian, Elder's sharing settings as Elder, or Guardian's day ring. Signed out as that person, it goes
 * to their demo sign-in first and on to the screen after. Any other key is the page for a link that doesn't exist.
 */
function SeeGate() {
  const { state } = useStore();
  const { screen } = useParams();
  if (!isSeeKey(screen)) return <NotFound />;
  const t = SEE_TARGETS[screen];
  if (!state.signedIn[t.persona]) {
    rememberSee(screen);
    return <Navigate to={`/app/sign-in/${t.persona}`} replace />;
  }
  return <Navigate to={t.path} replace />;
}
