import { Link } from "react-router-dom";
import { useEffect } from "react";
import { Sun, Pill, ListChecks, UserRound, Bell, AlertTriangle, CheckCircle2, HeartPulse, CalendarHeart } from "lucide-react";
import { useStore, GUARDIAN } from "../../data/store";
import { can } from "../../data/policy";
import { readingsFor, detectEvents } from "../../lib/health";
import { clock, dosesFor, tasksFor, checkinToday, checkinMissed, checkinMissedLastNight, caregiverOnShift, alertsFor, member, nameOf, feed, checkinStreak, todayOf } from "../../data/selectors";
import { Avatar, IconTile, MotionIcon, Ring } from "../../components/ui";
import { ClosingRing } from "../../components/ring";
import { asksTitle, guardianAsks, guardianDay } from "./homeRing";
import { fmtTime, greeting, fmtShortDay, relative } from "../../lib/time";
import { sharedLogFor, feelingOf, recapOpen } from "../../data/everyday";
import { EveningRecap } from "../../components/guardianEveryday";
import "./guardian.css";
import { MyNextSteps } from "../../components/visitNotes";
import { AwayHome } from "../../components/away";
import { BreakHome } from "../../components/breaks";
import { PlanBHome } from "../../components/planB";
import { GuardianCareCheckCard } from "../../components/careCheck";
import { GuardianScams, QuietNotice } from "../../components/confident";
import { CallChecksToAnswer } from "../../components/safeWord";
import { GuardianPowerCard } from "../../components/powerOut";
import { SetupChecklist } from "../../components/setupChecklist";
import { SeeSetup } from "../../components/s62Widgets"; // Sprint 62, CC-574
import { CarePlanCard, CatchUpCard } from "../../components/sprint48";
import { TimeFor, WellbeingCard } from "../../components/sprint49"; // Sprint 49, CC-442, CC-148
import { KeyReviewCard } from "../../components/s54Widgets"; // Sprint 54, CC-409
import { HeldVisitNotes, StartersCard } from "../../components/s55Widgets"; // Sprint 55, CC-372, CC-523
import { StayBanner } from "../../components/sprint52"; // Sprint 52, CC-502
import { OnCallTonight } from "../../components/s58Widgets"; // Sprint 58, CC-537
import { HomeScreenCard } from "../../components/s60Widgets"; // Sprint 60, CC-570
import { MorningCard, RestCheckCard } from "../../components/s65Widgets"; // Sprint 65, CC-592, CC-593

/** CC-61 "today at a glance" dashboard. Sprint 12: low supply (CC-121). Sprint 42 (CC-329): the day ring and one list of asks come first. */
export default function GuardianHome() {
  const { state, actions } = useStore();
  const now = clock(state);
  const doses = dosesFor(state).filter((d) => d.state !== "upcoming");
  const taken = doses.filter((d) => d.state === "taken").length;
  const allDoses = dosesFor(state).length;
  const tasks = tasksFor(state);
  const tasksDone = tasks.filter((t) => t.done).length;
  const ci = checkinToday(state);
  const ciLastNight = checkinMissedLastNight(state);
  // CC-143: today's feeling, water and meals, only while Elder shares them.
  const log = sharedLogFor(state);
  const feeling = feelingOf(log?.feeling);
  const cg = caregiverOnShift(state);
  const unread = alertsFor(state, "guardian").filter((a) => !a.read.includes("guardian")).length;

  useEffect(() => { actions.logView("the dashboard"); }, [actions]);
  useEffect(() => { if (log) actions.logView("daily check-ins"); }, [actions, !!log]); // eslint-disable-line react-hooks/exhaustive-deps

  // Health and calendar tiles (CC-84, CC-94).
  const health = (() => {
    if (!can(state, GUARDIAN, "read", "vitals")) return null;
    const r = readingsFor(todayOf(state), now, state.settings.vitals.intervalMin, state.health.overrides);
    const last = r.at(-1);
    return last ? { hr: last.hr, spo2: last.spo2, events: detectEvents(r, state.settings.vitals.thresholds).length } : null;
  })();
  // Sprint 49, CC-109: never a visit Elder keeps to herself.
  const nextAppt = state.appointments.filter((a) => !a.elderPrivate && a.status === "scheduled" && a.date >= todayOf(state)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];

  // CC-329: Elder's day as one ring, then what needs Guardian, each with one action.
  const day = guardianDay(state);
  const asks = guardianAsks(state);

  return (
    <div className="page">
      {/* Sprint 52, CC-502: a calm note while Elder is in hospital. */}
      <StayBanner />
      {/* CC-329 AC1, AC5: the ring of today's moments and one plain sentence come first, then the first ask. */}
      <section className="g-hero g-day" aria-labelledby="g-day-h">
        <ClosingRing className="g-day-ring" size={116} stroke={11} glow total={Math.max(1, day.total)} done={day.done} label={day.label}>
          <span className="g-day-count"><b>{day.done}</b><small>of {day.total}</small></span>
        </ClosingRing>
        <div className="grow g-day-text">
          <p className="page-kicker">{greeting(now)}, Guardian</p>
          <h1 id="g-day-h" className="g-hero-title">{day.total ? `${day.done} of ${day.total} moments closed` : "A quiet day for Elder"}</h1>
          <p className="g-day-sentence">{day.sentence}</p>
        </div>
      </section>

      {/* CC-329 AC2, AC3: everything open is one list, and each row has one action. */}
      <section className="g-asks" aria-labelledby="g-asks-h">
        <h2 id="g-asks-h" className="section-title">{asksTitle(asks.length)}</h2>
        {asks.length ? (
          <ul className="list g-ask-list">
            {asks.map((a) => (
              <li key={a.key} className="list-row has-icon g-ask" data-ask={a.key}>
                <IconTile icon={a.icon} color={a.color} />
                <span className="grow"><span className="list-title" style={{ display: "block" }}>{a.title}</span><span className="list-sub">{a.sub}</span></span>
                <Link to={a.to} className={`btn sm ${a.key === "sos" ? "" : "secondary"} g-ask-btn`} aria-label={`${a.action}: ${a.title}`}>{a.action}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted g-asks-none">When something does, it shows here first.</p>
        )}
      </section>

      {/* CC-417: what's new since the last visit, each count opening its list. */}
      <CatchUpCard persona="guardian" />

      {/* Sprint 65, CC-592: the morning, as Elder shares it. */}
      <MorningCard to="/app/guardian/week-ahead" />
      {/* CC-335: a new account sets up Elder's circle here, with no tour in the way. */}
      <SetupChecklist />
      {/* Sprint 62, CC-574: opened from "See it" on the homepage's Start a circle card. Draws nothing. */}
      <SeeSetup />
      {/* CC-158: the guided care-plan setup, and whether Elder has agreed to it. */}
      <CarePlanCard />
      {/* CC-148: her own Friday check-in. */}
      <WellbeingCard />
      {/* Sprint 65, CC-593: only for someone who turned it on, on the day they picked. */}
      <RestCheckCard />

      <AwayHome />
      <BreakHome />
      <PlanBHome />
      {/* CC-303: the 3-month check reminder. */}
      <GuardianCareCheckCard />
      {/* Sprint 54, CC-409: a gentle "still correct?" for key lists, every few months. */}
      <KeyReviewCard />
      {/* Sprint 55: a held visit (CC-523) and things to talk about on a visit day (CC-372). */}
      <HeldVisitNotes />
      <StartersCard />
      {/* Sprint 58, CC-537: who is on call tonight, by role. */}
      <OnCallTonight />

      {/* CC-132, CC-133: scam checks. CC-129: resting or away. */}
      <GuardianScams />
      {/* CC-317: "Did you just call Elder?". CC-320, CC-321: the weather check-in and backup steps. */}
      <CallChecksToAnswer />
      <GuardianPowerCard />
      <QuietNotice />

      <MyNextSteps />

      <div className="tiles">
        <Link to="/app/guardian/feed" className="tile-s">
          <span className="row between"><span className="tile-k"><MotionIcon icon={Sun} /> Check-in</span>{ci ? <CheckCircle2 color="var(--green)" size={22} /> : null}</span>
          <span className="tile-v">{ci ? "I'm OK" : checkinMissed(state) || ciLastNight ? "Missed" : "Not yet"}</span>
          <span className="tile-sub">{ci ? `at ${fmtTime(ci.at)} · ${checkinStreak(state)}-day streak` : `${ciLastNight ? "Last night's window" : "Window"} ${fmtTime(state.settings.checkinWindow.start)}–${fmtTime(state.settings.checkinWindow.end)}`}</span>
          {log && log.private && <span className="tile-sub">Daily check-in not shared today</span>}
          {log && !log.private && <span className="tile-sub">{feeling ? `Feeling ${feeling.label.toLowerCase()} · ` : ""}{log.water} {log.water === 1 ? "glass" : "glasses"} · {log.meals.length} of 3 meals</span>}
        </Link>
        <Link to="/app/guardian/meds" className="tile-s">
          <span className="tile-k"><MotionIcon icon={Pill} /> Medicines</span>
          <span className="row" style={{ "--gap": "12px" } as React.CSSProperties}>
            <Ring value={doses.length ? taken / doses.length : 1} size={52} stroke={7}><b style={{ fontSize: 13 }}>{taken}/{doses.length}</b></Ring>
            <span><span className="tile-v" style={{ display: "block" }}>{taken} given</span><span className="tile-sub">{allDoses - doses.length} still to come today</span></span>
          </span>
        </Link>
        <Link to="/app/guardian/feed" className="tile-s">
          <span className="tile-k"><MotionIcon icon={ListChecks} /> Tasks</span>
          <span className="tile-v">{tasksDone} of {tasks.length} done</span>
          <span className="tile-sub">{tasks.filter((t) => !t.done).slice(0, 2).map((t) => t.task.title).join(", ") || "All done"}</span>
        </Link>
        <Link to="/app/guardian/schedule" className="tile-s">
          <span className="tile-k"><MotionIcon icon={UserRound} /> With Elder now</span>
          {cg ? <span className="row"><Avatar m={cg} size={34} /><span className="tile-v">{cg.short}</span></span> : <span className="tile-v">No one</span>}
          <span className="tile-sub">{cg ? `Checked in at ${fmtTime(state.visits.find((v) => v.caregiverId === cg.id && !v.checkOut)?.checkIn ?? now)}` : "Next shift on the schedule"}</span>
        </Link>
        {health && (
          <Link to="/app/guardian/health" className="tile-s">
            <span className="row between"><span className="tile-k"><MotionIcon icon={HeartPulse} /> Health</span>{health.events ? <AlertTriangle color="#d03b3b" size={20} /> : null}</span>
            <span className="tile-v">{health.hr} bpm · {health.spo2}%</span>
            <span className="tile-sub">{health.events ? `${health.events} unusual ${health.events === 1 ? "reading" : "readings"} today` : "Heart rate and oxygen in usual range"}</span>
          </Link>
        )}
        <Link to="/app/guardian/calendar" className="tile-s">
          <span className="tile-k"><MotionIcon icon={CalendarHeart} /> Next appointment</span>
          <span className="tile-v">{nextAppt ? nextAppt.title : "None scheduled"}</span>
          <span className="tile-sub">{nextAppt ? <>{nextAppt.date === todayOf(state) ? "Today" : fmtShortDay(nextAppt.date)} at <TimeFor date={nextAppt.date} time={nextAppt.time} /></> : "Add one in Calendar"}</span>
        </Link>
        <Link to="/app/guardian/alerts" className="tile-s">
          <span className="tile-k"><MotionIcon icon={Bell} /> Alerts</span>
          <span className="tile-v">{unread ? `${unread} new` : "None new"}</span>
          <span className="tile-sub">Notifications never show health details</span>
        </Link>
      </div>

      {recapOpen(state) && <EveningRecap state={state} />}

      <section className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
        <div className="section-head"><h2 className="section-title">Latest activity</h2><Link to="/app/guardian/feed" className="small">See all</Link></div>
        <div className="list">
          {feed(state).slice(0, 6).map((f, i) => (
            <div key={i} className="list-row">
              <Avatar m={member(state, f.by)} size={34} />
              <span className="grow"><b>{nameOf(state, f.by)}</b> <span className="muted">· {f.text}</span></span>
              <span className="tiny" style={{ whiteSpace: "nowrap" }}>{relative(f.at, now)}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Sprint 60, CC-570: after the first sign-in on a phone, at the end of her home. */}
      <HomeScreenCard />
    </div>
  );
}
