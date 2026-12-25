// Circle Care domain model. Everything here is fictional demo data held in the
// browser; a production build would keep it server-side, encrypted, behind
// role-based access checks (see Notion: CC-19 "Enforce access rules server-side").

export type Persona = "elder" | "caregiver" | "guardian" | "family";
export type Role = "elder" | "guardian" | "family" | "pro";

export interface Member {
  id: string;
  name: string;
  short: string;
  role: Role;
  relation: string;
  phone: string;
  color: string;
  photo?: string;
  status: "active" | "pending" | "revoked";
  /** Guardian legal-authority verification (CC-23/24). */
  verification?: "verified" | "pending" | "none";
  /** Time-bound access end date, YYYY-MM-DD (CC-25). */
  expiresOn?: string;
  favorite?: boolean;
  invitedAt?: string;
  /** CC-271: a person added by a demo scenario, shown as "Dummy profile (demo)". */
  demo?: boolean;
  /** CC-223: a family member who gets Circle Care only by text: no app and no sign-in. */
  textOnly?: boolean;
  /** Sprint 49, CC-441: the IANA time zone this person picked, e.g. "America/New_York". Unset: not picked yet. */
  timeZone?: string;
  /** Sprint 49, CC-445: how often non-urgent updates reach this person. Unset means right away. */
  updatesCadence?: UpdatesCadence;
  /** Sprint 51, CC-497: how much the screens move and glow for this person. Unset: follow the device (CC-498). */
  motion?: MotionPick;
  /** Sprint 51, CC-498: the one-time "Your device asks for less motion" note was dismissed. */
  motionNoteSeen?: boolean;
  /** Sprint 51, CC-499: this person's best way and hours to be reached, in their own time zone. Unset: no preference. */
  reach?: ReachPref;
  /** Sprint 53, CC-511: what this person likes to be called (up to 40 characters, plain text). */
  preferredName?: string;
  /** Sprint 53, CC-511: how to say it, e.g. "MAH-ree" (up to 40 characters, plain text). */
  soundsLike?: string;
  /** Sprint 53, CC-435: keyboard shortcuts turned off for this person, on every device. Unset: on. */
  shortcutsOff?: boolean;
  /** Sprint 53, CC-470: the newest What's new sprint this person has opened. */
  lastSeenSprint?: number;
  /** Sprint 53, CC-464: Elder turned the day clock off on her home. Only Elder changes it. */
  hideDayClock?: boolean;
  /** Sprint 54, CC-415: set when they accept an invite; the welcome guide shows until they finish or skip it. */
  guideDue?: boolean;
  guideDoneAt?: string;
  /** Sprint 55, CC-533: a gentle in-app note 3 days before a date to remember. Off unless they turn it on. */
  datesNote?: boolean;
  /** Sprint 58, CC-548: left out of "whose turn" suggestions for new tasks. Unset: included. */
  noSuggest?: boolean;
  /** Sprint 58, CC-539: the last test alert this person sent to their own device. */
  testAlert?: TestAlert;
  /** Sprint 62, CC-578: false when this person turned "Ask about reminders" off. Unset: on. */
  askReminders?: boolean;
  /** Sprint 65, CC-591: the day (in their time zone) this person hid the morning card. */
  morningHiddenOn?: string;
}

/** Sprint 51, CC-497. Full is the default: animated, glowing icons. */
export type MotionPick = "full" | "calm" | "off";

/** Sprint 51, CC-499: how and when a member prefers to be reached. No new numbers or addresses are kept. */
export interface ReachPref {
  way: "chat" | "call" | "text";
  /** HH:MM in the member's own time zone. */
  from: string;
  until: string;
  at: string;
}

/** Sprint 49, CC-445. */
export type UpdatesCadence = "now" | "few" | "daily";

export interface Medication {
  id: string;
  name: string;
  strength: string;
  dose: string;
  times: string[]; // "HH:MM"
  instructions: string;
  prescriber: string;
  purpose: string;
  critical: boolean;
  paused: boolean;
  pill: { color: string; shape: "round" | "oval" | "capsule" };
  history: { at: string; by: string; change: string }[];
  /** Pills on hand (CC-120). Counted when a bottle is opened; each taken dose since then is subtracted. */
  supply?: MedSupply;
  /** CC-246: stopped for good (not just paused). It sits on the Stopped list with no reminders. A stopped medicine is also paused. */
  stopped?: { at: string; by: string; reason?: string; demo?: boolean };
  /**
   * CC-241: taken "as needed" instead of at set times (`times` is empty). The limits are copied from the label by
   * Elder or Guardian; either may be blank, and then Circle Care doesn't warn about timing. `by`/`at`: who copied them.
   */
  prn?: { minHours?: number; max24h?: number; by: string; at: string; demo?: boolean };
  /** Sprint 47, CC-107: the pharmacy this medicine comes from, picked from the demo directory or typed in. */
  pharmacyLink?: PharmacyLink;
  /** CC-215: changed when someone confirmed the hospital medicine list. Today's doses show a tag for 14 days. */
  afterHospital?: { at: string; by: string; change: "new" | "dose" };
  /** Sprint 50, CC-459: what the pill looks like, for recognition only. Unset until someone records it. */
  look?: PillLook;
  /** Sprint 62, CC-577: the answer to "Want a reminder for this?" after it was added. Unset: not asked yet. */
  reminderAsk?: ReminderAnswer;
  /** Sprint 65, CC-596: why another entry has the same name, in the words of whoever kept both. */
  sameName?: { reason: string; by: string; at: string };
}

/** CC-120 – CC-121: how much of a medicine is left. */
export interface MedSupply {
  /** Pills (or softgels) counted at `countedAt`. */
  count: number;
  countedAt: string; // ISO
  /** Pills used by one dose. */
  perDose: number;
  /** Which bottle this is. Only a new bottle changes it; editing the dose keeps it. */
  bottleId?: string;
  /** When someone asked the pharmacy for a refill for this bottle. */
  requestedAt?: string;
  requestedBy?: string;
  pharmacy?: string;
}

export type DoseStatus = "taken" | "skipped" | "refused";
export interface DoseLog {
  id: string;
  medId: string;
  date: string; // YYYY-MM-DD
  time: string; // scheduled HH:MM
  status: DoseStatus;
  by: string; // member id
  at: string; // ISO
  verified: boolean; // caregiver-verified during a visit (CC-41)
  reason?: string;
  /** CC-243: when the record was corrected, by whom. The earlier entry is kept in `doseHistory`. */
  correctedAt?: string;
  correctedBy?: string;
  /** CC-248: seeded by the Safer Doses demo scenario. */
  demo?: boolean;
}

/**
 * Sprint 26 "Safer Doses" (CC-243, CC-244): what happened to a dose record besides the record itself, oldest
 * first. Nothing here is ever removed, so a correction or an undo keeps the first entry.
 *  - duplicate: someone tried to mark a dose already marked; `firstBy` is who got there first. Their tap wasn't saved.
 *  - undone: the person who marked it took the mark back within 10 minutes.
 *  - corrected: Guardian or the person who marked it changed it from `from` to `status`; `firstBy` is who marked it.
 */
export interface DoseEvent {
  id: string;
  medId: string;
  date: string; // the day the dose was due
  time: string; // scheduled HH:MM
  kind: "duplicate" | "undone" | "corrected";
  /** The dose record this is about (for a duplicate, the one that was kept). */
  doseId?: string;
  /** When the dose was first marked (undone and corrected events). */
  markedAt?: string;
  status?: DoseStatus;
  from?: DoseStatus;
  firstBy?: string;
  by: string;
  at: string;
  reason?: string;
  demo?: boolean;
}

/** CC-242: one dose of an as-needed medicine, with what the label check found when it was recorded. */
export interface PrnDose {
  id: string;
  medId: string;
  by: string;
  at: string; // when it was given (ISO)
  /** Sooner than the label's hours apart, and/or more than the label's most in 24 hours. Never blocked. */
  warnings?: ("too-soon" | "over-max")[];
  /** CC-247: someone put this warning on the next visit's question list. */
  askedBy?: string;
  askedAt?: string;
  /** CC-248: seeded by the Safer Doses demo scenario. */
  demo?: boolean;
}

export interface CareTask {
  id: string;
  title: string;
  icon: string; // lucide icon key
  time: string; // HH:MM
  /** "once" is a next step from an after-visit note (CC-218): it shows only on `date`, for its one assignee. */
  recurrence: "daily" | "weekdays" | "weekends" | "once";
  assignee: "caregiver" | "elder" | string;
  /** CC-218: the day of a one-off next step. */
  date?: string;
  /** CC-218: the appointment whose notes added this next step. */
  apptId?: string;
  /** CC-227: the call log entry whose next step this is. */
  callId?: string;
  /** Sprint 48, CC-417: when the task was added, for "Since you were last here". Seeded tasks have none. */
  createdAt?: string;
  /** CC-283: people who asked to be shown how to do this task, still open. */
  trainingFlags?: TrainingFlag[];
  /** CC-284: who was shown how, and when. Only Guardian records it. */
  shownHow?: ShownHow[];
  /** CC-282: the steps the care team showed, added by Guardian. Health information. */
  howTo?: HowTo;
  /** CC-299: the family decision whose follow-up this is. */
  decisionId?: string;
  /** CC-321: the backup plan line this task came from. */
  backupLineId?: string;
  /** CC-321: the home equipment the line names. The title then shows the item's name only to the people Elder picked. */
  powerItemId?: string;
  /** Sprint 51, CC-494: a copy of a saved checklist, ticked on this task. Editing the saved checklist doesn't change it. */
  checklist?: TaskChecklist;
}

/** Sprint 51, CC-494: the checklist on one task. */
export interface TaskChecklist {
  /** The saved checklist it was copied from (it may have been edited or deleted since). */
  templateId?: string;
  name: string;
  items: ChecklistItem[];
  by: string;
  at: string;
}

/** Sprint 51, CC-494: one item on a task's checklist. */
export interface ChecklistItem {
  id: string;
  text: string;
  doneBy?: string;
  doneAt?: string;
}

/** Sprint 51, CC-493: a saved, reusable checklist such as "Grocery run". Plain items, no health fields. */
export interface ChecklistTemplate {
  id: string;
  name: string;
  items: string[];
  by: string;
  at: string;
  updatedAt?: string;
  /** Deleted: hidden at once, and Undo is offered for a few seconds. */
  deletedAt?: string;
  deletedBy?: string;
}

/** Sprint 51, CC-433, CC-477: one change to a shared note, task or chat message: who, when and which fields changed. */
export interface Revision {
  id: string;
  kind: "note" | "task" | "chat";
  itemId: string;
  by: string;
  at: string;
  fields: string[];
  /** The changed fields' words before and after. Kept with the same sharing as the item itself. */
  before: Record<string, string>;
  after: Record<string, string>;
}

/* ---------------- Sprint 32: Breaks & Training (CC-279 – CC-284) ---------------- */

/** CC-283: one person's "I'd like training on this". */
export interface TrainingFlag { by: string; at: string }
/** CC-284: "Shown how: Caregiver, Dec 3". */
export interface ShownHow { personId: string; date: string; by: string; at: string; updatedAt?: string }
/** CC-282: written steps and at most one https link. */
export interface HowTo { text: string; link?: string; by: string; at: string; updatedAt?: string }

/** CC-279: Guardian's regular weekly break. Only her own time off: no reason, nothing about Elder's health. */
export interface WeeklyBreak {
  id: string;
  /** 0 = Sunday. */
  day: number;
  start: string; // HH:MM
  end: string; // HH:MM, the same day
  /** The family members Guardian asks to cover. Paid caregivers can't (the CC-229 rule). */
  askIds: string[];
  /** Optional, shown on the request. */
  note?: string;
  by: string;
  at: string;
  updatedAt?: string;
  /** Deleted: no more weeks are asked for, and open requests closed. */
  endedAt?: string;
}

/** CC-279 – CC-281: one week's break and its help request. Whoever claims the request covers it. */
export interface BreakWeek {
  id: string;
  breakId: string;
  /** The week's day from the weekly rule. Moving this week keeps it, so the rule doesn't ask again. */
  slot: string; // YYYY-MM-DD
  date: string;
  start: string;
  end: string;
  helpId: string;
  /** asked: the request is out (claimed or not). skipped: Guardian skipped this week. cancelled: closed by an edit or delete. */
  status: "asked" | "skipped" | "cancelled";
  /** CC-281: the day-before note went to Guardian. */
  nudged?: boolean;
  /** CC-281: Guardian tapped Keep. */
  kept?: boolean;
  /** CC-281: Guardian moved this week. */
  moved?: boolean;
  /** CC-280: cover started and ended, and who covered. */
  startedAt?: string;
  endedAt?: string;
  coverId?: string;
  summary?: { alerts: number; tasksDone: number; sos: number; open: number };
  summarySeenAt?: string;
}
export interface TaskLog {
  taskId: string;
  date: string;
  by: string;
  at: string;
  note?: string;
  /** Sprint 51, CC-451: marked done together with other tasks, so one Undo takes the whole batch back. */
  batch?: string;
}

export interface Shift {
  id: string;
  caregiverId: string | null;
  days: number[]; // 0 = Sunday
  start: string;
  end: string;
  accepted: boolean;
}

export interface Visit {
  id: string;
  shiftId: string;
  caregiverId: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  manualReason?: string;
}

export interface Handoff {
  id: string;
  visitId: string;
  by: string;
  at: string;
  mood: string;
  meals: string;
  concerns: string;
  notes: string;
  summary: string;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  skippedReason?: string;
}

export interface SosEvent {
  id: string;
  startedAt: string;
  status: "active" | "acknowledged" | "resolved";
  step: number; // index into escalation chain
  responderId?: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
  outcome?: string;
  via: "app" | "sms-fallback";
}

export interface Checkin {
  date: string;
  at: string;
  mood?: string;
  /** CC-286: "call" when Elder checked in by pressing 1 on her check-in call. Otherwise she checked in in the app. */
  via?: "call";
}

/** CC-142: Elder's optional one-tap daily check-ins. No emoji: faces are drawn. */
export type Feeling = "great" | "good" | "calm" | "okay" | "uneasy" | "low";
export type Meal = "breakfast" | "lunch" | "dinner";
export interface DailyLog {
  date: string; // YYYY-MM-DD
  feeling?: Feeling;
  feelingAt?: string;
  water: number; // glasses
  meals: Meal[];
  updatedAt: string;
  /** Logged while Elder wasn't sharing: stays private for the whole day, even if she turns sharing on later (review F2-2). */
  private?: boolean;
}

/** CC-164 – CC-165: the circle's private family chat. */
export interface ChatMessage {
  id: string;
  by: string;
  at: string;
  text: string;
  /** CC-165: Elder spoke it and read it back before sending. */
  via?: "voice";
  /** CC-251: changed by its sender within 5 minutes. The earlier text is kept only in Guardian's edit history (CC-477). */
  editedAt?: string;
  /** CC-251: taken back by its sender within 5 minutes. The text is cleared and isn't kept anywhere, the audit log and edit history included. */
  removedAt?: string;
  removedBy?: string;
  /** CC-249: pinned to the top of the chat by Elder or Guardian (up to 3 at once). */
  pinnedAt?: string;
  pinnedBy?: string;
  /** CC-256: part of the Circle Messages demo scenario (dummy profiles). */
  demo?: boolean;
  /** Sprint 48, CC-423: a quick reply sent from this care task ("From: <task>"). */
  taskId?: string;
  /** Sprint 48, CC-423: the quick reply it was, so it shows as one. */
  quick?: boolean;
  /** Sprint 48, CC-421: circle members named with @. Each gets one notification. */
  mentions?: string[];
  /** Sprint 48, CC-422: mentioned members who have opened this mention. */
  mentionReadBy?: string[];
  /** Sprint 48, CC-425: an important update that asks each reader for Got it. */
  important?: boolean;
  /** Sprint 48, CC-425, CC-426: who tapped Got it, and when. */
  confirms?: { by: string; at: string }[];
  /** Sprint 48, CC-425: members who already had their one gentle reminder. */
  remindedTo?: string[];
}
/** CC-252: a message written now and posted later. Only its sender sees it until then. */
export interface ScheduledMessage {
  id: string;
  by: string;
  text: string;
  sendAt: string;
  createdAt: string;
  demo?: boolean;
}
export interface Chat {
  messages: ChatMessage[];
  /** CC-252: messages waiting to be posted, each seen only by its sender. */
  scheduled: ScheduledMessage[];
  /** CC-253: chat notices are off for a member until this time. Safety alerts aren't affected. */
  mutedUntil: Record<string, string>;
  /** Paid caregivers join only when Elder or Guardian adds them. */
  pros: string[];
  /** Last time each member read the chat. */
  readAt: Record<string, string>;
  /** When each added caregiver joined. They see messages from then on, not the history before. */
  joinedAt: Record<string, string>;
}

export interface Approval {
  id: string;
  kind: "med-change" | "member" | "shift-swap";
  title: string;
  detail: string;
  requestedBy: string;
  at: string;
  status: "pending" | "approved" | "declined";
  decidedAt?: string;
  note?: string;
  payload?: Record<string, unknown>;
  elderSeen?: boolean;
  elderQuestion?: string;
}

export interface CareNote {
  id: string;
  by: string;
  at: string;
  text: string;
  visibility: "everyone" | "guardian";
}

export interface CareDoc {
  id: string;
  name: string;
  kind: "Care plan" | "Discharge summary" | "Legal authority" | "Other";
  by: string;
  at: string;
  size: string;
  status?: "pending" | "verified" | "rejected";
  /** Reviewer's reason when a legal document is rejected (CC-24). */
  rejectReason?: string;
  /** Encrypted file content id in the device file store (CC-67). */
  fileId?: string;
  mime?: string;
}

export interface AuditEvent {
  id: string;
  at: string;
  actorId: string;
  action: "viewed" | "created" | "updated" | "removed" | "approved" | "declined" | "exported" | "signed in" | "signed out" | "denied";
  resource: string;
  /** Hash of the previous entry and of this entry — a tamper-evident chain (CC-28). */
  prev: string;
  hash: string;
}

export interface Alert {
  id: string;
  /** De-duplication key for rule-generated alerts. */
  key?: string;
  at: string;
  to: Persona[];
  /** Lock-screen text: generic, never contains PHI (CC-31). */
  title: string;
  /** In-app detail, shown only after the app is unlocked. */
  detail: string;
  severity: "info" | "warning" | "critical";
  read: Persona[];
  link?: string;
  /** CC-208: delivered at once even in quiet hours (SOS, falls, high-priority medicines and security notices). */
  urgent?: boolean;
  /** CC-208: held for these people's quiet hours. Not pushed or listed until the morning summary releases it. */
  held?: Persona[];
  /** CC-208: the morning summary lists what waited overnight (in-app only). */
  items?: string[];
  /** CC-206: a missed-dose alert or reminder that was settled when the dose was marked. */
  resolved?: AlertResolution;
  /** CC-229: sent to the backup in Guardian's place while she was away (the away period's id). */
  awayId?: string;
  /** CC-229: where the alert led for Guardian. */
  coverLink?: string;
  /** CC-230: still open at hand-back, so it moved to Guardian at this time. */
  movedToGuardian?: string;
  /** CC-280: sent to whoever covered Guardian's weekly break (the break week's id). */
  breakId?: string;
  /** CC-301: sent to Guardian's Plan B while they took over (the Plan B run's id). */
  planBId?: string;
  /** Sprint 49, CC-109: the appointment this alert is about. Hidden from everyone but Elder while it's private. */
  apptId?: string;
  /** Sprint 49, CC-445: waiting for these people's next summary, as they chose. Not listed until the summary goes. */
  digest?: Persona[];
  /** Sprint 65, CC-590: tied to a time, so it's listed at once and never waits. True: no banner either (quiet hours or
   *  the Calm style). */
  silent?: boolean;
}

/** CC-229 – CC-231: Guardian's away dates and who covers. */
export interface Away {
  id: string;
  start: string; // YYYY-MM-DD, first day away
  end: string; // YYYY-MM-DD, last day away
  backupId: string;
  status: "asked" | "accepted" | "declined" | "ended" | "cancelled";
  by: string;
  at: string;
  updatedAt?: string;
  answeredAt?: string;
  /** Guardian was reminded a day before that nobody had accepted yet. */
  pickReminded?: boolean;
  /** CC-231: Elder asked for someone else, at this time. */
  elderAsked?: string;
  startedAt?: string;
  endedAt?: string;
  /** Guardian tapped I'm back before the end date. */
  endedEarly?: boolean;
  /** CC-230: what Guardian's summary counts, kept at hand-back. */
  summaryFor?: { alerts: number; tasksDone: number; sos: number; open: string[] };
  summarySeenAt?: string;
}

/** CC-206: how a missed dose was settled, shown on the earlier alert. */
export interface AlertResolution {
  at: string;
  by: string;
  outcome: DoseStatus;
  reason?: string;
}

/** CC-207: one dose's reminders today. Reminder 1 comes at the dose time, then every 10 minutes (or 15 after a snooze). */
export interface DoseReminder {
  date: string; // YYYY-MM-DD
  key: string; // medId@HH:MM
  /** Reminders allowed for this dose, set when its first reminder went out. */
  limit: number;
  sent: number;
  nextAt: string; // ISO
  snoozed?: boolean;
}

/** Medication-related appointments on the guardian Calendar (CC-94 – CC-98). */
export type AppointmentKind = "doctor" | "lab" | "refill" | "review";
export interface Appointment {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  durationMin: number;
  kind: AppointmentKind;
  title: string;
  /** Who the appointment is with, or the pharmacy. */
  provider: string;
  location: string;
  /** Medicines this appointment is about. */
  medIds: string[];
  /** Member taking Elder, if any. */
  escortId?: string;
  prep?: string;
  /** CC-217: the shared question list. Unset until someone first opens it; the prep note then becomes its first item. */
  questions?: VisitQuestion[];
  /** CC-218: what the doctor said, written after the visit by Elder, Guardian or whoever went. */
  notes?: VisitNotes;
  /** CC-218: the one reminder to add notes has been sent. */
  notesReminded?: boolean;
  /** Sprint 49, CC-109: Elder keeps this clinic visit to herself. Hidden from everyone else everywhere. Only Elder sets it. */
  elderPrivate?: boolean;
  status: "scheduled" | "done" | "cancelled";
  /** CC-121: cancelled by Circle Care because the medicine was paused (not by a person). */
  autoCancelled?: boolean;
  createdBy: string;
  /** Sprint 50, CC-461: someone needs to drive Elder there, and who said they would. */
  ride?: RideState;
  /** Sprint 65, CC-589: how long the drive takes, in minutes (0 to 240), typed by hand. Unset: nothing extra shows. */
  travelMin?: number;
  /** Sprint 65, CC-590: the Leave by time and driver the one quiet reminder went out for. */
  leaveBySent?: string;
}

/* ---------------- Sprint 16: Help board (CC-209, CC-210) ---------------- */

export type HelpKind = "ride" | "groceries" | "company" | "visit" | "phone" | "other";
export type HelpStatus = "open" | "claimed" | "done" | "cancelled";

export interface HelpChange {
  at: string;
  by: string;
  change: string;
}

/** A small ask Guardian posts for the people she picks (CC-209), who can claim and finish it (CC-210). */
export interface HelpRequest {
  id: string;
  kind: HelpKind;
  /** Free text, up to 280 characters. Guardian sees the health-detail hint before it's posted. */
  note: string;
  /** When the help is needed. */
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  /** Tied to an appointment: people without appointment access see only "Appointment" and the time. */
  appointmentId?: string;
  /** Member ids Guardian chose. Elder and Guardian always see it too. */
  audience: string[];
  by: string;
  at: string;
  status: HelpStatus;
  claimedBy?: string;
  claimedAt?: string;
  doneBy?: string;
  /** When it was finished or cancelled; boards drop it 30 days later. */
  closedAt?: string;
  /** Server revision: a claim succeeds only on the revision the claimer saw (first claim wins). */
  rev: number;
  /** Guardian was told it's still unclaimed 24 hours before it's due. */
  remindedUnclaimed?: boolean;
  /** The person who has it was asked once "Did this happen?" */
  askedDone?: boolean;
  /** They answered "Not yet". */
  notYet?: boolean;
  history: HelpChange[];
  /** CC-211: Elder picked a day, not a time. */
  anyTime?: boolean;
  /** CC-213: the Coming Home plan item this request was made from; its title is the request's name. */
  planItemId?: string;
  title?: string;
  /** CC-279: made from Guardian's weekly break (the break week's id). Shown as "Guardian's break" with its start and end. */
  breakWeekId?: string;
  /** CC-279: when the help ends, for a break. */
  until?: string;
  /** CC-323: made from a care supply that's running low. Its title is "Pick up care supplies"; only the people Elder lets
   *  see care supply names see the item. */
  supplyId?: string;
  /** Sprint 41, CC-149: a caregiver asked the circle to cover this care task (a CareTask id) on `date`. */
  taskId?: string;
  /** Sprint 41, CC-149: a caregiver asked the circle to cover this rota shift (a RotaShift id). */
  shiftId?: string;
  /** Sprint 46, CC-358: Guardian asked the circle to visit on this holiday day (a HolidayDay id). */
  holidayId?: string;
  /** Sprint 62, CC-577: the answer to "Want a reminder for this?" after it was posted. Unset: not asked yet. */
  reminderAsk?: ReminderAnswer;
  /** Sprint 58, CC-547: whose turn Guardian picked when posting it (a suggestion she could change). */
  turnOf?: string;
  /** Sprint 58, CC-543: the visit the person who has it added it to ("fv:<visit id>" or "hr:<help id>"). */
  withVisit?: string;
  /** Sprint 60, CC-557, CC-561: the visitor's own times, on "A visit" request they took (src/data/visitTimes.ts). `late.until` is the new arrival time, `late.was` the planned one; a null `stay.min` is "Not sure". */
  late?: { until: string; was: string; by: string; at: string };
  stay?: { min: number | null; by: string; at: string };
  arrivedAt?: string;
  leftAt?: string;
  /** Sprint 60, CC-559, CC-560: Guardian marked this open task as waiting on someone, in a few words ("Pharmacy"). */
  waiting?: { on: string; by: string; at: string; checkBack?: string; askedAt?: string };
}

/* ---------------- Sprint 17: Coming Home, visit questions (CC-213, CC-214, CC-217) ---------------- */

export type PlanItemKind = "meds" | "followup" | "home" | "night" | "custom";
export interface PlanItem {
  id: string;
  kind: PlanItemKind;
  title: string;
  /** Who has it: Guardian herself, or the person it went to as a help request. */
  assignee?: string;
  /** The help request this item became when Guardian gave it to someone (CC-213). */
  helpId?: string;
}
/** CC-213: Guardian's plan for the first days after Elder leaves hospital. There is no field for why she was there. */
export interface ComingHome {
  id: string;
  /** The day Elder comes home. */
  date: string;
  by: string;
  at: string;
  items: PlanItem[];
  /** CC-214: the first follow-up visit should be within this many days of coming home (7 by default). */
  followUpDays: number;
  /** CC-213: Guardian was told items were still unassigned a day before. */
  remindedUnassigned?: boolean;
  /** CC-214: days Guardian got the 9 AM follow-up reminder. */
  followUpReminded: string[];
  /** CC-213: read-only 30 days after coming home. */
  archived?: boolean;
  /** CC-215: the hospital's medicine list, typed in from the discharge papers. Archives with the plan. */
  discharge?: DischargeList;
  /** CC-216: the warning signs to ask Elder about, copied from the hospital papers. Archives with the plan. */
  signs?: WarningSigns;
}

/* ---------------- Sprint 45: Nothing Left Behind (CC-215, CC-216, CC-220, CC-223 – CC-225) ---------------- */

/** CC-215: one line of the hospital's medicine list. "stop" is a medicine the papers say to stop. */
export interface DischargeMed {
  id: string;
  name: string;
  strength: string;
  dose: string;
  times: string[];
  status: "take" | "stop";
}

/** CC-215: what someone confirmed from the comparison. Nothing changes on Elder's list until they do. */
export interface DischargeChange {
  kind: "new" | "dose" | "stopped";
  name: string;
  medId: string;
}

/** CC-215: the hospital's medicine list on a Coming Home plan. */
export interface DischargeList {
  meds: DischargeMed[];
  by: string;
  at: string;
  confirmedBy?: string;
  confirmedAt?: string;
  applied?: DischargeChange[];
}

export interface WarningSign {
  id: string;
  text: string;
}

/** CC-216: Elder's Yes or No to one warning sign on one day. */
export interface SignAnswer {
  date: string;
  signId: string;
  answer: "yes" | "no";
  at: string;
}

/** CC-216: up to 5 warning signs, asked on Elder's check-in card for 30 days after she comes home. */
export interface WarningSigns {
  items: WarningSign[];
  /** The doctor's office to call, as Guardian typed it from the papers. */
  officeName: string;
  officePhone: string;
  by: string;
  at: string;
  answers: SignAnswer[];
  /** Days the 11 AM nudge went out because Elder hadn't answered. */
  nudged: string[];
  /** When Elder saw "A Yes goes to Guardian" the first time. */
  noticeSeenAt?: string;
}

/** CC-220: a record that advance-care papers exist and where they're kept. Never the papers or what they say. */
export interface AdvanceCare {
  hasPapers: "yes" | "no" | "unsure";
  where: string;
  agentName: string;
  agentPhone: string;
  by: string;
  at: string;
  /** When Guardian was asked once whether a record over a year old is still right. */
  askedAt?: string;
  /** A Guardian proposal for the emergency card line, waiting for Elder. */
  cardProposedBy?: string;
  cardProposedAt?: string;
  demo?: boolean;
}

/** CC-223: a text invite. It goes out only after Elder approves and lapses after 7 days without a YES. */
export interface TextInvite {
  id: string;
  memberId: string;
  by: string;
  at: string;
  approvedAt?: string;
  declinedAt?: string;
  sentAt?: string;
  joinedAt?: string;
  stoppedAt?: string;
  lapsedAt?: string;
}

export type TextKind = "welcome" | "joined" | "info" | "stopped" | "recap" | "sos" | "call" | "request" | "claimed" | "covered" | "nothing" | "done" | "unknown";

/** CC-223 – CC-225: a simulated text. In production a texting provider sends it; here it waits in the outbox. */
export interface TextMessage {
  id: string;
  memberId: string;
  /** "out" is from Circle Care; "in" is the member's reply. */
  dir: "out" | "in";
  kind: TextKind;
  body: string;
  at: string;
  helpId?: string;
  sosId?: string;
  /** Held back because the health-detail check found something. Never sent. */
  held?: boolean;
}

/** CC-217: one question or observation on an appointment's shared list. */
export interface VisitQuestion {
  id: string;
  by: string;
  at: string;
  text: string;
  /** Elder hid it: only Elder and Guardian see it, and it's left off printouts unless Guardian adds it back. */
  hidden?: boolean;
  /** CC-283: a training question from flags on this care task. */
  taskId?: string;
  /** CC-283: who asked to be shown how. With Elder and Guardian, only they see it until Elder shares it. */
  askedBy?: string[];
  /** CC-283: Elder shared it with everyone on the list. */
  shared?: boolean;
  /** Sprint 57, CC-527: a link to the evening recap of this day (YYYY-MM-DD), not a copy of it. */
  recapDate?: string;
}

/** CC-272: the tiles on Elder's home screen. */
export type HomeTileId = "next" | "sos" | "call" | "hand" | "scam" | "coming" | "chat" | "day" | "steps" | "tips" | "quiet";

export interface Settings {
  checkinWindow: { start: string; end: string };
  escalation: string[]; // ordered member ids
  escalationDelayMin: number;
  /** CC-239: withCaregiver tells the guardian at the same time as the caregiver. Off by default: caregiver first. */
  doseEscalation: { caregiverMin: number; guardianMin: number; withCaregiver?: boolean };
  quietHours: { on: boolean; start: string; end: string };
  /** CC-207: how many reminders Elder gets for one dose, 1 to 5. Default 3. */
  reminderRepeats: number;
  channels: { push: boolean; sms: boolean; email: boolean };
  criticalBypass: boolean;
  textSize: "large" | "xl" | "xxl";
  highContrast: boolean;
  readAloud: boolean;
  sharingPaused: boolean;
  consent?: { version: string; at: string; by: string; onBehalfReason?: string };
  sessionLockMin: number;
  /** Elder-chosen lock interval in minutes; 0 = never (CC-14). */
  elderLockMin: number;
  /** Personas that have seen the welcome tour (CC-75). */
  toured: Partial<Record<Persona, boolean>>;
  /** Pilot setup-call requests (CC-75). */
  setupCallRequested?: string;
  /** Sprint 58, CC-553: how loud alerts are, picked during setup or in Settings. Unset: not picked yet. */
  alertLevel?: AlertLevel;
  /** Sprint 59, CC-237: caregivers Guardian turned the next-shift preview off for. Unset or absent: on. */
  shiftPreviewOff?: string[];
  /** CC-335: a new account's "Set up Elder's circle" checklist. Absent on an account that never started setup. */
  setup?: { startedAt: string; hidden?: boolean };
  /** Health readings from Elder's watch (CC-84 – CC-88). */
  vitals: {
    /** Minutes between readings; 30 by default. */
    intervalMin: number;
    thresholds: { hrHigh: number; hrLow: number; hrJump: number; spo2Low: number; spo2Drop: number };
    /** Elder's choice to share health readings with her guardian. */
    shareWithGuardian: boolean;
  };
  /** CC-121: warn when a medicine has this many days left (3–14). */
  refillAlertDays: number;
  /** CC-142 – CC-143: Elder's daily check-ins. */
  dailyLog: {
    /** Elder's choice to share feeling, water and meals with her guardian. */
    shareWithGuardian: boolean;
    waterGoal: number;
    /** When Guardian last gained access (sharing turned on or resumed). Unset means shared from the start. */
    sharedSince?: string;
  };
  /** CC-191: Guardian's one evening-recap notification at 7 PM. The card on Home shows from 6 PM either way. */
  recapNotify: boolean;
  /** CC-165: Elder can hide the family chat from her home screen. It stays under Family. */
  elderChatOnHome: boolean;
  /** CC-250: Elder's choice to show others when she has read a pinned note. Off shows her as "not shared". */
  elderShowsRead: boolean;
  /** CC-254: with Read aloud on, new chat messages are read in full, or only who sent them. */
  elderChatReading: "full" | "names";
  /** CC-211: the people Elder lets see the help she asks for herself. */
  helpFrom: string[];
  /** CC-226: the people Elder lets see insurance and admin details (call outcomes, contacts, reference numbers). Guardian always does. */
  adminTo: string[];
  /** CC-322: who sees the names of Elder's care supplies. Unset means Guardian only. Elder always does. Only Elder changes it. */
  careSupplyNamesTo?: string[];
  /** CC-297: family members and caregivers Elder adds to family decisions. Elder and Guardian always see them. */
  decisionsTo?: string[];
  /** CC-258: who sees change notes about Elder. Unset means Guardian and paid caregivers (on shift). Only Elder changes it. */
  changeNotesTo?: string[];
  /** CC-304: who sees Elder's answers in the 3-month check: Guardian and family she picks. Unset means Guardian only. */
  careCheckAnswersTo?: string[];
  /** CC-272: the tiles Elder has taken off her home. Unset shows them all. Medicines and SOS can't be hidden. Only Elder changes it. */
  elderHiddenTiles?: HomeTileId[];
  /** CC-272: a home layout Guardian suggested. Nothing changes until Elder accepts it. */
  elderTileSuggestion?: { hidden: HomeTileId[]; by: string; at: string };
  /** CC-319: who sees the names of Elder's home equipment. Unset means Guardian only. Elder always does. Only Elder changes it. */
  equipmentNamesTo?: string[];
  /** Sprint 47, CC-365: Guardian with legal authority sees visit check-ins after Elder has opened them. Only Elder sets it. */
  checkinsToLegalGuardian?: boolean;
  /** Sprint 49, CC-384: what Elder stopped sharing with one member from a preview, by member id. Only Elder sets it. */
  stopShared?: Record<string, string[]>;
  /** Sprint 49, CC-109: the clinics and specialists whose visits Elder keeps to herself, by provider name. Only Elder sets it. */
  privateClinics?: string[];
  /** Sprint 49, CC-390: the kinds of event Elder lets into members' calendar feeds. Unset: all of them. */
  feedKinds?: FeedKind[];
  /** Sprint 52, CC-439: who sees Elder's vaccine record. Unset: Guardian only. Only Elder sets it. */
  vaccinesTo?: string[];
  /** Sprint 52, CC-479: Elder shares how much she ate with the circle, and since when (nothing logged before shows). */
  mealShare?: { on: boolean; since?: string };
  /** Sprint 52, CC-517: the same for sleep and naps. */
  sleepShare?: { on: boolean; since?: string };
  /** Sprint 52, CC-483: a dose or time change waits for a second person to check it. Guardian or Elder turns it on. */
  secondCheck?: boolean;
  /** Sprint 56, CC-484: the members picked to confirm a change. Unset or empty: any other Elder or Guardian. */
  secondCheckBy?: string[];
  /** Sprint 52, CC-502: who besides Elder sees the ward and reason of a hospital stay. Only Elder sets it. */
  stayDetailsTo?: string[];
  /** Sprint 52, CC-508: who sees who holds a spare key. Unset: Guardian only. Only Elder sets it. */
  keysTo?: string[];
  /** Sprint 55, CC-448: Elder's reading speed and the device voice she picked for Read aloud. Only Elder sets it. */
  voice?: { rate: ReadSpeed; name?: string };
  emergencyCard: {
    allergies: string;
    conditions: string;
    directives: string;
    bloodType: string;
    approvedByElder: boolean;
    approvedAt?: string;
    /** CC-319: "Power-dependent equipment: yes, call Guardian". Set only when Elder approves Guardian's proposal. */
    power?: boolean;
    /** CC-220: "Advance-care papers: yes, call Guardian". Set only by Elder. */
    advanceCare?: boolean;
  };
}

export interface State {
  version: number;
  persona: Persona | null;
  signedIn: Record<Persona, boolean>;
  clockOffsetMin: number;
  /** When the rules last ran (CC-199 review): follow-ups due while the app was asleep across midnight carry on. */
  lastRunAt?: string;
  elderId: string;
  members: Member[];
  meds: Medication[];
  doses: DoseLog[];
  /** CC-243, CC-244: every blocked double mark, undo and correction, oldest first. */
  doseHistory: DoseEvent[];
  /** CC-242: doses of as-needed medicines, oldest first. */
  prnDoses: PrnDose[];
  /** CC-247: questions for the next visit, waiting because no visit is booked yet. They join the next one booked. */
  waitingQuestions: VisitQuestion[];
  /** CC-248: a demo scenario the presenter loaded, shown with a "Dummy profile (demo)" banner. */
  demoScenario?: "safer-doses" | "circle-messages" | "shift-patterns" | "noticed-change" | "care-check" | "safe-word-power" | "nothing-left-behind";
  tasks: CareTask[];
  taskLogs: TaskLog[];
  shifts: Shift[];
  visits: Visit[];
  handoffs: Handoff[];
  sos: SosEvent[];
  checkins: Checkin[];
  dailyLogs: DailyLog[];
  chat: Chat;
  approvals: Approval[];
  notes: CareNote[];
  docs: CareDoc[];
  appointments: Appointment[];
  /** Body measurements and simulated device readings (CC-84). */
  health: {
    heightCm: number;
    birthYear: number;
    device: string;
    /** Readings injected by the presenter to demonstrate alerts. */
    overrides: { at: string; hr?: number; spo2?: number; addedAt: string }[];
  };
  audit: AuditEvent[];
  alerts: Alert[];
  /** CC-207: today's dose reminders. */
  reminders: DoseReminder[];
  /** CC-209, CC-210: the Help board. */
  help: HelpRequest[];
  /** CC-213: Coming Home plans, newest last. */
  plans: ComingHome[];
  /** CC-226 – CC-228: calls with insurers, pharmacies and agencies. */
  calls: CallEntry[];
  /** CC-219: Elder's What matters to me page. */
  aboutMe: AboutMe;
  /** CC-229: Guardian's away periods, newest last. */
  aways: Away[];
  /** CC-264 – CC-271: repeating rotas, their shifts and tasks, templates and unavailable days. Made on first use. */
  rota?: Rota;
  /** CC-279: Guardian's weekly breaks, newest last. Made on first use. */
  breaks?: WeeklyBreak[];
  /** CC-279 – CC-281: each week's break and its request. */
  breakWeeks?: BreakWeek[];
  /** CC-300: Guardian's Plan B, newest last. Made on first use. */
  planB?: PlanB[];
  /** CC-301, CC-302: each time Plan B was asked to take over, newest last. */
  planBRuns?: PlanBRun[];
  /** CC-297 – CC-299: family decisions, newest last. */
  decisions?: FamilyDecision[];
  /** CC-257 – CC-263: changes the circle noticed in Elder, and hand-offs with nothing new, newest last. */
  changeNotes?: ChangeNote[];
  /** CC-322 – CC-324: Elder's shared care supplies list, and what restocking them cost. Made on first use. */
  careSupplies?: CareSupply[];
  supplyCosts?: SupplyCost[];
  /** CC-285 – CC-287: Elder's daily check-in call, and each call made, newest last. Made on first use. */
  checkinCall?: CheckinCall;
  callAttempts?: CallAttempt[];
  /** CC-303 – CC-305: Guardian's 3-month care checks, newest last. */
  careChecks?: CareCheck[];
  /** CC-303: the day the 3-month checks count from when it isn't the circle start (the demo sets it). YYYY-MM-DD. */
  careCheckStart?: string;
  /** CC-303: each time Elder paused sharing, so the 3-month counts leave those days out. Newest last. */
  sharingPauses?: SharingPause[];
  /** CC-129: Elder's resting and away days, newest last. */
  quietDays: QuietDay[];
  /** CC-316: Elder's family safe word. The word itself is only in the device's encrypted file store. */
  safeWord?: SafeWord;
  /** CC-316: a word Guardian suggested, waiting for Elder's yes. Nothing is set until she says yes. */
  safeWordSuggestion?: SafeWordSuggestion;
  /** CC-317, CC-318: Elder's "Is this really them?" checks, newest last. */
  callChecks?: CallCheck[];
  /** CC-318: when Guardian was last told about 3 checks in 7 days. */
  callCheckNoteAt?: string;
  /** CC-319, CC-321: Elder's home equipment and the power backup plan. Made on first use. */
  power?: PowerPlan;
  /** CC-320: Guardian's weather or power check-ins, newest last. */
  weatherChecks?: WeatherCheck[];
  /** CC-138, CC-139: notes from family shown on Elder's home. */
  memoryAids: MemoryAid[];
  /** CC-132, CC-133: Elder's "Is this a scam?" reports, newest last. */
  scams: ScamReport[];
  /** CC-134: Elder's weekly scam-awareness tips. */
  scamTips: ScamTips;
  /** Encrypted photos to remove from this device's file store (a deleted memory aid, an old scam photo). */
  filesToDelete: string[];
  settings: Settings;
  // Sprint 41, CC-171: paid caregivers' credentials, by name and expiry date only. Guardian's alone. Made on first use.
  credentials?: Credential[];
  // Sprint 41, CC-157: renewal dates in Guardian's Documents list, by name and date only. Guardian's alone. Made on first use.
  docRenewals?: DocRenewal[];
  /** Sprint 41, CC-149: who a caregiver's "Ask the circle" goes to, picked by Guardian. Unset: everyone who can be
   *  picked for help requests. Made on first use. */
  askCircleTo?: string[];
  /** Sprint 41, CC-152: corrections to a check-in or check-out time, newest last. The visit itself keeps its time. */
  hoursCorrections?: HoursCorrection[];
  /** Sprint 41, CC-152: weeks of hours a caregiver sent to Guardian. A sent week is locked. */
  hoursWeeks?: HoursWeek[];
  /** Sprint 41, CC-135: how many scam examples Elder practiced today. Only Elder sees it; made on first use. */
  scamPractice?: ScamPractice;
  /** Sprint 41, CC-141: regular weekly calls to Elder from Guardian or family, newest last. Made on first use. */
  weeklyCalls?: WeeklyCall[];
  /** Sprint 45, CC-220: whether Elder has advance-care papers and where they're kept. Made on first use. */
  advanceCare?: AdvanceCare;
  /** Sprint 45, CC-223: invites for text-only members, newest last. */
  textInvites?: TextInvite[];
  /** Sprint 45, CC-223 – CC-225: simulated texts to and from text-only members, oldest first. */
  texts?: TextMessage[];
  /** Sprint 46, CC-357: the shared plan of who visits Elder, and when. */
  familyVisits?: FamilyVisit[];
  /** Sprint 46, CC-358: the days Guardian marked as holidays. */
  holidayDays?: HolidayDay[];
  /** Sprint 46, CC-359: days Elder asked to keep free of visits. */
  visitQuietDays?: VisitQuietDay[];
  /** Sprint 46, CC-361 – CC-363: recurring admin with one standing owner. */
  standingJobs?: StandingJob[];
  /** Sprint 47, CC-380: when this copy of the demo was made from the seed. The nightly reset replaces older copies. */
  seededAt?: string;
  /** Sprint 47, CC-386, CC-387: thank-you notes for finished help. */
  thanks?: ThanksNote[];
  /** Sprint 47, CC-364, CC-365: what a visitor noticed, shared only as Elder decides. */
  visitCheckins?: VisitCheckin[];
  /** Sprint 47, CC-391: what each member can help with, and when. */
  helpProfiles?: HelpProfile[];
  /** Sprint 47, CC-367: time each member spent on coordination. Minutes only, no money. */
  coordTime?: CoordEntry[];
  /** Sprint 47, CC-352: copies of Elder's information that left the circle. */
  disclosures?: Disclosure[];
  /** Sprint 47, CC-379: Elder's two-step sign-in offer in the demo. */
  twoStepOffer?: TwoStepOffer;
  /** Sprint 48, CC-423, CC-424: the quick replies Guardian set. Unset means the default three. */
  quickReplies?: string[];
  /** Sprint 48, CC-417, CC-418: when each member was last here, for "Since you were last here". */
  catchUp?: Record<string, CatchUpMark>;
  /** Sprint 48, CC-158, CC-159: the guided care-plan setup and Elder's reviews. */
  carePlan?: CarePlan;
  /** Sprint 48, CC-159: the consent ledger. Each entry is a choice Elder made, with its time. */
  consents?: ConsentRecord[];
  /** Sprint 48, CC-348: break-glass emergency access, newest last. */
  emergencyGrants?: EmergencyGrant[];
  /** Sprint 49, CC-406, CC-407: the care team contacts book. */
  contacts?: CareContact[];
  /** Sprint 49, CC-411, CC-412: recorded medicine changes, newest last. A record only: it doesn't change the schedule. */
  medRecords?: MedChangeRecord[];
  /** Sprint 49, CC-429, CC-430: deleted tasks and notes, kept 30 days so they can be restored. */
  trash?: TrashItem[];
  /** Sprint 49, CC-148: each person's own weekly check-in answers. Only that person ever sees them. */
  wellbeingCheckins?: WellbeingCheckin[];
  /** Sprint 49, CC-388: each member's private calendar feed, by member id. Only a hash of the link is kept. */
  calendarFeeds?: Record<string, CalendarFeed>;
  /** Sprint 49, CC-445: the last summary slot each member was sent, by member id ("2026-12-13 13:00"). */
  digestSent?: Record<string, string>;
  /** Sprint 49, CC-118: doctor-visit reports that were printed or shared (who, when, for whom; no health details). */
  visitReports?: VisitReportRecord[];
  /** Sprint 50, CC-457, CC-458: Elder's "Please call me" requests, newest last. */
  callRequests?: CallRequest[];
  /** Sprint 51, CC-433, CC-477: changes to shared notes, tasks and chat messages, oldest first. */
  revisions?: Revision[];
  /** Sprint 51, CC-493: saved checklists the circle can add to tasks. */
  checklists?: ChecklistTemplate[];
  /** Sprint 52, CC-437, CC-438: who left the circle or was removed, and what came back. */
  exits?: CircleExit[];
  /** Sprint 52, CC-389: calendar feed links made, reset or turned off. */
  feedLog?: FeedLogEntry[];
  /** Sprint 52, CC-439: Elder's vaccine record. */
  vaccines?: VaccineRecord[];
  /** Sprint 52, CC-443: Elder's usual day. */
  usualDay?: UsualDayEntry[];
  /** Sprint 52, CC-479, CC-517: meals and sleep a caregiver logged. */
  meals?: MealEntry[];
  sleep?: SleepEntry[];
  /** Sprint 52, CC-483: medicine changes waiting for a second check. */
  pendingMedChanges?: PendingMedChange[];
  /** Sprint 52, CC-491: voice notes and typed replies. */
  voiceNotes?: VoiceNote[];
  /** Sprint 52, CC-496: asks to print the medicine chart. */
  medChartAsks?: MedChartAsk[];
  /** Sprint 52, CC-501: hospital stays, newest last. */
  hospitalStays?: HospitalStay[];
  /** Sprint 52, CC-503: falls written down. */
  falls?: FallRecord[];
  /** Sprint 52, CC-507: who holds a spare key. */
  spareKeys?: SpareKeys;
  /** Sprint 52, CC-513: asks to take a planned visit. */
  visitSwaps?: VisitSwap[];
  /** Sprint 52, CC-515: errand runs. */
  errands?: ErrandRun[];
  /** Sprint 53, CC-530, CC-531: the circle's announcements board. */
  announcements?: Announcement[];
  /** Sprint 53, CC-519, CC-520: Elder's one small goal a week, with cheers. */
  weeklyGoals?: WeeklyGoal[];
  /** Sprint 54, CC-413, CC-414: practical notes about Elder's home, by room. */
  houseNotes?: HouseNote[];
  /** Sprint 54, CC-416: Guardian's welcome note on the first step of the welcome guide. */
  welcomeNote?: WelcomeNote;
  /** Sprint 54, CC-393, CC-394: which sections Elder lets into the printed care binder. */
  binder?: BinderSection[];
  /** Sprint 54, CC-371: Elder's life story, section by section. */
  lifeStory?: LifeSection[];
  /** Sprint 54, CC-409, CC-410: when key information was last checked. */
  keyReviews?: KeyReview[];
  /** Sprint 54, CC-366: noticed items Guardian already put on a visit's questions. */
  trendAsks?: TrendAsk[];
  /** Sprint 55, CC-369, CC-370: Elder's wish list and her "Please don't" notes. */
  wishList?: WishItem[];
  /** Sprint 55, CC-397: Elder's own words at the top of "Our year together". */
  yearNote?: YearNote;
  /** Sprint 55, CC-487, CC-488: photos of the day for Elder's home. */
  dayPhotos?: DayPhoto[];
  /** Sprint 55, CC-532, CC-533: birthdays and anniversaries, by day and month only. */
  datesToRemember?: RememberDate[];
  /** Sprint 55, CC-522, CC-523: days Elder said "Not today" to visits. */
  notToday?: HeldDay[];
  /** Sprint 55, CC-472: a visitor's short message on Elder's visit countdown. */
  visitMessages?: VisitMessage[];
  /** Sprint 55, CC-450: weekdays Elder keeps as quiet days (0 is Sunday). Only Elder sets them. */
  quietWeekdays?: number[];
  /** Sprint 57, CC-505, CC-506: everyday aids (glasses, hearing aids, a cane), where they're kept and their reminders. */
  dailyAids?: DailyAid[];
  /** Sprint 57, CC-528, CC-529: where important papers are kept. Locations only, never the papers or their numbers. */
  papers?: PaperPlace[];
  /** Sprint 57, CC-526: the last 30 evening recaps, as Guardian could see them that evening. */
  recapHistory?: RecapDay[];
  /** Sprint 58, CC-537, CC-538: who is on call each evening, and any offer to swap a night. */
  onCall?: OnCallNight[];
  /** Sprint 58, CC-549: each finished month's circle recap, as counts by role. */
  monthRecaps?: MonthRecap[];
  /** Sprint 59, CC-546: friendly hellos Guardian sent to quiet members, oldest first. */
  hellos?: FriendlyHello[];
  /** Sprint 59, CC-351: Elder's asks for a correction to a record, oldest first. */
  corrections?: CorrectionRequest[];
  /** Sprint 61, CC-567, CC-568: each member's own private notes ("My notes"). Only the author ever reads one. */
  privateNotes?: PrivateNote[];
  /** Sprint 62, CC-577: reminders people set on a medicine, Help board task or visit they had just added. */
  itemReminders?: ItemReminder[];
  /** Sprint 65, CC-587, CC-588: Elder's food likes, dislikes, textures and allergies, each with who sees it. */
  foodNotes?: FoodNote[];
  /** Sprint 65, CC-597, CC-598: how Elder likes to be helped to move, in her words. */
  moveNotes?: MoveNote[];
  /** Sprint 65, CC-593: each member's own weekly rest check. Only that member ever reads it. */
  restChecks?: RestCheck[];
  /** Sprint 65, CC-604, CC-605: read-only week links for a sitter, asked for by Guardian and agreed by Elder. */
  sitterLinks?: SitterLink[];
  /** Sprint 65, CC-607: views of her information Elder asked Guardian about. */
  viewAsks?: ViewAsk[];
}

/* Sprint 50: Call-backs, Pill Looks & Kind Errors --------------------------------------------------------------- */

/** CC-457, CC-458: Elder asked one member to call when they can. Not an SOS: no sound, no urgency. */
export interface CallRequest {
  id: string;
  /** The member Elder asked. */
  to: string;
  at: string;
  /** CC-458: marked "I called" by the member asked, or by Guardian. */
  closedAt?: string;
  closedBy?: string;
  /** CC-458: after 24 hours with no call, Elder asked someone else instead (the new request's id). */
  movedTo?: string;
  demo?: boolean;
}

/** CC-459: a pill's colour, by name. Never the only clue: the name and marking are always shown in words. */
export type PillColour = "white" | "cream" | "yellow" | "orange" | "pink" | "red" | "purple" | "blue" | "green" | "brown" | "grey";
export type PillLookShape = "round" | "oval" | "capsule" | "oblong" | "square" | "triangle";
/** CC-459: what a pill looks like. Every part is optional; the marking is at most 20 characters. */
export interface PillLook {
  colour?: PillColour;
  shape?: PillLookShape;
  marking?: string;
  by: string;
  at: string;
}

/** CC-461, CC-462: the ride to an appointment. */
export interface RideState {
  needed: boolean;
  /** Who said "I'll drive". Unset while the ride still needs someone. */
  by?: string;
  claimedAt?: string;
  /** CC-462: when Guardian was told the ride isn't covered yet (once per appointment). */
  noticeAt?: string;
}

/* Sprint 49: Contacts, Medicine History & Safe Undo ------------------------------------------------------------- */

export type ContactRole = "doctor" | "pharmacy" | "clinic" | "agency" | "insurance" | "neighbour" | "other";
/** CC-407: who sees a contact. New contacts start Guardian only. */
export type ContactVisibility = "guardian" | "family" | "everyone";
export interface CareContact {
  id: string;
  name: string;
  role: ContactRole;
  phone: string;
  email?: string;
  note?: string;
  visibility: ContactVisibility;
  by: string;
  at: string;
  updatedAt?: string;
  demo?: boolean;
}

export type MedChangeKind = "started" | "dose" | "stopped";
export interface MedChangeRecord {
  id: string;
  medId: string;
  kind: MedChangeKind;
  /** The day the change took effect, YYYY-MM-DD. */
  date: string;
  /** The dose before and after, for "Dose changed". */
  from?: string;
  to?: string;
  reason: string;
  by: string;
  at: string;
  demo?: boolean;
}

export interface TrashItem {
  id: string;
  kind: "task" | "note";
  task?: CareTask;
  note?: CareNote;
  deletedBy: string;
  deletedAt: string;
  /** YYYY-MM-DD: removed for good from this day. */
  purgeOn: string;
}

export interface WellbeingCheckin {
  id: string;
  by: string;
  /** The Friday this week's check-in belongs to, YYYY-MM-DD. */
  week: string;
  sleep: number;
  stress: number;
  time: number;
  support: number;
  at: string;
}

export type FeedKind = "appointments" | "visits" | "shifts" | "calls";
export interface CalendarFeed { tokenHash: string; createdAt: string }

export type ReportRecipient = "print" | "doctor" | "self";
export interface VisitReportRecord { id: string; apptId: string; by: string; at: string; recipient: ReportRecipient }

/* ---------------- Sprint 22: Confident at Home (CC-129, CC-132 – CC-134, CC-138, CC-139) ---------------- */

/** CC-129: Elder says she's resting today, or away until a date. Check-in alerts pause; medicine and SOS alerts don't. */
export interface QuietDay {
  id: string;
  kind: "resting" | "away";
  /** First day paused, YYYY-MM-DD. */
  from: string;
  /** Last day paused, YYYY-MM-DD. */
  until: string;
  by: string;
  at: string;
  /** Elder tapped I'm back, at this time. Check-ins count again from her next window. */
  endedAt?: string;
}

/** CC-138, CC-139: a short note from family, with an optional photo, shown on Elder's home and read aloud. */
export interface MemoryAid {
  id: string;
  text: string;
  /** The photo, encrypted in this device's file store (CC-67). */
  photoId?: string;
  /** Always on Elder's home, or once at a date and time. */
  kind: "always" | "once";
  date?: string;
  time?: string;
  by: string;
  at: string;
  updatedAt?: string;
  /** Elder turned it off in Settings, at this time. */
  offAt?: string;
  /** Elder's last "Got it", which the writer sees as "Seen at …". */
  seenAt?: string;
  /** An always note Elder tapped Got it on stays off her home for the rest of that day. */
  hiddenOn?: string;
  /** It was read aloud once when it first showed. */
  spokenAt?: string;
}

export type ScamKind = "call" | "text" | "email" | "door" | "payment";

/** CC-132, CC-133: Elder asks "Is this a scam?"; her guardians work through a checklist and tell her she's safe. */
export interface ScamReport {
  id: string;
  kind: ScamKind;
  /** What Elder typed. Guardian-only, never in the audit log. */
  note?: string;
  /** The photo, encrypted in this device's file store. Removed 30 days after the report is resolved. */
  photoId?: string;
  by: string;
  at: string;
  /** Checklist items a guardian ticked, shared by every guardian. */
  checked: string[];
  status: "open" | "resolved";
  resolvedBy?: string;
  resolvedAt?: string;
  /** What the guardian told Elder when marking it resolved. */
  reply?: string;
  /** Elder read the answer. */
  elderSeenAt?: string;
  photoRemovedAt?: string;
  /** CC-317: opened because the person Elder asked said No, it wasn't them. */
  callCheckId?: string;
}

/* ---------------- Sprint 39: Safe Word & Power-Out (CC-316 – CC-321) ---------------- */

/**
 * CC-316: Elder's family safe word. The word is encrypted in the device's file store (fileId) and never in the state,
 * an alert, a recap, the audit log or an export. A salted hash lets the app warn when someone types it.
 */
export interface SafeWord {
  fileId: string;
  salt: string;
  hash: string;
  /** How many words it has, so a typed message can be checked. */
  words: number;
  /** Guardian and family members Elder picked. Only they can see it. */
  people: string[];
  setAt: string;
  changedAt?: string;
}

/** CC-316: Guardian's suggestion, kept the same way until Elder says yes. */
export interface SafeWordSuggestion {
  fileId: string;
  salt: string;
  hash: string;
  words: number;
  by: string;
  at: string;
}

/** CC-317: "Is this really them?" The app never records the call: only who was asked, when, and the answer. */
export interface CallCheck {
  id: string;
  /** The family member the caller said they were. */
  askedId: string;
  by: string;
  at: string;
  answer?: "yes" | "no";
  answeredBy?: string;
  answeredAt?: string;
  /** CC-317 criterion 4: the scam report a No opened. */
  scamId?: string;
  /** CC-317 criterion 5: 10 minutes passed with no answer. */
  lateAt?: string;
  /** Elder tapped OK on the answer. */
  seenAt?: string;
  /** The answer was read aloud once. */
  spokenAt?: string;
}

/** CC-319: a piece of equipment that needs power, or a medicine that needs the fridge. Its name is health information. */
export interface PowerItem {
  id: string;
  name: string;
  kind: "power" | "cold";
  by: string;
  at: string;
}

/** CC-321: one line of the backup plan. A line with an owner becomes that person's care task. */
export interface BackupLine {
  id: string;
  kind: "battery" | "place" | "checkin" | "other";
  text: string;
  owner?: string;
  /** The equipment this line is about, if any. */
  itemId?: string;
  taskId?: string;
  by: string;
  at: string;
}

export interface PowerPlan {
  items: PowerItem[];
  backup: BackupLine[];
  /** CC-319 criterion 3: Guardian proposed the emergency card line. Elder approves it, or not. */
  cardProposedBy?: string;
  cardProposedAt?: string;
}

/** CC-320: Guardian's "Weather or power trouble" check-in. Manual only. */
export interface WeatherCheck {
  id: string;
  by: string;
  at: string;
  answer?: "ok" | "help";
  answeredAt?: string;
  /** The help request "I need help" sent. */
  helpId?: string;
  /** 30 minutes passed with no answer and Guardian was told. */
  missedAt?: string;
  /** Elder's card was read aloud once. */
  spokenAt?: string;
  /** Elder closed the card after answering. */
  seenAt?: string;
}

/** CC-134: which tips Elder has finished, and this week's card. */
export interface ScamTips {
  done: { id: string; at: string }[];
  /** The Monday of the week the card's Not now count belongs to. */
  week?: string;
  /** How many times Elder tapped Not now this week. */
  notNow: number;
  /** The day she last tapped Not now; the card comes back the next day. */
  hiddenOn?: string;
}

/* ---------------- Sprint 18: After-visit notes (CC-218) ---------------- */

/** One next step from a visit. Saving it makes a one-off care task for its owner on its date. */
export interface NextStep {
  id: string;
  text: string;
  owner: string;
  date: string;
  taskId: string;
  by: string;
  at: string;
}

/** The answers to the visit's questions, anything else the doctor said, and the next steps. */
export interface VisitNotes {
  /** Question id to answer. */
  answers: Record<string, string>;
  summary?: string;
  nextSteps: NextStep[];
  by: string;
  at: string;
  updatedBy?: string;
  updatedAt?: string;
}

/** CC-226: one call Guardian or Elder made to an insurer, a pharmacy or an agency. */
export interface CallEntry {
  id: string;
  org: string;
  date: string;
  /** The person spoken to. An insurance and admin detail. */
  contact?: string;
  /** What they agreed. An insurance and admin detail. */
  outcome?: string;
  /** Reference number. Masked to its last 4 in lists; only Elder and Guardian can reveal it. Encrypted at rest in production. */
  ref?: string;
  /** CC-227: the follow-up, which becomes its owner's care task. */
  nextStep?: CallStep;
  by: string;
  at: string;
  updatedBy?: string;
  updatedAt?: string;
}

/** CC-227: a call's next step and the care task it became. */
export interface CallStep {
  text: string;
  owner: string;
  date: string;
  taskId: string;
}

export type AboutKey = "day" | "food" | "help" | "avoid";

/** CC-219: one section of Elder's What matters to me page, in her words. */
export interface AboutSection {
  key: AboutKey;
  text: string;
  by: string;
  at: string;
  /** Who Elder lets see it, besides her and whoever first wrote it. Empty until she picks. */
  sharedWith: string[];
  /** CC-219 criterion 5: the last change someone else made, so Elder sees what changed. */
  changedBy?: string;
  changedAt?: string;
  before?: string;
}

export interface AboutMe {
  sections: AboutSection[];
  /** Elder can turn off Guardian's editing; Guardian still reads what's shared with her. */
  guardianCanEdit: boolean;
  /** When Elder last opened the page, so she sees changes made since. */
  elderSeenAt?: string;
}

/* ---------------- Sprint 28: Shift Patterns & Coverage (CC-264 – CC-271) ---------------- */

export type ShiftType = "morning" | "evening" | "overnight";
/** Weekly on chosen days, every other week on chosen days, or N days on and M days off. */
export type RotaRule = "weekly" | "biweekly" | "onoff";

/** CC-264: a repeating rota Guardian sets once. */
export interface RotaPattern {
  id: string;
  rule: RotaRule;
  /** Weekdays worked for weekly and every-other-week rules, 0 = Sunday. */
  days: number[];
  /** Days on and days off, for the N on / M off rule. */
  on: number;
  off: number;
  /** The day the rhythm counts from, YYYY-MM-DD. A split keeps the old one so the rhythm doesn't move (CC-265). */
  anchor: string;
  /** First day this pattern makes shifts. */
  from: string;
  /** Last day, once ended or split. */
  until?: string;
  start: string;
  end: string;
  type: ShiftType;
  caregiverId: string | null;
  by: string;
  at: string;
  endedAt?: string;
  demo?: boolean;
}

/** One shift a pattern made. */
export interface RotaShift {
  id: string;
  patternId: string;
  date: string;
  start: string;
  end: string;
  type: ShiftType;
  caregiverId: string | null;
  /** CC-265: changed with "Just this shift", so the pattern never overwrites it. */
  changed?: boolean;
  changedBy?: string;
  changedAt?: string;
  /** CC-267: the caregiver whose unavailable day left it uncovered. It goes back to them if they unmark it in time. */
  unavailableBy?: string;
  /** CC-268: who Guardian asked to cover this gap, and when. */
  askedTo?: string;
  askedAt?: string;
  /** CC-268: the Help board request posted for this gap. */
  helpId?: string;
  demo?: boolean;
}

/** CC-266, CC-269: a task that belongs to a shift, so it goes with the shift to whoever works it. */
export interface ShiftTask {
  id: string;
  shiftId: string;
  title: string;
  /** The template item it came from. */
  itemId?: string;
  /** CC-269: points to the medicine schedule; holds no medicine names or doses. */
  medicines?: boolean;
  doneBy?: string;
  doneAt?: string;
  /** CC-266: whose shift it was on before it moved. */
  movedFrom?: string;
}

/** CC-269: one task on the morning, evening or overnight list. */
export interface TemplateItem {
  id: string;
  type: ShiftType;
  title: string;
  medicines?: boolean;
}

/** CC-267: a day a caregiver can't work. The reason is only ever shown to them. */
export interface Unavailable {
  id: string;
  by: string;
  date: string;
  reason?: string;
  at: string;
}

export interface Rota {
  patterns: RotaPattern[];
  shifts: RotaShift[];
  tasks: ShiftTask[];
  templates: TemplateItem[];
  unavailable: Unavailable[];
}

/* ---------------- Sprint 34: Plan B & Family Decisions (CC-297 – CC-302) ---------------- */

/** CC-300: the family member who takes over if Guardian can't be reached. Both they and Elder say yes first. */
export interface PlanB {
  id: string;
  backupId: string;
  by: string;
  at: string;
  /** When the backup said yes. */
  backupYesAt?: string;
  /** CC-300 criterion 2: when Elder said yes. Plan B is listed only once both have. */
  elderYesAt?: string;
  /** asked: waiting for a yes. ready: both said yes. ended: removed, or someone said no. */
  status: "asked" | "ready" | "ended";
  readyAt?: string;
  endedAt?: string;
  /** Who ended it: Guardian removed it, or Elder or the backup said no. */
  endedBy?: string;
}

/** CC-301, CC-302: one time Plan B was asked to take over, and how it went. */
export interface PlanBRun {
  id: string;
  planId: string;
  backupId: string;
  /** quiet: two urgent alerts sat unopened. guardian: Guardian tapped "I can't right now". */
  trigger: "quiet" | "guardian";
  /** CC-301 criterion 1: the alerts to Guardian that sat unopened. */
  alertIds?: string[];
  askedAt: string;
  /** asked: waiting for the backup. on: they took over. declined, lapsed, cancelled: it didn't start. ended: handed back. */
  status: "asked" | "on" | "declined" | "lapsed" | "cancelled" | "ended";
  answeredAt?: string;
  startedAt?: string;
  endedAt?: string;
  /** Who handed back: Guardian, or the plan ended. */
  endedBy?: string;
  /** CC-301 criterion 5: Guardian has seen "Family member couldn't take over". */
  failSeenAt?: string;
  /** CC-302 criterion 3: the 72-hour note went out, and who answered it. */
  keepAskedAt?: string;
  keptAt?: string;
  keptBy?: string;
  /** CC-302 criterion 2: what the backup did, in counts. */
  summary?: { alerts: number; tasksDone: number; sos: number; open: number };
  summarySeenAt?: string;
}

/** CC-297: one of the 2 or 3 choices in a family decision. */
export interface DecisionOption { id: string; text: string }

/** CC-298: one person's pick. Shown with their name; never counted up. */
export interface DecisionPick { by: string; optionId: string; at: string }

/** CC-299: a follow-up that became its owner's care task. */
export interface DecisionFollowUp { taskId: string; owner: string; date: string; text: string; by: string; at: string }

/** CC-297 – CC-299: what changed on a decision, and who changed it. */
export interface DecisionChange { at: string; by: string; change: string }

/** CC-297 – CC-299: a family decision about Elder, with her view first. A family note, not a legal or medical record. */
export interface FamilyDecision {
  id: string;
  question: string;
  options: DecisionOption[];
  by: string;
  at: string;
  status: "open" | "decided";
  /** CC-298: Elder's view: an option's id, "not-sure" or "in-person". */
  elder?: { answer: string; at: string };
  picks: DecisionPick[];
  /** CC-297: the others are told once Elder has answered, or after 3 days. */
  othersToldAt?: string;
  /** CC-299: what was decided, when, Elder's view at the time and a short why. */
  decided?: { optionId: string; at: string; by: string; why: string; elderView: string; withoutElder?: boolean };
  followUps?: DecisionFollowUp[];
  /** CC-299 criterion 3: Elder reopened it. */
  reopenedAt?: string;
  history: DecisionChange[];
}

/* ---------------- Sprint 29: Noticed a Change (CC-257 – CC-263) ---------------- */

/** CC-257: what someone noticed. Everyday words only, never a diagnosis. */
export type ChangeArea = "eating" | "sleeping" | "moving" | "mood" | "memory" | "other";

/**
 * CC-257: a change someone noticed in Elder at a hand-off or after a family visit, or a "Nothing new" record.
 * Its own record, not a hand-off field, so Elder's list decides who reads it (CC-258).
 */
export interface ChangeNote {
  id: string;
  by: string;
  at: string;
  /** The day it was noticed, YYYY-MM-DD. */
  date: string;
  /** Empty when nothing new was noticed. */
  areas: ChangeArea[];
  /** A short note, up to 200 characters. */
  note?: string;
  nothingNew?: boolean;
  /** The caregiver visit it was noted on, and its hand-off. */
  visitId?: string;
  handoffId?: string;
  /** A family visit: the Help board request the writer claimed or finished. */
  helpId?: string;
  /** CC-261: Guardian or the writer marked it settled. Removed 90 days later. */
  settledAt?: string;
  settledBy?: string;
  settledWhy?: string;
  /** CC-263: part of the demo scenario. */
  demo?: boolean;
}

/* ---------------- Sprint 35: 3-Month Care Check (CC-303 – CC-305) ---------------- */

/** CC-304: What's going well? What's getting harder? What would help? */
export type CareQuestion = "well" | "harder" | "help";

/** CC-304: one person's answer to one question. A skipped question has no answer, so nothing shows. */
export interface CareCheckAnswer {
  by: string;
  question: CareQuestion;
  text: string;
  at: string;
}

/** CC-305: a next step Guardian adds from the review, and where it went. */
export interface CareCheckStep {
  id: string;
  text: string;
  /** The next visit's question list (CC-217), a care task, or a family decision (CC-297). */
  to: "visit" | "task" | "decision";
  /** A care task's owner and day. */
  owner?: string;
  date?: string;
  taskId?: string;
  decisionId?: string;
  /** The visit it was added to; unset while it waits for the next visit to be booked. */
  apptId?: string;
  by: string;
  at: string;
}

/**
 * CC-303 – CC-305: one 3-month care check. Guardian looks back over plain counts from the last 3 months, reads what
 * Elder and the circle said, and adds next steps. Never a score, a label or a diagnosis.
 */
export interface CareCheck {
  id: string;
  /** The day it fell due, YYYY-MM-DD: 90 days after the last one, or after the circle started. */
  due: string;
  /** The days it looks back on, YYYY-MM-DD, both included. */
  from: string;
  to: string;
  /** CC-303 criterion 1: the reminder went to Guardian, outside her quiet hours. */
  remindedAt?: string;
  /** CC-303 criterion 3: Guardian tapped Later, so it asks once more on `againOn`. */
  laterAt?: string;
  againOn?: string;
  remindedAgainAt?: string;
  /** Guardian tapped Continue after the counts. */
  continuedAt?: string;
  doneAt?: string;
  answers: CareCheckAnswer[];
  steps: CareCheckStep[];
  /** CC-303 criterion 4: part of the demo, with dummy data. */
  demo?: boolean;
}

/** CC-303: a time Elder paused sharing. `to` is unset while it's still paused. ISO times. */
export interface SharingPause {
  from: string;
  to?: string;
}

/* ---------------- Sprint 40: Shared Care Supplies (CC-322 – CC-324) ---------------- */

/**
 * CC-322: one of Elder's care supplies, like pads or gloves. Separate from medicine supply (CC-121). The name says what
 * care she needs, so only Elder and the people she picks under "Care supply names" see it; everyone else sees only
 * "Care supplies". A name never goes in a notification or the audit log.
 */
export interface CareSupply {
  id: string;
  name: string;
  by: string;
  at: string;
  /** CC-322: flagged as running low, by whom and when. */
  low: boolean;
  lowBy?: string;
  lowAt?: string;
  /** When it was last restocked, and by whom (a finished pick-up request, or someone marking it). */
  restockedBy?: string;
  restockedAt?: string;
  /** CC-323: the latest restock help request made from it. */
  helpId?: string;
  /** Taken off the list. Kept so the monthly spend can still name it. */
  removedAt?: string;
}

/** CC-323, CC-324: what one restock cost. Only Elder and Guardian ever see it. */
export interface SupplyCost {
  id: string;
  supplyId: string;
  /** In cents. */
  cents: number;
  /** The month it counts in, YYYY-MM. */
  month: string;
  /** The pick-up request it came from, if any. */
  helpId?: string;
  by: string;
  at: string;
}

/* ---------------- Sprint 33: Phone Check-in (CC-285 – CC-287) ---------------- */

/**
 * CC-285: Elder's daily check-in call. A proof of concept: only dummy numbers 555-0100 to 555-0199, and nothing is
 * ever dialled. Calls ring only while `on`, which only Elder turns on (`consentAt`, `consentBy`).
 */
export interface CheckinCall {
  /** A dummy number, written "(415) 555-0142" or "555-0142". Masked in lists; Elder and Guardian see it in full. */
  number: string;
  /** HH:MM, inside Elder's check-in window, with room for the retry 15 minutes later. */
  time: string;
  setBy: string;
  setAt: string;
  on: boolean;
  /** Elder's own yes. Cleared when the calls are turned off or Guardian changes them. */
  consentAt?: string;
  consentBy?: string;
  /** Elder said no thanks to Guardian's setup. */
  declinedAt?: string;
  offAt?: string;
  offBy?: string;
  /** Turned off by pressing 9 on a call, or in the app. */
  offHow?: "call" | "app";
  /** Demo only: the next call can't connect (CC-287). */
  failNext?: boolean;
}

/** CC-286, CC-287: one check-in call: the first of the day or its one retry, and what happened. */
export interface CallAttempt {
  id: string;
  /** The day it belongs to, YYYY-MM-DD. */
  date: string;
  attempt: 1 | 2;
  /** When it rang. */
  at: string;
  /** Rung from the demo controls. */
  demo?: boolean;
  answeredAt?: string;
  /** Unset while it rings or waits for a key. fine = pressed 1, callMe = pressed 2, stop = pressed 9. A failed call
   *  couldn't connect and counts as unanswered. Cancelled = Elder checked in another way, or the calls were turned off. */
  outcome?: "fine" | "callMe" | "stop" | "unanswered" | "failed" | "cancelled";
  endedAt?: string;
}

/* ---------------- Sprint 41: Caregiver credentials (CC-171) and document renewal dates (CC-157) ---------------- */

/** CC-171: the credentials Guardian keeps a date for. A TB screening keeps only its date, never a result. */
export type CredentialName = "HCA registration" | "CPR" | "TB screening" | "Training hours";

/**
 * CC-171: one credential a paid caregiver holds, as Guardian entered it: its name, the date it expires and who
 * entered it. Never a document, a number or a result. Kept apart from the member record, which the whole circle reads.
 */
export interface Credential {
  id: string;
  /** The paid caregiver it belongs to (a member whose role is "pro"). */
  memberId: string;
  name: CredentialName;
  /** YYYY-MM-DD: the last day it's good for. */
  expiresOn: string;
  /** Who entered it, and when. */
  by: string;
  at: string;
  /** Who last renewed it (entered a new expiry date), and when. */
  renewedBy?: string;
  renewedAt?: string;
}

/**
 * CC-157: a document's renewal date in Guardian's Documents list: its name and the date only. Never a file, a photo
 * or a document number.
 */
export interface DocRenewal {
  id: string;
  /** Up to 40 characters, like "Elder's photo ID". */
  name: string;
  /** YYYY-MM-DD: the day it needs renewing by. */
  renewOn: string;
  /** Who added it, and when. */
  by: string;
  at: string;
  /** Who last tapped Renewed and gave a new date, and when. */
  renewedBy?: string;
  renewedAt?: string;
}

/* ---------------- Sprint 41: Caregiver hours (CC-152) ---------------- */

/** CC-152: why a time was corrected. A fixed list, so no free text about Elder ends up on a timesheet. */
export type HoursReason = "forgot" | "phone" | "wrong" | "other";

/** CC-152: a corrected check-in or check-out time. A new record each time; the visit keeps its own time. */
export interface HoursCorrection {
  id: string;
  visitId: string;
  field: "checkIn" | "checkOut";
  /** The time before this correction, if there was one. */
  from?: string;
  to: string;
  reason: HoursReason;
  by: string;
  at: string;
}

/** CC-152: a week of hours (Sunday to Saturday) a caregiver sent to Guardian. Guardian sees the same table; nothing here
 *  approves, disputes or pays anything. */
export interface HoursWeek {
  id: string;
  caregiverId: string;
  /** The Sunday the week starts, YYYY-MM-DD. */
  weekStart: string;
  sentBy: string;
  sentAt: string;
}

/* ---------------- Sprint 41: Elder practice, voice calls and weekly calls (CC-135, CC-137, CC-141) ---------------- */

/**
 * CC-135: Elder's scam practice. Only today's count is kept, never which examples she saw or what she answered, and
 * it is never logged, synced or sent as an alert.
 */
export interface ScamPractice {
  /** The day the count is for, YYYY-MM-DD. A new day starts again at 0. */
  date: string;
  count: number;
  /** The day Elder last let Guardian know she practiced, YYYY-MM-DD. */
  toldOn?: string;
}

/** CC-141: a regular weekly call to Elder, set up by the person who will call: Guardian or a family member. */
export interface WeeklyCall {
  id: string;
  /** Who calls, and who set it up. Only they change, skip or stop it. */
  by: string;
  /** 0 = Sunday to 6 = Saturday. */
  day: number;
  /** HH:MM on the demo clock, in the circle's time zone. */
  time: string;
  at: string;
  updatedAt?: string;
  /** "Can't make it this week": the dates of the calls skipped, YYYY-MM-DD. */
  skipped: string[];
  /** Stopped by its owner: it leaves Elder's home and doesn't come back. */
  stoppedAt?: string;
  stoppedBy?: string;
  demo?: boolean;
}

/* ---------------- Sprint 46: Holiday visits (CC-357 – CC-359) ---------------- */

/** CC-357: one planned visit to Elder by family or Guardian (not a caregiver's shift visit). Times only; no field for why. */
export interface FamilyVisit {
  id: string;
  /** Who visits, and who planned it. Only they (or Guardian) move or remove it. */
  by: string;
  date: string; // YYYY-MM-DD
  start: string; // HH:MM, the circle's time zone
  end: string; // HH:MM
  at: string;
  updatedAt?: string;
  removedAt?: string;
  removedBy?: string;
  demo?: boolean;
  /** Sprint 60, CC-557, CC-561: the visitor's own times for this visit (src/data/visitTimes.ts). `late.until` is the new arrival time, `late.was` the planned one; a null `stay.min` is "Not sure". */
  late?: { until: string; was: string; by: string; at: string };
  stay?: { min: number | null; by: string; at: string };
  arrivedAt?: string;
  leftAt?: string;
  /** Sprint 62, CC-577: the answer to "Want a reminder for this?" after it was planned. Unset: not asked yet. */
  reminderAsk?: ReminderAnswer;
}

/** CC-358: a day Guardian marked as a holiday, so a day with no one planned stands out. */
export interface HolidayDay {
  id: string;
  date: string;
  /** Optional name Guardian gives it, like "Christmas Day". */
  label?: string;
  by: string;
  at: string;
  /** The help request Guardian made from it with "Ask the circle". */
  helpId?: string;
  removedAt?: string;
}

/** CC-359: a day Elder asked to keep free of visits. Her choice wins over the plan. No reason is asked or kept. */
export interface VisitQuietDay {
  id: string;
  date: string;
  at: string;
  undoneAt?: string;
  /** The visits whose visitors got a kind note, so the notes can be withdrawn on undo. */
  noted: string[];
}

/* ---------------- Sprint 46: Standing jobs (CC-361 – CC-363) ---------------- */

export type JobRepeat = "weekly" | "monthly" | "quarterly";

/** CC-361: one round of a standing job, due on a day. */
export interface JobRound {
  due: string; // YYYY-MM-DD
  doneAt?: string;
  doneBy?: string;
  /** CC-362: the owner asked the circle to cover this round, and whom. */
  coverAskedAt?: string;
  coverAskedTo?: string[];
  /** CC-362: who covers this round only. The owner keeps the job from the next round. */
  coverBy?: string;
  /** CC-363: the days Guardian nudged the owner about this round (one a day). */
  nudged?: string[];
}

/** CC-361: recurring admin, like booking check-ups, with one standing owner. No money fields. */
export interface StandingJob {
  id: string;
  /** Free text, up to 60 characters. Guardian sees the no-health-details hint. */
  title: string;
  repeat: JobRepeat;
  ownerId?: string;
  /** CC-361 AC3: who Guardian asked to adopt it while it has no owner. */
  adoptAskedTo?: string;
  by: string;
  at: string;
  /** Oldest first. The last one is the round in hand. */
  rounds: JobRound[];
  endedAt?: string;
  demo?: boolean;
}

/* ---------------- Sprint 47: Thanks, Previews & a Steadier Site ---------------- */

/** CC-386: a thank-you note for finished help. Only `to` reads the note; everyone else sees "Thanked". */
export interface ThanksNote {
  id: string;
  /** A help request, or one day's care task. */
  kind: "help" | "task";
  /** A help request id, or "<task id>@<YYYY-MM-DD>". */
  ref: string;
  from: string;
  to: string;
  /** One of the three ready notes, or the sender's own words, up to 140 characters. */
  note: string;
  at: string;
  /** When the helper first saw it. */
  seenAt?: string;
  demo?: boolean;
}

export type CheckinItemKey = "meals" | "medicines" | "mail" | "upkeep" | "mood";
export interface CheckinItem { status: "fine" | "noticed"; note?: string }

/** CC-364: what a visitor noticed. Shared with no one until Elder decides (CC-365). */
export interface VisitCheckin {
  id: string;
  /** The FamilyVisit it follows. */
  visitId: string;
  by: string;
  at: string;
  /** Every item is optional. */
  items: Partial<Record<CheckinItemKey, CheckinItem>>;
  /** CC-365: when Elder first opened it. Nobody else sees it before this. */
  elderSeenAt?: string;
  /** CC-365: Elder's choice. "private" also after 3 days with no choice. */
  decision?: "guardian" | "people" | "private";
  decidedAt?: string;
  /** Member ids who may read it, from Elder's choice. */
  sharedWith: string[];
  /** CC-365: kept private by default after 3 days, with one reminder to Elder. */
  defaultedAt?: string;
  /** Who opened it and when (no text). */
  views: { by: string; at: string }[];
  demo?: boolean;
}

export type HelpSkill = "driving" | "errands" | "meals" | "tech" | "company";
export type DayPart = "morning" | "afternoon" | "evening";

/** CC-391: what a member can help with and their usual free times, from fixed lists (no free text). */
export interface HelpProfile {
  member: string;
  skills: HelpSkill[];
  /** "mon-morning", "sat-evening" and so on. */
  free: string[];
  at: string;
}

export type CoordKind = "calls" | "scheduling" | "refills" | "other";

/** CC-367: time spent on coordination. Minutes from a fixed list; never pay or rates. */
export interface CoordEntry {
  id: string;
  by: string;
  minutes: 15 | 30 | 60 | 90;
  kind: CoordKind;
  /** A care task or a call log entry. */
  source: { kind: "task" | "call"; id: string };
  at: string;
}

export type DisclosureKind = "download" | "card-print" | "card-share";
export type DisclosureRecipient = "self" | "doctor" | "responders" | "family" | "other";

/** CC-352: a copy of Elder's information that left the circle. No health content. */
export interface Disclosure {
  id: string;
  at: string;
  kind: DisclosureKind;
  recipient: DisclosureRecipient;
  by: string;
  reason: string;
  demo?: boolean;
}

/** CC-379: Elder's two-step sign-in offer, in the demo. */
export interface TwoStepOffer {
  /** Not now: the card stays away for 7 days. */
  dismissedAt?: string;
  /** Turned on: the card never shows again. */
  onAt?: string;
}

/** CC-107: a pharmacy from the demo directory, or one typed in by hand. */
export interface PharmacyLink {
  /** The directory entry, when picked from it. */
  id?: string;
  name: string;
  address?: string;
  phone: string;
  by: string;
  at: string;
}

/* ---------------- Sprint 48: Care Plan, Catch-up & Clear Chat ---------------- */

/** CC-417, CC-418: "Since you were last here". Counts are of what changed after `since`. */
export interface CatchUpMark {
  /** The start of what counts as new. */
  since: string;
  /** The last time this member opened their home. A gap of 30 minutes or more starts a new visit. */
  lastSeenAt: string;
  /** CC-418: when they last tapped Caught up. */
  caughtUpAt?: string;
}

export type CarePlanStep = "meds" | "tasks" | "schedule" | "card" | "appointments" | "privacy";

/** CC-158: the guided care-plan setup. Progress is kept so Guardian picks up at the same step. */
export interface CarePlan {
  /** The step Guardian is on, 0 to 5, or 6 for the summary. */
  step: number;
  /** Steps Guardian marked done or skipped. A skipped step shows as missing and blocks nothing. */
  marks: Partial<Record<CarePlanStep, "done" | "skipped">>;
  startedAt: string;
  by: string;
  /** CC-159: goes up by one each time the plan changes. */
  version: number;
  /** CC-159: what the plan said when `version` was set, to notice a change. */
  fingerprint: string;
  /** CC-159: Elder's answers, newest last. */
  reviews: CarePlanReview[];
}

export interface CarePlanReview {
  at: string;
  by: string;
  version: number;
  outcome: "agree" | "change";
}

/** CC-159: a choice Elder made, kept in the consent ledger. */
export interface ConsentRecord {
  id: string;
  type: "care_plan_review";
  planVersion: number;
  by: string;
  at: string;
}

export type EmergencyReason = "help-now" | "paramedics" | "medicine-question" | "cant-reach-guardian";

/** CC-348: an off-shift caregiver opened the emergency card and medicine list, read-only, for 60 minutes. */
export interface EmergencyGrant {
  id: string;
  by: string;
  reason: EmergencyReason;
  at: string;
  expiresAt: string;
  /** Ended early by the caregiver, or noted when it expired. */
  endedAt?: string;
  endedHow?: "ended" | "expired";
}

/* ---------------- Sprint 52: Christmas privacy stories ---------------- */

/** Sprint 52, CC-437, CC-438: someone left the circle, or Guardian removed them. Who and when only, never why. */
export interface CircleExit {
  id: string;
  /** The person who left or was removed. */
  memberId: string;
  how: "left" | "removed";
  by: string;
  at: string;
  /** What they had that went back to the circle: standing jobs, claimed help and covered rounds, by id. */
  items: { kind: "job" | "help" | "round"; id: string }[];
  /** Guardian closed the calm card that lists what came back. */
  seenAt?: string;
}

/** Sprint 52, CC-389: a calendar feed link was made, reset or turned off. Who and when only. */
export interface FeedLogEntry {
  id: string;
  /** Whose feed it is. */
  memberId: string;
  what: "created" | "reset" | "off" | "left";
  by: string;
  at: string;
}

/** Sprint 52, CC-439, CC-440: one vaccine in Elder's family record. Not a medical record and not advice. */
export interface VaccineRecord {
  id: string;
  /** Up to 60 characters, like "Flu shot". */
  name: string;
  /** The day it was given, YYYY-MM-DD. */
  givenOn: string;
  /** The day the next one is due, if the clinic said. */
  dueOn?: string;
  /** Up to 60 characters: the clinic or pharmacy, if Elder wants it kept. */
  place?: string;
  by: string;
  at: string;
  updatedAt?: string;
  removedAt?: string;
  removedBy?: string;
  /** CC-440: the one "due soon" note went out. */
  notedAt?: string;
  /** CC-440: the "Book a visit" task someone added from the note. */
  taskId?: string;
}

/** Sprint 52, CC-443, CC-444: one line of Elder's usual day. Only Elder sees it until she shares that line. */
export interface UsualDayEntry {
  id: string;
  /** About when, HH:MM. */
  time: string;
  /** Up to 120 characters, in Elder's words. */
  text: string;
  shared: boolean;
  by: string;
  at: string;
  updatedAt?: string;
  removedAt?: string;
}

export type MealAmount = "none" | "some" | "most";
/** Sprint 52, CC-479: how much Elder ate at one meal, logged by a caregiver on shift. */
export interface MealEntry {
  id: string;
  date: string;
  meal: Meal;
  amount: MealAmount;
  /** Cups of water or other drinks with the meal, 0 to 12. */
  cups?: number;
  by: string;
  at: string;
}

export type SleepQuality = "well" | "soso" | "poorly";
/** Sprint 52, CC-517: how Elder slept the night before `date`, and naps that day. */
export interface SleepEntry {
  id: string;
  date: string;
  quality: SleepQuality;
  naps?: number;
  by: string;
  at: string;
}

/** Sprint 52, CC-483: a dose or time change waiting for a second person to check it against the label. */
export interface PendingMedChange {
  id: string;
  medId: string;
  dose: string;
  times: string[];
  /** The dose and times before the change, to show side by side. */
  beforeDose: string;
  beforeTimes: string[];
  by: string;
  at: string;
  status: "waiting" | "confirmed" | "mismatch" | "withdrawn";
  checkedBy?: string;
  checkedAt?: string;
  /** Sprint 56, CC-484: when the person who made it was reminded that it still waits (once, after 24 hours). */
  remindedAt?: string;
}

/** Sprint 52, CC-491, CC-492: a short voice note (or a typed reply) in the circle. The sound stays on the device, encrypted. */
export interface VoiceNote {
  id: string;
  kind: "voice" | "text";
  /** Everyone, or one member's id. */
  to: string;
  /** Length of the recording in whole seconds, 1 to 60. */
  seconds?: number;
  /** A typed reply, up to 280 characters. */
  text?: string;
  /** The note this one answers. */
  replyTo?: string;
  by: string;
  at: string;
  listenedBy: string[];
  /** CC-492: Elder deleted it for everyone. The sound is wiped. */
  deletedAt?: string;
  deletedBy?: string;
}

/** Sprint 52, CC-496: someone asked to print the medicine chart; Elder said Allow or Not now, once a week. */
export interface MedChartAsk {
  id: string;
  /** The Monday of the week asked about, in Elder's time zone. */
  week: string;
  by: string;
  at: string;
  answer?: "allow" | "notnow";
  answeredAt?: string;
}

/** Sprint 52, CC-501, CC-502: Elder is staying in hospital. Reminders and nudges pause; SOS never does. */
export interface HospitalStay {
  id: string;
  /** The day she went in, YYYY-MM-DD. */
  startedOn: string;
  /** Up to 60 characters. Only Elder, whoever wrote it, and the people she allows see it. */
  ward?: string;
  /** Up to 120 characters. Same people as the ward. */
  reason?: string;
  /** Up to 200 characters, for everyone: visiting hours and what to bring. */
  visiting?: string;
  by: string;
  at: string;
  endedAt?: string;
  endedBy?: string;
}

/** Sprint 52, CC-503, CC-504: a fall, written down so it can be raised at the next visit. No alert goes out. */
export interface FallRecord {
  id: string;
  /** When it happened: YYYY-MM-DD and HH:MM. */
  date: string;
  time: string;
  /** Up to 60 characters, like "Bathroom". */
  place: string;
  /** Up to 80 characters: who was told, like "Guardian and the doctor". */
  told: string;
  by: string;
  at: string;
  removedAt?: string;
  removedBy?: string;
  /** CC-504: Guardian added it to the next visit's questions. */
  askedAt?: string;
}

/** Sprint 52, CC-507, CC-508: who holds a spare key. Never a code or where it's hidden. */
export interface SpareKeys {
  holders: string[];
  updatedBy: string;
  updatedAt: string;
}

/** Sprint 52, CC-513, CC-514: someone asked the circle to take their planned visit. */
export interface VisitSwap {
  id: string;
  visitId: string;
  /** One member's id, or "anyone". */
  askedTo: string;
  by: string;
  at: string;
  status: "open" | "accepted" | "declined" | "withdrawn";
  answeredBy?: string;
  answeredAt?: string;
}

export type ErrandPlace = "pharmacy" | "grocery" | "hardware" | "other";
/** Sprint 52, CC-515, CC-516: someone's going out and offers to pick things up until a set time. */
export interface ErrandRun {
  id: string;
  place: ErrandPlace;
  /** HH:MM today: after this the run is closed. */
  until: string;
  date: string;
  by: string;
  at: string;
  items: ErrandItem[];
  closedAt?: string;
  closedBy?: string;
}

/** Sprint 52, CC-516: one thing to pick up. The text never goes into the log or an alert. */
export interface ErrandItem {
  id: string;
  /** Up to 60 characters, no prices or addresses. */
  text: string;
  /** From Elder's care supplies, if picked from the list. */
  supplyId?: string;
  by: string;
  at: string;
  pickedAt?: string;
  pickedBy?: string;
}

/* ---------------- Sprint 53: Pins, Notices & Small Goals ---------------- */

/** Sprint 53, CC-530, CC-531: one notice on the circle's announcements board. Replies are always off. */
export interface Announcement {
  id: string;
  title: string;
  body: string;
  by: string;
  at: string;
  editedAt?: string;
  /** CC-531: pinned notices show first. */
  pinnedAt?: string;
  /** CC-531: archived notices move to Past. */
  archivedAt?: string;
  demo?: boolean;
}

/** Sprint 53, CC-519: Elder's one small goal for a week (Monday to Sunday in her time zone). */
export interface WeeklyGoal {
  id: string;
  /** The Monday of the week, YYYY-MM-DD. */
  week: string;
  text: string;
  at: string;
  /** Elder hid it from the circle. */
  hidden?: boolean;
  /** CC-519 AC3: what Elder chose once the week ended. No score or streak, ever. */
  outcome?: "done" | "let-go";
  outcomeAt?: string;
  /** CC-520: one cheer per member. */
  cheers: GoalCheer[];
}

export interface GoalCheer {
  by: string;
  at: string;
}

/* ---------------- Sprint 54: House Notes, Welcome, Binder & Reviews ---------------- */

export type HouseRoom = "kitchen" | "living" | "bedroom" | "bathroom" | "outside" | "other";

/** Sprint 54, CC-413: one practical note about Elder's home. CC-414: Family only hides it from paid caregivers. */
export interface HouseNote {
  id: string;
  room: HouseRoom;
  text: string;
  audience: "everyone" | "family";
  by: string;
  at: string;
  editedAt?: string;
  demo?: boolean;
}

/** Sprint 54, CC-416: plain text Guardian writes for new members. */
export interface WelcomeNote {
  text: string;
  by: string;
  at: string;
}

export type BinderKey = "contacts" | "routines" | "medicines";

/** Sprint 54, CC-394: Elder's say on one binder section. No choice yet means it stays out. */
export interface BinderSection {
  key: BinderKey;
  askedBy?: string;
  askedAt?: string;
  choice?: "approved" | "left-out";
  choiceAt?: string;
}

/** Sprint 54, CC-371: one section of Elder's life story. Nobody else sees it until she approves it. */
export interface LifeSection {
  id: string;
  title: string;
  text: string;
  by: string;
  at: string;
  approvedAt?: string;
  /** The people Elder picked. Empty means only Elder (and the writer while it waits). */
  sharedWith: string[];
  demo?: boolean;
}

export type KeyInfo = "medicines" | "contacts" | "emergencyCard";

/** Sprint 54, CC-409, CC-410: when Guardian last said this is still correct, and any 30-day snooze. */
export interface KeyReview {
  key: KeyInfo;
  checkedAt?: string;
  checkedBy?: string;
  snoozedUntil?: string;
}

/** Sprint 54, CC-366: Guardian put a noticed item on a visit's questions. */
export interface TrendAsk {
  item: CheckinItemKey;
  askedAt: string;
  askedBy: string;
  apptId: string;
}

/* ---------------- Sprint 55: Holiday Together ---------------- */

/** CC-448: how fast Read aloud speaks for Elder. */
export type ReadSpeed = "slow" | "normal" | "fast";

/** CC-369: a wish, or a "Please don't" note. No price, shop link or payment field, ever. */
export type WishKind = "wish" | "dont";

/** CC-369, CC-370: one line on Elder's wish list. */
export interface WishItem {
  id: string;
  kind: WishKind;
  /** Plain text, up to 80 characters. */
  text: string;
  by: string;
  at: string;
  /** CC-369: who said "I'll get this". Only they ever see it: Elder and everyone else see no name. */
  claimedBy?: string;
  claimedAt?: string;
  /** CC-370: Guardian suggested it; it waits for Elder's Accept or No thanks. */
  suggested?: boolean;
  acceptedAt?: string;
  declinedAt?: string;
  removedAt?: string;
  demo?: boolean;
}

/** CC-397: Elder's message on the year recap. */
export interface YearNote {
  text: string;
  by: string;
  at: string;
}

/** CC-487, CC-488: one photo of the day. Hidden and kept are Elder's alone; the sender is never told. */
export interface DayPhoto {
  id: string;
  /** One of the stock photos that ship with the app (src/data/images.ts). */
  photo: string;
  /** Plain text, up to 80 characters. */
  caption: string;
  /** The Pacific day it shows on Elder's home. */
  day: string;
  by: string;
  at: string;
  hiddenAt?: string;
  keptAt?: string;
  demo?: boolean;
}

export type RememberKind = "birthday" | "anniversary" | "other";

/** CC-532: a date to remember. Day and month only: there is no year field anywhere. */
export interface RememberDate {
  id: string;
  name: string;
  day: number;
  month: number;
  kind: RememberKind;
  by: string;
  at: string;
  demo?: boolean;
}

/** CC-522: Elder said "Not today" for visits on this day. Visits are held, never deleted. No reason is asked or kept. */
export interface HeldDay {
  id: string;
  date: string;
  at: string;
  undoneAt?: string;
  /** CC-523: visitors who already got the one calm note for this day, so a second toggle sends nothing new. */
  noted: string[];
}

/** CC-472: a visitor's short message on their own planned visit. Elder can hide it. */
export interface VisitMessage {
  id: string;
  visitId: string;
  /** Plain text, up to 80 characters. */
  text: string;
  by: string;
  at: string;
  hiddenAt?: string;
}

/* Sprint 57: Everyday Aids, Papers & Past Recaps ---------------------------------------------------------------- */

/** CC-505: an everyday aid and where it's kept. Separate from care supplies (nothing here is restocked). */
export interface DailyAid {
  id: string;
  /** Plain text, up to 40 characters. */
  name: string;
  /** Where it's kept, up to 80 characters. */
  where: string;
  /** Optional, up to 120 characters. */
  note?: string;
  by: string;
  at: string;
  /** CC-505: Elder hid it, so only Elder and Guardian see it. */
  hidden?: boolean;
  /** CC-506: remind every N days (1 to 90). */
  remindEvery?: number;
  /** CC-506: the member who gets the reminder. */
  remindTo?: string;
  /** CC-506: the Pacific day the next reminder is due. */
  nextOn?: string;
  demo?: boolean;
}

export type PaperKind = "id" | "insurance" | "will" | "poa" | "advanceCare" | "house" | "other";
export type PaperAudience = "guardian" | "circle";

/** CC-528, CC-529: where one kind of paper is kept. Never a scan, a file or a number. */
export interface PaperPlace {
  id: string;
  kind: PaperKind;
  /** Where it's kept, up to 120 characters. Text that looks like a long number is refused. */
  where: string;
  /** CC-529: Only Guardian (with Elder) or the whole circle. New entries start as Only Guardian. */
  audience: PaperAudience;
  /** CC-529: Elder chose who sees it, so Guardian can't change it. */
  elderSet?: boolean;
  by: string;
  at: string;
  demo?: boolean;
}

/** CC-526: one evening recap as Guardian could see it that evening. Wellbeing shows again only while Elder shares. */
export interface RecapDay {
  date: string;
  headline: string;
  doses: { taken: number; total: number };
  tasks: { done: number; total: number };
  visits: number;
  /** The check-in time, if Elder checked in. */
  checkin?: string;
  /** Elder's feeling, water and meals, only if she shared them that day. */
  log?: { feeling?: Feeling; water: number; meals: number };
  demo?: boolean;
}

/* Sprint 58: Calm Saves, On-call Evenings & Fair Shares --------------------------------------------------------- */

/** CC-553: Calm, Balanced or Every update. Each sets the existing update cadence and quiet hours. */
export type AlertLevel = "calm" | "balanced" | "every";

/** CC-539: a test alert sent to one's own device. Nothing goes to anyone else. */
export interface TestAlert {
  at: string;
  /** "device": the browser's notification; "banner": the in-app banner, when notifications aren't allowed. */
  via: "device" | "banner";
  /** The person said they saw it. */
  seenAt?: string;
}

/** CC-538: an offer to swap an on-call evening. Checked when read: it lapses at 4 PM that day. */
export interface OnCallOffer {
  by: string;
  at: string;
  takenBy?: string;
  takenAt?: string;
  /** Nobody took it by 4 PM, so it stayed with the person who offered it. */
  lapsedAt?: string;
  withdrawnAt?: string;
}

/** CC-537: who is on call one evening. Role names only on screen. */
export interface OnCallNight {
  id: string;
  /** YYYY-MM-DD, Pacific. */
  date: string;
  memberId: string;
  by: string;
  at: string;
  offer?: OnCallOffer;
}

/** CC-549: one role's counts in a month. No names, no health details. */
export interface MonthRoleCount {
  role: "elder" | "guardian" | "family" | "pro";
  visits: number;
  tasks: number;
  posts: number;
}

/** CC-549: a finished month's recap, kept once the month ends. */
export interface MonthRecap {
  /** YYYY-MM, Pacific. */
  month: string;
  rows: MonthRoleCount[];
  at: string;
  demo?: boolean;
}

/* Sprint 59: Week Ahead, Quiet Members, Shift Preview & Corrections ---------------------------------------------- */

/** CC-546: one friendly hello from Guardian to a member who has gone quiet. Nothing leaves the app. */
export interface FriendlyHello {
  id: string;
  /** The member it went to. */
  to: string;
  by: string;
  at: string;
}

/** CC-351: the kinds of record Elder can ask to have corrected. */
export type CorrectionKind = "med" | "note" | "visitNote" | "checkin";

/** CC-351: Elder's ask for a correction, and its answer. */
export interface CorrectionRequest {
  id: string;
  kind: CorrectionKind;
  /** The medicine, note, appointment (for its visit notes) or visit check-in. */
  itemId: string;
  /** Which words: "instructions", "text", "summary", or a check-in item's key. */
  field: string;
  /** What Elder says is wrong, in her words. */
  what: string;
  by: string;
  /** Guardian asked with Elder beside her. */
  withElder?: boolean;
  at: string;
  /** The person who can change the record, who gets the request. */
  to: string;
  status: "waiting" | "accepted" | "declined";
  answeredBy?: string;
  answeredAt?: string;
  /** Accepted: the words before and after. The original stays visible, marked Corrected. */
  before?: string;
  after?: string;
  /** Declined: why, shown to Elder. */
  reason?: string;
  /** Declined: Elder's own statement, kept with the record. */
  statement?: { text: string; by: string; at: string };
  demo?: boolean;
}

/* Sprint 61: Care Words, Item Links & Private Notes ---------------------------------------------------------------- */

/** CC-567: a note only its author can see. CC-568: `sharedAt` is the last time a copy went to the family chat. */
export interface PrivateNote {
  id: string;
  /** The author, and the only person who can open, change or delete it. */
  by: string;
  text: string;
  at: string;
  updatedAt?: string;
  sharedAt?: string;
}

/* Sprint 62: Front Door, Reminders, Spanish & Printed Hand-off ----------------------------------------------------- */

/** CC-577: "Not now" (never asked again for that item) or "Yes" (a reminder was set). */
export type ReminderAnswer = "declined" | "set";
export type ReminderItemKind = "med" | "help" | "visit";

/** CC-577: one reminder, set with the person's usual alert style and quiet hours at the time they said yes. */
export interface ItemReminder {
  id: string;
  kind: ReminderItemKind;
  itemId: string;
  /** Who it's for, and who set it (always the same person). */
  by: string;
  /** The alert style it uses (Calm, Balanced or Every update). */
  style: AlertLevel;
  /** Quiet hours it follows, copied from the settings when it was set. */
  quiet: { on: boolean; start: string; end: string };
  at: string;
}

/* Sprint 65: Morning Card, Food & Moving Notes, Sitter Link ------------------------------------------------------- */

export type FoodKind = "allergy" | "texture" | "like" | "dislike";
/** CC-587: one food note on What matters to me. Private to Elder (and whoever wrote it) until she picks who sees it. */
export interface FoodNote {
  id: string;
  kind: FoodKind;
  /** Up to 60 characters, in her words. */
  text: string;
  by: string;
  at: string;
  sharedWith: string[];
  /** AC4: Guardian changed it since Elder last looked; `before` is what it said. */
  changedBy?: string;
  changedAt?: string;
  before?: string;
  demo?: boolean;
}

export type MoveKey = "standing" | "walking" | "steps" | "car";
/** CC-597: how Elder likes to be helped to stand, walk, use steps or get in a car. Not care instructions. */
export interface MoveNote {
  key: MoveKey;
  text: string;
  by: string;
  at: string;
  sharedWith: string[];
  /** Guardian's words wait here until Elder says they look right; helpers never see them before that. */
  draft?: { text: string; by: string; at: string };
  demo?: boolean;
}

export type RestLevel = "rested" | "okay" | "worn";
/** CC-593: one member's own rest check. */
export interface RestCheck {
  by: string;
  on: boolean;
  /** The day it asks, 0 Sunday to 6 Saturday, in their time zone. */
  day: number;
  /** The latest 8 weeks, oldest first. No level: skipped that week. */
  answers: { date: string; level?: RestLevel }[];
}

/** CC-604, CC-605: a read-only week for a sitter, with no account. The code is in the link and nowhere else. */
export interface SitterLink {
  id: string;
  code: string;
  days: number;
  askedBy: string;
  askedAt: string;
  status: "asked" | "active" | "declined" | "ended";
  agreedAt?: string;
  /** The moment it stops working. */
  endsAt?: string;
  endedAt?: string;
  endedBy?: string;
  /** Only Elder turns these on. Off unless she does. */
  meds: boolean;
  notes: boolean;
  /** When it was opened, oldest first (the latest 50). */
  opens: string[];
}

export type ViewArea = "medicines" | "notes" | "contacts";
/** CC-607: Elder asked Guardian about one line of Who looked this week. */
export interface ViewAsk {
  id: string;
  memberId: string;
  day: string;
  area: ViewArea;
  at: string;
}
