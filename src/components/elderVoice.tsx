import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Mic } from "lucide-react";
import { useStore } from "../data/store";
import type { Member } from "../data/types";
import { CALL_COUNTDOWN_S, callCountdown, commandOf, listenOnce, speakShows, voiceMaybe, voiceSupport } from "../lib/voice";
import { DIDNT_CATCH, callList, callNames, telOf } from "../data/elderCalls";
import { ClosingRing } from "./ring";
import { Avatar, useSpeech, useToast } from "./ui";
import "./sprint41.css";

// Sprint 41: call or confirm by voice (CC-137). Elder's home shows a Speak button only when this browser can recognise
// speech on the device itself; where recognition would send her voice to the internet there is no button at all. She
// says "Call" and a name from her call screen, or "Help". A call counts down for 3 seconds with a large Stop button,
// and she can also say "Stop". "Help" opens the SOS screen, where nothing is sent until she confirms. Anything else
// opens her call screen so she can tap. No audio or transcript is kept, and nothing she says reaches the store.

/** Opens the phone link, as a tap on it would. */
function openTel(href: string) {
  const a = document.createElement("a");
  a.href = href;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** CC-137: the Speak button on Elder's home, and the call it starts. Nothing at all where voice isn't on-device. */
export function ElderSpeak() {
  const { state } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const { speak } = useSpeech();
  const [ready, setReady] = useState(false);
  const [listening, setListening] = useState(false);
  const [trouble, setTrouble] = useState(false);
  const [calling, setCalling] = useState<Member | null>(null);
  const ear = useRef<{ stop: () => void; cancelled: boolean } | null>(null);
  const people = useRef<Member[]>([]);
  people.current = callList(state);

  // AC5: ask the browser once, when her home opens. Only "on-device" shows the button.
  useEffect(() => {
    let live = true;
    if (voiceMaybe()) void voiceSupport().then((v) => { if (live) setReady(speakShows(v)); });
    return () => { live = false; if (ear.current) { ear.current.cancelled = true; ear.current.stop(); } };
  }, []);

  const listen = () => {
    setTrouble(false);
    setListening(true);
    const heard = listenOnce();
    const mine = { stop: heard.stop, cancelled: false };
    ear.current = mine;
    heard.result.then(
      (said) => {
        if (mine.cancelled) return;
        ear.current = null;
        setListening(false);
        const cmd = commandOf(said, people.current.map(callNames));
        if (cmd.kind === "call") {
          const m = people.current.find((p) => p.id === cmd.id);
          if (m) { setCalling(m); return; }
        }
        // AC3: SOS opens; nothing is sent until she confirms there.
        if (cmd.kind === "help") { nav("/app/elder/sos"); return; }
        if (cmd.kind === "stop") return;
        // AC4: no match. Her call screen opens so she can tap.
        speak(DIDNT_CATCH);
        nav("/app/elder/call?heard=unknown");
      },
      () => {
        if (mine.cancelled) return;
        ear.current = null;
        setListening(false);
        setTrouble(true);
      },
    );
  };

  const stopListening = () => {
    if (ear.current) { ear.current.cancelled = true; ear.current.stop(); ear.current = null; }
    setListening(false);
  };

  return (
    <>
      {ready && !listening && (
        <div className="vc-speak-wrap">
          <button type="button" className="vc-speak" aria-label="Speak. Say “Call” and a name, or “Help”" onClick={listen}>
            <span className="vc-mic" aria-hidden="true"><Mic size={30} /></span>
            <span className="vc-speak-txt">
              <span className="k">Speak</span>{" "}
              <span id="vc-speak-hint" className="v">Say “Call” and a name, or “Help”</span>
            </span>
          </button>
          {trouble && <p className="vc-note" role="status">I couldn't hear you. Tap Speak to try again, or tap Call my person.</p>}
        </div>
      )}
      {ready && listening && (
        <section className="vc-listen" aria-label="Listening">
          <span className="vc-mic on" aria-hidden="true"><Mic size={30} /></span>
          <p className="vc-listen-k" role="status">Listening…</p>
          <p className="vc-listen-v">Say “Call Guardian”, or “Help”.</p>
          <button type="button" className="vc-quiet" onClick={stopListening}>Stop listening</button>
        </section>
      )}
      {calling && (
        <CallingNow
          m={calling}
          speak={speak}
          onEnd={(how) => {
            setCalling(null);
            if (how === "stopped") toast("Call stopped");
          }}
        />
      )}
    </>
  );
}

/**
 * CC-137 AC2: "Calling Family member", seen and heard, then the phone link opens after 3 seconds unless she taps Stop
 * or says "Stop".
 */
function CallingNow({ m, speak, onEnd }: { m: Member; speak: (t: string) => void; onEnd: (how: "called" | "stopped") => void }) {
  const [left, setLeft] = useState(CALL_COUNTDOWN_S);
  const stopRef = useRef<() => void>(() => undefined);
  const stopBtn = useRef<HTMLButtonElement>(null);
  const done = useRef(onEnd);
  done.current = onEnd;

  useEffect(() => {
    speak(`Calling ${m.short}`);
    stopBtn.current?.focus();
    const c = callCountdown({
      listen: true,
      onTick: setLeft,
      onCall: () => { openTel(telOf(m)); done.current("called"); },
      onStop: () => done.current("stopped"),
    });
    stopRef.current = c.stop;
    return () => c.cancel();
  }, [m, speak]);

  // The Stop button is the only control, so focus stays on it; Escape stops too.
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); stopRef.current(); }
    if (e.key === "Tab") { e.preventDefault(); stopBtn.current?.focus(); }
  };

  return (
    <div className="vc-backdrop">
      <div className="vc-calling" role="alertdialog" aria-modal="true" aria-labelledby="vc-calling-h" aria-describedby="vc-calling-n" onKeyDown={keys}>
        <Avatar m={m} size={112} />
        <h2 id="vc-calling-h" className="vc-calling-h">Calling {m.short}</h2>
        <ClosingRing className="vc-ring" size={132} stroke={12} total={CALL_COUNTDOWN_S} done={left} colors={["#2BB59A"]} label={`Calling in ${left} ${left === 1 ? "second" : "seconds"}`}>
          <span className="vc-count" aria-hidden="true">{left}</span>
        </ClosingRing>
        <p id="vc-calling-n" className="vc-calling-n" aria-live="polite">Say “Stop” or tap Stop if you don't want to call.</p>
        <button ref={stopBtn} type="button" className="vc-stop" onClick={() => stopRef.current()}>Stop</button>
      </div>
    </div>
  );
}
