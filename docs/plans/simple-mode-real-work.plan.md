# Plan: Upgrade Simple Mode into a Real Scheduling Workbench

- **Owner:** Enrico
- **Date:** 2026-12-16
- **Branch (Stage 1 Docs/PRD/Canvas):** `feat/simple-mode-real-work-canvas` (off `origin/main` `3f2209ee1`)
- **PRD:** [../requirements/simple-mode-real-work.prd.md](../requirements/simple-mode-real-work.prd.md) (`SMW-01`..`SMW-36`)
- **Roadmap:** [../roadmap/simple-mode-real-work.md](../roadmap/simple-mode-real-work.md)
- **Design Canvas:** [../design/simple-mode-real-work-canvas/project/Main.dc.html](../design/simple-mode-real-work-canvas/project/Main.dc.html)
- **Previous Simple Mode Handoff:** [../handoff/simple-mode.md](../handoff/simple-mode.md)

---

## 1. Honest Capability Audit of Current Simple Mode (`3f2209ee1`)

Captured directly from running Solvarium at `1600×900` (`before-simple-*.png` in `docs/design/simple-mode-real-work-canvas/project/img/`) and code inspection of `app/src/views/simple/e/SimpleReal.jsx`, `SimpleSample.jsx`, `realRun.js`, `app/src/views/simple/SimpleCompare.jsx`, `app/src/state/simple.js`, `app/src/workspace/logic/simpleMode.js`, `simpleData.js`, `simpleRun.js`, and `tools/simple-e/ext.js`.

| Surface / Capability | Current Status | Code Location & Verified Evidence |
|---|---|---|
| Slim 46px Top Bar + `Simple \| Full` Switch (`Ctrl+Shift+M`) + live 24px `StatusBar` | **Working End-to-End** | `SimpleReal.jsx`, `SimpleSwitch.jsx`, `StatusBar`. Preserved 100% (Rule 5). |
| Pipeline DAG Canvas (`Pipeline · <project>`) + Need-Attention flags + Pinned Summary | **Working End-to-End** | `simpleData.js`, `gen/engine.js`. Builds real cards/wires from `app.project` and `runHealth()`. |
| Staged `Run` (CPM → Level → DCMA → Compare) + Take Over / Hand Back / Stop | **Working End-to-End** | `realRun.js`, `simpleRun.js`. Runs on copies, proposes levelling, Undo after Apply. |
| Gantt & S-Curve Tabs | **Partial / Read-Only Feel** | `SimpleSample.jsx` (`RealView`) mounts `GanttTab` in `.sme-xt`, but lacks Simple-native quick actions (`+ Activity/Milestone/WBS`, inline quick filters, 1-click `F9` Rust WASM Schedule button, Baseline/Spotlight toggles, Classic/Modern + 5-Theme switcher without cluttered Full chrome). |
| Project Switcher & Demos | **Stub / Missing Concept** | `ext.js:31` (`projPick`) only shows current project, read-only "Riverside Depot (canvas sample)", and "Your projects" (which **exits Simple Mode** to Full Projects page). No in-place switcher, no EPCI/Offshore T&I demo, no New Project, no Save Snapshot, no Set/Compare Baseline. |
| File Import (`.xer`/`.xml`/`.xlsx`/`.csv`) | **Stub / Missing Concept** | Zero drag-drop or file import inside Simple Mode; user must exit to Full Mode to open a real schedule. |
| Rename / Duplicate / Pin / Undo-Redo Toolbar | **Stub / Missing Concept** | `SimpleReal.jsx:46` has `rename: () => {}` no-op; `ext.js:18` shows `"not built yet on a real project"` for Duplicate/Pin/Templates/Bypass; no persistent Undo/Redo buttons in the top bar. |
| Resources Tab & Inline Capacity/Assignment | **Stub / Missing Concept** | Clicking **Resources** in `+ New tab` (`ext.js:22,59`) calls `host.openScreen('res')` which **kicks user out to Full Mode**. No live overload histogram, no inline max-units edit, no 1-click Level button in a Resources tab. |
| `Now ↔ Levelled` Comparison (`F208`) | **Partial / Kicks to Full** | `realRun.js:78` (`side()`) calls `app.simpleSet(false); app.wsOpen('F208')`, kicking the user out of Simple Mode instead of opening an inline `Now ↔ Levelled` tab inside Simple Mode. |
| Reports & Client/Boss Exports | **Partial / Read-Only** | `Progress report` tab is a 6-sentence auto-summary (`simpleData.js:48–55`). Export menu only prints those 6 sentences or exports the pipeline node list (`.xlsx`). Missing: Executive Status Brief PDF, 2W/3W/4W Lookahead, S-Curve/Baseline Variance `.xlsx`, and `.xer`/`.xml`/`.csv` exports. |
| `+` Tabs: Checks (DCMA-14), Dashboard, Timeline, Data | **Stub / Missing Concept** | Verified in `before-simple-newtab.png` DOM audit: every card (`res`, `timeline`, `dash`, `data`, `checks`, `pipeline`) is labelled **"Full mode"** and **exits Simple Mode** on click. |
| Skedy Chat Copilot | **Partial / Read-Only** | `SimpleReal.jsx:40` forwards to `app.agentSend(q)`. No 1-click daily planning playbooks, no structured Apply/Undo proposal cards for logic/progress/TIA edits, no guaranteed deterministic local/offline fallback for all workflows when LLM keys are absent, and fixed 360px/300px non-resizable width. |

**Root Cause Conclusion:** Stage 1–2 Simple Mode ported the static Pipeline canvas mockup verbatim (`tools/simple-e/port.mjs` + `ext.js`). As a result, Simple Mode behaves as a read-only pipeline presentation rather than a real scheduling workbench: opening any core view (`Resources`, `Checks`, `Dashboard`, `Timeline`, `Data`, `Now ↔ Levelled`, `Your projects`) kicks the user out into Full Mode, and authoring/import/baseline/export/playbook workflows are absent or stubbed.

---

## 2. Target Technical Architecture (100% Real Engine Reuse)

Simple Mode stays quiet, uncluttered, and browser-tabbed — **zero Full-mode ribbon or dual-rail clutter** — while hosting real interactive Solvarium views and engines directly inside its tab workspace:

1. **Engine & Computation Reuse (Zero Duplicated Math)**
   - **CPM & Resource Leveling:** Reuse `app.schedule().cpm` and `app.schedule().levelAsync` backed by the live `solvarium-wasm` Rust P6 engine (PR #55, `engine-rs/`), surfacing an honest `WASM` engine indicator badge in the Schedule Health strip.
   - **Importers & Exporters:** Reuse `app/src/io/readSchedule.js`, `xer.js`, `xerExport.js`, `p6xml.js`, `p6xmlWrite.js`, `mspxml.js`, `scurveXlsx.js`, `xlsxGantt.js`, `pdfGantt.js`, `offlineHtml.js`, and `analysis/quality/xlsx.js`.
   - **Baselines, Lookahead, Progress, DCMA-14 & EV:** Reuse `app/src/analysis/baselines/`, `analysis/lookahead/`, `analysis/progress/`, `agent/dcma.js` (`runHealth`), and `analysis/timecost/`.
   - **Classic P6 / Modern + 5 Themes & Layout Switcher:** Reuse PR #56's `gantt.p6Skin`, `ganttTheme` (`p6-default`, `print-hc`, `ocean`, `sand`, `dark-slate`), `GanttVisualSwitcher`, and viewport-clamped `gantt-chart-ctx-menu` inside the Simple Gantt tab.

2. **Native Tab Host Architecture (React Shell Replacing `sme-xt` Overlay Hack)**
   - Keep `app/src/workspace/logic/simpleMode.js` as the pure tab/state model (`gantt`, `res`, `compare`, `reports`, `checks`, `dash`, `timeline`, `data`, `pipeline`), extended with per-project persisted tab sets, pinned tabs, and resizable chat width (`chatWidthPx`, clamped `280..520px`, collapsible to `0px`).
   - Default landing tabs on real projects: **`Gantt`** (active by default so planners immediately see and edit their schedule), **`Resources`**, **`Reports`**, **`Checks`**, and **`Pipeline`** (preserved!), plus `+` to open **`Dashboard`**, **`Timeline`**, **`Data`**, and automatic inline **`Now ↔ Levelled`** tab on leveling runs.
   - Every tab keeps an explicit **`Open in Full`** button landing on the exact matching Full screen (`appStateFor(kind)` / `F207` / `F208`).
   - Preserves the read-only **"Riverside Depot (canvas sample)"** mode (`SimpleSample.jsx`) and all existing Stage 1 tests untouched.

3. **Curated Realistic Industry Demos**
   - Add an **Offshore EPCI / T&I Platform Installation (`epci-ti`)** synthetic demo dataset (`app/src/data/demoEpciTi.js`, zero real client/company names) with 48 realistic activities across L0–L4 WBS (Engineering, Procurement, Onshore Fabrication, Loadout & Sailaway, Offshore T&I Heavy Lift, Hook-up & Commissioning), 55 FS/SS/FF links, crane/HLV/barge/welding crew resources with intentional overloads (so 1-click Leveling visibly resolves real conflicts), baseline dates, cost rates, and partial progress at Data Date.
   - Keep Riverside Depot (Construction) and existing demos directly selectable from the in-place Project Switcher.

4. **Deterministic Local/Offline Skedy Playbooks**
   - Add a pure playbook engine (`app/src/agent/simplePlaybooks.js`) backing all 6 daily planning playbooks (*Check & Fix Logic*, *Level Overloads*, *Update Progress to Data Date*, *What-If Delay Impact / TIA*, *Management Weekly Status Brief*, *Baseline Variance Review*).
   - When an external LLM provider is connected, Skedy enriches narrative explanations; when offline or unconfigured, `simplePlaybooks.js` executes deterministically against live `app.project` + Rust WASM CPM/Leveling and emits structured `ProposalCard` payloads (`before`, `after`, `changes[]`, `apply()`, `undo()`) badged `Skedy · Local Engine`.

---

## 3. Isolated Implementation Waves (for `/canvas-to-app`)

| Wave | Scope | PRD Rows | Target Files (Future PRs — NOT touched in Stage 1) | Verification Gate |
|---|---|---|---|---|
| **Stage 1 (This PR)** | Audit + Plan + Roadmap + PRD + `/spec-to-canvas` Boards (`SMW-01`..`SMW-06`) | `SMW-01`..`SMW-36` | `docs/plans/`, `docs/roadmap/`, `docs/requirements/`, `docs/design/simple-mode-real-work-canvas/`, `docs/handoff/simple-mode-real-work.md` | `lint_boards`, `render_boards`, `slop-scan`, `contrast`, `test:prd-record`, `test:rules`, `test:design-tokens`, `test:fast` |
| **Wave 1** | Project Lifecycle, EPCI/T&I Demo, Drag-Drop Import, Baseline, Undo/Redo, Health Strip & Native Tab Shell | `SMW-01`..`SMW-06`, `SMW-25`, `SMW-30`, `SMW-36` | `app/src/data/demoEpciTi.js`, `app/src/workspace/logic/simpleMode.js`, `app/src/state/simple.js`, `app/src/views/simple/SimpleWorkbench.jsx`, `SimpleTopBar.jsx` | Unit tests + Playwright E2E import/demo/baseline/undo + `test:fast` |
| **Wave 2** | Genuinely Workable Simple Gantt (Authoring, Inline Edit, Link/Unlink, Quick Filters, `F9` WASM Schedule, Classic/Modern + 5 Themes) | `SMW-07`..`SMW-12` | `app/src/views/simple/SimpleGanttTab.jsx`, `app/src/views/GanttTab.jsx` (props/toolbar hooks), `simple.css` | Playwright E2E edit/link/F9/filter/theme + `test:design-tokens` |
| **Wave 3** | Interactive Resources Tab (Histogram, Inline Capacity/Assign) + Inline `Now ↔ Levelled` Diff Tab | `SMW-13`..`SMW-18` | `app/src/views/simple/SimpleResourcesTab.jsx`, `app/src/views/simple/SimpleCompare.jsx`, `app/src/views/simple/e/realRun.js` | Playwright E2E overload → level → inline diff → Apply → Undo |
| **Wave 4** | Client/Boss-Ready Reports & Export Studio (Executive Brief PDF, 2W/3W/4W Lookahead, S-Curve/Variance `.xlsx`, `.xer`/`.xml`/`.csv`) | `SMW-19`..`SMW-24` | `app/src/views/simple/SimpleReportsTab.jsx`, `app/src/analysis/reports/simpleBrief.js` | Export file-integrity unit tests + Playwright download assertions |
| **Wave 5** | Live `+` Tabs (DCMA-14 Checks click-to-focus, KPI Dashboard, Timeline, Data Grid) | `SMW-26`..`SMW-29` | `app/src/views/simple/SimpleChecksTab.jsx`, `SimpleDashTab.jsx`, `SimpleTimelineTab.jsx`, `SimpleDataTab.jsx` | Live math assertions (0 stub values) + Playwright click-to-focus |
| **Wave 6** | Actionable Skedy Copilot (6 Playbooks, Proposal/Diff Cards, Deterministic Offline Fallback, Resizable/Collapsible Pane) | `SMW-31`..`SMW-35` | `app/src/agent/simplePlaybooks.js`, `app/src/views/simple/SimpleChatPane.jsx`, `SimpleProposalCard.jsx` | Offline playbook unit suite + Playwright resize/collapse/Apply/Undo |

---

## 4. Non-Negotiable Constraints & Preserved Controls (Rule 5)

- **Zero removed controls:** Preserve `Simple | Full` switch (`Ctrl+Shift+M`), browser-style tabs + `+`, `Take over` / `Hand back` / `Stop`, `Source` chips, `Now ↔ Levelled` (`F208`), `Pipeline` (`F207`), `Open in Full`, live `StatusBar`, and the read-only `Riverside Depot (canvas sample)` mode.
- **Zero raw hex slop:** All Simple Workbench tokens use Solvarium's CSS custom properties (`--accent`, `--surface`, `--panel`, `--text`, `--line`, `--p6c-*`, `--sm-*`) passing `npm run test:design-tokens` and WCAG AA/AAA contrast.
- **Zero comment-line growth:** Keep comment lines `<= 26091` (`npm run test:rules`).
- **Node v24.24.0:** All verification runs under Node `v24.24.0` (matching `.nvmrc` and CI).
