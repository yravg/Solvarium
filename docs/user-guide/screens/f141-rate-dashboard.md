# F141 — Rate Dashboard (Production Rates)

## What it is for

Analyze actual offshore/construction production rates (e.g., pipelay joints/day)—comparing **`P50`**, **`P10`**, **`P90`**, coefficient of variation (`cv`), **`Learning`** curve ramp-up, and **`Actual vs plan`** across **`Full days only`** or **`all days`**.

## When a planner uses it

- Checking real vessel or crew production rates from DPR history against tender/baseline assumptions.
- Separating partial/ramp-up days from steady-state **`Full days only`** so outliers do not skew P50 forecasts.
- Identifying whether early-campaign learning curves have stabilized before updating remaining schedule durations.

## Step-by-step

1. Open **`Rate dashboard (F141)`** via **`Ctrl+K` → `F141`**.
2. Review the campaign basis box (report days, lay days, calendar day vs production hours).
3. Toggle **`Full days only`** versus **`all days`** to compare steady-state production against overall averages.
4. Inspect the KPI cards: **`P50`** (with `P10` / `P90` / `cv` and flagged counts), **`Learning`** (first days vs steady-state), and **`Actual vs plan`**.
5. Jump to **`F142 Rates to schedule`** or **`F143 Rate forecast`** to feed validated rates into remaining work.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Custom Productivity Dashboard / Earned Hours Rate Analysis** |
| MS Project | **External Excel Production Rate S-Curve & Histogram** |
| Spider Project | **Productivity & Production Rate Analytics** |

## Common problems

- **P50 rate looks artificially low.** Turn on **`Full days only`** to exclude weather-interrupted or partial mobilization days from the steady-state distribution.
- **Flagged days appear in the P50 subtitle.** Check the underlying DPR records in **`F128`** / **`F140`** for outlier or unconfirmed activity mappings.
