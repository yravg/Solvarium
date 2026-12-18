# F84 — Schedule Changes

## What it is for

Review a structured change log between schedule versions—showing effort and cost deltas, critical-path shifts, added or deleted fragnets, and individual edit reviews.

## When a planner uses it

- Preparing a Schedule Narrative / Change Register explaining every duration, logic, and resource change since last month's update.
- Checking whether the critical path shifted to a different discipline or WBS branch between revisions.
- Reviewing edits proposed by another planner or agent before approving a formal update.

## Step-by-step

1. Open **`Schedule changes (F84)`** via **`Ctrl+K` → `F84`**.
2. Select a comparison target in **`Compare with`** and optionally check **`Changed rows only`** to hide untouched activities.
3. Inspect the **`Changes`** tab for headline **`EFFORT (UNIT-DAYS)`** and **`COST`** deltas and row-by-row activity differences.
4. Switch to **`Critical path comparison`** to see which activities entered or left the critical path between versions.
5. Use **`Search and views`** to filter changes by WBS or discipline, and **`Review edits`** to audit recent working changes.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Visualizer → Schedule Comparison (Claim Digger)** |
| MS Project | **Report → Compare Projects** |
| Spider Project | **Schedule Changes & Critical Path Comparison** |

## Common problems

- **Screen says "Nothing to compare with yet."** Save a baseline (`F209`) or a second project version (`F05`) first, then pick it in **`Compare with`**.
- **Too many unchanged rows clutter the list.** Toggle **`Changed rows only`** to focus strictly on modified, added, or removed activities.
