// Sprint 57, CC-534 and CC-535: "Is this for me?" and "A week in this circle" on the homepage. Plain data and one pure
// function, so the unit tests can read them. Answers live only on the page while it's open: nothing is stored or sent.

export type DemoRole = "elder" | "guardian" | "caregiver" | "family";

export interface ForMeQuestion {
  id: string;
  text: string;
  answers: { label: string; score: Partial<Record<DemoRole, number>> }[];
}

export const FOR_ME_BUTTON = "Is this for me?";
export const SKIP_TO_DEMO = "Skip to the demo";

export const FOR_ME: ForMeQuestion[] = [
  {
    id: "who",
    text: "Who is the care for?",
    answers: [
      { label: "For me", score: { elder: 3 } },
      { label: "For my parent or a relative", score: { guardian: 2, family: 2 } },
      { label: "For someone I'm paid to help", score: { caregiver: 3 } },
    ],
  },
  {
    id: "part",
    text: "What's your part in it?",
    answers: [
      { label: "I make most of the decisions", score: { guardian: 2, elder: 1 } },
      { label: "I help when I can", score: { family: 2 } },
      { label: "I visit on a schedule", score: { caregiver: 2 } },
    ],
  },
  {
    id: "help",
    text: "What would help most?",
    answers: [
      { label: "Staying in charge of my own care", score: { elder: 2 } },
      { label: "Keeping everyone in step", score: { guardian: 2 } },
      { label: "Knowing how I can help today", score: { family: 1, caregiver: 1 } },
    ],
  },
];

const ORDER: DemoRole[] = ["elder", "guardian", "family", "caregiver"];

/** The role whose demo fits these answers (indexes into each question's answers). Ties go to the first answer's role. */
export function matchRole(picks: number[]): DemoRole {
  const total: Record<DemoRole, number> = { elder: 0, guardian: 0, caregiver: 0, family: 0 };
  picks.forEach((a, q) => {
    const sc = FOR_ME[q]?.answers[a]?.score ?? {};
    for (const r of ORDER) total[r] += sc[r] ?? 0;
  });
  const first = FOR_ME[0].answers[picks[0]]?.score ?? {};
  return [...ORDER].sort((a, b) => total[b] - total[a] || (first[b] ?? 0) - (first[a] ?? 0) || ORDER.indexOf(a) - ORDER.indexOf(b))[0];
}

export const ROLE_LABEL: Record<DemoRole, string> = { elder: "Elder", guardian: "Guardian", caregiver: "Caregiver", family: "Family member" };

/** Where the demo opens in a role: the start page, with that role's guided card open. */
export const demoLink = (r: DemoRole) => `/app?role=${r}`;

export const isDemoRole = (r: string | null): r is DemoRole => r === "elder" || r === "guardian" || r === "caregiver" || r === "family";

/** CC-535: three short weeks, one per role. Role names only: no real people, quotes or ratings. */
export const WEEK_STORIES: { role: DemoRole; title: string; days: { day: string; text: string }[] }[] = [
  {
    role: "elder",
    title: "Elder's week",
    days: [
      { day: "Monday", text: "Elder taps I'm OK after breakfast. Nobody needs to call to check." },
      { day: "Wednesday", text: "She hides a doctor's note from the family view, so only Guardian sees it." },
      { day: "Saturday", text: "She keeps Saturday as a quiet day, and visits move to Sunday." },
    ],
  },
  {
    role: "guardian",
    title: "Guardian's week",
    days: [
      { day: "Monday", text: "Guardian reads the evening recap in one minute and puts her phone down." },
      { day: "Thursday", text: "A refill runs low, so she asks the circle and Family member picks it up." },
      { day: "Friday", text: "She adds two questions for next week's doctor visit." },
    ],
  },
  {
    role: "caregiver",
    title: "Caregiver's week",
    days: [
      { day: "Tuesday", text: "Caregiver checks in and sees only today's plan for her shift." },
      { day: "Wednesday", text: "She marks the lunch dose given, and the circle sees it straight away." },
      { day: "Friday", text: "She ends her shift with a short hand-off for the next visit." },
    ],
  },
];

export const DEMO_LABEL = "Dummy profile demo";
