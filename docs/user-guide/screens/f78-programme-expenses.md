# F78 — Expenses by Cost Centre (Programme)

## What it is for

Aggregate expenses across every project in a multi-project programme or portfolio, grouped by Cost Centre (`F58`), and export the combined table to CSV.

## When a planner uses it

- Rolling up capex/opex spend across multiple workstreams or sub-projects in a programme.
- Preparing executive portfolio cost summaries without manually merging spreadsheets from each project.
- Checking programme-wide spend by cost centre before and after resource levelling.

## Step-by-step

1. Open **`Expenses by cost centre (F78)`** via **`Ctrl+K` → `F78`**.
2. If no portfolio is loaded yet, click **`Open portfolio`** to open EPS / Portfolio management (`F214`) and load or create a multi-project programme.
3. Review the rolled-up expense totals per Cost Centre across all member projects.
4. Click **`Export CSV`** to download the programme cost-centre summary for finance or executive reporting.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **EPS / Portfolio Cost Account Roll-up** |
| MS Project | **Master Project Cost Summary** |
| Spider Project | **Programme Expenses by Cost Centre** |

## Common problems

- **Screen shows "No programme yet."** Click **`Open portfolio`** to group projects into a programme in **`F214`**, then return to **`F78`**.
- **Individual project costs are missing from the roll-up.** Verify each member project has cost components (`F32`) mapped to matching Cost Centres (`F58`).
