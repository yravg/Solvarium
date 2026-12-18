# F149 — NTP Milestones (Workbook Milestone Sheet)

## What it is for

Evaluate every milestone formula in a linked workbook's milestone sheet—showing **`Formulas computed`**, **`Dates moved`**, **`Before`** vs updated dates, and **`Export milestone table`**—with direct links to **`F150 Trace`** and **`F151 Revisions`**.

## When a planner uses it

- Checking instantly which Notice-to-Proceed (NTP) and key milestone dates moved after a vessel or activity shift.
- Filtering to **`Moved`** milestones only for a quick management variance review.
- Exporting a clean milestone comparison table or tracing how a specific milestone cell calculated its date (**`F150`**).

## Step-by-step

1. Open **`NTP milestones (F149)`** via **`Ctrl+K` → `F149`** (or from **`F148 Names`**).
2. Review the top counters: **`Formulas computed`**, **`Dates moved`**, and **`Milestone sheets`**.
3. Use **`Filter`** to switch between **`All`** and **`Moved`** milestone cells.
4. Click **`Export milestone table`** to download the milestone list, or jump to **`F150 Trace`** / **`F151 Revisions`** to audit a specific cell or compare against an earlier revision.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Milestone Summary Layout / Key Dates Filter** |
| MS Project | **Milestones Filter & Variance Table** |
| Spider Project | **Milestone Register & Target Dates** |

## Common problems

- **"The linked workbook has no milestone sheet."** Solvarium detects milestone sheets automatically from formulas that reference merged Gantt bars; ensure your workbook's milestone sheet links to Gantt bars via formulas or Defined Names.
- **Some formulas show "kept as cached".** Complex external-workbook formulas that do not depend on moved Gantt bars keep their original Excel cached values safely.
