import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { ToastCtx, useSpeech } from "./ui";
import { SAY_MS, confirmLine, problemLine, type ElderProblem } from "../lib/elderSay";

// Sprint 30: Easier for Elder. CC-274: on Elder's screens every toast becomes a large confirmation that stays for
// 4 seconds and, with Read aloud on, is spoken. A problem is shown and heard as what went wrong and what to do.
// It lets taps through (pointer-events: none), so it never covers a button Elder wants next.

type Said = { kind: "ok" | "problem"; text: string; n: number };
const ProblemCtx = createContext<((p: ElderProblem) => void) | null>(null);

/** Wraps Elder's screens. Every useToast() inside it confirms in large type, and speaks with Read aloud on. */
export function ElderSayProvider({ readAloud, children }: { readAloud: boolean; children: ReactNode }) {
  const [said, setSaid] = useState<Said | null>(null);
  const { speak, supported } = useSpeech();
  const show = useCallback((kind: Said["kind"], text: string) => {
    setSaid({ kind, text, n: Date.now() });
    if (readAloud && supported) speak(text);
  }, [readAloud, supported, speak]);
  const ok = useCallback((msg: string) => show("ok", confirmLine(msg)), [show]);
  const problem = useCallback((p: ElderProblem) => show("problem", problemLine(p)), [show]);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), SAY_MS);
    return () => clearTimeout(t);
  }, [said]);
  return (
    <ToastCtx.Provider value={ok}>
      <ProblemCtx.Provider value={problem}>
        {children}
        <div className="elder-say-wrap">
          {said && (
            <div key={said.n} className={`elder-say ${said.kind}`} role={said.kind === "problem" ? "alert" : "status"} data-said={said.kind}>
              {said.kind === "problem" ? <AlertTriangle size={30} aria-hidden="true" /> : <Check size={30} aria-hidden="true" />}
              <span>{said.text}</span>
            </div>
          )}
        </div>
      </ProblemCtx.Provider>
    </ToastCtx.Provider>
  );
}

/** CC-274: tell Elder something went wrong and what to do. Outside Elder's screens it falls back to a toast. */
export function useElderProblem() {
  const fromProvider = useContext(ProblemCtx);
  const toast = useContext(ToastCtx);
  return fromProvider ?? ((p: ElderProblem) => toast(problemLine(p)));
}
