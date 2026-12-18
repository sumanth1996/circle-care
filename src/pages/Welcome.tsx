import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Sheet, useToast } from "../components/ui";
import { Logo } from "../components/Logo";
import type { Persona } from "../data/types";
import { useStore } from "../data/store";
import { useAccount } from "../data/account";
import { DemoStartView } from "../components/demoTour/DemoStartView";
import { useTourDriver } from "../components/demoTour/DemoTour";
import { setTourProgress, useTourProgress } from "../components/demoTour/progress";
import { IDLE } from "../components/demoTour/model";
import { RoleTour } from "../components/demoTour/RoleTour"; // Sprint 47, CC-404
import { api, ApiError } from "../lib/api"; // Sprint 47, CC-380
import { isDemoRole } from "../data/forMe"; // Sprint 57, CC-534
import "./welcome.css";

/**
 * /app, where Try the demo leads. CC-333 (Sprint 42): the demo start page. A five-step ring and the guided demo's
 * steps, the button that starts it, and the four people to explore as on your own (CC-307: role names only).
 * People with a Circle Care account sign in or open their account from here too.
 */
export default function Welcome() {
  const { state } = useStore();
  const nav = useNavigate();
  const [signup, setSignup] = useState(false);
  const { me, available } = useAccount();
  const progress = useTourProgress();
  const drive = useTourDriver();
  const toast = useToast();
  // Sprint 57, CC-534: "Is this for me?" on the homepage lands here with ?role=, and the role tour opens on that role.
  const [params] = useSearchParams();
  const asked = params.get("role");
  const matched = isDemoRole(asked) ? asked : undefined;
  const [roleTour, setRoleTour] = useState(!!matched);
  /**
   * CC-380: Start over asks the server first. Outside the demo it says no and nothing resets. A static copy with no
   * server (or no connection) is always the demo, so it goes ahead; either way only this browser's copy resets.
   */
  const startOver = async () => {
    try { await api("/api/demo/reset", { method: "POST" }); }
    catch (e) { if (e instanceof ApiError && e.status === 403) { toast(e.message); return; } }
    drive.start();
  };
  const go = (p: Persona) => nav(state.signedIn[p] ? `/app/${p}` : `/app/sign-in/${p}`);
  /** AC4: exploring as one person ends a guided demo that's under way, so its coach doesn't follow them. */
  const pick = (p: Persona) => {
    if (progress.active) setTourProgress(IDLE);
    go(p);
  };

  return (
    <main className="welcome">
      <Link to="/" className="welcome-back"><ArrowLeft size={18} /> Circle Care website</Link>
      <Logo size={56} />
      <DemoStartView progress={progress} onStart={startOver} onContinue={() => drive.goTo(progress.step)} onPick={pick} onRoleTour={() => setRoleTour(true)} />
      {roleTour && <RoleTour onClose={() => setRoleTour(false)} startAt={matched} onExplore={matched ? (p) => { setRoleTour(false); pick(p); } : undefined} />}
      <div className="welcome-foot">
        {available && (
          <div className="welcome-account">
            {me ? <Link to="/app/account" className="btn plain">Go to my account</Link> : <><p className="small muted">Your own Circle Care account:</p><Link to="/app/login" className="btn plain">Sign in</Link><Link to="/app/join" className="btn plain">Create an account</Link></>}
          </div>
        )}
        <p className="fine-print welcome-demo-note"><ShieldCheck size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Fictional demo data, stored only in this browser.</p>
        <button className="link" onClick={() => setSignup(true)}>Start a new care circle</button>
      </div>
      {signup && <SignUp onClose={() => setSignup(false)} />}
    </main>
  );
}

function strength(pw: string) {
  let s = 0;
  if (pw.length >= 10) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

/** CC-11 sign up · CC-15 create a care circle. Demo only: nothing is sent. */
function SignUp({ onClose }: { onClose: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ name: "", contact: "", pw: "", agree: false, code: "", elder: "", role: "guardian" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });
  const s = strength(form.pw);
  const weak = form.pw.length > 0 && s < 3;

  return (
    <Sheet title={["Create your account", "Verify it's you", "Create a care circle"][step]} onClose={onClose}>
      {step === 0 && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); setStep(1); }}>
          <div className="field"><label htmlFor="su-name">Your name</label><input id="su-name" className="input" required value={form.name} onChange={set("name")} autoComplete="name" /></div>
          <div className="field"><label htmlFor="su-contact">Email or mobile number</label><input id="su-contact" className="input" required value={form.contact} onChange={set("contact")} autoComplete="email" /></div>
          <div className="field">
            <label htmlFor="su-pw">Password</label>
            <input id="su-pw" className="input" type="password" required value={form.pw} onChange={set("pw")} autoComplete="new-password" aria-describedby="pw-hint" />
            <div className="pw-meter" aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i} className={i < s ? `on s${s}` : ""} />)}</div>
            <span id="pw-hint" className="hint" style={weak ? { color: "var(--warn-ink-2)" } : undefined}>
              {weak ? "Add more: use 10+ characters with upper and lower case, a number and a symbol." : "Use 10 or more characters with a mix of letters, numbers and symbols."}
            </span>
          </div>
          <label className="row" style={{ alignItems: "flex-start" }}>
            <input type="checkbox" required checked={form.agree} onChange={set("agree")} style={{ width: 22, height: 22, marginTop: 2 }} />
            <span className="small">I've read the <b>privacy notice</b>: Circle Care only shares information with people the elder approves, and every access is logged.</span>
          </label>
          <button className="btn lg block" disabled={!form.agree || s < 3}>Continue</button>
        </form>
      )}
      {step === 1 && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); setStep(2); }}>
          <p className="muted">We sent a 6-digit code to <b>{form.contact || "you"}</b>.</p>
          <input className="input otp" inputMode="numeric" maxLength={6} pattern="\d{6}" required value={form.code} onChange={set("code")} aria-label="6-digit code" autoComplete="one-time-code" />
          <p className="hint">Demo code: <button type="button" className="link" onClick={() => setForm({ ...form, code: "482913" })}>482913</button></p>
          <button className="btn lg block" disabled={form.code.length !== 6}>Verify</button>
        </form>
      )}
      {step === 2 && (
        <form className="stack" onSubmit={(e) => {
          e.preventDefault();
          actions.signIn("guardian");
          toast(`${form.elder || "Your"}'s circle is ready`);
          onClose();
          nav("/app/guardian/circle");
        }}>
          <p className="muted">A care circle is built around one person. They'll be asked to confirm the circle and everyone in it.</p>
          <div className="field"><label htmlFor="su-elder">Who is this circle for?</label><input id="su-elder" className="input" required placeholder="e.g. Elder" value={form.elder} onChange={set("elder")} /></div>
          <div className="field">
            <label htmlFor="su-role">Your role</label>
            <select id="su-role" className="input" value={form.role} onChange={set("role")}>
              <option value="guardian">Legal guardian or power of attorney</option>
              <option value="family">Family caregiver</option>
              <option value="elder">It's for me</option>
            </select>
          </div>
          <p className="hint">For this demo, we'll open Guardian's example circle so you can explore with real-looking data.</p>
          <button className="btn lg block">Create circle</button>
        </form>
      )}
    </Sheet>
  );
}
