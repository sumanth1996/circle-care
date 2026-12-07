import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { useEffect } from "react";
import { useLocation, useParams } from "react-router-dom";
import { StoreProvider } from "./data/store";
import { ToastProvider } from "./components/ui";
import Landing from "./pages/Landing";
import HowItWorks from "./pages/site/HowItWorks";
import Features from "./pages/site/Features";
import WhoItsFor from "./pages/site/WhoItsFor";
import Privacy from "./pages/site/Privacy";
import Pilot from "./pages/site/Pilot";
import Welcome from "./pages/Welcome";
import { DemoNotice, DemoTourCoach } from "./components/demoTour/DemoTour";
import SignIn from "./pages/SignIn";
import TwoStep from "./pages/account/TwoStep";
import { ForgotPassword, ResetPassword } from "./pages/account/PasswordReset";
import { CancelTwoStepReset, RecoverTwoStep } from "./pages/account/RecoverTwoStep";
import AppShell from "./components/AppShell";
import ElderHome from "./pages/elder/ElderHome";
import ElderNext from "./pages/elder/ElderNext";
import ElderSos from "./pages/elder/ElderSos";
import ElderCall from "./pages/elder/ElderCall";
import PrivacyCenter from "./pages/shared/PrivacyCenter";
import ElderSettings from "./pages/elder/ElderSettings";
import ElderDecisions from "./pages/elder/ElderDecisions";
import ElderMyHome from "./pages/elder/ElderMyHome";
import CaregiverToday from "./pages/caregiver/CaregiverToday";
import CaregiverHandoff from "./pages/caregiver/CaregiverHandoff";
import CaregiverSchedule from "./pages/caregiver/CaregiverSchedule";
import CaregiverHours from "./pages/caregiver/CaregiverHours"; // Sprint 41, CC-152
import GuardianHome from "./pages/guardian/GuardianHome";
import Medications from "./pages/guardian/Medications";
import Approvals from "./pages/guardian/Approvals";
import Circle from "./pages/guardian/Circle";
import Schedule from "./pages/guardian/Schedule";
import Rota from "./pages/guardian/Rota";
import { MyShifts } from "./components/rota";
import Feed from "./pages/guardian/Feed";
import FamilyDoses from "./pages/shared/FamilyDoses";
import Digest from "./pages/guardian/Digest";
import GuardianSettings from "./pages/guardian/GuardianSettings";
import Health from "./pages/guardian/Health";
import Calendar from "./pages/guardian/Calendar";
import GuardianTools from "./pages/guardian/Tools";
import Notes from "./pages/shared/Notes";
import EmergencyCard from "./pages/shared/EmergencyCard";
import SosResponder from "./pages/shared/SosResponder";
import Alerts from "./pages/shared/Alerts";
import Invite from "./pages/Invite";
import { ChatView } from "./components/chat";
import { HelpBoard } from "./components/help";
import { ElderChangeNotesPage } from "./components/changes";
import { VisitQuestions, QuestionsPrint } from "./components/questions";
import { CallLogPage } from "./components/callLog";
import { AboutMePage } from "./components/aboutMe";
import { VisitNotesPage } from "./components/visitNotes";
import { AwayPage } from "./components/away";
import { BreaksPage } from "./components/breaks";
import { PlanBPage } from "./components/planB";
import { CareSuppliesPage } from "./components/careSupplies";
import { CredentialsPage } from "./components/credentials";
import { CheckinCallPage } from "./components/checkinCalls";
import { FamilyDecisionsPage } from "./components/decisions";
import { CareCheckPage } from "./components/careCheck";
import { TaskPage, CareTasksPage } from "./components/training";
import { ElderScamPage, MemoryAidsPage, ScamReportPage } from "./components/confident";
import { CallCheckAnswerPage, ElderCallCheckPage, SafeWordPage, ScamHelpPage } from "./components/safeWord";
import { PowerPage } from "./components/powerOut";
// Sprint 41: practice spotting a scam (CC-135) and weekly calls (CC-141).
import { ElderScamPracticePage } from "./components/scamPractice";
import { WeeklyCallPage } from "./components/weeklyCalls";
import ElderAsk from "./pages/elder/ElderAsk";
import ComingHome from "./pages/guardian/ComingHome";
import Review from "./pages/internal/Review";
import PilotDashboard from "./pages/internal/PilotDashboard";
import { AccessGuard } from "./components/Extras";
import { AccountProvider } from "./data/account";
import Join from "./pages/account/Join";
import Login from "./pages/account/Login";
import MyAccount from "./pages/account/MyAccount";

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { if (!pathname.startsWith("/#")) window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <StoreProvider>
      <ToastProvider>
        <HashRouter>
          <ScrollTop />
          <AccountProvider>
          {/* CC-333: the fictional-demo line on every demo screen, and the guided demo's coach over the demo apps. */}
          <DemoNotice />
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/features" element={<Features />} />
            <Route path="/who-its-for" element={<WhoItsFor />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/pilot" element={<Pilot />} />
            <Route path="/app" element={<Welcome />} />
            <Route path="/app/join" element={<Join />} />
            <Route path="/app/join/:role" element={<Join />} />
            <Route path="/app/login" element={<Login />} />
            <Route path="/app/account" element={<MyAccount />} />
            <Route path="/app/two-step" element={<TwoStep />} />
            <Route path="/app/forgot-password" element={<ForgotPassword />} />
            <Route path="/app/reset-password" element={<ResetPassword />} />
            <Route path="/app/recover-two-step" element={<RecoverTwoStep />} />
            <Route path="/app/recover-two-step/cancel" element={<CancelTwoStepReset />} />
            <Route path="/app/sign-in/:persona" element={<SignIn />} />
            <Route path="/app/invite/:memberId" element={<Invite />} />
            <Route path="/app/review" element={<Review />} />
            <Route path="/app/pilot" element={<PilotDashboard />} />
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
              <Route path="memory-aids" element={<MemoryAidsPage />} />
              <Route path="family-decisions" element={<FamilyDecisionsPage />} />
              {/* Sprint 39: the safe word line only, and the power plan during shifts. */}
              <Route path="safe-word" element={<SafeWordPage />} />
              <Route path="power" element={<PowerPage />} />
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
              <Route path="shifts" element={<div className="page narrow stack"><div className="page-head"><div><p className="page-kicker">Next two weeks</p><h1>My shifts</h1></div></div><MyShifts empty /></div>} />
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
              <Route path="coming-home" element={<ComingHome />} />
              <Route path="questions" element={<VisitQuestions />} />
              <Route path="visit-notes/:id" element={<VisitNotesPage />} />
              <Route path="calls" element={<CallLogPage />} />
              <Route path="about-me" element={<AboutMePage />} />
              <Route path="breaks" element={<BreaksPage />} />
              <Route path="tasks" element={<CareTasksPage />} />
              <Route path="tasks/:id" element={<TaskPage />} />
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
            </Route>
            <Route path="/app/sos" element={<SosRedirect />} />
            <Route path="/app/chat" element={<SosRedirect to="chat" />} />
            <Route path="/app/help" element={<SosRedirect to="help" />} />
            <Route path="/app/family-decisions" element={<SosRedirect to="family-decisions" />} />
            <Route path="/app/care-check" element={<SosRedirect to="care-check" />} />
            <Route path="/app/safe-word" element={<SosRedirect to="safe-word" />} />
            <Route path="/app/call-check/:id" element={<SosRedirect to="call-check" />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <DemoTourCoach />
          </AccountProvider>
        </HashRouter>
      </ToastProvider>
    </StoreProvider>
  );
}

import { useStore } from "./data/store";
/** Alert links like /app/sos, /app/chat and /app/help open the same page for whoever is signed in. */
function SosRedirect({ to = "sos" }: { to?: "sos" | "chat" | "help" | "family-decisions" | "care-check" | "safe-word" | "call-check" }) {
  const { state } = useStore();
  const { id } = useParams();
  const p = state.persona ?? "guardian";
  // Family member's Help board is his home page.
  // A paid caregiver is never part of the 3-month check (CC-304).
  if (to === "care-check" && p === "caregiver") return <Navigate to="/app/caregiver" replace />;
  // CC-317: "Did you just call Elder?" opens the answer page. Elder's own checks are on her home; a caregiver is never asked.
  if (to === "call-check") return <Navigate to={p === "elder" || p === "caregiver" ? `/app/${p}` : `/app/${p}/call-check/${id}`} replace />;
  return <Navigate to={p === "family" && to === "help" ? "/app/family" : `/app/${p}/${to}`} replace />;
}
