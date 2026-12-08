# Launch readiness scorecard

How ready the Circle Care website is for its Christmas launch, area by area. Circle Care is a concept product: every person and record in it is fictional, and nothing here is legal advice.

!!! info "As of Dec 7, 2026, 9:00 PM PT"
    **On track, with 2 things to finish before the release candidate on Dec 23.** Scope is 72% done and fits one more sprint. Every time on this page is Pacific (PT).

| Code freeze | Release candidate | Live |
|---|---|---|
| Mon Dec 21, 2026 | Wed Dec 23, 2026 | Fri Dec 25, 2026 |

## Scorecard by area

| Area | Status | Where it stands | What's left |
|---|---|---|---|
| Features and scope | On track | 35 of 49 Christmas stories done, 133 of 185 points (72%) | 9 Ready stories (30 points) and 5 still in refinement (22 points) |
| Tests and CI | On track | 1,890 unit and API tests pass; 44 browser suites, 2 accessibility passes and the Quality gates check (lint, types, coverage floor, dependency audit) run on every pull request | Checks don't yet block a merge: branch protection on main waits on the owner's OK |
| Accessibility | On track | axe audit on every screen; 200% text and 40% longer text checks in CI | Smallest labels to 12px (CC-341); screens that break with longer text (CC-343) |
| Performance | Ready | Homepage downloads 213 KB gzipped, 94% of its 227 KB budget, checked on every pull request | 14 KB of headroom: new homepage features need to stay small |
| Security | On track | Two-step sign-in, lockout, AES-256-GCM encryption, HSTS and a strict content policy; the dependency audit finds no high or critical advisories | Required checks on main |
| Privacy and security safeguards (technical self-check) | Partial | 25 safeguards checked: 6 covered, 12 partial, 7 gaps | 5 gap stories are ready to build; the rest need a privacy review or come after launch |
| Docs and wiki | At risk | 39 feature pages, architecture, security and research docs | Traceability and roadmap to cover Sprints 13 to 45 (release notes done Dec 8) |
| Release operations | On track | One branch per sprint, a full QA round before every merge | Production hosting is a placeholder |
| Legal and pricing | Parked | Placeholders only | Website claim wording, counsel review, vendor agreements and pricing come later |

## Launch blockers before Dec 23

1. ~~**Main is green.**~~ Done Dec 7, 8:42 PM PT: the flaky safe-word browser test was fixed.
2. ~~**Routing library update.**~~ Done: react-router moved to its fixed release, and every suite passed.
3. **Required checks on main.** The Quality gates and Browser tests checks run on every pull request; making them required waits on the owner's OK.
4. ~~**Release notes.**~~ Done Dec 8: [release notes](product/release-notes.md) now cover every merged sprint through Sprint 45.

## How this was measured

- Story counts come from the product backlog, Christmas website release, read Dec 7, 2026, 7:40 PM PT.
- Tests, build, bundle size and the dependency audit ran on main at commit `367cd8c`.
- CI results are GitHub Actions runs on main ([Browser tests](https://github.com/sumanth1996/circle-care/actions/workflows/browser-tests.yml)).
- The safeguards self-check is a technical review of the code, not a legal compliance assessment. See [Security & privacy](architecture/security-and-privacy.md) and [Quality & testing](architecture/quality-and-testing.md).
