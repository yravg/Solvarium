# PRD: Solvarium P6 Mode — OpenXER Parity (`PXO-01`..`PXO-68`)

- **Owner:** Enrico
- **Date:** 2026-12-16
- **Plan:** [../plans/openxer-p6-parity.plan.md](../plans/openxer-p6-parity.plan.md)
- **Roadmap:** [../roadmap/openxer-p6-parity.md](../roadmap/openxer-p6-parity.md)
- **Gap Audit:** [../handoff/openxer-p6-gap-audit.md](../handoff/openxer-p6-gap-audit.md)
- **Design Canvas:** [../design/p6-openxer-canvas/project/Main.dc.html](../design/p6-openxer-canvas/project/Main.dc.html)

> **Feature ID Convention:** Every requirement row uses stable IDs `PXO-01`..`PXO-68` (matching `scripts/prd_status.mjs` `[A-Z]+-\d+` and `tools/prd.mjs`). On `/spec-to-canvas` boards, the same IDs appear in compact form `PXO01`..`PXO68` inside `.sid`, `data-feature`, and `.newtag`/`.parttag` badges to satisfy `scripts/lint_boards.mjs` (`^[A-Z]{1,4}\d{2,4}$`).
> **Totals:** 68 requirements — **27 `done`** (Have), **34 `partial`** (Partial), **7 `missing`** (Missing) after Wave 2A (`F209`, `F210`, `F34` Progress Suite & Spotlight).

---

## Screen & Board Mapping

| Board | Screen ID | Solvarium Surface | Wave | PRD Rows |
|---|---|---|---|---|
| `P6-01` | `F110` | Schedule Options & Rust P6 CPM Engine | Wave 1 | `PXO-10`..`PXO-22` |
| `P6-02` | `F209` | Baselines Manager (Maintain, Assign, Update & EVM) | Wave 2 | `PXO-41`..`PXO-46` |
| `P6-03` | `F34` | Progress Suite (Update Progress, Apply Actuals, Spotlight & Progress Line) | Wave 2 | `PXO-23`..`PXO-30` |
| `P6-04` | `F210` | Resource Curves (`RSRCCURVDATA`), Financial Periods & Leveling | Wave 2 | `PXO-31`..`PXO-40` |
| `P6-05` | `F211` | Global Change (If All/Any -> Then/Else + Dry-Run Diff) | Wave 3 | `PXO-56` |
| `P6-06` | `P6BP` | Docked Bottom Pane Switcher (Details, Trace Logic, Usage Profile & Spreadsheets) | Wave 3 | `PXO-51`, `PXO-52`, `PXO-53` |
| `P6-07` | `F24` | Nested All/Any Filters (`DD+3W`), Grouping Intervals & Gantt Overlays | Wave 3 | `PXO-47`..`PXO-50` |
| `P6-08` | `F85` | Activity Critical Path, Check Schedule Filter, Dissolve, Renumber & Wizards | Wave 3 | `PXO-54`, `PXO-55`, `PXO-57`, `PXO-58`, `PXO-59` |
| `P6-09` | `F47` | Starter P6 Reports Pack, `.rpt` Importer, Batch Reports & S-Curve XLSX | Wave 3 | `PXO-07`, `PXO-60`, `PXO-61` |
| `P6-10` | `F173` | Transactional `solvarium-changes/1`, P6 CRUD MCP/CLI, Playbooks & XER Interchange | Wave 4 | `PXO-01`..`PXO-06`, `PXO-08`, `PXO-09`, `PXO-62`..`PXO-68` |

---

## Requirements

### Domain 1 — XER Import/Export & Lossless Round-Trip (`PXO-01`..`PXO-09`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-01 | W4 | F16 / F173 | P6-10 | Lossless XER unknown tables & columns preserved verbatim on round-trip via Rust XER store. | partial | Exported XER retains every unknown `%T` table, column order, and unmapped row with 0 data loss in `test:xer-roundtrip-real`. |
| PXO-02 | W4 | F16 | P6-10 | Multi-project XER picker listing all `PROJECT` rows with activity counts. | done | Opening a multi-project `.xer` lists every project and switches the imported schedule cleanly. |
| PXO-03 | W4 | F16 | P6-10 | Explicit XER import modes: Create New, Replace Existing, Merge/Update with per-dictionary `keep/update/copy` rules. | partial | Import dialog exposes New / Replace / Merge modes and applies per-dictionary conflict policy without duplicating calendars or resources. |
| PXO-04 | W4 | F05 / F16 | P6-10 | Dedicated transactional `Undo Last Import` restoring pre-import project and dictionary state in one click. | partial | Clicking `File > Undo Last Import` after any XER/XML/XLSX import restores exact prior tasks, links, and dictionaries. |
| PXO-05 | W4 | F12 / F16 | P6-10 | P6 XML (`APIBusinessObjects`) import and export with cross-project link warnings. | done | Round-tripping P6 XML passes `npm run test:xml` with zero lost tasks, constraints, or calendars. |
| PXO-06 | W4 | F12 / F16 | P6-10 | P6 multi-sheet XLSX (`TASK`, `TASKPRED`, `TASKRSRC`) round-trip workbook with field-diff preview. | partial | Exporting and re-importing a multi-sheet XLSX previews exact changed cells before commit and applies cleanly. |
| PXO-07 | W3 | F47 | P6-09 | One-click S-Curve and Cumulative Earned Hours XLSX workbook exports. | partial | Clicking `Export S-Curve XLSX` or `Earned Hours XLSX` in `F47` produces a valid Excel workbook verified by `openpyxl`/SheetJS with period and cumulative series. |
| PXO-08 | W4 | F21 / F173 | P6-10 | Shared workspace enterprise dictionaries (calendars, resources, codes, UDFs) with cross-project usage tracking. | missing | Enterprise dictionary edits propagate across linked projects and block deletion when in use (per Decision D5). |
| PXO-09 | W4 | F12 / F209 | P6-10 | Export XER carrying assigned baselines (Project + User Baselines). | partial | Exporting XER writes `TASK.target_*` from the Project Baseline and preserves assigned baseline metadata. |

### Domain 2 — P6 CPM Engine & Calendar Parity (`PXO-10`..`PXO-22`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-10 | W1 | F110 | P6-01 | Minute-level P6 calendars (`CAL-1..10`) with multi-shift weekdays, dated exceptions, and O(1) week-pattern math in Rust. | partial | Rust `WorkCalendar` matches JS `timeCpm.js` to the exact minute across all 62 P6 golden files. |
| PXO-11 | W1 | F110 | P6-01 | Overnight shifts spanning midnight (e.g. `22:00–06:00`) in Rust and JS `WorkCalendar`. | missing | Calendar with `22:00–06:00` shift advances 8h of work across midnight without dropping the interval (`CAL-1` unit test green). |
| PXO-12 | W1 | F110 | P6-01 | Schedule Options: Retained Logic and Progress Override out-of-sequence modes. | done | Toggling Retained Logic vs Progress Override in `F110` recalculates OOS successors identically to P6. |
| PXO-13 | W1 | F110 | P6-01 | Schedule Options: `Actual Dates` out-of-sequence mode (`REL-8..9`). | missing | Selecting `Actual Dates` in `F110` drives OOS successor early dates from predecessor actual dates per `REL-8..9` with zero fallback. |
| PXO-14 | W1 | F110 | P6-01 | Longest Path critical-activity calculation (`FLT-1..9`). | done | Selecting Longest Path in `F110` flags the exact driving chain to project finish in Rust and JS. |
| PXO-15 | W1 | F110 | P6-01 | Multiple Float Paths (`FEAT-2`): Total Float or Free Float mode, target activity or project finish, configurable path count. | missing | Enabling Multiple Float Paths in `F110` populates `floatPath` and `floatPathOrder` for every reachable activity up to N paths. |
| PXO-16 | W1 | F110 | P6-01 | Per-link `driving` flag and relationship free float computed in minute-level Rust CPM and shown in P6 Relationship grids. | partial | Every relationship row displays accurate `Driving` checkbox and `Rel. Free Float` hours matching P6 after F9. |
| PXO-17 | W1 | F110 | P6-01 | Must Finish By and all 9 P6 primary + secondary constraint types in Rust CPM. | done | All 9 constraint types + secondary constraints pass `test:p6-parity-gaps` through the Rust WASM engine. |
| PXO-18 | W1 | F110 | P6-01 | Level of Effort (`TT_LOE`) and WBS Summary (`TT_WBS`) spanning behavior in Rust CPM. | done | `TT_LOE` and `TT_WBS` span predecessor/successor envelopes without driving critical path in Rust WASM. |
| PXO-19 | W1 | F110 | P6-01 | Activity Types (`TT_Rsrc` resource-dependent scheduling), Duration Types & %-Complete Type coupling equations. | partial | `TT_Rsrc` uses assigned resource calendars and Duration Type enforces Fixed Duration & Units / Rate / Units-Time coupling. |
| PXO-20 | W1 | F110 | P6-01 | Explicit `Auto-Schedule` on/off toggle allowing P6 planners to defer CPM recalculation until pressing `F9`. | partial | Turning `Auto-Schedule` off marks the schedule dirty on edits without moving bars until `F9` is pressed. |
| PXO-21 | W1 | F10 / F110 | P6-01 | Schedule Log per `F9` run detailing aborts, warnings, date deltas, constraints, and open ends. | done | Running `F9` records a timestamped Schedule Log in `F10` with clickable activity IDs. |
| PXO-22 | W1 | F110 | P6-01 | Pure Rust P6 CPM engine (`solvarium-p6-cpm` + `solvarium-wasm`) handling real P6 schedules without JS fallback. | missing | Real P6 schedules with Data Date, progress, constraints, LOE, and minute calendars execute in Rust WASM (`engineApi` reports `rust`). |

### Domain 3 — Progress & Period Tracking (`PXO-23`..`PXO-30`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-23 | W2 | F34 / P6BP | P6-03 | Activity table and Status bottom-tab editing parity for status, actual dates, remaining duration, and % complete. | done | Editing any progress field in Gantt table or `P6BP` Status tab updates the other immediately. |
| PXO-24 | W2 | F34 | P6-03 | `Tools > Update Progress` auto-advancing all or selected activities to the new Data Date. | done | Running `Update Progress` to a new Data Date estimates actual start/finish, remaining duration, and % complete with preview and Undo. |
| PXO-25 | W2 | F34 | P6-03 | `Tools > Apply Actuals` computing actual units and costs from `Auto Compute Actuals` flags on activities, resources, and expenses. | done | Running `Apply Actuals` updates only flagged assignments/expenses and logs skipped items in a summary. |
| PXO-26 | W2 | Gantt | P6-03 | Gantt `Progress Spotlight` shaded window after Data Date and jagged `Progress Line` overlay. | done | Toggling `Progress Spotlight` shades `[DD, DD+period]` and selects touched activities; toggling `Progress Line` draws ahead/behind vertices on the Gantt. |
| PXO-27 | W2 | P6BP | P6-03 | Activity Steps dictionary (Enterprise Step Templates) and multi-activity `Assign > Steps`. | partial | Planners can manage global Step Templates and bulk-assign them to selected activities with weighted `% Complete` rollup. |
| PXO-28 | W1 | F110 / F34 | P6-03 | Native `Use Expected Finish Dates` (`EXP-1..2`, `REL-10`) recomputing remaining duration in Rust without the 357-round loop. | partial | Enabling `Use Expected Finish Dates` finishes in a single CPM pass (< 50 ms) and matches P6 expected-finish dates. |
| PXO-29 | W2 | F34 / P6BP | P6-03 | Suspend and Resume dates on in-progress activities enforced in both minute-level Rust CPM and day-grid engine. | partial | Setting Suspend/Resume splits remaining work after Resume date in both Rust and JS engines. |
| PXO-30 | W2 | F77 / F210 | P6-04 | Editable Financial Period Calendars dictionary and `Tools > Store Period Performance` writing `TASKFIN`/`TRSRCFIN`. | done | Creating financial periods and running `Store Period Performance` writes immutable period actuals into `TASKFIN`/`TRSRCFIN` and updates `F77`. |

### Domain 4 — Resources, Costs & Leveling (`PXO-31`..`PXO-40`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-31 | W2 | F17 / F210 | P6-04 | Resources and Roles dictionaries with per-resource shift calendars and 5-tier effective-dated `RSRCRATE` editor. | partial | Planners can edit Roles, assign shift calendars per resource, and maintain 5 effective-dated price/unit tiers. |
| PXO-32 | W2 | F210 | P6-04 | Resource Curves dictionary (`RSRCCURVDATA`, 21-point curves: Linear, Back/Front Loaded, Bell, Trapezoidal, Custom) assignable per assignment. | done | Opening `F210` lets users create/edit 21-point curves summing to 100%, preview the shape, and assign curves per resource assignment. |
| PXO-33 | W2 | P6BP / F210 | P6-04 | Assignment editing for lag, `rate_source` (`resource`/`role`/`override`), overtime factor, actuals, and manual period units. | done | `p6bp/Resources.jsx` edits assignment lag, rate source, and overtime factor, recalculating costs immediately. |
| PXO-34 | W2 | F210 / F32 | P6-04 | Hierarchical P6 Cost Accounts (`ACCOUNT`) dictionary, Funding Sources, Currencies, and project-wide Expenses register. | partial | Cost Accounts tree can be edited, assigned to activities/expenses, and rolled up in cost reports. |
| PXO-35 | W3 | P6BP / F14 | P6-06 | Docked Resource Usage Profile bottom pane with histogram bars, cumulative S-curve overlay, and availability limit line. | partial | Switching bottom pane to `Resource Usage Profile` syncs with the selected resource/activity and renders bars, cumulative curve, and limit line. |
| PXO-36 | W3 | P6BP | P6-06 | Docked Activity and Resource Usage Spreadsheets with selectable budgeted/actual/remaining/cumulative rows and inline manual period-unit editing. | partial | Editing a future period cell in Usage Spreadsheet updates `manual_units` and recalculates totals without pageerror. |
| PXO-37 | W2 | F18 / F210 | P6-04 | P6-exact minute-level Resource Leveling mode (priorities, resource calendars, within-float, leveled-XER parity). | partial | Running P6 Leveling respects priority order, resource calendars, and Total Float limits without breaking logic. |
| PXO-38 | W2 | F44 / F53 | P6-04 | Leveling Log showing moved activities, peak overloads, resource dependencies, and delay reasons. | done | After leveling, `F44` lists every delayed activity with finish delta and driving resource cause. |
| PXO-39 | W2 | F34 / F210 | P6-03 | `Tools > Recalculate Assignment Costs` with `active_only` and `sync_overtime` options. | done | Running `Recalculate Assignment Costs` refreshes budgeted/actual/remaining costs across matching assignments and logs counts. |
| PXO-40 | W2 | F210 | P6-04 | `Tools > Top-Down Estimation` applying WBS/activity weight distribution across budgeted labor units. | done | Running Top-Down Estimation distributes entered total units proportionally by WBS/activity weights with preview and Undo. |

### Domain 5 — Baselines & Schedule Comparison (`PXO-41`..`PXO-46`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-41 | W2 | F209 | P6-02 | `Project > Maintain Baselines` dialog: add copy of current project, convert another project, restore baseline to project, delete, assign Baseline Type. | done | Creating, converting, restoring, and deleting baselines in `F209` persists in the project store and updates the baseline list. |
| PXO-42 | W2 | F209 | P6-02 | `Project > Assign Baselines` dialog supporting Project Baseline plus 3 User Baselines (Primary, Secondary, Tertiary). | done | Assigning distinct Project, Primary, Secondary, and Tertiary baselines updates Gantt bars, variance columns, and EVM target. |
| PXO-43 | W2 | F209 | P6-02 | `Update Baseline` engine with selective update options (add new activities, delete removed, update dates/assignments/codes) and field-by-field diff preview. | done | Previewing `Update Baseline` shows exact added/modified/removed rows and applies only checked categories on Commit. |
| PXO-44 | W2 | Gantt / F209 | P6-02 | Baseline bars on Gantt (Project + Primary/Secondary/Tertiary) and start/finish/duration variance columns. | done | Enabling Primary/Secondary baseline bars renders aligned bars and exact variance days in the Activity table. |
| PXO-45 | W2 | F209 / F47 | P6-02 | Earned Value (EVM: BCWS, BCWP, ACWP, CPI, SPI) switchable across Project vs Primary/Secondary/Tertiary baselines with per-WBS EV techniques. | done | Switching EVM baseline target in `F209` immediately recomputes BCWS/BCWP/CPI/SPI across all WBS bands. |
| PXO-46 | W1 | F36 / F85 | P6-08 | Schedule Comparison wired directly from P6 `Tools > Schedule Comparison` to `F36` showing added/deleted/changed activities, logic, and fields. | done | Clicking `Tools > Schedule Comparison` in P6 Mode opens `F36` (no longer greyed out) and renders full diff. |

### Domain 6 — P6 Table, Gantt, Logic, Global Change & Reporting UI (`PXO-47`..`PXO-61`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-47 | W3 | Gantt | P6-07 | Full P6 columns (212+ fields), widths/titles, `.plf` layout round-trip, and content-based column autofit. | done | Loading any `.plf` layout restores column set, widths, grouping, and filters (`test:plf` green). |
| PXO-48 | W3 | Gantt / F24 | P6-07 | Group & Sort with weekly/monthly date-interval grouping, band totals, Collapse To, and per-band page breaks. | partial | Grouping by Start Date (Month/Week) creates dated bands with rollup totals and optional page breaks on print. |
| PXO-49 | W3 | F24 | P6-07 | Nested All/Any filter groups with relative-to-Data-Date tokens (`DD`, `DD+3W`, `DD-2W`, `PS`, `PF`). | partial | Building a nested `(All: Critical AND Start <= DD+3W) OR (Any: Float < 0)` filter evaluates accurately against current Data Date. |
| PXO-50 | W3 | Gantt | P6-07 | Gantt curtains (shaded date windows), text attachments, horizontal/vertical sight lines, and table row line numbers. | partial | Adding a curtain, sight lines, or row line numbers renders cleanly in Gantt and persists in layout settings. |
| PXO-51 | W3 | P6BP | P6-06 | Bottom pane switcher hosting Activity Details (16 tabs), Trace Logic, Activity Network, Usage Profile, Usage Spreadsheets, and 2nd Table/Gantt. | partial | Switching bottom pane mode from the `P6BP` switcher or P6 `View > Show on Bottom` swaps panes without losing activity selection. |
| PXO-52 | W3 | U02 / P6BP | P6-06 | Split window tab groups (horizontal/vertical) and second editable Activities view with independent layout. | partial | Opening a second Activities view allows side-by-side editing with separate filter/grouping layouts and synchronized store updates. |
| PXO-53 | W3 | P6BP | P6-06 | Synchronized Trace Logic bottom pane showing interactive predecessor/successor mini-network with critical path highlighted in red. | partial | Selecting an activity in Gantt updates Trace Logic immediately; clicking a neighbor node navigates selection and highlights driving links in red. |
| PXO-54 | W3 | F85 / Gantt | P6-08 | Activity Critical Path commands (backward/forward driving paths + multi-path count switcher powered by `PXO-15`). | missing | All 6 Activity Critical Path menu/toolbar commands are enabled and highlight the chosen float path(s) on the Gantt. |
| PXO-55 | W3 | F85 | P6-08 | Check Schedule health targets (DCMA-14 + custom) with one-click "Filter Activity Gantt to offenders". | partial | Clicking any failing metric row in `F85` applies an active Gantt filter showing only offending activities with a clear-filter banner. |
| PXO-56 | W3 | F211 | P6-05 | `Tools > Global Change` (`F211`): structured If (All/Any) -> Then / Else rule builder, dry-run diff preview, exception log, and Commit/Cancel. | partial | Running a Global Change rule previews every old/new field value and error row before applying atomically with Undo support. |
| PXO-57 | W3 | P6 Menu | P6-08 | `Edit > Dissolve Activity` (bridge predecessors to successors with optional lag retention) and `Edit > Renumber Activity IDs` (prefix/start/increment). | missing | Dissolving an activity bridges all pred->succ links and deletes the activity; Renumber updates selected IDs and preserves all relationships. |
| PXO-58 | W3 | P6 Menu | P6-08 | Step-by-step New Activity Wizard and New Resource Wizard using project Defaults auto-numbering (`task_code_prefix`/`base`/`step`). | missing | Completing New Activity Wizard creates an activity with next auto-incremented ID, WBS, type, and initial relationships/resources. |
| PXO-59 | W3 | F21 / F75 | P6-08 | EPS hierarchy editor and multi-project side-by-side Activities view (per Decision D5). | partial | EPS nodes can be added/reordered and multiple projects opened together in read/edit Activities view. |
| PXO-60 | W3 | F47 | P6-09 | Print Preview, Page Setup (paper, margins, headers/footers, fit-to-N, legend), and vector PDF export. | done | Exporting PDF from `F47` produces crisp vector Gantt output matching Page Setup margins and fit-to-pages. |
| PXO-61 | W3 | F47 | P6-09 | Starter P6 Reports Pack (lookahead, open ends, critical/near-critical, baseline variance, weekly resource usage), `.rpt` importer, Report Wizard, and Batch Reports. | partial | Running a Starter Report or Batch Report in `F47` generates preview + PDF/XLSX; importing a `.rpt` file creates a runnable report definition. |

### Domain 7 — AI Agents, Skills, Playbooks, CLI & MCP (`PXO-62`..`PXO-68`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-62 | W4 | F194 / Home | P6-10 | Built-in AI Chat with live schedule tools, clickable Activity IDs, previewable edit proposals (Apply/Undo), and BYO/local AI. | done | Chat answers cite live schedule metrics with clickable IDs and previewable Apply/Undo patches. |
| PXO-63 | W4 | F206 | P6-10 | Prebuilt Markdown scheduling skills library with Auto-picking, health checks, and authoring. | done | `F206` lists built-in and custom skills, runs health checks, and activates matching skills automatically. |
| PXO-64 | W4 | F173 / F206 | P6-10 | Interactive scheduling playbooks exposed via `solv.playbook.list` and `solv.playbook.get` MCP/CLI tools. | partial | Calling `solv.playbook.get` returns structured step-by-step tool recipes for external AI agents (e.g., weekly update, DCMA audit, baseline setup). |
| PXO-65 | W4 | F173 | P6-10 | Transactional `solv.changes.apply` (`solvarium-changes/1` batch schema) with `--dry-run` field-level diff, per-op `meta` provenance, and `--recalculate false` raw mode. | partial | Submitting a multi-op `solvarium-changes/1` batch either commits all ops atomically or rolls back 100% on error, logging per-op provenance. |
| PXO-66 | W4 | F173 | P6-10 | Granular P6 entity CRUD `solv.*` MCP/CLI tools (`activity`, `assignment`, `calendar`, `step`, `progress`, `baseline`, `globalchange`, `export`). | partial | Every P6 CRUD operation executes via both `solv.mjs` CLI and MCP stdio/HTTP server with schema validation. |
| PXO-67 | W4 | F173 | P6-10 | One-click "Connect AI Agents" local config writer (with backup + live connection test) for Claude Desktop, Claude Code, Codex, and ChatGPT. | partial | Clicking `Connect` in `F173` backs up existing client config, writes the `solvarium` MCP entry, and verifies a live ping. |
| PXO-68 | W4 | F173 / CI | P6-10 | Automated App-to-CLI/MCP coverage gate failing CI when a new P6 UI edit command lacks a corresponding `solv.*` operation. | partial | `npm run test:bridge-catalog` asserts 100% mapping between registered P6 edit actions and `solv.*` MCP/CLI tools. |
