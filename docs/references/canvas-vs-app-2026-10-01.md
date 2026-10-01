# Canvas vs app, 1 Oct 2026

Canvas: https://claude.ai/artifact/Ku8VUASLmMe3DRtHibJXLD, version 1790748683-aab9 (55 boards, 5 notes). Same version as the last line of `design-canvas-log.md`, so nothing has been published since the last logged round.
App: `main` at c3a3ca9 (pushed by the owner 1 Oct 2026).

Method (this pass, no browser available in the cloud container):
1. Every board's visible text was extracted and each label of 40 characters or fewer was searched for in `app/src`.
2. Board titles, F-codes and notes were mapped to app screens under `app/src/views`.
3. The existing parity report (`ui-parity-report.md`, five agent sections) was read and cross-checked against the code.
4. Build and unit suites were run at HEAD.

Not done here: pixel and geometry comparison. The Playwright Chromium in the container does not match the installed browser build, so `test-analysis-ui.mjs` could not start. That pass was done by earlier agents and is in `ui-parity-report.md`.

## Health at HEAD

| Check | Result |
| --- | --- |
| `npm run build` | passes |
| 15 CI suites (engine, agent, timeline, xer, spider, xlsx, progress, projects, arcl, agent-sessions, shell, cpm-minutes, server, server-auth, server-ai) | all exit 0 |
| `npm run test:analysis` unit scripts | 1,552 checks pass, 0 fail |
| `test-analysis-ui.mjs` (Playwright) | not run, browser missing in container |

## Coverage: every board has a screen

| Canvas group | Boards | App location |
| --- | --- | --- |
| Classic tabs | Projects, Dashboard, Gantt, Data, Agent, AgentV2, Network, Drawer, Models, Main (Simulate), DragLab, How, Validation | `ProjectsTab`, `DashboardTab`, `GanttTab`, `DataTab`, `AgentTab`, `BrainView`, `AgentDrawer`, `ModelSetupTab`, `SimulateTab`, `DragLabTab`, `HowTab`, `ValidationTab` |
| Assurance | Parity, Quality, Scorecard, Metrics, Ribbon, RibbonAxes, Cleanse, Benchmark, DcmaStandards | `views/analysis/parity`, `views/analysis/quality` |
| Forensics | Compare, Windows, HalfStep, TIA, Trend, Trends, MilestoneHistory, EotRegister, Monthly | `views/analysis/forensics` |
| Risk | RiskInputs, RiskRegister, Risk, RiskPaths, Exposure, RiskScenarios, CostRisk, RiskBenchmark | `views/analysis/risk` |
| Time-Cost | TimeCost, AccelCandidates, TimeCostNetwork, NetworkAON, NetworkAOA, GanttScenarioOverlay | `views/analysis/timecost`, `GanttCrit.jsx`, `GanttPlay.jsx` |
| Reports and export | Reports, Trace, ReportsAgent, ReportDwts, ExportP6 | `views/analysis/reports`, `ExportP6Dialog.jsx` |
| Projects | Portfolio, PortfolioBoard, Setup, LdRates, Limits, AuditRetention | `views/analysis/projects`, `AuditLogView.jsx` |

No board lacks an implementation. The earlier gap "Setup A Time units not in the app" is now closed: `Setup.jsx` renders `parity/SetupUnits.jsx`.

## Label match (static text of 40 characters or fewer found in app source)

Matches range from 57% to 98%, 85% at the median. Almost all misses are demo data typed into the board (Riverside numbers, file names, dates) or text the app builds from i18n keys with a different wording. Boards below 75%, with what the misses are:

| Board | Match | What is missing |
| --- | --- | --- |
| PortfolioBoard | 57% | Summary tiles are worded differently (average health, worst slip, total exposure), board demo rows (Padel, Gudang, Old tower import). Empty-store state exists (`portfolio-empty`). |
| LdRates | 62% | "Generate sample rates", "+ Add rate", "+ Add milestone rate", "LD exposure on the time-cost curve" panel beside the table. |
| AuditRetention | 63% | Settings-menu shell (Account, Language, Projects & plan, Models, Notifications), "Reset to 7 years", "what is logged" list. |
| Trends | 62% | Demo tile notes only; "Cost: no cost loading" and "Tile colours" wording. |
| DcmaStandards | 71% | Results / Standards tabs, "Reset all to default", Report set and Standard set selectors. |
| RiskBenchmark | 67% | Wording only; Spider main, Primavera additional, same-model table, tolerances and run-time panels all exist in `risk/Benchmark.jsx`. |

## Real differences (not just wording)

These were confirmed by the existing parity report and by reading the code. None changes engine results.

1. **Settings shell.** The AuditRetention board shows a left-nav settings menu with Notifications. The app has `AccountSettings.jsx` plus a retention card on Plan & limits and a separate audit log view. No Notifications section exists (0 hits in `en.js`).
2. **DCMA standards editor.** The board has a Results / Standards split with per-check default against project override and a Report set selector. The app edits thresholds inside Assurance > Quality (`DEFAULT_THRESHOLDS`, "thr_set" tag, GAO column), with no separate Standards tab and no report-set selector.
3. **LD rates.** The board is one panel with Generate sample rates, Add rate and an LD-exposure-on-curve chart. The app puts rates in Set-up sections A to E, a milestone-rate form below the table and the chart lower down.
4. **Report layout designer.** The board draws a three-pane designer with page preview. The app has a compact Layout box in the pack panel with no page preview.
5. **Portfolio.** Same data, extra app features (RAG sort, run simulation link, filter, error row, contract scheme select). Board Portfolio rows are plain "not run" text.
6. **Crash demo numbers.** The app demo gives 34 wd / 541.8k at step 5; the TimeCost board shows 35 wd / 538.3k at step 2. Documented as deliberate: the Riverside network is pinned by the forensics, risk and timelapse tests, and the crash engine prices indirect cost per calendar day.
7. **Risk and cost-risk demo numbers.** App P80 is 115, board 109 (board uses A1200-series IDs). Layout and copy match.
8. **Open residual.** SPI(t) 0.584 / 0.552 in the app against Fuse reference 0.54 / 0.52 (`acumen-timecost.md`).
9. **Header.** The app adds Help, a language select, a Score tag and a status text that the boards do not show. The boards are older chrome; they do not need to change the app.

## In the app, not on the canvas

Landing page and onboarding; billing and plans; Help centre, legal and release notes; 12-language i18n with translation coverage; server accounts, organisations, roles and AI proxy; AI schedule builder; logic repair and round-trip check; import preview and sheet picker; Spider-style Gantt (layers, layouts, progress, crit and play); Weather and Playback screens; agent training and live-train; multi-format import (P6 XML, MSP XML, XER, Spider, Excel).

If these need design cards, they are the missing half of the canvas.

## Suggested next steps

1. Decide per item in the table above whether the board or the app is the target. Items 1 to 4 are the only real structural gaps.
2. Republish the affected boards (AuditRetention, DcmaStandards, LdRates, ReportDwts) to follow the app where the app is ahead, and log the version in `design-canvas-log.md`.
3. Run `test:analysis-ui` locally on :33033 to refresh the geometry pass; this container cannot.
