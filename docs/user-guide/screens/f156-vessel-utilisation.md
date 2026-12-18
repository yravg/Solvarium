# F156 — Vessel Utilisation & Standby Cost

## What it is for

Analyze offshore vessel utilisation and charter spend by **`Day`**, **`Week`**, or **`Two weeks`**—quantifying total **`Vessel cost`** (`days on hire × day rate`), **`Standby cost`** (`% of vessel spend`), and the **`Largest standby`** period, with a one-click jump to **`F117 Vessel movement`**.

## When a planner uses it

- Spotting expensive vessel standby gaps between offshore installation fronts where a vessel is on hire but not working.
- Comparing day-rate standby exposure across competing what-if sequences before locking the marine campaign.
- Switching between **`Day`**, **`Week`**, and **`Two weeks`** columns to prepare commercial management summaries.

## Step-by-step

1. Open **`Vessel utilisation (F156)`** via **`Ctrl+K` → `F156`**.
2. Pick your time-bucket **`Column`** granularity: **`Day`**, **`Week`**, or **`Two weeks`**.
3. Review the top commercial KPIs: **`Vessel cost`**, **`Standby cost`** (and its share of vessel spend), and **`Largest standby`**.
4. Inspect the vessel-by-period utilisation grid to pinpoint idle/standby blocks.
5. Click **`Vessel movement`** (`F117`) to check where the vessel is positioned during high-standby intervals.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Resource Usage Profile / Spreadsheet (Filtered to Vessels & Cost)** |
| MS Project | **Resource Usage View (Vessel Work vs Standby Cost)** |
| Spider Project | **Resource Utilisation & Idle Cost Report** |

## Common problems

- **Seeing synthetic sample campaign data.** Link a vessel workbook with a `Coords` sheet (**`F147`**) to analyze your own project's vessels and day rates.
- **Standby cost appears higher than expected.** Check gaps between consecutive vessel activities—any gap while the vessel remains on hire counts as standby cost.
