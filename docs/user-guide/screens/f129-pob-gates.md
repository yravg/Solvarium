# F129 — POB & Gates (Personnel on Board)

## What it is for

Track vessel Personnel on Board (**`POB against beds`**) capacity and certificate readiness (**`expired`**, **`expiring`**, **`duplicates`**) from a POB workbook while strictly ignoring all personal identity columns and sheets (names, passports, birth dates, ID numbers are never read or saved).

## When a planner uses it

- Verifying that planned crew ramp-ups on an offshore accommodation barge or DSV/HLV/PLV do not exceed available **`Beds`**.
- Catching expired or expiring offshore safety certificates and duplicate POB entries before crew change-out.
- Maintaining privacy-safe headcount gates without storing any personally identifiable information (PII) in the schedule workspace.

## Step-by-step

1. Open **`POB and gates (F129)`** via **`Ctrl+K` → `F129`**.
2. Enter the **`Vessel`**, available **`Beds`**, and **`Day`**.
3. Click **`Read POB list`** and select your POB Excel workbook.
4. Review the privacy-safe summary: total headcount on the list, columns/sheets deliberately not read, and counts for **expired**, **expiring**, and **duplicate** certificates.
5. Check **`POB against beds`** to confirm accommodation capacity before approving crew mobilization.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Resource Limit (Beds) vs Demand Histogram + External POB Sheet** |
| MS Project | **External Offshore POB & Bed-Capacity Tracker** |
| Spider Project | **Resource Capacity Gate (Accommodation Beds)** |

## Common problems

- **"Enter the vessel first."** Specify the target vessel name before reading a POB workbook so headcount binds to the right vessel.
- **Notice lists columns/sheets "not read".** That is intentional privacy protection: Solvarium never reads or stores names, passport numbers, birth dates, or ID numbers—only aggregate vessel headcounts and certificate status counts.
