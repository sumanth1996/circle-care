import type { State, BackupLine, CareTask, Member, PowerItem, PowerPlan, WeatherCheck } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, nameOf, personaOf, todayOf } from "./selectors";
import { fmtTime, uid } from "../lib/time";
import { ELDER, FAMILY, GUARDIAN } from "./demo";
import { DEMO_WORD, sealed } from "./safeWord";
import { askWeatherHelp } from "./help";
import { scamGuardians } from "./scams";

// Sprint 39: Safe Word & Power-Out, the power half (CC-319 – CC-321).
// CC-319: Guardian or Elder lists equipment that needs power and medicines that need the fridge. The names are health
// information: only the people Elder picks under "Home equipment names" see them (Guardian by default); everyone else
// sees "Needs power or cold: yes". Names never go in an alert, a recap or the audit log. Guardian can propose one
// line for the emergency card, and it changes only when Elder approves. No medical advice: the app says to ask.
// CC-320: Guardian taps "Weather or power trouble" and Elder gets a large check-in: "I'm OK" or "I need help".
// CC-321: the backup plan. Each line with an owner becomes that person's care task; a line about equipment shows
// its name only to the people who can see names.

/* ---------------- Wording (CC-319 – CC-321) ---------------- */

export const NEEDS_LINE = "Needs power or cold: yes";
export const ASK_SUPPLIER = "Ask the pharmacist or supplier how long it is safe without power or cold";
export const NAMES_HEADING = "Home equipment names";
export const ITEM_MAX = 60;
export const LINE_MAX = 140;
export const MASKED_TASK = "Check the backup power";
export const WEATHER_BUTTON = "Weather or power trouble";
export const WEATHER_QUESTION = "Is everything OK? There may be weather or power trouble.";
export const OK_BUTTON = "I'm OK";
export const HELP_BUTTON = "I need help";
export const EMERGENCY_LINE = "If it's an emergency, call 911";
export const HELP_TITLE = "Weather or power check-in";
/** CC-320 criterion 4: minutes with no answer before Guardian gets the missed check-in alert. */
export const MISSED_MIN = 30;
const TASK_TIME = "18:00";

export const KIND_LABEL: Record<PowerItem["kind"], string> = { power: "Needs power", cold: "Needs the fridge" };
export const LINE_KINDS: { kind: BackupLine["kind"]; label: string; hint: string }[] = [
  { kind: "battery", label: "Spare battery", hint: "Keep the spare battery charged" },
  { kind: "place", label: "Where to go", hint: "Go to the library, it has power" },
  { kind: "checkin", label: "Who checks in", hint: "Call Elder every 2 hours" },
  { kind: "other", label: "Something else", hint: "Fill the cooler with ice packs" },
];

const iso = (s: State) => clock(s).toISOString();
const guardianName = (s: State) => scamGuardians(s)[0]?.short ?? "Guardian";

function planOf(s: State): PowerPlan {
  if (!s.power) s.power = { items: [], backup: [] };
  return s.power;
}
export const itemsOf = (s: State) => s.power?.items ?? [];
export const linesOf = (s: State) => s.power?.backup ?? [];

/* ---------------- CC-319: home equipment ---------------- */

/** Who Elder can let see the names: active guardians, family members and caregivers. */
export const nameCandidates = (s: State): Member[] =>
  s.members.filter((m) => m.status === "active" && !m.textOnly && (m.role === "guardian" || m.role === "family" || m.role === "pro"));

/** CC-319 criterion 2: the people who see names. Elder always does; Guardian by default until Elder chooses. */
export function equipmentNamesPeople(s: State) {
  const ok = new Set(nameCandidates(s).map((m) => m.id));
  return (s.settings.equipmentNamesTo ?? [GUARDIAN]).filter((id) => ok.has(id));
}

/** Whether someone sees item names: Elder, or someone she picked who can read the power plan now. */
export function canSeeNames(s: State, viewer: string) {
  if (!can(s, viewer, "read", "power")) return false;
  return viewer === ELDER || equipmentNamesPeople(s).includes(viewer);
}

/** CC-319: Elder picks who sees the names (Privacy Center). Only she can. */
export function setEquipmentNamesTo(s: State, by: string, ids: string[]) {
  if (by !== ELDER) { audit(s, by, "denied", "change who sees the names of Elder's home equipment"); return false; }
  if (!allowed(s, by, "write", "power")) return false;
  const ok = new Set(nameCandidates(s).map((m) => m.id));
  s.settings = { ...s.settings, equipmentNamesTo: [...new Set(ids)].filter((id) => ok.has(id)) };
  audit(s, by, "updated", "who sees the names of her home equipment");
  return true;
}

export type ItemInput = { name: string; kind: PowerItem["kind"] };

/** CC-319 criterion 1: Guardian or Elder adds an item. The audit log never says which. */
export function addPowerItem(s: State, by: string, input: ItemInput): PowerItem | null {
  if (!allowed(s, by, "write", "power")) return null;
  const name = input.name.trim();
  if (!name || name.length > ITEM_MAX || (input.kind !== "power" && input.kind !== "cold")) return null;
  const item: PowerItem = { id: uid("pw"), name, kind: input.kind, by, at: iso(s) };
  const p = planOf(s);
  p.items = [...p.items, item];
  audit(s, by, "created", "a home equipment item");
  return item;
}

export function removePowerItem(s: State, by: string, id: string) {
  if (!allowed(s, by, "write", "power")) return false;
  const p = planOf(s);
  if (!p.items.some((i) => i.id === id)) return false;
  p.items = p.items.filter((i) => i.id !== id);
  audit(s, by, "removed", "a home equipment item");
  return true;
}

/**
 * CC-319 criteria 1 and 4: what one person sees. With names, each item with its kind; without, only that there is
 * something. Nothing for someone who can't read the plan.
 */
export function equipmentFor(s: State, viewer: string): { names: true; items: PowerItem[] } | { names: false; needs: boolean } | null {
  if (!can(s, viewer, "read", "power")) return null;
  if (canSeeNames(s, viewer)) return { names: true, items: itemsOf(s) };
  return { names: false, needs: itemsOf(s).length > 0 };
}

/* ---------------- CC-319 criterion 3: the emergency card line ---------------- */

export const cardLine = (s: State) => `Power-dependent equipment: yes, call ${guardianName(s)}`;
export const cardShowsPower = (s: State) => !!s.settings.emergencyCard.power;
export const cardProposal = (s: State) => (s.power?.cardProposedAt ? { by: s.power.cardProposedBy!, at: s.power.cardProposedAt } : undefined);

/** Guardian proposes the line. The card doesn't change until Elder approves. */
export function proposeCardLine(s: State, by: string) {
  if (!allowed(s, by, "propose", "emergencyCard")) return false;
  if (!itemsOf(s).length || cardShowsPower(s) || cardProposal(s)) return false;
  const p = planOf(s);
  p.cardProposedBy = by;
  p.cardProposedAt = iso(s);
  audit(s, by, "created", "an emergency card change for Elder to approve");
  pushAlert(s, { key: `card-power-${p.cardProposedAt}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} asked to add a line to your emergency card. Nothing changes until you approve it.`, link: "/app/elder/card" });
  return true;
}

function answerProposal(s: State, by: string, yes: boolean) {
  if (by !== ELDER) { audit(s, by, "denied", "approve an emergency card change"); return false; }
  if (!allowed(s, by, "write", "emergencyCard")) return false;
  const prop = cardProposal(s);
  if (!prop) return false;
  const p = planOf(s);
  p.cardProposedBy = undefined;
  p.cardProposedAt = undefined;
  if (yes) s.settings = { ...s.settings, emergencyCard: { ...s.settings.emergencyCard, power: true } };
  audit(s, by, yes ? "approved" : "declined", "an emergency card change");
  const to = personaOf(prop.by);
  if (to && to !== "elder") pushAlert(s, { key: `card-power-${yes ? "yes" : "no"}-${iso(s)}`, to: [to], severity: "info", title: "Update from Circle Care", detail: yes ? "Elder approved the emergency card line about power-dependent equipment." : "Elder said no to the emergency card line. The card didn't change.", link: `/app/${to}/card` });
  return true;
}

export const approveCardLine = (s: State, by: string) => answerProposal(s, by, true);
export const declineCardLine = (s: State, by: string) => answerProposal(s, by, false);

/** Elder takes the line off her card. */
export function removeCardLine(s: State, by: string) {
  if (by !== ELDER) { audit(s, by, "denied", "change the emergency card"); return false; }
  if (!allowed(s, by, "write", "emergencyCard") || !cardShowsPower(s)) return false;
  s.settings = { ...s.settings, emergencyCard: { ...s.settings.emergencyCard, power: false } };
  audit(s, by, "updated", "the emergency card");
  return true;
}

/* ---------------- CC-320: weather or power check-in ---------------- */

const checksOf = (s: State) => s.weatherChecks ?? [];
const findCheck = (s: State, id: string) => checksOf(s).find((c) => c.id === id);
export const openWeatherCheck = (s: State) => checksOf(s).find((c) => !c.answer && !c.missedAt) ?? checksOf(s).find((c) => !c.answer && c.missedAt && !c.seenAt);
export const lastWeatherCheck = (s: State) => checksOf(s).at(-1);

/** CC-320 criterion 1: Guardian taps "Weather or power trouble" and confirms. Elder's check-in is urgent. */
export function startWeatherCheck(s: State, by: string): WeatherCheck | null {
  if (!allowed(s, by, "write", "weatherCheck")) return null;
  if (checksOf(s).some((c) => !c.answer && !c.missedAt)) return null;
  const c: WeatherCheck = { id: uid("wx"), by, at: iso(s) };
  s.weatherChecks = [...checksOf(s), c];
  audit(s, by, "created", "a weather or power check-in");
  pushAlert(s, { key: `weather-${c.id}`, to: ["elder"], severity: "warning", urgent: true, title: "You have a check-in from Circle Care", detail: `${nameOf(s, by)} asks: ${WEATHER_QUESTION} Tap ${OK_BUTTON} or ${HELP_BUTTON}.`, link: "/app/elder" });
  return c;
}

/**
 * CC-320 criteria 2 and 3: Elder answers. "I'm OK" tells Guardian, with the time. "I need help" sends an urgent help
 * request to the people Elder lets see her help requests (CC-211), and Guardian is told at once.
 */
export function answerWeatherCheck(s: State, by: string, id: string, answer: "ok" | "help") {
  const c = findCheck(s, id);
  if (!c || c.answer) return false;
  if (by !== ELDER) { audit(s, by, "denied", "answer Elder's weather or power check-in"); return false; }
  if (!allowed(s, by, "respond", "weatherCheck") || (answer !== "ok" && answer !== "help")) return false;
  c.answer = answer;
  c.answeredAt = iso(s);
  audit(s, by, "updated", "answered a weather or power check-in");
  if (answer === "ok") {
    pushAlert(s, { key: `weather-ok-${c.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `Elder is OK (${HELP_TITLE.toLowerCase()}, ${fmtTime(new Date(c.answeredAt))}).`, link: "/app/guardian/power" });
  } else {
    const r = askWeatherHelp(s, by, `${HELP_TITLE}: Elder needs help`);
    if (r) c.helpId = r.id;
    pushAlert(s, { key: `weather-help-${c.id}`, to: ["guardian"], severity: "critical", urgent: true, title: "Circle Care needs your attention", detail: `Elder tapped ${HELP_BUTTON} on the ${HELP_TITLE.toLowerCase()}. Call her now.`, link: "/app/guardian/power" });
  }
  return true;
}

/** CC-320 criterion 4: after 30 minutes with no answer, Guardian gets the missed check-in alert, marked as the weather check. */
export function runWeatherChecks(s: State) {
  const now = clock(s).getTime();
  for (const c of checksOf(s)) {
    if (c.answer || c.missedAt || now - new Date(c.at).getTime() < MISSED_MIN * 60000) continue;
    c.missedAt = iso(s);
    pushAlert(s, {
      key: `weathercheck-missed-${c.id}`, to: ["guardian"], severity: "warning", title: "Circle Care needs your attention",
      detail: `Elder hasn't checked in (weather check, sent ${fmtTime(new Date(c.at))}). Consider calling her.`, link: "/app/guardian/power",
    });
  }
}

/** Elder's card: the newest check she hasn't closed. Open ones stay until she answers. */
export function elderWeatherCard(s: State) {
  const c = lastWeatherCheck(s);
  if (!c || c.seenAt) return undefined;
  return c;
}

export function seeWeatherCheck(s: State, by: string, id: string) {
  const c = findCheck(s, id);
  if (!c || by !== ELDER || !c.answer) return false;
  c.seenAt = iso(s);
  return true;
}

export function spokeWeatherCheck(s: State, by: string, id: string) {
  const c = findCheck(s, id);
  if (!c || by !== ELDER) return false;
  c.spokenAt = iso(s);
  return true;
}

/** CC-320 criterion 2: what Guardian sees about the latest check. */
export function weatherStatus(c: WeatherCheck) {
  const sent = fmtTime(new Date(c.at));
  if (c.answer === "ok") return { tone: "green", text: `Elder is OK · ${fmtTime(new Date(c.answeredAt!))}` };
  if (c.answer === "help") return { tone: "red", text: `Elder asked for help · ${fmtTime(new Date(c.answeredAt!))}` };
  if (c.missedAt) return { tone: "red", text: `No answer since ${sent}` };
  return { tone: "orange", text: `Sent at ${sent}. Waiting for Elder.` };
}

/* ---------------- CC-321: the backup plan ---------------- */

/**
 * CC-321 criterion 4: owners are Guardian, family and caregivers whose role can take on a care task. Never Elder, and
 * never someone who couldn't see the task (a caregiver's role reads tasks only on shift, which is when they'd do it).
 */
export function backupOwners(s: State): Member[] {
  const unpaused: State = { ...s, settings: { ...s.settings, sharingPaused: false } };
  return s.members.filter((m) => {
    if (m.status !== "active" || m.role === "elder") return false;
    if (m.role === "pro") return true;
    return can(unpaused, m.id, "read", "tasks") && can(unpaused, m.id, "read", "power");
  });
}

const ownerOk = (s: State, id?: string) => !id || backupOwners(s).some((m) => m.id === id);

/** The task a line becomes. A line about equipment is stored as "Check the backup power". */
function makeTask(s: State, line: BackupLine): CareTask {
  const t: CareTask = {
    id: uid("t"), title: line.itemId ? MASKED_TASK : line.text, icon: "heart", time: TASK_TIME, recurrence: "once", date: todayOf(s),
    assignee: line.owner!, backupLineId: line.id, ...(line.itemId ? { powerItemId: line.itemId } : {}),
  };
  s.tasks = [...s.tasks, t];
  return t;
}

function dropTask(s: State, line: BackupLine) {
  if (!line.taskId) return;
  s.tasks = s.tasks.filter((t) => t.id !== line.taskId);
  line.taskId = undefined;
}

function tellOwner(s: State, line: BackupLine) {
  const p = line.owner ? personaOf(line.owner) : undefined;
  if (!p || p === "elder") return;
  pushAlert(s, { key: `backup-${line.id}-${line.owner}`, to: [p], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, line.by)} added a step to Elder's power backup plan for you.`, link: p === "family" ? "/app/family/power" : `/app/${p}/power` });
}

export type LineInput = { kind: BackupLine["kind"]; text: string; owner?: string; itemId?: string };

/** CC-321 criterion 1: Guardian adds a line. With an owner, it becomes their care task. */
export function addBackupLine(s: State, by: string, input: LineInput): BackupLine | null {
  if (roleOf(s, by) !== "guardian") { audit(s, by, "denied", "change Elder's power backup plan"); return null; }
  if (!allowed(s, by, "write", "power")) return null;
  const text = input.text.trim();
  if (!text || text.length > LINE_MAX || !LINE_KINDS.some((k) => k.kind === input.kind)) return null;
  if (!ownerOk(s, input.owner)) return null;
  if (input.itemId && !itemsOf(s).some((i) => i.id === input.itemId)) return null;
  const line: BackupLine = { id: uid("bk"), kind: input.kind, text, by, at: iso(s), ...(input.owner ? { owner: input.owner } : {}), ...(input.itemId ? { itemId: input.itemId } : {}) };
  if (line.owner) line.taskId = makeTask(s, line).id;
  const p = planOf(s);
  p.backup = [...p.backup, line];
  audit(s, by, "created", "a power backup plan step");
  tellOwner(s, line);
  return line;
}

/** CC-321 criterion 2: Guardian assigns (or changes) who does a line. Its task moves with it. */
export function setBackupOwner(s: State, by: string, id: string, owner?: string) {
  if (roleOf(s, by) !== "guardian") { audit(s, by, "denied", "change Elder's power backup plan"); return false; }
  if (!allowed(s, by, "write", "power")) return false;
  const line = linesOf(s).find((l) => l.id === id);
  if (!line || !ownerOk(s, owner) || line.owner === owner) return false;
  dropTask(s, line);
  line.owner = owner;
  if (owner) line.taskId = makeTask(s, line).id;
  audit(s, by, "updated", "a power backup plan step");
  tellOwner(s, line);
  return true;
}

export function removeBackupLine(s: State, by: string, id: string) {
  if (roleOf(s, by) !== "guardian") { audit(s, by, "denied", "change Elder's power backup plan"); return false; }
  if (!allowed(s, by, "write", "power")) return false;
  const line = linesOf(s).find((l) => l.id === id);
  if (!line) return false;
  dropTask(s, line);
  planOf(s).backup = linesOf(s).filter((l) => l.id !== id);
  audit(s, by, "removed", "a power backup plan step");
  return true;
}

/** CC-321 criterion 2: lines nobody has yet. Guardian is asked to assign them. */
export const unownedLines = (s: State) => linesOf(s).filter((l) => !l.owner);

/** CC-321 criterion 3: a line's words for one person. About equipment, only someone who sees names gets the words. */
export function lineText(s: State, viewer: string, line: BackupLine) {
  return line.itemId && !canSeeNames(s, viewer) ? MASKED_TASK : line.text;
}

/** CC-321 criterion 3: a task's title for one person. A backup task about equipment follows the names choice. */
export function taskTitleFor(s: State, viewer: string, t: CareTask) {
  if (!t.backupLineId) return t.title;
  const line = linesOf(s).find((l) => l.id === t.backupLineId);
  if (!line) return t.title;
  return lineText(s, viewer, line);
}

/** The backup plan one person sees, or null if they can't read it. */
export function backupFor(s: State, viewer: string) {
  if (!can(s, viewer, "read", "power")) return null;
  return linesOf(s).map((l) => ({ ...l, text: lineText(s, viewer, l) }));
}

/** Whether the power plan has anything to show someone (for the nav). */
export const powerShows = (s: State, viewer: string) => can(s, viewer, "read", "power") && (itemsOf(s).length > 0 || linesOf(s).length > 0);

/* ---------------- The demo scenario (dummy profiles) ---------------- */

const DEMO_PREFIX = "demo39-";

/**
 * Sprint 39's demo, on labelled dummy profiles: a made-up family safe word that Guardian and Family member know, two
 * "Is this really them?" checks earlier this week (so the next one brings Guardian's calm note), an oxygen
 * concentrator and a fridge medicine, and a backup plan with one line nobody has yet. The screen has already stored
 * the made-up word, encrypted, under `fileId`.
 */
export function loadSafeWordPowerDemo(s: State, fileId: string) {
  const now = clock(s);
  const ago = (days: number, mins = 0) => new Date(now.getTime() - days * 86400000 - mins * 60000).toISOString();
  const old = s.safeWord;
  if (old && old.fileId !== fileId) s.filesToDelete = [...(s.filesToDelete ?? []), old.fileId];
  s.safeWord = { fileId, ...sealed(DEMO_WORD), people: [GUARDIAN, FAMILY], setAt: ago(5) };
  s.safeWordSuggestion = undefined;
  s.callChecks = [
    ...(s.callChecks ?? []).filter((c) => !c.id.startsWith(DEMO_PREFIX)),
    { id: `${DEMO_PREFIX}c1`, askedId: FAMILY, by: ELDER, at: ago(3, 30), answer: "yes", answeredBy: FAMILY, answeredAt: ago(3, 27), seenAt: ago(3, 25), spokenAt: ago(3, 27) },
    { id: `${DEMO_PREFIX}c2`, askedId: GUARDIAN, by: ELDER, at: ago(1, 90), answer: "yes", answeredBy: GUARDIAN, answeredAt: ago(1, 88), seenAt: ago(1, 85), spokenAt: ago(1, 88) },
  ];
  s.callCheckNoteAt = undefined;
  const oxygen: PowerItem = { id: `${DEMO_PREFIX}oxygen`, name: "Oxygen concentrator", kind: "power", by: GUARDIAN, at: ago(5) };
  const fridge: PowerItem = { id: `${DEMO_PREFIX}fridge`, name: "Insulin pens (fridge)", kind: "cold", by: ELDER, at: ago(5) };
  s.tasks = s.tasks.filter((t) => !t.backupLineId?.startsWith(DEMO_PREFIX));
  const line = (id: string, kind: BackupLine["kind"], text: string, owner?: string, itemId?: string): BackupLine =>
    ({ id: `${DEMO_PREFIX}${id}`, kind, text, by: GUARDIAN, at: ago(4), ...(owner ? { owner } : {}), ...(itemId ? { itemId } : {}) });
  const lines = [
    line("battery", "battery", "Charge the spare oxygen battery and check it lasts 4 hours", FAMILY, oxygen.id),
    line("place", "place", "If the power is out over 2 hours, go to the Sunset library: it has power", GUARDIAN),
    line("checkin", "checkin", "Call Elder every 2 hours during an outage"),
  ];
  for (const l of lines) if (l.owner) l.taskId = makeTask(s, l).id;
  s.power = { items: [oxygen, fridge], backup: lines };
  s.weatherChecks = (s.weatherChecks ?? []).filter((c) => !c.id.startsWith(DEMO_PREFIX));
  s.settings = { ...s.settings, equipmentNamesTo: [GUARDIAN] };
  s.demoScenario = "safe-word-power";
  audit(s, GUARDIAN, "created", "the Safe Word & Power-Out demo scenario (dummy profiles)");
  return true;
}
