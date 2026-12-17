# 4. Scheduling, Leveling, Baselines & Analysis

Solvarium's Rust + WebAssembly engine performs minute-level scheduling, resource leveling, risk simulation, and schedule quality checks locally in your browser.

## Critical Path Method (`F9`)

- Press **`F9`** (or click **Schedule**) to compute Early/Late Start & Finish, Total Float, Free Float, Driving Relationships, and Critical Path Drag.
- Supports **FS / SS / FF / SF** logic links, positive and negative lags, multiple project and resource calendars, constraints (SNET, FNLT, MSO, MFO, ALAP), and retained logic vs. progress override.

## Resource Leveling & Optimization

| Engine | Purpose | When to use |
|---|---|---|
| **SolvaLevel (AIRL)** | Deterministic priority-based resource leveling | Fast, reproducible resource leveling with P6-compatible priority rules and calendar awareness |
| **SolvaOpt** | Metaheuristic RCPSP optimizer | Finding shorter feasible schedules when crews, equipment, or space are tightly constrained |

Compare before and after side by side in **Now vs Levelled (`F208`)** or inspect resource peaks in the **Usage Profile** and **Usage Spreadsheet** panes.

## Baselines, Global Change & Enterprise Dictionaries

- **Baselines Manager (`F209`)** — Attach multiple baselines, compare variance columns and baseline bars on the Gantt, and update baselines cleanly.
- **Curves & Financial Periods (`F210`)** — Assign front-loaded, bell, or custom resource/cost curves and store period performance.
- **Global Change (`F211`)** — Preview and apply bulk rule-based edits across activities, codes, and UDFs with undo support.
- **Enterprise & Shared Dictionaries (`F213`)** and **EPS & Multi-Project Workspace (`F214`)** — Organize portfolios, shared calendars, and enterprise resource pools.

## Schedule Health, Risk & Forensics

- **SolvaHealth · DCMA 14-Point Check (`F85`)** — Instant pass/fail scoring across all 14 DCMA metrics (missing logic, leads, lags, high duration, high float, negative float, constraints, missed tasks, CPLI, BEI) with one-click drill-down and DOCX export.
- **SolvaRisk · Monte Carlo Simulation (`F66`)** — Run thousands of duration and cost iterations in Rust/WASM to obtain P50/P80/P90 completion dates, tornado sensitivity charts, and criticality indices.
- **Forensic Delay Analysis & Time Impact Analysis (TIA)** — Compare period updates, isolate critical path shifts, insert fragnets, and generate structured delay reports.

<p align="center"><img src="../brand/readme/analysis-dcma-montecarlo.webp" width="880" alt="Solvarium DCMA 14-point schedule health analysis"></p>
