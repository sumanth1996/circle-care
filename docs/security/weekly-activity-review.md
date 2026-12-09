# Weekly security activity review (CC-349)

Status: Draft, version 1.0, Sprint 46 (Dec 8, 2026 PT). Owner: Security officer (Dummy). Not legal advice.

Once a week, someone in the security officer role reads what the audit trail recorded about sign-ins and account
safety, looks for anything unusual, and marks the review done (45 CFR 164.308(a)(1)(ii)(D), information system
activity review).

## Run it

```
npm run security:review
```

It reads the last 7 days of the audit trail (`--days 14` reads more) and prints, for each group, a count and the most
recent five events, in Pacific time:

| Group | Audit actions |
|---|---|
| Sign-ins locked | `auth.locked`, `mfa.locked` |
| Wrong passwords | `auth.failed` |
| Wrong sign-in codes | `auth.mfa_failed` |
| Two-step sign-in resets | `mfa.reset_requested`, `mfa.reset_wait_started`, `mfa.reset_cancelled`, `mfa.reset_completed` |
| Rate limits hit | `ratelimit.exceeded` |
| Password resets | `password.reset_requested`, `password.reset` |
| Non-test data blocked | `nonprod.blocked` |

People are masked the same way as the audit export (`npm run audit:export`): an account shows as the first 8
characters of its id, never a name, email or full number, and the review refuses to print anything that looks like an
unmasked number.

The first line says when the last review was done and by which role. It says **Overdue** when there has been no review
in the last 14 days.

## Mark it reviewed

When you've read it and followed up anything unusual:

```
npm run security:review -- --mark-reviewed --reviewer "Security officer (Dummy)"
```

This writes one `security.reviewed` event to the audit trail with the reviewer's role and the number of events read.
The reviewer is a role, not a person's email; the command refuses an email or a number. It changes nothing else.

## What to look for

- Several accounts locked from one place in a short time: a guessing attack. Check rate limits held.
- A two-step reset that completed without the person expecting it: contact them through the app.
- Any `nonprod.blocked` in production: someone tried real data in a test environment.
- Anything unusual becomes an incident under the [incident response runbook](34-incident-response-runbook.md).
