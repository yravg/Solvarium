# PRD: Solvarium P6 Mode — OpenXER Parity (`PXO-01`..`PXO-68`)

- **Owner:** Enrico
- **Date:** 2026-12-16
- **Plan:** [../plans/openxer-p6-parity.plan.md](../plans/openxer-p6-parity.plan.md)
- **Roadmap:** [../roadmap/openxer-p6-parity.md](../roadmap/openxer-p6-parity.md)
- **Gap Audit:** [../handoff/openxer-p6-gap-audit.md](../handoff/openxer-p6-gap-audit.md)
- **Design Canvas:** [../design/p6-openxer-canvas/project/Main.dc.html](../design/p6-openxer-canvas/project/Main.dc.html)

> **Feature ID Convention:** Every requirement row uses stable IDs `PXO-01`..`PXO-68` (matching `scripts/prd_status.mjs` `[A-Z]+-\d+` and `tools/prd.mjs`). On `/spec-to-canvas` boards, the same IDs appear in compact form `PXO01`..`PXO68` inside `.sid`, `data-feature`, and `.newtag`/`.parttag` badges to satisfy `scripts/lint_boards.mjs` (`^[A-Z]{1,4}\d{2,4}$`).
> **Totals (after PRs #46–#52, #80, #81):** 68 requirements — **68 `done`**, **0 `partial`**, **0 `deferred`**, **0 `missing`** (all 8 previously-`partial` rows closed in PR `#80` `70b2ba98e`; both previously-`deferred` rows `PXO-08` & `PXO-59` closed in PR `#81` `9589109c0`).

---

## Merged PRs & Permanent Screens (`#46`–`#52`)

| PR | Commit SHA | Wave / Scope | Permanent Screens Built |
|---|---|---|---|
| `#46` | `3d87f8b25` | Plan, Roadmap, Gap Audit, PRD (`PXO-01`..`PXO-68`), 12 `/spec-to-canvas` boards | — |
| `#47` | `fc26412fc` | Wave 1: Rust minute-level P6 CPM, overnight calendars, Actual Dates OOS, Expected Finish, Multiple Float Paths, `F110` | `F110` (extended) |
| `#48` | `c15f0e457` | Wave 2B: Rust P6 minute-level resource leveling, `TT_Rsrc`, lossless `solvarium-xer` crate | `engine-rs/` |
| `#49` | `9103cb32e` | Wave 2A: Baselines Manager, 21-point Resource Curves & Financial Periods, Progress Suite & Gantt Spotlight | **`F209`**, **`F210`**, `F34` (extended) |
| `#50` | `2ba34bdf0` | Wave 4: Transactional `solvarium-changes/1`, 18 granular P6 CRUD MCP/CLI tools, 11 playbooks, Connect AI Agents | `F173` (extended) |
| `#51` | `1a870f86d` | Wave 3A: Nested All/Any `DD+3W` filters (`F24`), Check Schedule Gantt filter (`F85`), Starter P6 Reports, `.rpt` importer & S-Curve XLSX (`F47`) | `F24`, `F85`, `F47` (extended) |
| `#52` | `7c967aaf3` | Wave 3B: Global Change, Docked `P6BP` Trace Logic / Usage Profile / Usage Spreadsheet panes, Gantt curtains/sight lines/line numbers/date-interval grouping/Auto-Schedule, Dissolve/Renumber/ACP/Wizards | **`F211`**, `P6BP`, Gantt (extended) |
| `#80` | `70b2ba98e` | `.slv` Wave B: Conflict Policy modal (`PXO-03`), `Undo Last Import` (`PXO-04`), Multi-sheet Universal XLSX + diff (`PXO-06`), Multi-baseline export (`PXO-09`), `F213` Enterprise Dictionaries (`PXO-27`/`31`/`34`), 2nd editable Activities view + `P6BP` Table/Gantt (`PXO-52`) | **`F213`**, `F12`, `F16`, `F17`, `F209`, `P6BP`, Gantt |
| `#81` | `9589109c0` | `.slv` Wave C: Shared Workspace Enterprise Dictionaries (`PXO-08`, `F213` Shared tab + `solvarium-server`), `F214` EPS Hierarchy & Multi-Project side-by-side editable Activities/Gantt + External Links (`PXO-59`) | **`F214`**, `F213` (Shared tab), `solvarium-server` |

---

## Screen & Board Mapping

| Board | Screen ID | Solvarium Surface | Wave | PRD Rows |
|---|---|---|---|---|
| `P6-01` | `F110` | Schedule Options & Rust P6 CPM Engine | Wave 1 | `PXO-10`..`PXO-22` |
| `P6-02` | `F209` | Baselines Manager (Maintain, Assign, Update & EVM) | Wave 2 | `PXO-41`..`PXO-46` |
| `P6-03` | `F34` | Progress Suite (Update Progress, Apply Actuals, Spotlight & Progress Line) | Wave 2 | `PXO-23`..`PXO-30` |
| `P6-04` | `F210` | Resource Curves (`RSRCCURVDATA`), Financial Periods & Leveling | Wave 2 | `PXO-31`..`PXO-40` |
| `P6-05` | `F211` | Global Change (If All/Any -> Then/Else + Dry-Run Diff) | Wave 3 | `PXO-56` |
| `P6-06` | `P6BP` | Docked Bottom Pane Switcher (Details, Trace Logic, Usage Profile & Spreadsheets) | Wave 3 | `PXO-35`, `PXO-36`, `PXO-51`, `PXO-52`, `PXO-53` |
| `P6-07` | `F24` | Nested All/Any Filters (`DD+3W`), Grouping Intervals & Gantt Overlays | Wave 3 | `PXO-47`..`PXO-50` |
| `P6-08` | `F85` | Activity Critical Path, Check Schedule Filter, Dissolve, Renumber & Wizards | Wave 3 | `PXO-54`, `PXO-55`, `PXO-57`, `PXO-58`, `PXO-59` |
| `P6-09` | `F47` | Starter P6 Reports Pack, `.rpt` Importer, Batch Reports & S-Curve XLSX | Wave 3 | `PXO-07`, `PXO-60`, `PXO-61` |
| `P6-10` | `F173` | Transactional `solvarium-changes/1`, P6 CRUD MCP/CLI, Playbooks & XER Interchange | Wave 4 | `PXO-01`..`PXO-06`, `PXO-08`, `PXO-09`, `PXO-62`..`PXO-68` |

---

## Requirements

### Domain 1 — XER Import/Export & Lossless Round-Trip (`PXO-01`..`PXO-09`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-01 | W2B | F16 / F173 | P6-10 | Lossless XER unknown tables & columns preserved verbatim on round-trip via Rust `solvarium-xer` store (PR #48). | done | Exported XER retains every unknown `%T` table, column order, and unmapped row with 0 data loss in `solvarium-xer` & `test:xer`. |
| PXO-02 | W4 | F16 | P6-10 | Multi-project XER picker listing all `PROJECT` rows with activity counts. | done | Opening a multi-project `.xer` lists every project and switches the imported schedule cleanly. |
| PXO-03 | W4 / SLV-B | F16 | P6-10 | Explicit XER & universal import modes: Create New, Replace Existing, Merge/Update with per-dictionary `keep/update/copy` rules (PR #80, `70b2ba98e`). | done | `F16` displays colliding dictionaries with per-dictionary `keep`/`update`/`copy` actions and applies `Create New`/`Replace Existing`/`Merge/Update` cleanly (`test-slv-wave-b.mjs` & Playwright E2E green). |
| PXO-04 | W4 / SLV-B | F05 / F16 | P6-10 | Dedicated transactional `File > Undo Last Import` restoring pre-import project and dictionary state in one click (PR #80, `70b2ba98e`). | done | Clicking `File > Undo Last Import` or `F16` Undo restores pre-import project and dictionary rollback snapshot atomically (`slvUndoImport.js`, `test-slv-wave-b.mjs` green). |
| PXO-05 | W4 | F12 / F16 | P6-10 | P6 XML (`APIBusinessObjects`) import and export with cross-project link warnings. | done | Round-tripping P6 XML passes `npm run test:xml` with zero lost tasks, constraints, or calendars. |
| PXO-06 | W4 / SLV-B | F12 / F16 | P6-10 | P6 & universal multi-sheet XLSX (`TASK`, `TASKPRED`, `TASKRSRC`, `SLV`) round-trip workbook with field-diff preview (PR #80, `70b2ba98e`). | done | `F12` exports and `F16` re-imports multi-sheet XLSX with per-row field-diff preview and selective commit with Undo (`xlsxUniversal.js`, `test-slv-wave-b.mjs` green). |
| PXO-07 | W3A | F47 | P6-09 | One-click S-Curve and Cumulative Earned Hours XLSX workbook exports (PR #51). | done | Clicking `Export S-Curve XLSX` or `Earned Hours XLSX` in `F47` produces a valid Excel workbook with period and cumulative series. |
| PXO-08 | W4 / SLV-C | F213 / F173 | P6-10 | Shared workspace enterprise dictionaries (calendars, resources, codes, UDFs, accounts, step templates, curves) with cross-project usage tracking (PR #81, `9589109c0`). | done | `F213` Shared Dictionaries tab + `store.js` (`schema 3`) + `solvarium-server` persist shared dictionaries with live Where-Used counts, HTTP 409 safe-delete guards, and migration backup/restore (`test-slv-wave-c.mjs` & Playwright E2E green). |
| PXO-09 | W4 / SLV-B | F12 / F209 | P6-10 | Export `.slv`, XER, P6 XML, and JSON carrying assigned baselines (Project + Primary/Secondary/Tertiary User Baselines) (PR #80, `70b2ba98e`). | done | `slvMultiBaseline.js` + `F12`/`F209` export and re-import Project + Primary/Secondary/Tertiary baselines across `.slv`, `.xer`, P6 XML, and JSON (`test-slv-wave-b.mjs` green). |

### Domain 2 — P6 CPM Engine & Calendar Parity (`PXO-10`..`PXO-22`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-10 | W1 | F110 | P6-01 | Minute-level P6 calendars (`CAL-1..10`) with multi-shift weekdays, dated exceptions, and O(1) week-pattern math in Rust (PR #47). | done | Rust `solvarium-p6-cpm` `WorkCalendar` passes all calendar unit & golden checks in `cargo test --release`. |
| PXO-11 | W1 | F110 | P6-01 | Overnight shifts spanning midnight (e.g. `22:00–06:00`) in Rust and JS `WorkCalendar` (PR #47). | done | Calendar with `22:00–06:00` shift advances 8h across midnight without dropping the interval (`test:p6-parity-gaps` & Rust tests green). |
| PXO-12 | W1 | F110 | P6-01 | Schedule Options: Retained Logic and Progress Override out-of-sequence modes. | done | Toggling Retained Logic vs Progress Override in `F110` recalculates OOS successors identically to P6. |
| PXO-13 | W1 | F110 | P6-01 | Schedule Options: `Actual Dates` out-of-sequence mode (`REL-8..9`) (PR #47). | done | Selecting `Actual Dates` in `F110` drives OOS successor early dates from predecessor actual dates per `REL-8..9` with zero fallback. |
| PXO-14 | W1 | F110 | P6-01 | Longest Path critical-activity calculation (`FLT-1..9`). | done | Selecting Longest Path in `F110` flags the exact driving chain to project finish in Rust and JS. |
| PXO-15 | W1 | F110 | P6-01 | Multiple Float Paths (`FEAT-2`): Total Float or Free Float mode, target activity or project finish, configurable path count (PR #47). | done | Enabling Multiple Float Paths in `F110` populates `floatPath` and `floatPathOrder` for every reachable activity up to N paths. |
| PXO-16 | W1 | F110 | P6-01 | Per-link `driving` flag and relationship free float computed in minute-level Rust CPM and shown in P6 Relationship grids (PR #47). | done | Every relationship row computes accurate `driving` flag and relationship free float hours after F9. |
| PXO-17 | W1 | F110 | P6-01 | Must Finish By and all 9 P6 primary + secondary constraint types in Rust CPM (PR #47). | done | All 9 constraint types + secondary constraints pass `test:p6-parity-gaps` through the Rust WASM engine. |
| PXO-18 | W1 | F110 | P6-01 | Level of Effort (`TT_LOE`) and WBS Summary (`TT_WBS`) spanning behavior in Rust CPM (PR #47). | done | `TT_LOE` and `TT_WBS` span predecessor/successor envelopes without driving critical path in Rust WASM. |
| PXO-19 | W2B | F110 | P6-01 | Activity Types (`TT_Rsrc` resource-dependent scheduling), Duration Types & %-Complete Type coupling equations (PR #48). | done | `TT_Rsrc` uses assigned resource calendars and passes `test:p6-parity-gaps` and Rust tests. |
| PXO-20 | W1/W3B | F110 / Gantt | P6-01 | Explicit `Auto-Schedule` on/off toggle allowing P6 planners to defer CPM recalculation until pressing `F9` (PR #47, #52). | done | Turning `Auto-Schedule` off in `F110` or Gantt options persists in layout settings and defers recalculation until `F9`. |
| PXO-21 | W1 | F10 / F110 | P6-01 | Schedule Log per `F9` run detailing aborts, warnings, date deltas, constraints, and open ends. | done | Running `F9` records a timestamped Schedule Log in `F10` with clickable activity IDs. |
| PXO-22 | W1 | F110 | P6-01 | Pure Rust P6 CPM engine (`solvarium-p6-cpm` + `solvarium-wasm`) handling real P6 schedules without JS fallback (PR #47). | done | Real P6 schedules with Data Date, progress, constraints, LOE, and minute calendars execute in Rust WASM (`engineApi` reports `rust`). |

### Domain 3 — Progress & Period Tracking (`PXO-23`..`PXO-30`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-23 | W2A | F34 / P6BP | P6-03 | Activity table and Status bottom-tab editing parity for status, actual dates, remaining duration, and % complete. | done | Editing any progress field in Gantt table or `P6BP` Status tab updates the other immediately. |
| PXO-24 | W2A | F34 | P6-03 | `Tools > Update Progress` auto-advancing all or selected activities to the new Data Date (PR #49). | done | Running `Update Progress` to a new Data Date estimates actual start/finish, remaining duration, and % complete with preview and Undo. |
| PXO-25 | W2A | F34 | P6-03 | `Tools > Apply Actuals` computing actual units and costs from `Auto Compute Actuals` flags on activities, resources, and expenses (PR #49). | done | Running `Apply Actuals` updates only flagged assignments/expenses and logs skipped items in a summary. |
| PXO-26 | W2A | Gantt | P6-03 | Gantt `Progress Spotlight` shaded window after Data Date and jagged `Progress Line` overlay (PR #49). | done | Toggling `Progress Spotlight` shades `[DD, DD+period]` and selects touched activities; toggling `Progress Line` draws ahead/behind vertices on the Gantt. |
| PXO-27 | W2 / SLV-B | F213 / P6BP | P6-03 | Activity Steps dictionary (Enterprise Step Templates in `F213`) and atomic multi-activity `Assign > Steps` (PR #80, `70b2ba98e`). | done | `F213` Step Templates tab creates/edits/duplicates/deletes weighted templates and bulk-assigns steps across selected activities with single Undo (`test-slv-wave-b.mjs` & Playwright E2E green). |
| PXO-28 | W1 | F110 / F34 | P6-03 | Native `Use Expected Finish Dates` (`EXP-1..2`, `REL-10`) recomputing remaining duration in Rust without the 357-round loop (PR #47). | done | Single-pass Expected Finish derives remaining duration cleanly in Rust and JS (`test:p6-parity-gaps` green). |
| PXO-29 | W1 | F34 / P6BP | P6-03 | Suspend and Resume dates on in-progress activities enforced in both minute-level Rust CPM and day-grid engine (PR #47). | done | Setting Suspend/Resume splits remaining work after Resume date in Rust CPM and Status tab. |
| PXO-30 | W2A | F77 / F210 | P6-04 | Editable Financial Period Calendars dictionary and `Tools > Store Period Performance` writing `TASKFIN`/`TRSRCFIN` (PR #49). | done | Creating financial periods and running `Store Period Performance` writes immutable period actuals into `TASKFIN`/`TRSRCFIN` and updates `F77`. |

### Domain 4 — Resources, Costs & Leveling (`PXO-31`..`PXO-40`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-31 | W2 / SLV-B | F213 / F17 | P6-04 | Resources and Roles dictionaries with per-resource shift calendars and 5-tier effective-dated `RSRCRATE` editor in `F213`/`F17` (PR #80, `70b2ba98e`). | done | `F213` Rates/Roles/Shifts tab + `F17` edit 5-tier effective-dated `RSRCRATE` rows, roles, and shift calendars driving `TT_Rsrc` and cost rollups (`test-slv-wave-b.mjs` green). |
| PXO-32 | W2A | F210 | P6-04 | Resource Curves dictionary (`RSRCCURVDATA`, 21-point curves: Linear, Back/Front Loaded, Bell, Trapezoidal, Custom) assignable per assignment (PR #49). | done | Opening `F210` lets users create/edit 21-point curves summing to 100%, preview the shape, and assign curves per resource assignment. |
| PXO-33 | W2A/W3B | P6BP / F210 | P6-04 | Assignment editing for lag, `rate_source` (`resource`/`role`/`override`), overtime factor, actuals, and manual period units (PR #49, #52). | done | `p6bp/Resources.jsx` edits assignment lag, rate source, and overtime factor; `UsageSpreadsheetPane.jsx` edits manual period units. |
| PXO-34 | W2 / SLV-B | F213 / F32 | P6-04 | Hierarchical P6 Cost Accounts (`ACCOUNT`) tree editor, Funding Sources, Currencies, and project-wide Expenses register in `F213` (PR #80, `70b2ba98e`). | done | `F213` Cost Accounts tree (indent/outdent/budget rollups) and Project-Wide Expenses register edit activity expenses and totals live with Undo (`test-slv-wave-b.mjs` & Playwright E2E green). |
| PXO-35 | W3B | P6BP / F14 | P6-06 | Docked Resource Usage Profile bottom pane with histogram bars, cumulative S-curve overlay, and availability limit line (PR #52). | done | Switching bottom pane to `Usage Profile` syncs with the selected resource and renders bars, overload caps, cumulative S-curve, and limit line. |
| PXO-36 | W3B | P6BP | P6-06 | Docked Activity and Resource Usage Spreadsheets with selectable budgeted/actual/remaining/cumulative rows and inline manual period-unit editing (PR #52). | done | Editing a future period cell in Usage Spreadsheet updates `p6ManualUnits` and recalculates totals live with 0 pageerrors. |
| PXO-37 | W2B | F18 / F210 | P6-04 | P6-exact minute-level Resource Leveling mode (priorities, resource calendars, within-float, leveled-XER parity) (PR #48). | done | Running Rust P6 Leveling respects priority order, resource calendars, and Total Float limits (`test:p6-parity-gaps` & Rust tests green). |
| PXO-38 | W2 | F44 / F53 | P6-04 | Leveling Log showing moved activities, peak overloads, resource dependencies, and delay reasons. | done | After leveling, `F44` lists every delayed activity with finish delta and driving resource cause. |
| PXO-39 | W2A | F34 / F210 | P6-03 | `Tools > Recalculate Assignment Costs` with `active_only` and `sync_overtime` options (PR #49). | done | Running `Recalculate Assignment Costs` refreshes budgeted/actual/remaining costs across matching assignments and logs counts. |
| PXO-40 | W2A | F210 | P6-04 | `Tools > Top-Down Estimation` applying WBS/activity weight distribution across budgeted labor units (PR #49). | done | Running Top-Down Estimation distributes entered total units proportionally by WBS/activity weights with preview and Undo. |

### Domain 5 — Baselines & Schedule Comparison (`PXO-41`..`PXO-46`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-41 | W2A | F209 | P6-02 | `Project > Maintain Baselines` dialog: add copy of current project, convert another project, restore baseline to project, delete, assign Baseline Type (PR #49). | done | Creating, converting, restoring, and deleting baselines in `F209` persists in the project store and updates the baseline list. |
| PXO-42 | W2A | F209 | P6-02 | `Project > Assign Baselines` dialog supporting Project Baseline plus 3 User Baselines (Primary, Secondary, Tertiary) (PR #49). | done | Assigning distinct Project, Primary, Secondary, and Tertiary baselines updates Gantt bars, variance columns, and EVM target. |
| PXO-43 | W2A | F209 | P6-02 | `Update Baseline` engine with selective update options (add new activities, delete removed, update dates/assignments/codes) and field-by-field diff preview (PR #49). | done | Previewing `Update Baseline` shows exact added/modified/removed rows and applies only checked categories on Commit. |
| PXO-44 | W2A | Gantt / F209 | P6-02 | Baseline bars on Gantt (Project + Primary/Secondary/Tertiary) and start/finish/duration variance columns (PR #49). | done | Enabling Primary/Secondary baseline bars renders aligned bars and exact variance days in the Activity table. |
| PXO-45 | W2A | F209 / F47 | P6-02 | Earned Value (EVM: BCWS, BCWP, ACWP, CPI, SPI) switchable across Project vs Primary/Secondary/Tertiary baselines with per-WBS EV techniques (PR #49). | done | Switching EVM baseline target in `F209` immediately recomputes BCWS/BCWP/CPI/SPI across all WBS bands. |
| PXO-46 | W2A | F36 / F85 | P6-08 | Schedule Comparison wired directly from P6 `Tools > Schedule Comparison` to `F36` showing added/deleted/changed activities, logic, and fields (PR #49). | done | Clicking `Tools > Schedule Comparison` in P6 Mode opens `F36` (no longer greyed out) and renders full diff. |

### Domain 6 — P6 Table, Gantt, Logic, Global Change & Reporting UI (`PXO-47`..`PXO-61`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-47 | W3 | Gantt | P6-07 | Full P6 columns (212+ fields), widths/titles, `.plf` layout round-trip, and content-based column autofit. | done | Loading any `.plf` layout restores column set, widths, grouping, and filters (`test:plf` green). |
| PXO-48 | W3B | Gantt / GroupSort | P6-07 | Group & Sort with weekly/monthly date-interval grouping, band totals, Collapse To, and per-band page breaks (PR #52). | done | Grouping by Week/Month creates dated bands with totals and per-band page-break metadata (`test-p6-wave3b.mjs` & Playwright E2E green). |
| PXO-49 | W3A | F24 | P6-07 | Nested All/Any filter groups with relative-to-Data-Date tokens (`DD`, `DD+3W`, `DD-2W`, `PS`, `PF`) (PR #51). | done | Building a nested `(All: Critical AND Start <= DD+3W) OR (Any: Float < 0)` filter evaluates accurately against current Data Date. |
| PXO-50 | W3B | Gantt | P6-07 | Gantt curtains (shaded date windows), text attachments, horizontal/vertical sight lines, and table row line numbers (PR #52). | done | Adding curtains, sight lines, text attachments, or row line numbers renders cleanly in Gantt and persists in layout settings. |
| PXO-51 | W3B | P6BP | P6-06 | Bottom pane switcher hosting Activity Details (16 tabs), Trace Logic, Usage Profile, and Usage Spreadsheets (PR #52). | done | Switching bottom pane mode from the `P6BP` switcher or P6 `View > Show on Bottom` swaps panes without losing activity selection. |
| PXO-52 | W3B / SLV-B | U02 / P6BP | P6-06 | Split window tab groups (horizontal/vertical), independent-layout second editable Activities view, and bottom-dock `Activity Table` / `Gantt Chart` panes (PR #80, `70b2ba98e`). | done | `GanttTab` vertical/horizontal split renders independent-layout 2nd editable Activities view and `P6BP` docks `Activity Table` / `Gantt Chart` synchronized to selection (`test-slv-wave-b-ui.mjs` green). |
| PXO-53 | W3B | P6BP | P6-06 | Synchronized Trace Logic bottom pane showing interactive predecessor/successor mini-network with critical path highlighted in red (PR #52). | done | Selecting an activity in Gantt updates Trace Logic immediately; clicking a neighbor node navigates selection and highlights driving/critical links in red. |
| PXO-54 | W3B | F85 / Gantt | P6-08 | Activity Critical Path commands (backward/forward driving paths + multi-path count switcher powered by `PXO-15`) (PR #52). | done | All Activity Critical Path menu commands are wired to `computeActivityCriticalPath` and highlight chosen float path(s) on the Gantt. |
| PXO-55 | W3A | F85 | P6-08 | Check Schedule health targets (DCMA-14 + custom) with one-click "Filter Activity Gantt to offenders" (PR #51). | done | Clicking any failing metric row in `F85` applies an active Gantt filter showing only offending activities with a clear-filter banner. |
| PXO-56 | W3B | F211 | P6-05 | `Tools > Global Change` (`F211`): structured If (All/Any) -> Then / Else rule builder, dry-run diff preview, exception log, and Commit/Cancel (PR #52). | done | Running a Global Change rule previews every old/new field value and warning row before applying atomically with single Undo (`r=F211`). |
| PXO-57 | W3B | P6 Menu | P6-08 | `Edit > Dissolve Activity` (bridge predecessors to successors with optional lag retention) and `Edit > Renumber Activity IDs` (prefix/start/increment) (PR #52). | done | Dissolving an activity bridges all pred->succ links and deletes the activity; Renumber updates selected IDs and preserves all relationships. |
| PXO-58 | W3B | P6 Menu | P6-08 | Step-by-step New Activity Wizard and New Resource Wizard using project Defaults auto-numbering (`task_code_prefix`/`base`/`step`) (PR #52). | done | Completing New Activity or New Resource Wizard creates an auto-numbered entity with WBS, type, and initial links/resources. |
| PXO-59 | W3 / SLV-C | F214 | P6-08 | Permanent screen `F214`: EPS hierarchy tree editor, multi-project side-by-side editable Activities/Gantt with combined F9, and cross-project external links (PR #81, `9589109c0`). | done | `F214` (registered in `catalog.js` & `fid-lock.json`, `#r=F214`) manages EPS nodes/OBS managers, opens heterogeneous multi-project editable Activities/Gantt side-by-side, runs combined F9, and edits external links (`test-slv-wave-c.mjs` & Playwright E2E green). |
| PXO-60 | W3 | F47 | P6-09 | Print Preview, Page Setup (paper, margins, headers/footers, fit-to-N, legend), and vector PDF export. | done | Exporting PDF from `F47` produces crisp vector Gantt output matching Page Setup margins and fit-to-pages. |
| PXO-61 | W3A | F47 | P6-09 | Starter P6 Reports Pack (lookahead, open ends, critical/near-critical, baseline variance, weekly resource usage), `.rpt` importer, Report Wizard, and Batch Reports (PR #51). | done | Running a Starter Report or Batch Report in `F47` generates preview + PDF/XLSX; importing a `.rpt` file creates a runnable report definition. |

### Domain 7 — AI Agents, Skills, Playbooks, CLI & MCP (`PXO-62`..`PXO-68`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| PXO-62 | W4 | F194 / Home | P6-10 | Built-in AI Chat with live schedule tools, clickable Activity IDs, previewable edit proposals (Apply/Undo), and BYO/local AI. | done | Chat answers cite live schedule metrics with clickable IDs and previewable Apply/Undo patches. |
| PXO-63 | W4 | F206 | P6-10 | Prebuilt Markdown scheduling skills library with Auto-picking, health checks, and authoring. | done | `F206` lists built-in and custom skills, runs health checks, and activates matching skills automatically. |
| PXO-64 | W4 | F173 / F206 | P6-10 | Interactive scheduling playbooks exposed via `solv.playbook.list` and `solv.playbook.get` MCP/CLI tools (PR #50). | done | Calling `solv.playbook.get` returns 11 structured step-by-step tool recipes for external AI agents. |
| PXO-65 | W4 | F173 | P6-10 | Transactional `solv.changes.apply` (`solvarium-changes/1` batch schema) with `--dry-run` field-level diff, per-op `meta` provenance, and `--recalculate false` raw mode (PR #50). | done | Submitting a multi-op `solvarium-changes/1` batch either commits all ops atomically or rolls back 100% on error, logging per-op provenance. |
| PXO-66 | W4 | F173 | P6-10 | Granular P6 entity CRUD `solv.*` MCP/CLI tools (`activity`, `assignment`, `calendar`, `step`, `progress`, `baseline`, `globalchange`, `export`) (PR #50). | done | All 18 granular P6 CRUD operations execute via both `solv.mjs` CLI and MCP stdio/HTTP server with schema validation. |
| PXO-67 | W4 | F173 | P6-10 | One-click "Connect AI Agents" local config writer (with backup + live connection test) for Claude Desktop, Claude Code, Codex, and ChatGPT (PR #50). | done | Clicking `Connect` in `F173` backs up existing client config, writes the `solvarium` MCP entry, and verifies a live ping. |
| PXO-68 | W4 | F173 / CI | P6-10 | Automated App-to-CLI/MCP coverage gate failing CI when a new P6 UI edit command lacks a corresponding `solv.*` operation (PR #50). | done | `npm run test:bridge-catalog` asserts 100% mapping (21/21 tools registered) with valid input/output schemas. |
