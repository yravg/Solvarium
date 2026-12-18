# F147 — Link a Workbook

## What it is for

Connect a vessel Gantt Excel workbook (`.xlsm` / `.xlsx`) to Solvarium—auto-detecting the **`Gantt sheet`**, **`Header rows`**, **`Date row`**, and **`VBA`** macro presence—so Solvarium can sync, trace, and write back cleanly.

## When a planner uses it

- Linking a client's or marine contractor's master Excel vessel Gantt into Solvarium for CPM scheduling and scenario analysis.
- Checking the detected sheet layout (**`Show the layout`**) to verify header rows and first-day date column mapping before syncing.
- Clicking **`Re-link`** to reload a fresh revision of the workbook from disk (with Undo protection).

## Step-by-step

1. Open **`Link a workbook (F147)`** via **`Ctrl+K` → `F147`**.
2. Pick your `.xlsm` or `.xlsx` vessel Gantt workbook from disk.
3. Click **`Show the layout`** to verify the detected **`Gantt sheet`**, **`Header rows`**, and **`Date row`** (confirming the first day column matches your workbook).
4. Advance to the **Check** step to confirm VBA/named-range health and complete linking.
5. Use **`Re-link`** whenever you want to re-read the file from scratch (note: unsaved edits since import are dropped, though Undo restores them).

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Excel Import Mapping Template** |
| MS Project | **Import Wizard Map (Excel → Project)** |
| Spider Project | **Excel Workbook Link Configuration** |

## Common problems

- **"This is not a vessel Gantt workbook Solvarium can read."** Verify the workbook contains a valid date header row and vessel bar rows; for standard activity-list spreadsheets, use **`F16 SolvaImport`** instead.
- **Re-link cleared recent tweaks.** Press Undo (or open **`F31 Undo List`**) to bring back the pre-relink state immediately.
