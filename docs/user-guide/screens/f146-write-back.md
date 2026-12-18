# F146 — Write Back (Excel Write-Back Preview)

## What it is for

Preview every change Solvarium will write back into a linked `.xlsm` / `.xlsx` vessel Gantt workbook—**`Merged bars redrawn`**, **`Names moved`**, **`Milestone cells computed`**, and **`Orphan names`**—while leaving macros, styles, row heights, and other sheets untouched.

## When a planner uses it

- Verifying that Excel VBA macros, formatting, and non-Gantt sheets remain 100% intact before saving updated schedule dates back to a client's `.xlsm` workbook.
- Catching **`Orphan names`** (named ranges that lost their bar) before writing so broken Excel references are prevented.
- Exporting the updated linked workbook with one click after approving the preview counts.

## Step-by-step

1. Open **`Write back (F146)`** via **`Ctrl+K` → `F146`** or from **`F114 Excel sync`** / **`F148 Names`**.
2. Inspect the four preview KPI cards: **`Merged bars redrawn`**, **`Names moved`** (unchanged / outside Gantt), **`Milestone cells computed`**, and **`Orphan names`**.
3. Use the **`Filter`** controls to inspect specific sheets or modified items.
4. Check for any orphan-name warning (bars with orphan names are safely skipped until repaired).
5. Click **Save** to write the updated linked workbook with all macros, styles, and row heights preserved.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **No native lossless `.xlsm` macro-preserving write-back** |
| MS Project | **No native macro-preserving Excel write-back** |
| Spider Project | **Structured Excel Export** |

## Common problems

- **Warning: "N names lose their bar: their bar is not written."** Open **`F148 Names`** to inspect the orphan named ranges and reconnect them before writing back.
- **No workbook available to write back.** Link your `.xlsm` / `.xlsx` vessel Gantt workbook first in **`F147 Link a workbook`**.
