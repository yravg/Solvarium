# F19 — Scheduling Options

## What it is for

Configure how Solvarium's CPM and resource-levelling engines calculate dates, float, critical path, retained logic vs. progress override, and Spider/P6 calculation semantics.

## When a planner uses it

- Before running `F9` on an imported Primavera P6 or Spider Project schedule so calculation rules match the original tool.
- When switching between Retained Logic and Progress Override after out-of-sequence progress is recorded.
- When configuring how critical activities are defined (Total Float `<= 0` vs. Longest Path) or checking deterministic reruns.

## Step-by-step

1. Open **`Scheduling options (F19)`** via **`Menus → Calculation → Scheduling options`** or **`Ctrl+K` → `F19`**.
2. Review the **`General`** tab to set calculation scope, direction (forward/backward), and duration rules.
3. Switch to **`P6 options`** (for Primavera P6 schedules) or **`Semantics profile`** (for Spider/day-grid schedules) to align retained logic, relationship lag calendars, and critical-path criteria.
4. Open **`Reserves`** or **`Resource-constrained`** if you are scheduling with duration reserves or resource-levelling constraints.
5. Click **`Apply`** to save options with the current project version, then run **`Calculate CPM`** (or press **`F9`**) to recalculate. Use **`Reset to defaults`** to revert custom settings.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Schedule Options (`F9` → Options)** |
| MS Project | **Project Options → Schedule** |
| Spider Project | **Calculation → Scheduling Parameters** |

## Common problems

- **Dates differ from Primavera P6 after import.** Open the **`P6 options`** tab in **`F19`**, verify Retained Logic vs. Progress Override and lag calendar settings, click **`Apply`**, and re-run **`Calculate CPM`**.
- **Changes do not take effect on the Gantt.** Clicking a radio button or tab does not recalculate until you click **`Apply`** and run **`Calculate CPM`**.
- **Want to prove repeatable scheduling results.** Click **`Check identical on rerun`** to verify deterministic calculation across consecutive runs.
