# F150 — Trace (Formula & Milestone Cell Trace)

## What it is for

Trace step-by-step how any milestone cell in a linked workbook computes its **`Result`**—showing whether each dependency flows **`through the name`**, **`through ref`**, or **`reads it directly`**, and highlighting names moved by Solvarium.

## When a planner uses it

- Proving to a client or project director exactly which vessel bar and Excel formula moved a contractual NTP milestone date.
- Debugging unexpected date shifts in a complex multi-sheet Excel milestone register.
- Navigating cleanly between **`F148 Names`**, **`F149 NTP milestones`**, and the trace chain.

## Step-by-step

1. Open **`Trace (F150)`** via **`Ctrl+K` → `F150`** or click Trace from a row in **`F149 NTP milestones`**.
2. Pick the target **`Cell`** to inspect its evaluated **`Result`** and calculation steps.
3. Read each **`Step`** in the dependency chain—noting any badge showing a named range **`moved by Solvarium`**.
4. Use the **`F148`** and **`F149`** buttons to inspect the underlying Defined Names or return to the full milestone sheet.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Trace Logic (for Excel-linked milestone formulas)** |
| MS Project | **Excel Trace Precedents / Trace Dependents** |
| Spider Project | **Dependency & Formula Trace** |

## Common problems

- **"No formula reads this cell."** The selected cell is an end-node output (no other sheet formula depends on it); check the upstream steps above it to see what drives its date.
- **"The linked workbook has no milestone sheet."** Link a workbook with bar-referenced milestone formulas in **`F147`** first.
