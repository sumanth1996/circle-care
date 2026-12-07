import type { State } from "./types";
import { pushAlert } from "./store";
import { can } from "./policy";
import { todayOf } from "./selectors";
import { ELDER } from "./demo";

// Sprint 41: practice spotting a scam (CC-135). Elder sees one made-up example at a time and says whether it looks safe
// or looks like a scam; each answer is followed by a kind two-sentence note on the clue. Her answers stay on the page
// and are never kept: only today's count is saved, for her own "You practiced 7 today". Practice never goes in the access
// log, never raises an alert, and needs no new permission (it uses Elder's own `tips`). The one thing she can send is
// "Elder practiced spotting scams today", to Guardian, when she taps "Tell Guardian I practiced".

export type PracticeKind = "text" | "call" | "email" | "door";

export interface PracticeExample {
  id: string;
  kind: PracticeKind;
  /** What she reads: the message, what the caller says, or what happens at the door. */
  text: string;
  scam: boolean;
  /** The CC-134 tip it comes from, for the scams. */
  tipId?: string;
  /** Two short, kind sentences on the clue. */
  clue: string;
}

export const PRACTICE_KIND_LABEL: Record<PracticeKind, string> = {
  text: "A text message",
  call: "A phone call",
  email: "An email",
  door: "Someone at the door",
};

/**
 * Ten made-up examples: six scams drawn from the weekly tips (src/data/scamTips.ts) and four that are safe. Every name
 * is invented; there are no real companies, banks, carriers, agencies, people, phone numbers or web addresses, and
 * money appears only as the clue in a scam.
 */
export const PRACTICE_EXAMPLES: PracticeExample[] = [
  {
    id: "px-code", kind: "call", scam: true, tipId: "tip-01",
    text: "\"Hello, this is the fraud team at your bank. We just texted you a 6-digit code. Please read it to me so we can stop a strange charge.\"",
    clue: "A real bank never asks you to read out a code it sent you. Hang up and call the number on the back of your card.",
  },
  {
    id: "px-cards", kind: "call", scam: true, tipId: "tip-02",
    text: "\"This is the county court office. You missed jury duty, and the fine must be paid today with store gift cards. Read me the numbers on the back.\"",
    clue: "No court or office ever takes gift cards. Being asked to read out gift card numbers is the clue.",
  },
  {
    id: "px-rush", kind: "text", scam: true, tipId: "tip-03",
    text: "\"Your power will be cut off at 3 PM today. Tap this link and pay now to keep it on.\"",
    clue: "Rushing you and a link you weren't expecting are the clues. A real company writes first and gives you time to call them.",
  },
  {
    id: "px-grandchild", kind: "call", scam: true, tipId: "tip-04",
    text: "\"Hi, it's your grandchild. I'm in trouble and I need money for bail right away. Please don't tell anyone.\"",
    clue: "Asking for money and asking you to keep it a secret are the clues. Hang up and call your family on the number you already have.",
  },
  {
    id: "px-prize", kind: "email", scam: true, tipId: "tip-06",
    text: "\"Congratulations! You won the Grand Sun Sweepstakes. Send a small delivery fee today and your prize is on its way.\"",
    clue: "You can't win a contest you never entered. A prize that needs a fee first isn't a prize.",
  },
  {
    id: "px-door", kind: "door", scam: true, tipId: "tip-08",
    text: "Someone in a work vest knocks. They say they must check your pipes right now. They have no appointment and ask to come inside.",
    clue: "A real worker has an appointment and a badge, and is happy to wait outside. Keep the door closed and call the company yourself.",
  },
  {
    id: "px-library", kind: "text", scam: false,
    text: "\"Maple Street Library: the book you asked for is ready at the front desk. No need to reply.\"",
    clue: "It asks for nothing: no link, no code and no reply. It's just news you were expecting, and you can check it at the desk.",
  },
  {
    id: "px-guardian", kind: "call", scam: false,
    text: "A message from Guardian: \"Hi, it's me. I'll come by on Saturday for lunch. Call me back on my usual number when you can.\"",
    clue: "It's someone you know, asking only for a call back. Calling back on the number you already have is always a safe way to check.",
  },
  {
    id: "px-center", kind: "email", scam: false,
    text: "\"From your community center: chair exercise class moves to 10 AM next Thursday. See you there.\"",
    clue: "It asks you to tap nothing and to send nothing. It's a simple update you can check with the center if you like.",
  },
  {
    id: "px-parcel", kind: "door", scam: false,
    text: "A driver leaves the box you ordered on your step. They knock to let you know and walk back to the van.",
    clue: "They don't ask to come in or for anything from you. Someone who leaves without asking you for anything isn't the worry.",
  },
];

/** The examples in a new order, for each practice. */
export function practiceSet(rand: () => number = Math.random): PracticeExample[] {
  const list = [...PRACTICE_EXAMPLES];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** The short line above the clue. Kind either way: it says what the example is, never that she was off. */
export function practiceVerdict(example: PracticeExample, saidScam: boolean) {
  if (example.scam) return saidScam ? "Well spotted. This one is a scam." : "Good to look closely. This one is a scam.";
  return saidScam ? "Being careful is always fine. This one is safe." : "Well spotted. This one is safe.";
}

/** Today's count. 0 on a new day. */
export function practicedToday(s: State) {
  const p = s.scamPractice;
  return p && p.date === todayOf(s) ? p.count : 0;
}

/** "You practiced 7 today". */
export const practicedLine = (n: number) => `You practiced ${n} today`;

/** Whether Elder has already let Guardian know today. */
export const toldGuardianToday = (s: State) => s.scamPractice?.toldOn === todayOf(s);

/**
 * Elder answered one example: today's count goes up by one. Which example and what she said are not kept. Nothing is
 * logged and nobody is told; anyone but Elder changes nothing.
 */
export function practiceOne(s: State, by: string) {
  if (by !== ELDER || !can(s, by, "write", "tips")) return false;
  const today = todayOf(s);
  const count = practicedToday(s) + 1;
  s.scamPractice = { ...s.scamPractice, date: today, count };
  if (s.scamPractice.toldOn && s.scamPractice.toldOn !== today) delete s.scamPractice.toldOn;
  return true;
}

/** The only thing practice ever sends, to Guardian. No examples, answers or counts. */
export const PRACTICE_NOTE = "Elder practiced spotting scams today";

/**
 * "Tell Guardian I practiced": once a day, after at least one example, Guardian gets one calm in-app update. It is an
 * ordinary info update, so it waits for her quiet hours.
 */
export function tellGuardianPracticed(s: State, by: string) {
  if (by !== ELDER || !can(s, by, "write", "tips") || practicedToday(s) < 1 || toldGuardianToday(s)) return false;
  const today = todayOf(s);
  pushAlert(s, { key: `scam-practice-${today}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: PRACTICE_NOTE });
  s.scamPractice = { date: today, count: practicedToday(s), toldOn: today };
  return true;
}
