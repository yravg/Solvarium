# F31 — Undo List and Logbook

## What it is for

Inspect the full history of recent edits, calculations, imports, bulk edits, and accepted AI proposals (up to 200 steps), revert cleanly to any step, and review the project logbook.

## When a planner uses it

- Rolling back a sequence of edits or an import without losing earlier work from the same session.
- Auditing what changed during a planning workshop or checking which edits came from manual entry vs. bulk edit vs. agent proposal.
- Comparing session actions before saving a new version or baseline.

## Step-by-step

1. Open **`Undo list and logbook (F31)`** via **`Menus → Edit → Undo list`** or **`Ctrl+K` → `F31`**.
2. On **`Undo table`**, use the filter pills (**`All`**, **`Edits`**, **`Calc`**, **`Agent`**, **`Alert`**, **`Import`**) to locate a specific change.
3. Click **`Undo`** or **`Redo`** in the toolbar (or select an earlier step to see what **`RESTORES ON REVERT`**).
4. Switch to **`Logbook`** to review the chronological audit trail of project events and version opens.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Undo (`Ctrl+Z`) + Reflection / Audit Log** |
| MS Project | **Multi-Level Undo Dropdown** |
| Spider Project | **Undo Stack & Project Logbook** |

## Common problems

- **`0 steps held` after opening a project.** The undo list tracks actions in the current session; to roll back to an earlier saved revision from a previous day, restore a version from **`F05 Storage, Save-as`** or **`F209 Baselines Manager`**.
- **Want to undo a 500-row bulk edit from `F26`.** Each `F26` bulk edit is recorded as a single step in `F31`—click **`Undo`** once to revert all rows cleanly.
