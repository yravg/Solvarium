# F148 — Names (Excel Named Ranges)

## What it is for

Inspect every Excel Defined Name in a linked workbook—seeing which **`Bar`** it points to, its **`Old ref`** vs **`New ref`**, **`Status`**, and **`Cells that read it`**—and jump directly to **`F149 NTP milestones`** or **`F146 Write back`**.

## When a planner uses it

- Auditing Excel named ranges that feed milestone summary tables and contract date formulas.
- Finding broken or orphan named ranges before running **`F146 Write back`**.
- Checking which downstream milestone cells read a specific bar's named range.

## Step-by-step

1. Open **`Names (F148)`** via **`Ctrl+K` → `F148`** (with a workbook linked in **`F147`**).
2. Filter the table using **`Search name or ref`** or status pills.
3. Click any named range row to inspect **`Old ref`**, **`New ref`**, and **`Cells that read it`**.
4. Click the **`F149`** shortcut to inspect milestone cells driven by these names, or **`F146`** to preview write-back.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **No native equivalent (Excel Name Manager Audit)** |
| MS Project | **Excel Name Manager** |
| Spider Project | **No native equivalent** |

## Common problems

- **A name is marked "not a bar".** That Excel Defined Name points to a constant, lookup table, or non-Gantt cell; Solvarium leaves it untouched during write-back.
- **Table is empty.** Link a workbook with Defined Names in **`F147 Link a workbook`** first.
