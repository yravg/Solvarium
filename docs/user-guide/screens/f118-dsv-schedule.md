# F118 — DSV Schedule (Diving Support Vessel)

## What it is for

Manage Diving Support Vessel (DSV) campaign schedules—tracking **`Complete`**, **`In progress`**, and **`Planned`** tasks by location, duration hours, and special status codes (`1e-05` fabrication, `2e-05` shutdown, `3e-05` operator scope)—with multi-book folder drop, date shifting, and print mode.

## When a planner uses it

- Reviewing daily DSV diving, spool tie-in, and inspection sequences with quick `-7d`, `-1d`, `Today`, and `+1d` look-around controls.
- Reading a folder of DSV Excel workbooks (`.xlsx` / `.xlsm`) in one drop to consolidate campaign progress.
- Interpreting legacy Excel status-code markers (`1e-05`, `2e-05`, `3e-05`) cleanly at `0%` without corrupting sheet averages.

## Step-by-step

1. Open **`DSV schedule (F118)`** via **`Ctrl+K` → `F118`**.
2. Drop or load a folder of DSV `.xlsx` / `.xlsm` workbooks (or view the active DSV schedule).
3. Use the date navigation buttons (**`-7`**, **`-1`**, **`Today`**, **`+1`**) to shift the active window.
4. Review the task table (`No`, `Task`, `Location`, `Dur h`, `Start`, `Finish`, `Kind`, `Bar`) and status KPIs (**`Complete`**, **`In progress`**, **`Planned`**).
5. Toggle **`Print`** mode when preparing a clean handover sheet for the offshore supervisor.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Filtered Vessel / Marine Sub-Schedule Layout** |
| MS Project | **Filtered DSV Task Sheet** |
| Spider Project | **Resource/Vessel-Filtered Campaign Gantt** |

## Common problems

- **"The folder holds no .xlsx or .xlsm book."** Confirm the selected folder contains Excel DSV schedule books rather than PDFs or CSVs.
- **Tasks show `0%` with tiny decimal codes (`1e-05` / `2e-05` / `3e-05`).** Solvarium intentionally interprets those standard offshore Excel codes as fabrication, shutdown, and operator-scope markers at `0%`.
