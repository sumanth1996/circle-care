# Launch readiness scorecard

How ready the Circle Care website is for its Christmas launch, area by area. Circle Care is a concept product: every person and record in it is fictional, and nothing here is legal advice.

!!! info "As of Dec 7, 2026, 7:50 PM PT"
    **On track, with 4 things to fix before the release candidate on Dec 23.** Scope is 72% done and fits one more sprint. Every time on this page is Pacific (PT).

| Code freeze | Release candidate | Live |
|---|---|---|
| Mon Dec 21, 2026 | Wed Dec 23, 2026 | Fri Dec 25, 2026 |

## Scorecard by area

| Area | Status | Where it stands | What's left |
|---|---|---|---|
| Features and scope | On track | 35 of 49 Christmas stories done, 133 of 185 points (72%) | 9 Ready stories (30 points) and 5 still in refinement (22 points) |
| Tests and CI | At risk | 1,880 unit and API tests pass; 44 browser suites and 2 accessibility passes run on every pull request | One browser check failed on main after a docs-only merge and is being fixed; checks don't yet block a merge |
| Accessibility | On track | axe audit on every screen; 200% text and 40% longer text checks in CI | Smallest labels to 12px (CC-341); screens that break with longer text (CC-343) |
| Performance | Ready | Homepage downloads 213 KB gzipped, 94% of its 227 KB budget, checked on every pull request | 14 KB of headroom: new homepage features need to stay small |
| Security | At risk | Two-step sign-in, lockout, AES-256-GCM encryption, HSTS and a strict content policy | A routing library security update; required checks on main |
| Privacy and security safeguards (technical self-check) | Partial | 25 safeguards checked: 6 covered, 12 partial, 7 gaps | 5 gap stories are ready to build; the rest need a privacy review or come after launch |
| Docs and wiki | At risk | 39 feature pages, architecture, security and research docs | Release notes, traceability and roadmap to cover Sprints 13 to 45 |
| Release operations | On track | One branch per sprint, a full QA round before every merge | Production hosting is a placeholder |
| Legal and pricing | Parked | Placeholders only | Website claim wording, counsel review, vendor agreements and pricing come later |

## Launch blockers before Dec 23

1. **Main is green.** Fix the browser check that failed on Dec 7.
2. **Routing library update.** Move react-router to its fixed release and rerun every suite.
3. **Required checks on main.** No change merges unless every check passes.
4. **Release notes.** Bring them up to Sprint 45.

## How this was measured

- Story counts come from the product backlog, Christmas website release, read Dec 7, 2026, 7:40 PM PT.
- Tests, build, bundle size and the dependency audit ran on main at commit `367cd8c`.
- CI results are GitHub Actions runs on main ([Browser tests](https://github.com/sumanth1996/circle-care/actions/workflows/browser-tests.yml)).
- The safeguards self-check is a technical review of the code, not a legal compliance assessment. See [Security & privacy](architecture/security-and-privacy.md) and [Quality & testing](architecture/quality-and-testing.md).
