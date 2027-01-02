#!/bin/bash
# Builds Circle Care for an iPhone simulator, uses it like a person (CircleCareUITests.swift), and looks for anything it
# shouldn't do: a network connection, or a readable word of the circle in its files or its log. Runs on a Mac with Xcode.
# Pictures go to ui-tests/out/pictures; everything else goes to a new folder of its own.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
PICTURES="$PWD/ui-tests/out/pictures"; mkdir -p "$PICTURES"
WORK=$(mktemp -d)
APP_ID=com.sumanthbalijepalli.circlecare
WORDS='Lisinopril|Metformin|Atorvastatin|Vitamin D3|blood pressure|cholesterol'

echo "::group::Simulator"
xcodebuild -version
PHONE=$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = []
for runtime, devices in json.load(sys.stdin)["devices"].items():
    m = re.search(r"iOS-(\d+)-(\d+)", runtime)
    if m:
        found += [((int(m[1]), int(m[2])), re.fullmatch(r"iPhone \d+ Pro", d["name"]) is not None, d["name"], d["udid"]) for d in devices if d["name"].startswith("iPhone")]
best = max(found)
print(best[2], "iOS", *best[0], file=sys.stderr)
print(best[3])')
echo "::endgroup::"
[ -n "$PHONE" ] || exit 1

echo "::group::Build"
xcodebuild build-for-testing -workspace ios/CircleCare.xcworkspace -scheme CircleCare -configuration Release \
  -destination "id=$PHONE" -derivedDataPath build/ui -quiet || exit 1
echo "::endgroup::"

# The next medicine time comes soon in this time zone (next_dose.py), with room for the tests before it.
read -r ZONE NEXT_DOSE < <(python3 ui-tests/next_dose.py "${MINUTES_BEFORE_DOSE:-14}")
sudo systemsetup -settimezone "$ZONE" > /dev/null 2>&1 || sudo ln -sf "/var/db/timezone/zoneinfo/$ZONE" /etc/localtime
echo "Time zone $ZONE, now $(date), next medicine at $(date -r "$NEXT_DOSE")"

xcrun simctl boot "$PHONE" || true
xcrun simctl bootstatus "$PHONE" -b > /dev/null
echo "In the simulator it is $(xcrun simctl spawn "$PHONE" date)"
# A phone whose owner has set up Face ID.
xcrun simctl spawn "$PHONE" notifyutil -s com.apple.BiometricKit.enrollmentChanged 1
xcrun simctl spawn "$PHONE" notifyutil -p com.apple.BiometricKit.enrollmentChanged

# Every connection the app opens while it runs, looked for twice a second.
: > "$WORK/connections.txt"; : > "$WORK/looks.txt"
( while true; do
    for p in $(pgrep -f "CircleCare.app/CircleCare"); do echo x >> "$WORK/looks.txt"; lsof -nP -a -p "$p" -i 2>/dev/null | tail -n +2 >> "$WORK/connections.txt"; done
    sleep 0.5
  done ) &
WATCH=$!
trap 'kill $WATCH 2>/dev/null' EXIT

FAILED=0
run() { # a name for the results, then the tests
  local name=$1; shift
  TEST_RUNNER_NEXT_DOSE=$NEXT_DOSE xcodebuild test-without-building -workspace ios/CircleCare.xcworkspace -scheme CircleCare \
    -destination "id=$PHONE" -derivedDataPath build/ui -resultBundlePath "$WORK/$name.xcresult" -parallel-testing-enabled NO "$@" > "$WORK/$name.log" 2>&1
  local result=$?
  grep -E "^Test Case.*(passed|failed)|error:|^FOUND|APPLE'S CHECK|REMINDER" "$WORK/$name.log"
  if [ $result -ne 0 ]; then FAILED=1; echo "$name didn't pass"; tail -15 "$WORK/$name.log"; fi
  xcrun xcresulttool export attachments --path "$WORK/$name.xcresult" --output-path "$WORK/$name-files" > /dev/null && python3 ui-tests/keep_pictures.py "$WORK/$name-files" "$PICTURES"
}
T=-only-testing:CircleCareUITests/CircleCareUITests
run day $T/test1_openingAndTheLock $T/test2_eldersDay $T/test3_guardianSeesIt $T/test4_appSwitcherShowsTheCover
run reminders $T/test6_remindersWithTheAppClosed
run lock $T/test5_locksAfterFiveMinutes
run reading $T/test7_largestTextAndApplesCheck

echo "What the app left on the phone"
DATA=$(xcrun simctl get_app_container "$PHONE" "$APP_ID" data)
find "$DATA" -type f | sed "s#$DATA/##"
if [ ! -s "$DATA/Documents/circle.bin" ]; then echo "error: the saved circle is missing"; FAILED=1; fi
if LC_ALL=C grep -raEq "$WORDS" "$DATA"; then echo "error: a readable word of the circle is in the app's files"; LC_ALL=C grep -raEl "$WORDS" "$DATA"; FAILED=1; else echo "No readable word of the circle in the app's files"; fi
xcrun simctl spawn "$PHONE" log show --last 60m --style compact --predicate 'process == "CircleCare"' > "$WORK/app-log.txt" 2>/dev/null
echo "$(wc -l < "$WORK/app-log.txt") lines in the app's log"
if grep -Eq "$WORDS" "$WORK/app-log.txt"; then echo "error: a word of the circle is in the app's log"; grep -E "$WORDS" "$WORK/app-log.txt" | head -3 | cut -c1-200; FAILED=1; else echo "No word of the circle in the app's log"; fi
echo "Looked at the running app's connections $(wc -l < "$WORK/looks.txt") times"
if [ ! -s "$WORK/looks.txt" ]; then echo "error: the running app was never found"; FAILED=1; fi
if [ -s "$WORK/connections.txt" ]; then echo "error: the app opened a connection"; sort -u "$WORK/connections.txt" | head; FAILED=1; else echo "The app opened no network connection"; fi

# Delete the app and install it again: nothing of the old circle may come back.
xcrun simctl uninstall "$PHONE" "$APP_ID"
run reinstall -only-testing:CircleCareUITests/AfterReinstallTests

ls "$PICTURES"
exit $FAILED
