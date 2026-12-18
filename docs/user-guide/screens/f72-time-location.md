# F72 — SolvaTL · Time-Location Chart

## What it is for

Visualize and edit linear construction schedules (pipelines, highways, rail corridors, subsea cables, high-rise floors) on a Time-Location (March / Chainage) chart showing crew slopes, space clashes, and delivery lines.

## When a planner uses it

- Spotting space-time clashes where two crews (e.g., trenching and pipe-laying) cross paths at the same chainage or floor.
- Balancing production rates (`Balance lines`) so consecutive trades move at a steady rhythm without idle gaps.
- Exporting vector or print-ready linear schedules (`SVG`, `PNG`, `PDF`) for corridor and infrastructure clients.

## Step-by-step

1. Open **`SolvaTL · Time-location chart (F72)`** via **`Menus → View → Time-location`** or **`Ctrl+K` → `F72`**.
2. Click **`Enter locations`** (or switch to the **`Data`** tab) to assign start and finish chainage/floor locations to activities—or click **`Ask Skedy to build it`** to generate locations from your activity names.
3. Configure **`AXIS SETUP`**, **`CONTROL POINTS`**, and **`REFERENCE LINES AND WINDOWS`** (for example, road crossings or weather windows) using **`+ Add`**.
4. Toggle **`Driving links`**, **`Balance lines`**, or **`Edit by drag`** to adjust dates and chainages directly on the canvas, and inspect **`TEAM CLASHES`** for crew overlaps.
5. Click **`Save layout`** to keep your view, use **`Play`** / **`Reset`** to animate progress along the corridor, and export via **`↓ SVG`**, **`↓ PNG`**, or **`↓ PDF`**.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **No native equivalent (requires Trimble TILOS or Turbo-Chart export)** |
| MS Project | **No native equivalent (requires TILOS / Linear Scheduling add-in)** |
| Spider Project | **Linear / Time-Location Diagram (TILOS-compatible)** |

## Common problems

- **Canvas says "No activity has a start and a finish location yet."** Click **`Enter locations`** (or **`Data`**) to populate Start/Finish chainage or floor numbers, or click **`Ask Skedy to build it`**.
- **Chart looks zoomed in or cut off.** Click **`Whole project`** or **`Dates`** to reset the axis bounds to cover all located activities.
