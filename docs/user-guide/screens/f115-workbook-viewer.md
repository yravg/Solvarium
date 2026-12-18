# F115 — Workbook Viewer

## What it is for

Inspect a linked Excel vessel Gantt or scenario workbook sheet-by-sheet inside Solvarium, shade cells changed since import, see which values are computed by Solvarium, and open the workbook in **`F182 GridCraft`** for live editing.

## When a planner uses it

- Auditing exactly which Excel cells Solvarium will update before exporting or writing back a vessel workbook.
- Navigating across **`Sheets`** and checking formula/value origins in the **`Cell`** name box.
- Handing the live workbook over to **`Edit in GridCraft`** (`F182`) when manual spreadsheet tweaks are needed.

## Step-by-step

1. Link or import a vessel Gantt workbook first, then open **`Workbook viewer (F115)`** via **`Ctrl+K` → `F115`**.
2. Choose the **`Workbook`** source and switch between tabs in the **`Sheets`** strip.
3. Toggle **`Shade cells changed since the import`** to highlight every modified cell visually.
4. Click any cell to inspect its address and whether it is **`computed by Solvarium`**.
5. Click **`Edit in GridCraft`** if you want to make direct spreadsheet edits and review them as tracked changes.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **External Excel Workbook Inspection** |
| MS Project | **External Excel Sheet Preview** |
| Spider Project | **Excel Table Preview** |

## Common problems

- **"Import a vessel Gantt workbook (.xlsm / .xlsx) first."** Link a workbook in **`F147`** (or import one in **`F16`**) so the viewer has a source workbook to display.
- **Edits cannot be typed directly in `F115`.** `F115` is a read-only audit viewer; click **`Edit in GridCraft`** to open it in the interactive spreadsheet editor (`F182`).
