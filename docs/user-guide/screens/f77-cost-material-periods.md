# F77 — Cost and Material Periods

## What it is for

View and export time-phased cost component and material totals broken down by week, month, quarter, or year across Total, Planned, and Actual bases.

## When a planner uses it

- Producing monthly cost phasings (S-curve data tables) for project controls and finance teams.
- Comparing planned vs. actual spend or material consumption across financial periods (`F210`).
- Exporting clean period tables to CSV for Excel dashboards or invoice verification.

## Step-by-step

1. Open **`Cost and material periods (F77)`** via **`Ctrl+K` → `F77`**.
2. Choose the **`BASIS`** toggle: **`Total`**, **`Planned`**, or **`Actual`**.
3. Pick the time bucket under **`PERIOD`**: **`Week`**, **`Month`**, **`Quarter`**, or **`Year`** (or click **`Financial Periods`** to open `F210` and edit custom accounting calendars).
4. Switch between the **`Cost components`** and **`Materials`** tabs to inspect each breakdown.
5. Click **`Export CSV`** to download the active period table for Excel or reporting.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Financial Period Performance / Resource & Cost Usage Spreadsheet** |
| MS Project | **Task Usage / Resource Usage (Timephased Cost & Work)** |
| Spider Project | **Cost & Material Period Tables** |

## Common problems

- **`Actual` toggle is disabled.** Set a project Data Date (via **`F218 Weekly Progress`** or **`F07`**) and record actuals first; nothing is booked as actual before a Data Date exists.
- **Need custom accounting cut-off dates (e.g., 25th of each month).** Click **`Financial Periods`** to configure custom financial periods in **`F210`**.
