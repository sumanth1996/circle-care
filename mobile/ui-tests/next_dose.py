"""Picks the time zone in which one of the demo's medicine times comes soonest, but not too soon to set it up.

The demo's medicines are at 8:00 AM, 12:30 PM, 6:00 PM and 9:00 PM. Nothing in the app or the computer's clock changes:
somewhere in the world it is always a few minutes to one of them. Prints "<zone> <seconds since 1970>".
"""
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

NOT_BEFORE = int(sys.argv[1]) if len(sys.argv) > 1 else 15
ZONES = ["America/Los_Angeles", "America/Denver", "America/Chicago", "America/New_York", "America/St_Johns", "America/Sao_Paulo",
         "Atlantic/Azores", "Europe/London", "Europe/Paris", "Africa/Cairo", "Europe/Moscow", "Asia/Tehran", "Asia/Dubai", "Asia/Kabul",
         "Asia/Karachi", "Asia/Kolkata", "Asia/Kathmandu", "Asia/Dhaka", "Asia/Yangon", "Asia/Bangkok", "Asia/Shanghai",
         "Australia/Eucla", "Asia/Tokyo", "Australia/Darwin", "Australia/Brisbane", "Pacific/Noumea", "Pacific/Auckland",
         "Pacific/Chatham", "Pacific/Honolulu", "America/Anchorage", "Pacific/Marquesas"]
demo = (Path(__file__).resolve().parents[2] / "src/data/demo.ts").read_text()
times = sorted({t for line in re.findall(r"times: \[([^\]]*)\]", demo) for t in re.findall(r'"(\d\d:\d\d)"', line)})
now = datetime.now(timezone.utc)
best = None
for zone in ZONES:
    here = now.astimezone(ZoneInfo(zone))
    # Never the first medicine of the day, so Elder's day always has something behind it and something to come.
    for t in times[1:]:
        h, m = map(int, t.split(":"))
        due = here.replace(hour=h, minute=m, second=0, microsecond=0)
        wait = due - here
        if timedelta(minutes=NOT_BEFORE) <= wait and (best is None or wait < best[0]):
            best = (wait, zone, due)
print(best[1], int(best[2].timestamp()))
