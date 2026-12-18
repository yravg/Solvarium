# F155 — Weather Windows & Downtime

## What it is for

Model offshore weather downtime over a chosen **`Weather window (engine days)`** (**`From`** → **`To`**)—either as a **`Fixed share of window days`** or **`Sea-state limits against an Hs series`**—generating a separate weather scenario without mutating the open schedule.

## When a planner uses it

- Stress-testing a marine installation campaign against monsoon or winter significant-wave-height (`Hs`) limits.
- Applying a contractual weather-downtime allowance (e.g., 20% fixed share across a window) as a clean what-if scenario.
- Comparing the resulting weather scenario against the base plan in **`F154 Scenario book`** and **`F153`**.

## Step-by-step

1. Open **`Weather windows (F155)`** via **`Ctrl+K` → `F155`**.
2. Set the **`Weather window (engine days)`** using **`From`** and **`To`** (whole days with `To` after `From`).
3. Choose the downtime model: **`Fixed share of window days`** or **`Sea-state limits against an Hs series`**.
4. Apply the weather window—Solvarium creates a new scenario while leaving your open schedule untouched.
5. Click **`Scenario book`** (`F154`) to review or export the new weather scenario alongside your base schedule, or click **`Reset`** to clear inputs.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Weather Calendars / Primavera Risk Weather Modelling** |
| MS Project | **Manual Non-Working Weather Exceptions** |
| Spider Project | **Probabilistic Weather Calendars & Risk Scenarios** |

## Common problems

- **"No activity is booked on a vessel, so there is nothing to stop for weather."** Assign marine vessels to your offshore activities (or link a vessel Gantt workbook) before running weather downtime.
- **"The window needs whole days with To after From."** Enter integer day numbers where `To` is greater than `From`.
