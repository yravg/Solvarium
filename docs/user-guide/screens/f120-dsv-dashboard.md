# F120 — DSV Dashboard & S-Curve

## What it is for

Track DSV campaign progress at a glance—showing **`Weighted complete`** (`Previous %`, `Today %`, `Cumulative %`), **`Gantt rows done`**, **`Forecast finish`** delta vs previous cut-off, an interactive **`S-curve chart`**, and one-click DPR block copy.

## When a planner uses it

- Preparing the daily offshore management brief with weighted S-curve progress and sealine/spool installation counts.
- Comparing today's **`Forecast finish`** against the previous cut-off to spot slippage immediately.
- Copying the formatted DPR summary block straight into an email or client report, or saving the **`S-Curve sheet`**.

## Step-by-step

1. Open **`DSV dashboard (F120)`** via **`Ctrl+K` → `F120`**.
2. Review the top KPI cards: **`Weighted complete`** (with delta since previous cut-off), **`Gantt rows done`**, and **`Forecast finish`**.
3. Inspect the **`S-curve chart`** and sealine/spool breakdown table (`Sealine`, `Scope`, `Installed`, `Export side`, `Receiving side`, `Removals recovered`).
4. Copy the **DPR block** for your daily email update, or save the **S-Curve sheet** back to the project book.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **P6 Visualizer S-Curve + Custom Progress Dashboard** |
| MS Project | **Burndown / S-Curve Visual Report** |
| Spider Project | **S-Curve & Weighted Progress Dashboard** |

## Common problems

- **Delta vs previous cut-off shows `0` or blank.** Load at least two cut-off snapshots (or a previous period book) so Solvarium can calculate period-over-period progress and finish deltas.
- **Weighted complete differs from simple row count.** `Weighted complete` uses activity weight (`Weight d`) rather than unweighted task count.
