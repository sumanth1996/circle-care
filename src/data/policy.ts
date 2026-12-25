import type { State, Member } from "./types";
import { clock, todayOf } from "./selectors";

// Role permission matrix (CC-18) and the single enforcement point every
// action goes through (CC-19). In this prototype the check runs in the
// data layer on the device; in production the identical policy runs in the
// API so no client can bypass it. See docs/security/permission-matrix.md.

export type Resource =
  | "meds" | "doses" | "tasks" | "notes" | "notes.private" | "docs" | "docs.legal" | "approvals"
  | "handoffs" | "vitals" | "appointments" | "circle" | "schedule" | "history" | "digest" | "audit" | "settings" | "emergencyCard" | "sos" | "data"
  | "supply" | "wellbeing" | "chat" | "help" | "plan" | "questions" | "visitNotes"
  | "careSupplies" | "careSupplies.cost"
  | "calls" | "calls.admin" | "calls.ref" | "aboutMe" | "away"
  | "checkinCall" | "checkinCall.number"
  | "quietDays" | "memoryAids" | "scams" | "tips" | "decisions" | "changes" | "careCheck"
  | "safeWord" | "callChecks" | "power" | "weatherCheck"
  // Sprint 41, CC-171 and CC-157.
  | "careCredentials" | "docs.renewals"
  | "hours" // Sprint 41, CC-152
  // Sprint 41, CC-141
  | "weeklyCalls"
  // Sprint 45: CC-215, CC-216, CC-220, CC-223 – CC-225
  | "discharge" | "warningSigns" | "advanceCare" | "textMembers"
  // Sprint 46: CC-357 – CC-359 and CC-361 – CC-363
  | "visits" | "standingJobs"
  // Sprint 47: CC-386, CC-387, CC-364, CC-365, CC-391, CC-367, CC-352
  | "thanks" | "visitCheckins" | "helpProfile" | "coordTime" | "disclosures"
  // Sprint 48: CC-158, CC-159, CC-348, CC-423, CC-424
  | "carePlan" | "emergencyAccess" | "quickReplies"
  // Sprint 49: CC-406, CC-407, CC-411, CC-412, CC-148, CC-388, CC-118
  | "contacts" | "medHistory" | "wellbeingCheckin" | "calendarFeed" | "visitReport"
  // Sprint 52: CC-439 – CC-518 (vaccines, usual day, meals and sleep, voice notes, medicine chart, hospital stay, falls,
  // spare keys, errand runs).
  | "vaccines" | "usualDay" | "mealsSleep" | "voiceNotes" | "medChart" | "hospitalStay" | "falls" | "spareKeys" | "errands"
  // Sprint 53: CC-530, CC-531 (announcements board) and CC-519, CC-520 (Elder's weekly goal).
  | "announcements" | "weeklyGoal"
  // Sprint 54: CC-413, CC-414 (house notes), CC-415, CC-416 (welcome guide), CC-393, CC-394 (care binder), CC-371 (life
  // story) and CC-409, CC-410 (key information reviews).
  | "houseNotes" | "welcomeGuide" | "binder" | "lifeStory" | "keyReview"
  // Sprint 55: CC-369, CC-370 (wish list), CC-396, CC-397 (year recap), CC-487, CC-488 (photo of the day), CC-532,
  // CC-533 (dates to remember), CC-522, CC-523 (Not today) and CC-472 (a visitor's message on the countdown).
  | "wishList" | "yearRecap" | "dayPhotos" | "datesToRemember" | "notToday" | "visitMessages"
  // Sprint 57: CC-505, CC-506 (everyday aids), CC-528, CC-529 (where papers are kept) and CC-526 (past recaps).
  | "dailyAids" | "papers" | "recapHistory"
  // Sprint 58: CC-537, CC-538 (who is on call each evening) and CC-549, CC-550 (the monthly circle recap).
  | "onCall" | "monthRecap"
  // Sprint 59: CC-545, CC-546 (quiet members and a friendly hello), CC-237 (next-shift preview) and CC-351 (asking for a
  // correction to a record).
  | "hellos" | "shiftPreview" | "corrections"
  // Sprint 60: CC-557, CC-558, CC-561, CC-562 (running late and how long a visitor can stay).
  | "visitTimes"
  // Sprint 61: CC-567, CC-568 (a member's own private notes, and sharing a copy with the circle).
  | "privateNotes"
  | "restCheck"
  | "sitterLinks"
  | "viewAsks"
  // Sprint 62: CC-577, CC-578 (a reminder for a medicine, task or visit a person just added).
  | "itemReminders";
// Sprint 41, CC-149: "ask" is its own action, so asking the circle to cover never widens who may write help requests.
export type Action = "read" | "write" | "propose" | "approve" | "invite" | "revoke" | "export" | "delete" | "review" | "respond" | "ask";

/** A rule is a role, or "pro@shift": a professional caregiver currently checked in. */
type Rule = Member["role"] | "pro@shift" | "reviewer";

export const MATRIX: Record<Resource, Partial<Record<Action, Rule[]>>> = {
  meds:            { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian"], propose: ["family", "pro@shift"] },
  doses:           { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian", "family", "pro@shift"] },
  tasks:           { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian", "family", "pro@shift"], propose: ["family", "pro@shift"] },
  notes:           { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian", "family", "pro@shift"] },
  "notes.private": { read: ["guardian"], write: ["guardian", "family", "pro@shift"] },
  docs:            { read: ["elder", "guardian", "family", "pro@shift"], write: ["guardian", "family", "pro@shift"] },
  "docs.legal":    { read: ["elder", "guardian"], write: ["guardian"], review: ["reviewer"] },
  approvals:       { read: ["elder", "guardian"], approve: ["guardian"], propose: ["family", "pro@shift", "pro"] },
  handoffs:        { read: ["guardian", "family", "pro"], write: ["pro@shift"] },
  vitals:          { read: ["elder", "guardian"], write: ["guardian"] },
  appointments:    { read: ["elder", "guardian", "family", "pro"], write: ["guardian"] },
  circle:          { read: ["elder", "guardian", "family", "pro"], invite: ["elder", "guardian"], revoke: ["elder", "guardian"] },
  schedule:        { read: ["elder", "guardian", "family", "pro"], write: ["guardian"], propose: ["pro", "family"] },
  history:         { read: ["elder", "guardian", "family"] },
  digest:          { read: ["elder", "guardian"] },
  audit:           { read: ["elder", "guardian"] },
  settings:        { read: ["elder", "guardian"], write: ["guardian"] },
  emergencyCard:   { read: ["elder", "guardian", "family", "pro"], write: ["elder"], propose: ["guardian"] },
  sos:             { read: ["elder", "guardian", "family", "pro"], write: ["elder"], respond: ["guardian", "family", "pro"] },
  data:            { export: ["elder", "guardian"], delete: ["elder", "guardian"] },
  // Sprint 12 — Everyday Care (CC-120 – CC-121, CC-142 – CC-143)
  supply:          { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian", "family", "pro@shift"] },
  wellbeing:       { read: ["elder", "guardian"], write: ["elder"] },
  // Sprint 40 — Shared Care Supplies (CC-322 – CC-324), separate from medicine supply. Elder and Guardian add and remove
  // items; anyone who sees the names flags one as running low or restocked (respond). A paid caregiver only while on
  // shift. Item names are narrowed further to the people Elder picks under "Care supply names" (canSeeSupplyNames).
  careSupplies:    { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian"], respond: ["elder", "guardian", "family", "pro@shift"] },
  // CC-323, CC-324: what restocking cost. Only Elder and Guardian read it. Family and caregivers write only the cost of a
  // pick-up they finished, once, and never see it again (careSupplies.ts).
  "careSupplies.cost": { read: ["elder", "guardian"], write: ["elder", "guardian", "family", "pro@shift"] },
  // CC-164: paid caregivers are in the family chat only once Elder or Guardian adds them (see can()).
  chat:            { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family", "pro"], invite: ["elder", "guardian"] },
  // Sprint 16 — Help board (CC-209, CC-210). Guardian posts and cancels; the people she picks claim and finish.
  // Who sees each request is narrowed further to its audience (see canSeeHelp in help.ts).
  // CC-211: Elder asks for a hand herself ("propose"), to the people she chose in her Privacy Center.
  // Sprint 41, CC-149: a paid caregiver asks the circle to cover a task or a visit only while checked in (ask).
  help:            { read: ["elder", "guardian", "family", "pro"], write: ["guardian"], respond: ["guardian", "family", "pro"], propose: ["elder"], ask: ["pro@shift"] },
  // Sprint 17 — Coming Home plan (CC-213, CC-214). Guardian writes it; others see only items given to them, as help requests.
  plan:            { read: ["elder", "guardian"], write: ["guardian"] },
  // CC-217: the shared question list for an appointment. A paid caregiver only while on shift.
  questions:       { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian", "family", "pro@shift"] },
  // CC-218: reading follows appointment access. Writing is further limited to Elder, Guardian and whoever went (visitNotes.ts).
  visitNotes:      { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family", "pro"] },
  // Sprint 19 — Call log (CC-226 – CC-228). Only Elder and Guardian add or change calls. Everyone else sees the
  // organization, the date and the next step; the outcome and the person spoken to need Elder's
  // "Insurance and admin details" choice (calls.admin), and only Elder and Guardian reveal a reference number.
  calls:           { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian"] },
  "calls.admin":   { read: ["elder", "guardian", "family", "pro@shift"] },
  "calls.ref":     { read: ["elder", "guardian"] },
  // CC-219: Elder's What matters to me page. Each section is narrowed further to the people she picks (aboutMe.ts).
  aboutMe:         { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian"] },
  // Sprint 20 — Away mode (CC-229 – CC-231). Only Guardian sets her dates; Elder and family see who covers.
  away:            { read: ["elder", "guardian", "family"], write: ["guardian"] },
  // Sprint 33 — Phone Check-in (CC-285 – CC-287). Elder and Guardian set up the daily call; only Elder turns it on
  // (checkinCalls.ts). Family see that it's set up, with the number masked; only Elder and Guardian see the number.
  checkinCall:     { read: ["elder", "guardian", "family"], write: ["elder", "guardian"] },
  "checkinCall.number": { read: ["elder", "guardian"], write: ["elder", "guardian"] },
  // Sprint 22 — Confident at Home. CC-129: only Elder says she's resting or away; Guardian and family see it.
  quietDays:       { read: ["elder", "guardian", "family"], write: ["elder"] },
  // CC-138, CC-139: family write notes for Elder; a caregiver reads them only while on shift. Elder turns any off.
  memoryAids:      { read: ["elder", "guardian", "family", "pro@shift"], write: ["guardian", "family"] },
  // CC-132, CC-133: Elder's scam reports reach her guardians only, never family or caregivers.
  scams:           { read: ["elder", "guardian"], write: ["elder"], respond: ["guardian"] },
  // CC-134: Elder's own progress through the tips.
  tips:            { read: ["elder"], write: ["elder"] },
  // Sprint 34 — Family decisions (CC-297 – CC-299). Guardian posts and decides; Elder and the people she adds give
  // their view. Family and caregivers see decisions only once Elder adds them (see can()).
  decisions:       { read: ["elder", "guardian", "family", "pro@shift"], write: ["guardian"], respond: ["elder", "guardian", "family", "pro@shift"] },
  // Sprint 29 — Noticed a Change (CC-257 – CC-263). Caregivers note a change at hand-off and family after their own
  // visit (changeNotes.ts); Elder reads every note about her. Everyone else, Guardian included, reads and writes only
  // while Elder has them on her list (see can()). Respond means mark settled (only Guardian or the writer).
  changes:         { read: ["elder", "guardian", "family", "pro@shift"], write: ["family", "pro@shift"], respond: ["guardian", "family", "pro@shift"] },
  // Sprint 35 — 3-Month Care Check (CC-303 – CC-305). Elder, Guardian and family are asked the three questions (write);
  // a paid caregiver is never asked and sees nothing. Only Guardian runs the review: Later, Continue and next steps
  // (respond). Who reads each answer is narrowed further (careCheck.ts): Elder's go to the people she picks.
  careCheck:       { read: ["elder", "guardian", "family"], write: ["elder", "guardian", "family"], respond: ["guardian"] },
  // Sprint 39 — Safe Word & Power-Out (CC-316 – CC-321).
  // CC-316: everyone in the circle may know Elder has a family safe word; only Elder sets it, and Guardian may suggest
  // one. Seeing the word itself needs Elder to have picked you (see can()), and a paid caregiver is never picked.
  safeWord:        { read: ["elder", "guardian", "family", "pro"], write: ["elder"], propose: ["guardian"] },
  // CC-317, CC-318: Elder asks "Is this really them?". The list is Elder's and Guardian's alone; the person asked only
  // answers their own question (safeWord.ts).
  callChecks:      { read: ["elder", "guardian"], write: ["elder"], respond: ["guardian", "family"] },
  // CC-319, CC-321: home equipment and the power backup plan. Item names are narrowed further to the people Elder
  // picks (powerOut.ts); everyone else sees "Needs power or cold: yes". A paid caregiver only while on shift.
  power:           { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian"] },
  // CC-320: Guardian's "Weather or power trouble" check-in; Elder answers it.
  weatherCheck:    { read: ["elder", "guardian"], write: ["guardian"], respond: ["elder"] },
  // Sprint 41, CC-171: paid caregivers' credentials (name and expiry date only). Guardian's alone: Elder, family and
  // caregivers never see the list. The caregiver it belongs to is only told when one of theirs expires soon.
  careCredentials: { read: ["guardian"], write: ["guardian"] },
  // Sprint 41, CC-157: renewal dates in Guardian's Documents list (name and date only). Guardian's alone; nothing in
  // the app shares it yet.
  "docs.renewals": { read: ["guardian"], write: ["guardian"] },
  // Sprint 41, CC-152: a paid caregiver's own hours from check-in and check-out. Only that caregiver (her own week,
  // see hours.ts) and Guardian read them; only the caregiver corrects a time or sends a week. Hours only, no pay.
  hours:           { read: ["guardian", "pro"], write: ["pro"] },
  // Sprint 41, CC-141: a regular weekly call to Elder. Guardian or a family member sets up their own; only its owner
  // changes, skips or stops it (weeklyCalls.ts). Elder sees it on her home. Caregivers don't.
  weeklyCalls:     { read: ["elder", "guardian", "family"], write: ["guardian", "family"] },
  // Sprint 45, CC-215: the hospital's medicine list and how it compares with Elder's. Elder's and Guardian's alone.
  discharge:       { read: ["elder", "guardian"], write: ["elder", "guardian"] },
  // Sprint 45, CC-216: the warning signs and Elder's answers. Its own entry, apart from the daily check-in: Guardian
  // writes the signs, only Elder answers, and only Guardian is told about a Yes.
  warningSigns:    { read: ["elder", "guardian"], write: ["guardian"], respond: ["elder"] },
  // Sprint 45, CC-220: that advance-care papers exist, where they're kept and who to call. Elder's and Guardian's alone;
  // Guardian proposes the emergency card line and only Elder decides it (advanceCare.ts).
  advanceCare:     { read: ["elder", "guardian"], write: ["elder", "guardian"], propose: ["guardian"] },
  // Sprint 45, CC-223 – CC-225: family members who get Circle Care by text. Guardian adds them; only Elder approves.
  textMembers:     { read: ["elder", "guardian"], write: ["guardian"], approve: ["elder"] },
  // Sprint 46, CC-357 – CC-359: the visits plan. Guardian and family add, move and remove their own visits; Elder sees the
  // same plan and asks for a quiet day (propose). Guardian marks holidays (approve). Caregivers aren't in it.
  visits:          { read: ["elder", "guardian", "family"], write: ["guardian", "family"], propose: ["elder"], approve: ["guardian"] },
  // Sprint 46, CC-361 – CC-363: standing jobs. Guardian creates them and nudges; Guardian and family adopt, tick, hand
  // back and cover rounds (respond). Elder and caregivers don't see family admin.
  standingJobs:    { read: ["guardian", "family"], write: ["guardian"], respond: ["guardian", "family"] },
  // Sprint 47, CC-386, CC-387: Elder and Guardian thank whoever finished help. Only the helper reads the note itself
  // (thanks.ts); everyone else who sees the job sees a "Thanked" mark.
  thanks:          { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian"] },
  // Sprint 47, CC-364, CC-365: whoever visited writes a check-in; only Elder decides who reads it (respond). Each
  // reader is narrowed further to Elder's choice and her legal-guardian setting (visitCheckins.ts).
  visitCheckins:   { read: ["elder", "guardian", "family"], write: ["guardian", "family"], respond: ["elder"] },
  // Sprint 47, CC-391: each member's help profile. The circle reads; each person writes only their own.
  helpProfile:     { read: ["elder", "guardian", "family", "pro"], write: ["guardian", "family", "pro"] },
  // Sprint 47, CC-367: coordination time. Guardian and family note their own; each reads only their own (coordinationTime.ts).
  coordTime:       { read: ["guardian", "family"], write: ["guardian", "family"] },
  // Sprint 47, CC-352: copies of Elder's information that left Circle Care. Only Elder reads the list; recording comes
  // with a download or an emergency card print or share that the person may already do (disclosures.ts).
  disclosures:     { read: ["elder"], write: ["elder", "guardian"] },
  // Sprint 48, CC-158, CC-159: Guardian walks through the care-plan setup; Elder reads the plan and says it's right or
  // asks for a change (respond).
  carePlan:        { read: ["elder", "guardian"], write: ["guardian"], respond: ["elder"] },
  // Sprint 48, CC-348: a paid caregiver in the circle opens break-glass access, only while off shift
  // (emergencyAccess.ts). Elder and Guardian read who opened it, when and why.
  emergencyAccess: { read: ["elder", "guardian"], write: ["pro"] },
  // Sprint 48, CC-423, CC-424: everyone in the chat uses the quick replies; only Guardian edits the list.
  quickReplies:    { read: ["elder", "guardian", "family", "pro"], write: ["guardian"] },
  // Sprint 49, CC-406, CC-407: the care team contacts book. Elder and Guardian add and edit; only Elder decides who
  // sees each contact (respond). Each reader is narrowed further to that contact's visibility (contacts.ts).
  contacts:        { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian"], respond: ["elder"] },
  // Sprint 49, CC-411, CC-412: recorded medicine changes follow medicine access. Elder and Guardian record them.
  medHistory:      { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian"] },
  // Sprint 49, CC-148: the weekly check-in for the people who look after Elder. Each person reads only their own
  // answers (wellbeingCheckin.ts); no other role, Elder included, ever sees them.
  wellbeingCheckin: { read: ["guardian", "family", "pro"], write: ["guardian", "family", "pro"] },
  // Sprint 49, CC-388: everyone turns their own calendar feed on or off. What's in it follows what they may see.
  calendarFeed:    { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family", "pro"] },
  // Sprint 49, CC-118: Guardian prepares a doctor-visit report and prints or shares it.
  visitReport:     { read: ["guardian"], export: ["guardian"] },
  // Sprint 52, CC-439: Elder and Guardian keep the vaccine record. Everyone else reads it only once Elder picks them
  // (canSeeVaccines in vaccines.ts); respond is Elder choosing who.
  vaccines:        { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian"], respond: ["elder"] },
  // Sprint 52, CC-443, CC-444: only Elder writes her usual day. Others read only the lines she shares (usualDay.ts).
  usualDay:        { read: ["elder", "guardian", "family", "pro"], write: ["elder"] },
  // Sprint 52, CC-479, CC-517: a caregiver on shift (or Guardian) logs meals and sleep. Readers see entries only while
  // Elder shares them, and only from when she started (mealsSleep.ts); respond is Elder's sharing switch.
  mealsSleep:      { read: ["elder", "guardian", "family", "pro"], write: ["guardian", "pro@shift"], respond: ["elder"] },
  // Sprint 52, CC-491, CC-492: everyone in the circle sends and hears voice notes; only Elder deletes one for everyone.
  voiceNotes:      { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family", "pro"], delete: ["elder"] },
  // Sprint 52, CC-495, CC-496: the printable medicine chart. Elder prints it; others ask her once a week (respond).
  medChart:        { read: ["elder", "guardian", "family", "pro"], export: ["elder", "guardian", "family", "pro"], respond: ["elder"] },
  // Sprint 52, CC-501, CC-502: Guardian starts and ends a hospital stay. The ward and reason go further only to the
  // people Elder picks (hospitalStay.ts); respond is her pick.
  hospitalStay:    { read: ["elder", "guardian", "family", "pro"], write: ["guardian"], respond: ["elder"] },
  // Sprint 52, CC-503, CC-504: anyone writes a fall down; only Elder and Guardian read the list.
  falls:           { read: ["elder", "guardian"], write: ["elder", "guardian", "family", "pro"] },
  // Sprint 52, CC-507, CC-508: only Elder says who holds a key and who may see that (spareKeys.ts).
  spareKeys:       { read: ["elder", "guardian", "family", "pro"], write: ["elder"] },
  // Sprint 52, CC-515, CC-516: anyone in the circle starts an errand run or adds to one.
  errands:         { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family", "pro"] },
  // Sprint 53, CC-530: everyone reads the board; only Guardian and Elder post. CC-531: only the author edits, pins or
  // archives (announcements.ts).
  announcements:   { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian"] },
  // Sprint 53, CC-519: only Elder sets her goal. Others read it unless she hides it; respond is a cheer (CC-520).
  weeklyGoal:      { read: ["elder", "guardian", "family", "pro"], write: ["elder"], respond: ["guardian", "family", "pro"] },
  // Sprint 54, CC-413: everyone reads house notes; Elder and Guardian write them. CC-414: a Family-only note is left out
  // for paid caregivers, every time it is read (houseNotes.ts).
  houseNotes:      { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian"] },
  // Sprint 54, CC-415, CC-416: everyone gets the guide; only Guardian writes its welcome note.
  welcomeGuide:    { read: ["elder", "guardian", "family", "pro"], write: ["guardian"] },
  // Sprint 54, CC-393: Guardian asks for and prints the binder. CC-394: respond is Elder's Approve or Leave out.
  binder:          { read: ["elder", "guardian"], write: ["guardian"], respond: ["elder"] },
  // Sprint 54, CC-371: Elder and family write sections; each is narrowed to the people Elder picks (lifeStory.ts).
  lifeStory:       { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family"] },
  // Sprint 54, CC-409, CC-410: everyone sees "Checked on"; only Guardian marks information still correct.
  keyReview:       { read: ["elder", "guardian", "family", "pro"], write: ["guardian"] },
  // Sprint 55, CC-369: Elder writes her wishes; Guardian and family claim one (respond). CC-370: Guardian suggests one
  // (propose) and only Elder accepts it. Who claimed is never shown to Elder or anyone else (wishList.ts).
  wishList:        { read: ["elder", "guardian", "family"], write: ["elder"], propose: ["guardian"], respond: ["guardian", "family"] },
  // Sprint 55, CC-396: everyone reads the counts. CC-397: only Elder writes her message.
  yearRecap:       { read: ["elder", "guardian", "family", "pro"], write: ["elder"] },
  // Sprint 55, CC-487: Guardian and family post a stock photo. CC-488: Elder hides or keeps it (respond).
  dayPhotos:       { read: ["elder", "guardian", "family"], write: ["guardian", "family"], respond: ["elder"] },
  // Sprint 55, CC-532: Elder, Guardian and family add dates; everyone reads them. CC-533's note is each person's choice.
  datesToRemember: { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family"] },
  // Sprint 55, CC-522: only Elder says Not today. Everyone sees that visits are held, never why.
  notToday:        { read: ["elder", "guardian", "family", "pro"], write: ["elder"] },
  // Sprint 55, CC-472: a visitor writes on their own visit; Elder hides it (respond).
  visitMessages:   { read: ["elder", "guardian", "family"], write: ["guardian", "family"], respond: ["elder"] },
  // Sprint 57, CC-505, CC-506: anyone in the circle adds an aid or a reminder (a caregiver while on shift). Only Elder
  // hides an aid, and then only Elder and Guardian see it (dailyAids.ts).
  dailyAids:       { read: ["elder", "guardian", "family", "pro@shift"], write: ["elder", "guardian", "family", "pro@shift"] },
  // Sprint 57, CC-528, CC-529: Elder and Guardian say where papers are kept. Each entry shows to Only Guardian or the
  // whole circle; Elder's choice wins (papers.ts).
  papers:          { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian"] },
  // Sprint 57, CC-526: Guardian browses past evening recaps; Elder's wellbeing in them follows today's sharing.
  recapHistory:    { read: ["guardian"] },
  // Sprint 58, CC-537, CC-538: the whole circle sees who is on call; only Guardian sets the rota; the person on call
  // offers a night and anyone else who can be on call takes it (respond). Role names only (onCall.ts).
  onCall:          { read: ["elder", "guardian", "family", "pro"], write: ["guardian"], respond: ["guardian", "family", "pro"] },
  // Sprint 58, CC-549, CC-550: Guardian alone reads and prints the month's counts by role (monthRecap.ts).
  monthRecap:      { read: ["guardian"], export: ["guardian"] },
  // Sprint 59, CC-545, CC-546: only Guardian sees who has gone quiet and sends a friendly hello (quietMembers.ts).
  hellos:          { read: ["guardian"], write: ["guardian"] },
  // Sprint 59, CC-237: a caregiver reads tomorrow's task titles and times from 5 PM; Guardian turns it off for them.
  shiftPreview:    { read: ["pro"], write: ["guardian"] },
  // Sprint 59, CC-351: Elder (or Guardian with her) asks; the person who can change the record answers (respond).
  corrections:     { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian"], respond: ["guardian", "family", "pro"] },
  // Sprint 60, CC-557, CC-561: only the person who has the visit sets its new time and how long they can stay
  // (visitTimes.ts checks it's theirs). Elder reads them on her home (CC-558, CC-562); the circle gets one calm note.
  visitTimes:      { read: ["elder", "guardian", "family", "pro"], write: ["guardian", "family", "pro"] },
  // Sprint 61, CC-567, CC-568: every member keeps their own private notes. privateNotes.ts lets only the author read,
  // change, delete or share one; a copy shared with the circle goes through the family chat's own rules.
  privateNotes:    { read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family", "pro"] },
  // Sprint 62, CC-577, CC-578: a person's own reminders for an item they added (itemReminders.ts also checks they may
  // add that kind of item). Elder has her own reminders read aloud, so she isn't asked. Printing today's hand-off
  // (CC-579, CC-580) reads "handoffs" and each part by its own resource.
  itemReminders:   { read: ["guardian", "family", "pro"], write: ["guardian", "family", "pro"] },
  // Sprint 65, CC-593, CC-594: a member's own weekly rest check. restCheck.ts lets only that member read or change it,
  // and nothing about it goes in the access log, because a line there would tell Elder and Guardian that they use it.
  restCheck:       { read: ["guardian", "family", "pro"], write: ["guardian", "family", "pro"] },
  // Sprint 65, CC-604, CC-605: Guardian asks for a sitter link and Elder says yes (respond); either ends it. Family and
  // caregivers never see that a link exists. Food and moving notes (CC-587, CC-597) follow "aboutMe".
  sitterLinks:     { read: ["elder", "guardian"], write: ["guardian"], respond: ["elder"] },
  // Sprint 65, CC-606, CC-607: only Elder opens Who looked this week and asks about a line. Guardian gets a calm note.
  viewAsks:        { read: ["elder"], write: ["elder"] },
};

/**
 * Even when sharing is paused, these stay available to family and caregivers. CC-317: a family member Elder asks
 * "Is this really them?" can still answer, because Elder asked them herself.
 */
const ALWAYS_SHARED: Resource[] = ["sos", "emergencyCard", "circle", "callChecks", "emergencyAccess"];

export function roleOf(s: State, actorId: string): Rule | null {
  if (actorId === "trust-safety") return "reviewer";
  const m = s.members.find((x) => x.id === actorId);
  if (!m || m.status !== "active") return null;
  return m.role;
}

/**
 * CC-258: who Elder lets see change notes about her. Until she chooses, Guardian and the paid caregivers (only while
 * they're on shift, by the matrix). Only active members count.
 */
export function changeNotesPeople(s: State): string[] {
  const active = s.members.filter((m) => m.status === "active" && m.role !== "elder");
  const list = s.settings.changeNotesTo ?? active.filter((m) => m.role === "guardian" || m.role === "pro").map((m) => m.id);
  const ok = new Set(active.map((m) => m.id));
  return list.filter((id) => ok.has(id));
}

/**
 * CC-322: who Elder lets see the names of her care supplies. Until she chooses, Guardian only. Elder always sees them
 * (canSeeSupplyNames). Only active members count.
 */
export function supplyNamesPeople(s: State): string[] {
  const active = s.members.filter((m) => m.status === "active" && m.role !== "elder");
  const list = s.settings.careSupplyNamesTo ?? active.filter((m) => m.role === "guardian").map((m) => m.id);
  const ok = new Set(active.map((m) => m.id));
  return list.filter((id) => ok.has(id));
}

/** CC-322: whether someone sees care supply names: Elder, or someone she picked who can read the list right now. */
export function canSeeSupplyNames(s: State, actorId: string) {
  if (!can(s, actorId, "read", "careSupplies")) return false;
  return roleOf(s, actorId) === "elder" || supplyNamesPeople(s).includes(actorId);
}

export function onShift(s: State, actorId: string) {
  return s.visits.some((v) => v.caregiverId === actorId && v.date === todayOf(s) && !!v.checkIn && !v.checkOut);
}

/**
 * Sprint 48, CC-348: whether a caregiver holds break-glass access right now. It ends by time alone, 60 minutes after it
 * opened, so a screen left open can't keep reading after that. Ending it early stops it at once.
 */
export function emergencyGrantFor(s: State, actorId: string) {
  const now = clock(s).toISOString();
  return (s.emergencyGrants ?? []).find((g) => g.by === actorId && !g.endedAt && g.expiresAt > now);
}

export function can(s: State, actorId: string, action: Action, resource: Resource): boolean {
  const role = roleOf(s, actorId);
  if (!role) return false;
  // CC-348: break-glass access reads the medicine list (the emergency card is already open to caregivers), read-only,
  // even while sharing is paused, because it's for an emergency.
  if (role === "pro" && action === "read" && (resource === "meds" || resource === "emergencyCard") && emergencyGrantFor(s, actorId)) return true;
  const rules = MATRIX[resource][action] ?? [];
  const allowed = rules.includes(role) || (role === "pro" && rules.includes("pro@shift") && onShift(s, actorId));
  if (!allowed) return false;
  // Sprint 49, CC-384: what Elder stopped sharing with this one person, from her preview of what they see.
  if (role !== "elder" && !ALWAYS_SHARED.includes(resource) && s.settings.stopShared?.[actorId]?.includes(resource)) return false;
  // Sprint 45, CC-223 – CC-225: someone in the circle only by text has no app and no sign-in. They can only see and
  // take help requests, through their texts.
  if (role === "family" && s.members.find((m) => m.id === actorId)?.textOnly && resource !== "help") return false;
  // The elder's "Pause sharing" switch (CC-81) limits family and caregivers to emergencies.
  if (s.settings.sharingPaused && (role === "family" || role === "pro") && !ALWAYS_SHARED.includes(resource)) return false;
  // Health readings reach the guardian only while Elder chooses to share them (CC-87).
  if (resource === "vitals" && role === "guardian" && action === "read" && !s.settings.vitals.shareWithGuardian) return false;
  // Feeling, water and meals reach the guardian only while Elder shares them (CC-143).
  // Pausing all sharing hides them too: only emergency alerts are shared then.
  if (resource === "wellbeing" && role === "guardian" && (!s.settings.dailyLog.shareWithGuardian || s.settings.sharingPaused)) return false;
  // CC-164: a paid caregiver reads and writes in the family chat only after someone adds them.
  if (resource === "chat" && role === "pro" && !s.chat.pros.includes(actorId)) return false;
  // CC-226: insurance and admin details reach family and caregivers only when Elder picks them.
  if (resource === "calls.admin" && (role === "family" || role === "pro") && !(s.settings.adminTo ?? []).includes(actorId)) return false;
  // CC-297: family decisions reach family and caregivers only when Elder adds them.
  if (resource === "decisions" && (role === "family" || role === "pro") && !(s.settings.decisionsTo ?? []).includes(actorId)) return false;
  // CC-258: change notes reach Guardian, family and caregivers only while Elder has them on her list, and pausing all
  // sharing pauses them for Guardian too (the CC-143 rule).
  if (resource === "changes" && role !== "elder" && !changeNotesPeople(s).includes(actorId)) return false;
  if (resource === "changes" && role === "guardian" && s.settings.sharingPaused) return false;
  return true;
}

/**
 * CC-316: whether someone may see the family safe word itself: Elder, or a guardian or family member she picked who
 * can still read it. A paid caregiver never can.
 */
export function canRevealSafeWord(s: State, actorId: string): boolean {
  const role = roleOf(s, actorId);
  if (!s.safeWord || !role || !can(s, actorId, "read", "safeWord")) return false;
  if (role === "elder") return true;
  return (role === "guardian" || role === "family") && s.safeWord.people.includes(actorId);
}

/** Plain-language summary of the matrix, for docs and the Privacy Center. */
export function describe(role: Member["role"]) {
  const out: string[] = [];
  for (const [res, acts] of Object.entries(MATRIX)) {
    const ok = Object.entries(acts).filter(([, rules]) => rules!.includes(role) || (role === "pro" && rules!.includes("pro@shift"))).map(([a]) => a);
    if (ok.length) out.push(`${res}: ${ok.join(", ")}`);
  }
  return out;
}
