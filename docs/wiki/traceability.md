# Traceability matrix

Links each feature page to its Notion user stories (`CC-n`), the code that implements them and the tests that cover them. Story IDs were **derived from code comments** (`grep -rn "CC-[0-9]" src`) on 2026-10-19, plus test names and the four approved additions listed in the repository README. Story titles live in Notion; where a story number appears only inside a range comment (e.g. "CC-94 – CC-98") it is shown in *italics*.

Test abbreviations: **U** = unit test file in `src/__tests__/`, **E** = e2e scenario number from [Quality & testing](architecture/quality-and-testing.md#e2e-scenarios), **A** = axe-core accessibility screen.

## By feature page

| Feature page | Stories | Code | Tests |
|---|---|---|---|
| [F-01 Website & onboarding](features/website-and-onboarding.md) | CC-11, CC-12, CC-13, CC-14, CC-15, CC-17, CC-22, CC-75 | `pages/Landing.tsx`, `pages/site/*`, `components/Site.tsx`, `pages/Welcome.tsx`, `pages/SignIn.tsx`, `pages/elder/Consent.tsx`, `pages/Invite.tsx`, `components/Extras.tsx` (WelcomeTour), `components/AppShell.tsx` (lock) | E1, E2, E3, E4, E21, E28 · A: 6 site pages + `/app` |
| [F-02 Elder experience](features/elder-experience.md) | CC-14, CC-39, CC-40, CC-48, CC-52, CC-65, CC-68, CC-69, CC-70, CC-71, CC-72, CC-73, CC-142 | `pages/elder/ElderHome.tsx`, `components/everyday.tsx` (DailyCheckins, Face), `ElderNext.tsx`, `ElderCall.tsx`, `ElderDecisions.tsx`, `ElderSettings.tsx`, `lib/voice.ts`, `components/ui.tsx` (useSpeech, Avatar contrast) | U rules, health · E5, E9, E22 · A: 4 elder screens |
| [F-03 SOS & emergency](features/sos-and-emergency.md) | CC-46, CC-47, CC-48, CC-49, CC-50, CC-52, CC-53 | `pages/elder/ElderSos.tsx`, `pages/shared/SosResponder.tsx`, `pages/shared/EmergencyCard.tsx`, `data/store.tsx` (sosStart/Acknowledge/Resolve, evaluate), `pages/guardian/Circle.tsx` (order) | U rules (CC-52), policy · E5, E6, E22 |
| [F-04 Medications & tasks](features/medications-and-tasks.md) | CC-36, CC-37, CC-38, CC-39, CC-40, CC-41, CC-42, CC-43, CC-44, CC-45, CC-64, CC-120, CC-121 | `pages/guardian/Medications.tsx`, `pages/caregiver/CaregiverToday.tsx`, `pages/elder/ElderNext.tsx`, `data/selectors.ts` (dosesFor, doseThresholds, tasksFor), `data/store.tsx` (recordDose, verifyDose, saveMed, requestMedChange, completeTask, evaluate), `data/everyday.ts` + `everydayActions.ts` (supply, CC-120/121) | U rules, policy, everyday · E7, E8, E9 · A: meds, caregiver, elder/next |
| [F-05 Caregiver shifts & hand-offs](features/caregiver-shifts-and-handoffs.md) | CC-38, CC-54, CC-55, CC-56, CC-57, CC-58, CC-59, CC-60, CC-82 | `pages/caregiver/CaregiverToday.tsx`, `CaregiverHandoff.tsx`, `CaregiverSchedule.tsx`, `pages/guardian/Schedule.tsx`, `data/selectors.ts` (lateCheckins, coverageGaps), `data/policy.ts` (onShift) | U policy · E7, E10, E11, E12 · A: caregiver |
| [F-06 Guardian dashboard & approvals](features/guardian-dashboard-and-approvals.md) | CC-14, CC-42, CC-50, CC-52, CC-59, CC-61, CC-62, CC-63, CC-64, CC-65, CC-83, CC-191 | `pages/guardian/GuardianHome.tsx`, `Approvals.tsx`, `Feed.tsx`, `Digest.tsx`, `GuardianSettings.tsx`, `data/selectors.ts` (feed, northStar, adherenceByDay, checkinStreak) | U rules (CC-64), policy · E3, E9, E14, E18, E21 · A: guardian home, approvals, digest, settings |
| [F-07 Health insights](features/health-insights.md) | CC-84, CC-85, CC-86, CC-87, CC-88, CC-89, *CC-90*, CC-91, CC-92, CC-93, CC-143 | `pages/guardian/Health.tsx`, `components/guardianEveryday.tsx` (DailyWeek), `lib/health.ts`, `components/charts.tsx`, `data/store.tsx` (evaluate vitals, setHealthSharing, simulate), `data/policy.ts` (vitals) | U health (21) · E24, E25, E26 · A: health |
| [F-08 Care calendar](features/care-calendar.md) | CC-94, *CC-95*, CC-96, *CC-97*, CC-98 | `pages/guardian/Calendar.tsx`, `data/types.ts` (Appointment), `data/demo.ts` (appointmentsSeed), `data/store.tsx` (saveAppointment, setAppointmentStatus) | U health (appointments) · E27 · A: calendar |
| [F-09 Care circle & access](features/care-circle-and-access.md) | CC-15, CC-16, CC-17, CC-18, CC-19, CC-20, CC-21, CC-23, CC-24, CC-25, CC-48 | `pages/guardian/Circle.tsx`, `pages/internal/Review.tsx`, `pages/Invite.tsx`, `data/policy.ts`, `data/store.tsx` (invite, revoke, reviewDoc, evaluate expiry) | U policy (183), rules (CC-25) · E13, E15, E16 · A: circle, review |
| [F-10 Notes & documents](features/notes-and-documents.md) | CC-19, CC-23, CC-66, CC-67 | `pages/shared/Notes.tsx`, `lib/secureStorage.ts` (inspectUpload, putFile, getFile), `components/Extras.tsx` (AccessGuard), `styles.css` (watermark) | U policy · E8, E11, E15, E29 · A: notes |
| [F-11 Privacy Center](features/privacy-center.md) | CC-20, CC-21, CC-22, CC-26, CC-27, CC-28, CC-29, CC-32, CC-33, CC-81, CC-87 | `pages/shared/PrivacyCenter.tsx`, `data/audit.ts`, `lib/sha256.ts`, `lib/secureStorage.ts` (encrypt/decryptWithPassphrase, wipeDevice), `components/Extras.tsx` (PrivacyShield) | U audit, sha256, policy (CC-81) · E12, E19, E20, E26, E28, E29 · A: elder & guardian privacy |
| [F-12 Alerts & notifications](features/alerts-and-notifications.md) | CC-25, CC-31, CC-35, CC-39, CC-42, CC-50, CC-52, CC-57, CC-63, CC-64, CC-86, CC-191 | `data/store.tsx` (evaluate, pushAlert), `pages/shared/Alerts.tsx`, `components/AppShell.tsx` (banners), `data/types.ts` (Alert) | U rules (7), health · E7, E17, E18, E25 |
| [F-13 Pilot & feedback](features/pilot-and-feedback.md) | CC-74, CC-75, CC-76, CC-77, CC-80 | `pages/site/Pilot.tsx`, `lib/pilot.ts`, `components/Extras.tsx` (NpsCard), `pages/internal/PilotDashboard.tsx`, `components/PersonaSheet.tsx` | E1, E23 (and presenter controls in E7, E17, E18, E25) · A: pilot, `/app/pilot` |
| [Security & privacy](architecture/security-and-privacy.md) | CC-18, CC-19, CC-26 – CC-33, CC-35, CC-78 | `data/policy.ts`, `data/audit.ts`, `lib/secureStorage.ts`, `vite.config.ts` (CSP) | U policy, audit, sha256 · E19, E20 |

## Sprints 39 to 46 (Dec 6 to 9, 2026)

Every story below is Done in Notion and merged after a full round of end-to-end QA. Unit tests are in `src/__tests__/`, browser tests in `tests/e2e/`. Release details are in the [release notes](product/release-notes.md).

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-316 – CC-321 | 39 Safe Word & Power-Out | [Safe word & power-out](features/safe-word-and-power-out.md) | `sprint39.test.ts` | `sprint39.py` |
| CC-322 – CC-324 | 40 Shared Care Supplies | [Care supplies](features/care-supplies.md) | `sprint40.test.ts` | `sprint40.py` |
| CC-111, CC-326, CC-327 | 41 Website Polish & Everyday Help | [Platform & performance](features/platform-and-performance.md) | `sprint41-platform.test.tsx` | `sprint41_platform.py`, `sprint41_longtext.py` |
| CC-135, CC-137, CC-141 | 41 | [Elder practice & calls](features/elder-practice-and-calls.md) | `sprint41-elder.test.tsx` | `sprint41_elder.py` |
| CC-149 | 41 | [Ask the circle](features/ask-the-circle.md) | `sprint41-caregiver.test.ts` | `sprint41_caregiver.py` |
| CC-152 | 41 | [Caregiver hours](features/caregiver-hours.md) | `sprint41-caregiver.test.ts` | `sprint41_caregiver.py` |
| CC-157, CC-171 | 41 | [Caregiver credentials & renewals](features/caregiver-credentials-and-renewals.md) | `sprint41-guardian.test.ts` | `sprint41_guardian.py` |
| CC-328, CC-329, CC-335 | 42 Market-Ready Polish | [Guardian dashboard & approvals](features/guardian-dashboard-and-approvals.md) | `sprint42-ring.test.ts`, `sprint42-guardian.test.ts` | `sprint42_guardian.py` |
| CC-330 | 42 | [Guardian dashboard & approvals (menu)](features/guardian-dashboard-and-approvals.md) | `sprint42-menu.test.ts` | `sprint42_menu.py` |
| CC-331 | 42 | [Elder experience](features/elder-experience.md) | `sprint42-elder.test.tsx` | `sprint42_elder.py` |
| CC-332 | 42 | [Caregiver shifts & hand-offs](features/caregiver-shifts-and-handoffs.md) | `sprint42-caregiver.test.ts` | `sprint42_caregiver.py` |
| CC-333, CC-334, CC-337 | 42 | [Website & onboarding (demo start, homepage facts, phone sign-in)](features/website-and-onboarding.md) | `sprint42-demo.test.tsx`, `sprint42-website.test.ts` | `sprint42_demo.py`, `sprint42_website.py` |
| CC-336, CC-338, CC-340 | 42 | [Platform & performance (empty states, colours, moving icons)](features/platform-and-performance.md) | `sprint42-lists.test.tsx`, `sprint42-icons.test.ts` | `sprint42_lists.py` |
| CC-325 | 43 Text Sizes | [Platform & performance (text sizes)](features/platform-and-performance.md) | None: a browser check only | `textsizes.py` |
| CC-354 – CC-356 | 44 Living Logo | [Website & onboarding (living logo)](features/website-and-onboarding.md) | `sprint44-logo.test.tsx` | `sprint44_logo.py` |
| CC-215, CC-216, CC-220, CC-223 – CC-225 | 45 Nothing Left Behind | [Nothing left behind](features/nothing-left-behind.md) | `sprint45.test.ts` | `sprint45.py` |
| CC-357 – CC-359 | 46 Holiday Visits, Standing Jobs & Safeguards | [Holiday visits](features/holiday-visits.md) | `sprint46-visits.test.ts` | `sprint46.py` |
| CC-361 – CC-363 | 46 | [Standing jobs](features/standing-jobs.md) | `sprint46-jobs.test.ts` | `sprint46.py` |
| CC-339 | 46 | [Dark mode](features/dark-mode.md) | `sprint46-dark.test.ts` | `darkmode.py` |

## Sprint 47 (Dec 11 to 12, 2026)

Thanks, Previews and a Steadier Site. Every story below is Done in Notion and merged after a full round of end-to-end QA.

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-364 – CC-367, CC-386, CC-387, CC-391 | 47 Thanks, Previews and a Steadier Site | [Thanks, visit check-ins & who helps](features/thanks-and-visit-checkins.md) | `sprint47-data.test.ts`, `sprint47-ui.test.tsx` | `sprint47.py` |
| CC-107, CC-352, CC-379 – CC-385, CC-404, CC-405 | 47 | [Previews & a steadier site](features/previews-and-a-steadier-site.md) | `sprint47-data.test.ts`, `server/__tests__/sprint47-api.test.ts`, `sprint47-ui.test.tsx` | `sprint47.py` |
| CC-350 | 47 | [Previews & a steadier site (no health details)](features/previews-and-a-steadier-site.md) | `sprint47-phi.test.ts` (client and server) | None |
| CC-398 – CC-401 | 47 | [Platform & performance](features/platform-and-performance.md) | `server/__tests__/sprint47-hsts.test.ts`, `ci-workflow.test.ts` | `a11y.py` |

## Sprint 48 (Dec 12, 2026)

Care Plan, Catch-up & Clear Chat. Every story below is Done in Notion and merged after a full round of end-to-end QA. CC-389 waits for the calendar feed (CC-388).

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-158, CC-159, CC-417, CC-418 | 48 Care Plan, Catch-up & Clear Chat | [Care plan, catch-up & emergency access](features/care-plan-and-catch-up.md) | `sprint48-data.test.ts` | `sprint48.py` |
| CC-348 | 48 | [Care plan, catch-up & emergency access](features/care-plan-and-catch-up.md) | `sprint48-data.test.ts` | `sprint48.py` |
| CC-421 – CC-426 | 48 | [Clear chat](features/clear-chat.md) | `sprint48-data.test.ts` | `sprint48.py` |

## Sprint 49 (Dec 13, 2026)

Contacts, Medicine History & Safe Undo. Every story below is Done in Notion and merged after a full round of end-to-end QA. CC-446 was added after the sprint was approved and waits for the next one.

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-406, CC-407, CC-412, CC-419 | 49 Contacts, Medicine History & Safe Undo | [Contacts, medicine history & safe undo](features/contacts-history-undo.md) | `sprint49-data.test.ts`, `sprint49-ui.test.tsx` | `sprint49.py` |
| CC-411, CC-118, CC-429, CC-430 | 49 | [Contacts, medicine history & safe undo](features/contacts-history-undo.md) | `sprint49-data.test.ts`, `sprint49-ui.test.tsx` | `sprint49.py` |
| CC-109, CC-384, CC-148, CC-388, CC-390, CC-447 | 49 | [Contacts, medicine history & safe undo](features/contacts-history-undo.md) | `sprint49-data.test.ts`, `sprint49-ui.test.tsx` | `sprint49.py` |
| CC-441, CC-442, CC-445, CC-431, CC-432 | 49 | [Contacts, medicine history & safe undo](features/contacts-history-undo.md) | `sprint49-data.test.ts`, `server/__tests__/sprint49-devices.test.ts` | `sprint49.py` |

## Sprint 50 (Dec 15, 2026)

Call-backs, Pill Looks & Kind Errors. Every story below is Done in Notion and merged after a full round of end-to-end QA.

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-457, CC-458, CC-463, CC-471 | 50 Call-backs, Pill Looks & Kind Errors | [Call-backs, pill looks & kind errors](features/callbacks-pill-looks-kind-errors.md) | `sprint50-data.test.ts`, `sprint50-ui.test.tsx` | `sprint50.py` |
| CC-459, CC-460, CC-461, CC-462, CC-473 | 50 | [Call-backs, pill looks & kind errors](features/callbacks-pill-looks-kind-errors.md) | `sprint50-data.test.ts`, `sprint50-ui.test.tsx` | `sprint50.py` |
| CC-446, CC-465, CC-467, CC-468 | 50 | [Call-backs, pill looks & kind errors](features/callbacks-pill-looks-kind-errors.md) | `sprint50-ui.test.tsx`, `server/__tests__/sprint50.test.ts` | `sprint50.py` |
| CC-454, CC-455, CC-469 | 50 | [Call-backs, pill looks & kind errors](features/callbacks-pill-looks-kind-errors.md) | `sprint50-data.test.ts`, `sprint50-ui.test.tsx` | `sprint50.py`, `a11y.py` |

## Sprint 51 (Dec 15, 2026)

Calm Motion, Reach Me & Shared Changes. Every story below is Done in Notion and merged after a full round of end-to-end QA.

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-497, CC-498, CC-499, CC-500 | 51 Calm Motion, Reach Me & Shared Changes | [Calm motion, reach me & shared changes](features/calm-motion-reach-me-shared-changes.md) | `sprint51-data.test.ts`, `sprint51-ui.test.tsx` | `sprint51.py` |
| CC-433, CC-477, CC-451, CC-493, CC-494 | 51 | [Calm motion, reach me & shared changes](features/calm-motion-reach-me-shared-changes.md) | `sprint51-data.test.ts`, `sprint51-ui.test.tsx` | `sprint51.py` |
| CC-382, CC-481, CC-453 | 51 | [Calm motion, reach me & shared changes](features/calm-motion-reach-me-shared-changes.md) | `sprint51-ui.test.tsx`, `server/__tests__/sprint51.test.ts` | `sprint51.py`, `a11y.py` |

## Sprint 52 (Dec 16, 2026)

Christmas Privacy Pack, Visit Swaps & Errand Runs. Every story below is Done in Notion and merged after a full round of end-to-end QA.

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-437, CC-438, CC-389 | 52 Christmas Privacy Pack, Visit Swaps & Errand Runs | [Christmas privacy pack](features/christmas-privacy-pack.md) | `sprint52-data.test.ts`, `sprint52-ui.test.tsx` | `sprint52.py` |
| CC-439, CC-440, CC-443, CC-444, CC-479, CC-480, CC-517, CC-518 | 52 | [Christmas privacy pack](features/christmas-privacy-pack.md) | `sprint52-data.test.ts`, `sprint52-ui.test.tsx` | `sprint52.py` |
| CC-483, CC-491, CC-492, CC-495, CC-496, CC-501, CC-502 | 52 | [Christmas privacy pack](features/christmas-privacy-pack.md) | `sprint52-data.test.ts`, `sprint52-ui.test.tsx` | `sprint52.py` |
| CC-503, CC-504, CC-507, CC-508, CC-509, CC-510, CC-513, CC-514, CC-515, CC-516 | 52 | [Christmas privacy pack](features/christmas-privacy-pack.md) | `sprint52-data.test.ts`, `sprint52-ui.test.tsx` | `sprint52.py` |

## Sprint 55 (Dec 17, 2026)

Holiday Together. Every story below is Done in Notion and merged after a full round of end-to-end QA.

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-369, CC-370, CC-372 | 55 Holiday Together | [Holiday together](features/holiday-together.md) | `sprint55-data.test.ts`, `sprint55-ui.test.tsx` | `sprint55.py` |
| CC-396, CC-397, CC-448 | 55 | [Holiday together](features/holiday-together.md) | `sprint55-data.test.ts`, `sprint55-ui.test.tsx` | `sprint55.py` |
| CC-449, CC-450, CC-472 | 55 | [Holiday together](features/holiday-together.md) | `sprint55-data.test.ts`, `sprint55-ui.test.tsx` | `sprint55.py` |
| CC-487, CC-488, CC-522, CC-523, CC-532, CC-533 | 55 | [Holiday together](features/holiday-together.md) | `sprint55-data.test.ts`, `sprint55-ui.test.tsx` | `sprint55.py`, `a11y.py` |

## Sprint 54 (Dec 17, 2026)

House Notes, Welcome Guide & Life Story. Every story below is Done in Notion and merged after a full round of end-to-end QA.

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-413, CC-414, CC-415, CC-416 | 54 House Notes, Welcome Guide & Life Story | [House notes and welcome guide](features/house-notes-welcome-pack.md) | `sprint54-data.test.ts`, `sprint54-ui.test.tsx` | `sprint54.py` |
| CC-371, CC-393, CC-394, CC-409, CC-410 | 54 | [House notes and welcome guide](features/house-notes-welcome-pack.md) | `sprint54-data.test.ts`, `sprint54-ui.test.tsx` | `sprint54.py` |
| CC-366, CC-392, CC-434, CC-420 | 54 | [House notes and welcome guide](features/house-notes-welcome-pack.md) | `sprint54-data.test.ts`, `sprint54-ui.test.tsx` | `a11y.py` |

## Sprint 53 (Dec 17, 2026)

Announcements, Weekly Goal & Everyday Shortcuts. Every story below is Done in Notion and merged after a full round of end-to-end QA.

| Stories | Sprint | Feature page | Unit tests | Browser tests |
|---|---|---|---|---|
| CC-435, CC-436, CC-452, CC-466, CC-470 | 53 Announcements, Weekly Goal & Everyday Shortcuts | [Announcements and weekly goal](features/christmas-everyday-pack.md) | `sprint53-data.test.ts`, `sprint53-ui.test.tsx` | `sprint53.py` |
| CC-475, CC-476, CC-478, CC-524, CC-525, CC-530, CC-531 | 53 | [Announcements and weekly goal](features/christmas-everyday-pack.md) | `sprint53-data.test.ts`, `sprint53-ui.test.tsx` | `sprint53.py` |
| CC-511, CC-512, CC-519, CC-520, CC-474, CC-464 | 53 | [Announcements and weekly goal](features/christmas-everyday-pack.md) | `sprint53-data.test.ts`, `sprint53-ui.test.tsx` | `sprint53.py` |
| CC-482, CC-456 | 53 | [Announcements and weekly goal](features/christmas-everyday-pack.md) | `server/__tests__/sprint53.test.ts` | `sprint53.py` |

## By story

| Story | Feature page(s) | Code references |
|---|---|---|
| CC-1 – CC-10 | [Research & Compliance](research-and-compliance.md) (working docs) | `pages/site/WhoItsFor.tsx` cites CC-2, CC-3, CC-4 |
| CC-11 | F-01 | `SignIn.tsx`, `Welcome.tsx` |
| CC-12, CC-13 | F-01 | `SignIn.tsx` (comment "CC-11/12/13") |
| CC-14 | F-01, F-02, F-06 | `AppShell.tsx`, `types.ts`, `GuardianSettings.tsx` |
| CC-15 | F-01, F-09 | `Welcome.tsx`, `Circle.tsx` |
| CC-16 | F-09 | `Circle.tsx` (comment "CC-15/16") |
| CC-17 | F-01, F-09 | `Invite.tsx` |
| CC-18 | F-09, Security | `policy.ts`, `Circle.tsx`, `policy.test.ts`; doc `security/permission-matrix.md` |
| CC-19 | F-09, F-10, Security | `policy.ts`, `store.tsx`, `Extras.tsx`, `types.ts` |
| CC-20, CC-21 | F-09, F-11 | `PrivacyCenter.tsx` |
| CC-22 | F-01, F-11 | `store.tsx`, `Consent.tsx` |
| CC-23 | F-09, F-10 | `types.ts`, `Notes.tsx` |
| CC-24 | F-09 | `store.tsx`, `types.ts`, `Circle.tsx`, `Review.tsx` |
| CC-25 | F-09, F-12 | `store.tsx`, `types.ts`, `Circle.tsx`, `rules.test.ts` |
| CC-26 | F-11, Security | `secureStorage.ts`, `store.tsx`, `Extras.tsx`, `styles.css` |
| CC-27 | F-11, Security | `store.tsx`, `secureStorage.ts` |
| CC-28 | F-11, Security | `audit.ts`, `types.ts`, `audit.test.ts` |
| CC-29 | F-11 | `PrivacyCenter.tsx` |
| CC-30 | Research & Compliance | doc `compliance/30-vendor-baa-register.md` |
| CC-31 | F-12 | `types.ts`, `Alerts.tsx` |
| CC-32 | F-11, Security | `secureStorage.ts`, `PrivacyCenter.tsx` |
| CC-33 | F-11, Security | `store.tsx`, `secureStorage.ts` |
| CC-34 | Research & Compliance | doc `security/34-incident-response-runbook.md` |
| CC-35 | F-12, Security | `store.tsx`, `rules.test.ts` |
| CC-36, CC-37, CC-44 | F-04 | `Medications.tsx` |
| CC-38 | F-04, F-05 | `CaregiverToday.tsx` |
| CC-39 | F-02, F-04, F-12 | `store.tsx`, `ElderNext.tsx` |
| CC-40 | F-02, F-04 | `ElderNext.tsx` |
| CC-41 | F-04 | `types.ts`, `CaregiverToday.tsx` |
| CC-42 | F-04, F-06, F-12 | `store.tsx`, `GuardianSettings.tsx` |
| CC-43 | F-04 | `store.tsx`, `Medications.tsx` |
| CC-45 | F-04 | `CaregiverToday.tsx` |
| CC-46, CC-47 | F-03 | `ElderSos.tsx` |
| CC-48 | F-02, F-03, F-09 | `store.tsx`, `Circle.tsx` |
| CC-49 | F-03 | `SosResponder.tsx` |
| CC-50 | F-03, F-06, F-12 | `GuardianSettings.tsx` |
| CC-52 | F-02, F-03, F-06, F-12 | `store.tsx`, `GuardianSettings.tsx`, `rules.test.ts` |
| CC-53 | F-03 | `EmergencyCard.tsx` |
| CC-54, CC-60 | F-05 | `Schedule.tsx` |
| CC-55 | F-05 | `CaregiverSchedule.tsx` |
| CC-56 | F-05 | `CaregiverToday.tsx` |
| CC-57 | F-05, F-12 | `store.tsx`, `Schedule.tsx` |
| CC-58 | F-05 | `CaregiverHandoff.tsx` |
| CC-59 | F-05, F-06 | `CaregiverToday.tsx`, `GuardianHome.tsx` |
| CC-61 | F-06 | `GuardianHome.tsx` |
| CC-62 | F-06 | `Feed.tsx` |
| CC-63 | F-06, F-12 | `GuardianSettings.tsx` |
| CC-64 | F-04, F-06, F-12 | `store.tsx`, `Approvals.tsx`, `rules.test.ts` |
| CC-65 | F-02, F-06 | `ElderDecisions.tsx` |
| CC-66 | F-10 | `Notes.tsx` |
| CC-67 | F-10 | `types.ts`, `secureStorage.ts`, `Notes.tsx`, `styles.css` |
| CC-68, CC-69, CC-70 | F-02 | `ElderHome.tsx`, `ElderCall.tsx`, `ElderSettings.tsx` |
| CC-71, CC-72 | F-02 | `ui.tsx`, `styles.css` |
| CC-73 | F-02 | `voice.ts`, `ElderNext.tsx` |
| CC-74 | F-13 | `pilot.ts`, `site/Pilot.tsx`; doc `pilot/74-pilot-plan.md` |
| CC-75 | F-01, F-13 | `Extras.tsx`, `types.ts` |
| CC-76 | F-13 | `Extras.tsx`, `pilot.ts`, `styles.css` |
| CC-77 | F-13 | `PilotDashboard.tsx` |
| CC-78 | Security | `vite.config.ts`; doc `security/78-security-test-plan.md` |
| CC-79 | Research & Compliance | doc `compliance/79-hipaa-security-risk-analysis.md` |
| CC-80 | F-13 | `PersonaSheet.tsx` ("Approved feature: Persona switcher demo mode") |
| CC-81 | F-11 | `policy.ts`, `PrivacyCenter.tsx` ("Approved feature: Privacy Center"), `policy.test.ts` |
| CC-82 | F-05 | `CaregiverHandoff.tsx` ("Smart hand-off summary") |
| CC-83 | F-06 | `Digest.tsx` ("Weekly family digest") |
| CC-84 – CC-93 | F-07 | `health.ts`, `Health.tsx`, `store.tsx`, `policy.ts`, `types.ts`, `GuardianHome.tsx`, `health.test.ts` |
| CC-94 – CC-98 | F-08 | `Calendar.tsx`, `types.ts`, `store.tsx`, `GuardianHome.tsx`, `calendar.css` |
| CC-120, CC-121 | F-04, F-08, F-12 | `everyday.ts`, `everydayActions.ts`, `store.tsx` (evaluate, simulate), `policy.ts` (supply), `guardianEveryday.tsx` (SupplyRow), `Medications.tsx`, `CaregiverToday.tsx`, `GuardianHome.tsx`, `everyday.test.ts` |
| CC-142, CC-143 | F-02, F-06, F-07, F-11 | `everyday.ts` (FEELINGS, dailyLogFor, dailyWeek, mealsGap, dailyShared), `everydayActions.ts` (logDaily, setDailySharing), `store.tsx` (evaluate, simulate), `policy.ts` (wellbeing), `everyday.tsx`, `guardianEveryday.tsx` (DailyWeek), `ElderHome.tsx`, `Health.tsx`, `GuardianHome.tsx`, `PrivacyCenter.tsx`, `everyday.test.ts` |
| CC-191 | F-06, F-12 | `everyday.ts` (recap, recapOpen, inQuietHours), `store.tsx` (evaluate), `types.ts` (recapNotify), `guardianEveryday.tsx` (EveningRecap), `GuardianHome.tsx`, `GuardianSettings.tsx`, `PersonaSheet.tsx`, `everyday.test.ts` |

!!! note "Stories without code references"
    CC-51 does not appear in code or docs comments; CC-90, CC-95 and CC-97 appear only inside range comments. Check their status in Notion.

## Related pages

- [Features](features/index.md)
- [Quality & testing](architecture/quality-and-testing.md)
- [Research & Compliance](research-and-compliance.md)
