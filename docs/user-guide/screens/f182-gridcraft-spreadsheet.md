# F182 — GridCraft Spreadsheet

## What it is for

Open, inspect, and edit Excel workbooks (`.xlsx` / `.xlsm`) directly inside Solvarium using the embedded **GridCraft** spreadsheet engine, with tracked cell edits that can be accepted back into the project.

## When a planner uses it

- Reviewing or editing an imported BoQ, DPR, or vessel Gantt workbook without leaving Solvarium.
- Accepting tracked cell changes (**`Accept change`**) into the linked schedule workflow.
- Sending a prepared workbook directly to Milestone when integrated.

## Step-by-step

1. Open **`GridCraft spreadsheet (F182)`** via **`Ctrl+K` → `F182`**, or click **`Edit in GridCraft`** from **`F115 Workbook viewer`** / **`F127 Field extract`**.
2. Load an Excel workbook (`.xlsx` or `.xlsm`) within the supported file size limit.
3. Inspect sheets, formulas, and values and make your edits directly in the grid.
4. Review the tracked cell changes and click **`Accept change`** to apply them back to Solvarium.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Export/Import Excel (`.xlsx`) Workflow** |
| MS Project | **Embedded Excel Data Sheet / Copy-Paste Sync** |
| Spider Project | **Excel Exchange & Table Editor** |

## Common problems

- **"GridCraft is not built on this server."** Your local build does not yet include the optional GridCraft bundle; run `node scripts/build-gridcraft.mjs` in `app/` and reload.
- **"Not an Excel workbook" or "too big".** GridCraft only opens `.xlsx` / `.xlsm` files within the upload guard size limit—trim unused formatting or split very large workbooks first.
