# F128 — DPR to Schedule

## What it is for

Map extracted daily progress report (**`DPR`**) logbook rows to standardized **`Activity types`** and post verified actuals for a specific **`DPR`** number, **`Day`**, and **`Day starts`** cut-off straight into the schedule.

## When a planner uses it

- Converting daily offshore DPR logbook entries into schedule progress updates with full traceability.
- Standardizing free-text vessel log descriptions into consistent **`Activity types`** for rate and charter analytics.
- Posting a complete DPR day in one auditable step instead of editing activities one by one.

## Step-by-step

1. Open **`DPR to schedule (F128)`** via **`Ctrl+K` → `F128`**.
2. Enter the **`DPR`** identifier, **`Day`** date, and **`Day starts`** cut-off time.
3. Review and confirm the **`Activity types`** mappings for the incoming logbook rows.
4. Click **Post** to write the verified DPR rows into the schedule logbook and confirm the posted row count.
5. Run **`F9`** on the main schedule to refresh forecast dates from the posted actuals.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Progress Spotlight / Team Member Actuals Posting** |
| MS Project | **Update Project / Timesheet Actuals Import** |
| Spider Project | **Actuals Posting from Field DPR** |

## Common problems

- **"Enter the DPR number and its day first."** Both the DPR reference number and report day are mandatory before posting so every actual row carries an audit source.
- **"The change was refused."** Verify your user role has write access and that the schedule is unlocked.
