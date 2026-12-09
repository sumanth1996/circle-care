# Security officer (CC-344)

Status: Draft, version 1.0, Sprint 46 (Dec 8, 2026 PT). Not legal advice.

The HIPAA Security Rule asks every covered entity and business associate to name one person who is responsible for
security (45 CFR 164.308(a)(2), "assigned security responsibility"). Circle Care is a demo with dummy data only, so this
page names a **clearly labelled dummy role**. A real person replaces it before any pilot with real people.

## Who holds the role

| Field | Value |
|---|---|
| Role | Security officer (Dummy) |
| Demo profile | Riley Morgan (Dummy). Not a real person. |
| Backup | Engineering lead (Dummy) |
| Named on | Dec 8, 2026 PT |
| Real person named | Not yet: due before the pilot gate (CC-74) |

## What the security officer owns

- **Risk analysis and risk management:** keeps the [HIPAA security risk analysis](79-hipaa-security-risk-analysis.md)
  current, re-runs it yearly and after a major change, and signs off the treatment plan.
- **Policies:** owns the [policy index](policy-index.md) and makes sure every policy there has an owner, a version and a
  review date.
- **Activity review:** runs or delegates the weekly security activity review
  ([weekly-activity-review.md](../security/weekly-activity-review.md), `npm run security:review`) and marks it reviewed.
- **Workforce:** keeps the [staff access rules](../security/staff-access-rules.md) and the
  [awareness training log](../security/hipaa-awareness-training.md).
- **Physical safeguards:** owns the [physical safeguards standard](../security/physical-safeguards-standard.md).
- **Incidents:** leads the [incident response runbook](../security/34-incident-response-runbook.md).

## Other dummy roles

The risk analysis gives every asset and risk an owner role. These are stand-ins too:

| Role | Covers |
|---|---|
| Engineering lead (Dummy) | Apps, API, database, backups, build and deploy |
| Review lead (Dummy) | The review console and guardian document checks |
| Pilot lead (Dummy) | The pilot research store and interview notes |
| Product owner | Free-text guidance in the product (the only real role) |

## What this page doesn't do

It doesn't sign anything, make a promise to anyone outside the team, or change what the website says about HIPAA.
