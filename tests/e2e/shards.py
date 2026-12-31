"""Sprint 63, CC-620: which parallel shard of Browser tests runs each browser suite.

Browser tests runs as four jobs side by side (E2E_SHARD=1..4, E2E_SHARDS=4), each with the same steps. retry.py asks
this file whether a suite belongs to the job it is in, and skips it there if not, so every suite still runs exactly
once per run. The split follows how long each suite took on Dec 21, 2026 (about 79 minutes in one job):

  1  e2e.py and the first half of the scenario suites, plus any suite not listed here      about 21 minutes
  2  the second half of the scenario suites                                                 about 21 minutes
  3  sprint41_longtext.py (12 min) and darkmode.py (6 min)                                   about 18 minutes
  4  textsizes.py (11 min), a11y.py (8 min) and accounts.py, with the server                about 20 minutes

A new suite that nobody lists runs in shard 1, so it is never dropped. Without E2E_SHARD (a local run) every suite runs.

    python tests/e2e/shards.py --self-test        (checks this file's own logic)
    python tests/e2e/shards.py --list 2           (the suites shard 2 runs, from the workflow)
"""
import os
import re
import sys

SHARDS = 4
DEFAULT = 1
ASSIGN = {
    # Shard 2: the second half of the scenario suites, in the workflow's order.
    **{s: 2 for s in [
        "sprint41_guardian.py", "sprint41_caregiver.py", "sprint41_elder.py", "sprint41_platform.py",
        "sprint44_logo.py", "sprint45.py", "sprint46.py", "sprint47.py", "sprint48.py", "sprint49.py",
        "sprint50.py", "sprint51.py", "sprint52.py", "sprint53.py", "sprint54.py", "sprint55.py",
        "sprint56.py", "sprint57.py", "sprint58.py", "sprint59.py", "sprint60.py", "sprint61.py", "sprint62.py",
        "sprint65.py", "sprint66.py", "sprint67.py", "sprint68.py", "sprint71.py",
    ]},
    # Shard 3: the two long whole-site sweeps that need only the static build.
    "sprint41_longtext.py": 3,
    "darkmode.py": 3,
    # Shard 4: the other whole-site sweeps, and the suites that need the real server.
    "textsizes.py": 4,
    "a11y.py": 4,
    "accounts.py": 4,
    "sprint69.py": 4,
    "sprint70.py": 4,
}


def shard_of(suite: str) -> int:
    """The shard a suite runs in: its listed shard, or shard 1."""
    return ASSIGN.get(os.path.basename(suite), DEFAULT)


def runs_here(suite: str, env: "dict | None" = None) -> bool:
    """Whether this job runs the suite. With no E2E_SHARD set, every suite runs."""
    env = os.environ if env is None else env
    shard = env.get("E2E_SHARD", "").strip()
    if not shard:
        return True
    return shard_of(suite) == int(shard)


def workflow_suites(path: str) -> list:
    """The suites Browser tests runs through retry.py, in order, from the workflow file."""
    with open(path) as f:
        return re.findall(r"retry\.py tests/e2e/(\w+\.py)", f.read())


def self_test() -> int:
    on = lambda n: {"E2E_SHARD": str(n)}
    checks = [
        (runs_here("tests/e2e/sprint30.py", {}), "with no shard set, every suite runs"),
        (runs_here("tests/e2e/e2e.py", on(1)) and not runs_here("tests/e2e/e2e.py", on(2)), "e2e.py runs in shard 1 only"),
        (shard_of("tests/e2e/sprint99_new.py") == 1, "a suite nobody listed runs in shard 1"),
        (shard_of("sprint62.py") == 2 and shard_of("sprint41_longtext.py") == 3 and shard_of("a11y.py") == 4, "listed suites go to their shard"),
        (sum(runs_here("x/textsizes.py", on(n)) for n in range(1, SHARDS + 1)) == 1, "a suite runs in exactly one shard"),
        (set(ASSIGN.values()) <= set(range(1, SHARDS + 1)), "every listed shard exists"),
    ]
    bad = [name for ok, name in checks if not ok]
    for name in bad:
        print(f"FAIL  {name}")
    print(f"shards.py self-test: {len(checks) - len(bad)} of {len(checks)} passed")
    return 1 if bad else 0


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--self-test":
        sys.exit(self_test())
    if len(sys.argv) > 2 and sys.argv[1] == "--list":
        wf = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".github", "workflows", "browser-tests.yml")
        for s in workflow_suites(wf):
            if shard_of(s) == int(sys.argv[2]):
                print(s)
        sys.exit(0)
    print(__doc__)
