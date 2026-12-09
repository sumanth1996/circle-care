# Policy index (CC-353)

Status: Draft, version 1.0, Sprint 46 (Dec 8, 2026 PT). Owner: Security officer (Dummy). Not legal advice.

Every security and privacy policy Circle Care keeps, with its owner, version, status and next review date (45 CFR
164.316, policies and documentation). A unit test (`src/__tests__/sprint46-docs.test.ts`) reads this table and fails
when a listed file is missing, or when a next review date has passed and the row isn't marked **Overdue**.

Status is **Draft** (written, not yet adopted by a real security officer) or **Adopted**. Owners are roles; roles marked
(Dummy) are demo stand-ins ([security officer](security-officer.md)).

| Policy | File | Owner role | Version | Status | Next review |
|---|---|---|---|---|---|
| HIPAA security risk analysis | compliance/79-hipaa-security-risk-analysis.md | Security officer (Dummy) | 1.1 | Draft | 2027-06-08 |
| Security officer | compliance/security-officer.md | Product owner | 1.0 | Draft | 2027-06-08 |
| Data inventory and classification | compliance/09-data-inventory.md | Security officer (Dummy) | 1.0 | Draft | 2027-06-08 |
| Vendor and BAA register | compliance/30-vendor-baa-register.md | Security officer (Dummy) | 1.0 | Draft | 2027-06-08 |
| Threat model | security/10-threat-model.md | Engineering lead (Dummy) | 1.0 | Draft | 2027-06-08 |
| Permission matrix | security/permission-matrix.md | Engineering lead (Dummy) | 1.0 | Draft | 2027-06-08 |
| Incident response runbook | security/34-incident-response-runbook.md | Security officer (Dummy) | 1.0 | Draft | 2027-06-08 |
| Security test plan | security/78-security-test-plan.md | Engineering lead (Dummy) | 1.0 | Draft | 2027-06-08 |
| Staff access rules | security/staff-access-rules.md | Security officer (Dummy) | 1.0 | Draft | 2027-06-08 |
| HIPAA awareness training | security/hipaa-awareness-training.md | Security officer (Dummy) | 1.0 | Draft | 2027-12-08 |
| Physical safeguards standard | security/physical-safeguards-standard.md | Security officer (Dummy) | 1.0 | Draft | 2027-06-08 |
| Weekly security activity review | security/weekly-activity-review.md | Security officer (Dummy) | 1.0 | Draft | 2027-06-08 |

## Keeping it current

- Review each policy by its date, bump the version when it changes and set the next date (6 months, or 12 for training).
- When a date passes before the review is done, write **Overdue** in the Status column until it is.
- Add a row for every new policy page, in the same change that adds the page.
