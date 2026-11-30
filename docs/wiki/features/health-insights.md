# Health insights

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-07 · Health readings, activity and well-being (`/app/guardian/health`) |
| **Personas** | Guardian (views), Elder (decides whether readings are shared) |
| **Status** | <span class="cc-badge cc-badge--partial">Partially built</span> — all views, rules and consent work; readings are **simulated**, not read from a wearable |
| **Related stories** | CC-84 health summary & body measurements · CC-85 a reading every 30 minutes · CC-86 abnormal-reading alerts · CC-87 elder's health-sharing consent · CC-88 sudden-change detection · CC-89 – CC-92 activity, sleep and mental well-being · CC-93 weight |
| **Last updated** | 2026-10-19 |

</div>

## Overview

**What.** A **Health** section for the guardian with three tabs. **Summary** highlights today's numbers and any unusual readings. **Heart & oxygen** charts heart rate and blood oxygen across the day against Elder's usual range, with every unusual reading explained and a full readings table, plus 30-day weight. **Activity** shows daily goals, how each hour was spent, steps by hour, last night's sleep stages and a 7-day mood view. Readings arrive every 30 minutes from Elder's watch — **only while Elder chooses to share them**.

**Why.** Families worry about the hours between visits. A watch already collects useful signals, but raw data is overwhelming and sharing it without the elder's consent is a privacy failure.

**Business value.** Turns wearable data into a small number of plain-language signals, positions Circle Care for the [Release 3 "Insight & Safety"](../roadmap.md) epics, and demonstrates consent-driven sharing of sensitive data.

!!! warning "Not a medical device"
    Every Health page ends with: *"Demo readings are simulated. In the full product they sync from Elder's watch through Apple Health or Health Connect, only while she chooses to share them. Circle Care isn't a medical device; call 911 in an emergency."* Alert thresholds are a guardian preference; the settings page advises *"Ask Elder's doctor what range is right for her."*

## User journey

1. Guardian taps **Health** (tab bar or side menu). The header reads *"From Elder's watch · new reading every 30 min · last 4:00 PM, next 4:30 PM"* with an **Alert settings** link.
2. **Summary** opens with an attention panel — *"2 unusual readings today"* (e.g. *3:00 AM Blood oxygen low: 89%*; *2:30 PM Heart rate high: 128 bpm*) and **See trend** — or *"All readings in Elder's usual range today"*.
3. **Highlights** cards: Heart rate, Blood oxygen (each with a sparkline and today's range), Resting heart rate, Steps, Stand hours, Walking, Sleep last night, State of mind, Weight (30-day change) and Height · BMI. Cards open the relevant tab.
4. **Heart & oxygen** shows a day stepper (*Today, Yesterday, …* up to 6 days back). The heart-rate chart shades the usual range (50–110 bpm) and marks unusual points; the oxygen chart draws an *"Alert below 92%"* line. Each chart lists its unusual readings with a tag (*High*, *Low*, *Sudden change*).
5. **Show all readings as a table** reveals every reading with time, heart rate, oxygen and a note (*Asleep* or the flag).
6. **Activity** shows three goal rings (stand hours, walking minutes, steps), **How Elder spent today so far** (one coloured block per hour: sleeping, sitting or resting, standing, walking), **Steps by hour**, **Sleep · night before** with stage rows (Awake, REM, Core, Deep) and the 7-hour goal, and **Mental well-being · 7 days** from her check-in moods, with caregiver visits and mindful minutes.
7. If Elder turns sharing off, the page shows **"Elder isn't sharing health readings"** — *"She can turn this back on in her Privacy Center. Medicines, check-ins, the calendar and SOS work as usual."*

<figure markdown="span">
  ![Health summary with an attention panel listing two unusual readings and a grid of highlight cards for heart rate, blood oxygen, resting heart rate, steps, stand hours, walking, sleep, state of mind, weight and height](../assets/screens/health-summary.webp){ loading=lazy }
  <figcaption>Summary: unusual readings first, then highlights.</figcaption>
</figure>

<figure markdown="span">
  ![Heart rate chart with a shaded usual range and a flagged 128 bpm point at 2:30 PM, a blood oxygen chart with a flagged 89 percent point at 3:00 AM, and a 30-day weight chart](../assets/screens/health-vitals.webp){ loading=lazy }
  <figcaption>Heart & oxygen: every unusual reading is labelled and explained.</figcaption>
</figure>

<figure markdown="span">
  ![Activity tab with goal rings, an hour-by-hour day strip, steps by hour, sleep stages and a seven-day mood chart](../assets/screens/health-activity.webp){ loading=lazy }
  <figcaption>Activity, sleep and well-being.</figcaption>
</figure>

<figure markdown="span" class="cc-phone">
  ![Health summary on a phone with stacked highlight cards](../assets/screens/health-summary-mobile.webp){ loading=lazy }
  <figcaption>The same summary on a phone.</figcaption>
</figure>

## Functional details & business rules

### Readings (CC-85)

| Rule | Value | Source |
|---|---|---|
| Interval | Every **30 minutes** by default; guardian can choose 15, 30 or 60 | `settings.vitals.intervalMin` |
| Today | One reading per interval from midnight up to the current slot | `readingsFor()` in `src/lib/health.ts` |
| Past days | A full day; up to 6 days back in the stepper | |
| Asleep | Before 06:30 or from 22:15 | `asleepAt()` |
| Determinism | Each value is computed from the date and time slot, so the same moment always shows the same reading | `noise()` |
| Built-in demo episodes (today) | 03:00 SpO₂ 89% · 14:30 HR 128 · 15:00 HR 104 · 15:30 HR 88 | `episode()` |

### Unusual-reading detection rules (CC-86, CC-88)

Defaults from `DEFAULT_THRESHOLDS`; Guardian can change them under **Settings → Health readings**. Each reading is compared with its own value and with the previous reading.

| Check | Rule (default) | Flag text | Tag | Alert severity |
|---|---|---|---|---|
| Heart rate high | HR **≥ 110** bpm | *Heart rate high: 128 bpm* | High | Warning |
| Heart rate low | HR **≤ 50** bpm **and awake** (ignored while asleep) | *Heart rate low: 48 bpm* | Low | Warning |
| Sudden heart-rate change | \|HR − previous HR\| **≥ 25** bpm — only if not already high or low | *Sudden heart-rate change: 72 → 110 bpm* | Sudden change | Info |
| Blood oxygen low | SpO₂ **< 92%** | *Blood oxygen low: 89%* | Low | Warning |
| Sudden oxygen drop | previous SpO₂ − SpO₂ **≥ 4** points — only if not already low | *Sudden oxygen drop: 97% → 93%* | Sudden change | Info |

### Alert settings {#alert-settings}

| Setting | Default | Options |
|---|---|---|
| New reading every | 30 minutes | 15, 30, 60 |
| Alert if heart rate is above | 110 bpm | 100, 110, 120, 130 |
| …or below (while awake) | 50 bpm | 40, 45, 50, 55 |
| Sudden heart-rate change (between two readings) | 25+ bpm | 15, 20, 25, 30, 40 |
| Alert if blood oxygen is below | 92% | 88, 90, 92, 94 |
| Sudden oxygen drop | 4+ points | 3, 4, 5, 6 |

### Summary calculations

| Metric | Calculation |
|---|---|
| Resting heart rate | Average of today's readings taken while asleep |
| Today's range | Minimum–maximum of today's readings |
| Weight | Simulated weigh-in every 3 days over 30 days (~64.6 kg ≈ 142 lb), shown in pounds with 30-day change |
| Height · BMI | 163 cm (5′4″); BMI = kg ÷ m² to one decimal |
| Age | Current year − birth year (1946) |

### Activity, sleep and mood (CC-89 – CC-92)

| Element | Rule / goal |
|---|---|
| Daily goals | Stand **10 hours** · walk **30 minutes** · **4,000 steps** · sleep **7 hours** (`GOALS`) |
| Hour blocks | Each hour is *Sleeping* (before 06:00, from 22:00), *Walking* (10:00 and 14:00 walks), *Standing* (7:00, 12:00, 18:00) or *Sitting or resting* |
| Stand hour | An awake hour with standing or walking, or enough movement |
| Sleep | In bed 22:15, up 06:30, cycling Core → Deep → Core → REM, with occasional awakenings |
| Mood | From the face Elder taps in *My day* on her home (CC-142), while she shares check-ins. Older days fall back to the face on that day's "I'm OK" check-in. She can always skip it. |
| Mindful minutes | Simulated, 5–20 per day |

| Check-in face | Mood label | Value |
|---|---|---|
| 😊 | Pleasant | +2 |
| 🙂 | Slightly pleasant | +1 |
| 😌 | Calm | +1 |
| 😐 | Neutral | 0 |
| 😕 | Slightly unpleasant | −1 |
| 😢 | Unpleasant | −2 |
| (none) | No check-in mood | not plotted |

### Daily check-ins in Health (CC-143, Sprint 12) {#wellbeing}

The **Summary** tab ends with a *Daily check-ins · 7 days* panel: one column per day, oldest first, with the face she tapped, a water bar against the goal and three meal dots. The header shows average glasses a day and how many of the 7 days have meals logged. The guardian home's **Check-in** tile adds today's line, for example *"Feeling good · 4 glasses · 2 of 3 meals"*. This panel shows even when Elder isn't sharing watch readings, because it's a separate choice.

| Rule | Value |
|---|---|
| Who sees it | Guardian only, and only while Elder shares check-ins and hasn't paused all sharing (`wellbeing: read`). Family members and paid caregivers never see it. |
| Not shared | The panel says Elder isn't sharing them (or has paused sharing) and that her "I'm OK" check-in still reaches Guardian. The mood trend shows no faces. |
| No meals for 2 days | When yesterday and the day before have no meals logged, she logged at least one meal in the five days before (so someone who never uses meal check-ins is never flagged), neither day is private, and both days were fully shared (sharing wasn't off or paused at any point since the day before yesterday began), Guardian gets one gentle note that day from 9 AM: *"Elder hasn't logged meals for 2 days. A quick call might help."* Only while shared. |
| A blank day | Not a problem on its own: she adds these when she wants to. |
| Private days | A day Elder started while not sharing shows a dash in the 7-day grid and isn't counted in the averages. The dashboard tile says *"Daily check-in not shared today"* and State of mind says *"Not shared today"*, with no counts. |
| Access log | Opening the panel or the dashboard line writes *"viewed daily check-ins"* (once per 10 minutes). |

## Permissions & privacy

| Resource | Read | Write |
|---|---|---|
| `vitals` | elder; guardian **only while `shareWithGuardian` is on** | guardian (thresholds) |
| `wellbeing` (CC-143) | elder; guardian **only while `dailyLog.shareWithGuardian` is on and sharing isn't paused** | elder |

Family members and professional caregivers can **never** see health readings, on or off shift.

!!! note "Elder decides (CC-87)"
    Only Elder can switch **Share health readings with Guardian** in her Privacy Center (`setHealthSharing` refuses anyone else and logs a `denied` entry). When it is off, the guardian loses the Health page, the Home tile and health alerts — but medicines, check-ins, the calendar and SOS are unaffected. Each change is written to the access log as *"health sharing (on/off)"*.

Opening Health writes *"viewed health readings"* to the access log. Alerts carry the reading in the in-app detail only.

## Notifications

Daily check-ins (CC-143): when Elder turns check-in sharing off or on, Guardian gets *Update from Circle Care* with *"Elder stopped sharing her feeling, water and meal check-ins. Her “I'm OK” check-in works as before."* or *"Elder is sharing her daily check-ins with you again."* The no-meals note uses the same generic title.


| Trigger | Recipient | Severity | Lock-screen text | In-app detail |
|---|---|---|---|---|
| Unusual reading (only if shared) | Guardian | Warning (high/low) · Info (sudden change) | Circle Care health notice | Heart rate high: 128 bpm at 2:30 PM. Open Health to see the trend. |
| Elder turns sharing off | Guardian | Info | Update from Circle Care | Elder stopped sharing her health readings. Her medicines, check-ins and SOS still work as before. |
| Elder turns sharing on | Guardian | Info | Update from Circle Care | Elder is sharing her health readings with you again. |

Each reading raises at most one alert per metric (de-duplicated by `vital-<metric>-<time>`).

## Accessibility

- Every chart has a title and an alternative: the readings **table** for vitals; `role="img"` summaries for the day strip and sleep stages (e.g. *"Hours: 6 sleeping, 7 sitting or resting…"*); goal rings are `role="meter"` with values.
- Unusual readings use a reserved red **plus** a text label and a tag — never colour alone.
- Chart colours come from a validated categorical palette (comments in `Health.tsx`).
- `/app/guardian/health` passes axe-core.

## Data captured

| Data | Where | Notes |
|---|---|---|
| Height, birth year, device name | `State.health` | 163 cm, 1946, "Elder's watch" |
| Presenter overrides | `State.health.overrides[]` | `{at, hr?, spo2?, addedAt}` from *Simulate…* controls |
| Thresholds, interval, sharing choice | `Settings.vitals` | |
| Readings, activity, sleep, weight | **Not stored** | Computed on demand from date and time |

## Edge cases & error states

| Situation | Behaviour |
|---|---|
| Sharing off | Guardian sees the *isn't sharing* screen; Home tile hidden; no alerts |
| Very early in the day | Few readings; summary still renders |
| Presenter *Simulate a sudden heart-rate change* | Latest reading +38 bpm → high and/or sudden-change alert |
| Presenter *Simulate a low blood-oxygen reading* | Latest reading set to 88% → low-oxygen alert |
| Low heart rate while asleep | Not flagged by design |

## Test coverage

| Type | Test |
|---|---|
| Unit — `health.test.ts` | One reading per 30 minutes up to now · honours a different interval · whole day for past days · deterministic · applies presenter overrides · next-reading time · flags high and low HR · no low-HR flag while asleep · sudden change inside the normal range · ignores small changes · low oxygen and sudden drop · uses the guardian's thresholds · finds the built-in demo episodes · activity accounts for every hour · continuous night of sleep · mood mapping · BMI and resting HR · guardian and elder only · guardian loses access when sharing is off |
| Unit — `everyday.test.ts` (CC-143) | Guardian reads check-ins only while shared · only Elder changes the choice · pausing all sharing hides them · one no-meals note after 2 days, none while not shared · generic lock-screen titles · seven-day view |
| E2E | *CC-84/85/86/89-92 guardian Health: summary, vitals, table, activity* · *CC-86 a sudden heart-rate change alerts the guardian* · *CC-87 Elder controls whether Guardian sees health readings* |
| Accessibility | `/app/guardian/health` |

## Known limitations & production gaps

| In the prototype | In production (planned) |
|---|---|
| Readings are generated by formula | HealthKit (iOS) / Health Connect (Android) sync through native apps ([R2 watch companion & health sync](../roadmap.md)) |
| Fixed thresholds per circle | Clinician-informed personal baselines; trend alerts ([R3](../roadmap.md)) |
| No fall detection | Wearable fall detection, inactivity monitoring ([R3](../roadmap.md)) |
| No reports | Doctor-visit report PDF; weekly AI health summary that **must not diagnose** ([R3](../roadmap.md)) |
| Data computed in the browser | Health data stored only in a BAA-covered backend, encrypted at rest |
| Regulatory position informal | Review whether any feature makes Circle Care a medical device (FDA) before adding interpretation |

## Related pages

- [Privacy Center](privacy-center.md#health-sharing) — the sharing switch
- [Guardian dashboard & approvals](guardian-dashboard-and-approvals.md)
- [Alerts & notifications](alerts-and-notifications.md)
- [Roadmap — Release 3](../roadmap.md#release-3-insight-safety)
