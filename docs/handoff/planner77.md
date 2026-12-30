# Planner workflow repairs and audit • 30 December 2026

> Continue yravg/Solvarium on codex/planner-audit77. Read this file, app/src/workspace/logic/eva.ts, app/src/analysis/baselines/baselineSync.ts and F209ComparePanel.tsx. Reproduce F46 vs F209 in test-parity-baselines-evm-ui.mjs on Aside, align currency and reconcile activity-level EV and actuals for BL-00 before changing any budgets. Verify test-planner77, test-planner77-ui, test-projects, test:rules, typecheck, test:engine, test:cpm-props and test:ui-props. Coordinate files before editing. No main push or deployment.

Based on ed8ede3d6. Branch only. The owner authorized the isolated deletion hunk despite the report integration reservation. AGENTS.md remained reserved by catfish-release-evidence.

| Area | Status | Evidence |
|---|---|---|
| Project | Done locally 21f4e2a64 | Index write precedes cleanup. Injected local quota refusal, reloaded in Aside and recovered index, payload, records and shared edits. F23 created and reloaded both local and signed-in projects on desktop and phone. Distributed transaction failure and orphan cleanup after a successful write remain untested. |
| Gantt | Done locally 1037cb881, b1cfa2843 | F12/F65 use the printed finish convention. Routes meet actual drawn edges. On 26 Jan 2026 + 5 wd both cells for the closing milestone show 30 Jan. SVG endpoint within 0.1 px of the diamond centre at four widths. F65 explicit zero showed 15 July 2024. Main Gantt F01 edit 5 to 8 wd changed the bar 35 to 70 px and milestone 19 to 24 July. Ctrl+Z restored both. |
| Scheduling | Done for tested paths | F9 critical count and snapshot reload, XER import, weekly date advance, out-of-sequence alert, retained finish 5 Dec vs override 2 Dec 2024, Undo/Redo. F65 offline HTML and ZIP, note and progress return moved A3 start from day 5 to 10, Undo restored plan. |
| Resources | Done for tested paths | Calendar holiday shifted finish 6 to 13 Dec 2022. Equipment CRN1 at 150/hour added 64 h and 9,600. Histogram selected 25 drivers. Levelling cleared overloads, Undo/Redo passed. |
| Cost | Part open 1037cb881 | F46 without a designated baseline reflected F57 cost-time overtime, 400 to 440 for A and 560 to 616 total. A separate 560 baseline stayed fixed. Cost ledger totals increased by 260 planned, 30 actual and 230 remaining. CSV and XLSX checked. |

## New findings and limitations

F46 displayed £25,110 earned and £32,500 actual while F209 displayed $23,859 and $36,500 after the same progress sequence. F209 hardcodes dollars. F46 uses project currency. Compare the actual selected slot, archived costs, physical progress and excluded zero-budget activities before assuming the numeric cause. The existing gate checks populated fields and persistence, not equality.

Two older scripts (projects and gantt-assign) cannot find the old Projects tab after onboarding. Newer planner journeys cover creation, reload and scheduling. The synthetic Gantt assignment tree assertions remain unverified. The C07 run adapted for welcome dismissal and Aside download folders passed 131 assertions including F65 before timing out at F16 inline repair. Investigate that separately. Vite warned about mixed static/dynamic imports and large chunks. The UI property run reported Vite development WebSocket failures during reload. No production, owner accounts, private files, or real Spider exports tested.

## Reproduction

Use Node 24 in app with dependencies, built WASM and a local solvarium-server release binary. Set CHROME and ASIDE_EXECUTABLE to ~/Applications/Aside.app/Contents/MacOS/Aside. Run node scripts/test-planner77.mjs and node scripts/test-planner77-ui.mjs. Run test-planner-journeys-e2e-ui.mjs (17 checks), test-parity-cost-cashflow-ui.mjs and test-parity-baselines-evm-ui.mjs from scripts with node. Point SOLV_URL at an isolated local preview for test-parity-resources-calendars-ui.mjs. The API checks used a pre-existing local release binary and disposable storage. The browser checks used Playwright with Aside 160.0.8195.45. The final dataDate fallback was checked with the focused tests after the broader preview build.

Local evidence in `/Users/ricodmarlon/.codex/visualizations/2026/12/30/01a2c76f-5d07-7293-bfe9-80fe273328eb/planner-audit`. Copy the three auxiliary .mjs probes into a disposable app directory with a Vite dev harness on port 42780 for check77 and ot77, 42781 for bars77. Create /tmp/e77 for output. Use synthetic data only.

Final branch checks passed for rules, typecheck, six focused cases, projects, Gantt layers, finish dates, cost control, resource level and periods, Spider EVA BCWS, CPM properties and engine. UI property gate remains red.
