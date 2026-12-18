# F151 — Revisions (Workbook Revision Compare)

## What it is for

Compare the current Solvarium schedule against the original linked workbook (or any uploaded previous revision)—counting **`Bars moved`**, **`Duration changed`**, and **`Added`** bars—and flag items for reporting (**`F116`**).

## When a planner uses it

- Producing a clean revision-to-revision delta between Rev 0 and Rev 1 of a client vessel Gantt workbook.
- Reviewing every moved bar, duration change, and newly added activity before issuing an updated revision.
- Marking specific changes to include in the formatted schedule report (**`F116`**).

## Step-by-step

1. Open **`Revisions (F151)`** via **`Ctrl+K` → `F151`** (or from **`F149 NTP milestones`**).
2. Confirm the **`Base`** (defaults to the linked workbook as imported, or click **`Pick another revision`** to compare against a different `.xlsx`/`.xlsm` file).
3. Switch between revision summary tabs to inspect **`Bars moved`**, **`Duration changed`**, and **`Added`** rows.
4. Mark or unmark changes to include in the report, or click **`Use the linked workbook`** to reset the comparison base.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Schedule Comparison (Visualizer / Claim Digger)** |
| MS Project | **Compare Projects** |
| Spider Project | **Version Comparison** |

## Common problems

- **"This is not a vessel Gantt workbook Solvarium can read."** Ensure the uploaded comparison revision uses the same vessel Gantt layout as your linked workbook.
- **Want to compare two non-Excel Solvarium baselines.** Use **`F36 Compare`** and **`F209 Baselines Manager`** for native schedule-to-baseline diffs.
