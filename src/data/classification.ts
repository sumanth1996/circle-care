// Data classification (CC-9). Every field of the demo state (src/data/types.ts)
// and every column of the Postgres schema (server/migrations) is tagged here.
// A unit test (src/__tests__/classification.test.ts) reads both sources and
// fails, naming the field, when one is added without a tag here. The data
// inventory (docs/compliance/09-data-inventory.md) is written from this file.

import type { Resource } from "./policy";

/**
 * PHI: health information about Elder, or something that reveals it.
 * PII: identifies a person but says nothing about health on its own.
 * Sensitive: financial or identity data (SSNs, bank and card details, credentials).
 * Operational: ids, timestamps, settings and flags needed to run the service.
 *
 * Two rules keep the tags consistent (the test checks both):
 * - In a record that holds PHI, who did it (a member id) and when are PHI too,
 *   because together they say who cared for Elder, and when. Each nested
 *   object counts as its own record, and a link to another record doesn't make
 *   it one (Chat's read times are Operational though its messages are PHI).
 *   This rule doesn't by itself make an id, status or flag PHI.
 * - Demo ids are readable ("med-lisinopril", "t-bath", "ap-metformin", "s-caregiver",
 *   "appt-auto-med-lisinopril-…", "b-" + count time), so those ids, and keys
 *   built from them, are PHI. Production should use opaque ids.
 */
export type DataClass = "PHI" | "PII" | "Sensitive" | "Operational";

export const CLASS_LABEL: Record<DataClass, string> = {
  PHI: "PHI",
  PII: "PII",
  Sensitive: "Sensitive financial or identity",
  Operational: "Operational",
};

export interface EntityClassification {
  /** The permission-matrix resource that guards it (see src/data/policy.ts). */
  resource: Resource | Resource[] | null;
  /** Field name to class. Fields of inline objects use dots ("pill.color"). */
  fields: Record<string, DataClass>;
}

const P = "PHI", I = "PII", S = "Sensitive", O = "Operational";

/** Demo state, one entry per interface (or object type) in src/data/types.ts. */
export const STATE_CLASSIFICATION: Record<string, EntityClassification> = {
  State: {
    resource: null,
    fields: {
      version: O, persona: O, signedIn: O, clockOffsetMin: O, lastRunAt: O, elderId: O, filesToDelete: O, demoScenario: O, careCheckStart: O, callCheckNoteAt: O,
      // Sprint 41, CC-149: who a caregiver's "Ask the circle" goes to (member ids Guardian picks).
      askCircleTo: O,
      // Sprint 47, CC-380: when this demo copy was made, for the nightly reset.
      seededAt: O,
      // Sprint 48, CC-424: the quick replies Guardian sets. Short fixed words, checked for health details before saving.
      quickReplies: O,
      // Sprint 48, CC-417, CC-418: each member's catch-up times (see CatchUpMark).
      catchUp: O,
      // Sprint 49, CC-388: one hash per member's calendar feed link (see CalendarFeed). CC-445: when each member's last
      // summary went out.
      calendarFeeds: O, digestSent: O,
      // Sprint 55, CC-450: the weekdays Elder keeps quiet. Numbers 0 to 6, no reason.
      quietWeekdays: O,
      "health.heightCm": P, "health.birthYear": I, "health.device": O,
      "health.overrides.at": P, "health.overrides.hr": P, "health.overrides.spo2": P, "health.overrides.addedAt": P,
    },
  },
  Member: {
    resource: "circle",
    fields: {
      id: O, name: I, short: I, role: I, relation: I, phone: I, color: O, photo: I,
      status: O, verification: I, expiresOn: O, favorite: O, invitedAt: O, demo: O,
      // Sprint 45, CC-223: gets Circle Care only by text.
      textOnly: O,
      // Sprint 49, CC-441: the time zone a member picked. CC-445: how often they get non-urgent updates.
      timeZone: I, updatesCadence: O,
      // Sprint 51, CC-497, CC-498: the member's own motion and glow pick, and whether they saw the one-time note.
      motion: O, motionNoteSeen: O,
      // Sprint 53, CC-511: what they like to be called and how to say it. CC-435, CC-470, CC-464: their own settings.
      preferredName: I, soundsLike: I, shortcutsOff: O, lastSeenSprint: O, hideDayClock: O,
      // Sprint 54, CC-415: whether the welcome guide still waits for them, and when they finished it.
      guideDue: O, guideDoneAt: O,
      // Sprint 58, CC-548: left out of "whose turn" suggestions.
      noSuggest: O,
      // Sprint 55, CC-533: their own choice to get a note before a date to remember.
      datesNote: O,
      // Sprint 62, CC-578: their own "Ask about reminders" switch.
      askReminders: O,
      // Sprint 65, CC-591: the day they hid the morning card.
      morningHiddenOn: O,
    },
  },
  // Sprint 53, CC-530, CC-531: a notice on the announcements board. House rules and plans, never health information.
  Announcement: { resource: "announcements", fields: { id: O, title: I, body: I, by: I, at: O, editedAt: O, pinnedAt: O, archivedAt: O, demo: O } },
  // Sprint 53, CC-519, CC-520: Elder's weekly goal. The words could mention her health, so PHI; cheers are who and when.
  WeeklyGoal: { resource: "weeklyGoal", fields: { id: O, week: P, text: P, at: P, hidden: O, outcome: P, outcomeAt: P } },
  GoalCheer: { resource: "weeklyGoal", fields: { by: I, at: O } },
  // Sprint 54, CC-413, CC-414: a practical note about Elder's home, by room. Never codes; who wrote it is PII.
  HouseNote: { resource: "houseNotes", fields: { id: O, room: O, text: I, audience: O, by: I, at: O, editedAt: O, demo: O } },
  // Sprint 54, CC-416: Guardian's welcome words for new members.
  WelcomeNote: { resource: "welcomeGuide", fields: { text: I, by: I, at: O } },
  // Sprint 54, CC-393, CC-394: Elder's choice per binder section. The choice says nothing about her health.
  BinderSection: { resource: "binder", fields: { key: O, askedBy: I, askedAt: O, choice: O, choiceAt: O } },
  // Sprint 54, CC-371: Elder's life story. The words could mention her health, so PHI, like the weekly goal.
  LifeSection: { resource: "lifeStory", fields: { id: O, title: P, text: P, by: P, at: P, approvedAt: P, sharedWith: P, demo: O } },
  // Sprint 54, CC-409, CC-410: when Guardian last confirmed a key list. Dates only.
  KeyReview: { resource: "keyReview", fields: { key: O, checkedAt: O, checkedBy: I, snoozedUntil: O } },
  // Sprint 54, CC-366: a check-in pattern was asked about at a visit. Which item was noticed is about Elder, so PHI.
  TrendAsk: { resource: "visitCheckins", fields: { item: P, askedAt: P, askedBy: P, apptId: O } },
  // Sprint 55, CC-369, CC-370: a wish or a "Please don't" note. "Please don't bring sweets" can hint at her health, so
  // the words are PHI, and so are who and when. No price, shop link or payment field.
  WishItem: {
    resource: "wishList",
    fields: { id: O, kind: O, text: P, by: P, at: P, claimedBy: P, claimedAt: P, suggested: O, acceptedAt: P, declinedAt: P, removedAt: P, demo: O },
  },
  // Sprint 55, CC-397: Elder's own words on the year recap. They could mention her health, so PHI.
  YearNote: { resource: "yearRecap", fields: { text: P, by: P, at: P } },
  // Sprint 55, CC-487, CC-488: a stock photo and a short caption. Hidden and kept are Elder's own flags.
  DayPhoto: { resource: "dayPhotos", fields: { id: O, photo: O, caption: I, day: O, by: I, at: O, hiddenAt: O, keptAt: O, demo: O } },
  // Sprint 55, CC-532: a name with a day and month. No year is ever kept.
  RememberDate: { resource: "datesToRemember", fields: { id: O, name: I, day: O, month: O, kind: O, by: I, at: O, demo: O } },
  // Sprint 55, CC-522, CC-523: the days Elder said Not today, and who got the one calm note. Never a reason.
  HeldDay: { resource: "notToday", fields: { id: O, date: O, at: O, undoneAt: O, noted: I } },
  // Sprint 55, CC-472: a visitor's short message on their visit, like "Bringing the photo album".
  VisitMessage: { resource: "visitMessages", fields: { id: O, visitId: O, text: I, by: I, at: O, hiddenAt: O } },
  // Sprint 57, CC-505, CC-506: an everyday aid such as hearing aids or a cane says something about Elder's health, so the
  // name, where it's kept, the note and the reminder are PHI.
  DailyAid: {
    resource: "dailyAids",
    fields: { id: O, name: P, where: P, note: P, by: P, at: P, hidden: O, remindEvery: P, remindTo: P, nextOn: P, demo: O },
  },
  // Sprint 57, CC-528, CC-529: where a paper is kept. A will or power of attorney is a legal matter and the place is
  // about her home, so PII; no document, scan or number is ever kept.
  PaperPlace: { resource: "papers", fields: { id: O, kind: I, where: I, audience: O, elderSet: O, by: I, at: O, demo: O } },
  // Sprint 57, CC-526: a past evening recap. Doses, tasks and Elder's wellbeing are PHI.
  RecapDay: {
    resource: "recapHistory",
    fields: {
      date: P, headline: P, "doses.taken": P, "doses.total": P, "tasks.done": P, "tasks.total": P, visits: P, checkin: P,
      "log.feeling": P, "log.water": P, "log.meals": P, demo: O,
    },
  },
  // Sprint 58, CC-537, CC-538: who is on call one evening, and an offer to swap it. Who is with Elder when, so PII like a
  // visit plan; role names only on screen, never a health detail.
  OnCallNight: { resource: "onCall", fields: { id: O, date: O, memberId: I, by: I, at: O } },
  OnCallOffer: { resource: "onCall", fields: { by: I, at: O, takenBy: I, takenAt: O, lapsedAt: O, withdrawnAt: O } },
  // Sprint 58, CC-539: a member's own test alert: when, how it showed and whether they saw it. Nothing about Elder.
  TestAlert: { resource: "circle", fields: { at: O, via: O, seenAt: O } },
  // Sprint 58, CC-549: a month's counts by role. No names, notes or health details.
  MonthRecap: { resource: "monthRecap", fields: { month: O, at: O, demo: O } },
  MonthRoleCount: { resource: "monthRecap", fields: { role: O, visits: O, tasks: O, posts: O } },
  // Sprint 59, CC-546: a friendly hello from Guardian to a quiet member: who and when only, never why or any activity.
  FriendlyHello: { resource: "hellos", fields: { id: O, to: I, by: I, at: O } },
  // Sprint 59, CC-351: Elder's ask for a correction. What she says is wrong, the words before and after and the reason
  // are about her care, so PHI, and so are who and when. The item id can name a medicine ("med-lisinopril").
  CorrectionRequest: {
    resource: "corrections",
    fields: {
      id: O, kind: O, itemId: P, field: O, what: P, by: P, withElder: O, at: P, to: P, status: O, answeredBy: P, answeredAt: P,
      before: P, after: P, reason: P, "statement.text": P, "statement.by": P, "statement.at": P, demo: O,
    },
  },
  // Sprint 61, CC-567, CC-568: a member's own private note. The words can be about Elder's care, so PHI, like a care
  // note's; who wrote it and when go with it. Only the author reads it.
  // Sprint 65, CC-587, CC-597: Elder's food notes (an allergy is health information) and how she likes to be helped to move.
  FoodNote: { resource: "aboutMe", fields: { id: O, kind: P, text: P, by: P, at: P, sharedWith: P, changedBy: P, changedAt: P, before: P, demo: O } },
  MoveNote: { resource: "aboutMe", fields: { key: P, text: P, by: P, at: P, sharedWith: P, "draft.text": P, "draft.by": P, "draft.at": P, demo: O } },
  // Sprint 65, CC-593: about the member, not Elder. How rested they feel is theirs alone.
  RestCheck: { resource: "restCheck", fields: { by: P, on: P, day: P, "answers.date": P, "answers.level": P } },
  // Sprint 65, CC-604, CC-605: a sitter's read-only week. The code opens it, so it's a credential.
  SitterLink: { resource: "sitterLinks", fields: { id: O, code: S, days: O, askedBy: I, askedAt: O, status: O, agreedAt: O, endsAt: O, endedAt: O, endedBy: I, meds: O, notes: O, opens: O } },
  // Sprint 65, CC-607: a view of her health pages Elder asked about: who, which day and which part.
  ViewAsk: { resource: "viewAsks", fields: { id: O, memberId: P, day: P, area: P, at: P } },
  PrivateNote: { resource: "privateNotes", fields: { id: O, by: P, text: P, at: P, updatedAt: P, sharedAt: P } },
  // Sprint 62, CC-577: a reminder someone set on a medicine, Help board task or visit they added. The item id can be a
  // readable medicine id ("med-lisinopril"), so PHI, with who and when; the alert style and quiet hours are settings.
  ItemReminder: { resource: "itemReminders", fields: { id: O, kind: O, itemId: P, by: P, style: O, "quiet.on": O, "quiet.start": O, "quiet.end": O, at: P } },
  // Sprint 51, CC-499: how and when a member likes to be reached. Their own choice, about them, never a new number.
  ReachPref: { resource: "circle", fields: { way: I, from: I, until: I, at: O } },
  Medication: {
    resource: "meds",
    fields: {
      id: P, name: P, strength: P, dose: P, times: P, instructions: P, prescriber: P, purpose: P,
      critical: P, paused: P, "pill.color": P, "pill.shape": P,
      "history.at": P, "history.by": P, "history.change": P,
      "stopped.at": P, "stopped.by": P, "stopped.reason": P, "stopped.demo": O,
      // CC-241: an as-needed medicine's label limits and who copied them.
      "prn.minHours": P, "prn.max24h": P, "prn.by": P, "prn.at": P, "prn.demo": O,
      // Sprint 45, CC-215: changed when the hospital medicine list was confirmed, by whom and when.
      "afterHospital.at": P, "afterHospital.by": P, "afterHospital.change": P,
      // Sprint 62, CC-577: whether the person who added it answered "Want a reminder for this?" (Not now or Yes).
      reminderAsk: O,
      // Sprint 65, CC-596: why two entries share a name, with who and when.
      "sameName.reason": P, "sameName.by": P, "sameName.at": P,
    },
  },
  // CC-242: one dose of an as-needed medicine, with any label warning. Who gave Elder a medicine, and when.
  PrnDose: {
    resource: "doses",
    fields: { id: O, medId: P, by: P, at: P, warnings: P, askedBy: P, askedAt: P, demo: O },
  },
  MedSupply: {
    resource: "supply",
    fields: { count: P, countedAt: P, perDose: P, bottleId: P, requestedAt: P, requestedBy: P, pharmacy: P },
  },
  DoseLog: {
    resource: "doses",
    fields: {
      id: O, medId: P, date: P, time: P, status: P, by: P, at: P, verified: P, reason: P,
      correctedAt: P, correctedBy: P, demo: O,
    },
  },
  // CC-243, CC-244: every mark, blocked double mark, undo and correction of a dose. Who and when someone
  // gave Elder a medicine, so PHI like the dose record itself.
  DoseEvent: {
    resource: "doses",
    fields: {
      id: O, medId: P, date: P, time: P, kind: P, doseId: O, status: P, from: P, firstBy: P, by: P, at: P,
      markedAt: P, reason: P, demo: O,
    },
  },
  CareTask: {
    resource: "tasks",
    fields: { id: P, title: P, icon: P, time: P, recurrence: P, assignee: P, date: P, apptId: P, callId: P, decisionId: P, backupLineId: P, powerItemId: P, createdAt: P },
  },
  // CC-283: who asked to be shown how to do one of Elder's care tasks says who cares for her, and how.
  TrainingFlag: {
    resource: "tasks",
    fields: { by: P, at: P },
  },
  // CC-284: who was shown how to do a care task, and when.
  ShownHow: {
    resource: "tasks",
    fields: { personId: P, date: P, by: P, at: P, updatedAt: P },
  },
  // CC-282: the steps the care team showed are health information, and the link can name a treatment.
  HowTo: {
    resource: "tasks",
    fields: { text: P, link: P, by: P, at: P, updatedAt: P },
  },
  TaskLog: {
    resource: "tasks",
    // Sprint 51, CC-451: the batch a task was marked done in, so Undo takes back exactly that batch.
    fields: { taskId: P, date: P, by: P, at: P, note: P, batch: O },
  },
  Shift: {
    resource: "schedule",
    fields: { id: P, caregiverId: P, days: P, start: P, end: P, accepted: O },
  },
  // CC-264 – CC-269: the repeating rota. Like Shift, when and who comes says Elder gets home care, so the
  // pattern, its shifts and their tasks are health data. Ids are random, so they are operational.
  Rota: {
    resource: "schedule",
    fields: {},
  },
  RotaPattern: {
    resource: "schedule",
    fields: {
      id: O, rule: P, days: P, on: P, off: P, anchor: P, from: P, until: P, start: P, end: P, type: P,
      caregiverId: P, by: P, at: P, endedAt: P, demo: O,
    },
  },
  RotaShift: {
    resource: "schedule",
    fields: {
      id: O, patternId: O, date: P, start: P, end: P, type: P, caregiverId: P, changed: O, changedBy: P, changedAt: P,
      unavailableBy: P, askedTo: P, askedAt: P, helpId: O, demo: O,
    },
  },
  ShiftTask: {
    resource: "schedule",
    fields: { id: O, shiftId: O, title: P, itemId: O, medicines: P, doneBy: P, doneAt: P, movedFrom: P },
  },
  TemplateItem: {
    resource: "schedule",
    fields: { id: O, type: P, title: P, medicines: P },
  },
  // CC-267: a day a caregiver can't work. About the caregiver, not Elder; the reason is shown only to them.
  Unavailable: {
    resource: "schedule",
    fields: { id: O, by: I, date: I, reason: I, at: O },
  },
  Visit: {
    resource: "schedule",
    fields: { id: O, shiftId: P, caregiverId: P, date: P, checkIn: P, checkOut: P, manualReason: P },
  },
  Handoff: {
    resource: "handoffs",
    fields: {
      id: O, visitId: O, by: P, at: P, mood: P, meals: P, concerns: P, notes: P, summary: P,
      acknowledgedBy: P, acknowledgedAt: P, skippedReason: P,
    },
  },
  SosEvent: {
    resource: "sos",
    fields: { id: O, startedAt: P, status: P, step: O, responderId: P, acknowledgedAt: P, resolvedAt: P, outcome: P, via: O },
  },
  Checkin: {
    resource: "history",
    // CC-286: "call" for a check-in by phone. Says only how she checked in.
    fields: { date: P, at: P, mood: P, via: O },
  },
  // CC-285: the daily check-in call's setup. The number is personal data (a dummy number in the POC); the rest only
  // says a call is set up and who turned it on or off.
  CheckinCall: {
    resource: "checkinCall",
    fields: {
      number: I, time: O, setBy: O, setAt: O, on: O, consentAt: O, consentBy: O, declinedAt: O,
      offAt: O, offBy: O, offHow: O, failNext: O,
    },
  },
  // CC-286, CC-287: each call, and whether Elder answered and checked in: health information, with who and when.
  CallAttempt: {
    resource: "checkinCall",
    fields: { id: O, date: P, attempt: O, at: P, demo: O, answeredAt: P, outcome: P, endedAt: P },
  },
  DailyLog: {
    resource: "wellbeing",
    fields: { date: P, feeling: P, feelingAt: P, water: P, meals: P, updatedAt: P, private: O },
  },
  ChatMessage: {
    resource: "chat",
    fields: {
      id: O, by: P, at: P, text: P, via: O, editedAt: P, removedAt: P, removedBy: P, pinnedAt: P, pinnedBy: P, demo: O,
      // Sprint 48: the care task a quick reply came from (CC-423), who was @mentioned and has read it (CC-421, CC-422),
      // and an important update's Got it confirmations and reminders (CC-425, CC-426). Who and when, so PHI like the rest.
      taskId: P, quick: O, mentions: P, mentionReadBy: P, important: O, "confirms.by": P, "confirms.at": P, remindedTo: P,
    },
  },
  ScheduledMessage: {
    resource: "chat",
    fields: { id: O, by: P, text: P, sendAt: P, createdAt: P, demo: O },
  },
  Chat: {
    resource: "chat",
    fields: { pros: O, readAt: O, joinedAt: O, mutedUntil: O },
  },
  Approval: {
    resource: "approvals",
    fields: {
      id: P, kind: O, title: P, detail: P, requestedBy: P, at: P, status: O, decidedAt: P,
      note: P, payload: P, elderSeen: O, elderQuestion: P,
    },
  },
  CareNote: {
    resource: ["notes", "notes.private"],
    fields: { id: O, by: P, at: P, text: P, visibility: O },
  },
  CareDoc: {
    resource: ["docs", "docs.legal"],
    fields: { id: O, name: P, kind: P, by: P, at: P, size: O, status: O, rejectReason: P, fileId: O, mime: O },
  },
  AuditEvent: {
    resource: "audit",
    fields: { id: O, at: P, actorId: P, action: O, resource: P, prev: O, hash: O },
  },
  Alert: {
    resource: null,
    fields: {
      id: O, key: P, at: P, to: O, title: O, detail: P, severity: O, read: O, link: O,
      urgent: O, held: O, items: P, awayId: O, coverLink: O, movedToGuardian: P, breakId: O, planBId: O,
      // Sprint 49, CC-109: which appointment an alert is about, so a private one stays hidden. CC-445: who it waits for.
      apptId: P, digest: O,
      // Sprint 65, CC-590: a timed reminder shown without a banner.
      silent: O,
    },
  },
  // CC-206: how a missed dose was settled (who marked it, when, and why), shown on the earlier alert.
  AlertResolution: {
    resource: null,
    fields: { at: P, by: P, outcome: P, reason: P },
  },
  // CC-207: one dose's reminders today. The key names the medicine, so the record is PHI.
  DoseReminder: {
    resource: "doses",
    fields: { date: P, key: P, limit: O, sent: P, nextAt: P, snoozed: P },
  },
  // CC-209, CC-210: a help request. What, when and the note describe Elder's care needs, and an
  // appointment link points at her health record, so the request is PHI. Lock screens show none of it.
  HelpRequest: {
    resource: "help",
    fields: {
      id: O, kind: P, note: P, date: P, time: P, appointmentId: P, audience: P, by: P, at: P, status: O,
      claimedBy: P, claimedAt: P, doneBy: P, closedAt: P, rev: O, remindedUnclaimed: O, askedDone: O, notYet: O,
      anyTime: O, planItemId: P, title: P, breakWeekId: O, until: P,
      // CC-323: the care supply a pick-up request was made from (an opaque id).
      supplyId: O,
      // Sprint 58, CC-547: whose turn Guardian picked. CC-543: the visit it was added to (an opaque key).
      turnOf: P, withVisit: O,
      // Sprint 41, CC-149: the care task ("t-bath", a readable id) or the rota shift (an opaque id) a caregiver asked
      // the circle to cover.
      taskId: P, shiftId: O, holidayId: O,
      // Sprint 60, CC-557, CC-561: a visit request's own times, set by the person who took it. When someone is with
      // Elder, so PHI like the request's own date and time.
      "late.until": P, "late.was": P, "late.by": P, "late.at": P, "stay.min": P, "stay.by": P, "stay.at": P, arrivedAt: P, leftAt: P,
      // Sprint 62, CC-577: whether the person who posted it answered "Want a reminder for this?".
      reminderAsk: O,
      // Sprint 60, CC-559, CC-560: who or what the task waits on is free text ("Pharmacy"), so it can say what care
      // Elder gets. Who set it and when go with it.
      "waiting.on": P, "waiting.by": P, "waiting.at": P, "waiting.checkBack": P, "waiting.askedAt": P,
    },
  },
  HelpChange: {
    resource: "help",
    fields: { at: P, by: P, change: P },
  },
  // CC-322: care supplies, like pads or gloves, say what care Elder needs: health information, with who and when.
  // Names never go in an alert, a help request's title or the audit log.
  CareSupply: {
    resource: "careSupplies",
    fields: {
      id: O, name: P, by: P, at: P, low: P, lowBy: P, lowAt: P, restockedBy: P, restockedAt: P, helpId: O, removedAt: P,
    },
  },
  // CC-323, CC-324: what a care supply cost, and in which month, tied to the item: health information.
  SupplyCost: {
    resource: "careSupplies.cost",
    fields: { id: O, supplyId: O, helpId: O, cents: P, month: P, by: P, at: P },
  },
  // CC-213, CC-214: the Coming Home plan says Elder left hospital on a given day, so all of it is PHI,
  // though it never says why she was there.
  ComingHome: {
    resource: "plan",
    fields: { id: O, date: P, by: P, at: P, followUpDays: P, remindedUnassigned: O, followUpReminded: P, archived: O },
  },
  PlanItem: {
    resource: "plan",
    fields: { id: O, kind: P, title: P, assignee: P, helpId: O },
  },
  // CC-218: what the doctor said and the next steps are about Elder's health.
  VisitNotes: {
    resource: "visitNotes",
    fields: { answers: P, summary: P, by: P, at: P, updatedBy: P, updatedAt: P },
  },
  NextStep: {
    resource: "visitNotes",
    fields: { id: P, text: P, owner: P, date: P, taskId: P, by: P, at: P },
  },
  // CC-226: which insurer, pharmacy or agency Elder deals with, and what they agreed, says something about her care.
  CallEntry: {
    resource: ["calls", "calls.admin", "calls.ref"],
    fields: { id: O, org: P, date: P, contact: P, outcome: P, ref: P, by: P, at: P, updatedBy: P, updatedAt: P },
  },
  CallStep: {
    resource: "calls",
    fields: { text: P, owner: P, date: P, taskId: P },
  },
  // CC-219: Elder's routines, food and how she likes to be helped can describe her health and needs.
  AboutMe: {
    resource: "aboutMe",
    fields: { guardianCanEdit: O, elderSeenAt: O },
  },
  AboutSection: {
    resource: "aboutMe",
    fields: { key: O, text: P, by: P, at: P, sharedWith: O, changedBy: P, changedAt: P, before: P },
  },
  // CC-229: Guardian's away dates and who covers. About Guardian and Family member, not Elder's health; the counts in the
  // summary are just numbers. Personal, because it says when Guardian's home is empty.
  Away: {
    resource: "away",
    fields: {
      id: O, start: I, end: I, backupId: I, status: O, by: I, at: O, updatedAt: O, answeredAt: O, pickReminded: O,
      elderAsked: O, startedAt: O, endedAt: O, endedEarly: O, summarySeenAt: O,
      "summaryFor.alerts": O, "summaryFor.tasksDone": O, "summaryFor.sos": O, "summaryFor.open": O,
    },
  },
  // CC-279: Guardian's weekly break. Like Away, when Guardian is off is personal, not health. The optional note goes on the
  // help request, whose note is PHI, so it is PHI here too, and with it who wrote it and when.
  WeeklyBreak: {
    resource: "away",
    fields: { id: O, day: I, start: I, end: I, askIds: I, note: P, by: P, at: P, updatedAt: P, endedAt: P },
  },
  // CC-279 – CC-281: one week's break and who covered it. The summary is just counts.
  BreakWeek: {
    resource: "away",
    fields: {
      id: O, breakId: O, slot: I, date: I, start: I, end: I, helpId: O, status: O, nudged: O, kept: O, moved: O,
      startedAt: O, endedAt: O, coverId: I, summarySeenAt: O,
      "summary.alerts": O, "summary.tasksDone": O, "summary.sos": O, "summary.open": O,
    },
  },
  // CC-300: Guardian's Plan B. Like Away, who covers for Guardian is about Guardian and Family member, not Elder's health: personal,
  // because it says who stands in for her. The yes times are just times.
  PlanB: {
    resource: "away",
    fields: {
      id: O, backupId: I, by: I, at: O, backupYesAt: O, elderYesAt: O, status: O, readyAt: O, endedAt: O, endedBy: I,
    },
  },
  // CC-301, CC-302: one take-over. Which alerts set it off are ids only, and the summary is just counts.
  PlanBRun: {
    resource: "away",
    fields: {
      id: O, planId: O, backupId: I, trigger: O, alertIds: O, askedAt: O, status: O, answeredAt: O, startedAt: O,
      endedAt: O, endedBy: I, failSeenAt: O, keepAskedAt: O, keptAt: O, keptBy: I, summarySeenAt: O,
      "summary.alerts": O, "summary.tasksDone": O, "summary.sos": O, "summary.open": O,
    },
  },
  // CC-297 – CC-299: a family decision is about Elder's life and care (where she lives, her treatment), so the
  // question, Elder's view, each pick, the record and its follow-ups are health information, with who and when.
  FamilyDecision: {
    resource: "decisions",
    fields: {
      id: O, question: P, by: P, at: P, status: O, "elder.answer": P, "elder.at": P, othersToldAt: P,
      "decided.optionId": P, "decided.at": P, "decided.by": P, "decided.why": P, "decided.elderView": P,
      "decided.withoutElder": P, reopenedAt: P,
    },
  },
  DecisionOption: { resource: "decisions", fields: { id: O, text: P } },
  DecisionPick: { resource: "decisions", fields: { by: P, optionId: P, at: P } },
  DecisionFollowUp: { resource: "decisions", fields: { taskId: P, owner: P, date: P, text: P, by: P, at: P } },
  DecisionChange: { resource: "decisions", fields: { at: P, by: P, change: P } },
  // CC-257 – CC-263: a change someone noticed in Elder (eating, sleep, mood, memory) is health information, and so is
  // a "Nothing new" check, with who noticed it and when. Its own resource, so Elder's list decides who reads it.
  ChangeNote: {
    resource: "changes",
    fields: {
      id: O, by: P, at: P, date: P, areas: P, note: P, nothingNew: P, visitId: O, handoffId: O, helpId: O,
      settledAt: P, settledBy: P, settledWhy: P, demo: O,
    },
  },
  // CC-303 – CC-305: a 3-month care check. The check itself is only dates and steps in the flow: no health information.
  // What people answer about how Elder is doing, and the next steps Guardian adds, are health information, with who
  // and when. The counts are worked out when Guardian opens it and never stored.
  CareCheck: {
    resource: "careCheck",
    fields: {
      id: O, due: O, from: O, to: O, remindedAt: O, laterAt: O, againOn: O, remindedAgainAt: O, continuedAt: O, doneAt: O, demo: O,
    },
  },
  CareCheckAnswer: { resource: "careCheck", fields: { by: P, question: O, text: P, at: P } },
  CareCheckStep: {
    resource: "careCheck",
    fields: { id: O, text: P, to: O, owner: P, date: P, taskId: P, decisionId: O, apptId: P, by: P, at: P },
  },
  // CC-303: when Elder paused sharing, kept so the 3-month counts leave those days out. Like dailyLog.sharedSince.
  SharingPause: { resource: "settings", fields: { from: O, to: O } },
  // CC-129: Elder's resting or away days. Personal, not health: no reason is asked or kept, but it says when she
  // may not be home.
  QuietDay: {
    resource: "quietDays",
    fields: { id: O, kind: I, from: I, until: I, by: I, at: O, endedAt: O },
  },
  // CC-138, CC-139: a note to help Elder remember says something about her memory, so the note, its photo and
  // who wrote or read it when are health data.
  MemoryAid: {
    resource: "memoryAids",
    fields: {
      id: O, text: P, photoId: P, kind: O, date: O, time: O, by: P, at: P, updatedAt: P, offAt: P, seenAt: P,
      hiddenOn: O, spokenAt: P,
    },
  },
  // CC-132, CC-133: what Elder shares about a possible scam can hold account or card details, so the note and photo
  // are sensitive. Guardians and Elder only; never the audit log. The photo goes 30 days after it's resolved.
  ScamReport: {
    resource: "scams",
    fields: {
      id: O, kind: I, note: S, photoId: S, by: I, at: I, checked: O, status: O, resolvedBy: I, resolvedAt: O,
      reply: I, elderSeenAt: O, photoRemovedAt: O, callCheckId: O,
    },
  },
  // CC-316: the family safe word. The word itself is only in the device's encrypted file store, never in the state; the
  // salted hash and its word count are classed like an SSN, so they never leave the device or reach an export screen.
  // Who Elder picked says who she trusts, so it's personal.
  SafeWord: {
    resource: "safeWord",
    fields: { fileId: S, salt: S, hash: S, words: S, people: I, setAt: O, changedAt: O },
  },
  SafeWordSuggestion: {
    resource: "safeWord",
    fields: { fileId: S, salt: S, hash: S, words: S, by: I, at: O },
  },
  // CC-317, CC-318: "Is this really them?" Who was asked, when and the answer. The call itself is never recorded.
  CallCheck: {
    resource: "callChecks",
    fields: {
      id: O, askedId: I, by: I, at: I, answer: I, answeredBy: I, answeredAt: O, scamId: O, lateAt: O, seenAt: O, spokenAt: O,
    },
  },
  // CC-319: equipment that needs power and medicines that need the fridge say what care Elder needs: health
  // information, with who and when. Names never go in an alert, a recap or the audit log.
  PowerPlan: { resource: "power", fields: { cardProposedBy: P, cardProposedAt: P } },
  PowerItem: { resource: "power", fields: { id: O, name: P, kind: P, by: P, at: P } },
  // CC-321: a backup plan line can name the equipment, so its words and the task it became are health information.
  BackupLine: {
    resource: "power",
    fields: { id: O, kind: O, text: P, owner: P, itemId: P, taskId: P, by: P, at: P },
  },
  // CC-320: Guardian's weather or power check-in and Elder's answer. Says she may need help, not why.
  WeatherCheck: {
    resource: "weatherCheck",
    fields: { id: O, by: I, at: O, answer: I, answeredAt: O, helpId: O, missedAt: O, spokenAt: O, seenAt: O },
  },
  // CC-134: which weekly tips Elder has finished.
  ScamTips: {
    resource: "tips",
    fields: { "done.id": O, "done.at": O, week: O, notNow: O, hiddenOn: O },
  },
  // Sprint 41, CC-135: how many scam examples Elder practiced today. Never which ones or what she answered.
  ScamPractice: {
    resource: "tips",
    fields: { date: O, count: O, toldOn: O },
  },
  // Sprint 41, CC-141: a regular weekly call to Elder. Says who calls her and when, nothing about her health.
  WeeklyCall: {
    resource: "weeklyCalls",
    fields: { id: O, by: I, day: O, time: O, at: O, updatedAt: O, skipped: O, stoppedAt: O, stoppedBy: I, demo: O },
  },
  // Sprint 46, CC-357: who visits Elder and when. Names and times only, never why, so not health information.
  FamilyVisit: {
    resource: "visits",
    fields: {
      id: O, by: I, date: O, start: O, end: O, at: O, updatedAt: O, removedAt: O, removedBy: I, demo: O,
      // Sprint 60, CC-557, CC-561: the visitor's new arrival time, how long they can stay, and when they arrived and
      // left. Times of a family visit, like its start and end: no reason, place or health detail is kept.
      "late.until": O, "late.was": O, "late.by": I, "late.at": O, "stay.min": O, "stay.by": I, "stay.at": O, arrivedAt: O, leftAt: O,
      // Sprint 62, CC-577: whether the person who planned it answered "Want a reminder for this?".
      reminderAsk: O,
    },
  },
  // Sprint 46, CC-358: holidays Guardian marks on the plan, with a short name like "Christmas Day".
  HolidayDay: { resource: "visits", fields: { id: O, date: O, label: O, by: I, at: O, helpId: O, removedAt: O } },
  // Sprint 46, CC-359: a day Elder keeps free of visits. No reason is asked or kept.
  VisitQuietDay: { resource: "visits", fields: { id: O, date: O, at: O, undoneAt: O, noted: O } },
  // Sprint 46, CC-361: a standing job's title is free text ("Book Elder's eye check-up") and can say what care Elder
  // gets, so it's PHI, and so are who made, owns and was asked to own it, and when.
  StandingJob: {
    resource: "standingJobs",
    fields: { id: O, title: P, repeat: O, ownerId: P, adoptAskedTo: P, by: P, at: P, endedAt: P, demo: O },
  },
  JobRound: {
    resource: "standingJobs",
    fields: { due: O, doneAt: O, doneBy: I, coverAskedAt: O, coverAskedTo: I, coverBy: I, nudged: O },
  },
  // Sprint 47, CC-386, CC-387: a thank-you note is free text from Elder or Guardian, so it is PHI to be safe (it goes
  // through the health-detail check first), with who and when. Only its helper reads it.
  ThanksNote: {
    resource: "thanks",
    fields: { id: O, kind: O, ref: P, from: P, to: P, note: P, at: P, seenAt: P, demo: O },
  },
  // Sprint 47, CC-364, CC-365: what a visitor noticed about meals, medicines, mail, upkeep and mood is about Elder's
  // health and wellbeing, with who wrote it and when, and who Elder shared it with.
  VisitCheckin: {
    resource: "visitCheckins",
    fields: {
      id: O, visitId: O, by: P, at: P, elderSeenAt: P, decision: P, decidedAt: P, sharedWith: P, defaultedAt: P, demo: O,
      items: P,
      // Each view is its own record: only who opened it and when.
      "views.by": I, "views.at": O,
    },
  },
  CheckinItem: { resource: "visitCheckins", fields: { status: P, note: P } },
  // Sprint 47, CC-391: what someone can help with and when they're free. Fixed lists only, nothing about Elder.
  HelpProfile: { resource: "helpProfile", fields: { member: I, skills: O, free: O, at: O } },
  // Sprint 47, CC-367: minutes a member spent on coordination. Points at a care task or call (whose ids can be
  // readable), so the source is PHI and so are who and when. Never pay or money.
  CoordEntry: {
    resource: "coordTime",
    fields: { id: O, by: P, minutes: O, kind: O, "source.kind": O, "source.id": P, at: P },
  },
  // Sprint 47, CC-352: a copy of Elder's information that left Circle Care. What kind, who for, who and when. Never the
  // content, so not PHI.
  Disclosure: { resource: "disclosures", fields: { id: O, at: O, kind: O, recipient: O, by: I, reason: O, demo: O } },
  // Sprint 47, CC-379: when Elder put off or turned on two-step sign-in in the demo.
  TwoStepOffer: { resource: "settings", fields: { dismissedAt: O, onAt: O } },
  // Sprint 47, CC-107: the pharmacy a medicine comes from says where Elder gets that medicine, so it is PHI with who and when.
  PharmacyLink: { resource: "meds", fields: { id: P, name: P, address: P, phone: P, by: P, at: P } },
  // Sprint 50, CC-459: what a pill looks like, for recognition only. Tied to a medicine, so PHI like the medicine.
  PillLook: { resource: "meds", fields: { colour: P, shape: P, marking: P, by: P, at: P } },
  // Sprint 50, CC-457, CC-458: Elder asked someone to call her back. Who and when, nothing about why or her health.
  CallRequest: { resource: "circle", fields: { id: O, to: I, at: I, closedAt: I, closedBy: I, movedTo: I, demo: O } },
  // Sprint 50, CC-461, CC-462: whether a visit needs a ride and who drives. Goes with the visit, so PHI like it.
  RideState: { resource: "appointments", fields: { needed: P, by: P, claimedAt: P, noticeAt: P } },
  // Sprint 51, CC-493, CC-494: shared checklists. Steps for a care task say how Elder is cared for, so PHI with who and when.
  ChecklistTemplate: { resource: "tasks", fields: { id: O, name: P, items: P, by: P, at: P, updatedAt: P, deletedAt: P, deletedBy: P } },
  TaskChecklist: { resource: "tasks", fields: { templateId: O, name: P, by: P, at: P } },
  ChecklistItem: { resource: "tasks", fields: { id: O, text: P, doneBy: P, doneAt: P } },
  // Sprint 51, CC-433, CC-477: one change to a note, a care task or a chat message: who, when, and the values before and
  // after. Notes and task names are health information, so all of it is PHI.
  Revision: { resource: ["notes", "tasks", "chat"], fields: { id: O, kind: O, itemId: P, by: P, at: P, fields: P, before: P, after: P } },
  // Sprint 48, CC-417, CC-418: when each member last opened Home and last tapped Caught up. Times only.
  CatchUpMark: { resource: null, fields: { since: O, lastSeenAt: O, caughtUpAt: O } },
  // Sprint 48, CC-158: which care-plan steps Guardian has marked, and a short hash of the plan (never the plan itself).
  CarePlan: { resource: "carePlan", fields: { step: O, marks: O, startedAt: O, by: I, version: O, fingerprint: O } },
  // Sprint 48, CC-159: Elder's answer to her care plan says how she wants to be cared for, so PHI.
  CarePlanReview: { resource: "carePlan", fields: { at: P, by: P, version: O, outcome: P } },
  // Sprint 48, CC-159: the consent ledger entry for Elder agreeing to her care plan.
  ConsentRecord: { resource: "carePlan", fields: { id: O, type: O, planVersion: O, by: P, at: P } },
  // Sprint 48, CC-348: break-glass emergency access. Who opened Elder's card and medicines, when and why: PHI.
  EmergencyGrant: { resource: "emergencyAccess", fields: { id: O, by: P, reason: P, at: P, expiresAt: P, endedAt: P, endedHow: O } },
  // Sprint 49, CC-406, CC-407: the care team contacts book. Names and numbers of the people who help with Elder's care
  // say who treats her, so a doctor's entry is health-adjacent; the book is treated as PHI.
  CareContact: { resource: "contacts", fields: { id: O, name: P, role: P, phone: P, email: P, note: P, visibility: O, by: P, at: P, updatedAt: P, demo: O } },
  // Sprint 49, CC-411, CC-412: a medicine's change history.
  MedChangeRecord: { resource: "medHistory", fields: { id: O, medId: P, kind: P, date: P, from: P, to: P, reason: P, by: P, at: P, demo: O } },
  // Sprint 49, CC-429, CC-430: a deleted task or note, kept 30 days. The item inside keeps its own class (CareTask, CareNote).
  TrashItem: { resource: ["tasks", "notes"], fields: { id: O, kind: O, deletedBy: O, deletedAt: O, purgeOn: O } },
  // Sprint 49, CC-148: a helper's own weekly check-in about themselves. Never shared with anyone else.
  WellbeingCheckin: { resource: "wellbeingCheckin", fields: { id: O, by: O, week: O, sleep: I, stress: I, time: I, support: I, at: O } },
  // Sprint 49, CC-388: only a hash of each feed link is kept.
  CalendarFeed: { resource: "calendarFeed", fields: { tokenHash: S, createdAt: O } },
  // Sprint 49, CC-118: that a doctor-visit report was printed or shared, and the kind of recipient. Never its contents.
  VisitReportRecord: { resource: "visitReport", fields: { id: O, apptId: P, by: P, at: P, recipient: O } },
  // Sprint 45, CC-215: the hospital's medicine list and what was confirmed from it are about Elder's health.
  DischargeList: { resource: "discharge", fields: { by: P, at: P, confirmedBy: P, confirmedAt: P } },
  DischargeMed: { resource: "discharge", fields: { id: O, name: P, strength: P, dose: P, times: P, status: P } },
  DischargeChange: { resource: "discharge", fields: { kind: P, name: P, medId: P } },
  // Sprint 45, CC-216: warning signs from the hospital papers and Elder's Yes or No answers are health information.
  WarningSigns: { resource: "warningSigns", fields: { officeName: P, officePhone: P, by: P, at: P, nudged: P, noticeSeenAt: P } },
  WarningSign: { resource: "warningSigns", fields: { id: O, text: P } },
  SignAnswer: { resource: "warningSigns", fields: { date: P, signId: P, answer: P, at: P } },
  // Sprint 45, CC-220: whether Elder has advance-care papers, where they're kept and her agent. Never the papers.
  AdvanceCare: {
    resource: "advanceCare",
    fields: { hasPapers: P, where: P, agentName: P, agentPhone: P, by: P, at: P, askedAt: P, cardProposedBy: P, cardProposedAt: P, demo: O },
  },
  // Sprint 45, CC-223: a text invite says who joined the circle by text and when. No health information.
  TextInvite: {
    resource: "textMembers",
    fields: { id: O, memberId: I, by: I, at: O, approvedAt: O, declinedAt: O, sentAt: O, joinedAt: O, stoppedAt: O, lapsedAt: O },
  },
  // Sprint 45, CC-223 – CC-225: texts to and from text-only members. They never carry a health detail (each one goes
  // through the health-detail check and is held back if it might), but a reply is free text from the member, so the
  // body is PHI to be safe, with who and when.
  TextMessage: {
    resource: "textMembers",
    fields: { id: O, memberId: P, dir: O, kind: O, body: P, at: P, helpId: O, sosId: O, held: O },
  },
  // CC-217: questions and observations for a visit describe Elder's health.
  VisitQuestion: {
    resource: "questions",
    // CC-283: a training question names a care task ("t-bath") and who asked to be shown how.
    // Sprint 57, CC-527: recapDate links to a past evening recap, which is about Elder's day.
    fields: { id: O, by: P, at: P, text: P, hidden: O, taskId: P, askedBy: P, shared: O, recapDate: P },
  },
  Appointment: {
    resource: "appointments",
    fields: {
      id: P, date: P, time: P, durationMin: P, kind: P, title: P, provider: P, location: P, medIds: P,
      escortId: P, prep: P, notesReminded: O, status: O, autoCancelled: O, createdBy: P,
      // Sprint 49, CC-109: Elder kept this visit to herself.
      elderPrivate: P,
      // Sprint 65, CC-589, CC-590: minutes of driving, and what the one Leave by reminder went out for.
      travelMin: P, leaveBySent: P,
    },
  },
  // Sprint 41, CC-171: a paid caregiver's credential: its name and expiry date, and who entered or renewed it. About the
  // caregiver, not Elder's health, so personal information. Never a document, a number or a result.
  Credential: {
    resource: "careCredentials",
    fields: { id: O, memberId: I, name: I, expiresOn: I, by: I, at: O, renewedBy: I, renewedAt: O },
  },
  // Sprint 41, CC-157: a document's renewal date. Guardian types the name, which can say what care Elder gets
  // ("Medicare card"), so all of it is PHI, with who and when. Never a file, a photo or a document number.
  DocRenewal: {
    resource: "docs.renewals",
    fields: { id: O, name: P, renewOn: P, by: P, at: P, renewedBy: P, renewedAt: P },
  },
  // Sprint 52, CC-437, CC-438: who left the circle or was removed, by whom and when, and the ids of what came back.
  // Never why. Membership alone isn't health information.
  CircleExit: { resource: "circle", fields: { id: O, memberId: I, how: O, by: I, at: I, "items.kind": O, "items.id": O, seenAt: I } },
  // Sprint 52, CC-389: a calendar feed link was made, reset or turned off. Who and when only.
  FeedLogEntry: { resource: "calendarFeed", fields: { id: O, memberId: I, what: O, by: I, at: I } },
  // Sprint 52, CC-439, CC-440: Elder's vaccines are health information, with who wrote them and when.
  VaccineRecord: {
    resource: "vaccines",
    fields: { id: O, name: P, givenOn: P, dueOn: P, place: P, by: P, at: P, updatedAt: P, removedAt: P, removedBy: P, notedAt: P, taskId: P },
  },
  // Sprint 52, CC-443, CC-444: Elder's usual day, in her words. It can say how she's cared for, so PHI.
  UsualDayEntry: { resource: "usualDay", fields: { id: O, time: P, text: P, shared: O, by: P, at: P, updatedAt: P, removedAt: P } },
  // Sprint 52, CC-479, CC-517: how much Elder ate and how she slept are health information.
  MealEntry: { resource: "mealsSleep", fields: { id: O, date: P, meal: P, amount: P, cups: P, by: P, at: P } },
  SleepEntry: { resource: "mealsSleep", fields: { id: O, date: P, quality: P, naps: P, by: P, at: P } },
  // Sprint 52, CC-483: a medicine change waiting for a second check: the medicine, dose and times are PHI.
  PendingMedChange: {
    resource: "meds",
    fields: { id: O, medId: P, dose: P, times: P, beforeDose: P, beforeTimes: P, by: P, at: P, status: O, checkedBy: P, checkedAt: P, remindedAt: P },
  },
  // Sprint 52, CC-491, CC-492: a voice note can say anything about Elder's care, so PHI with who and when. The sound
  // itself never enters the state: it's kept encrypted on the device (secureStorage putFile).
  VoiceNote: {
    resource: "voiceNotes",
    fields: { id: O, kind: O, to: P, seconds: O, text: P, replyTo: O, by: P, at: P, listenedBy: P, deletedAt: P, deletedBy: P },
  },
  // Sprint 52, CC-496: asking to print Elder's medicine chart, and her answer.
  MedChartAsk: { resource: "medChart", fields: { id: O, week: P, by: P, at: P, answer: P, answeredAt: P } },
  // Sprint 52, CC-501, CC-502: a hospital stay is health information.
  HospitalStay: {
    resource: "hospitalStay",
    fields: { id: O, startedOn: P, ward: P, reason: P, visiting: P, by: P, at: P, endedAt: P, endedBy: P },
  },
  // Sprint 52, CC-503, CC-504: a fall is health information.
  FallRecord: {
    resource: "falls",
    fields: { id: O, date: P, time: P, place: P, told: P, by: P, at: P, removedAt: P, removedBy: P, askedAt: P },
  },
  // Sprint 52, CC-507, CC-508: who holds a spare key to Elder's home. Not health information, but it identifies people.
  SpareKeys: { resource: "spareKeys", fields: { holders: I, updatedBy: I, updatedAt: I } },
  // Sprint 52, CC-513, CC-514: asking the circle to take a planned visit. Times and names only, like FamilyVisit.
  VisitSwap: {
    resource: "visits",
    fields: { id: O, visitId: O, askedTo: I, by: I, at: O, status: O, answeredBy: I, answeredAt: O },
  },
  // Sprint 52, CC-515, CC-516: an errand run. The items can name care supplies, so items are PHI; the run itself
  // (where and until when) is operational.
  ErrandRun: {
    resource: "errands",
    fields: { id: O, place: O, until: O, date: O, by: I, at: O, closedAt: O, closedBy: I },
  },
  ErrandItem: {
    resource: "errands",
    fields: { id: O, text: P, supplyId: P, by: P, at: P, pickedAt: P, pickedBy: P },
  },
  Settings: {
    resource: ["settings", "emergencyCard", "vitals", "wellbeing"],
    fields: {
      "checkinWindow.start": O, "checkinWindow.end": O, escalation: O, escalationDelayMin: O,
      "doseEscalation.caregiverMin": O, "doseEscalation.guardianMin": O, "doseEscalation.withCaregiver": O,
      "quietHours.on": O, "quietHours.start": O, "quietHours.end": O, reminderRepeats: O,
      "channels.push": O, "channels.sms": O, "channels.email": O, criticalBypass: O,
      textSize: O, highContrast: O, readAloud: O, sharingPaused: O,
      "consent.version": O, "consent.at": P, "consent.by": P, "consent.onBehalfReason": P,
      sessionLockMin: O, elderLockMin: O, toured: O, setupCallRequested: O, "setup.startedAt": O, "setup.hidden": O,
      "vitals.intervalMin": O,
      "vitals.thresholds.hrHigh": P, "vitals.thresholds.hrLow": P, "vitals.thresholds.hrJump": P,
      "vitals.thresholds.spo2Low": P, "vitals.thresholds.spo2Drop": P,
      "vitals.shareWithGuardian": O, refillAlertDays: O,
      // CC-322: who Elder lets see the names of her care supplies.
      careSupplyNamesTo: O,
      "dailyLog.shareWithGuardian": O, "dailyLog.waterGoal": O, "dailyLog.sharedSince": O,
      recapNotify: O, elderChatOnHome: O, elderShowsRead: O, elderChatReading: O, helpFrom: O, adminTo: O, decisionsTo: O, changeNotesTo: O, careCheckAnswersTo: O,
      // CC-319: who sees the names of Elder's home equipment.
      equipmentNamesTo: O,
      // Sprint 47, CC-365: whether a Guardian with legal authority reads visit check-ins after Elder opens them.
      checkinsToLegalGuardian: O,
      // CC-272: which tiles Elder shows on her home, and a layout Guardian suggested.
      elderHiddenTiles: O, "elderTileSuggestion.hidden": O, "elderTileSuggestion.by": O, "elderTileSuggestion.at": O,
      "emergencyCard.allergies": P, "emergencyCard.conditions": P, "emergencyCard.directives": P,
      "emergencyCard.bloodType": P, "emergencyCard.approvedByElder": O, "emergencyCard.approvedAt": P,
      // CC-319: "Power-dependent equipment: yes" says Elder relies on equipment: health information.
      "emergencyCard.power": P,
      // Sprint 45, CC-220: that Elder has advance-care papers says something about her care wishes.
      "emergencyCard.advanceCare": P,
      // Sprint 49, CC-384: what Elder stopped sharing with whom. CC-390: which kinds of event may go into calendar feeds.
      stopShared: O, feedKinds: O, privateClinics: P,
      // Sprint 52: who Elder lets see her vaccines (CC-439), meal and sleep sharing and since when (CC-479, CC-517), the
      // second check for medicine changes (CC-483), who sees a hospital stay's ward and reason (CC-502) and who sees
      // who holds a spare key (CC-508). Lists of member ids and switches.
      vaccinesTo: O, "mealShare.on": O, "mealShare.since": O, "sleepShare.on": O, "sleepShare.since": O, secondCheck: O,
      stayDetailsTo: O, keysTo: O,
      // Sprint 56, CC-484: the members picked to confirm dose changes: who, beside a medicine record, so PHI like other "who".
      secondCheckBy: P,
      // Sprint 55, CC-448: Elder's Read aloud speed and the device voice's name. Nothing about her health.
      "voice.rate": O, "voice.name": O,
      // Sprint 58, CC-553: Calm, Balanced or Every update. A setting, nothing about Elder.
      alertLevel: O,
      // Sprint 59, CC-237: the caregivers whose next-shift preview Guardian turned off (member ids).
      shiftPreviewOff: O,
    },
  },
  // Sprint 41, CC-152: a caregiver's hours. The times say when someone was with Elder, so they're PHI, like Visit's.
  // The reason is one of four fixed choices, never free text.
  HoursCorrection: {
    resource: "hours",
    fields: { id: O, visitId: O, field: O, from: P, to: P, reason: P, by: P, at: P },
  },
  HoursWeek: {
    resource: "hours",
    fields: { id: O, caregiverId: P, weekStart: P, sentBy: P, sentAt: P },
  },
};

const persona = { id: O, user_id: O, first_name: I, last_name: I, phone: I, email: I, ssn_enc: S, ssn_last4: S, created_at: O, updated_at: O } as const;

/** Postgres, one entry per table and view that the migrations create (the test reads them from the database catalog). */
export const DB_CLASSIFICATION: Record<string, Record<string, DataClass>> = {
  users: {
    id: O, email: I, password_hash: S, role: O, failed_attempts: O, first_failed_at: O, locked_until: O,
    created_at: O, updated_at: O,
    // Two-step sign-in (CC-200): the authenticator secret is encrypted like an SSN.
    mfa_secret_enc: S, mfa_pending_secret_enc: S, mfa_pending_at: O, mfa_enabled_at: O, totp_last_counter: O,
    // Sprint 49, CC-441: the time zone the person picked.
    time_zone: I,
    // Sprint 70, CC-705: when the owner confirmed the address, and when they were asked to.
    email_confirmed_at: O, email_asked_at: O,
  },
  // Sprint 49, CC-431, CC-432: an opaque id the owner can sign out, and a rough device description. No IP or user agent.
  sessions: { token_hash: S, user_id: O, created_at: O, last_seen_at: O, expires_at: O, public_id: O, browser: O, device: O, proven_at: O },
  // Forgotten-password links (CC-201): only a hash of each link is kept.
  password_resets: { token_hash: S, user_id: O, created_at: O, expires_at: O, used_at: O },
  // Recovery codes and pending second steps (CC-200): hashes only.
  mfa_recovery_codes: { id: O, user_id: O, code_hash: S, created_at: O, used_at: O },
  mfa_challenges: { token_hash: S, user_id: O, created_at: O, expires_at: O },
  // Resetting two-step sign-in after a lost phone (CC-235): link hashes only.
  mfa_recovery_requests: {
    id: O, user_id: O, confirm_hash: S, cancel_hash: S, created_at: O, confirm_expires_at: O,
    confirmed_at: O, ready_at: O, cancelled_at: O, completed_at: O,
  },
  // Sprint 51, CC-382: passkeys. Only the public key is kept; the credential id is treated as a credential.
  passkey_credentials: { public_id: O, user_id: O, credential_id: S, public_key: O, alg: O, sign_count: O, label: O, created_at: O, last_used_at: O },
  passkey_challenges: { challenge_hash: S, user_id: O, purpose: O, created_at: O, expires_at: O },
  // Sprint 69: the recovery sheet. A keyed hash of its key, the recoveries it started, and for 30 days after a
  // sheet-only recovery the old sign-in, kept only so its owner can undo it.
  recovery_sheets: { user_id: O, key_hash: S, wait_days: O, created_at: O },
  sheet_recoveries: {
    id: O, user_id: O, wait_days: O, started_at: O, ready_at: O, stopped_at: O, notice_seen_at: O, finished_at: O, undo_until: O, undone_at: O,
    old_password_hash: S, old_mfa_secret_enc: S, old_mfa_enabled_at: O, old_totp_counter: O,
  },
  recovery_undo_passkeys: { recovery_id: O, credential_id: S, public_key: O, alg: O, sign_count: O, label: O, created_at: O, last_used_at: O },
  recovery_tickets: { token_hash: S, user_id: O, purpose: O, recovery_id: O, created_at: O, expires_at: O },
  // Sprint 70, CC-705: links that confirm an address or go with a recovery sheet, and a new password waiting to start.
  email_links: { token_hash: S, user_id: O, purpose: O, email: I, created_at: O, expires_at: O },
  password_waits: { id: O, user_id: O, password_hash: S, started_at: O, ready_at: O, stopped_at: O, notice_seen_at: O, finished_at: O },
  // Sprint 53, CC-482: daily counts of status checks for the uptime strip. Counts only.
  health_days: { day: O, ok: O, failed: O, updated_at: O },
  // Shared rate-limit counters (CC-204): keys are hashes of an address or account id.
  rate_limits: { key: O, reset_at: O, count: O },
  elders: { ...persona },
  caregivers: { ...persona },
  guardians: { ...persona },
  ssn_fingerprints: { fingerprint: S, user_id: O },
  photos: { user_id: O, content_type: O, data_enc: I, size_bytes: O, updated_at: O },
  vault_tokens: { token: S, kind: O, owner_user_id: O, metadata: S, created_at: O, attached_at: O, revoked_at: O },
  bank_accounts: {
    id: O, user_id: O, vault_token: S, bank_name: S, holder_name: I, account_type: S,
    account_last4: S, routing_last4: S, ach_fee_cents: O, created_at: O,
  },
  payment_cards: {
    id: O, user_id: O, vault_token: S, holder_name: I, brand: S, funding: S, last4: S,
    exp_month: S, exp_year: S, is_primary: O, created_at: O,
  },
  audit_events: { id: O, at: O, actor_user_id: O, subject_user_id: O, action: O, detail: S },
  schema_migrations: { version: O, applied_at: O },
  // Masked views for auditors (CC-184).
  audit_people_masked: { user_id: O, role: O, name_masked: I, email_masked: I, phone_masked: I, ssn_masked: S, created_at: O },
  audit_payment_methods_masked: {
    user_id: O, kind: O, label: S, detail: S, number_masked: S, routing_masked: S, is_primary: O, fee_cents: O, created_at: O,
  },
};
