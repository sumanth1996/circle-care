import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ref } from "./phiRefs"; // CC-350: audit names health records by reference
import { StoreCtx, useOptionalStore, useStore } from "./storeContext";
import type { State, Persona, Alert, DoseStatus, Medication, Approval, Member, CareTask, Shift, Handoff, AuditEvent, Settings, CareDoc, Appointment, AboutKey, HomeTileId } from "./types";
import { seed, STATE_VERSION, ELDER, GUARDIAN, CAREGIVER, FAMILY } from "./demo";
import { clock, dosesFor, doseThresholds, meId, nameOf, lateCheckins, todayOf, yesterdayOf, activeSos, member, todayVisit, tasksFor, followUpDoses, checkinFollowUps, currentQuiet } from "./selectors";
import { append } from "./audit";
import { can, roleOf, type Action, type Resource } from "./policy";
import { hm, uid, ymd, toMin, minutesOfDay, fmtTime, addDays, greeting, fmtShortDay } from "../lib/time";
import { readingsFor, detectEvents } from "../lib/health";
import { lowSupply, autoRefillId, bottleOf, withCurrentSupply, rebaseSupply, hasLoggedToday, mealsGap, dailyShared, inQuietHours, RECAP_NOTIFY_AT, RECAP_LAST_CALL } from "./everyday";
import { noteSharedSince } from "./everydayActions";
import * as everyday from "./everydayActions";
import { cryptoAvailable, deleteFile, deviceKey, encryptForStorage, loadEncrypted, wipeDevice } from "../lib/secureStorage";
import { createSaver, saveWhenPageGoes } from "./saver";
import { runReminders, settleDose, snoozeReminder, heldFor, releaseHeld } from "./calmAlerts";
import * as help from "./help";
import * as safer from "./saferDoses";
import * as prn from "./asNeeded";
import * as plans from "./comingHome";
import * as setup from "./setup";
import * as questions from "./visitQuestions";
import * as visitNotes from "./visitNotes";
import * as callLog from "./callLog";
import * as aboutMe from "./aboutMe";
import * as away from "./away";
import * as quiet from "./quietDays";
import * as aids from "./memoryAids";
import * as scams from "./scams";
import * as circle from "./circleMessages";
import * as rota from "./rota";
import * as breaks from "./breaks";
import * as training from "./training";
import * as planB from "./planB";
import * as decisions from "./decisions";
import * as supplies from "./careSupplies";
import * as calls from "./checkinCalls";
import * as noticed from "./changeNotes";
import * as careCheck from "./careCheck";
import * as safeWord from "./safeWord";
import * as powerOut from "./powerOut";
import * as homeTiles from "./homeTiles";
// Sprint 41, CC-171 and CC-157.
import * as credentials from "./credentials";
import * as renewals from "./docRenewals";
import type { CredentialName } from "./types";
import * as hours from "./hours"; // Sprint 41, CC-152
// Sprint 41: scam practice (CC-135) and weekly calls (CC-141).
import * as practice from "./scamPractice";
import * as weekly from "./weeklyCalls";
import * as visitPlan from "./visits"; // Sprint 46, CC-357 – CC-359
import * as jobs from "./standingJobs"; // Sprint 46, CC-361 – CC-363
// Sprint 45: Nothing Left Behind (CC-215, CC-216, CC-220, CC-223 – CC-225).
import * as medChanges from "./medChanges";
import * as signs from "./warningSigns";
import * as advance from "./advanceCare";
import * as texting from "./textMembers";
import * as nlb from "./nothingLeftBehind";
// Sprint 47: Thanks, Previews and a Steadier Site.
import * as thanks from "./thanks"; // CC-386, CC-387
import * as checkins from "./visitCheckins"; // CC-364, CC-365
import * as pharmacies from "./pharmacies"; // CC-107
import * as helpProfile from "./helpProfile"; // CC-391
import * as coord from "./coordinationTime"; // CC-367
import * as disclosures from "./disclosures"; // CC-352
import * as twoStep from "./twoStepOffer"; // CC-379
import { getPreview, setPreviewFlag } from "../lib/previewFlag"; // CC-383, CC-385
import { resetSince } from "../lib/demoReset"; // CC-380
// Sprint 48: Care Plan, Catch-up & Clear Chat.
import * as chatX from "./chatExtras"; // CC-421 – CC-426
import * as catchUp from "./catchUp"; // CC-417, CC-418
import * as carePlan from "./carePlan"; // CC-158, CC-159
import * as breakGlass from "./emergencyAccess"; // CC-348
// Sprint 49: Contacts, Medicine History & Safe Undo.
import * as digest from "./digest"; // CC-445
import * as apptPrivacy from "./apptPrivacy"; // CC-109, CC-384
import * as contactsBook from "./contacts"; // CC-406, CC-407
import * as medHistory from "./medHistory"; // CC-411, CC-412
import * as trash from "./trash"; // CC-429, CC-430
import * as wellbeing from "./wellbeingCheckin"; // CC-148
import * as feeds from "./calendarFeed"; // CC-388, CC-390
import * as doctorReport from "./doctorReport"; // CC-118
import { isValidZone } from "../lib/timeZones"; // CC-441
// Sprint 50: Call-backs, Pill Looks & Kind Errors.
import * as callBacks from "./callRequests"; // CC-457, CC-458
import * as pillLook from "./pillLook"; // CC-459, CC-460
import * as rides from "./rides"; // CC-461, CC-462
// Sprint 51: Calm Motion, Reach Me & Shared Changes.
import * as calm from "./calmMotion"; // CC-497, CC-498
import * as reach from "./reachMe"; // CC-499, CC-500
import * as revisions from "./revisions"; // CC-433
import * as bulk from "./bulkTasks"; // CC-451
import * as lists from "./checklists"; // CC-493, CC-494
import * as exits from "./circleExit"; // CC-437, CC-438
import * as vaccines from "./vaccines"; // CC-439, CC-440
import * as usual from "./usualDay"; // CC-443, CC-444
import * as mealsSleep from "./mealsSleep"; // CC-479, CC-480, CC-517, CC-518
import * as second from "./secondCheck"; // CC-483
import * as voice from "./voiceNotes"; // CC-491, CC-492
import * as medChart from "./medChart"; // CC-495, CC-496
import * as hospital from "./hospitalStay"; // CC-501, CC-502
import * as falls from "./fallLog"; // CC-503, CC-504
import * as keys from "./spareKeys"; // CC-507, CC-508
import * as swaps from "./visitSwaps"; // CC-513, CC-514
import * as errands from "./errandRuns"; // CC-515, CC-516
import * as notices from "./announcements"; // CC-530, CC-531
import * as goals from "./weeklyGoal"; // CC-519, CC-520
import * as prefs from "./memberPrefs"; // CC-511, CC-435, CC-470, CC-464
import * as house from "./houseNotes"; // CC-413, CC-414
import * as welcome from "./welcomeGuide"; // CC-415, CC-416
import * as binder from "./careBinder"; // CC-393, CC-394
import * as life from "./lifeStory"; // CC-371
import * as keyReview from "./keyReview"; // CC-409, CC-410
import * as trends from "./checkinTrends"; // CC-366
import * as wishes from "./wishList"; // CC-369, CC-370
import * as recap from "./yearRecap"; // CC-396, CC-397
import * as voicePrefs from "./voicePrefs"; // CC-448
import * as quietDays55 from "./quietDays"; // CC-450
import * as visitMsgs from "./visitMessages"; // CC-472
import * as dayPhotos from "./photoOfDay"; // CC-487, CC-488
import * as notToday from "./notToday"; // CC-522, CC-523
import * as rememberDates from "./datesToRemember"; // CC-532, CC-533
import * as daily from "./dailyAids"; // Sprint 57, CC-505, CC-506
import * as paperPlaces from "./papers"; // Sprint 57, CC-528, CC-529
import * as pastRecaps from "./pastRecaps"; // Sprint 57, CC-526, CC-527
import type { AidInput as DailyAidInput } from "./dailyAids";
import type { PaperAudience, PaperKind } from "./types";
import * as onCall from "./onCall"; // Sprint 58, CC-537, CC-538
import * as monthRecap from "./monthRecap"; // Sprint 58, CC-549, CC-550
import * as holidayInvite from "./holidayInvite"; // Sprint 58, CC-555
import * as alertLevels from "./alertLevels"; // Sprint 58, CC-553, CC-539, CC-540
import * as fairShare from "./fairShare"; // Sprint 58, CC-547, CC-548
import * as visitTasks from "./visitTasks"; // Sprint 58, CC-543, CC-544
import type { AlertLevel, TestAlert } from "./types";
import * as quiet59 from "./quietMembers"; // Sprint 59, CC-545, CC-546
import * as preview59 from "./shiftPreview"; // Sprint 59, CC-237
import * as corrections59 from "./corrections"; // Sprint 59, CC-351
import * as visitTimes60 from "./visitTimes"; // Sprint 60, CC-557, CC-558, CC-561, CC-562
import * as waiting60 from "./helpWaiting"; // Sprint 60, CC-559, CC-560
import * as links61 from "./itemLinks"; // Sprint 61, CC-563, CC-564
import * as notes61 from "./privateNotes"; // Sprint 61, CC-567, CC-568
import * as leave65 from "./leaveBy"; // Sprint 65, CC-589, CC-590
import * as morning from "./morningCard"; // Sprint 65, CC-591, CC-592
import * as rest from "./restCheck"; // Sprint 65, CC-593, CC-594
import * as twin from "./sameName"; // Sprint 65, CC-595, CC-596
import * as food from "./foodNotes"; // Sprint 65, CC-587, CC-588
import * as moves from "./moveNotes"; // Sprint 65, CC-597, CC-598
import * as starters65 from "./circleStarters"; // Sprint 65, CC-602, CC-603
import * as sitter from "./sitterLink"; // Sprint 65, CC-604, CC-605
import * as looked from "./whoLooked"; // Sprint 65, CC-606, CC-607
import * as reminders62 from "./itemReminders"; // Sprint 62, CC-577, CC-578
import * as print62 from "./handoffPrint"; // Sprint 62, CC-579, CC-580
import { releaseCalmNotes } from "./calmAlerts"; // CC-523, CC-533
import { clearDrafts } from "../lib/drafts"; // CC-466
import type { ErrandPlace, Meal, MealAmount, SleepQuality } from "./types";
import type { ReminderItemKind } from "./types"; // Sprint 62
import type { BinderKey, HouseNote, HouseRoom, KeyInfo } from "./types";
import type { ReadSpeed, WishKind } from "./types";
import type { DateInput } from "./datesToRemember";
import type { PhotoKey } from "./images";
import type { MotionPick } from "./types";
import type { ContactVisibility, FeedKind, ReportRecipient, UpdatesCadence } from "./types";
import type { CheckinItem, CheckinItemKey, CoordKind, DisclosureKind, DisclosureRecipient, HelpSkill, CarePlanStep, EmergencyReason } from "./types";
import type { ChangeInput } from "./changeNotes";
import type { PatternInput, ShiftChange } from "./rota";
import type { ShiftType } from "./types";
import type { HoursReason } from "./types"; // Sprint 41, CC-152
import type { FoodKind, MoveKey, RestLevel, ViewArea } from "./types"; // Sprint 65

export const STATE_KEY = "circle-care-demo";

type Updater = (draft: State) => void;
/** What the hand-off form sends; the store adds the id, visit, author and time. */
type HandoffInput = Omit<Handoff, "id" | "visitId" | "by" | "at">;

/** Adds an alert unless one with the same key already exists. */
export function pushAlert(s: State, input: Omit<Alert, "id" | "at" | "read">, at?: string) {
  if (input.key && s.alerts.some((x) => x.key === input.key)) return;
  // CC-229: while Guardian is away, what her backup's role can see goes to them instead.
  // CC-280: the same while someone covers her weekly break (away mode wins if both are on).
  // CC-301: and while her Plan B has taken over, when neither of those covers her.
  const a = planB.routeForPlanB(s, breaks.routeForBreak(s, away.routeForCover(s, input)));
  // CC-208: in Guardian's quiet hours a non-urgent alert waits for the morning summary instead of a push.
  // Sprint 49, CC-445: a non-urgent update waits for the summary each person chose. A summary already waits for
  // Guardian's quiet hours to end, so it isn't held twice.
  // Sprint 65, CC-590: a reminder tied to a time says so with `silent`. It would be no use later, so it never waits.
  const timed = a.silent !== undefined;
  const waits = timed ? [] : digest.digestFor(s, a);
  const held = timed ? [] : heldFor(s, a).filter((p) => !waits.includes(p));
  s.alerts.push({ ...a, ...(held.length ? { held } : {}), ...(waits.length ? { digest: waits } : {}), id: uid("al"), at: at ?? clock(s).toISOString(), read: [] });
}

/**
 * CC-40 – CC-41 and CC-206: record a dose, then settle its reminders and any missed-dose alert.
 * `date` is the day the dose was due: today, or yesterday for a late-evening dose marked after midnight (CC-199).
 * Any other day is ignored and nothing changes. Returns whether the dose was recorded. A dose already
 * recorded isn't recorded again (CC-243): use correctDose or undoDose (src/data/saferDoses.ts).
 */
export function logDose(s: State, by: string, medId: string, time: string, status: DoseStatus, reason?: string, date = todayOf(s)) {
  if (date !== todayOf(s) && date !== yesterdayOf(s)) return false;
  if (!allowed(s, by, "write", "doses")) return false;
  const visit = todayVisit(s, by);
  const verified = roleOf(s, by) === "pro" && !!visit?.checkIn && !visit?.checkOut;
  // CC-243: one record per dose. A second mark isn't saved; it's kept in history with who got there first.
  const existing = s.doses.find((d) => d.medId === medId && d.date === date && d.time === time);
  if (existing) { safer.refuseDuplicate(s, by, existing, status); return false; }
  s.doses.push({ id: uid("dose"), medId, date, time, status, by, at: clock(s).toISOString(), verified, reason });
  audit(s, by, "created", `a dose record for ${ref("med", medId)}`);
  settleDose(s, by, medId, time, status, reason, date);
  return true;
}

export function audit(s: State, actorId: string, action: AuditEvent["action"], resource: string) {
  append(s.audit, { id: uid("a"), at: clock(s).toISOString(), actorId, action, resource });
}

/** CC-36, CC-37: Guardian or Elder adds or changes a medicine directly; it's recorded as an approved change. */
export function saveMedication(s: State, by: string, med: Medication, isNew: boolean) {
  if (!allowed(s, by, "write", "meds")) return false;
  const stamp = { at: clock(s).toISOString(), by };
  // CC-241: an as-needed medicine has no set times, and who copied the label limits is recorded.
  const limits = (m?: Medication) => (m?.prn ? `${m.prn.minHours ?? "-"}/${m.prn.max24h ?? "-"}` : "");
  if (med.prn) med = { ...med, times: [] };
  if (isNew) {
    if (med.prn) med = { ...med, prn: { ...med.prn, ...stamp } };
    s.meds.push({ ...med, history: [{ ...stamp, change: med.prn ? "Added as needed" : "Added to schedule" }] });
    audit(s, by, "created", `medication ${ref("med", med.id)}`);
  } else {
    const i = s.meds.findIndex((m) => m.id === med.id);
    if (i < 0) return false;
    const before = s.meds[i];
    const changes: string[] = [];
    if (before.times.join() !== med.times.join()) changes.push(`times ${before.times.join(", ")} → ${med.times.join(", ")}`);
    if (before.dose !== med.dose) changes.push(`dose ${before.dose} → ${med.dose}`);
    if (before.paused !== med.paused) changes.push(med.paused ? "paused" : "resumed");
    if (before.critical !== med.critical) changes.push(med.critical ? "marked high-priority" : "high-priority removed");
    if (before.instructions !== med.instructions) changes.push("instructions updated");
    if (limits(before) !== limits(med)) {
      changes.push(med.prn ? `label limits: ${prn.limitsText(med)}` : "now at set times");
      if (med.prn) med = { ...med, prn: { ...med.prn, ...stamp } };
    } else if (before.prn && med.prn) med = { ...med, prn: { ...med.prn, by: before.prn.by, at: before.prn.at } };
    s.meds[i] = { ...rebaseSupply(s, before, med), history: [...before.history, { ...stamp, change: changes.join("; ") || "Details updated" }] };
    audit(s, by, "updated", `medication ${ref("med", med.id)}`);
  }
  s.approvals.push({ id: uid("ap"), kind: "med-change", title: isNew ? `Added ${med.name}` : `Updated ${med.name}`, detail: "Changed directly by the guardian.", requestedBy: by, at: clock(s).toISOString(), status: "approved", decidedAt: clock(s).toISOString(), elderSeen: s.persona === "elder" });
  return true;
}

/** CC-37: a caregiver or family member asks Guardian to change a medicine. */
export function requestMedication(s: State, by: string, med: Medication, reason: string) {
  if (!allowed(s, by, "propose", "meds")) return false;
  const before = s.meds.find((m) => m.id === med.id);
  if (!before) return false;
  // CC-241: only Elder or Guardian change an as-needed medicine's label limits, so a request keeps them.
  med = { ...med, prn: before.prn, times: before.prn ? [] : med.times };
  if (!before.prn) delete med.prn;
  s.approvals.push({
    id: uid("ap"), kind: "med-change", title: `Change ${before.name}: ${before.times.join(", ")} → ${med.times.join(", ")}${before.dose !== med.dose ? `, ${med.dose}` : ""}${med.paused !== before.paused ? (med.paused ? ", pause" : ", resume") : ""}`,
    detail: reason || "No reason given.", requestedBy: by, at: clock(s).toISOString(), status: "pending", payload: { med },
  });
  pushAlert(s, { to: ["guardian"], severity: "info", title: "You have a new request in Circle Care", detail: `${nameOf(s, by)} asked to change ${before.name}.`, link: "/app/guardian/approvals" });
  audit(s, by, "created", `a change request for ${ref("med", before.id)}`);
  return true;
}

/** Permission check (CC-19) for actions that live outside the hook: refusals are audited and change nothing. */
export function allowed(s: State, who: string, action: Action, resource: Resource) {
  if (can(s, who, action, resource)) return true;
  audit(s, who, "denied", `${action} ${resource}`);
  return false;
}

/** Settings changes (CC-19), shared by the store and the tests. Refusals change nothing and are audited. */
export function applySettings(s: State, who: string, patch: Partial<Settings>) {
  // Elder's sharing choices change only through their own elder-only actions (setDailySharing,
  // setHealthSharing), which audit and notify. A general settings write never touches them. (Review F2-13.)
  if (patch.dailyLog !== undefined) { audit(s, who, "denied", "change check-in sharing"); return; }
  if (patch.vitals && patch.vitals.shareWithGuardian !== s.settings.vitals.shareWithGuardian) { audit(s, who, "denied", "change health sharing"); return; }
  // Pausing all sharing is Elder's alone, so nobody else can pause it or undo her pause. (Review F2-14.)
  if (patch.sharingPaused !== undefined && who !== ELDER) { audit(s, who, "denied", "change paused sharing"); return; }
  // What shows on Elder's home is her choice (CC-165).
  if (patch.elderChatOnHome !== undefined && who !== ELDER) { audit(s, who, "denied", "change Elder's home screen"); return; }
  // CC-272: so are the other tiles. Guardian can only suggest a layout, through suggestHomeLayout, and Elder accepts it or not.
  if (patch.elderHiddenTiles !== undefined && who !== ELDER) { audit(s, who, "denied", "change Elder's home screen"); return; }
  if (patch.elderTileSuggestion !== undefined) { audit(s, who, "denied", "suggest a home layout for Elder"); return; }
  // CC-250, CC-254: only Elder decides whether others see when she's read, and how much the chat reads aloud to her.
  if (patch.elderShowsRead !== undefined && who !== ELDER) { audit(s, who, "denied", "change whether Elder shares when she's read"); return; }
  if (patch.elderChatReading !== undefined && who !== ELDER) { audit(s, who, "denied", "change how the chat reads aloud to Elder"); return; }
  // CC-211: who sees the help Elder asks for is hers to choose, through setHelpFrom (which checks and audits).
  if (patch.helpFrom !== undefined) { audit(s, who, "denied", "change who sees Elder's help requests"); return; }
  // CC-226: who sees insurance and admin details is hers to choose, through setAdminTo.
  if (patch.adminTo !== undefined) { audit(s, who, "denied", "change who sees Elder's insurance and admin details"); return; }
  // CC-322: who sees the names of Elder's care supplies is hers to choose, through setSupplyNamesTo.
  if (patch.careSupplyNamesTo !== undefined) { audit(s, who, "denied", "change who sees the names of Elder's care supplies"); return; }
  // CC-297: who sees family decisions is hers to choose, through setDecisionsTo.
  if (patch.decisionsTo !== undefined) { audit(s, who, "denied", "change who sees family decisions"); return; }
  // CC-258: who sees change notes is hers to choose, through setChangeNotesTo (which tells Guardian).
  if (patch.changeNotesTo !== undefined) { audit(s, who, "denied", "change who sees change notes"); return; }
  // CC-304: who sees Elder's 3-month check answers is hers to choose, through setAnswersTo.
  if (patch.careCheckAnswersTo !== undefined) { audit(s, who, "denied", "change who sees Elder's 3-month check answers"); return; }
  // CC-319: who sees the names of Elder's home equipment is hers to choose, through setEquipmentNamesTo.
  if (patch.equipmentNamesTo !== undefined) { audit(s, who, "denied", "change who sees the names of Elder's home equipment"); return; }
  // CC-319: the emergency card's power line changes only when Elder approves Guardian's proposal (powerOut.ts).
  if (patch.emergencyCard && !!patch.emergencyCard.power !== !!s.settings.emergencyCard.power) { audit(s, who, "denied", "change the emergency card's power line"); return; }
  // CC-220: the advance-care line changes only through Elder's own switch or her yes (advanceCare.ts).
  if (patch.emergencyCard && !!patch.emergencyCard.advanceCare !== !!s.settings.emergencyCard.advanceCare) { audit(s, who, "denied", "change the emergency card's advance-care line"); return; }
  const elderOnly = Object.keys(patch).every((k) => ELDER_SETTINGS.includes(k as keyof Settings));
  if (!(elderOnly && who === ELDER) && !allowed(s, who, "write", "settings")) return;
  const wasPaused = s.settings.sharingPaused;
  const wasShared = dailyShared(s);
  s.settings = { ...s.settings, ...patch };
  noteSharedSince(s, wasShared);
  if (patch.sharingPaused !== undefined && patch.sharingPaused !== wasPaused) {
    pushAlert(s, { to: ["guardian", "caregiver"], severity: "info", title: "Update from Circle Care", detail: patch.sharingPaused ? "Elder paused sharing. Only emergency alerts are shared until she resumes." : "Elder resumed sharing with the circle." });
    audit(s, who, "updated", patch.sharingPaused ? "sharing (paused)" : "sharing (resumed)");
    // CC-303: the 3-month counts leave out the days she wasn't sharing.
    careCheck.notePause(s, patch.sharingPaused);
  }
}

/** CC-164: leaving the circle ends chat access at once; a caregiver must be added again if they come back. */
export function leaveChat(s: State, id: string) {
  s.chat.pros = s.chat.pros.filter((x) => x !== id);
  delete s.chat.readAt[id];
  delete s.chat.joinedAt[id];
}

/** The elder may change her own display, privacy and emergency-card preferences. */
const ELDER_SETTINGS: (keyof Settings)[] = ["textSize", "highContrast", "readAloud", "sharingPaused", "elderLockMin", "emergencyCard", "toured", "elderChatOnHome", "elderShowsRead", "elderChatReading", "elderHiddenTiles"];

/**
 * The rules engine. In production these run server-side on a scheduler;
 * here they run in the browser every 15 seconds and after every change.
 */
export function evaluate(s: State) {
  const now = clock(s);
  const today = ymd(now);
  const nowMin = minutesOfDay(now);

  // CC-229, CC-230: away mode starts, reminds Guardian if nobody has agreed to cover, and hands back at the end.
  away.runAway(s);

  // CC-279 – CC-281: Guardian's weekly break: requests go out a week ahead, a nudge the day before if nobody has it,
  // and cover starts and ends on time.
  breaks.runBreaks(s);

  // CC-301, CC-302: Plan B is asked when two urgent alerts sit unopened, a request with no answer lapses, and the
  // 72-hour note goes out.
  planB.runPlanB(s);

  // CC-298: after 3 days without Elder's view, the others she added see a family decision.
  decisions.runDecisions(s);

  // CC-261: settled change notes are removed 90 days after they were settled.
  noticed.runChangeNotes(s);

  // CC-303: a 3-month care check falls due every 90 days, with one reminder outside Guardian's quiet hours.
  careCheck.runCareChecks(s);

  // CC-317: an "Is this really them?" check with no answer after 10 minutes tells Guardian once more.
  safeWord.runCallChecks(s);

  // CC-320: a weather or power check-in with no answer after 30 minutes is a missed check-in for Guardian.
  powerOut.runWeatherChecks(s);

  // Sprint 45, CC-216: no warning-sign answers by 11 AM nudges the caregiver on shift, or Guardian.
  signs.runSigns(s);
  // Sprint 45, CC-220: an advance-care record over a year old asks Guardian once whether it's still right.
  advance.runAdvanceCare(s);

  // Sprint 47, CC-365: a visit check-in with no choice after 3 days stays private, with one reminder to Elder.
  checkins.runCheckinDefaults(s);

  // CC-252: scheduled family chat messages go out when they're due.
  circle.runScheduled(s);

  // Sprint 48, CC-425: one gentle reminder a day after an important update, to each member who hasn't tapped Got it.
  chatX.runImportantReminders(s);
  // Sprint 48, CC-159: when the care plan changes, its version goes up and Elder is asked to look again.
  carePlan.runCarePlan(s);
  // Sprint 48, CC-348: break-glass access that ran out is noted in the log (it already stopped by time).
  breakGlass.runEmergencyExpiry(s);
  // Sprint 49, CC-445: summaries go out at the times each member chose. CC-430: deleted items go for good after 30 days.
  digest.runDigests(s);
  trash.runPurge(s);
  // Sprint 50, CC-462: two days ahead, Guardian hears once about a ride no one has said they'll give.
  rides.runRideChecks(s);
  // Sprint 65, CC-590: 15 minutes before Leave by, one quiet reminder to the driver.
  leave65.runLeaveBy(s);

  // Sprint 52, CC-440: one calm note 14 days before a vaccine is due.
  vaccines.runVaccineNotes(s);
  // Sprint 55, CC-533: one calm note three days before a date to remember, for members who turned them on.
  rememberDates.runDateNotes(s);
  // Sprint 56, CC-484: a dose change still waiting after 24 hours reminds the person who made it, once.
  second.runReminders(s);
  // Sprint 57, CC-506: an everyday aid's reminder, once on its day, to the person picked. CC-526: tonight's recap is kept.
  daily.runAidReminders(s);
  pastRecaps.runRecapSnapshot(s);
  // Sprint 58, CC-538: an untaken on-call offer lapses at 4 PM and Guardian is told once. CC-549: a finished month's
  // counts are kept once.
  onCall.runOnCall(s);
  monthRecap.runMonthRecap(s);
  // Sprint 59, CC-546: hellos older than 60 days leave the record.
  quiet59.runHellos(s);

  // CC-264: repeating rotas keep 8 weeks of shifts ahead.
  rota.topUp(s);

  // Elder's reminders (CC-39, CC-207): up to the limit Guardian set, with snooze, then they stop.
  runReminders(s);

  // CC-247: questions that waited for a visit join the next one booked.
  prn.attachWaiting(s);

  // Missed-dose escalation (CC-42, CC-43): caregiver first, then guardian. Yesterday's late-evening doses whose
  // escalation was still running at midnight carry on with the same timings, and so does a chain the app slept
  // through (CC-199). Keys name the day the dose was due, so nothing repeats across midnight.
  // Sprint 52, CC-501: nothing is chased while Elder is in hospital, and slots from the stay never come back as late.
  for (const d of [...followUpDoses(s), ...dosesFor(s)]) {
    if (d.log || hospital.pausedSlot(s, d.date, d.time)) continue;
    const th = doseThresholds(s, d.med);
    if (d.minutesLate >= th.caregiver) {
      pushAlert(s, {
        key: `dose-cg-${d.date}-${d.key}`, to: ["caregiver"], severity: d.med.critical ? "critical" : "warning",
        title: "You have a reminder from Circle Care",
        detail: `${d.med.name} ${d.med.strength} (${d.time}) hasn't been confirmed yet.`, link: "/app/caregiver",
      });
    }
    if (d.minutesLate >= th.guardian) {
      pushAlert(s, {
        key: `dose-g-${d.date}-${d.key}`, to: ["guardian"], severity: d.med.critical ? "critical" : "warning",
        title: "Circle Care needs your attention",
        detail: `${d.med.name} (${d.time}) is ${d.minutesLate} minutes overdue and still unconfirmed.${d.med.critical ? " This is a high-priority medication." : ""}`, link: "/app/guardian",
      });
    }
  }

  // CC-285 – CC-287: Elder's daily check-in call rings at her time, and once more 15 minutes later if nobody answers.
  // Unanswered calls raise no alert of their own: the missed check-in alert below goes out as usual.
  calls.runCalls(s);

  // Missed daily check-in (CC-52): one more prompt to the elder, then the guardian 15 minutes later. A window
  // that ends after midnight, or whose guardian prompt does, is followed up under the day it opened (CC-199).
  for (const w of checkinFollowUps(s)) {
    if (hospital.pausedSlot(s, w.date)) continue; // CC-501
    // The greeting follows the clock, so a prompt after midnight says "Hello", not "Good morning".
    pushAlert(s, { key: `checkin-elder-${w.date}`, to: ["elder"], severity: "info", title: "You have a reminder from Circle Care", detail: `${greeting(now)}, Elder. Tap “I'm OK” so Guardian knows you're fine.`, link: "/app/elder" });
    if (w.minutesPast > 15) {
      pushAlert(s, {
        key: `checkin-${w.date}`, to: ["guardian"], severity: "warning",
        title: "Circle Care needs your attention",
        detail: `Elder hasn't checked in ${w.date === today ? "today" : "last night"} (window ${s.settings.checkinWindow.start}–${s.settings.checkinWindow.end}). Consider calling her.`, link: "/app/guardian",
      });
    }
  }

  // Late caregiver check-in (CC-57).
  for (const sh of lateCheckins(s)) {
    pushAlert(s, {
      key: `late-${today}-${sh.id}`, to: ["guardian", "caregiver"], severity: "warning",
      title: "Circle Care needs your attention",
      detail: `${nameOf(s, sh.caregiverId)} hasn't checked in for the ${sh.start} shift.`, link: "/app/guardian/schedule",
    });
  }

  // SOS escalation chain (CC-48): next person every N minutes until acknowledged.
  const sos = activeSos(s);
  if (sos && sos.status === "active") {
    const elapsed = (now.getTime() - new Date(sos.startedAt).getTime()) / 60000;
    const order = away.escalationOrder(s); // CC-229: the backup takes Guardian's place while she's away
    const step = Math.min(order.length - 1, Math.floor(elapsed / s.settings.escalationDelayMin));
    if (step > sos.step) {
      sos.step = step;
      const who = nameOf(s, order[step]);
      pushAlert(s, {
        key: `sos-${sos.id}-step-${step}`, to: ["guardian", "caregiver"], severity: "critical",
        title: "Emergency alert from Circle Care",
        detail: `No one has responded yet. Now also alerting ${who}.`, link: "/app/sos",
      });
    }
  }

  // Requests waiting more than 24 hours get a reminder (CC-64).
  for (const a of s.approvals) {
    if (a.status === "pending" && now.getTime() - new Date(a.at).getTime() > 24 * 3600000) {
      pushAlert(s, { key: `approval-remind-${a.id}`, to: ["guardian"], severity: "info", title: "You have a reminder from Circle Care", detail: `“${a.title}” has been waiting for your decision for over a day.`, link: "/app/guardian/approvals" });
    }
  }

  // Suspicious-access detection (CC-35): bulk record views or repeated denials.
  const recent = (mins: number) => s.audit.filter((e) => now.getTime() - new Date(e.at).getTime() <= mins * 60000);
  const views = new Map<string, number>();
  const denials = new Map<string, number>();
  for (const e of recent(5)) if (e.action === "viewed" && e.actorId !== ELDER) views.set(e.actorId, (views.get(e.actorId) ?? 0) + 1);
  for (const e of recent(10)) if (e.action === "denied") denials.set(e.actorId, (denials.get(e.actorId) ?? 0) + 1);
  const bucket = Math.floor(now.getTime() / (10 * 60000));
  for (const [actorId, n] of views) {
    if (n >= 8) pushAlert(s, { key: `sec-bulk-${actorId}-${bucket}`, to: ["guardian"], severity: "warning", urgent: true, title: "Circle Care security notice", detail: `Unusual activity: ${nameOf(s, actorId)} opened ${n} parts of Elder's records in 5 minutes. If this wasn't expected, remove their access in Care circle.`, link: "/app/guardian/circle" });
  }
  for (const [actorId, n] of denials) {
    if (n >= 3) pushAlert(s, { key: `sec-deny-${actorId}-${bucket}`, to: ["guardian"], severity: "warning", urgent: true, title: "Circle Care security notice", detail: `${nameOf(s, actorId)} tried ${n} times to open information their role doesn't allow.`, link: "/app/guardian/circle" });
  }

  // Abnormal heart rate or blood oxygen (CC-86, CC-88): the guardian is told, if Elder shares readings.
  if (s.settings.vitals.shareWithGuardian) {
    const readings = readingsFor(today, now, s.settings.vitals.intervalMin, s.health.overrides);
    for (const e of detectEvents(readings, s.settings.vitals.thresholds)) {
      const o = s.health.overrides.find((x) => x.at === e.at);
      pushAlert(s, {
        // A reading outside Elder's thresholds still comes at once in quiet hours (CC-208).
        key: `vital-${e.metric}-${e.at}`, to: ["guardian"], severity: e.kind === "high" || e.kind === "low" ? "warning" : "info", urgent: e.kind === "high" || e.kind === "low",
        title: "Circle Care health notice",
        detail: `${e.label} at ${fmtTime(e.at)}. Open Health to see the trend.`, link: "/app/guardian/health",
      }, o?.addedAt ?? e.at);
    }
  }

  // Low medicine supply (CC-121): one alert per bottle, and an orange refill entry on the
  // Calendar 3 days before it runs out. Asking for or picking up a refill stops repeats.
  for (const { med, days, refillOn } of lowSupply(s)) {
    const bottle = bottleOf(med);
    pushAlert(s, {
      key: `supply-${med.id}-${bottle}`, to: ["guardian", "caregiver"], severity: "warning",
      title: "You have a reminder from Circle Care",
      detail: `${med.name}: ${days} ${days === 1 ? "day" : "days"} left. Request a refill from ${med.supply!.pharmacy ?? "the pharmacy"}.`, link: "/app/guardian/meds",
    });
    const id = autoRefillId(med);
    const mine = s.appointments.find((a) => a.id === id);
    // Resumed after a pause: bring back an entry Circle Care cancelled (never one a person cancelled).
    if (mine?.status === "cancelled" && mine.autoCancelled) { mine.status = "scheduled"; mine.date = refillOn; mine.autoCancelled = undefined; }
    const covered = s.appointments.some((a) => a.id === id || (a.kind === "refill" && a.status === "scheduled" && a.medIds.includes(med.id) && a.date >= today && a.date <= refillOn));
    if (!covered) {
      s.appointments.push({
        id, date: refillOn, time: "10:00", durationMin: 15, kind: "refill", title: `Refill ${med.name}`,
        provider: med.supply!.pharmacy ?? "Pharmacy", location: "Call or use the pharmacy app", medIds: [med.id],
        prep: `About ${days} days of ${med.name} left. Added automatically 3 days before it runs out.`, status: "scheduled", createdBy: "system",
      });
      apptPrivacy.applyClinicPrivacy(s, s.appointments.at(-1)!); // Sprint 49, CC-109
    }
  }

  // A paused or removed medicine doesn't need its automatic refill entry (CC-121).
  for (const a of s.appointments) {
    if (!a.id.startsWith("appt-auto-") || a.status !== "scheduled") continue;
    const med = s.meds.find((m) => a.medIds.includes(m.id));
    if (!med || med.paused) { a.status = "cancelled"; a.autoCancelled = true; }
  }

  // Daily check-ins (CC-142): at most one gentle reminder a day, only if Elder added nothing.
  // CC-129: not on a day Elder said she's resting or away.
  if (nowMin >= toMin("19:00") && !hasLoggedToday(s) && !currentQuiet(s)) {
    pushAlert(s, { key: `daily-elder-${today}`, to: ["elder"], severity: "info", title: "You have a reminder from Circle Care", detail: "If you like, tap how you feel, your water and your meals. You can skip it.", link: "/app/elder" });
  }
  // No meals logged for two days (CC-143): a gentle note to Guardian, only while Elder shares check-ins.
  if (dailyShared(s) && mealsGap(s) && !currentQuiet(s)) {
    pushAlert(s, { key: `meals-${today}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: "Elder hasn't logged meals for 2 days. A quick call might help.", link: "/app/guardian/health#wellbeing" });
  }

  // Evening recap (CC-191): one notification for Guardian at 7 PM, with no health details on the lock screen.
  // Skipped for the day when she turned it off or her quiet hours cover 7 PM. If the app first runs later that
  // evening, it catches up until 11 PM, but never inside quiet hours (Review F4-3, F4-13). The card shows either way.
  if (s.settings.recapNotify !== false && nowMin >= toMin(RECAP_NOTIFY_AT) && nowMin < toMin(RECAP_LAST_CALL) && !inQuietHours(s.settings.quietHours, toMin(RECAP_NOTIFY_AT)) && !inQuietHours(s.settings.quietHours, nowMin)) {
    pushAlert(s, { key: `recap-${today}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: "Your evening recap is ready.", link: "/app/guardian#recap" });
  }

  // Time-bound access ends automatically (CC-25).
  for (const m of s.members) {
    if (m.expiresOn && m.status === "active" && m.expiresOn < today) {
      m.status = "revoked";
      leaveChat(s, m.id);
      audit(s, "system", "removed", `${m.name}'s access (time limit ended)`);
      // Sprint 61, CC-567: private notes don't outlive the account's access.
      notes61.dropNotesOf(s, m.id);
      // Sprint 65: nor does their rest check, and Elder's food and moving notes stop naming them.
      rest.dropRestOf(s, m.id);
      food.dropFromFood(s, m.id);
      moves.dropFromMoves(s, m.id);
    }
  }

  // CC-209, CC-210: the Help board's 24-hour notice and "Did this happen?" question.
  help.runHelp(s);

  // CC-213, CC-214: the coming-home plan's day-before notice, follow-up reminder and archive.
  plans.runPlans(s);

  // CC-218: one reminder to whoever went, two days after a visit with no notes.
  visitNotes.runVisitNotes(s);

  // Sprint 62, CC-577: a reminder someone asked for after adding a medicine, task or visit, as an ordinary alert.
  reminders62.runItemReminders(s);

  // CC-227: a call's follow-up: a reminder the day before, then Guardian hears if it's past its day.
  callLog.runCalls(s);

  // CC-132: a resolved scam report's photo is removed after 30 days.
  scams.runScams(s);

  // Sprint 41, CC-171: one reminder each to Guardian and the caregiver, 30 days before a credential expires.
  credentials.runCredentials(s);

  // Sprint 41, CC-157: calm reminders 60, 30 and 7 days before a document's renewal date.
  renewals.runRenewals(s);
  // Sprint 41, CC-141: 10 minutes before a weekly call, its caller gets a reminder (it waits for quiet hours).
  weekly.runWeeklyCalls(s);

  // Sprint 45, CC-223 – CC-225: text invites lapse, SOS and request texts go out, and the 6 PM evening note.
  // After the help rules, so a request posted this turn is texted this turn.
  texting.runTexts(s);

  // Sprint 55, CC-523, CC-533: calm notes held in quiet hours go out when they end (Guardian's in her summary).
  releaseCalmNotes(s);
  // CC-208: when quiet hours end, what waited overnight goes out as one morning summary.
  releaseHeld(s);

  // CC-199 review: the next run can tell which of yesterday's steps came due while the app was asleep.
  s.lastRunAt = now.toISOString();
}

/**
 * The rules engine's 15 second tick (CC-195). It re-runs the time-based rules and keeps the same state object
 * when nothing changed, so a quiet tick neither re-renders nor saves.
 */
export function tick(prev: State): State {
  const draft = structuredClone(prev);
  evaluate(draft);
  return JSON.stringify(draft) === JSON.stringify(prev) ? prev : draft;
}

function useStoreState(initial: State) {
  const [state, setState] = useState<State>(initial);
  const viewed = useRef<Record<string, number>>({});
  const latest = useRef(state);
  latest.current = state;

  // Encrypted save (CC-26), started as soon as the state changes (CC-195). Also saved when the page is hidden or closed.
  // A state taken from another tab unchanged is already stored, so it isn't written back (that would ping-pong).
  const fromOtherTab = useRef<State | null>(null);
  useEffect(() => {
    if (state === fromOtherTab.current) { saver.seen(state); return; }
    saver.changed(state).catch(() => {});
  }, [state]);
  // CC-243: two tabs (two people on one device in the demo) see each other's changes. Doses are reconciled so the
  // first mark wins and the second person is told; this tab keeps its own persona.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STATE_KEY || !e.newValue) return;
      readStored().then((incoming) => {
        if (!incoming || incoming.version !== STATE_VERSION) return;
        setState((prev) => {
          const merged = safer.mergeFromOtherTab(prev, incoming);
          fromOtherTab.current = safer.sameAsIncoming(merged, incoming) ? merged : null;
          return merged;
        });
      }).catch(() => {});
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => saveWhenPageGoes(() => { saver.flush().catch(() => {}); }), []);
  // Sprint 22: photos that were replaced, removed or aged out are deleted from the device, then crossed off.
  useEffect(() => {
    const ids = state.filesToDelete ?? [];
    if (!ids.length || !cryptoAvailable()) return;
    Promise.all(ids.map((id) => deleteFile(id).catch(() => {}))).then(() => {
      setState((prev) => ({ ...prev, filesToDelete: (prev.filesToDelete ?? []).filter((x) => !ids.includes(x)) }));
    });
  }, [state.filesToDelete]);
  // Screens that show time (a dose coming due, "5 min ago") re-render on the tick even when the state is unchanged.
  const [, setBeat] = useState(0);

  const update = useCallback((fn: Updater) => {
    setState((prev) => {
      const draft = structuredClone(prev);
      // Sprint 47, CC-385: while Elder previews what someone else sees, nothing changes. The refusal is logged.
      const preview = getPreview();
      if (preview) {
        audit(draft, prev.elderId ?? ELDER, "denied", `a change while previewing what ${nameOf(prev, preview.memberId)} sees`);
        return draft;
      }
      fn(draft);
      evaluate(draft);
      return draft;
    });
  }, []);
  /** Changes that are allowed during a preview: only opening it, which is logged. */
  const updateAlways = useCallback((fn: Updater) => {
    setState((prev) => { const draft = structuredClone(prev); fn(draft); evaluate(draft); return draft; });
  }, []);

  // Tick the rules engine so time-based escalations fire while the app is open.
  useEffect(() => {
    setState(tick);
    const t = setInterval(() => { setState(tick); setBeat((b) => b + 1); }, 15000);
    return () => clearInterval(t);
  }, []);

  const me = meId(state.persona);

  const actions = useMemo(() => {
    const actor = (s: State) => meId(s.persona);
    /** Permission check (CC-19): refused actions change nothing and are written to the audit log. */
    const guard = (s: State, action: Action, resource: Resource, who = actor(s)) => {
      if (can(s, who, action, resource)) return true;
      audit(s, who, "denied", `${action} ${resource}`);
      return false;
    };
    return {
      // Sprint 53, CC-466: someone else signing in on this device drops the last person's kept drafts.
      setPersona: (p: Persona | null) => update((s) => { if (p !== s.persona) clearDrafts(p ? meId(p) : undefined); s.persona = p; }),
      signIn: (p: Persona) => update((s) => {
        s.signedIn[p] = true;
        s.persona = p;
        audit(s, meId(p), "signed in", "Circle Care");
      }),
      signOut: (p: Persona) => update((s) => { s.signedIn[p] = false; clearDrafts(); audit(s, meId(p), "signed out", "Circle Care"); }),
      /** CC-27: sign out on every device. In production this revokes all server sessions and push tokens. */
      signOutEverywhere: () => update((s) => {
        clearDrafts(); // CC-466
        for (const p of Object.keys(s.signedIn) as Persona[]) s.signedIn[p] = false;
        audit(s, actor(s), "signed out", "all devices");
        pushAlert(s, { to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, actor(s))} signed out of Circle Care on all devices.` });
      }),
      lockedOut: (p: Persona) => update((s) => {
        pushAlert(s, { to: [p], severity: "warning", urgent: true, title: "Circle Care security notice", detail: "Sign-in was locked for 15 minutes after 5 incorrect codes. If this wasn't you, change your password." });
        audit(s, meId(p), "denied", "sign-in (5 incorrect codes)");
      }),
      resetDemo: () => { setState(seed()); viewed.current = {}; },
      /** CC-33: close the circle and delete its data from this device, including the encryption key. */
      closeCircle: async () => {
        if (!can(latest.current, meId(latest.current.persona), "delete", "data")) { update((s) => { audit(s, actor(s), "denied", "delete data"); }); return; }
        // No save may land while the data and key are wiped, or it could bring the circle back (CC-195).
        saver.pause();
        try {
          await wipeDevice([STATE_KEY]);
          try {
            const log = JSON.parse(localStorage.getItem("circle-care-deletions") ?? "[]") as string[];
            localStorage.setItem("circle-care-deletions", JSON.stringify([...log, new Date().toISOString()]));
          } catch { /* ignore */ }
          setState(seed());
          viewed.current = {};
        } finally {
          saver.resume();
        }
      },
      skipAhead: (min: number) => update((s) => { s.clockOffsetMin += min; }),
      simulate: (what: "late-caregiver" | "missed-checkin" | "missed-dose" | "suspicious-access" | "old-request" | "heart-rate" | "oxygen" | "low-supply" | "no-meals" | "nothing-logged") => update((s) => {
        if (what === "low-supply") {
          // CC-121 demo: Metformin down to 7 days (2 a day) on a fresh count.
          const m = s.meds.find((x) => x.id === "med-metformin")!;
          m.supply = { perDose: 1, pharmacy: "Fog City Pharmacy", count: 14, countedAt: clock(s).toISOString(), requestedAt: undefined };
          return;
        }
        if (what === "no-meals") {
          // CC-143 demo: no meals logged yesterday or the day before.
          for (const d of [1, 2]) {
            const date = ymd(addDays(clock(s), -d));
            const at = clock(s).toISOString();
            s.dailyLogs = [...s.dailyLogs.filter((l) => l.date !== date), { ...(s.dailyLogs.find((l) => l.date === date) ?? { date, water: 0, updatedAt: at }), meals: [] }];
          }
          s.alerts = s.alerts.filter((a) => a.key !== `meals-${todayOf(s)}`);
          // The note waits until 9 AM, so the demo moves the clock there when it's earlier.
          const min = minutesOfDay(clock(s));
          if (min < toMin("09:00")) s.clockOffsetMin += toMin("09:00") - min;
          return;
        }
        if (what === "nothing-logged") {
          // CC-142 demo: Elder hasn't added anything today, and it's 7 PM.
          s.dailyLogs = s.dailyLogs.filter((l) => l.date !== todayOf(s));
          s.alerts = s.alerts.filter((a) => a.key !== `daily-elder-${todayOf(s)}`);
          const min = minutesOfDay(clock(s));
          if (min < toMin("19:00")) s.clockOffsetMin += toMin("19:00") - min;
          return;
        }
        if (what === "heart-rate" || what === "oxygen") {
          const now = clock(s);
          const latest = readingsFor(todayOf(s), now, s.settings.vitals.intervalMin, s.health.overrides).at(-1);
          if (!latest) return;
          s.health.overrides = s.health.overrides.filter((o) => o.at !== latest.at);
          s.health.overrides.push(what === "heart-rate" ? { at: latest.at, hr: latest.hr + 38, addedAt: now.toISOString() } : { at: latest.at, spo2: 88, addedAt: now.toISOString() });
          return;
        }
        const today = todayOf(s);
        const nowMin = minutesOfDay(clock(s));
        if (what === "late-caregiver") {
          const v = todayVisit(s);
          if (v) { v.checkIn = undefined; v.checkOut = undefined; }
          const sh = s.shifts.find((x) => x.id === v?.shiftId) ?? s.shifts[0];
          sh.start = hm(new Date(clock(s).getTime() - 25 * 60000));
          if (toMin(sh.end) <= nowMin) sh.end = hm(new Date(clock(s).getTime() + 4 * 60 * 60000));
          s.alerts = s.alerts.filter((a) => !a.key?.startsWith(`late-${today}`));
        }
        if (what === "missed-checkin") {
          s.checkins = s.checkins.filter((c) => c.date !== today);
          s.settings.checkinWindow = { start: hm(new Date(clock(s).getTime() - 150 * 60000)), end: hm(new Date(clock(s).getTime() - 30 * 60000)) };
          s.alerts = s.alerts.filter((a) => a.key !== `checkin-${today}` && a.key !== `checkin-elder-${today}`);
        }
        if (what === "missed-dose") {
          const lis = s.meds.find((m) => m.id === "med-lisinopril")!;
          lis.times = [hm(new Date(clock(s).getTime() - 70 * 60000))];
          s.doses = s.doses.filter((d) => !(d.medId === lis.id && d.date === today));
        }
        if (what === "suspicious-access") {
          for (const r of ["medications", "dose history", "care notes", "documents", "emergency card", "activity feed", "schedule", "care plan", "discharge summary"]) audit(s, FAMILY, "viewed", r);
        }
        if (what === "old-request") {
          const p = s.approvals.find((a) => a.status === "pending");
          if (p) p.at = new Date(clock(s).getTime() - 26 * 3600000).toISOString();
        }
      }),
      logView: (resource: string) => {
        if (Date.now() - (viewed.current[resource] ?? 0) < 10 * 60000) return;
        viewed.current[resource] = Date.now();
        update((s) => { if (s.persona) audit(s, actor(s), "viewed", resource); });
      },
      recordDose: (medId: string, time: string, status: DoseStatus, reason?: string, date?: string) => update((s) => logDose(s, actor(s), medId, time, status, reason, date)),
      /** CC-243: Guardian, or whoever marked it, changes a dose's status; the first entry stays in history. */
      correctDose: (doseId: string, status: DoseStatus, reason?: string) => update((s) => { safer.correctDose(s, actor(s), doseId, status, reason); }),
      /** CC-244: take back a mark made by mistake, within 10 minutes. */
      undoDose: (doseId: string) => update((s) => { safer.undoDose(s, actor(s), doseId); }),
      /** CC-246: stop a medicine for good, or restart a stopped one. */
      stopMed: (medId: string, reason?: string) => update((s) => { safer.stopMed(s, actor(s), medId, reason); }),
      restartMed: (medId: string) => update((s) => { safer.restartMed(s, actor(s), medId); }),
      /** CC-248: the Safer Doses demo scenario, with labelled dummy profiles. */
      loadSaferDoses: () => update((s) => { safer.loadSaferDosesDemo(s); }),
      /** CC-242: one dose of an as-needed medicine. Never blocked; a warning goes to Guardian. Returns the dose. */
      recordPrn: (medId: string) => update((s) => { prn.recordPrn(s, actor(s), medId); }),
      /** CC-247: put an as-needed warning on the next visit's question list, or the waiting list. */
      askAtVisit: (prnId: string) => update((s) => { prn.askAtVisit(s, actor(s), prnId); }),
      /** CC-207: Elder snoozes a reminder for 15 minutes. */
      snoozeDose: (medId: string, time: string, date?: string) => update((s) => { snoozeReminder(s, actor(s), medId, time, date); }),
      verifyDose: (medId: string, time: string) => update((s) => {
        if (!guard(s, "write", "doses")) return;
        const d = s.doses.find((d) => d.medId === medId && d.date === todayOf(s) && d.time === time);
        if (d) d.verified = true;
      }),
      saveMed: (med: Medication, isNew: boolean) => update((s) => { if (!second.holdIfNeeded(s, actor(s), med, isNew)) saveMedication(s, actor(s), med, isNew); }),
      requestMedChange: (med: Medication, reason: string) => update((s) => { requestMedication(s, actor(s), med, reason); }),
      decide: (id: string, approve: boolean, note?: string) => update((s) => {
        if (!guard(s, "approve", "approvals")) return;
        const a = s.approvals.find((x) => x.id === id);
        if (!a) return;
        // Sprint 41, CC-171: a swap to a caregiver with an expired credential isn't approved; the request stays open.
        if (approve && a.kind === "shift-swap" && credentials.shiftBlock(s, a.payload?.to as string | undefined)) { audit(s, GUARDIAN, "denied", `approve ${a.title}`); return; }
        a.status = approve ? "approved" : "declined";
        a.decidedAt = clock(s).toISOString();
        a.note = note;
        a.elderSeen = false;
        if (approve) {
          const p = a.payload ?? {};
          if (a.kind === "med-change" && p.med) {
            const med = p.med as Medication;
            const i = s.meds.findIndex((m) => m.id === med.id);
            // Keep today's pill count: the request was made against an older copy of the medicine (CC-120).
            if (i >= 0) s.meds[i] = { ...rebaseSupply(s, s.meds[i], withCurrentSupply(med, s.meds[i])), history: [...s.meds[i].history, { at: a.decidedAt, by: GUARDIAN, change: `${a.title} (requested by ${nameOf(s, a.requestedBy)})` }] };
          }
          if (a.kind === "med-change" && p.medId) {
            const med = s.meds.find((m) => m.id === p.medId);
            if (med) {
              med.times = med.times.map((t) => (t === p.from ? (p.to as string) : t));
              med.history.push({ at: a.decidedAt, by: GUARDIAN, change: `${a.title} (requested by ${nameOf(s, a.requestedBy)})` });
            }
          }
          if (a.kind === "member" && p.memberId) {
            const m = s.members.find((m) => m.id === p.memberId);
            if (m && m.status === "pending") m.status = "active";
          }
          if (a.kind === "shift-swap" && p.shiftId) {
            const sh = s.shifts.find((x) => x.id === p.shiftId);
            if (sh) sh.caregiverId = p.to as string;
          }
          // CC-265: a swap on a rota shift changes just that shift, and its tasks go with it (CC-266).
          if (a.kind === "shift-swap" && p.rotaShiftId) rota.applySwap(s, p.rotaShiftId as string, p.to as string);
        }
        pushAlert(s, { to: ["caregiver"], severity: "info", title: "You have an update in Circle Care", detail: `Guardian ${a.status} your request: ${a.title}`, link: "/app/caregiver" });
        // CC-350: a medicine change's title names the medicine, so the log keeps a reference instead.
        const medId = (a.payload?.med as Medication | undefined)?.id ?? (a.payload?.medId as string | undefined);
        audit(s, GUARDIAN, approve ? "approved" : "declined", a.kind === "med-change" ? `a change request for ${ref("med", medId)}` : a.title);
      }),
      elderSeen: (id: string) => update((s) => { const a = s.approvals.find((x) => x.id === id); if (a) a.elderSeen = true; }),
      elderAsk: (id: string, q: string) => update((s) => {
        if (actor(s) !== ELDER) { audit(s, actor(s), "denied", "ask about a decision"); return; }
        const a = s.approvals.find((x) => x.id === id);
        if (!a) return;
        a.elderQuestion = q;
        a.elderSeen = true;
        pushAlert(s, { to: ["guardian"], severity: "info", title: "You have a new message in Circle Care", detail: `Elder has a question about “${a.title}”: ${q}`, link: "/app/guardian/approvals" });
      }),
      /** CC-48: the elder can suggest a change to who is alerted first. */
      elderSuggest: (text: string) => update((s) => {
        if (actor(s) !== ELDER) { audit(s, actor(s), "denied", "suggest SOS-list change"); return; }
        pushAlert(s, { to: ["guardian"], severity: "info", title: "You have a new message in Circle Care", detail: `Elder suggested a change to her SOS list: “${text}”`, link: "/app/guardian/circle" });
        audit(s, ELDER, "created", "a suggestion about the SOS list");
      }),
      completeTask: (taskId: string, note?: string) => update((s) => {
        if (!guard(s, "write", "tasks")) return;
        const today = todayOf(s);
        s.taskLogs = s.taskLogs.filter((l) => !(l.taskId === taskId && l.date === today));
        s.taskLogs.push({ taskId, date: today, by: actor(s), at: clock(s).toISOString(), note });
      }),
      undoTask: (taskId: string) => update((s) => { if (guard(s, "write", "tasks")) s.taskLogs = s.taskLogs.filter((l) => !(l.taskId === taskId && l.date === todayOf(s))); }),
      addTask: (t: Omit<CareTask, "id">) => update((s) => {
        if (!guard(s, "write", "tasks")) return;
        const id = uid("t");
        // Sprint 48, CC-417: the time it was added, for "Since you were last here".
        s.tasks.push({ ...t, id, createdAt: clock(s).toISOString() });
        audit(s, actor(s), "created", `task ${ref("task", id)}`);
      }),
      elderCheckin: (mood?: string) => update((s) => {
        if (actor(s) !== ELDER) { audit(s, actor(s), "denied", "check in for Elder"); return; }
        // CC-287: the same record as a check-in by phone; after a missed call, Guardian gets the all-clear.
        calls.recordCheckin(s, "app", mood);
      }),
      sosStart: (via: "app" | "sms-fallback" = "app") => update((s) => {
        if (activeSos(s)) return;
        const e = { id: uid("sos"), startedAt: clock(s).toISOString(), status: "active" as const, step: 0, via };
        s.sos.push(e);
        pushAlert(s, { key: `sos-${e.id}-step-0`, to: ["guardian", "caregiver"], severity: "critical", title: "Emergency alert from Circle Care", detail: `Elder pressed SOS. Alerting ${nameOf(s, away.escalationOrder(s)[0])} first.`, link: "/app/sos" });
      }),
      sosAcknowledge: () => update((s) => {
        if (!guard(s, "respond", "sos")) return;
        const e = activeSos(s);
        if (!e || e.status !== "active") return;
        e.status = "acknowledged";
        e.responderId = actor(s);
        e.acknowledgedAt = clock(s).toISOString();
        pushAlert(s, { to: ["elder", "guardian", "caregiver"], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, e.responderId)} is responding to Elder's SOS.`, link: "/app/sos" });
      }),
      sosResolve: (outcome: string) => update((s) => {
        if (!can(s, actor(s), "write", "sos") && !guard(s, "respond", "sos")) return;
        const e = activeSos(s);
        if (!e) return;
        e.status = "resolved";
        e.resolvedAt = clock(s).toISOString();
        e.outcome = outcome;
        e.responderId ??= actor(s);
      }),
      visitCheckIn: (manualReason?: string) => update((s) => {
        const by = actor(s);
        if (s.members.find((m) => m.id === by)?.role !== "pro") { audit(s, by, "denied", "visit check-in"); return; }
        let v = todayVisit(s, by);
        if (!v) {
          const sh = s.shifts.find((x) => x.caregiverId === by) ?? s.shifts[0];
          v = { id: uid("visit"), shiftId: sh.id, caregiverId: by, date: todayOf(s) };
          s.visits.push(v);
        }
        v.checkIn = clock(s).toISOString();
        v.checkOut = undefined;
        v.manualReason = manualReason;
        audit(s, by, "viewed", "today's care plan");
      }),
      // CC-257: what Caregiver noticed is saved first, while she's still on shift, as its own record.
    submitHandoff: (h: HandoffInput, change?: ChangeInput) => update((s) => {
        if (!guard(s, "write", "handoffs")) return;
        const by = actor(s), v = todayVisit(s, by);
        if (!v) return;
        const note = change ? noticed.noteAtHandoff(s, by, change) : null;
        v.checkOut = clock(s).toISOString();
        const id = uid("ho");
        s.handoffs.push({ ...h, id, visitId: v.id, by, at: clock(s).toISOString() });
        if (note) noticed.linkHandoff(s, note.id, id);
        audit(s, by, "created", "a shift hand-off");
      }),
      acknowledgeHandoff: (id: string) => update((s) => {
        if (!guard(s, "read", "handoffs")) return;
        const h = s.handoffs.find((x) => x.id === id);
        if (h) { h.acknowledgedBy = actor(s); h.acknowledgedAt = clock(s).toISOString(); }
      }),
      saveShift: (sh: Shift) => update((s) => {
        if (!guard(s, "write", "schedule")) return;
        const i = s.shifts.findIndex((x) => x.id === sh.id);
        // Sprint 41, CC-171: nobody with an expired credential goes on a new shift; one they already have stays.
        if (sh.caregiverId && sh.caregiverId !== s.shifts[i]?.caregiverId && credentials.shiftBlock(s, sh.caregiverId)) return;
        if (i >= 0) s.shifts[i] = sh; else s.shifts.push(sh);
        if (sh.caregiverId && !sh.accepted) pushAlert(s, { to: ["caregiver"], severity: "info", title: "You have a new shift in Circle Care", detail: `Guardian offered you a shift, ${sh.start}–${sh.end}.`, link: "/app/caregiver/schedule" });
      }),
      acceptShift: (id: string) => update((s) => { const sh = s.shifts.find((x) => x.id === id); if (sh && sh.caregiverId === actor(s)) sh.accepted = true; }),
      requestSwap: (shiftId: string, to: string, reason: string) => update((s) => {
        if (!guard(s, "propose", "schedule")) return;
        const sh = s.shifts.find((x) => x.id === shiftId);
        if (!sh) return;
        s.approvals.push({ id: uid("ap"), kind: "shift-swap", title: `Swap ${sh.start}–${sh.end} shift to ${nameOf(s, to)}`, detail: reason || "No reason given.", requestedBy: actor(s), at: clock(s).toISOString(), status: "pending", payload: { shiftId, to } });
        pushAlert(s, { to: ["guardian"], severity: "info", title: "You have a new request in Circle Care", detail: `${nameOf(s, actor(s))} asked to swap a shift with ${nameOf(s, to)}.`, link: "/app/guardian/approvals" });
        audit(s, actor(s), "created", `a shift-swap request to ${nameOf(s, to)}`);
      }),
      /** CC-265: ask Guardian to swap one rota shift. */
      requestRotaSwap: (shiftId: string, to: string, reason: string) => update((s) => {
        if (!guard(s, "propose", "schedule")) return;
        const sh = s.rota?.shifts.find((x) => x.id === shiftId);
        if (!sh || sh.caregiverId !== actor(s)) return;
        s.approvals.push({ id: uid("ap"), kind: "shift-swap", title: `Swap the ${fmtShortDay(sh.date)} ${sh.start}–${sh.end} shift to ${nameOf(s, to)}`, detail: reason || "No reason given.", requestedBy: actor(s), at: clock(s).toISOString(), status: "pending", payload: { rotaShiftId: shiftId, to } });
        pushAlert(s, { to: ["guardian"], severity: "info", title: "You have a new request in Circle Care", detail: `${nameOf(s, actor(s))} asked to swap a shift with ${nameOf(s, to)}.`, link: "/app/guardian/approvals" });
        audit(s, actor(s), "created", `a shift-swap request to ${nameOf(s, to)}`);
      }),
      // Sprint 28: Shift Patterns & Coverage (CC-264 – CC-271).
      createPattern: (input: PatternInput) => update((s) => { rota.createPattern(s, actor(s), input); }),
      endPattern: (id: string) => update((s) => { rota.endPattern(s, actor(s), id); }),
      changeRotaShift: (id: string, scope: "one" | "after", ch: ShiftChange) => update((s) => { rota.changeShift(s, actor(s), id, scope, ch); }),
      doneShiftTask: (id: string, done: boolean) => update((s) => { rota.doneShiftTask(s, actor(s), id, done); }),
      markUnavailable: (dates: string[], reason?: string) => update((s) => { rota.markUnavailable(s, actor(s), dates, reason); }),
      unmarkUnavailable: (id: string) => update((s) => { rota.unmarkUnavailable(s, actor(s), id); }),
      postGap: (shiftId: string, audience?: string[]) => update((s) => { rota.postGap(s, actor(s), shiftId, audience); }),
      askToCover: (shiftId: string, to: string) => update((s) => { rota.askToCover(s, actor(s), shiftId, to); }),
      answerCover: (shiftId: string, yes: boolean) => update((s) => { rota.answerCover(s, actor(s), shiftId, yes); }),
      addTemplateItem: (type: ShiftType, title: string, medicines?: boolean) => update((s) => { rota.addTemplateItem(s, actor(s), type, title, medicines); }),
      removeTemplateItem: (id: string) => update((s) => { rota.removeTemplateItem(s, actor(s), id); }),
      moveTemplateItem: (id: string, dir: -1 | 1) => update((s) => { rota.moveTemplateItem(s, actor(s), id, dir); }),
      loadShiftPatterns: () => update((s) => { rota.loadShiftPatternsDemo(s); }),
      // Sprint 32: Breaks & Training (CC-279 to CC-284)
      setBreak: (input: breaks.BreakInput) => update((s) => { breaks.setBreak(s, actor(s), input); }),
      deleteBreak: () => update((s) => { breaks.deleteBreak(s, actor(s)); }),
      keepBreakWeek: (weekId: string) => update((s) => { breaks.keepWeek(s, actor(s), weekId); }),
      moveBreakWeek: (weekId: string, input: breaks.MoveInput) => update((s) => { breaks.moveWeek(s, actor(s), weekId, input); }),
      skipBreakWeek: (weekId: string) => update((s) => { breaks.skipWeek(s, actor(s), weekId); }),
      seenBreakSummary: (weekId: string) => update((s) => { breaks.seenBreakSummary(s, actor(s), weekId); }),
      flagTraining: (taskId: string) => update((s) => { training.flagTraining(s, actor(s), taskId); }),
      unflagTraining: (taskId: string) => update((s) => { training.unflagTraining(s, actor(s), taskId); }),
      recordShown: (taskId: string, personId: string, date: string) => update((s) => { training.recordShown(s, actor(s), taskId, personId, date); }),
      removeShown: (taskId: string, personId: string) => update((s) => { training.removeShown(s, actor(s), taskId, personId); }),
      saveHowTo: (taskId: string, input: { text: string; link?: string }) => update((s) => { training.saveHowTo(s, actor(s), taskId, input); }),
      removeHowTo: (taskId: string) => update((s) => { training.removeHowTo(s, actor(s), taskId); }),
      shareTraining: (apptId: string, qid: string, shared: boolean) => update((s) => { questions.shareTraining(s, actor(s), apptId, qid, shared); }),
      addNote: (text: string, visibility: "everyone" | "guardian") => update((s) => {
        if (!guard(s, "write", visibility === "guardian" ? "notes.private" : "notes")) return;
        s.notes.push({ id: uid("n"), by: actor(s), at: clock(s).toISOString(), text, visibility });
      }),
      addDoc: (doc: Pick<CareDoc, "name" | "kind" | "size" | "fileId" | "mime">) => update((s) => {
        if (!guard(s, "write", doc.kind === "Legal authority" ? "docs.legal" : "docs")) return;
        const id = uid("d");
        s.docs.push({ ...doc, id, by: actor(s), at: clock(s).toISOString(), status: doc.kind === "Legal authority" ? "pending" : undefined });
        audit(s, actor(s), "created", `document ${ref("doc", id)}`);
        if (doc.kind === "Legal authority") pushAlert(s, { to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `We received “${doc.name}”. Our review team usually responds within one business day.` });
      }),
      /** CC-24: trust & safety review of legal-authority documents. */
      reviewDoc: (id: string, ok: boolean, reason?: string) => update((s) => {
        if (!guard(s, "review", "docs.legal", "trust-safety")) return;
        const d = s.docs.find((x) => x.id === id);
        if (!d) return;
        d.status = ok ? "verified" : "rejected";
        d.rejectReason = ok ? undefined : reason;
        const g = s.members.find((m) => m.id === d.by);
        if (g && ok) g.verification = "verified";
        audit(s, "trust-safety", ok ? "approved" : "declined", `legal document ${ref("doc", d.id)}`);
        pushAlert(s, { to: ["elder", "guardian"], severity: "info", title: "Update from Circle Care", detail: ok ? `${g?.short ?? "The guardian"}'s legal authority was verified.` : `“${d.name}” couldn't be verified: ${reason}. Please upload a new copy.`, link: "/app/guardian/notes" });
      }),
      /** CC-96: guardian adds or edits a medication-related appointment. */
      saveAppointment: (a: Omit<Appointment, "id" | "createdBy" | "status"> & { id?: string }) => update((s) => {
        if (!guard(s, "write", "appointments")) return;
        const i = a.id ? s.appointments.findIndex((x) => x.id === a.id) : -1;
        if (i >= 0) {
          s.appointments[i] = { ...s.appointments[i], ...a, id: s.appointments[i].id };
          audit(s, actor(s), "updated", `appointment ${ref("appt", s.appointments[i].id)}`);
        } else {
          const id = uid("appt");
          s.appointments.push({ ...a, id, createdBy: actor(s), status: "scheduled" });
          apptPrivacy.applyClinicPrivacy(s, s.appointments.at(-1)!); // Sprint 49, CC-109
          audit(s, actor(s), "created", `appointment ${ref("appt", id)}`);
          if (a.escortId && a.escortId !== actor(s)) {
            const who = s.members.find((m) => m.id === a.escortId);
            const to: Persona[] = who?.role === "pro" ? ["caregiver"] : [];
            if (to.length) pushAlert(s, { to, severity: "info", title: "You have an update in Circle Care", detail: `Guardian asked you to take Elder to “${a.title}” on ${a.date} at ${fmtTime(a.time)}.` });
          }
        }
        pushAlert(s, { to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `New appointment: ${a.title} on ${a.date} at ${fmtTime(a.time)}.` });
      }),
      setAppointmentStatus: (id: string, status: Appointment["status"]) => update((s) => {
        if (!guard(s, "write", "appointments")) return;
        const a = s.appointments.find((x) => x.id === id);
        if (a) { a.status = status; audit(s, actor(s), "updated", `appointment ${ref("appt", a.id)} (${status})`); }
      }),
      recordRefill: (medId: string, count: number) => update((s) => everyday.recordRefill(s, actor(s), medId, count)),
      requestRefill: (medId: string) => update((s) => everyday.requestRefill(s, actor(s), medId)),
      logDaily: (patch: everyday.DailyPatch) => update((s) => everyday.logDaily(s, actor(s), patch)),
      setDailySharing: (on: boolean) => update((s) => everyday.setDailySharing(s, actor(s), on)),
      sendChat: (text: string, via?: "voice") => update((s) => { everyday.sendChat(s, actor(s), text, via); }),
      // CC-209, CC-210: the Help board.
      postHelp: (input: help.HelpInput) => update((s) => { help.postHelp(s, actor(s), input); }),
      repostHelp: (id: string) => update((s) => { help.repostHelp(s, actor(s), id); }),
      cancelHelp: (id: string) => update((s) => { help.cancelHelp(s, actor(s), id); }),
      claimHelp: (id: string, seenRev: number) => update((s) => { help.claimHelp(s, actor(s), id, seenRev); }),
      releaseHelp: (id: string) => update((s) => { help.releaseHelp(s, actor(s), id); }),
      finishHelp: (id: string) => update((s) => { help.finishHelp(s, actor(s), id); }),
      notYetHelp: (id: string) => update((s) => { help.notYetHelp(s, actor(s), id); }),
      // Sprint 41, CC-149: Caregiver asks the circle to cover a task or a shift; Guardian picks who it goes to.
      askCircle: (input: help.CircleAskInput) => update((s) => { help.askCircle(s, actor(s), input); }),
      withdrawAsk: (id: string) => update((s) => { help.withdrawAsk(s, actor(s), id); }),
      setAskCircleTo: (ids: string[]) => update((s) => { help.setAskCircleTo(s, actor(s), ids); }),
      // Sprint 41, CC-152: Caregiver's hours from check-in and check-out. Hours only.
      correctHours: (visitId: string, field: "checkIn" | "checkOut", time: string, reason: HoursReason) => update((s) => { hours.correctHours(s, actor(s), visitId, field, time, reason); }),
      sendHours: (weekStart: string) => update((s) => { hours.sendHours(s, actor(s), weekStart); }),
      // Sprint 40: Shared Care Supplies (CC-322 – CC-324).
      setSupplyNamesTo: (ids: string[]) => update((s) => { supplies.setSupplyNamesTo(s, actor(s), ids); }),
      addCareSupply: (name: string) => update((s) => { supplies.addSupply(s, actor(s), name); }),
      removeCareSupply: (id: string) => update((s) => { supplies.removeSupply(s, actor(s), id); }),
      flagSupplyLow: (id: string) => update((s) => { supplies.flagLow(s, actor(s), id); }),
      markSupplyRestocked: (id: string) => update((s) => { supplies.markRestocked(s, actor(s), id); }),
      askSupplyPickup: (id: string, audience: string[]) => update((s) => { supplies.askPickup(s, actor(s), id, audience); }),
      addPickupCost: (helpId: string, cents: number) => update((s) => { supplies.addPickupCost(s, actor(s), helpId, cents); }),
      addSupplyCost: (supplyId: string, cents: number) => update((s) => { supplies.addCost(s, actor(s), supplyId, cents); }),
      // Sprint 41, CC-171: caregiver credentials (name and expiry date only). CC-157: document renewal dates.
      addCredential: (memberId: string, name: CredentialName, expiresOn: string) => update((s) => { credentials.addCredential(s, actor(s), memberId, name, expiresOn); }),
      renewCredential: (id: string, expiresOn: string) => update((s) => { credentials.renewCredential(s, actor(s), id, expiresOn); }),
      removeCredential: (id: string) => update((s) => { credentials.removeCredential(s, actor(s), id); }),
      addDocRenewal: (name: string, renewOn: string) => update((s) => { renewals.addRenewal(s, actor(s), name, renewOn); }),
      renewDoc: (id: string, renewOn: string) => update((s) => { renewals.markRenewed(s, actor(s), id, renewOn); }),
      removeDocRenewal: (id: string) => update((s) => { renewals.removeRenewal(s, actor(s), id); }),
      // Sprint 33: Phone Check-in (CC-285 – CC-287). Simulated calls only; nothing is ever dialled.
      setUpCheckinCall: (input: calls.CallInput) => update((s) => { calls.setUpCall(s, actor(s), input); }),
      checkinCallYes: () => update((s) => { calls.elderSaysYes(s, actor(s)); }),
      checkinCallNo: () => update((s) => { calls.elderSaysNo(s, actor(s)); }),
      turnOffCheckinCalls: () => update((s) => { calls.turnOff(s, actor(s), "app"); }),
      removeCheckinCall: () => update((s) => { calls.removeCall(s, actor(s)); }),
      answerCheckinCall: (id: string) => update((s) => { calls.answer(s, actor(s), id); }),
      pressCheckinCallKey: (id: string, key: string) => update((s) => { calls.press(s, actor(s), id, key); }),
      hangUpCheckinCall: (id: string) => update((s) => { calls.hangUp(s, actor(s), id); }),
      demoRingCheckinCall: () => update((s) => { calls.demoRing(s, actor(s)); }),
      demoFailNextCheckinCall: () => update((s) => { calls.demoFailNext(s, actor(s)); }),
      // Sprint 17 (CC-211 – CC-214, CC-217).
      askHelp: (input: help.AskInput) => update((s) => { help.askHelp(s, actor(s), input); }),
      setHelpFrom: (ids: string[]) => update((s) => { help.setHelpFrom(s, actor(s), ids); }),
      thank: (personId: string) => update((s) => { help.thankFor(s, actor(s), personId); }),
      startPlan: (date: string) => update((s) => { plans.startPlan(s, actor(s), date); }),
      renamePlanItem: (planId: string, itemId: string, title: string) => update((s) => { plans.renameItem(s, actor(s), planId, itemId, title); }),
      addPlanItem: (planId: string, title: string) => update((s) => { plans.addItem(s, actor(s), planId, title); }),
      removePlanItem: (planId: string, itemId: string) => update((s) => { plans.removeItem(s, actor(s), planId, itemId); }),
      assignPlanItem: (planId: string, itemId: string, personId: string | null) => update((s) => { plans.assignItem(s, actor(s), planId, itemId, personId); }),
      setFollowUpDays: (planId: string, days: number) => update((s) => { plans.setFollowUpDays(s, actor(s), planId, days); }),
      addQuestion: (apptId: string, text: string) => update((s) => { questions.addQuestion(s, actor(s), apptId, text); }),
      hideQuestion: (apptId: string, qid: string, hidden: boolean) => update((s) => { questions.hideQuestion(s, actor(s), apptId, qid, hidden); }),
      moveQuestion: (apptId: string, qid: string, dir: -1 | 1) => update((s) => { questions.moveQuestion(s, actor(s), apptId, qid, dir); }),
      removeQuestion: (apptId: string, qid: string) => update((s) => { questions.removeQuestion(s, actor(s), apptId, qid); }),
      saveVisitNotes: (apptId: string, input: { answers: Record<string, string>; summary: string }) => update((s) => { visitNotes.saveNotes(s, actor(s), apptId, input); }),
      addNextStep: (apptId: string, input: { text: string; owner: string; date: string }) => update((s) => { visitNotes.addNextStep(s, actor(s), apptId, input); }),
      removeNextStep: (apptId: string, stepId: string) => update((s) => { visitNotes.removeNextStep(s, actor(s), apptId, stepId); }),
      finishNextStep: (taskId: string) => update((s) => { visitNotes.finishNextStep(s, actor(s), taskId); }),
      saveCall: (input: callLog.CallInput, id?: string) => update((s) => { callLog.saveCall(s, actor(s), input, id); }),
      deleteCall: (id: string) => update((s) => { callLog.deleteCall(s, actor(s), id); }),
      revealCallRef: (id: string) => update((s) => { callLog.revealRef(s, actor(s), id); }),
      setAdminTo: (ids: string[]) => update((s) => { callLog.setAdminTo(s, actor(s), ids); }),
      saveAboutSection: (key: AboutKey, text: string) => update((s) => { aboutMe.saveSection(s, actor(s), key, text); }),
      setAboutSharing: (key: AboutKey, ids: string[]) => update((s) => { aboutMe.setSectionSharing(s, actor(s), key, ids); }),
      setGuardianEditing: (on: boolean) => update((s) => { aboutMe.setGuardianEditing(s, actor(s), on); }),
      seenAboutMe: () => update((s) => { aboutMe.markSeen(s, actor(s)); }),
      setAway: (input: { start: string; end: string; backupId: string }) => update((s) => { away.setAway(s, actor(s), input); }),
      answerAway: (yes: boolean) => update((s) => { away.answerAway(s, actor(s), yes); }),
      askOtherBackup: () => update((s) => { away.elderAsksChange(s, actor(s)); }),
      imBack: () => update((s) => { away.imBack(s, actor(s)); }),
      seenAwaySummary: () => update((s) => { away.seenSummary(s, actor(s)); }),
      // Sprint 34: Plan B & Family Decisions (CC-297 to CC-302)
      setPlanB: (backupId: string) => update((s) => { planB.setPlanB(s, actor(s), backupId); }),
      answerPlanB: (yes: boolean) => update((s) => { planB.answerPlanB(s, actor(s), yes); }),
      leavePlanB: () => update((s) => { planB.leavePlanB(s, actor(s)); }),
      removePlanB: () => update((s) => { planB.removePlanB(s, actor(s)); }),
      guardianCant: () => update((s) => { planB.guardianCant(s, actor(s)); }),
      answerTakeOver: (yes: boolean) => update((s) => { planB.answerTakeOver(s, actor(s), yes); }),
      imBackPlanB: () => update((s) => { planB.imBackPlanB(s, actor(s)); }),
      keepPlanB: (keep: boolean) => update((s) => { planB.keepPlanB(s, actor(s), keep); }),
      seenPlanBFail: (runId: string) => update((s) => { planB.seenPlanBFail(s, actor(s), runId); }),
      seenPlanBSummary: (runId: string) => update((s) => { planB.seenPlanBSummary(s, actor(s), runId); }),
      setDecisionsTo: (ids: string[]) => update((s) => { decisions.setDecisionsTo(s, actor(s), ids); }),
      postDecision: (input: decisions.DecisionInput) => update((s) => { decisions.postDecision(s, actor(s), input); }),
      answerDecision: (id: string, answer: string) => update((s) => { decisions.answerDecision(s, actor(s), id, answer); }),
      pickDecision: (id: string, optionId: string) => update((s) => { decisions.pickOption(s, actor(s), id, optionId); }),
      decideFamily: (id: string, input: decisions.DecideInput) => update((s) => { decisions.decide(s, actor(s), id, input); }),
      reopenDecision: (id: string) => update((s) => { decisions.reopenDecision(s, actor(s), id); }),
      // Sprint 29: Noticed a Change (CC-257 to CC-263)
      setChangeNotesTo: (ids: string[]) => update((s) => { noticed.setChangeNotesTo(s, actor(s), ids); }),
      noteChangeAfterVisit: (helpId: string, input: noticed.ChangeInput) => update((s) => { noticed.noteAfterVisit(s, actor(s), helpId, input); }),
      askChangeAtVisit: (area: noticed.ChangeArea, days: noticed.ChangeRange) => update((s) => { noticed.askChangeAtVisit(s, actor(s), area, days); }),
      settleChange: (id: string, why: string) => update((s) => { noticed.settleChange(s, actor(s), id, why); }),
      loadNoticedChange: () => update((s) => { noticed.loadNoticedChangeDemo(s); }),
      // Sprint 35: 3-Month Care Check (CC-303 to CC-305)
      laterCareCheck: (id: string) => update((s) => { careCheck.laterCareCheck(s, actor(s), id); }),
      continueCareCheck: (id: string) => update((s) => { careCheck.continueCareCheck(s, actor(s), id); }),
      finishCareCheck: (id: string) => update((s) => { careCheck.finishCareCheck(s, actor(s), id); }),
      answerCareCheck: (id: string, question: careCheck.CareQuestionKey, text: string) => update((s) => { careCheck.answerCareCheck(s, actor(s), id, question, text); }),
      setCareCheckAnswersTo: (ids: string[]) => update((s) => { careCheck.setAnswersTo(s, actor(s), ids); }),
      addCareCheckStep: (id: string, input: careCheck.StepInput) => update((s) => { careCheck.addStep(s, actor(s), id, input); }),
      loadCareCheck: () => update((s) => { careCheck.loadCareCheckDemo(s); }),
      // Sprint 39: Safe Word & Power-Out (CC-316 to CC-321). The screens store the word, encrypted, before calling these.
      setSafeWord: (word: string, fileId: string, people: string[]) => update((s) => { safeWord.setSafeWord(s, actor(s), word, fileId, people); }),
      setSafeWordPeople: (ids: string[]) => update((s) => { safeWord.setSafeWordPeople(s, actor(s), ids); }),
      removeSafeWord: () => update((s) => { safeWord.removeSafeWord(s, actor(s)); }),
      suggestSafeWord: (word: string, fileId: string) => update((s) => { safeWord.suggestSafeWord(s, actor(s), word, fileId); }),
      acceptSafeWordSuggestion: (people: string[]) => update((s) => { safeWord.acceptSuggestion(s, actor(s), people); }),
      declineSafeWordSuggestion: () => update((s) => { safeWord.declineSuggestion(s, actor(s)); }),
      viewSafeWord: () => update((s) => { safeWord.viewSafeWord(s, actor(s)); }),
      viewSafeWordSuggestion: () => update((s) => { safeWord.viewSuggestion(s, actor(s)); }),
      startCallCheck: (askedId: string) => update((s) => { safeWord.startCallCheck(s, actor(s), askedId); }),
      answerCallCheck: (id: string, answer: "yes" | "no") => update((s) => { safeWord.answerCallCheck(s, actor(s), id, answer); }),
      seeCallCheck: (id: string) => update((s) => { safeWord.seeCallCheck(s, actor(s), id); }),
      spokeCallCheck: (id: string) => update((s) => { safeWord.spokeCallCheck(s, actor(s), id); }),
      setEquipmentNamesTo: (ids: string[]) => update((s) => { powerOut.setEquipmentNamesTo(s, actor(s), ids); }),
      addPowerItem: (input: powerOut.ItemInput) => update((s) => { powerOut.addPowerItem(s, actor(s), input); }),
      removePowerItem: (id: string) => update((s) => { powerOut.removePowerItem(s, actor(s), id); }),
      proposeCardPower: () => update((s) => { powerOut.proposeCardLine(s, actor(s)); }),
      approveCardPower: () => update((s) => { powerOut.approveCardLine(s, actor(s)); }),
      declineCardPower: () => update((s) => { powerOut.declineCardLine(s, actor(s)); }),
      removeCardPower: () => update((s) => { powerOut.removeCardLine(s, actor(s)); }),
      startWeatherCheck: () => update((s) => { powerOut.startWeatherCheck(s, actor(s)); }),
      answerWeatherCheck: (id: string, answer: "ok" | "help") => update((s) => { powerOut.answerWeatherCheck(s, actor(s), id, answer); }),
      seeWeatherCheck: (id: string) => update((s) => { powerOut.seeWeatherCheck(s, actor(s), id); }),
      spokeWeatherCheck: (id: string) => update((s) => { powerOut.spokeWeatherCheck(s, actor(s), id); }),
      addBackupLine: (input: powerOut.LineInput) => update((s) => { powerOut.addBackupLine(s, actor(s), input); }),
      setBackupOwner: (id: string, owner?: string) => update((s) => { powerOut.setBackupOwner(s, actor(s), id, owner); }),
      removeBackupLine: (id: string) => update((s) => { powerOut.removeBackupLine(s, actor(s), id); }),
      loadSafeWordPower: (fileId: string) => update((s) => { powerOut.loadSafeWordPowerDemo(s, fileId); }),
      // Sprint 45: Nothing Left Behind. CC-215: the hospital medicine list, compared and confirmed.
      addDischargeMed: (planId: string, input: medChanges.DischargeInput) => update((s) => { medChanges.addDischargeMed(s, actor(s), planId, input); }),
      removeDischargeMed: (planId: string, id: string) => update((s) => { medChanges.removeDischargeMed(s, actor(s), planId, id); }),
      applyDischarge: (planId: string, keys: string[]) => update((s) => { medChanges.applyChanges(s, actor(s), planId, keys); }),
      // CC-216: warning signs on Elder's check-in card.
      setSigns: (planId: string, input: signs.SignsInput) => update((s) => { signs.setSigns(s, actor(s), planId, input); }),
      answerSign: (signId: string, answer: "yes" | "no") => update((s) => { signs.answerSign(s, actor(s), signId, answer); }),
      seeSignsNotice: () => update((s) => { signs.seeSignsNotice(s, actor(s)); }),
      // CC-220: the advance-care record and its emergency card line.
      saveAdvanceCare: (input: advance.AdvanceInput) => update((s) => { advance.saveAdvanceCare(s, actor(s), input); }),
      confirmAdvanceCare: () => update((s) => { advance.confirmAdvanceCare(s, actor(s)); }),
      proposeAdvanceLine: () => update((s) => { advance.proposeCardLine(s, actor(s)); }),
      approveAdvanceLine: () => update((s) => { advance.approveCardLine(s, actor(s)); }),
      declineAdvanceLine: () => update((s) => { advance.declineCardLine(s, actor(s)); }),
      setAdvanceLine: (on: boolean) => update((s) => { advance.setCardLine(s, actor(s), on); }),
      // CC-223 – CC-225: family members by text. The reply is the member's own phone, simulated in the demo.
      addTextMember: (input: texting.TextMemberInput) => update((s) => { texting.addTextMember(s, actor(s), input); }),
      approveTextInvite: (id: string) => update((s) => { texting.approveTextInvite(s, actor(s), id); }),
      declineTextInvite: (id: string) => update((s) => { texting.declineTextInvite(s, actor(s), id); }),
      removeTextMember: (memberId: string) => update((s) => { texting.removeTextMember(s, actor(s), memberId); }),
      simulateTextReply: (memberId: string, body: string) => update((s) => { texting.receiveText(s, memberId, body); }),
      loadNothingLeftBehind: () => update((s) => { nlb.loadNothingLeftBehindDemo(s); }),
      // Sprint 30: Easier for Elder. CC-272: Elder picks her home tiles; Guardian can only suggest a layout.
      setHomeTile: (id: HomeTileId, show: boolean) => update((s) => { homeTiles.setHomeTile(s, actor(s), id, show); }),
      suggestHomeLayout: (hidden: HomeTileId[]) => update((s) => { homeTiles.suggestHomeLayout(s, actor(s), hidden); }),
      withdrawHomeLayout: () => update((s) => { homeTiles.withdrawSuggestion(s, actor(s)); }),
      acceptHomeLayout: () => update((s) => { homeTiles.acceptSuggestion(s, actor(s)); }),
      declineHomeLayout: () => update((s) => { homeTiles.declineSuggestion(s, actor(s)); }),
      setQuiet: (kind: "resting" | "away", until?: string) => update((s) => { quiet.setQuiet(s, actor(s), kind, until); }),
      endQuiet: () => update((s) => { quiet.endQuiet(s, actor(s)); }),
      addAid: (input: aids.AidInput) => update((s) => { aids.addAid(s, actor(s), input); }),
      editAid: (id: string, input: aids.AidInput) => update((s) => { aids.editAid(s, actor(s), id, input); }),
      removeAid: (id: string) => update((s) => { aids.removeAid(s, actor(s), id); }),
      setAidOn: (id: string, on: boolean) => update((s) => { aids.setAidOn(s, actor(s), id, on); }),
      seeAid: (id: string) => update((s) => { aids.seeAid(s, actor(s), id); }),
      spokeAid: (id: string) => update((s) => { aids.spokeAid(s, actor(s), id); }),
      reportScam: (input: scams.ScamInput) => update((s) => { scams.reportScam(s, actor(s), input); }),
      checkScam: (id: string, item: string, on: boolean) => update((s) => { scams.checkScam(s, actor(s), id, item, on); }),
      resolveScam: (id: string, reply?: string) => update((s) => { scams.resolveScam(s, actor(s), id, reply); }),
      seeScamAnswer: (id: string) => update((s) => { scams.seeScamAnswer(s, actor(s), id); }),
      tipGotIt: () => update((s) => { scams.tipGotIt(s, actor(s)); }),
      tipNotNow: () => update((s) => { scams.tipNotNow(s, actor(s)); }),
      // Sprint 41, CC-135: practice spotting a scam. Only today's count is kept; nothing is logged.
      practiceScam: () => update((s) => { practice.practiceOne(s, actor(s)); }),
      tellGuardianPracticed: () => update((s) => { practice.tellGuardianPracticed(s, actor(s)); }),
      // Sprint 41, CC-141: a regular weekly call to Elder.
      setWeeklyCall: (input: weekly.WeeklyInput) => update((s) => { weekly.setWeeklyCall(s, actor(s), input); }),
      skipWeeklyCall: (id: string) => update((s) => { weekly.skipWeek(s, actor(s), id); }),
      unskipWeeklyCall: (id: string) => update((s) => { weekly.unskipWeek(s, actor(s), id); }),
      stopWeeklyCall: (id: string) => update((s) => { weekly.stopWeeklyCall(s, actor(s), id); }),
      // Sprint 46, CC-357 – CC-359: the visits plan, holidays and Elder's quiet days.
      addVisit: (input: visitPlan.VisitInput) => update((s) => { visitPlan.addVisit(s, actor(s), input); }),
      moveVisit: (id: string, input: visitPlan.VisitInput) => update((s) => { visitPlan.moveVisit(s, actor(s), id, input); }),
      removeVisit: (id: string) => update((s) => { visitPlan.removeVisit(s, actor(s), id); }),
      markHoliday: (date: string, label?: string) => update((s) => { visitPlan.markHoliday(s, actor(s), date, label); }),
      unmarkHoliday: (id: string) => update((s) => { visitPlan.unmarkHoliday(s, actor(s), id); }),
      askForHoliday: (id: string) => update((s) => { visitPlan.askForHoliday(s, actor(s), id); }),
      setVisitQuietDay: (date: string) => update((s) => { visitPlan.setQuietDay(s, actor(s), date); }),
      undoVisitQuietDay: (date: string) => update((s) => { visitPlan.undoQuietDay(s, actor(s), date); }),
      // Sprint 46, CC-361 – CC-363: standing jobs.
      createJob: (input: jobs.JobInput) => update((s) => { jobs.createJob(s, actor(s), input); }),
      askAdoptJob: (id: string, memberId: string) => update((s) => { jobs.askAdopt(s, actor(s), id, memberId); }),
      adoptJob: (id: string) => update((s) => { jobs.adoptJob(s, actor(s), id); }),
      markJobDone: (id: string) => update((s) => { jobs.markDone(s, actor(s), id); }),
      handBackJob: (id: string) => update((s) => { jobs.handBack(s, actor(s), id); }),
      askJobCover: (id: string) => update((s) => { jobs.askCover(s, actor(s), id); }),
      acceptJobCover: (id: string) => update((s) => { jobs.acceptCover(s, actor(s), id); }),
      nudgeJobOwner: (id: string) => update((s) => { jobs.nudgeOwner(s, actor(s), id); }),
      endJob: (id: string) => update((s) => { jobs.endJob(s, actor(s), id); }),
      // Sprint 47, CC-386, CC-387: say thanks, and My thanks.
      sendThanks: (kind: thanks.ThanksKind, ref: string, note: string) => update((s) => { thanks.sendThanks(s, actor(s), kind, ref, note); }),
      seeThanks: () => update((s) => { thanks.markThanksSeen(s, actor(s)); }),
      // Sprint 47, CC-364, CC-365: visit check-ins.
      addCheckin: (visitId: string, items: Partial<Record<CheckinItemKey, CheckinItem>>) => update((s) => { checkins.addCheckin(s, actor(s), visitId, items); }),
      viewCheckin: (id: string) => update((s) => { checkins.viewCheckin(s, actor(s), id); }),
      decideCheckin: (id: string, decision: "guardian" | "people" | "private", people?: string[]) => update((s) => { checkins.decideCheckin(s, actor(s), id, decision, people); }),
      setCheckinsToLegalGuardian: (on: boolean) => update((s) => { checkins.setCheckinsToLegalGuardian(s, actor(s), on); }),
      // Sprint 47, CC-107: a medicine's pharmacy.
      setPharmacy: (medId: string, input: { id: string } | { name: string; phone: string }) => update((s) => { pharmacies.setPharmacy(s, actor(s), medId, input); }),
      clearPharmacy: (medId: string) => update((s) => { pharmacies.clearPharmacy(s, actor(s), medId); }),
      // Sprint 47, CC-391: my help profile.
      saveHelpProfile: (skills: HelpSkill[], free: string[]) => update((s) => { helpProfile.saveHelpProfile(s, actor(s), skills, free); }),
      clearHelpProfile: () => update((s) => { helpProfile.clearHelpProfile(s, actor(s)); }),
      // Sprint 47, CC-367: coordination time, with Undo for 10 seconds.
      logTime: (minutes: number, kind: CoordKind, source: { kind: "task" | "call"; id: string }) => update((s) => { coord.logTime(s, actor(s), minutes, kind, source); }),
      undoTime: (id: string) => update((s) => { coord.undoTime(s, actor(s), id); }),
      // Sprint 47, CC-352: a copy of Elder's information left Circle Care.
      recordDisclosure: (kind: DisclosureKind, recipient: DisclosureRecipient) => update((s) => { disclosures.recordDisclosure(s, actor(s), kind, recipient); }),
      // Sprint 47, CC-379: the two-step sign-in offer on Elder's home.
      snoozeTwoStep: () => update((s) => { twoStep.snoozeOffer(s, actor(s)); }),
      turnOnTwoStep: () => update((s) => { twoStep.turnOnTwoStep(s, actor(s)); }),
      // Sprint 47, CC-383, CC-385: Elder previews what one member sees. Opening and closing are logged; in between,
      // every change is refused.
      openPreview: (memberId: string) => {
        updateAlways((s) => {
          if (roleOf(s, actor(s)) !== "elder" || !s.members.some((m) => m.id === memberId && m.role !== "elder")) { audit(s, actor(s), "denied", "preview what someone sees"); return; }
          audit(s, actor(s), "viewed", `a preview of what ${nameOf(s, memberId)} sees`);
        });
        const cur = latest.current;
        if (roleOf(cur, meId(cur.persona)) === "elder") setPreviewFlag(memberId);
      },
      closePreview: () => {
        const p = getPreview();
        setPreviewFlag(null);
        if (p) update((s) => { audit(s, actor(s), "viewed", `the end of a preview of what ${nameOf(s, p.memberId)} sees`); });
      },
      // Sprint 48, CC-421 – CC-426: mentions, important updates and quick replies in the chat.
      sendChatWith: (text: string, opts: chatX.SendOptions) => update((s) => { chatX.sendChatWith(s, actor(s), text, opts); }),
      sendQuickReply: (reply: string, taskId?: string) => update((s) => { chatX.sendQuickReply(s, actor(s), reply, taskId); }),
      setQuickReplies: (list: string[]) => update((s) => { chatX.setQuickReplies(s, actor(s), list); }),
      readMention: (id: string) => update((s) => { chatX.readMention(s, actor(s), id); }),
      readAllMentions: () => update((s) => { chatX.readAllMentions(s, actor(s)); }),
      confirmImportant: (id: string) => update((s) => { chatX.confirmImportant(s, actor(s), id); }),
      // Sprint 48, CC-417, CC-418: Since you were last here. Opening Home during a preview changes nothing.
      markVisit: () => { if (!getPreview()) update((s) => { catchUp.markVisit(s, actor(s)); }); },
      caughtUp: () => update((s) => { catchUp.caughtUp(s, actor(s)); }),
      // Sprint 48, CC-158, CC-159: the care-plan setup and Elder's review.
      startCarePlan: () => update((s) => { carePlan.startCarePlan(s, actor(s)); }),
      goToPlanStep: (step: number) => update((s) => { carePlan.goToStep(s, actor(s), step); }),
      markPlanStep: (step: CarePlanStep, mark: "done" | "skipped") => update((s) => { carePlan.markStep(s, actor(s), step, mark); }),
      agreeToPlan: () => update((s) => { carePlan.agreeToPlan(s, actor(s)); }),
      askPlanChange: () => update((s) => { carePlan.askForChange(s, actor(s)); }),
      // Sprint 48, CC-348: break-glass emergency access.
      openEmergencyAccess: (reason: EmergencyReason) => update((s) => { breakGlass.openEmergencyAccess(s, actor(s), reason); }),
      endEmergencyAccess: () => update((s) => { breakGlass.endEmergencyAccess(s, actor(s)); }),
      // Sprint 49: Contacts, Medicine History & Safe Undo.
      setAppointmentPrivate: (id: string, on: boolean) => update((s) => { apptPrivacy.setAppointmentPrivate(s, actor(s), id, on); }),
      setClinicPrivate: (provider: string, on: boolean) => update((s) => { apptPrivacy.setClinicPrivate(s, actor(s), provider, on); }),
      // CC-384: Elder stops sharing from inside the preview, so this one change is allowed while previewing.
      stopSharing: (memberId: string, resource: Resource) => updateAlways((s) => { apptPrivacy.stopSharing(s, actor(s), memberId, resource); }),
      // CC-384: both are offered inside Elder's preview, where other changes are refused; the rules still check it's Elder.
      resumeSharing: (memberId: string, resource: Resource) => updateAlways((s) => { apptPrivacy.resumeSharing(s, actor(s), memberId, resource); }),
      addContact: (c: contactsBook.ContactInput) => update((s) => { contactsBook.addContact(s, actor(s), c); }),
      editContact: (id: string, c: contactsBook.ContactInput) => update((s) => { contactsBook.editContact(s, actor(s), id, c); }),
      setContactVisibility: (id: string, v: ContactVisibility) => update((s) => { contactsBook.setContactVisibility(s, actor(s), id, v); }),
      recordMedChange: (c: medHistory.ChangeInput) => update((s) => { medHistory.recordChange(s, actor(s), c); }),
      deleteTask: (id: string) => update((s) => { trash.deleteTask(s, actor(s), id); }),
      deleteNote: (id: string) => update((s) => { trash.deleteNote(s, actor(s), id); }),
      restoreDeleted: (id: string) => update((s) => { trash.restore(s, actor(s), id); }),
      saveWellbeingCheckin: (a: wellbeing.Answers) => update((s) => { wellbeing.saveCheckin(s, actor(s), a); }),
      turnOnFeed: (token: string) => update((s) => { feeds.turnOnFeed(s, actor(s), token); }),
      turnOffFeed: () => update((s) => { feeds.turnOffFeed(s, actor(s)); }),
      setFeedKind: (kind: FeedKind, on: boolean) => update((s) => { feeds.setFeedKind(s, actor(s), kind, on); }),
      setUpdatesCadence: (c: UpdatesCadence) => update((s) => { digest.setCadence(s, actor(s), c); }),
      // Sprint 50: Call-backs, Pill Looks & Kind Errors.
      requestCall: (to: string) => update((s) => { callBacks.requestCall(s, actor(s), to); }),
      markCalled: (id: string) => update((s) => { callBacks.markCalled(s, actor(s), id); }),
      askSomeoneElse: (id: string, to: string) => update((s) => { callBacks.askSomeoneElse(s, actor(s), id, to); }),
      setPillLook: (medId: string, look: pillLook.LookInput) => update((s) => { pillLook.setLook(s, actor(s), medId, look); }),
      setRideNeeded: (apptId: string, on: boolean) => update((s) => { rides.setRideNeeded(s, actor(s), apptId, on); }),
      claimRide: (apptId: string) => update((s) => { rides.claimRide(s, actor(s), apptId); }),
      releaseRide: (apptId: string) => update((s) => { rides.releaseRide(s, actor(s), apptId); }),
      readEarly: (alertId: string) => update((s) => { digest.readEarly(s, actor(s), alertId); }),
      setMyTimeZone: (zone: string) => update((s) => {
        const me = s.members.find((m) => m.id === actor(s));
        if (!me || !isValidZone(zone)) { audit(s, actor(s), "denied", "change my time zone (not recognised)"); return; }
        me.timeZone = zone;
        audit(s, actor(s), "updated", "my time zone");
      }),
      // Sprint 51: Calm Motion, Reach Me & Shared Changes.
      setMotion: (pick: MotionPick) => update((s) => { calm.setMotion(s, actor(s), pick); }),
      dismissMotionNote: () => update((s) => { calm.dismissMotionNote(s, actor(s)); }),
      setReach: (input: reach.ReachInput) => update((s) => { reach.setReach(s, actor(s), input); }),
      clearReach: () => update((s) => { reach.clearReach(s, actor(s)); }),
      editNote: (id: string, edit: revisions.NoteEdit) => update((s) => { revisions.editNote(s, actor(s), id, edit); }),
      editTask: (id: string, edit: revisions.TaskEdit) => update((s) => { revisions.editTask(s, actor(s), id, edit); }),
      markManyDone: (ids: string[], batch: string) => update((s) => { bulk.markManyDone(s, actor(s), ids, batch); }),
      undoBatch: (batch: string) => update((s) => { bulk.undoBatch(s, actor(s), batch); }),
      saveChecklist: (input: { id?: string; name: string; items: string[] }) => update((s) => { lists.saveChecklist(s, actor(s), input); }),
      deleteChecklist: (id: string) => update((s) => { lists.deleteChecklist(s, actor(s), id); }),
      restoreChecklist: (id: string) => update((s) => { lists.restoreChecklist(s, actor(s), id); }),
      addChecklistToTask: (taskId: string, checklistId: string) => update((s) => { lists.addChecklistToTask(s, actor(s), taskId, checklistId); }),
      removeChecklistFromTask: (taskId: string) => update((s) => { lists.removeChecklistFromTask(s, actor(s), taskId); }),
      tickChecklistItem: (taskId: string, itemId: string, done: boolean) => update((s) => { lists.tickItem(s, actor(s), taskId, itemId, done); }),
      // Sprint 52: Christmas privacy stories
      leaveCircle: () => update((s) => { exits.leaveCircle(s, actor(s)); }),
      closeHandBack: (id: string) => update((s) => { exits.closeHandBack(s, actor(s), id); }),
      saveVaccine: (input: vaccines.VaccineInput & { id?: string }) => update((s) => { vaccines.saveVaccine(s, actor(s), input); }),
      removeVaccine: (id: string) => update((s) => { vaccines.removeVaccine(s, actor(s), id); }),
      setVaccinesTo: (ids: string[]) => update((s) => { vaccines.setVaccinesTo(s, actor(s), ids); }),
      addVaccineTask: (id: string) => update((s) => { vaccines.addBookingTask(s, actor(s), id); }),
      saveUsualLine: (input: { id?: string; time: string; text: string }) => update((s) => { usual.saveLine(s, actor(s), input); }),
      shareUsualLine: (id: string, shared: boolean) => update((s) => { usual.shareLine(s, actor(s), id, shared); }),
      removeUsualLine: (id: string) => update((s) => { usual.removeLine(s, actor(s), id); }),
      logMeal: (input: { date?: string; meal: Meal; amount: MealAmount; cups?: number }) => update((s) => { mealsSleep.logMeal(s, actor(s), input); }),
      logSleep: (input: { date?: string; quality: SleepQuality; naps?: number }) => update((s) => { mealsSleep.logSleep(s, actor(s), input); }),
      setMealSleepSharing: (kind: "meals" | "sleep", on: boolean) => update((s) => { mealsSleep.setSharing(s, actor(s), kind, on); }),
      sleepToVisit: () => update((s) => { mealsSleep.addToVisitPrep(s, actor(s), mealsSleep.sleepVisitText(s, actor(s))); }),
      setSecondCheck: (on: boolean) => update((s) => { second.setSecondCheck(s, actor(s), on); }),
      setSecondCheckBy: (ids: string[]) => update((s) => { second.setConfirmers(s, actor(s), ids); }),
      confirmMedChange: (id: string) => update((s) => { second.confirmChange(s, actor(s), id); }),
      flagMedChange: (id: string) => update((s) => { second.flagMismatch(s, actor(s), id); }),
      withdrawMedChange: (id: string) => update((s) => { second.withdrawChange(s, actor(s), id); }),
      addVoiceNote: (input: { id: string; kind: "voice" | "text"; to: string; seconds?: number; text?: string; replyTo?: string }) => update((s) => {
        voice.addNote(s, actor(s), input); // the screen stored the sound under input.id
      }),
      listenVoiceNote: (id: string) => update((s) => { voice.markListened(s, actor(s), id); }),
      deleteVoiceNote: (id: string) => update((s) => { voice.deleteNote(s, actor(s), id); }),
      askMedChart: () => update((s) => { medChart.askToPrint(s, actor(s)); }),
      answerMedChart: (id: string, answer: "allow" | "notnow") => update((s) => { medChart.answerAsk(s, actor(s), id, answer); }),
      printedMedChart: () => update((s) => { medChart.recordPrint(s, actor(s)); }),
      startStay: (input: { startedOn: string; ward?: string; reason?: string; visiting?: string }) => update((s) => { hospital.startStay(s, actor(s), input); }),
      endStay: (comingHome: boolean) => update((s) => { if (hospital.endStay(s, actor(s)) && comingHome) hospital.startComingHome(s, actor(s)); }),
      setStayDetailsTo: (ids: string[]) => update((s) => { hospital.setDetailsTo(s, actor(s), ids); }),
      recordFall: (input: { date: string; time: string; place: string; told: string }) => update((s) => { falls.recordFall(s, actor(s), input); }),
      removeFall: (id: string) => update((s) => { falls.removeFall(s, actor(s), id); }),
      fallToVisit: (id: string) => update((s) => { falls.askAtVisit(s, actor(s), id); }),
      setKeyHolders: (ids: string[]) => update((s) => { keys.setHolders(s, actor(s), ids); }),
      setKeysTo: (ids: string[]) => update((s) => { keys.setKeysTo(s, actor(s), ids); }),
      askVisitSwap: (visitId: string, askedTo: string) => update((s) => { swaps.askSwap(s, actor(s), visitId, askedTo); }),
      acceptVisitSwap: (id: string) => update((s) => { swaps.acceptSwap(s, actor(s), id); }),
      declineVisitSwap: (id: string) => update((s) => { swaps.declineSwap(s, actor(s), id); }),
      withdrawVisitSwap: (id: string) => update((s) => { swaps.withdrawSwap(s, actor(s), id); }),
      startErrand: (place: ErrandPlace, until: string) => update((s) => { errands.startRun(s, actor(s), place, until); }),
      addErrandItem: (runId: string, input: { text?: string; supplyId?: string }) => update((s) => { errands.addItem(s, actor(s), runId, input); }),
      toggleErrandItem: (runId: string, itemId: string) => update((s) => { errands.togglePicked(s, actor(s), runId, itemId); }),
      closeErrand: (id: string) => update((s) => { errands.closeRun(s, actor(s), id); }),
      // Sprint 53: Circle Board, Weekly Goal & Quicker Days
      postNotice: (title: string, body: string) => update((s) => { notices.postNotice(s, actor(s), title, body); }),
      editNotice: (id: string, title: string, body: string) => update((s) => { notices.editNotice(s, actor(s), id, title, body); }),
      pinNotice: (id: string, pinned: boolean) => update((s) => { notices.pinNotice(s, actor(s), id, pinned); }),
      archiveNotice: (id: string, archived: boolean) => update((s) => { notices.archiveNotice(s, actor(s), id, archived); }),
      setWeeklyGoal: (text: string) => update((s) => { goals.setGoal(s, actor(s), text); }),
      hideWeeklyGoal: (hidden: boolean) => update((s) => { goals.hideGoal(s, actor(s), hidden); }),
      closeWeeklyGoal: (id: string, outcome: "done" | "let-go") => update((s) => { goals.closeGoal(s, actor(s), id, outcome); }),
      cheerWeeklyGoal: () => update((s) => { goals.cheerGoal(s, actor(s)); }),
      setPreferredName: (name: string, soundsLike: string) => update((s) => { prefs.setPreferredName(s, actor(s), name, soundsLike); }),
      setShortcuts: (on: boolean) => update((s) => { prefs.setShortcuts(s, actor(s), on); }),
      markWhatsNewSeen: () => update((s) => { prefs.markWhatsNewSeen(s, actor(s)); }),
      setDayClock: (on: boolean) => update((s) => { prefs.setDayClock(s, actor(s), on); }),
      // Sprint 54: House Notes, Welcome, Binder & Reviews
      addHouseNote: (room: HouseRoom, text: string, audience: HouseNote["audience"]) => update((s) => { house.addHouseNote(s, actor(s), room, text, audience); }),
      editHouseNote: (id: string, text: string, audience: HouseNote["audience"]) => update((s) => { house.editHouseNote(s, actor(s), id, { text, audience }); }),
      removeHouseNote: (id: string) => update((s) => { house.removeHouseNote(s, actor(s), id); }),
      finishWelcomeGuide: (memberId: string) => update((s) => { welcome.finishGuide(s, memberId); }),
      setWelcomeNote: (text: string) => update((s) => { welcome.setWelcomeNote(s, actor(s), text); }),
      askBinder: () => update((s) => { binder.askBinder(s, actor(s)); }),
      answerBinder: (key: BinderKey, choice: "approved" | "left-out") => update((s) => { binder.answerBinder(s, actor(s), key, choice); }),
      printBinder: () => update((s) => { binder.printBinder(s, actor(s)); }),
      addLifeSection: (title: string, text: string) => update((s) => { life.addLife(s, actor(s), title, text); }),
      approveLifeSection: (id: string, sharedWith: string[]) => update((s) => { life.approveLife(s, actor(s), id, sharedWith); }),
      removeLifeSection: (id: string) => update((s) => { life.removeLife(s, actor(s), id); }),
      markKeyInfoCorrect: (key: KeyInfo) => update((s) => { keyReview.markStillCorrect(s, actor(s), key); }),
      snoozeKeyReview: (key: KeyInfo) => update((s) => { keyReview.snoozeReview(s, actor(s), key); }),
      // Sprint 55: Holiday Together
      addWish: (kind: WishKind, text: string) => update((s) => { wishes.addWish(s, actor(s), kind, text); }),
      removeWish: (id: string) => update((s) => { wishes.removeWish(s, actor(s), id); }),
      claimWish: (id: string) => update((s) => { wishes.claimWish(s, actor(s), id); }),
      unclaimWish: (id: string) => update((s) => { wishes.unclaimWish(s, actor(s), id); }),
      suggestWish: (text: string) => update((s) => { wishes.suggestWish(s, actor(s), text); }),
      answerWishSuggestion: (id: string, accept: boolean) => update((s) => { wishes.answerSuggestion(s, actor(s), id, accept); }),
      setYearNote: (text: string) => update((s) => { recap.setYearNote(s, actor(s), text); }),
      setReadVoice: (speed: ReadSpeed, name?: string) => update((s) => { voicePrefs.setReadVoice(s, actor(s), speed, name); }),
      setQuietWeekday: (weekday: number, on: boolean) => update((s) => { quietDays55.setQuietWeekday(s, actor(s), weekday, on); }),
      setVisitMessage: (visitId: string, text: string) => update((s) => { visitMsgs.setVisitMessage(s, actor(s), visitId, text); }),
      hideVisitMessage: (id: string) => update((s) => { visitMsgs.hideVisitMessage(s, actor(s), id); }),
      shareDayPhoto: (photo: PhotoKey, caption: string) => update((s) => { dayPhotos.sharePhoto(s, actor(s), photo, caption); }),
      hideDayPhoto: (id: string) => update((s) => { dayPhotos.hidePhoto(s, actor(s), id); }),
      keepDayPhoto: (id: string) => update((s) => { dayPhotos.keepPhoto(s, actor(s), id); }),
      setNotToday: (date: string) => update((s) => { notToday.setNotToday(s, actor(s), date); }),
      undoNotToday: (date: string) => update((s) => { notToday.undoNotToday(s, actor(s), date); }),
      addRememberDate: (input: DateInput) => update((s) => { rememberDates.addDate(s, actor(s), input); }),
      removeRememberDate: (id: string) => update((s) => { rememberDates.removeDate(s, actor(s), id); }),
      setDatesNote: (on: boolean) => update((s) => { rememberDates.setDatesNote(s, actor(s), on); }),
      // Sprint 57: everyday aids (CC-505, CC-506), where papers are kept (CC-528, CC-529), past recaps (CC-527).
      addDailyAid: (input: DailyAidInput) => update((s) => { daily.addAid(s, actor(s), input); }),
      setDailyAidHidden: (id: string, hidden: boolean) => update((s) => { daily.setAidHidden(s, actor(s), id, hidden); }),
      removeDailyAid: (id: string) => update((s) => { daily.removeAid(s, actor(s), id); }),
      setDailyAidReminder: (id: string, every: number, to: string) => update((s) => { daily.setAidReminder(s, actor(s), id, every, to); }),
      dailyAidDone: (id: string) => update((s) => { daily.aidDone(s, actor(s), id); }),
      addPaperPlace: (kind: PaperKind, where: string) => update((s) => { paperPlaces.addPlace(s, actor(s), kind, where); }),
      editPaperPlace: (id: string, where: string) => update((s) => { paperPlaces.editPlace(s, actor(s), id, where); }),
      setPaperAudience: (id: string, audience: PaperAudience) => update((s) => { paperPlaces.setAudience(s, actor(s), id, audience); }),
      removePaperPlace: (id: string) => update((s) => { paperPlaces.removePlace(s, actor(s), id); }),
      addRecapToVisit: (date: string) => update((s) => { pastRecaps.addRecapToVisit(s, actor(s), date); }),
      // Sprint 58: on-call evenings (CC-537, CC-538), the month recap (CC-549, CC-550), the holiday invite link (CC-555),
      // how loud alerts are and a test alert (CC-553, CC-539, CC-540), whose turn (CC-547, CC-548) and visit tasks
      // (CC-543, CC-544).
      setOnCall: (date: string, memberId: string) => update((s) => { onCall.setOnCall(s, actor(s), date, memberId); }),
      offerOnCall: (date: string) => update((s) => { onCall.offerNight(s, actor(s), date); }),
      withdrawOnCallOffer: (date: string) => update((s) => { onCall.withdrawOffer(s, actor(s), date); }),
      takeOnCall: (date: string) => update((s) => { onCall.takeNight(s, actor(s), date); }),
      viewMonthRecap: (month: string) => update((s) => { monthRecap.viewRecap(s, actor(s), month); }),
      printMonthRecap: (month: string) => update((s) => { monthRecap.printRecap(s, actor(s), month); }),
      copyHolidayLink: (memberId: string) => update((s) => { holidayInvite.copyHolidayLink(s, actor(s), memberId); }),
      setAlertLevel: (level: AlertLevel) => update((s) => { alertLevels.setAlertLevel(s, actor(s), level); }),
      skipAlertLevel: () => update((s) => { alertLevels.skipAlertLevel(s, actor(s)); }),
      sendTestAlert: (via: TestAlert["via"]) => update((s) => { alertLevels.sendTest(s, actor(s), via); }),
      sawTestAlert: () => update((s) => { alertLevels.sawTest(s, actor(s)); }),
      clearTestAlert: () => update((s) => { alertLevels.clearTest(s, actor(s)); }),
      setIncludeInSuggestions: (on: boolean) => update((s) => { fairShare.setIncluded(s, actor(s), on); }),
      postHelpWithTurn: (input: help.HelpInput, pick?: string) => update((s) => {
        const r = help.postHelp(s, actor(s), input);
        if (r && pick) fairShare.setTurn(s, actor(s), r.id, pick);
      }),
      addTaskToVisit: (visitKey: string, helpId: string, seenRev: number) => update((s) => { visitTasks.addToVisit(s, actor(s), visitKey, helpId, seenRev); }),
      checkInVisitTasks: (visitKey: string, doneIds: string[]) => update((s) => { visitTasks.checkInVisit(s, actor(s), visitKey, doneIds); }),
      // Sprint 59: a friendly hello (CC-546), the next-shift preview (CC-237) and corrections to a record (CC-351).
      sendHello: (memberId: string) => update((s) => { quiet59.sendHello(s, actor(s), memberId); }),
      viewShiftPreview: () => update((s) => { preview59.viewPreview(s, actor(s)); }),
      setShiftPreview: (caregiverId: string, on: boolean) => update((s) => { preview59.setPreview(s, actor(s), caregiverId, on); }),
      askCorrection: (input: corrections59.AskInput) => update((s) => { corrections59.askCorrection(s, actor(s), input); }),
      acceptCorrection: (id: string, words: string) => update((s) => { corrections59.acceptCorrection(s, actor(s), id, words); }),
      declineCorrection: (id: string, reason: string) => update((s) => { corrections59.declineCorrection(s, actor(s), id, reason); }),
      addCorrectionStatement: (id: string, text: string) => update((s) => { corrections59.addStatement(s, actor(s), id, text); }),
      // Sprint 60: running late (CC-557), how long I can stay (CC-561), arriving and leaving, and waiting on someone
      // (CC-559, CC-560). Quick add (CC-565) fills the form in the browser and saves through postHelpWithTurn.
      setVisitLate: (visitKey: string, min: number) => update((s) => { visitTimes60.setLate(s, actor(s), visitKey, min); }),
      setVisitStay: (visitKey: string, min: number | null) => update((s) => { visitTimes60.setStay(s, actor(s), visitKey, min); }),
      visitArrived: (visitKey: string) => update((s) => { visitTimes60.markArrived(s, actor(s), visitKey); }),
      visitLeft: (visitKey: string) => update((s) => { visitTimes60.markLeft(s, actor(s), visitKey); }),
      setHelpWaiting: (id: string, on: string, checkBack?: string) => update((s) => { waiting60.setWaiting(s, actor(s), id, on, checkBack); }),
      helpBackToOpen: (id: string) => update((s) => { waiting60.backToOpen(s, actor(s), id); }),
      keepHelpWaiting: (id: string) => update((s) => { waiting60.keepWaiting(s, actor(s), id); }),
      // Sprint 61: links to a task or appointment (CC-563, CC-564) and My notes (CC-567, CC-568).
      openItemLink: (kind: string, id: string) => update((s) => { links61.openItem(s, actor(s), kind, id); }),
      copyItemLink: (kind: string, id: string) => update((s) => { links61.copyItem(s, actor(s), kind, id); }),
      addPrivateNote: (text: string) => update((s) => { notes61.addNote(s, actor(s), text); }),
      editPrivateNote: (id: string, text: string) => update((s) => { notes61.editNote(s, actor(s), id, text); }),
      deletePrivateNote: (id: string) => update((s) => { notes61.deleteNote(s, actor(s), id); }),
      sharePrivateNote: (id: string) => update((s) => { notes61.shareNote(s, actor(s), id); }),
      /** CC-591: hide the morning card until this person's next morning. */
      hideMorning: () => update((s) => { morning.hideMorning(s, actor(s)); }),
      /** CC-593: a member's own weekly rest check. Nothing here is written to the access log. */
      setRestCheck: (on: boolean, day?: number) => update((s) => { rest.setCheck(s, actor(s), on, day); }),
      answerRestCheck: (level?: RestLevel) => update((s) => { rest.answer(s, actor(s), level); }),
      deleteRestAnswers: () => update((s) => { rest.deleteAnswers(s, actor(s)); }),
      /** CC-596: add a second medicine with the same name, with a short reason on both. */
      keepBothMeds: (med: Medication, reason: string) => update((s) => { twin.keepBoth(s, actor(s), med, reason); }),
      /** CC-587: Elder's food notes. */
      addFood: (kind: FoodKind, text: string) => update((s) => { food.addFood(s, actor(s), kind, text); }),
      editFood: (id: string, kind: FoodKind, text: string) => update((s) => { food.editFood(s, actor(s), id, kind, text); }),
      removeFood: (id: string) => update((s) => { food.removeFood(s, actor(s), id); }),
      shareFood: (id: string, ids: string[]) => update((s) => { food.shareFood(s, actor(s), id, ids); }),
      seenFood: () => update((s) => { food.seenFood(s, actor(s)); }),
      /** CC-597: How to help me move. Guardian's words wait for Elder's yes. */
      saveMove: (key: MoveKey, text: string) => update((s) => { moves.saveMove(s, actor(s), key, text); }),
      answerMove: (key: MoveKey, ok: boolean) => update((s) => { moves.answerDraft(s, actor(s), key, ok); }),
      shareMove: (key: MoveKey, ids: string[]) => update((s) => { moves.shareMove(s, actor(s), key, ids); }),
      /** CC-602: add the ticked tasks and standing jobs of one starter. */
      addStarter: (key: starters65.StarterKey, ids: string[]) => update((s) => { starters65.addStarter(s, actor(s), key, ids); }),
      /** CC-604, CC-605: a sitter's read-only week. Opening it needs no sign-in, so it isn't tied to a persona. */
      askSitterLink: (days: number) => update((s) => { sitter.askLink(s, actor(s), days); }),
      answerSitterLink: (id: string, ok: boolean, extra?: { meds?: boolean; notes?: boolean }) => update((s) => { sitter.answerLink(s, actor(s), id, ok, extra); }),
      setSitterExtra: (id: string, extra: { meds?: boolean; notes?: boolean }) => update((s) => { sitter.setExtra(s, actor(s), id, extra); }),
      endSitterLink: (id: string) => update((s) => { sitter.endLink(s, actor(s), id); }),
      openSitterLink: (code: string) => update((s) => { sitter.openedLink(s, code); }),
      /** CC-607: Elder asks Guardian about one line of Who looked this week. */
      askAboutView: (memberId: string, day: string, area: ViewArea) => update((s) => { looked.askAboutView(s, actor(s), memberId, day, area); }),
      /** CC-609: the reviewed rows of a pasted hospital list, added together. */
      addDischargeMeds: (planId: string, meds: medChanges.DischargeInput[]) => update((s) => { for (const m of meds) medChanges.addDischargeMed(s, actor(s), planId, m); }),
      // Sprint 62: "Want a reminder for this?" (CC-577), the switch for it (CC-578) and printing the hand-off (CC-580).
      setItemReminder: (kind: ReminderItemKind, id: string) => update((s) => { reminders62.setItemReminder(s, actor(s), kind, id); }),
      declineItemReminder: (kind: ReminderItemKind, id: string) => update((s) => { reminders62.declineReminder(s, actor(s), kind, id); }),
      setAskReminders: (on: boolean) => update((s) => { reminders62.setAskReminders(s, actor(s), on); }),
      printedHandoff: () => update((s) => { print62.recordPrint(s, actor(s)); }),
      askTrendAtVisit: (item: CheckinItemKey) => update((s) => { trends.askAtNextVisit(s, actor(s), item); }),
      restoreNoteVersion: (revisionId: string) => update((s) => { revisions.restoreNoteVersion(s, actor(s), revisionId); }),
      moveTasks: (ids: string[], day: string) => update((s) => { bulk.moveMany(s, actor(s), ids, day); }),
      handOverTasks: (ids: string[], to: string) => update((s) => { bulk.handOverMany(s, actor(s), ids, to); }),
      recordVisitReport: (apptId: string, recipient: ReportRecipient) => update((s) => { doctorReport.recordReport(s, actor(s), apptId, recipient); }),
      readChat: () => update((s) => everyday.readChat(s, actor(s))),
      setChatPro: (memberId: string, on: boolean) => update((s) => everyday.setChatPro(s, actor(s), memberId, on)),
      // Sprint 27: Circle Messages (CC-249 to CC-256)
      editChat: (id: string, text: string) => update((s) => { circle.editChat(s, actor(s), id, text); }),
      takeBackChat: (id: string) => update((s) => { circle.takeBack(s, actor(s), id); }),
      pinChat: (id: string, replaceId?: string) => update((s) => { circle.pinMessage(s, actor(s), id, replaceId); }),
      unpinChat: (id: string) => update((s) => { circle.unpinMessage(s, actor(s), id); }),
      scheduleChat: (text: string, sendAt: string) => update((s) => { circle.scheduleChat(s, actor(s), text, sendAt); }),
      changeScheduledChat: (id: string, text: string, sendAt: string) => update((s) => { circle.changeScheduled(s, actor(s), id, text, sendAt); }),
      sendScheduledNow: (id: string) => update((s) => { circle.sendScheduledNow(s, actor(s), id); }),
      cancelScheduledChat: (id: string) => update((s) => { circle.cancelScheduled(s, actor(s), id); }),
      muteChat: (how: "morning" | "day") => update((s) => { circle.muteChat(s, actor(s), how); }),
      unmuteChat: () => update((s) => { circle.unmuteChat(s, actor(s)); }),
      loadCircleMessages: () => update((s) => { circle.loadCircleMessagesDemo(s); }),
      /** CC-87: only Elder decides whether her guardian sees her health readings. */
      setHealthSharing: (on: boolean) => update((s) => {
        if (actor(s) !== ELDER) { audit(s, actor(s), "denied", "change health sharing"); return; }
        s.settings.vitals.shareWithGuardian = on;
        audit(s, ELDER, "updated", on ? "health sharing (on)" : "health sharing (off)");
        pushAlert(s, { to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: on ? "Elder is sharing her health readings with you again." : "Elder stopped sharing her health readings. Her medicines, check-ins and SOS still work as before." });
      }),
      docViewed: (id: string) => update((s) => { audit(s, actor(s), "viewed", `document ${ref("doc", id)}`); }),
      invite: (m: Pick<Member, "name" | "role" | "relation" | "phone" | "expiresOn">) => update((s) => {
        if (!guard(s, "invite", "circle")) return;
        const colors = ["#FF6482", "#64D2FF", "#BF5AF2", "#FFD60A", "#32D74B"];
        s.members.push({ ...m, id: uid("m"), short: m.name.split(" ")[0], color: colors[s.members.length % colors.length], status: "pending", invitedAt: clock(s).toISOString(), verification: m.role === "guardian" ? "none" : undefined });
        pushAlert(s, { to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `${m.name} was invited to your circle as ${m.relation}.`, link: "/app/elder/privacy" });
        audit(s, actor(s), "created", `an invitation for ${m.name}`);
      }),
      acceptInvite: (id: string) => update((s) => { const m = s.members.find((x) => x.id === id); if (m) { m.status = "active"; welcome.markGuideDue(m); } }),
      revoke: (id: string) => update((s) => {
        // Sprint 52, CC-437/438: removing someone hands their jobs and help back and tells Elder (or Guardian).
        const m = s.members.find((x) => x.id === id);
        if (!m || m.role === "elder" || m.role === "guardian") return;
        exits.removeMember(s, actor(s), id);
      }),
      settings: (patch: Partial<Settings>) => update((s) => { applySettings(s, actor(s), patch); }),
      /** CC-22: consent by the elder, or by her guardian on her behalf with a documented reason. */
      acceptConsent: (onBehalfReason?: string) => update((s) => {
        const who = actor(s);
        const ok = onBehalfReason ? roleOf(s, who) === "guardian" && member(s, who)?.verification === "verified" : who === ELDER;
        if (!ok) { audit(s, who, "denied", "accept the privacy agreement"); return; }
        s.settings.consent = { version: "1.0", at: clock(s).toISOString(), by: actor(s), onBehalfReason };
      }),
      markRead: (p: Persona) => update((s) => { for (const a of s.alerts) if (a.to.includes(p) && !a.read.includes(p)) a.read.push(p); }),
      exported: () => update((s) => { if (guard(s, "export", "data")) audit(s, actor(s), "exported", "a full copy of the circle's data"); }),
      denied: (resource: string) => update((s) => { audit(s, actor(s), "denied", resource); }),
      toured: (p: Persona) => update((s) => { s.settings.toured = { ...s.settings.toured, [p]: true }; }),
      requestSetupCall: () => update((s) => { s.settings.setupCallRequested = clock(s).toISOString(); }),
      /** CC-335: Guardian hides the setup checklist. */
      hideSetup: () => update((s) => { setup.hideSetup(s); }),
      /** CC-335 presenter control: the demo as a family that has just signed up. Starts from the demo's own data. */
      loadNewAccount: () => {
        // Keep the presenter where they are: Guardian stays signed in on this device, and the demo clock stays put.
        const cur = latest.current;
        const s = seed();
        setup.loadNewAccountDemo(s);
        s.persona = cur.persona;
        s.signedIn = { ...s.signedIn, guardian: cur.signedIn.guardian };
        s.clockOffsetMin = cur.clockOffsetMin;
        setState(s);
        viewed.current = {};
      },
    };
  }, [update, updateAlways]);

  return { state, actions, me };
}

const saver = createSaver<State>(
  (state) => (cryptoAvailable() ? encryptForStorage(state) : JSON.stringify(state)),
  (encoded) => localStorage.setItem(STATE_KEY, encoded),
);
async function readStored() {
  return cryptoAvailable() ? loadEncrypted<State>(STATE_KEY) : (JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as State | null);
}

/** CC-380: when the public demo last started fresh, as the server reports it. Undefined anywhere else. */
async function demoResetAt(): Promise<string | undefined> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 1500);
    const r = await fetch("/api/config", { signal: ctl.signal, headers: { accept: "application/json" } });
    clearTimeout(timer);
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return undefined;
    const c = (await r.json()) as { demo?: boolean; demoResetAt?: string };
    return c.demo ? c.demoResetAt : undefined;
  } catch {
    return undefined;
  }
}

async function loadState(): Promise<State> {
  try {
    // Start loading the device key now, so the first save after a change isn't held up by it (CC-195).
    // Not awaited: a slow or blocked IndexedDB must not keep the app from opening.
    if (cryptoAvailable()) deviceKey().catch(() => {});
    const [s, resetAt] = await Promise.all([readStored(), demoResetAt()]);
    // Sprint 47, CC-380: on the public demo, a copy made before the server's last 3:00 AM Pacific reset starts fresh.
    // The server's clock decides, so a page clock moved forward (as the browser tests do) never wipes the demo.
    if (s && s.version === STATE_VERSION && !resetSince(s.seededAt, resetAt)) return s;
  } catch {
    /* storage unavailable or unreadable — start a fresh demo */
  }
  return seed();
}

export type Store = ReturnType<typeof useStoreState>;
const Ctx = StoreCtx;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [initial, setInitial] = useState<State | null>(null);
  useEffect(() => { loadState().then(setInitial); }, []);
  if (!initial) return <div className="boot" aria-busy="true" aria-label="Opening Circle Care" />;
  return <Loaded initial={initial}>{children}</Loaded>;
}

function Loaded({ initial, children }: { initial: State; children: ReactNode }) {
  const store = useStoreState(initial);
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export { useStore, useOptionalStore };

/** UI-side permission check, mirroring the data-layer guard. */
export function useCan(action: Action, resource: Resource) {
  const { state, me } = useStore();
  return can(state, me, action, resource);
}

export { ELDER, GUARDIAN, CAREGIVER, FAMILY, member, tasksFor };
export type { Approval };
