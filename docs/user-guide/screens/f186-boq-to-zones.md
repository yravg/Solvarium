# F186 — BoQ to Zones

## What it is for

Import a Bill of Quantities (**`BoQ`**) spreadsheet, map its columns (**`Code`**, **`Description`**, **`Quantity`**, **`Unit`**, **`Unit rate`**, and **`Zone columns`**), and turn BoQ line items into zone-tagged generator scope.

## When a planner uses it

- Converting an estimator's Excel BoQ into structured project scope before running **`F194 Schedule generator`**.
- Checking skipped rows (missing codes) and total BoQ cost before generating activities.
- Relating BoQ items to building or site zones so durations calculate automatically from quantities.

## Step-by-step

1. Open a project first, then open **`BoQ to zones (F186)`** via **`Ctrl+K` → `F186`**.
2. Click **`Open a BoQ`** to upload your Excel BoQ, or **`Open the sample BoQ`** to test the workflow.
3. Select the **`Sheet`** and map each BoQ column to **`Code`**, **`Description`**, **`Quantity`**, **`Unit`**, **`Unit rate`**, and one or more **`Zone columns`**.
4. Review the **`Scope items`**, **`Skipped (no code)`**, **`Errors`**, and total **`Cost`** summary cards.
5. Relate zones as needed and save the mapping, then proceed to **`F194 Schedule generator`**.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Excel BoQ Import / Estimating-to-Schedule Bridge** |
| MS Project | **Excel Import Wizard (Task Quantities & Cost)** |
| Spider Project | **BoQ / Volume-Driven Activity Import** |

## Common problems

- **"Open a project first."** The BoQ attaches as generator input to the active project—open or create a project before importing.
- **Rows show under "Skipped (no code)".** Fill in a unique item code in the mapped `Code` column in your spreadsheet so every scope row can be tracked cleanly.
