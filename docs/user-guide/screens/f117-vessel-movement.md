# F117 — Vessel Movement (Offshore Field Map)

## What it is for

Visualize daily vessel positions, transits (`sailing A to B`), and standby locations across offshore platforms plotted from UTM field coordinates (`FIELD COORDINATES` sheet), with adjustable **`Transit speed (kn)`** and day-by-day stepping.

## When a planner uses it

- Stepping day-by-day through an offshore installation campaign to verify vessel routing and spot simultaneous platform crowding.
- Checking transit feasibility between platforms when adjusting **`Transit speed (kn)`**.
- Presenting a clear spatial vessel movement map during marine SIMOPS or client readiness meetings.

## Step-by-step

1. Open a project with a linked vessel Gantt workbook containing a `FIELD COORDINATES` sheet (platform codes and UTM easting/northing).
2. Open **`Vessel movement (F117)`** via **`Ctrl+K` → `F117`** (or from **`F156`** / **`F158`**).
3. Step through campaign days using the previous/next day buttons (or scrubber) to watch each vessel's live status (working, transiting, or standing by).
4. Adjust **`Transit speed (kn)`** to check sailing times between consecutive platform legs.
5. Open **`F157 SIMOPS board`** or **`F158 Transit calculator`** to clear simultaneous operations or add explicit transit bars.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **No native equivalent (External GIS / Marine Logistics Map)** |
| MS Project | **No native equivalent** |
| Spider Project | **No native equivalent (External Marine Plot)** |

## Common problems

- **"No field coordinates in this project."** Import or link a vessel Gantt workbook that includes a `FIELD COORDINATES` sheet with platform codes and UTM easting/northing values.
- **"The schedule is not calculated yet."** Press **`F9`** to calculate schedule dates before stepping through daily vessel positions.
