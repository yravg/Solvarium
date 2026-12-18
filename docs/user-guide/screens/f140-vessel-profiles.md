# F140 — Vessel Profiles (Production Rate Library)

## What it is for

Maintain the historical vessel production-rate **`Library`**—tracking **`Vessels`**, **`Curves`**, and **`Activity types`**, importing close-out DPR data into versioned profiles, confirming low-confidence activity mappings, and exporting anonymized profiles.

## When a planner uses it

- Building a reusable corporate library of real offshore vessel productivity curves from completed campaigns.
- Importing close-out DPR workbooks into a new profile version without overwriting frozen historical benchmarks.
- Confirming unmapped or low-confidence DPR activity descriptions (**`Confirm activity mapping`**) before feeding rates into **`F141`**–**`F143`**.

## Step-by-step

1. Open **`Vessel profiles (F140)`** via **`Ctrl+K` → `F140`**.
2. Review the **`Library`** summary cards: **`Vessels`**, **`Curves`**, and **`Activity types`** (including count needing confirmation).
3. Import a close-out DPR file to create or update a versioned vessel profile.
4. Review any low-confidence **`DPR`** activity mappings, select the matching standard activity type, and click **`Confirm`** (or accept suggested mappings).
5. Export the anonymized profile when sharing benchmarks across bids or packages.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **External Historical Productivity & Vessel Benchmark Database** |
| MS Project | **External Productivity Norm Library** |
| Spider Project | **Reference Books (Historical Productivity Norms)** |

## Common problems

- **Profile imports as a new version instead of updating the existing one.** Frozen historical versions are protected from overwrites so prior bid bases remain auditable.
- **"Activity types to confirm" count stays high.** Confirm the remaining free-text DPR descriptions in the mapping queue so **`F141 Rate dashboard`** includes those days accurately.
