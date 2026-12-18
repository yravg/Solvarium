# F158 — Transit Calculator

## What it is for

Calculate vessel sailing time between any two offshore platforms (**`From`** → **`To`**) using field coordinates and **`Transit speed (kn)`** (or custom nautical miles), **`Swap From and To`**, preview the leg on **`F117 Vessel movement`**, and insert the calculated transit bar directly into the schedule.

## When a planner uses it

- Computing accurate marine transit durations (`nmi` ÷ knots) between consecutive offshore platform locations.
- Inserting a properly linked **`Transit A to B`** activity onto a vessel's timeline without manually looking up coordinates or distance tables.
- Testing how a faster or slower vessel speed changes mobilization arrival dates.

## Step-by-step

1. Open **`Transit calculator (F158)`** via **`Ctrl+K` → `F158`**.
2. Pick the **`Vessel`**, **`From`** platform, and **`To`** platform (click **`Swap From and To`** to reverse the leg).
3. Review the auto-computed nautical miles (`nmi`) from field coordinates and adjust **`Transit speed (kn)`** if needed (or click **`Reset`** / use table distance).
4. Click **`Vessel movement`** (`F117`) to view the leg on the field map, or click **Apply** to add the calculated **`Transit A to B`** bar to the schedule.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Manual Transit Activity Entry (External Distance Spreadsheet)** |
| MS Project | **Manual Travel/Transit Task Entry** |
| Spider Project | **Manual Mobilization / Transit Task** |

## Common problems

- **"That vessel has no bar ending before the departure day."** Ensure the chosen vessel already has a preceding schedule bar ending on or before the transit departure day so the transit can link to it cleanly.
- **"The field needs two platforms with coordinates."** Import or link a workbook containing at least two platforms in its `FIELD COORDINATES` sheet.
