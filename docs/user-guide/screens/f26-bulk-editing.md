# F26 — Bulk Editing

## What it is for

Perform fast mass edits across a column, table, or entire project—search and replace, group property updates, fill down/series numbering, clipboard transfers, and row/phase operations—with every operation recorded as one undo step.

## When a planner uses it

- Renaming WBS prefixes, activity IDs, or contractor codes across hundreds of tasks at once.
- Assigning a calendar, constraint, or user field value to a filtered group of activities in one click.
- Generating sequential Activity IDs or filling values down a column without exporting to Excel.

## Step-by-step

1. Open **`Bulk editing (F26)`** via **`Menus → Edit → Bulk editing`** or **`Ctrl+K` → `F26`**.
2. On **`Search & replace`**, enter **`FIND`** and **`REPLACE WITH`**, choose scope (**`Column`**, **`Table`**, or **`Project`**), and click **`Find next F3`**, **`Replace`**, or **`Replace all`**.
3. Switch to **`Group properties`** to set a common field value (calendar, code, priority, or user field) across all selected or filtered rows.
4. Use **`Fill & series`** to fill down a constant value or auto-increment Activity IDs and sequence numbers.
5. Use **`Clipboard`** and **`Rows & phases`** for structured copy/paste or bulk row inserts. If a bulk edit goes wrong, undo the entire batch in one step via **`Ctrl+Z`** or **`F31 Undo list`**.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Global Change (`F211`) + Fill Down (`Ctrl+E`) + Find & Replace (`Ctrl+H`)** |
| MS Project | **Find & Replace (`Ctrl+H`) + Fill Down (`Ctrl+D`)** |
| Spider Project | **Group Editing, Search & Replace, Fill Series** |

## Common problems

- **`Replace all (0)` finds zero matches.** Check whether **`Match case`**, **`Whole cell`**, or **`Whole word`** is ticked, and widen **`SCOPE`** from **`Column`** to **`Table`** or **`Project`**.
- **Accidentally replaced values across the wrong WBS.** Press **`Ctrl+Z`** immediately (or open **`F31 Undo list`**); every `F26` bulk operation rolls back cleanly in one step.
