// Sprint 30: Easier for Elder. CC-277: a test of six everyday tasks done without help, run on synthetic dummy elders.
//
// No real person takes part. Each "participant" is a made-up profile labelled SYNTHETIC, and each attempt is drawn
// from a simple model with a fixed seed, so the same results come out every time. The model's numbers are guesses:
// the results show what the model assumes, not what elders would do. What this round really checks is the plan:
// the six tasks, the recording sheet (success, errors, time) and the tap paths, which the browser test walks in the
// real app. A real round replaces every row here.

export type TaskId = "dose" | "help" | "message" | "coming" | "tile" | "undo";

export interface Task {
  id: TaskId;
  /** The task as it's read to the participant. */
  name: string;
  /** The taps from Elder's home, in the real app. The browser test walks this path and counts the taps. */
  path: string[];
  /** Whether it starts from a big tile on the home (easy to find) or from a smaller link lower down. */
  start: "tile" | "link" | "banner" | "home";
  /** The task needs some reading. */
  reading: boolean;
}

/** CC-277 criterion 1: the six tasks. Paths are what Elder taps, in order, starting on her home. */
export const TASKS: Task[] = [
  { id: "dose", name: "Take a dose", path: ["My medicines tile", "I took it"], start: "tile", reading: false },
  { id: "help", name: "Ask for help", path: ["I could use a hand", "Groceries", "Send"], start: "tile", reading: false },
  { id: "message", name: "Read a message", path: ["Open chat"], start: "tile", reading: true },
  { id: "coming", name: "See who's coming", path: [], start: "home", reading: true },
  { id: "tile", name: "Change a tile", path: ["My home", "Call my person switch"], start: "link", reading: false },
  { id: "undo", name: "Undo", path: ["Undo"], start: "banner", reading: false },
];

export const taps = (t: Task) => t.path.length;

export interface Participant {
  id: string;
  /** Always true. Every participant is a synthetic dummy elder, never a real person. */
  synthetic: true;
  ageBand: "70-79" | "80-89" | "90+";
  lowVision: boolean;
  techComfort: "low" | "medium" | "high";
  tremor: boolean;
  readingHelp: boolean;
}

/** Eight synthetic dummy elders, SYN-E01 to SYN-E08, mixed like the screener's quota (CC-1). */
export const PARTICIPANTS: Participant[] = [
  { id: "SYN-E01", synthetic: true, ageBand: "70-79", lowVision: false, techComfort: "high", tremor: false, readingHelp: false },
  { id: "SYN-E02", synthetic: true, ageBand: "70-79", lowVision: true, techComfort: "medium", tremor: false, readingHelp: false },
  { id: "SYN-E03", synthetic: true, ageBand: "80-89", lowVision: false, techComfort: "low", tremor: true, readingHelp: false },
  { id: "SYN-E04", synthetic: true, ageBand: "80-89", lowVision: true, techComfort: "low", tremor: false, readingHelp: true },
  { id: "SYN-E05", synthetic: true, ageBand: "80-89", lowVision: false, techComfort: "medium", tremor: false, readingHelp: false },
  { id: "SYN-E06", synthetic: true, ageBand: "90+", lowVision: true, techComfort: "low", tremor: true, readingHelp: true },
  { id: "SYN-E07", synthetic: true, ageBand: "70-79", lowVision: false, techComfort: "medium", tremor: false, readingHelp: false },
  { id: "SYN-E08", synthetic: true, ageBand: "90+", lowVision: false, techComfort: "high", tremor: false, readingHelp: true },
];

/** The seed for the round. Change it and every number changes; keep it and they never do. */
export const SEED = 30;

/** The comparison point from CC-277's refinement notes: about 75% of tasks done without help. Not re-checked here. */
export const BENCHMARK = 0.75;

/** The model's guesses, all in one place so the results page can show them. */
export const MODEL = {
  base: 0.97,
  perTap: 0.035,
  start: { tile: 0, home: 0, banner: 0.03, link: 0.08 } as Record<Task["start"], number>,
  lowVision: 0.04,
  lowTech: 0.1,
  mediumTech: 0.03,
  tremorPerTap: 0.03,
  readingHelp: 0.06,
  age90: 0.03,
};

/** A small seeded random number generator (mulberry32), so the round is the same on every run. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The model's chance that this participant finishes this task without help. */
export function chance(p: Participant, t: Task) {
  const n = taps(t);
  let x = MODEL.base - MODEL.perTap * n - MODEL.start[t.start];
  if (p.lowVision) x -= MODEL.lowVision;
  if (p.techComfort === "low") x -= MODEL.lowTech;
  if (p.techComfort === "medium") x -= MODEL.mediumTech;
  if (p.tremor) x -= MODEL.tremorPerTap * n;
  if (p.readingHelp && t.reading) x -= MODEL.readingHelp;
  if (p.ageBand === "90+") x -= MODEL.age90;
  return Math.min(0.99, Math.max(0.05, Math.round(x * 1000) / 1000));
}

export interface Attempt {
  participant: string;
  task: TaskId;
  /** Done without help. */
  success: boolean;
  /** Wrong taps before finishing or stopping. */
  errors: number;
  /** Seconds from "please try" to done or stopped. */
  seconds: number;
}

/** CC-277 criterion 2: run the round. Every participant tries every task once; success, errors and time are kept. */
export function runRound(seed = SEED): Attempt[] {
  const r = rng(seed);
  const out: Attempt[] = [];
  for (const p of PARTICIPANTS) {
    for (const t of TASKS) {
      const c = chance(p, t);
      const success = r() < c;
      const lambda = (1 - c) * 2;
      let errors = Math.floor(-Math.log(1 - r()) * lambda);
      if (!success) errors = Math.max(1, errors);
      const perTap = 2.5 + (p.techComfort === "low" ? 1.5 : 0) + (p.tremor ? 1 : 0) + (p.lowVision ? 0.5 : 0);
      const base = 3 + taps(t) * perTap + errors * 4 + (t.reading ? (p.readingHelp ? 9 : 6) : 0) + (success ? 0 : 20);
      const seconds = Math.round(base * (0.85 + r() * 0.3));
      out.push({ participant: p.id, task: t.id, success, errors, seconds });
    }
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** A chance as points: 0.035 is "3.5". */
const pts = (x: number) => Math.round(x * 1000) / 10;

export interface TaskResult { task: Task; success: number; meanErrors: number; medianSeconds: number }

/** Results per task: share done without help, mean wrong taps, median time. */
export function byTask(round: Attempt[]): TaskResult[] {
  return TASKS.map((task) => {
    const a = round.filter((x) => x.task === task.id);
    return {
      task,
      success: a.filter((x) => x.success).length / a.length,
      meanErrors: Math.round((a.reduce((n, x) => n + x.errors, 0) / a.length) * 10) / 10,
      medianSeconds: median(a.map((x) => x.seconds)),
    };
  });
}

/** Share of all attempts done without help. */
export const overall = (round: Attempt[]) => round.filter((x) => x.success).length / round.length;

/** CC-277 criterion 4: the results page, made from the round. docs/research/14-unassisted-task-test.md is this text. */
export function resultsPage(round = runRound()): string {
  const all = overall(round);
  const tasks = byTask(round);
  const ok = (x: number) => (x >= BENCHMARK ? "at or above" : "below");
  const lines = [
    "# Unassisted Task Test (Synthetic)",
    "",
    "Notion story: CC-277 (Sprint 30, Easier for Elder)",
    "Status: SYNTHETIC ROUND. No real person took part and no one was contacted. Every participant is a synthetic dummy elder (IDs start SYN-), and every result comes from a model with a fixed seed. Nothing here is evidence about real elders.",
    "",
    "This page is generated by `npm run unassisted-test` from `src/lib/unassistedTest.ts`. Don't edit it by hand; a unit test checks it matches.",
    "",
    "## What it checks",
    "",
    "The round dry-runs the test plan before a real session: the six tasks, the recording sheet (success, wrong taps, time) and the tap path for each task from Elder's home. The browser test (`tests/e2e/sprint30.py`) walks every path in the real app and counts the taps, so the paths below are true of the build.",
    "",
    "## Tasks and paths",
    "",
    "| Task | Taps from home | Path |",
    "|---|---|---|",
    ...TASKS.map((t) => `| ${t.name} | ${taps(t)} | ${t.path.length ? t.path.join(" → ") : "Read it on the home screen"} |`),
    "",
    "## Results by task",
    "",
    `Overall: ${pct(all)} of ${round.length} attempts done without help, ${ok(all)} the ${pct(BENCHMARK)} benchmark.`,
    "",
    "| Task | Done without help | Mean wrong taps | Median time |",
    "|---|---|---|---|",
    ...tasks.map((x) => `| ${x.task.name} | ${pct(x.success)} | ${x.meanErrors} | ${x.medianSeconds} s |`),
    "",
    "## Results by participant",
    "",
    "| Participant | Label | Age band | Low vision | Tech comfort | Tremor | Reading help | Done without help |",
    "|---|---|---|---|---|---|---|---|",
    ...PARTICIPANTS.map((p) => {
      const a = round.filter((x) => x.participant === p.id);
      const yn = (b: boolean) => (b ? "Yes" : "No");
      return `| ${p.id} | SYNTHETIC dummy elder | ${p.ageBand} | ${yn(p.lowVision)} | ${p.techComfort} | ${yn(p.tremor)} | ${yn(p.readingHelp)} | ${a.filter((x) => x.success).length} of ${a.length} |`;
    }),
    "",
    "## The benchmark",
    "",
    `The comparison point is about ${pct(BENCHMARK)} of tasks done without help, as named in CC-277's refinement notes (JMIR Aging, 2026). It hasn't been re-checked for this page, and a model's success rate can't be held against a real one. The comparison only shows where the model expects trouble.`,
    "",
    "## The model",
    "",
    `Each attempt starts from a ${pct(MODEL.base)} chance. It drops ${pts(MODEL.perTap)} points for each tap, ${pts(MODEL.start.link)} points when the task starts from a link low on the home rather than a tile, ${pts(MODEL.start.banner)} points when it starts from a banner, ${pts(MODEL.lowTech)} points for low tech comfort (${pts(MODEL.mediumTech)} for medium), ${pts(MODEL.lowVision)} for low vision, ${pts(MODEL.tremorPerTap)} per tap for a tremor, ${pts(MODEL.readingHelp)} for reading help on a task that needs reading, and ${pts(MODEL.age90)} for age 90 and over. Wrong taps and time are drawn from that chance with seed ${SEED}. These numbers are guesses, not measurements.`,
    "",
    "## What it suggests to check in a real round",
    "",
    ...tasks.filter((x) => x.success < BENCHMARK).map((x) => `- **${x.task.name}:** the model puts it below the benchmark. Watch whether people find where it starts.`),
    ...(tasks.some((x) => x.success < BENCHMARK) ? [] : ["- The model puts every task at or above the benchmark. A real round is still needed."]),
    "- Run the same six tasks with real elders, with their consent, using the [fieldwork plan](10-fieldwork-plan.md). Replace every row on this page.",
    "",
  ];
  return lines.join("\n");
}
