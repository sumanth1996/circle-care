# Staff access rules (CC-345)

Status: Draft, version 1.0, Sprint 46 (Dec 8, 2026 PT). Owner: Security officer (Dummy). Not legal advice.

How people on the Circle Care team get access to systems that could hold health information, and how they lose it.
The Security Rule calls this workforce security and information access management (45 CFR 164.308(a)(3) and (a)(4)).
Today the product runs on dummy data, so these rules are practised on the demo before they matter for real.

## Principles

1. **No standing admin access.** Nobody keeps admin rights on the production database, hosting or audit store day to
   day. Admin access is asked for, granted for a stated reason and a set time (at most 8 hours), and logged.
2. **Least access.** Each person gets the role their job needs and nothing more, using the same roles as the
   [permission matrix](permission-matrix.md).
3. **One person, one account.** No shared logins. Every account has two-step sign-in.
4. **Everything is logged.** Grants, removals and admin sessions appear in the audit trail and in the
   [weekly activity review](weekly-activity-review.md).

## Joiner checklist

| Step | Who | Done when |
|---|---|---|
| Confirm the role and the systems it needs | Hiring manager | Written in the access request |
| Create one named account per system, with two-step sign-in | Engineering lead (Dummy) | The person signs in once |
| Grant only the role's access; no admin | Engineering lead (Dummy) | The access list matches the role |
| Complete HIPAA awareness training before any access to real data | The new person | A row in the [training log](hipaa-awareness-training.md) |
| Read and acknowledge these rules | The new person | Same training row |
| Laptop meets the [physical safeguards standard](physical-safeguards-standard.md) | The new person | Checklist signed off by the security officer |

## Leaver checklist

| Step | Who | Done when |
|---|---|---|
| Remove every account on the last day (same day for an unplanned exit) | Engineering lead (Dummy) | No sign-in works |
| Sign the person out of every session and revoke tokens and keys they created | Engineering lead (Dummy) | Session list is empty |
| Rotate any shared secret they could have seen | Engineering lead (Dummy) | New secrets deployed |
| Collect or wipe company devices | Security officer (Dummy) | Wipe confirmed |
| Note the removal in the audit trail | Security officer (Dummy) | Entry exists |

## Role changes

Treat a move between roles as a leaver step for the old role and a joiner step for the new one, on the same day.

## Access reviews

Every 3 months the security officer compares each system's access list with the current team and roles, removes
anything extra and notes the review in the audit trail.
