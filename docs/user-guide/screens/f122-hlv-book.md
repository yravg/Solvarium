# F122 — HLV Book (Heavy Lift Vessel)

## What it is for

Manage Heavy Lift Vessel (HLV) campaign books—tracking baseline, actual, and forecast hours by charter class (`Baseline h`, `Actual h`, `Forecast h`, `To date h`, `Last 24 h`), bilingual labels (**`English`**, **`Local`**, **`Both`**), period close-out (**`Close period`**), and print mode.

## When a planner uses it

- Running daily or weekly HLV installation cut-offs and writing closed DPR periods cleanly back to schedule activities.
- Switching between **`English`**, **`Local`**, and **`Both`** text modes for international marine crews and operators.
- Loading the synthetic sample book (**`Load sample book`**) to verify HLV reporting formats before offshore execution.

## Step-by-step

1. Open **`HLV book (F122)`** via **`Ctrl+K` → `F122`**.
2. Click **`Load sample book`** if testing, or open your active HLV campaign book.
3. Choose display text mode (**`English`**, **`Local`**, or **`Both`**) and inspect the **`Cut-off`**, hours table, and charter-class breakdown.
4. Click **`Close period`** to lock the DPR cut-off and write the actuals to linked schedule activities (or **`Reset edits`** to discard unsaved changes).
5. Toggle **`Print`** mode to generate a clean printable HLV period sheet.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **External HLV DPR & Period Close-Out Workbook** |
| MS Project | **External Heavy-Lift Progress Sheet** |
| Spider Project | **Vessel Period Progress Book** |

## Common problems

- **"Refused" message when closing a period.** Provide a valid reason/cut-off confirmation and ensure no blocking validation errors exist before clicking **`Close period`**.
- **Want to inspect crane lift hook loads or piling blow counts.** Open **`F123 HLV registers`** alongside `F122`.
