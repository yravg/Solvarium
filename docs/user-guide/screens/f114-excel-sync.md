# F114 — Excel Sync (Vessel Gantt Push & Sync)

## What it is for

Push individual vessel schedule bars forward or backward by a chosen number of days, record notes on kept deviations, and jump directly to **`F145 Sequence`**, **`F146 Write back`**, or **`F115 Workbook viewer`** for a linked vessel Gantt workbook (`.xlsm` / `.xlsx`).

## When a planner uses it

- Adjusting a vessel campaign bar by a few days after a port delay or weather hold and seeing the downstream impact immediately.
- Keeping an intentional schedule deviation with an audit note (**`Keep with note`**) instead of reverting it.
- Preparing synced vessel bar changes for clean write-back into the master Excel workbook without breaking macros or formatting.

## Step-by-step

1. Import or link a vessel Gantt workbook (`.xlsm` / `.xlsx`) first via **`F147 Link a workbook`** or **`F16 SolvaImport`**.
2. Open **`Excel sync (F114)`** via **`Ctrl+K` → `F114`**.
3. Pick a bar from **`Vessel rows`** to view its current start and end dates.
4. Enter the shift in **`Days`** and click **`Push`** (or click **`Keep with note`** to record why a variance is kept, or **`Undo`** to revert).
5. Use the toolbar shortcuts to resolve sequence breaks (**`F145`**), preview the workbook (**`F115`**), or write changes back to Excel (**`F146`**).

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Excel Export/Import Round-Trip (Manual VBA Sync)** |
| MS Project | **Excel Linked Gantt Sync** |
| Spider Project | **Excel Bi-Directional Schedule Exchange** |

## Common problems

- **"Import a vessel Gantt workbook (.xlsm / .xlsx) first."** `F114` only operates on a linked vessel Gantt workbook—link one in **`F147`** first.
- **"The schedule does not solve."** Fix any circular logic or invalid constraints and press **`F9`** before pushing bars.
