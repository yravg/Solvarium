# F46 — Earned Value

## What it is for

Compute and review Earned Value Management (EVM) metrics—`PV`, `EV`, `AC`, `SV`, `CV`, `SPI`, `CPI`, `EAC`, `ETC`, and `VAC`—against your assigned baseline and Data Date.

## When a planner uses it

- Preparing weekly or monthly project control reports showing schedule efficiency (`SPI`) and cost efficiency (`CPI`).
- Forecasting Estimate at Completion (`EAC`) and Variance at Completion (`VAC`) for management reviews.
- Auditing how earned value is calculated per WBS or across reporting periods.

## Step-by-step

1. Open **`Earned value (F46)`** via **`Menus → Analysis → Earned value`** or **`Ctrl+K` → `F46`**.
2. Click **`EVA parameters`** to confirm your baseline source, Data Date, and `EAC` formula settings.
3. Review the headline **`SPI`** and **`CPI`** cards and detailed metrics on the **`Indicators`** tab.
4. Switch to **`EVA pane`** to inspect WBS/activity-level `PV`, `EV`, and `AC` breakdowns, and **`Control trend`** to track `SPI`/`CPI` movement over time.
5. Open **`Reports`** to export EVM summaries, or **`Formula help`** to verify the exact equations used for every indicator.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Earned Value columns (BCWS/BCWP/ACWP, SPI, CPI, EAC) + WBS Earned Value tab** |
| MS Project | **Earned Value Table & Earned Value Over Time Report** |
| Spider Project | **Earned Value Analysis (EVA) & Control Trends** |

## Common problems

- **`CPI` shows `—` with a "NEEDS ACTUAL COST" banner.** Enter actual resource hours or material costs in period updates (`F218` / `F32`) and ensure a Data Date is set.
- **`Baseline: none designated` appears in the header.** Assign a Project / EVM baseline in **`F209 Baselines Manager`** so `PV` and `SV` compare against an approved plan.
