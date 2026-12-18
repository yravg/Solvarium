# F127 — Field Extract (DPR Value Extraction)

## What it is for

Extract structured progress values from PDF, Excel (`.xlsx`, `.xlsm`), or Word (`.docx`) field reports (up to 50 MB each) for a chosen **`Vessel`**, sending extracted findings straight to Review without storing the raw file, or opening an Excel report in **`F182 GridCraft`**.

## When a planner uses it

- Pulling daily actuals, quantities, and events out of incoming PDF/Word/Excel DPRs without manual re-typing.
- Keeping raw client/contractor files out of the database (**only extracted values are kept**).
- Opening an Excel DPR directly in **`Open in GridCraft`** (`F182`) when visual inspection or manual edits are needed.

## Step-by-step

1. Open **`Field extract (F127)`** via **`Ctrl+K` → `F127`** (or from **`F126 Field reports`**).
2. Enter or select the **`Vessel`** that the field reports belong to.
3. Click **`Read files`** and pick one or more `.pdf`, `.xlsx`, `.xlsm`, or `.docx` field reports (max 50 MB each).
4. Review the extraction summary showing files read and new findings sent to Review.
5. Optionally click **`Open in GridCraft`** to inspect or edit an Excel report side by side.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Manual DPR Transcription into Activity Updates** |
| MS Project | **Manual Progress Entry from Site Reports** |
| Spider Project | **Field Report Data Extraction** |

## Common problems

- **File rejected as too large.** Keep individual field reports at or below 50 MB (compress embedded photos in PDF/Word DPRs if needed).
- **Extracted findings did not update the schedule automatically.** Findings are sent to Review first so a planner can verify them before posting via **`F128 DPR to schedule`**.
