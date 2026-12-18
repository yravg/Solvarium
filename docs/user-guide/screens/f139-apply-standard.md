# F139 — Apply a Standard

## What it is for

Validate a standard's **`Test vectors`** and **`Bindings`**, inspect a dry-run **`Preview`** of every contract date (CD) difference and float impact, and safely **`Apply`** (or **`Unapply`**) the standard onto the open project.

## When a planner uses it

- Rolling out an updated contract/reporting standard to a project and checking which Completion Dates (CDs) differ from the workbook before committing.
- Verifying that 100% of test vectors and workbook bindings pass prior to stamping CDs.
- Reverting a freshly applied standard cleanly while preserving full history of both versions.

## Step-by-step

1. Open **`Apply a standard (F139)`** via **`Ctrl+K` → `F139`**.
2. Review the pre-flight checklist: **`Test vectors`** pass count, **`Bindings`** pass count, and **`Preview`**.
3. On the **`Preview`** tab, inspect every flagged CD difference and forecast-vs-required float line.
4. Switch to **`Apply`**, confirm the target project and version, and run Apply to stamp the CDs.
5. If anything looks wrong after applying, use **Unapply** to restore the pre-apply snapshot while keeping both records in history.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Apply Template / Update Project Standards with Dry-Run Preview** |
| MS Project | **Apply Enterprise Template** |
| Spider Project | **Apply Reference Book Standard to Project** |

## Common problems

- **"Apply stopped at step..."** A test vector or workbook binding failed—fix the failing rule in **`F138 Rules and bindings`** before re-running Apply.
- **No CDs stamped because preview showed differences.** Review the **`Preview`** diffs carefully and confirm the apply dialog rather than clicking Cancel.
