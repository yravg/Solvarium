# F195 — Generated Views

## What it is for

Slice, group, and inspect schedules created by the **`F194 Schedule generator`** across custom multi-level groupings (WBS, Zone, Methodology, Trade) and jump directly to **`F12 Export`** for Primavera P6 delivery.

## When a planner uses it

- Reviewing a generated schedule grouped by Zone → Trade for site superintendents, or by WBS → Package for management.
- Adding or removing grouping criteria (`✕`) dynamically without modifying the underlying project WBS.
- Exporting a clean generated view directly to Primavera P6 via **`F12`**.

## Step-by-step

1. Generate a schedule in **`F194 Schedule generator`**, then open **`Generated views (F195)`** via **`Ctrl+K` → `F195`**.
2. Review the default **`WBS`** grouping and add additional grouping levels as needed.
3. Remove any grouping level using the `✕` chip button to flatten the hierarchy.
4. Inspect the rolled-up dates, durations, and quantities across each group.
5. Click the export button to open **`F12 Export`** pre-configured for P6/file delivery.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Group and Sort Layouts (by WBS / Activity Codes / Zone)** |
| MS Project | **Custom Group By Views** |
| Spider Project | **Multi-Structure Views (WBS / Location / Code)** |

## Common problems

- **View is empty.** Run **`F194 Schedule generator`** (with a mapped BoQ from **`F186`**) first so generated metadata exists on the schedule.
- **Want to inspect time-phased zone occupancy.** Open **`F196 Period map`** alongside `F195`.
