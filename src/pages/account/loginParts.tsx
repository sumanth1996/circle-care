// CC-337 (Sprint 42): sign in on a phone. A password field with a Show button inside it, a message under each
// empty field, and a "Just looking?" card that opens the demo for people who don't have an account.

import { useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { describedBy, type Errors } from "./parts";
import "./sprint42-login.css";

/** What each empty field says when Sign in is pressed (AC3). */
export const MISSING = { email: "Enter your email", password: "Enter your password" } as const;

/** The message for each field that's empty, or undefined for a field that's filled in. */
export function missingFields(f: { email: string; password: string }): Errors {
  return { email: f.email.trim() ? undefined : MISSING.email, password: f.password ? undefined : MISSING.password };
}

type PasswordInputProps = {
  id: string;
  name: string;
  value: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  autoComplete?: string;
};

/**
 * A password field with a Show button inside it (AC1). Pressed, the password shows and the button reads Hide.
 * The button's name comes from its own words ("Show password", "Hide password"), never from aria-label or a
 * label, so the field stays the only thing labelled Password; a polite status line says the password is shown
 * or hidden, for screen readers.
 */
export function PasswordInput({ id, name, value, onChange, error, autoComplete = "current-password" }: PasswordInputProps) {
  const [shown, setShown] = useState(false);
  const [status, setStatus] = useState("");
  const toggle = () => {
    setShown(!shown);
    setStatus(shown ? "Your password is hidden." : "Your password is shown.");
  };
  return (
    <div className="pw-wrap">
      <input id={id} name={name} className="input" type={shown ? "text" : "password"} autoComplete={autoComplete}
        autoCapitalize="none" autoCorrect="off" spellCheck={false}
        value={value} onChange={onChange} aria-invalid={!!error} aria-describedby={describedBy(id, error)} />
      <button type="button" className="pw-toggle" aria-controls={id} onClick={toggle}>
        {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        <span>{shown ? "Hide" : "Show"}</span><span className="sr-only"> password</span>
      </button>
      <span className="sr-only" role="status">{status}</span>
    </div>
  );
}

/** AC2: under the sign-in form, for people who only want to look around. */
export function JustLookingCard() {
  return (
    <section className="li-demo" aria-labelledby="li-demo-title">
      <h2 id="li-demo-title" className="li-demo-title">Just looking?</h2>
      <p className="li-demo-text">Walk through a full day of care with fictional people. No account needed, and nothing leaves the demo.</p>
      <Link to="/app" className="btn lg block li-demo-go">Try the demo</Link>
    </section>
  );
}
