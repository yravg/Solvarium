# F131 — Time to CD (Completion Date Monitor)

## What it is for

Monitor **`Time to each open CD`** across your schedules—showing **`Required`** date, **`Forecast`**, **`Float`**, and **`Days left`** from the current **`data date`**, and letting you set the **`Driver schedule`**.

## When a planner uses it

- Running a weekly countdown to every open contractual Completion Date (CD) across master, vessel, and recovery schedules.
- Switching the **`Driver schedule`** to see how each schedule's forecast alters CD float.
- Spotting negative float against a required CD early enough to trigger recovery in **`F219`**.

## Step-by-step

1. Open **`Time to CD (F131)`** via **`Ctrl+K` → `F131`**.
2. Confirm the active **`data date`** and select the **`Driver schedule`** from the picker.
3. Inspect the **`Time to each open CD`** table (`CD`, `Required`, forecast, **`Float`**, **`Days left`**).
4. Click **`Open schedule`** on any driving schedule to jump straight to the Gantt and investigate negative float.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Milestone Finish Variance / Target Date Float Monitor** |
| MS Project | **Finish Variance / Deadline Countdown View** |
| Spider Project | **Target Date Buffer & Countdown Monitor** |

## Common problems

- **"Every CD of this contract is achieved."** All contractual Completion Dates are already marked achieved—check **`F130 Contract dates`** if an upcoming CD has not yet had its NTP issued.
- **Float does not match my latest update.** Confirm the selected **`Driver schedule`** is your current live schedule rather than an older baseline.
