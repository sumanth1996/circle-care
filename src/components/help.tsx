import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, HandHeart, Plus, Car, ShoppingBasket, Coffee, Home, Sparkles, Check, EyeOff, CalendarClock, PauseCircle, History, MapPin, Smartphone, Heart } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useStore } from "../data/store";
import { clock, meId, member, nameOf, todayOf } from "../data/selectors";
import { can } from "../data/policy";
import { phiHint } from "../data/everyday";
import { HELP_KINDS, HELP_NOTE_MAX, HELP_TITLE_MAX, askingDone, helpBoard, helpCandidates, helpHistory, helpView, helpWeek, whoDidWhat, whoDidLine, type HelpInput } from "../data/help";
import { ELDER, GUARDIAN } from "../data/demo";
import type { HelpKind, HelpRequest } from "../data/types";
import { Avatar, Segmented, Sheet, useToast } from "./ui";
import { MorningCard, RestCheckCard } from "./s65Widgets"; // Sprint 65, CC-592, CC-593
import { HealthHint } from "./chat";
import { addDays, fmtShortDay, fmtTime, hm, toMin, fromMin, ymd } from "../lib/time";
import "./help.css";
import { CoverCard } from "./away";
import { BreakCoverCard } from "./breaks";
import { PlanBCard } from "./planB";
import { PickupCost } from "./careSupplies";
import { MyNextSteps } from "./visitNotes";
import { FamilyVisitChanges, MyChangeNotes } from "./changes";
import { FamilyCareCheckCard } from "./careCheck";
import { CallChecksToAnswer } from "./safeWord";
import { AskCircleTo, MyAskNote } from "./askCircle"; // Sprint 41, CC-149
import { MyJobRounds } from "./standingJobs"; // Sprint 46, CC-361
import { SayThanks } from "./sprint47"; // Sprint 47, CC-386
import { FitList } from "./s54Widgets"; // Sprint 54, CC-392
import { HeldVisitNotes, StartersCard } from "./s55Widgets"; // Sprint 55, CC-372, CC-523
import { CatchUpCard } from "./sprint48"; // Sprint 48, CC-418
import { OnCallTonight, TurnLine, TurnPicker, WhileThere } from "./s58Widgets"; // Sprint 58, CC-537, CC-543, CC-547
import { effectiveTurn, turnPeopleFor } from "../data/fairShare"; // Sprint 58, CC-547, CC-548
import { HomeScreenCard, QuickAdd, WaitingInfo, WaitingSheet, quickPeople } from "./s60Widgets"; // Sprint 60
import { backOnMyList, isOverdue, isWaiting, waitingHelp } from "../data/helpWaiting"; // Sprint 60, CC-559, CC-560
import { ReminderAsk, useNewItem } from "./s62Widgets"; // Sprint 62, CC-577
import { CareText, CopyItemLink } from "./s61Widgets"; // Sprint 61, CC-489, CC-563

const KIND_ICON: Record<HelpKind, typeof Car> = { ride: Car, groceries: ShoppingBasket, company: Coffee, visit: Home, phone: Smartphone, other: Sparkles };
const STATUS_LABEL: Record<HelpRequest["status"], string> = { open: "Open", claimed: "Taken", done: "Done", cancelled: "Cancelled" };

/**
 * CC-209, CC-210: the Help board. Guardian posts small asks for the people she picks; they claim and finish them.
 * The same board shows for Guardian, Family member, Caregiver and Elder, each seeing only what the sharing rules allow.
 */
export function HelpBoard() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const isGuardian = me === GUARDIAN;
  const isElder = me === ELDER;
  const canRespond = can(state, me, "respond", "help");
  const [compose, setCompose] = useState(false);
  const [cancel, setCancel] = useState<HelpRequest | null>(null);
  const [release, setRelease] = useState<HelpRequest | null>(null);
  const [waitOn, setWaitOn] = useState<HelpRequest | null>(null); // Sprint 60, CC-559
  const claiming = useRef<string | null>(null);
  const nav = useNavigate();
  // Sprint 59, CC-542: "I can help" on a ride in Week ahead opens the board at that ride, ready to claim.
  const [params] = useSearchParams();
  const shown = params.get("show");
  // Sprint 61, CC-564: "Open on the Help board" from a shared link marks that task the same way.
  const linked = params.get("link");

  useEffect(() => { actions.logView("the Help board"); }, [actions]);

  const board = helpBoard(state, me);
  // Sprint 60, CC-559, CC-560: a task waiting on someone leaves Open, until its check-back day puts it back on the
  // list of the person who set it.
  const open = board.filter((r) => r.status === "open" && (!isWaiting(r) || backOnMyList(state, me, r)));
  const waiting = waitingHelp(state, me);
  const taken = board.filter((r) => r.status === "claimed");
  const done = board.filter((r) => r.status === "done").sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? ""));
  const week = helpWeek(state, me);
  // Sprint 62, CC-577: "Want a reminder for this?" for a task just posted here.
  const fresh = useNewItem("help", (state.help ?? []).map((r) => r.id));
  const history = helpHistory(state, me);
  const paused = state.settings.sharingPaused && !isElder && !isGuardian;

  // CC-210: two people can tap "I'll do it" at once. Only the first claim wins; the other sees who has it.
  useEffect(() => {
    const id = claiming.current;
    if (!id) return;
    const r = state.help.find((x) => x.id === id);
    claiming.current = null;
    if (!r) return;
    if (r.status === "claimed" && r.claimedBy === me) toast("You have this. Guardian has been told.");
    else if (r.status === "claimed" && r.claimedBy) toast(`${nameOf(state, r.claimedBy)} already has this`);
  }, [state, me, toast]);

  const claim = (r: HelpRequest) => { claiming.current = r.id; actions.claimHelp(r.id, r.rev); };

  return (
    <div className="page narrow stack help-board" style={{ "--gap": "18px" } as CSSProperties}>
      {isElder && <button className="btn ghost" style={{ alignSelf: "flex-start", fontSize: "inherit", paddingLeft: 0 }} onClick={() => nav("/app/elder/privacy")}><ArrowLeft /> Privacy Center</button>}
      <div className="page-head">
        <div><p className="page-kicker">Elder's circle</p><h1>Help board</h1></div>
        {isGuardian && <button className="btn" onClick={() => setCompose(true)}><Plus size={18} /> New request</button>}
      </div>
      <ReminderAsk kind="help" itemId={fresh.itemId} onDone={fresh.done} />

      {/* CC-317: "Did you just call Elder?" comes first, because Elder is waiting on the answer. */}
      {state.persona === "family" && <CallChecksToAnswer />}
      {/* CC-418: what's new since Family member's last visit. */}
      {state.persona === "family" && <CatchUpCard persona="family" />}
      {/* Sprint 65: the morning, as Elder shares it (CC-592), and his own rest check (CC-593). */}
      {state.persona === "family" && <MorningCard to="/app/family/week-ahead" />}
      {state.persona === "family" && <RestCheckCard />}
      {/* Sprint 55: a held visit (CC-523) and things to talk about on a visit day (CC-372). */}
      {state.persona === "family" && <HeldVisitNotes />}
      {state.persona === "family" && <StartersCard />}
      {/* CC-218: Family member's next steps from visit notes sit at the top of his board. */}
      {state.persona === "family" && <CoverCard />}
      {state.persona === "family" && <BreakCoverCard />}
      {state.persona === "family" && <PlanBCard />}
      {state.persona === "family" && <MyNextSteps />}
      {/* Sprint 46, CC-361: standing-job rounds due for Family member, with a tick. */}
      {state.persona === "family" && <MyJobRounds />}
      {/* CC-257: after his own visit, Family member notes a change or Nothing new, if Elder lets him see change notes. */}
      {state.persona === "family" && <FamilyVisitChanges />}
      {/* CC-304: Guardian's 3-month check asks Family member three questions. */}
      {state.persona === "family" && <FamilyCareCheckCard />}
      {state.persona === "family" && <MyChangeNotes />}
      {/* Sprint 58, CC-537: who is on call tonight, on Family member's home. CC-543, CC-544: tasks for a visit I have. */}
      {state.persona === "family" && <OnCallTonight />}
      {!isElder && !paused && <WhileThere />}

      {paused ? (
        <section className="panel stack help-paused" style={{ "--gap": "8px" } as CSSProperties}>
          <PauseCircle size={28} color="var(--elder)" />
          <b>Elder has paused sharing</b>
          <p className="muted small">Help requests are hidden until she turns sharing back on. SOS and the emergency card still work.</p>
        </section>
      ) : (
        <>
          <div className="help-stats" role="list" aria-label="Requests">
            <span role="listitem"><b>{open.length}</b> Open</span>
            <span role="listitem"><b>{taken.length}</b> Taken</span>
            <span role="listitem"><b>{done.length}</b> Done</span>
          </div>

          <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="help-open">
            <h2 id="help-open" className="help-h">Open</h2>
            {open.length === 0 && <p className="muted small help-empty">Nothing open right now.</p>}
            {open.map((r) => r.breakWeekId ? (
              // CC-279: Guardian's own break. She keeps, moves or skips it on her Weekly break page.
              <HelpCard key={r.id} r={r}>
                <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
                  {canRespond && !isGuardian && <button className="btn" onClick={() => claim(r)}>I'll cover it</button>}
                  {isGuardian && <Link className="btn secondary" to="/app/guardian/breaks">Weekly break</Link>}
                </div>
              </HelpCard>
            ) : (
              <HelpCard key={r.id} r={r} shown={r.id === shown || r.id === linked} from={r.id === linked ? "link" : "week"}>
                {/* Sprint 60, CC-559: past its time and not waiting on anyone. CC-560: back today, from waiting. */}
                {isGuardian && isOverdue(state, r) && <p className="s60-tag warm" style={{ alignSelf: "flex-start" }}>Overdue</p>}
                <WaitingInfo r={r} />
                {r.remindedUnclaimed && isGuardian && <p className="small help-warn">No one has picked this up yet.</p>}
                {/* Sprint 41, CC-149: the caregiver who asked sees where her ask stands, never "I'll do it" on her own ask.
                    A shift goes only to someone who works shifts, so Guardian doesn't take one herself. */}
                <MyAskNote r={r} />
                {/* Sprint 54, CC-392: who is a good fit, first. Anyone can still take it. */}
                <FitList r={r} />
                <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
                  {canRespond && !isGuardian && r.by !== me && <button className="btn" onClick={() => claim(r)}>I'll do it</button>}
                  {isGuardian && !r.shiftId && <button className="btn" onClick={() => claim(r)}>I'll do it myself</button>}
                  {isGuardian && r.remindedUnclaimed && <button className="btn secondary" onClick={() => { actions.repostHelp(r.id); toast("Sent again to the same people"); }}>Post again</button>}
                  {isGuardian && !isWaiting(r) && <button className="btn secondary" onClick={() => setWaitOn(r)}>Waiting on</button>}
                  {isGuardian && <button className="btn plain" onClick={() => setCancel(r)}>Cancel request</button>}
                </div>
              </HelpCard>
            ))}
          </section>

          {/* Sprint 60, CC-559, CC-560: tasks waiting on someone, out of Open and off the overdue list. */}
          {waiting.length > 0 && (
            <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="help-waiting">
              <h2 id="help-waiting" className="help-h">Waiting on someone</h2>
              {waiting.map((r) => <HelpCard key={r.id} r={r}><WaitingInfo r={r} /></HelpCard>)}
            </section>
          )}

          <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="help-taken">
            <h2 id="help-taken" className="help-h">Taken</h2>
            {taken.length === 0 && <p className="muted small help-empty">No one has a request yet.</p>}
            {taken.map((r) => {
              const mine = r.claimedBy === me;
              return (
                <HelpCard key={r.id} r={r}>
                  <p className="help-has"><Avatar m={member(state, r.claimedBy!)} size={26} /> <b>{mine ? "You have this" : `${nameOf(state, r.claimedBy!)} has this`}</b></p>
                  {mine && askingDone(r, me) ? (
                    <div className="help-ask stack" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-label="Did this happen?">
                      <b>Did this happen?</b>
                      <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
                        <button className="btn" onClick={() => { actions.finishHelp(r.id); toast("Marked done"); }}>Yes</button>
                        <button className="btn secondary" onClick={() => actions.notYetHelp(r.id)}>Not yet</button>
                      </div>
                    </div>
                  ) : (
                    <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
                      {/* A break ends by itself at its end time (CC-280), so there's nothing to mark done. */}
                      {mine && !r.breakWeekId && <button className="btn" onClick={() => { actions.finishHelp(r.id); toast("Marked done. Thank you"); }}><Check size={18} /> Mark done</button>}
                      {mine && <button className="btn secondary" onClick={() => setRelease(r)}>Can't anymore</button>}
                      {isGuardian && !r.breakWeekId && <button className="btn plain" onClick={() => setCancel(r)}>Cancel request</button>}
                      {isGuardian && r.breakWeekId && <Link className="btn secondary" to="/app/guardian/breaks">Weekly break</Link>}
                    </div>
                  )}
                </HelpCard>
              );
            })}
          </section>

          <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="help-done">
            <h2 id="help-done" className="help-h">Done</h2>
            {done.length === 0 && <p className="muted small help-empty">Finished requests show here for 30 days.</p>}
            {done.length > 0 && (
              <div className="list">
                {done.map((r) => {
                  const v = helpView(state, me, r);
                  return (
                    <div key={r.id} className="list-row help-done-row" style={{ flexWrap: "wrap" }}>
                      <Check size={20} color="var(--green)" style={{ flex: "none" }} />
                      <span className="grow"><span className="list-title" style={{ display: "block" }}>{v.title}</span><span className="list-sub">Done by {nameOf(state, r.doneBy!)} · {fmtShortDay(r.closedAt!)} at {fmtTime(new Date(r.closedAt!))}</span></span>
                      {/* CC-323: what a care supplies pick-up cost, once, for Elder's and Guardian's eyes only. */}
                      {r.supplyId && <PickupCost r={r} />}
                      {/* CC-386: Elder or Guardian thanks whoever did it; others see only a Thanked mark. */}
                      <SayThanks kind="help" refId={r.id} />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Sprint 41, CC-149: Guardian picks who a caregiver's ask goes to. */}
          {isGuardian && <AskCircleTo />}

{isGuardian || isElder ? <WhoDidWhat /> : (
                    <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="help-week">
            <h2 id="help-week" className="help-h" style={{ margin: 0 }}>Who helped this week</h2>
            {week.length === 0 ? <p className="muted small">Nothing finished in the last 7 days.</p> : (
              <ul className="help-week">
                {week.map((w) => (
                  <li key={w.id}><Avatar m={member(state, w.id)} size={32} /><span><b>{w.name}</b><span className="muted small" style={{ display: "block" }}>{w.did.join(", ")}</span></span></li>
                ))}
              </ul>
            )}
            <p className="tiny">Names are in A to Z order. Nobody is ranked.</p>
          </section>
          )}

          {history.length > 0 && (
            <details className="panel help-history">
              <summary><History size={18} /> History <span className="tiny">Only {isElder ? "you and Guardian" : "you and Elder"} can see this</span></summary>
              <ul>
                {history.map((r) => (
                  <li key={r.id}>
                    <span className="row between"><b>{helpView(state, me, r).title}</b><span className={`badge ${r.status === "done" ? "green" : r.status === "cancelled" ? "" : "blue"}`}>{STATUS_LABEL[r.status]}</span></span>
                    <span className="tiny" style={{ display: "block" }}>{r.history.map((h) => `${h.change} by ${nameOf(state, h.by)}, ${fmtShortDay(h.at)} ${fmtTime(new Date(h.at))}`).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {/* Sprint 60, CC-570: Family member's home is the Help board; the card sits at its end. */}
      {state.persona === "family" && <HomeScreenCard />}
      {waitOn && <WaitingSheet r={waitOn} onClose={() => setWaitOn(null)} />}
      {compose && <NewHelp onClose={() => setCompose(false)} onPosted={() => { setCompose(false); toast("Request posted"); }} />}
      {cancel && (
        <Sheet title="Cancel this request?" onClose={() => setCancel(null)}>
          <div className="stack">
            <p>It leaves everyone's Help board.{cancel.claimedBy ? ` ${nameOf(state, cancel.claimedBy)} will be told.` : ""} It stays in the history you and Elder can see.</p>
            <button className="btn lg block danger" onClick={() => { actions.cancelHelp(cancel.id); setCancel(null); toast("Request cancelled"); }}>Cancel request</button>
            <button className="btn lg block plain" onClick={() => setCancel(null)}>Keep it</button>
          </div>
        </Sheet>
      )}
      {release && (
        <Sheet title="Can't do this anymore?" onClose={() => setRelease(null)}>
          <div className="stack">
            <p>It opens again for the circle, and Guardian is told.</p>
            <button className="btn lg block" onClick={() => { actions.releaseHelp(release.id); setRelease(null); toast("It's open again"); }}>Yes, open it again</button>
            <button className="btn lg block plain" onClick={() => setRelease(null)}>I can still do it</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function HelpCard({ r, children, shown = false, from = "week" }: { r: HelpRequest; children?: React.ReactNode; shown?: boolean; from?: "week" | "link" }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const v = helpView(state, me, r);
  const Icon = v.masked ? CalendarClock : KIND_ICON[r.kind];
  const audience = r.audience.map((id) => member(state, id)?.short ?? nameOf(state, id)).join(", ");
  // Sprint 59, CC-542: the ride picked on Week ahead comes into view, marked.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { if (shown) ref.current?.scrollIntoView?.({ block: "center" }); }, [shown]);
  return (
    <article ref={ref} className={`panel help-card stack${shown ? " s59-shown" : ""}`} style={{ "--gap": "10px" } as CSSProperties} aria-label={v.title}>
      {shown && <p className="s59-tag warm" style={{ alignSelf: "flex-start" }}>{from === "link" ? "From a shared link" : "From your week ahead"}</p>}
      <div className="row" style={{ alignItems: "flex-start" }}>
        <span className="help-icon"><Icon size={20} /></span>
        <div className="grow">
          <h3 className="help-title">{v.title}</h3>
          <p className="muted small">{v.when} · asked by {nameOf(state, r.by)}</p>
        </div>
      </div>
      {/* Sprint 61, CC-489: listed care words in the note can be tapped for a plain meaning; the words don't change. */}
      {v.note && <p className="help-note"><CareText text={v.note} /></p>}
      {v.place && <p className="small help-place"><MapPin size={15} /> {v.place}</p>}
      {r.appointmentId && !v.masked && (me === GUARDIAN || me === ELDER) && <p className="tiny"><EyeOff size={13} style={{ verticalAlign: "-2px" }} /> Shows as an appointment only. The doctor and the reason stay hidden from the circle.</p>}
      {me === GUARDIAN && <p className="tiny">Who can see it: {audience}, and Elder</p>}
      {/* Sprint 58, CC-547: who Guardian asked first, shown only to her and that person. */}
      <TurnLine turnOf={r.turnOf} />
      {children}
      {/* Sprint 61, CC-563: a link with only this task's id, for anyone in the circle who can see it. Elder's board stays simple. */}
      {state.persona !== "elder" && <CopyItemLink kind="task" id={r.id} />}
    </article>
  );
}

type Who = "all" | "family" | "pick";

/** CC-209: Guardian's new request. The note gets the same health-detail check as the family chat before it's posted. */
function NewHelp({ onClose, onPosted }: { onClose: () => void; onPosted: () => void }) {
  const { state, actions } = useStore();
  const now = clock(state);
  const people = helpCandidates(state);
  const upcoming = useMemo(() => state.appointments.filter((a) => (!a.elderPrivate || state.persona === "elder") && a.status === "scheduled" && a.date >= todayOf(state)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), [state]);
  const [kind, setKind] = useState<HelpKind>("ride");
  const [apptId, setApptId] = useState("");
  const [date, setDate] = useState(ymd(addDays(now, 1)));
  const [time, setTime] = useState(hm(now).slice(0, 2) + ":00");
  const [note, setNote] = useState("");
  const [who, setWho] = useState<Who>("all");
  const [picked, setPicked] = useState<string[]>(people.map((m) => m.id));
  const [hint, setHint] = useState<string[] | null>(null);
  // Sprint 58, CC-547, CC-548: whose turn, pre-picked from the suggestion; Guardian's own pick is what's saved.
  const [turn, setTurn] = useState<string | null | undefined>(undefined);
  // Sprint 60, CC-565: the task's own name, filled by Quick add or typed.
  const [title, setTitle] = useState("");

  const audience = who === "all" ? people.map((m) => m.id) : who === "family" ? people.filter((m) => m.role === "family").map((m) => m.id) : picked;
  const ok = audience.length > 0 && !!date && !!time && (kind !== "other" || note.trim().length > 0 || title.trim().length > 0);
  // Sprint 60, CC-565, CC-566: Quick add fills the form for a look before posting. People are this circle's, by role.
  const quick = quickPeople(state, turnPeopleFor(state, audience).map((m) => m.id));
  const fill = (p: { title: string; date?: string; time?: string; who?: string; kind?: HelpKind }) => {
    setTitle(p.title);
    if (p.kind && !apptId) setKind(p.kind);
    if (p.date) setDate(p.date);
    if (p.time) setTime(p.time);
    if (p.who) setTurn(p.who);
  };

  const pickAppt = (id: string) => {
    setApptId(id);
    const a = state.appointments.find((x) => x.id === id);
    if (a) { setDate(a.date); setTime(kind === "ride" ? fromMin(Math.max(0, toMin(a.time) - 30)) : a.time); }
  };
  const input = (): HelpInput => ({ kind, note: note.trim(), date, time, appointmentId: apptId || undefined, audience, ...(title.trim() ? { title: title.trim() } : {}) });
  const post = () => { actions.postHelpWithTurn(input(), effectiveTurn(state, audience, turn) ?? undefined); onPosted(); };
  const submit = () => {
    if (!ok) return;
    const spotted = phiHint(state, `${title} ${note}`);
    if (spotted.length) setHint(spotted);
    else post();
  };

  if (hint) {
    return (
      <HealthHint text={[title.trim(), note.trim()].filter(Boolean).join(". ")} spotted={hint} canNote={false} onNote={() => undefined} onSend={post} onEdit={() => setHint(null)}
        sendLabel="Post anyway" intro="Help requests go to the people you pick. Health details are safer on Elder's record, where her sharing choices decide who sees them."
        noNoteText="Edit the request to leave the health detail out, or post it anyway." />
    );
  }

  return (
    <Sheet title="New request" onClose={onClose}>
      <form className="stack" style={{ "--gap": "14px" } as CSSProperties} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <QuickAdd people={quick} today={todayOf(state)} onFill={fill} />
        <label className="field"><span>Title (optional)</span>
          <input className="input" type="text" maxLength={HELP_TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <fieldset className="help-kinds">
          <legend className="help-legend">What</legend>
          {HELP_KINDS.map((k) => {
            const I = KIND_ICON[k.key];
            return <label key={k.key} className={kind === k.key ? "on" : ""}><input type="radio" name="help-kind" checked={kind === k.key} onChange={() => setKind(k.key)} /><I size={16} aria-hidden="true" /> {k.label}</label>;
          })}
        </fieldset>
        <label className="field"><span>Tied to an appointment?</span>
          <select className="input" value={apptId} onChange={(e) => pickAppt(e.target.value)}>
            <option value="">No</option>
            {upcoming.map((a) => <option key={a.id} value={a.id}>{a.title}, {fmtShortDay(a.date)} {fmtTime(a.time)}</option>)}
          </select>
        </label>
        {apptId && <p className="tiny help-masked"><EyeOff size={14} style={{ verticalAlign: "-2px" }} /> Shows as an appointment only. The doctor and the reason stay hidden from the circle.</p>}
        <div className="grid-2">
          <label className="field"><span>Date</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label className="field"><span>Time</span><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></label>
        </div>
        <label className="field"><span>Note{kind === "other" ? "" : " (optional)"}</span>
          <textarea className="input" rows={2} maxLength={HELP_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Pick Mom up at 9 and bring her home after" />
        </label>
        <div className="field">
          <span className="label">Who can see it</span>
          <div className="help-who"><Segmented<Who> label="Who can see it" value={who} onChange={setWho} options={[{ value: "all", label: "Everyone in the circle" }, { value: "family", label: "Family only" }, { value: "pick", label: "Choose people" }]} /></div>
          {who === "pick" && (
            <div className="stack help-people" style={{ "--gap": "6px" } as CSSProperties}>
              {people.map((m) => (
                <label key={m.id} className="row"><input type="checkbox" checked={picked.includes(m.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.id] : picked.filter((x) => x !== m.id))} style={{ width: 20, height: 20 }} /> {m.name}</label>
              ))}
            </div>
          )}
          <p className="tiny">{audience.length ? `${audience.map((id) => member(state, id)?.short).join(", ")} will see it, and Elder.` : "Pick at least one person."}</p>
        </div>
        <TurnPicker audience={audience} pick={turn} onPick={setTurn} />
        <button className="btn lg block" disabled={!ok}><HandHeart size={20} /> Post</button>
        <p className="tiny center">Each person gets “New help request in Circle Care”. The lock screen never shows the details.</p>
      </form>
    </Sheet>
  );
}

/**
 * CC-212: Who did what this week, for Guardian and Elder. Everyone who helped, A to Z, with what they did and how
 * many. Nobody is ranked and nothing is counted as missed. Elder's version has a Thank button that sends a short
 * note in the family chat; someone who has left the circle still shows, without one.
 */
function WhoDidWhat() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const isElder = me === ELDER;
  const rows = whoDidWhat(state, me);
  const [thanked, setThanked] = useState<string[]>([]);
  return (
    <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="help-who-did">
      <h2 id="help-who-did" className="help-h" style={{ margin: 0 }}>{isElder ? "Who helped you this week" : "Who did what this week"}</h2>
      {rows.length === 0 ? <p className="muted small">Nothing in the last 7 days yet.</p> : (
        <ul className="help-week">
          {rows.map((w) => (
            <li key={w.id}>
              <Avatar m={member(state, w.id)} size={32} />
              <span className="grow"><b>{w.name}</b>{w.left && <span className="tiny"> · no longer in the circle</span>}<span className="muted small" style={{ display: "block" }}>{whoDidLine(w)}</span></span>
              {isElder && !w.left && (thanked.includes(w.id)
                ? <span className="small help-thanked"><Check size={16} /> Thanked</span>
                : <button className="btn secondary" aria-label={`Thank ${w.name}`} onClick={() => { actions.thank(w.id); setThanked([...thanked, w.id]); toast(`Your thank-you is in the family chat`); }}><Heart size={16} /> Thank</button>)}
            </li>
          ))}
        </ul>
      )}
      <p className="tiny">Help requests, care tasks and visits in the last 7 days. Names are in A to Z order. Nobody is ranked.</p>
    </section>
  );
}
