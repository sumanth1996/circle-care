// Sprint 30: Easier for Elder. CC-274: every change Elder makes is confirmed in a way she can hear or clearly see.
// A confirmation is short ("Saved", "Sent to Guardian"). It shows large on screen for 4 seconds, and with Read aloud
// on it's spoken too. A failure says what went wrong and then what to do, in that order, and is spoken the same way.

/** How long a confirmation or a problem stays on Elder's screen. */
export const SAY_MS = 4000;

export interface ElderProblem {
  /** What went wrong, in plain words: "That didn't save." */
  what: string;
  /** What to do now: "Tap Save again, or ask Guardian for help." */
  todo: string;
}

/** End a sentence with a full stop if it has none. */
const sentence = (t: string) => { const x = t.trim(); return /[.!?]$/.test(x) ? x : `${x}.`; };

/** The words Elder hears and sees for a problem: what went wrong, then what to do. */
export const problemLine = (p: ElderProblem) => `${sentence(p.what)} ${sentence(p.todo)}`;

/** What is read aloud for a confirmation. The words are the ones on screen, so nothing is heard that isn't shown. */
export const confirmLine = (text: string) => sentence(text);
