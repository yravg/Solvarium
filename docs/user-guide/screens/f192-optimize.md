# F192 — Optimize

## What it is for

Run multi-scenario schedule optimization to find the shortest finish date or lowest total/idle cost across different crew counts, calendars, and soft-logic sequences.

## When a planner uses it

- Exploring time-cost trade-offs (direct cost vs. idle cost vs. finish date) during bid planning or recovery planning.
- Comparing multiple resource-constrained schedule alternatives side by side on a Pareto scatter plot.
- Running targeted optimization on a critical sub-network without altering the rest of the master schedule.

## Step-by-step

1. Open **`Optimize (F192)`** via **`Ctrl+K` → `F192`** or from the Optimize / SolvaOpt toolbar.
2. Review the current **`Plans`** and **`Scenarios`**, or click **`Create New Scenario`** to define a new parameter set.
3. Choose your horizontal axis (**`Calendar days`**, **`Working days`**, **`End date`**) and vertical axis (**`Total cost`**, **`Direct cost`**, **`Idle cost`**).
4. Optionally enable **`Targeted Optimization`** to focus the solver on a specific milestone or WBS area.
5. Click **`Find solutions`**, then switch to **`Solutions`** to inspect candidate schedules and adopt the best one.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Resource Leveling + Manual What-If Scenarios (no built-in Pareto optimizer)** |
| MS Project | **Resource Leveling (no built-in multi-objective optimizer)** |
| Spider Project | **Resource-Constrained Optimization (SolvaOpt / ALICE-style solver)** |

## Common problems

- **Optimizer returns only one solution.** Ensure resources (`F17`), costs (`F32`), or soft links (`F191`) are defined so the solver has degrees of freedom to trade time against cost.
- **Too many near-identical points on the chart.** Enable **`Cluster near-equal`** to group similar solutions and surface distinct trade-offs.
