# F157 — SIMOPS Board (Simultaneous Operations)

## What it is for

Detect and manage Simultaneous Operations (**`SIMOPS windows`**) where multiple vessels or activities overlap at the same offshore platform—tracking **`Permit needed`**, **`Notify OIM`**, **`Approved`**, and **`Next to clear`** with one-click status workflow buttons.

## When a planner uses it

- Identifying every overlapping marine/platform window that requires a SIMOPS permit or Offshore Installation Manager (OIM) notification.
- Tracking clearance workflow states (**`Request`**, **`Approve`**, **`Reset`**) ahead of offshore mobilization.
- Prioritizing the **`Next to clear`** SIMOPS window during weekly marine readiness reviews.

## Step-by-step

1. Open **`SIMOPS board (F157)`** via **`Ctrl+K` → `F157`**.
2. Review the summary KPIs: **`SIMOPS windows`**, **`Permit needed`**, **`Notify OIM`**, **`Approved`**, and **`Next to clear`**.
3. Click any SIMOPS window row to inspect the overlapping vessels, platform, and dates.
4. Update clearance status using the **`Request`**, **`Approve`**, or **`Reset`** buttons as permits progress.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Manual Location/Platform Overlap Check + External SIMOPS Matrix** |
| MS Project | **External SIMOPS Matrix Spreadsheet** |
| Spider Project | **Spatial Clash & SIMOPS Register** |

## Common problems

- **Seeing synthetic sample campaign.** Link your vessel workbook with platform coordinates (**`F147`**) so SIMOPS detection runs against your own campaign.
- **An overlap is not listed.** Confirm both overlapping activities share the same platform code and have calculated dates (`F9`).
