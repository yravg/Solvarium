# F67 — Measurement Round

## What it is for

Run a structured periodic progress collection cycle—splitting the schedule by top-level WBS phase, sending web or sub-file progress forms to area managers, and consolidating their returned actuals cleanly into the master schedule.

## When a planner uses it

- Collecting weekly or monthly progress updates from multiple subcontractors or discipline leads without emailing the whole master schedule.
- Splitting a master schedule into phase sub-files and merging them back after field managers enter actuals.
- Auditing returned progress before consolidating it into the Data Date update.

## Step-by-step

1. Open **`Measurement round (F67)`** via **`Ctrl+K` → `F67`**.
2. Pick the reporting Data Date and click **`New round`** so each top-level WBS phase gets a manager and progress form.
3. On **`Distribute and return`**, send out forms (or use **`WEB entry client`** for browser-based field updates and **`Sub-file split and merge`** for offline sub-schedules).
4. Review returned percentages, actual starts/finishes, and remaining durations on the **`Consolidate`** tab.
5. Check **`Targets`** to verify milestone impacts before locking the consolidated update and pressing **`F9`**.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Update Progress / Team Member Progress Forms & Check-Out/Check-In** |
| MS Project | **Subproject Consolidation / Status Update Requests** |
| Spider Project | **Measurement Round (Distribute, Return & Consolidate Actuals)** |

## Common problems

- **Screen shows "No round yet."** Set the Data Date and click **`New round`** to generate the first distribution pack.
- **Only one phase appears when creating a round.** Measurement rounds split by top-level WBS phases; create WBS branches in **`F21 WBS & Structures`** first.
