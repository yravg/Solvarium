# F142 — Rates to Schedule

## What it is for

Convert validated vessel/crew production rates (e.g., joints per production hour, pipeline `km`, and `Joint m`) into updated schedule durations and feed them cleanly into the open schedule.

## When a planner uses it

- Translating observed offshore pipelay or installation productivity from **`F141 Rate dashboard`** into realistic remaining durations.
- Testing how a P50 vs P80 production rate profile affects line completion dates.
- Keeping a traceable audit record of which vessel profile and line drove each duration update.

## Step-by-step

1. Open **`Rates to schedule (F142)`** via **`Ctrl+K` → `F142`**.
2. Select the target vessel **`Profile`** and **`line`**.
3. Verify the scope quantities (**`km`**, **`Joint m`**) and chosen production rate (**`jts / prod h`**).
4. Review the calculated duration impact and send/keep the rate feed for the schedule.
5. Re-run **`F9`** on the main schedule to confirm the updated finish date.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Global Change / Manual Duration Recalculation from Production Rates** |
| MS Project | **Manual Task Duration Update from Quantity / Rate Sheet** |
| Spider Project | **Volume / Productivity-Driven Duration Calculation** |

## Common problems

- **"Not saved" / refused message.** Ensure your user role has write permission and that a valid profile and positive production rate are entered.
- **Duration did not change on the Gantt.** Confirm you committed the rate feed and pressed **`F9`** to recalculate CPM dates.
