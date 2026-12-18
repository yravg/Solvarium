# F09 — Table Engine

## What it is for

Inspect and edit every schedule object table—Activities, Assignments, Links, Teams, Materials, Work interruptions, Markers, and WBS/OBS/RBS structures—with customizable columns, filters, bulk fill, and one-click re-solve.

## When a planner uses it

- Performing fast spreadsheet-style data entry across Activities, Links, or Assignments without switching between separate windows.
- Customizing visible columns (`Select fields...`), applying filters (`Filter...`), or filling values down a column (`Fill ▾`).
- Reviewing WBS, OBS, or RBS structure codes alongside the activity register.

## Step-by-step

1. Open **`Table (F09)`** via **`Menus → View → Table`** or **`Ctrl+K` → `F09`**.
2. Pick the table you want from the left **`OBJECT VIEW`** / **`STRUCTURE`** list (`Activities`, `Assignments`, `Links`, `Teams`, `Materials`, `WBS`, `OBS`, `RBS`).
3. Click **`Select fields...`** to add or reorder columns (including User Fields from `F49`), and **`Autofit all`** to size column widths cleanly.
4. Use **`Filter...`** to narrow rows, **`Search / replace`** or **`Fill ▾`** for fast edits, and edit cells inline.
5. Click **`Apply & re-solve`** to commit edits and recalculate CPM (or **`Revert`** to discard unsaved table changes).

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Activities / Assignments Tables + Columns + Filter** |
| MS Project | **Task Sheet / Resource Usage Tables + Custom Table Views** |
| Spider Project | **Gantt / Object Tables (Activities, Links, Teams, Structures)** |

## Common problems

- **Edits in `F09` do not update dates on the Gantt immediately.** Click **`Apply & re-solve`** in the toolbar to commit your table changes and trigger CPM recalculation.
- **Cannot find a custom UDF or float column.** Click **`Select fields...`** and search for the field name or code.
