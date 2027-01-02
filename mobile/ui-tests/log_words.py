"""Looks for a word of the circle in the app's log: log_words.py <words> <log file>...

Each file is `log show --style ndjson` for the app. Lines that Apple's test library wrote from inside the app are counted
but don't fail; anything else that holds a word does.
"""
import json
import re
import sys
from collections import Counter

words = re.compile(sys.argv[1])
lines, tests, others = 0, 0, Counter()
for name in sys.argv[2:]:
    for line in open(name, errors="replace"):
        if not line.startswith("{"):
            continue
        entry = json.loads(line)
        if "eventMessage" not in entry:
            continue
        sender = (entry.get("senderImagePath") or "?").rsplit("/", 1)[-1]
        test = sender.startswith("XCT")
        lines += not test
        if words.search(entry["eventMessage"] or ""):
            if test:
                tests += 1
            else:
                others[sender, (entry.get("subsystem") or "-")] += 1
print(f"{lines} lines in the app's log")
print(f"{tests} lines from Apple's test library name a medicine the test looked for")
if not lines:
    sys.exit("error: the app's log couldn't be read")
for (sender, subsystem), n in others.most_common(10):
    print(f"error: a word of the circle is in {n} log lines from {sender} ({subsystem})")
if others:
    sys.exit(1)
print("No word of the circle in the app's log")
