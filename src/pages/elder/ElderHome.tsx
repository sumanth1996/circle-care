import { Link } from "react-router-dom";
import { useEffect } from "react";
import { Phone, Volume2, Shield, Type, Bell, IdCard, Sun, CheckCircle2, MessageCircleHeart, HandHeart, ListChecks, Heart, PhoneCall, Scale, Eye, CalendarCheck, LayoutGrid, KeyRound, CloudLightning } from "lucide-react";
import { useStore } from "../../data/store";
import { DailyCheckins } from "../../components/everyday";
import { ElderChatTile } from "../../components/chat";
import { nextUp, clock, checkinToday, checkinButtonShows, member, isOpen, todayOf, currentQuiet } from "../../data/selectors";
import { Avatar, PillArt, taskIcons, IconTile, useSpeech, useToast } from "../../components/ui";
import { fmtTime, fmtDay, greeting } from "../../lib/time";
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
import type { HomeTileId } from "../../data/types";
import "./elder.css";

/** CC-68: elder home with three big actions — What's next, SOS, Call my person.
 *  CC-142: optional one-tap check-ins below them. CC-165: the family chat tile, unless Elder hides it.
 *  CC-272: Elder picks the other tiles on "My home". Medicines and SOS always show; so do prompts that are due. */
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
  const done = checkinToday(state);
  const hour = now.getHours();
  const asked = elderHelpLines(state);
  const show = (id: HomeTileId) => showsTile(state, id);

  useEffect(() => { actions.logView("her home screen"); }, [actions]);

  let label = "Up next";
  let title = "Nothing else today";
  let sub = "Enjoy your day.";
  let late = false;
  let art: React.ReactNode = <IconTile icon={CheckCircle2} color="var(--green)" size={64} />;
  let say = "You're all done for today.";
  if (n.kind === "dose") {
    const d = n.slot;
    late = isOpen(d);
    const lastNight = d.date !== todayOf(state);
    label = lastNight ? `From last night · ${fmtTime(d.time)}` : late ? `Time for your medicine · ${fmtTime(d.time)}` : `Up next · ${fmtTime(d.time)}`;
    title = d.med.name;
    sub = lastNight ? "Let us know if you took it." : `${d.med.dose}. ${d.med.instructions}`;
    art = <PillArt med={d.med} size={64} />;
    say = lastNight
      ? `${d.med.name} was due last night at ${fmtTime(d.time)}. Let us know if you took it.`
      : `${late ? "It's time for" : "Next is"} ${d.med.name}, ${d.med.dose}, at ${fmtTime(d.time)}. ${d.med.instructions}`;
  } else if (n.kind === "task") {
    label = `Up next · ${fmtTime(n.task.time)}`;
    title = n.task.title;
    sub = n.task.assignee === "caregiver" ? `With ${member(state, "m-caregiver")?.short ?? "your caregiver"}` : "Just for you";
    art = <IconTile icon={taskIcons[n.task.icon] ?? CheckCircle2} color="var(--care)" size={64} />;
    say = `Next is ${n.task.title} at ${fmtTime(n.task.time)}.`;
  }

  return (
    <div className="page stack" style={{ "--gap": "20px" } as React.CSSProperties}>
      <div>
        <p className="elder-date">{fmtDay(now)}</p>
        <h1 className="elder-hello">{greeting(now)}, Elder</h1>
      </div>

      {/* CC-285, CC-286: her check-in call ringing, or Guardian's setup waiting for her yes. */}
      <ElderIncomingCall />
      <ElderCallPrompt />

      {showCheckin && (
        <div className="elder-checkin" role="region" aria-label="Daily check-in">
          <Sun size={40} color="var(--elder)" style={{ flex: "none" }} />
          <div className="grow"><b>{hour >= 5 && hour < 12 ? "How are you this morning?" : "How are you doing?"}</b><p className="muted" style={{ fontSize: "0.85em" }}>Let Guardian know you're OK.</p></div>
          <button className="btn lg" style={{ background: "var(--elder)" }} onClick={() => { actions.elderCheckin(); toast("Guardian will see you're OK"); if (state.settings.readAloud) speak("Thank you. Guardian will see you're OK."); }}>I'm OK</button>
        </div>
      )}
      {!showCheckin && done && <p className="small muted" style={{ marginTop: -8 }}><CheckCircle2 size={16} color="var(--green)" style={{ verticalAlign: "-3px" }} /> You checked in at {fmtTime(done.at)}</p>}

      {/* CC-320: a weather or power check-in from Guardian. CC-317: answers to "Is this really them?". */}
      <ElderWeatherCard />
      <ElderCallChecks />

      {/* CC-244: a large Undo for 10 minutes after Elder marks a dose. */}
      <ElderUndoBanner />

      {/* CC-242: "I took one" for a medicine taken as needed. */}
      <ElderPrn />

      <ElderCovering />
      <ElderPlanB />
      <ElderDecisionPrompt />
      {/* CC-304: Guardian's 3-month check asks Elder three questions. */}
      <ElderCareCheckPrompt />
      {/* CC-272: Guardian suggested a home layout; Elder decides on "My home". */}
      <ElderLayoutPrompt />
      {/* CC-316: Guardian suggested a safe word. CC-319: Guardian asked to add a line to her card. */}
      <ElderSafeWordPrompt />
      <ElderCardLinePrompt />

      {/* CC-270: who is coming today. */}
      {show("coming") && <ComingTodayTile />}

      {/* CC-138, CC-139: notes from family. CC-132: answers to "Is this a scam?". */}
      <ElderMemoryAids />
      <ElderScamUpdates />

      <div className="elder-tiles">
        <div style={{ position: "relative" }}>
          <Link to="/app/elder/next" className={`elder-tile next ${late ? "late" : ""}`} aria-label={`${label}: ${title}. ${sub}`}>
            {art}
            <span className="grow">
              <span className="k" style={{ display: "block", color: late ? "#9a4f00" : undefined }}>{label}</span>
              <span className="v" style={{ display: "block" }}>{title}</span>
              <span className="s" style={{ display: "block" }}>{sub}</span>
            </span>
          </Link>
          {supported && state.settings.readAloud && (
            <button className="btn secondary" style={{ position: "absolute", top: 14, right: 14, width: 48, height: 48, padding: 0 }} aria-label="Read this to me" onClick={() => speak(say)}><Volume2 size={24} /></button>
          )}
        </div>
        <Link to="/app/elder/sos" className="elder-tile sos" aria-label="SOS. Get help now">SOS</Link>
        {show("call") && <Link to="/app/elder/call" className="elder-tile call">
          {first ? <Avatar m={first} size={64} /> : <Phone />}
          <span className="grow"><span className="k" style={{ display: "block", color: "#1a7f37" }}>Call my person</span><span className="v" style={{ display: "block" }}>{first?.short ?? "Family"}{favorites.length > 1 ? ` and ${favorites.length - 1} more` : ""}</span></span>
          <Phone size={32} />
        </Link>}
        {/* CC-211: ask the circle for a hand. */}
        {show("scam") && <ElderScamTile />}
        {/* CC-317: "Is this really them?", next to "Is this a scam?". */}
        {show("scam") && <ElderCallCheckTile />}
        {show("hand") && <Link to="/app/elder/ask" className="elder-tile hand">
          <HandHeart size={56} aria-hidden="true" />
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
        <Link to="/app/elder/card"><IdCard size={20} /> Emergency card</Link>
        <Link to="/app/elder/safe-word"><KeyRound size={20} /> Family safe word</Link>
        <Link to="/app/elder/power"><CloudLightning size={20} /> If the power goes out</Link>
        <Link to="/app/elder/my-home"><LayoutGrid size={20} /> My home</Link>
        <Link to="/app/elder/settings"><Type size={20} /> Text size</Link>
      </nav>
    </div>
  );
}
