# F197 — Generator Data

## What it is for

Inspect and refine the underlying BoQ scope, daily outputs, crew links, and cost versions behind generated tasks—including **`Task scope and activities`**, **`Level a range`**, **`Library`**, **`Update scope`**, and **`Cost versions`**.

## When a planner uses it

- Drilling into a single generated task from the Gantt to see which exact BoQ rows, quantities, and unit rates drive its duration and cost.
- Adding a **`New activity`**, tweaking **`Daily output`**, or toggling **`Time-based`** calculation on a generated task.
- Updating BoQ quantities (**`Update scope`**) or comparing **`Cost versions`** without rebuilding the entire schedule from scratch.

## Step-by-step

1. Select a generated task in the Gantt, then open **`Generator data (F197)`** via **`Ctrl+K` → `F197`**.
2. On **`Task scope and activities`**, review the linked **`Scope and quantities`** rows (`Code`, `Description`, `Qty`, `Unit`, `Unit cost`) and **`Activities`** (`Daily output`, `Crew`).
3. Click **`New activity`** to split or add work, or edit quantities and outputs inline.
4. Use **`Level a range`** to level a targeted date window, **`Update scope`** to absorb revised BoQ quantities, and **`Cost versions`** to compare budget snapshots.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Activity Steps + Resource Productivity / Cost Accounts** |
| MS Project | **Task Quantities & Production Rate Calculation** |
| Spider Project | **Activity Volume, Productivity & Cost Components** |

## Common problems

- **Message says the selected task is a "manual task".** Manual tasks created directly in the Gantt have no BoQ rows or generator origin—select a task produced by **`F194`** to inspect its BoQ breakdown.
- **"Open a schedule that solves first."** Fix any logic loops and run **`F9`** so CPM dates are valid before editing generator ranges.
