# Solvarium User Guide

Welcome to **Solvarium** — a fast, local-first enterprise project scheduling and project controls workbench powered by **Rust + WebAssembly** and running right in your browser.

No Docker, no Node.js, no Rust toolchain, and no cloud account are required to use Solvarium.

```mermaid
flowchart LR
    A["1. Start Solvarium<br/>(/demo or 1-click installer)"] --> B["2. Open a Project<br/>(Clean-room Demo or Import)"]
    B --> C["3. Pick Your Mode<br/>(Simple · Modern · Classic P6)"]
    C --> D["4. Schedule & Level<br/>(F9 CPM · SolvaLevel · SolvaOpt)"]
    D --> E["5. Check Quality & Risk<br/>(DCMA 14 · Monte Carlo · TIA)"]
    E --> F["6. Export Anywhere<br/>(.slv · .xer · .sprj · .xlsx · PDF)"]
```

## Chapters

1. **[Install & Start](01-install-and-start.md)** — Try instantly at `/demo`, install on Windows 10/11 (`Solvarium-Setup.exe`, portable ZIP, or PowerShell), macOS (`Solvarium-Mac.dmg`), Linux (`install.sh`), or optional Docker.
2. **[First Project & Workspace Modes](02-first-project-and-modes.md)** — Launch built-in clean-room demos (*Riverside Depot*, *Solvarium Bridge #5*) and switch between **Simple Mode**, **Modern**, and **Classic P6**.
3. **[File Formats: `.slv`, P6, Spider & MS Project](03-formats-slv-p6-spider-msp.md)** — Import and export `.slv`, Primavera P6 `.xer` / XML, Spider Project `.sprj`, MS Project XML, and Excel workbooks without losing source fidelity.
4. **[Scheduling, Leveling, Baselines & Analysis](04-scheduling-leveling-analysis.md)** — Run F9 CPM, level resources with SolvaLevel & SolvaOpt, manage Baselines (`F209`), check DCMA 14-point health (`F85`), run Monte Carlo risk (`F66`), and perform forensic TIA.
5. **[Benchmarks, CLI & Automation](05-benchmarks-and-cli.md)** — Run live `1k` / `10k` / `35k` schedule benchmarks (`F212`) and automate workflows with 156 `solv.*` CLI/MCP tools (`F173`).
6. **[FAQ & Privacy](06-faq.md)** — How the browser-launcher works, where your data lives, licensing (Apache-2.0 + `LICENSE-BRAND.md`), and clean-room demo boundaries.
7. **[Solver Plugins & Python Benchmarks](07-solver-plugins-python-benchmarks.md)** — Inject custom Python, HTTP, or Browser JS/WASM solvers (`solvarium.solver.v1`), verify feasibility with Solvarium's Rust verifier, and benchmark head-to-head in `F212`.

## Planner Task Guides (Step-by-Step)

Task-based guides written for Primavera P6, Microsoft Project, and Spider Project planners — also available inside the app under **Help → How-to Center (`F220`)**:

1. **[Getting Started](10-getting-started.md)** — Pick Simple, Modern, or Classic P6 mode, use `Ctrl+K`, and navigate by F-number.
2. **[Open the Demo Project](11-open-demo-project.md)** — Load clean-room demos (*Riverside Depot*, *MeuPredio 2022*) from Projects Home (`F11`).
3. **[Import P6 XER / XML, MS Project & Spider `.sprj`](12-import-schedules.md)** — Use SolvaImport (`F16`) and verify fidelity (`F45`).
4. **[Build a Schedule from Scratch](13-build-schedule-from-scratch.md)** — WBS (`F21`), activities (`F01`), relationships, calendars (`F03`), and resources (`F17`).
5. **[Schedule (F9), Critical Path & Float](14-schedule-f9-critical-path.md)** — Run `F9` CPM, read red critical bars, Total Float (`F06`), and `'Why?'` trace (`F53`).
6. **[Set and Compare Baselines](15-baselines-and-compare.md)** — Maintain and assign baselines (`F209`) and run schedule diffs (`F36`).
7. **[Weekly Progress Update & Look-Ahead](16-weekly-progress-lookahead.md)** — Advance Data Date, status active tasks, catch out-of-sequence work, and copy 2W/3W/6W look-aheads (`F218`).
8. **[Recovery & Delay Analysis (TIA)](17-recovery-and-delay-tia.md)** — Test 4 recovery levers and run Change Order / fragnet TIA (`F219`, `F113`).
9. **[Reports & Export](18-reports-and-export.md)** — Export `.slv`, `.xer`, P6 XML, MS Project XML, Excel, PDF (`F12`, `F159`) and S-Curves (`F47`).
10. **[Planner Glossary (P6 / MSP / Spider → Solvarium F-Numbers)](19-planner-glossary.md)** — Map familiar planning terms straight to permanent Solvarium screen numbers.

## Secondary Screen Guides (By F-Number)

Short reference guides for the most-used secondary planning screens — each linked directly from the window `?` Help button and searchable in **`F220 How-to Center`**:

- **Scheduling & Logic:** [F19 Scheduling Options](screens/f19-scheduling-options.md) · [F15 Links Table](screens/f15-links.md) · [F63 Targets & Buffers](screens/f63-targets-buffers.md) · [F69 Interruptions](screens/f69-interruptions.md) · [F191 Logic Review](screens/f191-logic-review.md) · [F192 Optimize](screens/f192-optimize.md) · [F48 Fragnets & Reference Books](screens/f48-fragnets-reference-books.md)
- **Resources & Materials:** [F51 Crews, Skills & Teams](screens/f51-crews-skills-teams.md) · [F57 Resource Periods](screens/f57-resource-periods.md) · [F59 Materials & Deliveries](screens/f59-materials.md)
- **Cost & Earned Value:** [F46 Earned Value](screens/f46-earned-value.md) · [F32 Cost Components](screens/f32-cost-components.md) · [F58 Cost Centres](screens/f58-cost-centres.md) · [F64 Funding & Cash Flow](screens/f64-funding-cashflow.md) · [F77 Cost & Material Periods](screens/f77-cost-material-periods.md) · [F78 Programme Expenses](screens/f78-programme-expenses.md)
- **Risk, Scenarios & Trends:** [F43 Analyze Risks](screens/f43-analyze-risks.md) · [F60 Three Scenarios](screens/f60-three-scenarios.md) · [F61 Switch & Trigger](screens/f61-switch-trigger.md) · [F62 Trend & Variance](screens/f62-trend-variance.md) · [F84 Schedule Changes](screens/f84-schedule-changes.md)
- **Tables, UDFs & Visuals:** [F09 Table Engine](screens/f09-table.md) · [F49 User Fields & Formulas](screens/f49-user-fields-formulas.md) · [F26 Bulk Editing](screens/f26-bulk-editing.md) · [F52 Signals & Indicators](screens/f52-signals-indicators.md) · [F72 Time-Location Chart](screens/f72-time-location.md)
- **Progress, Publishing & Automation:** [F67 Measurement Round](screens/f67-measurement-round.md) · [F65 Publish](screens/f65-publish.md) · [F76 Alerts & Recommendations](screens/f76-alerts-recommendations.md) · [F31 Undo & Logbook](screens/f31-undo-logbook.md) · [F71 Script Editor](screens/f71-script-editor.md) · [F207 Pipeline](screens/f207-pipeline.md) · [F190 New Schedule](screens/f190-new-schedule.md) · [F25 Performance & Determinism](screens/f25-performance-capacity.md)
