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
- **Progress, Publishing & Automation:** [F67 Measurement Round](screens/f67-measurement-round.md) · [F65 Publish](screens/f65-publish.md) · [F76 Alerts & Recommendations](screens/f76-alerts-recommendations.md) · [F31 Undo & Logbook](screens/f31-undo-logbook.md) · [F71 Script Editor](screens/f71-script-editor.md) · [F100 Execute Script](screens/f100-execute-script.md) · [F103 Data Transfer](screens/f103-data-transfer.md) · [F104 Properties](screens/f104-properties.md) · [F160 Activity Log](screens/f160-activity-log.md) · [F30 Headless CLI & API](screens/f30-headless-cli-api.md) · [F86 Skills](screens/f86-skills.md) · [F87 Knowledge Base](screens/f87-knowledge-base.md) · [F207 Pipeline](screens/f207-pipeline.md) · [F190 New Schedule](screens/f190-new-schedule.md) · [F25 Performance & Determinism](screens/f25-performance-capacity.md)
- **Workspace, Settings, Onboarding & Admin:** [F27 Glossary](screens/f27-glossary.md) · [F40 Workplace Settings](screens/f40-workplace-settings.md) · [F42 Guided Tutorials](screens/f42-guided-tutorials.md) · [F50 Language & Locale](screens/f50-language-locale.md) · [F56 Themes & Accessibility](screens/f56-themes-accessibility.md) · [F74 Users & Access Rights](screens/f74-users-access-rights.md) · [F171 Extensions](screens/f171-extensions.md) · [F181 Project Folders](screens/f181-project-folders.md) · [F183 Agent Team](screens/f183-agent-team.md) · [F201 Tutorials](screens/f201-tutorials.md) · [F205 People & Access](screens/f205-people-access.md) · [F216 Check Setup](screens/f216-check-setup.md)
- **BIM, Site, Contracts, Documents & Schedule Generation:** [F182 GridCraft Spreadsheet](screens/f182-gridcraft-spreadsheet.md) · [F185 Recipes](screens/f185-recipes.md) · [F186 BoQ to Zones](screens/f186-boq-to-zones.md) · [F187 BIM Workspace](screens/f187-bim-workspace.md) · [F188 Google Drive & Sheets](screens/f188-google-drive-sheets.md) · [F189 Contract](screens/f189-contract.md) · [F193 Site Canvas](screens/f193-site-canvas.md) · [F194 Schedule Generator](screens/f194-schedule-generator.md) · [F195 Generated Views](screens/f195-generated-views.md) · [F196 Period Map](screens/f196-period-map.md) · [F197 Generator Data](screens/f197-generator-data.md) · [F198 Drafts](screens/f198-drafts.md) · [F199 PdfCraft Editor](screens/f199-pdfcraft-editor.md) · [F200 Reviews & Sign-Off](screens/f200-reviews-signoff.md)
- **Excel Workbooks, Standards, Rates & Scenario Books:** [F114 Excel Sync](screens/f114-excel-sync.md) · [F115 Workbook Viewer](screens/f115-workbook-viewer.md) · [F134 Report Standards](screens/f134-report-standards.md) · [F135 New Book](screens/f135-new-book.md) · [F137 Standards Library](screens/f137-standards-library.md) · [F138 Rules & Bindings](screens/f138-rules-bindings.md) · [F139 Apply a Standard](screens/f139-apply-standard.md) · [F141 Rate Dashboard](screens/f141-rate-dashboard.md) · [F142 Rates to Schedule](screens/f142-rates-to-schedule.md) · [F143 Rate Forecast](screens/f143-rate-forecast.md) · [F144 Solvarium for Excel](screens/f144-solvarium-for-excel.md) · [F145 Sequence](screens/f145-sequence.md) · [F146 Write Back](screens/f146-write-back.md) · [F147 Link a Workbook](screens/f147-link-workbook.md) · [F148 Names](screens/f148-names.md) · [F149 NTP Milestones](screens/f149-ntp-milestones.md) · [F150 Trace](screens/f150-trace.md) · [F151 Revisions](screens/f151-revisions.md) · [F152 Scenarios from Chat](screens/f152-scenarios-from-chat.md) · [F154 Scenario Book](screens/f154-scenario-book.md)
- **Offshore, Marine, Vessels & Contract Dates:** [F117 Vessel Movement](screens/f117-vessel-movement.md) · [F118 DSV Schedule](screens/f118-dsv-schedule.md) · [F119 DSV Logbook](screens/f119-dsv-logbook.md) · [F120 DSV Dashboard](screens/f120-dsv-dashboard.md) · [F121 DSV Registers](screens/f121-dsv-registers.md) · [F122 HLV Book](screens/f122-hlv-book.md) · [F123 HLV Registers](screens/f123-hlv-registers.md) · [F124 PLV Book](screens/f124-plv-book.md) · [F125 PLV Registers](screens/f125-plv-registers.md) · [F126 Field Reports](screens/f126-field-reports.md) · [F127 Field Extract](screens/f127-field-extract.md) · [F128 DPR to Schedule](screens/f128-dpr-to-schedule.md) · [F129 POB & Gates](screens/f129-pob-gates.md) · [F130 Contract Dates](screens/f130-contract-dates.md) · [F131 Time to CD](screens/f131-time-to-cd.md) · [F132 CD Risk](screens/f132-cd-risk.md) · [F133 Exhibit C](screens/f133-exhibit-c.md) · [F140 Vessel Profiles](screens/f140-vessel-profiles.md) · [F155 Weather Windows](screens/f155-weather-windows.md) · [F156 Vessel Utilisation](screens/f156-vessel-utilisation.md) · [F157 SIMOPS Board](screens/f157-simops-board.md) · [F158 Transit Calculator](screens/f158-transit-calculator.md)
