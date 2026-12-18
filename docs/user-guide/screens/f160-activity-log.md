# F160 — Activity Log (Audit Trail)

## What it is for

Inspect the chronological audit trail of schedule edits, workbook writes, and user actions—filtered by **`Who`** and **`Kind`**—with one-click CSV export and restore-to-before-event undo.

## When a planner uses it

- Auditing who changed a baseline, pushed a vessel bar, or edited dates before a weekly client submission.
- Exporting a timestamped CSV audit log for contract claims or ISO quality records.
- Rolling the schedule back to the exact state right before a mistaken bulk action.

## Step-by-step

1. Open **`Activity log (F160)`** via **`Ctrl+K` → `F160`**.
2. Filter the event list by **`Who`** (**`Everyone`** or a specific user) and **`Kind`** (**`Every kind`** or a specific action type).
3. Click any row to inspect full details in the **`Selected event`** panel.
4. Click **`Export log as CSV`** to download the filtered audit trail.
5. To roll back a mistake, select the event, click **`Undo`**, and confirm to restore the plan to the state right before that event.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Audit Trail / Change Log (P6 EPPM Admin)** |
| MS Project | **Project Server Audit / Version History** |
| Spider Project | **Project Change Log / Action History** |

## Common problems

- **"Nothing written or edited yet."** The activity log records actions performed in the current project session and linked workbook operations; make an edit or open a tracked project to populate events.
- **Undo restored the plan, but Excel workbook is unchanged.** Restoring an event in `F160` reverts the Solvarium plan without automatically overwriting external Excel files—use **`F146 Write back`** when ready to update the workbook.
