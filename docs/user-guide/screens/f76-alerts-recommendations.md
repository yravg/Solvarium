# F76 — Alerts and Recommendations

## What it is for

Log schedule disruptions (supplier delays, weather events, crew shortages, pasted emails), track automated rule alerts, inspect their schedule impact, and review recommended recovery options.

## When a planner uses it

- Logging a field disruption email or site delay immediately so its impact on downstream milestones is quantified.
- Reviewing automated **`Rule alerts`** (missed deadlines, negative float, resource overloads, out-of-sequence tasks).
- Comparing recovery recommendations before editing the live schedule.

## Step-by-step

1. Open **`Alerts and recommendations (F76)`** via **`Ctrl+K` → `F76`**.
2. On the **`Alerts`** tab, describe a disruption under **`New alert`** (or paste an email in the **`E-mail inbox`** tab) and click **`Create alert`**.
3. Switch to **`Rule alerts`** to see automatic schedule health warnings triggered by your current plan.
4. Select any open alert and click **`Recommendations`** to inspect recovery options, or **`Chart`** to visualize the impact.
5. Toggle **`Show resolved and dismissed`** when auditing past disruptions for delay claims or lessons learned.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Project Thresholds & Issues (Project → Issues / Thresholds)** |
| MS Project | **Task Inspector Warnings** |
| Spider Project | **Alerts, Disruption Log & Recovery Recommendations** |

## Common problems

- **Alert list shows `0 open`.** Either your schedule currently has no manual alerts logged, or resolved alerts are hidden—click **`Create alert`** or tick **`Show resolved and dismissed`**.
- **Rule alerts do not reflect recent edits.** Press **`F9`** to recalculate CPM so rule checks refresh against the latest dates and float.
