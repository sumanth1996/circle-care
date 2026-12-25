---
title: Case study
# Sprint 66, CC-674: the case study lives on Circle Care's own site, so this address only sends people there.
# overrides/moved.html is the whole published page; the text below is for readers of this repository.
template: moved.html
search:
  exclude: true
---

# Circle Care Product Wiki

The case study that used to open here is now at [circlecare.sumanthbalijepalli.com/case-study](https://circlecare.sumanthbalijepalli.com/case-study), and this page sends visitors there. Its source is `src/pages/site/CaseStudy.tsx`.

## How to navigate this wiki

| If you are… | Start with |
|---|---|
| An executive or recruiter | [The case study](https://circlecare.sumanthbalijepalli.com/case-study) → [Personas](wiki/product/personas.md) → [Roadmap](wiki/roadmap.md) |
| Running a demo | [Demo guide](wiki/product/demo-guide.md) |
| A designer | [Personas](wiki/product/personas.md) → [Elder experience](wiki/features/elder-experience.md) → [Features overview](wiki/features/index.md) |
| A new engineer | [System overview](wiki/architecture/system-overview.md) → [Data model](wiki/architecture/data-model.md) → [Traceability matrix](wiki/traceability.md) |
| QA | [Quality & testing](wiki/architecture/quality-and-testing.md) → the *Test coverage* section of each feature page |
| A compliance or security reviewer | [Security & privacy](wiki/architecture/security-and-privacy.md) → [Permission matrix](security/permission-matrix.md) → [Research & Compliance](wiki/research-and-compliance.md) |
| Editing this wiki | [How to contribute](wiki/how-to-contribute.md) |

Unfamiliar terms (care circle, POA, PHI, escalation chain, hand-off…) are defined in the [Glossary](wiki/product/glossary.md).

## Quick links

| Link | Where |
|---|---|
| Live demo | [circlecare.sumanthbalijepalli.com](https://circlecare.sumanthbalijepalli.com) (dummy profiles and test data only) |
| Source code | [github.com/sumanth1996/circle-care](https://github.com/sumanth1996/circle-care) |
| Roadmap, epics and user stories | Notion — *Circle Care — Product Hub* (private workspace; story IDs `CC-n` match this wiki) |
| Demo MFA code | `482913` |

!!! note "About these screenshots"
    Screenshots in this wiki were retaken from the prototype on Monday, November 30, 2026, with the demo clock set to Monday, October 19, 2026, 4:30 PM, so times and counts differ from what you will see live. Everyone on screen is a fictional demo profile named by role: Elder, Legal guardian (Guardian), Caregiver, Family member and Respite caregiver. The live app loads stock photography from Unsplash; where a photo doesn't load, the person appears as a coloured circle with initials instead of a face. Everything else on screen is the real UI.

## Document control

| Field | Value |
|---|---|
| Owner | Sumanth — Product Owner (CSPO) |
| Version | 1.0 |
| Date | 2026-10-19 |
| Status | Approved draft |
| Applies to | Circle Care prototype v0.4 (commit `428fa2e`) |
| Review cycle | Update with every release; the code is the source of truth when they disagree |
