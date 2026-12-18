# F126 — Field Reports (Inbox & Classifier)

## What it is for

Scan a local field-report folder by filename only—classifying DPRs and field documents by **`Classes`** and **`Vessels`**, counting **`DPR days`** and unknown files, and automatically excluding personal-data files without ever opening, copying, or moving them.

## When a planner uses it

- Auditing a messy offshore share folder to see which vessel DPR days are received, missing, or unrecognized.
- Ensuring personal-data files (passports, medical, HR lists) are strictly excluded and never opened.
- Preparing a clean list of verified field reports to extract in **`F127 Field extract`**.

## Step-by-step

1. Open **`Field reports (F126)`** via **`Ctrl+K` → `F126`**.
2. Click **`Pick folder`** and choose your local field-report directory.
3. Review the inbox totals (`files`, `typed with a day`, `unknown to look at`, `records`, `excluded`).
4. Inspect the **`Classes`** and **`Vessels`** breakdown tables (checking **`DPR days`** coverage per vessel).
5. Proceed to **`F127 Field extract`** to extract structured values from the verified DPR files.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Manual Folder Audit of Incoming Site/Vessel DPRs** |
| MS Project | **Manual Progress Report Intake Folder** |
| Spider Project | **Field Report Inbox** |

## Common problems

- **Files appear under "unknown to look at".** Rename or standardize non-standard filenames (including vessel code and date) so Solvarium can classify their report class and day automatically.
- **Worried about privacy or accidental file moves.** `F126` reads filenames only—it never opens, copies, or moves files, and automatically excludes personal-data files.
