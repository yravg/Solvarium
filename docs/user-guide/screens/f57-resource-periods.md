# F57 — Resource Periods

## What it is for

Define time-phased changes in resource availability (headcount/equipment count), daily cost rates, productivity factors, overtime allowances, and production rates across date periods.

## When a planner uses it

- Modelling ramp-up and demobilization (for example, 4 welders in Month 1, 12 welders in Month 2–4, 4 welders in Month 5).
- Entering seasonal productivity drops (monsoon, winter) or scheduled overtime windows for recovery planning.
- Updating unit cost rates by year or contract escalation period without changing historical actuals.

## Step-by-step

1. Open **`Resource periods (F57)`** via **`Ctrl+K` → `F57`**.
2. Select a resource from the **`RESOURCES`** list on the left.
3. Choose the tab for the parameter you want to vary over time: **`Availability and cost`**, **`Productivity`**, **`Overtime`**, or **`Production`**.
4. Click **`Add period`**, enter the **`START`**, **`FINISH`**, **`QTY`**, and **`COST / D`** (or productivity/overtime value), and optionally set **`REPEAT`**.
5. Click **`Apply`** to save the periods to the schedule (or **`Cancel`** to discard), then re-run CPM / levelling (`F9` / `F18`).

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Resources → Units & Prices (Effective Date rows)** |
| MS Project | **Resource Information → Resource Availability & Cost Rate Tables** |
| Spider Project | **Resource Availability / Productivity / Cost Periods** |

## Common problems

- **Resource peak still uses the flat default count.** Confirm you clicked **`Apply`** after adding period rows, and check that period start/finish dates overlap the activity dates.
- **Overtime period did not shorten an activity.** Re-run resource levelling (`F18`) after saving **`Overtime`** periods so the engine recalculates duration and peak demand.
