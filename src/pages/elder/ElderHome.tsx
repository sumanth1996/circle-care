import { Link } from "react-router-dom";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { Phone, Volume2, Shield, Type, Bell, IdCard, CheckCircle2, MessageCircleHeart, HandHeart, ListChecks, Heart, PhoneCall, Scale, Eye, CalendarCheck, LayoutGrid, CircleAlert, ChevronLeft, ChevronRight, KeyRound, CloudLightning, FileText } from "lucide-react";
import { useStore } from "../../data/store";
import { DailyCheckins } from "../../components/everyday";
import { ElderChatTile } from "../../components/chat";
import { nextUp, clock, checkinToday, checkinButtonShows, member, isOpen, todayOf, currentQuiet } from "../../data/selectors";
import { PillArt, taskIcons, IconTile, MotionIcon, useSpeech, useToast } from "../../components/ui";
import { ClosingRing } from "../../components/ring";
import { fmtTime, greeting } from "../../lib/time";
import { elderHelpLines } from "../../data/help";
import { Package, PhoneIncoming } from "lucide-react";
import { ElderCallPrompt, ElderIncomingCall } from "../../components/checkinCalls";
import { MyNextSteps } from "../../components/visitNotes";
import { ElderCovering } from "../../components/away";
import { activeAway } from "../../data/away";
import { activeRun } from "../../data/planB";
import { ElderPlanB } from "../../components/planB";
import { ElderDecisionPrompt } from "../../components/decisions";
import { decisionsFor } from "../../data/decisions";
import { ELDER } from "../../data/demo";
import { ElderMemoryAids, ElderQuietDays, ElderScamTile, ElderScamUpdates, ElderTipCard } from "../../components/confident";
import { ElderUndoBanner } from "../../components/saferDoses";
import { ComingTodayTile } from "../../components/rota";
import { ElderPrn } from "../../components/asNeeded";
import { changeNotesFor } from "../../data/changeNotes";
import { ElderCareCheckPrompt } from "../../components/careCheck";
import { checkToAnswer } from "../../data/careCheck";
import { showsTile } from "../../data/homeTiles";
import { ElderLayoutPrompt } from "../../components/homeTiles";
import { ElderCallCheckTile, ElderCallChecks, ElderSafeWordPrompt } from "../../components/safeWord";
import { ElderCardLinePrompt, ElderWeatherCard } from "../../components/powerOut";
// Sprint 41: call by voice (CC-137) and weekly calls (CC-141).
import { ElderSpeak } from "../../components/elderVoice";
import { ElderWeeklyCalls } from "../../components/weeklyCalls";
import { ElderVisitsCard } from "../../components/visits"; // Sprint 46, CC-359
import { ElderCheckinsCard, ElderHelpersLink, ElderTwoStepCard } from "../../components/sprint47"; // Sprint 47
import { ElderSheetCard } from "../account/recoverySheet"; // Sprint 69, CC-696
import { ElderPlanReview } from "../../components/sprint48"; // Sprint 48, CC-159
// Sprint 45: Nothing Left Behind (CC-216, CC-220, CC-223).
import { ElderAdvanceLinePrompt, ElderSignsCard, ElderSignsHelp, ElderTextInvitePrompt } from "../../components/nothingLeftBehind";
import type { HomeTileId } from "../../data/types";
import { elderDay, pickCurrent, promptCount, promptTitle, promptsWaiting, type PromptId } from "./homeStack";
import { ElderReadAloudCard } from "../../components/sprint49"; // Sprint 49, CC-447
import { ElderCallBack, ElderDayClock, ElderNextVisit, PillLookChip } from "../../components/sprint50"; // Sprint 50
import { lookFor, lookWords } from "../../data/pillLook"; // Sprint 50, CC-460
import { BookUser, CalendarPlus, EyeOff, History } from "lucide-react"; // Sprint 49
import "./elder.css";
import "./sprint42-elder.css";
import { s52Pages } from "../../components/s52Menu"; // Sprint 52
import { s53Pages } from "../../components/s53Menu"; // Sprint 53
import { s54Pages } from "../../components/s54Menu"; // Sprint 54
import { s55Pages } from "../../components/s55Menu"; // Sprint 55
import { s57Pages } from "../../components/s57Menu"; // Sprint 57
import { s59Pages } from "../../components/s59Menu"; // Sprint 59
import { s61Pages } from "../../components/s61Menu"; // Sprint 61
import { s65Pages } from "../../components/s65Menu"; // Sprint 65
import { ElderVisitTimes, HomeScreenCard } from "../../components/s60Widgets"; // Sprint 60, CC-558, CC-562, CC-570
import { ElderNotToday, ElderPhotoOfDay } from "../../components/s55Widgets"; // Sprint 55, CC-487, CC-488, CC-522
import { dayClockOn } from "../../data/memberPrefs"; // Sprint 53, CC-464
import { GoalRingCard } from "../../components/s53Widgets"; // Sprint 53, CC-519
import { StayBanner } from "../../components/sprint52"; // Sprint 52, CC-502
import { OnCallTonight } from "../../components/s58Widgets"; // Sprint 58, CC-537
/** Sprint 52: the new pages as Elder reads them. */
const ELDER_S52_LABEL: Record<string, string> = {
  vaccines: "My vaccines", "usual-day": "My usual day", "meals-sleep": "My meals and sleep", "voice-notes": "Voice notes", "med-chart": "My medicine chart",
  hospital: "If I go into hospital", falls: "My falls", "spare-keys": "Who has my spare key", errands: "Errand runs", "second-check": "Second check on dose changes", "circle-changes": "Who left my circle",
};

/** Sprint 53: the new pages as Elder reads them. */
const ELDER_S53_LABEL: Record<string, string> = { notices: "Family notices", "weekly-goal": "My weekly goal" };
const ELDER_S54_LABEL: Record<string, string> = { "house-notes": "My house notes", "life-story": "My life story", binder: "My care binder" };
const ELDER_S55_LABEL: Record<string, string> = { wishes: "My wish list", year: "Our year together", dates: "Dates to remember" };
const ELDER_S57_LABEL: Record<string, string> = { aids: "My everyday aids", papers: "Where my papers are" };
const ELDER_S59_LABEL: Record<string, string> = { corrections: "Ask for a correction" };
const ELDER_S61_LABEL: Record<string, string> = { "my-notes": "My private notes" };
const ELDER_S65_LABEL: Record<string, string> = { "food-notes": "My food notes" };

/** CC-68: elder home with three big actions — What's next, SOS, Call my person.
 *  CC-142: optional one-tap check-ins below them. CC-165: the family chat tile, unless Elder hides it.
 *  CC-272: Elder picks the other tiles on "My home". Medicines and SOS always show; so do prompts that are due.
 *  CC-331: SOS and Call my person sit in a bar fixed to the bottom of the screen, so she never scrolls to get help.
 *  What is waiting for her shows one card at a time ("1 of 3"), and her I'm OK button sits inside her day ring. */
export default function ElderHome() {
  const { state, actions } = useStore();
  const { speak, supported } = useSpeech();
  const toast = useToast();
  const now = clock(state);
  const n = nextUp(state);
  // CC-231: while Guardian is away, the person covering is who Elder calls first.
  // CC-301: so is Plan B, while they've taken over.
  const cover = activeAway(state)?.backupId ?? activeRun(state)?.backupId;
  const favAll = state.members.filter((m) => m.status === "active" && (m.favorite || m.id === cover));
  const favorites = [...favAll.filter((m) => m.id === cover), ...favAll.filter((m) => m.id !== cover)];
  const first = favorites[0];
  const newDecisions = state.approvals.filter((a) => a.status !== "pending" && a.elderSeen === false).length;
  // Shows from an hour before her window, until a window that ends after midnight has ended (CC-199).
  const showCheckin = checkinButtonShows(state);
  const checkedIn = checkinToday(state);
  const hour = now.getHours();
  const asked = elderHelpLines(state);
  const show = (id: HomeTileId) => showsTile(state, id);
  const day = elderDay(state);
  const prompts = promptsWaiting(state);
  const stack = usePromptStack(prompts);
  const dayRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  useBarHeight(barRef);

  useEffect(() => { actions.logView("her home screen"); }, [actions]);

  let label = "Up next";
  let title = "Nothing else today";
  let sub = "Enjoy your day.";
  let late = false;
  let art: React.ReactNode = <IconTile icon={CheckCircle2} color="var(--green)" size={64} />;
  let say = "You're all done for today.";
  let chip: React.ReactNode = null; // Sprint 50, CC-460: what the pill looks like, beside its name.
  if (n.kind === "dose") {
    const d = n.slot;
    late = isOpen(d);
    const lastNight = d.date !== todayOf(state);
    label = lastNight ? `From last night · ${fmtTime(d.time)}` : late ? `Time for your medicine · ${fmtTime(d.time)}` : `Up next · ${fmtTime(d.time)}`;
    title = d.med.name;
    sub = lastNight ? "Let us know if you took it." : `${d.med.dose}. ${d.med.instructions}`;
    art = <PillArt med={d.med} size={64} />;
    const look = lookFor(state, ELDER, d.med);
    chip = <PillLookChip look={look} />;
    const looks = look ? ` It's the ${lookWords(look)}.` : "";
    say = lastNight
      ? `${d.med.name} was due last night at ${fmtTime(d.time)}.${looks} Let us know if you took it.`
      : `${late ? "It's time for" : "Next is"} ${d.med.name}, ${d.med.dose}, at ${fmtTime(d.time)}.${looks} ${d.med.instructions}`;
  } else if (n.kind === "task") {
    label = `Up next · ${fmtTime(n.task.time)}`;
    title = n.task.title;
    sub = n.task.assignee === "caregiver" ? `With ${member(state, "m-caregiver")?.short ?? "your caregiver"}` : "Just for you";
    art = <IconTile icon={taskIcons[n.task.icon] ?? CheckCircle2} color="var(--care)" size={64} />;
    say = `Next is ${n.task.title} at ${fmtTime(n.task.time)}.`;
  }

  // Her medicines tile. While a medicine is due it is the "pill" card in the stack. Whenever that card isn't the one
  // showing, the tile leads her tiles, so her medicines are always on her home (CC-272).
  const nextTile = (
    <div style={{ position: "relative" }}>
      <Link to="/app/elder/next" className={`elder-tile next ${late ? "late" : ""}`}>
        {art}
        <span className="grow">
          <span className="k" style={{ display: "block", color: late ? "var(--warn-ink-2)" : undefined }}>{label}</span>
          <span className="v" style={{ display: "block" }}>{title}{chip && <> {chip}</>}</span>
          <span className="s" style={{ display: "block" }}>{sub}</span>
        </span>
      </Link>
      {supported && state.settings.readAloud && (
        <button className="btn secondary" style={{ position: "absolute", top: 14, right: 14, width: 48, height: 48, padding: 0 }} aria-label="Read this to me" onClick={() => speak(say)}><Volume2 size={24} /></button>
      )}
    </div>
  );

  // Each card in the stack is the prompt Elder already knows, unchanged: its words, buttons and region name stay.
  const promptCard = (id: PromptId): ReactNode => {
    switch (id) {
      case "undo": return <ElderUndoBanner />; // CC-244: a large Undo for 10 minutes after Elder marks a dose.
      case "pill": return nextTile;
      case "planBRun": case "planBAsk": return <ElderPlanB />;
      case "covering": return <ElderCovering />;
      case "scam": return <ElderScamUpdates />; // CC-132: answers to "Is this a scam?".
      case "decision": return <ElderDecisionPrompt />;
      case "careCheck": return <ElderCareCheckPrompt />; // CC-304: Guardian's 3-month check asks Elder three questions.
      case "layout": return <ElderLayoutPrompt />; // CC-272: Guardian suggested a home layout; Elder decides on "My home".
      case "weather": return <ElderWeatherCard />; // CC-320: a weather or power check-in from Guardian.
      case "callSetup": return <ElderCallPrompt />; // CC-286: Guardian's check-in call waits for her yes.
      case "callChecks": return <ElderCallChecks />; // CC-317: answers to "Is this really them?".
      case "safeWord": return <ElderSafeWordPrompt />; // CC-316: Guardian suggested a safe word.
      case "cardLine": return <ElderCardLinePrompt />; // CC-319: Guardian asked to add a line to her card.
      case "signs": return <ElderSignsCard />; // CC-216: today's warning-sign questions.
      case "advanceLine": return <ElderAdvanceLinePrompt />; // CC-220: the advance-care line on her card.
      case "textInvite": return <ElderTextInvitePrompt />; // CC-223: someone to add by text.
      case "notes": return <ElderMemoryAids />; // CC-138, CC-139: notes from family.
    }
  };

  const checkIn = () => {
    actions.elderCheckin();
    toast("Guardian will see you're OK");
    if (state.settings.readAloud) speak("Thank you. Guardian will see you're OK.");
    // The button goes once she has checked in. Keep her place: focus moves to her day ring, which now says so.
    requestAnimationFrame(() => dayRef.current?.focus({ preventScroll: true }));
  };

  return (
    <div className="page stack eh-page" style={{ "--gap": "20px" } as React.CSSProperties}>
      {/* Sprint 52, CC-502: a calm note while Elder is in hospital. */}
      <StayBanner />
      <div>
        {/* Sprint 50, CC-463: the day, the part of the day and the date, in large words, in her own time zone. */}
        {/* Sprint 53, CC-464: Elder can turn the day clock off in her settings. */}
        {dayClockOn(state) && <ElderDayClock />}
        {/* Sprint 53, CC-512: her preferred name, when she set one. */}
        <h1 className="elder-hello">{greeting(now)}, {state.members.find((m) => m.role === "elder")?.preferredName || "Elder"}</h1>
      </div>

      {/* CC-331 AC1: first in reading and Tab order, fixed to the bottom of the screen. */}
      <HelpBar barRef={barRef} call={show("call") ? { who: first?.short ?? "Family" } : null} />

      {/* CC-285: her check-in call ringing. It shows the moment it rings, ahead of everything else. */}
      <ElderIncomingCall />

      {/* Sprint 41, CC-137: Speak, only where her voice is recognised on this device. Nothing shows anywhere else. */}
      <ElderSpeak />

      {/* CC-331 AC4: her day ring. Until she has checked in, I'm OK sits in its centre, inside the "Daily check-in" region. */}
      <div className="eh-day" ref={dayRef} tabIndex={-1} role={showCheckin ? "region" : undefined} aria-label={showCheckin ? "Daily check-in" : undefined}>
        {showCheckin && <p className="eh-ask">{hour >= 5 && hour < 12 ? "How are you this morning?" : "How are you doing?"}</p>}
        <ClosingRing className="eh-ring" size={248} stroke={16} glow total={Math.max(1, day.total)} done={day.done} label={day.label} interactive={showCheckin}
          style={{ width: "min(248px, 72vw)", height: "auto", aspectRatio: "1 / 1" }}>
          {showCheckin ? (
            <button type="button" className="eh-ok" aria-describedby="eh-ok-hint" onClick={checkIn}>
              <span className="eh-ok-k">I'm OK</span>
              <span id="eh-ok-hint" className="eh-ok-hint" aria-hidden="true">Tap to tell Guardian</span>
            </button>
          ) : (
            <span className="eh-ring-count">{day.total ? <>{day.done} of {day.total}<small>done today</small></> : <small>Nothing planned</small>}</span>
          )}
        </ClosingRing>
        {!showCheckin && checkedIn && <p className="eh-checked"><CheckCircle2 size={20} aria-hidden="true" /> You checked in at {fmtTime(checkedIn.at)}</p>}
      </div>

      {/* Sprint 53, CC-519: her one small goal for the week, in its own ring. No score anywhere. */}
      <GoalRingCard />
      {/* Sprint 58, CC-537: who is on call tonight, in her large text, by role. */}
      <OnCallTonight big />

      {/* CC-331 AC2: what is waiting for her, one card at a time. */}
      <PromptStack ids={prompts} current={stack.current} go={stack.go} cardRef={stack.cardRef}>{stack.current && promptCard(stack.current)}</PromptStack>

      {/* Sprint 45, CC-216: after a Yes today, the doctor's office and 911 stay on her home. */}
      <ElderSignsHelp />

      {/* CC-242: "I took one" for a medicine taken as needed. */}
      <ElderPrn />

      {/* Sprint 49, CC-447: her reminders and latest messages, each with its own Read aloud button. */}
      <ElderReadAloudCard />

      {/* Sprint 50, CC-457 and CC-458: Please call me. Calm, never an SOS. */}
      <ElderCallBack />

      {/* Sprint 55, CC-487, CC-488: today's photo of the day, large, and her Favourites row. */}
      <ElderPhotoOfDay />

      {/* Sprint 60, CC-558, CC-562: a visitor's new arrival time, and when they leave, in the last 15 minutes. */}
      <ElderVisitTimes />

      {/* Sprint 50, CC-471: who visits next. Hidden when no visit is planned. */}
      <ElderNextVisit />

      {/* CC-270: who is coming today. */}
      {show("coming") && <ComingTodayTile />}

      {/* Sprint 41, CC-141: a weekly call today, with the caller's picture. Tapping it opens her call screen. */}
      <ElderWeeklyCalls />

      {/* Sprint 46, CC-359: who's visiting this week, and "I'd like a quiet day". */}
      <ElderVisitsCard />
      {/* Sprint 55, CC-522: "Not today" holds visits for today or tomorrow, without cancelling them. */}
      <ElderNotToday />

      {/* Sprint 47: visit notes waiting for her choice (CC-365), the weekly two-step offer (CC-379), who helps (CC-391). */}
      {/* Sprint 48, CC-159: her care plan in plain words, to say it's right or ask for a change. */}
      <ElderPlanReview />
      <ElderCheckinsCard />
      <ElderTwoStepCard />
      {/* Sprint 69, CC-696: for a real Elder account with no recovery sheet, at most once a week. */}
      <ElderSheetCard />
      <ElderHelpersLink />

      <div className="elder-tiles">
        {stack.current !== "pill" && nextTile}
        {show("scam") && <ElderScamTile />}
        {/* CC-317: "Is this really them?", next to "Is this a scam?". */}
        {show("scam") && <ElderCallCheckTile />}
        {/* CC-211: ask the circle for a hand. */}
        {show("hand") && <Link to="/app/elder/ask" className="elder-tile hand">
          <MotionIcon icon={HandHeart} size={56} />
          <span className="grow"><span className="v" style={{ display: "block" }}>I could use a hand</span><span className="s" style={{ display: "block" }}>Groceries, a ride, company</span></span>
        </Link>}
      </div>

      {asked.length > 0 && (
        <section className="panel stack elder-asked" style={{ "--gap": "10px" } as React.CSSProperties} aria-label="Help you asked for">
          {asked.map((l) => <p key={l.id} className={l.claimed ? "yes" : ""}>{l.claimed ? <CheckCircle2 size={22} color="var(--green)" aria-hidden="true" /> : <HandHeart size={22} aria-hidden="true" />} {l.text}</p>)}
        </section>
      )}

      {show("tips") && <ElderTipCard />}

      {show("steps") && <MyNextSteps />}

      <ElderChatTile />

      {show("day") && <DailyCheckins />}

      {/* CC-129. While Elder is resting or away, "I'm back" stays even if she hid the tile. */}
      {(show("quiet") || currentQuiet(state)) && <ElderQuietDays />}

      {/* Sprint 60, CC-570: after her first sign-in on a phone, low on the page; SOS and Call stay in their bar. */}
      <HomeScreenCard big />

      <nav className="elder-links" aria-label="More">
        <Link to="/app/elder/chat"><MessageCircleHeart size={20} /> Family</Link>
        <Link to="/app/elder/decisions"><Bell size={20} /> Updates about me {newDecisions > 0 && <span className="new" aria-label={`${newDecisions} new`} />}</Link>
        {decisionsFor(state, ELDER).length > 0 && <Link to="/app/elder/family-decisions"><Scale size={20} /> Family decisions</Link>}
        {checkToAnswer(state, ELDER) && <Link to="/app/elder/care-check"><CalendarCheck size={20} /> Three questions from Guardian</Link>}
        <Link to="/app/elder/questions"><ListChecks size={20} /> Questions for the doctor</Link>
        <Link to="/app/elder/about-me"><Heart size={20} /> What matters to me</Link>
        {changeNotesFor(state, ELDER).length > 0 && <Link to="/app/elder/change-notes"><Eye size={20} /> Notes about me</Link>}
        <Link to="/app/elder/calls"><PhoneCall size={20} /> Calls about my care</Link>
        {/* CC-322: her care supplies list. */}
        <Link to="/app/elder/supplies"><Package size={20} /> My care supplies</Link>
        {/* CC-285: her daily check-in call. */}
        <Link to="/app/elder/check-in-call"><PhoneIncoming size={20} /> My check-in call</Link>
        <Link to="/app/elder/privacy"><Shield size={20} /> My privacy</Link>
        {/* Sprint 49: her care team contacts (CC-406), medicine history (CC-419), private visits (CC-109) and feeds (CC-390). */}
        <Link to="/app/elder/contacts"><BookUser size={20} /> My care team contacts</Link>
        <Link to="/app/elder/med-history"><History size={20} /> My medicine history</Link>
        <Link to="/app/elder/my-visits"><EyeOff size={20} /> My doctor visits</Link>
        <Link to="/app/elder/calendar-feed"><CalendarPlus size={20} /> Calendar feeds</Link>
        {/* Sprint 52: her vaccines, usual day, voice notes and the rest, in her own words. */}
        {s52Pages("elder").map((x) => <Link key={x.path} to={`/app/elder/${x.path}`}><x.icon size={20} /> {ELDER_S52_LABEL[x.path] ?? x.label}</Link>)}
        {/* Sprint 53: the circle's notices (CC-530) and her weekly goal (CC-519). */}
        {s53Pages("elder").map((x) => <Link key={x.path} to={`/app/elder/${x.path}`}><x.icon size={20} /> {ELDER_S53_LABEL[x.path] ?? x.label}</Link>)}
        {/* Sprint 54: notes about her home (CC-413), her life story (CC-371) and the care binder choices (CC-394). */}
        {s54Pages("elder").map((x) => <Link key={x.path} to={`/app/elder/${x.path}`}><x.icon size={20} /> {ELDER_S54_LABEL[x.path] ?? x.label}</Link>)}
        {/* Sprint 55: her wish list (CC-369), our year together (CC-396) and dates to remember (CC-532). */}
        {s55Pages("elder").map((x) => <Link key={x.path} to={`/app/elder/${x.path}`}><x.icon size={20} /> {ELDER_S55_LABEL[x.path] ?? x.label}</Link>)}
        {s57Pages("elder").map((x) => <Link key={x.path} to={`/app/elder/${x.path}`}><x.icon size={20} /> {ELDER_S57_LABEL[x.path] ?? x.label}</Link>)}
        {/* Sprint 59, CC-351: asking for a correction to a record, and the answers. */}
        {s59Pages("elder").map((x) => <Link key={x.path} to={`/app/elder/${x.path}`}><x.icon size={20} /> {ELDER_S59_LABEL[x.path] ?? x.label}</Link>)}
        {/* Sprint 61: care words (CC-490) and her own private notes (CC-567). */}
        {s61Pages("elder").map((x) => <Link key={x.path} to={`/app/elder/${x.path}`}><x.icon size={20} /> {ELDER_S61_LABEL[x.path] ?? x.label}</Link>)}
        {/* Sprint 65: her food and moving notes, a sitter link, and who looked this week. */}
        {s65Pages("elder").map((x) => <Link key={x.path} to={`/app/elder/${x.path}`}><x.icon size={20} /> {ELDER_S65_LABEL[x.path] ?? x.label}</Link>)}
        <Link to="/app/elder/card"><IdCard size={20} /> Emergency card</Link>
        {/* CC-220: where her advance-care papers are. */}
        <Link to="/app/elder/advance-care"><FileText size={20} /> My advance-care papers</Link>
        <Link to="/app/elder/safe-word"><KeyRound size={20} /> Family safe word</Link>
        <Link to="/app/elder/power"><CloudLightning size={20} /> If the power goes out</Link>
        <Link to="/app/elder/my-home"><LayoutGrid size={20} /> My home</Link>
        <Link to="/app/elder/settings"><Type size={20} /> Text size</Link>
      </nav>
    </div>
  );
}

/**
 * CC-331 AC1, AC3: SOS and Call my person, fixed to the bottom of Elder's home, each at least 64 px tall. There is
 * one SOS on the screen: this bar replaced the SOS tile. "Call my person" opens her list of people (the one covering
 * for Guardian first), so it keeps that name and shows who is first under it. If Elder hid Call my person on
 * "My home" (CC-272), SOS fills the bar on its own.
 */
export function HelpBar({ call, barRef }: { call: { who: string } | null; barRef?: Ref<HTMLElement> }) {
  return (
    <nav ref={barRef} className={`eh-bar${call ? "" : " solo"}`} aria-label="Help now">
      <Link to="/app/elder/sos" className="eh-sos" aria-label="SOS. Get help now">
        <CircleAlert size={30} aria-hidden="true" />
        <span>SOS</span>
      </Link>
      {call && (
        <Link to="/app/elder/call" className="eh-call">
          <Phone size={28} aria-hidden="true" />
          <span className="eh-call-txt"><span className="k">Call my person</span><span className="v">{call.who}</span></span>
        </Link>
      )}
    </nav>
  );
}

/** Keeps `--eh-bar-h` on the page root at the bar's height, so the page, its scroll and Elder's confirmations clear it. */
function useBarHeight(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty("--eh-bar-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(set) : null;
    watch?.observe(el);
    return () => { watch?.disconnect(); root.style.removeProperty("--eh-bar-h"); };
  }, [ref]);
}

/**
 * CC-331 AC2: which prompt the card shows. Back and Next pick one; the card's own button (Got it, Undo, Yes)
 * finishes a prompt and the next one shows; Undo takes over the moment it appears, because it only lasts 10 minutes.
 */
function usePromptStack(ids: PromptId[]) {
  const [chosen, setChosen] = useState<PromptId | null>(null);
  const before = useRef<PromptId[]>([]);
  const shown = useRef<PromptId | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const current = pickCurrent(before.current, chosen, ids);

  useEffect(() => {
    before.current = ids;
    if (current !== chosen) setChosen(current);
  });
  useEffect(() => {
    const was = shown.current;
    shown.current = current;
    // A card finished with its own button takes that button away. Keep her place on the card that came next.
    if (was && current && was !== current && document.activeElement === document.body) cardRef.current?.focus({ preventScroll: true });
  }, [current]);

  const go = (to: number) => { if (to >= 0 && to < ids.length) setChosen(ids[to]); };
  return { current, go, cardRef };
}

/** CC-331 AC2: the prompts waiting for Elder, one at a time in a single card with "1 of 3". Gone when none are left. */
function PromptStack({ ids, current, go, cardRef, children }: { ids: PromptId[]; current: PromptId | null; go: (to: number) => void; cardRef: Ref<HTMLDivElement>; children: ReactNode }) {
  if (!current) return null;
  const i = ids.indexOf(current);
  const many = ids.length > 1;
  return (
    <section className={`eh-stack${many ? " many" : ""}`} aria-label="For you">
      {many && (
        <div className="eh-pager">
          <p className="eh-of" aria-live="polite">{promptCount(i, ids.length)}<span className="sr-only">: {promptTitle(current)}</span></p>
          <div className="eh-pager-btns">
            <button type="button" className="eh-step" aria-controls="eh-card" aria-disabled={i === 0} onClick={() => go(i - 1)}>
              <ChevronLeft size={22} aria-hidden="true" /> Back
            </button>
            <button type="button" className="eh-step" aria-controls="eh-card" aria-disabled={i === ids.length - 1} onClick={() => go(i + 1)}>
              Next <ChevronRight size={22} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <div id="eh-card" key={current} ref={cardRef} className="eh-card" tabIndex={-1}>{children}</div>
    </section>
  );
}
