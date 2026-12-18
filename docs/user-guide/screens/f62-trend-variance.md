# F62 — Trend and Variance Tables

## What it is for

Track how project finish dates, milestone dates, total cost, and target probabilities move across stored schedule versions and reporting periods.

## When a planner uses it

- Preparing monthly Executive Trend Reports showing whether completion slippage is accelerating or recovering.
- Auditing finish-date variance between consecutive schedule updates (`Rev 01`, `Rev 02`, `Rev 03`...) against the contract date and baseline.
- Exporting multi-period trend tables to CSV for client dashboards.

## Step-by-step

1. Open **`Trend and variance tables (F62)`** via **`Menus → Comparison → Trend and variance`** or **`Ctrl+K` → `F62`**.
2. Click **`Re-create trends`** to scan all stored versions of the project and rebuild the trend series.
3. Review **`Trend table`** and **`Variance table`** to compare dates, durations, and cost deltas across versions.
4. Switch to **`Finish trend`**, **`Series per version`**, or **`Probability trend`** to visualize milestone slippage and confidence trends over time.
5. Click **`Trend CSV`** (or open **`Reports`**) to export the trend dataset for management reporting.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Schedule Comparison / Reflection History + External Excel Trend Log** |
| MS Project | **Multiple Baselines (Baseline 1–10) Variance Tracking** |
| Spider Project | **Trend & Variance Tables (Multi-Version History)** |

## Common problems

- **Screen says "0 stored versions."** Save periodic schedule snapshots (via **`F05`** or **`F209`**) across updates, then click **`Re-create trends`** to populate the history.
- **Contract date reference line is missing.** Set the project contract / target date in project properties or **`F63 Targets, buffers and trends`**, then click **`Re-create trends`**.
