"""Sprint 46, CC-377: run a browser suite, and once more if it fails, so a flaky suite is named and not hidden.

    python tests/e2e/retry.py tests/e2e/sprint45.py        (in browser-tests.yml, in place of python tests/e2e/X.py)
    python tests/e2e/retry.py --self-test                  (checks this file's own logic, no browser)

With E2E_SHARD set (Sprint 63, CC-620), a suite that belongs to another parallel shard is skipped; see shards.py.

  - Pass on the first run: nothing changes.
  - Fail, then pass: the step passes, but the suite is named FLAKY in a ::warning and in the run's summary, with
    both results, and the first run's whole output is kept in tests/e2e/out/flaky/<suite>-first-run.log (uploaded
    with the screenshots), so someone can fix the cause.
  - Fail twice: a real failure. The step fails with the second run's exit code, and both outputs are in the log.

Only a failed suite runs again, so a green run takes no longer. A suite that keeps failing adds one extra run of
that suite, never more. FLAKY_RETRY=0 turns the second run off (for a quick local check).
"""
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
FLAKY_DIR = os.path.join(HERE, "out", "flaky")


def verdict(first: int, second: "int | None") -> str:
    """pass, flaky or fail, from the exit codes of the first run and the second (None when there was no second)."""
    if first == 0:
        return "pass"
    if second is None:
        return "fail"
    return "flaky" if second == 0 else "fail"


def summary_lines(suite: str, first: int, second: "int | None", t1: float, t2: "float | None") -> list:
    v = verdict(first, second)
    if v == "pass":
        return []
    one = f"first run failed (exit {first}, {t1:.0f}s)"
    two = "no second run" if second is None else f"second run {'passed' if second == 0 else f'failed (exit {second})'} ({t2:.0f}s)"
    head = "FLAKY" if v == "flaky" else "FAILED twice"
    return [f"- **{head}: {suite}**: {one}; {two}."]


def run_once(cmd: list) -> "tuple[int, str, float]":
    t = time.monotonic()
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    out = []
    for line in p.stdout:  # stream it, so the run's log reads as before
        sys.stdout.write(line)
        out.append(line)
    p.wait()
    return p.returncode, "".join(out), time.monotonic() - t


def main(argv: list) -> int:
    if len(argv) < 2:
        print("usage: retry.py tests/e2e/<suite>.py [args...]", file=sys.stderr)
        return 2
    if argv[1] == "--self-test":
        return self_test()
    cmd = [sys.executable] + argv[1:]
    suite = os.path.basename(argv[1])
    # Sprint 63, CC-620: Browser tests runs in parallel shards; a suite runs only in its own (see shards.py).
    from shards import runs_here, shard_of
    if not runs_here(suite):
        print(f"{suite} runs in shard {shard_of(suite)} of this run, not in shard {os.environ.get('E2E_SHARD')}. Skipped here.")
        return 0
    first, out1, t1 = run_once(cmd)
    if first == 0:
        return 0
    second = t2 = None
    if os.environ.get("FLAKY_RETRY", "1") != "0":
        os.makedirs(FLAKY_DIR, exist_ok=True)
        stem = os.path.splitext(suite)[0]
        with open(os.path.join(FLAKY_DIR, f"{stem}-first-run.log"), "w") as f:
            f.write(out1)
        print(f"\n--- {suite} failed (exit {first}). Running it once more to tell a flaky suite from a real failure. ---\n", flush=True)
        second, _, t2 = run_once(cmd)
    v = verdict(first, second)
    lines = summary_lines(suite, first, second, t1, t2)
    if v == "flaky":
        print(f"::warning title=Flaky suite::{suite} failed, then passed when run again. The first run's log is in tests/e2e/out/flaky/.")
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path and lines:
        with open(path, "a") as f:
            f.write("\n".join(lines) + "\n")
    return 0 if v == "flaky" else (second if second else first)


def self_test() -> int:
    checks = [
        (verdict(0, None) == "pass", "a first pass is a pass"),
        (verdict(1, 0) == "flaky", "fail then pass is flaky"),
        (verdict(1, 1) == "fail", "two failures is a real failure"),
        (verdict(1, None) == "fail", "a failure with no second run is a failure"),
        (summary_lines("x.py", 0, None, 1, None) == [], "a pass adds nothing to the summary"),
        ("FLAKY: x.py" in summary_lines("x.py", 1, 0, 3, 4)[0], "a flaky suite is named"),
        ("FAILED twice: x.py" in summary_lines("x.py", 1, 2, 3, 4)[0], "a real failure is named"),
        ("exit 1" in summary_lines("x.py", 1, 0, 3, 4)[0] and "passed" in summary_lines("x.py", 1, 0, 3, 4)[0], "both results are shown"),
    ]
    bad = [name for ok, name in checks if not ok]
    for name in bad:
        print(f"FAIL  {name}")
    print(f"retry.py self-test: {len(checks) - len(bad)} of {len(checks)} passed")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
