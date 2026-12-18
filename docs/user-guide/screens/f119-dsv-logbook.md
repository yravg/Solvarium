# F119 — DSV Logbook & Charter

## What it is for

Audit daily 24-hour DSV operational logbooks and charter-rate breakdowns—flagging **`Days not 24 h`**, repairing midnight `00:00` splits and `End` formulas, linking log rows to schedule activities, and saving the **`Charter summary`**.

## When a planner uses it

- Checking that every DSV DPR day adds up to exactly 24.0 hours before approving vessel charter invoices.
- Categorizing operational vs downtime hours (`Typed h`, `Cause`, `Down h`) by sealine, platform, and spool.
- Fixing broken midnight-crossing rows automatically before exporting the charter summary.

## Step-by-step

1. Open **`DSV logbook (F119)`** via **`Ctrl+K` → `F119`**.
2. Switch between **`Last 7 days`** and **`All days`** to scope the logbook view.
3. Inspect the KPI cards: **`Log rows`**, **`Days not 24 h`**, **`Activity types`**, and **`Rows on activities`**.
4. Review flagged non-24-hour days and apply the suggested `00:00` split and `End`-formula repair plan where needed.
5. Check downtime causes and save the **`Charter summary`** once hours reconcile.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **No native 24-hour marine charter logbook (usually external Excel)** |
| MS Project | **External Marine Daily Log Workbook** |
| Spider Project | **Actuals Log / Resource Time Sheet** |

## Common problems

- **KPI shows "Days not 24 h".** Click into the flagged day to see missing minutes or midnight-crossing entries, then apply the automatic `00:00` split fix.
- **Activity type picker is empty.** Ensure the DSV book's activity-type lookup sheet is loaded (or configure types in **`F128 DPR to schedule`**).
