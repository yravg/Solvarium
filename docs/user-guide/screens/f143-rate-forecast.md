# F143 — Rate Forecast

## What it is for

Monitor live production momentum (**`3-day average`**, **`Rolling 7`**, and **`Earned`** vs planned progress), trigger **`Below the P10: alarm`** early warnings, and send updated actuals drafts (actual start, `% complete`, remaining days) to the schedule.

## When a planner uses it

- Spotting production slowdowns immediately when the **`3-day average`** drops below the historical **`P10`** alarm threshold.
- Forecasting remaining days on active pipelay or construction fronts from **`Rolling 7`** performance rather than optimistic baseline rates.
- Pushing a clean actuals draft (`actual start`, `% complete`, `days remaining`) straight into the schedule update workflow.

## Step-by-step

1. Open **`Rate forecast (F143)`** via **`Ctrl+K` → `F143`**.
2. Check the live KPI cards: **`3-day average`** (and whether the **`P10`** alarm is active), **`Rolling 7`** (`jts / day`), and **`Earned`** vs planned progress.
3. Select the forecasting method/basis to calculate remaining days and projected completion.
4. Review the generated actuals draft (`actual start`, `% complete`, `days remaining`) and click to send it to the schedule.
5. Use the quick ask buttons if you want Skedy to explain a rate drop or test a recovery scenario.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Manual Remaining Duration Forecast from Rolling Productivity** |
| MS Project | **External Excel Trend / Estimate-at-Completion Sheet** |
| Spider Project | **Actual Productivity Trend & Remaining Duration Forecast** |

## Common problems

- **Alarm shows "Below the P10: alarm".** Investigate weather standby, equipment breakdown, or crew shortages in **`F119 DSV logbook`** / **`F124 PLV book`** before locking the forecast.
- **Actuals draft refused.** Confirm the schedule is unlocked and your role has write permissions.
