# Handoff: Solvarium P6 Mode Gap Audit vs OpenXER

> **Status:** Waves 1–4 Shipped on `main` (PRs `#46`–`#52`; combined Rust + JS/TS verification gate green)
> **Date:** 2026-12-16
> **Merged PRs:** `#46` (`3d87f8b25`), `#47` (`fc26412fc`), `#48` (`c15f0e457`), `#49` (`9103cb32e`), `#50` (`2ba34bdf0`), `#51` (`1a870f86d`), `#52` (`7c967aaf3`)
> **Permanent Screens Added:** `F209` (Baselines Manager), `F210` (Resource Curves & Financial Periods), `F211` (Global Change)
> **Reference Inspected:** `https://github.com/OpenXER/openxer` v0.1.2 (MIT OR Apache-2.0, shallow-cloned to temp dir and removed after audit)

---

## Continue Prompt

```text
OpenXER P6 Parity Waves 1–4 (PRs #46–#52) are merged on origin/main.
- Repo: yravg/yravgSolvarium (branch from origin/main).
- Read first:
  1. AGENTS.md
  2. docs/requirements/openxer-p6-parity.prd.md (58 done, 8 partial, 2 deferred, 0 missing)
  3. docs/roadmap/openxer-p6-parity.md
  4. docs/handoff/p6-wave3b-globalchange-panes-gantt.md
- Remaining optional follow-ups:
  - Deferred per Decision D5: PXO-08 (shared workspace enterprise dictionaries) & PXO-59 (EPS hierarchy editor / multi-project Activities).
  - Partial polish: PXO-03/04/06/09/27/31/34/52.
  - Design canvas boards (`docs/design/p6-openxer-canvas/project/*.dc.html`): static reference boards remain accurate as the design spec; optional post-ship refresh if screenshots are re-captured.
  - `BRIDGE_VERSION`: no breaking bridge contract change occurred in PR #50 (additive 21 tools only); bump only if a future change breaks existing clients.
- Combined verification gates (Node v24.24.0 + Rust):
  - Rust: `cargo fmt --check`, `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release` (273 passed, 0 failed)
  - JS/TS: `test:rules` (26039 <= 26091 comments, 44 clocks), `typecheck` (0 errors), `test:design-tokens`, `test:registry` (486 OK), `test:prd-record`, `test:engine-rs`, `test:p6-parity-gaps` (21/21), `test:xer` (168/168), `test:p6mode` (m3 301 / m5 36 / m6 177), `test:p6bp` (66), `test:bridge` (85/85), `test:bridge-catalog` (54/54, 21/21 P6 CRUD), `test:mcp` (84/84), `test:fast`, `npm run build`.
```

---

## 1. Executive Summary

Solvarium already has a substantial P6 Mode foundation: a 213-row P6 menubar (`app/src/workspace/p6mode/`), 20 P6-style toolbars with 185 custom SVG icons (`app/src/workspace/logic/p6Toolbars.js`), a 16-tab P6 Activity Details bottom panel (`app/src/workspace/p6bp/`), `.plf` layout import/export with 31 generated P6 layouts (`app/src/io/plf.js`, `plfLayout.js`), XER/P6-XML import/export with `IMP-001` unknown-table carry-through (`app/src/io/xer.js`), a JS minute-level CPM solver (`app/src/analysis/parity/timeCpm.js`) verified on 62 P6 files, recent Activity Gantt QoL fixes (PR #40), and 48+ `solv.*` MCP/CLI tools (`server/bridge/`).

However, comparing Solvarium P6 Mode against **OpenXER v0.1.2** across all 7 scheduling domains reveals **68 audited capabilities**:

| Domain | Have | Partial | Missing | Total |
|---|---:|---:|---:|---:|
| 1. XER Import/Export & Lossless Round-Trip | 2 | 6 | 1 | 9 |
| 2. P6 CPM Engine & Calendar Parity | 5 | 4 | 4 | 13 |
| 3. Progress & Period Tracking | 1 | 6 | 1 | 8 |
| 4. Resources, Costs & Leveling | 1 | 8 | 1 | 10 |
| 5. Baselines & Schedule Comparison | 2 | 2 | 2 | 6 |
| 6. P6 Table, Gantt, Logic, Global Change & Reporting UI | 2 | 10 | 3 | 15 |
| 7. AI Agents, Skills, Playbooks, CLI & MCP | 2 | 5 | 0 | 7 |
| **Total** | **15** | **41** | **12** | **68** |

> **Current status after PRs `#46`–`#52`:** **58 `done`** (85.3%), **8 `partial`** (11.8%), **2 `deferred`** (2.9% — `PXO-08`, `PXO-59` per Decision D5), **0 `missing`** across **68 features**. (Baseline pre-Wave 1 counts preserved in the table below: 15 Have, 41 Partial, 12 Missing.)
> Solvarium's own `app/src/workspace/p6mode/menu.js` self-audit aligns with this picture (51 Yes / 106 Partly / 45 No across 202 P6 menu leaves).

### Top 10 Highest-Impact P6 Gaps

1. **Rust P6 Minute-Level CPM & Calendar Engine (`engine-rs/`)** — `solvarium-cpm` only handles plain day-grid projects; all real P6 schedules (progress, data date, constraints, LOE, minute calendars) fall back to JS (`engine.js` / `timeCpm.js`). Overnight shifts (`CAL-1`), `Actual Dates` out-of-sequence mode (`REL-8..9`), native Expected Finish (`EXP-1..2`), and day-grid Suspend/Resume are missing or uncertified.
2. **Multiple Float Paths & Activity Critical Path** — `enable_multiple_longest_path_calc` is parsed but never computed in `timeCpm.js`; all 6 Activity Critical Path commands and multi-path count controls are disabled.
3. **Multi-Baseline System (Project + 3 User Baselines) & Update Baseline** — Solvarium only tracks one baseline flag (`project.ext.F23.baseline`); no Primary/Secondary/Tertiary user baselines, no P6 Maintain/Assign Baselines workflow, no selective Update Baseline with diff preview, and no multi-baseline EVM switching.
4. **P6-Exact Resource Leveling & Resource-Dependent Scheduling (`TT_Rsrc`)** — Solvarium has strong day-grid AIRL/RCPSP/Spider RSC levellers (`F18`, `F44`, `solvarium-airl`, `solvarium-rcpsp`), but lacks minute-level P6 resource leveling (P6 priorities, resource calendars, within-float, leveled-XER parity) and `TT_Rsrc` resource-calendar scheduling.
5. **P6 Progress Suite: Update Progress, Apply Actuals, Progress Spotlight/Line & Store Period Performance** — `F34` covers manual period input, but P6 planners expect auto-progressing to Data Date (`Update Progress`), `Apply Actuals` honouring `Auto Compute Actuals`, Gantt `Progress Spotlight` & `Progress Line`, and editable Financial Period Calendars + `Store Period Performance`.
6. **P6 Global Change (If/Then/Else + Dry-Run Report) & Edit Dissolve / Renumber** — `F108` Formulas runs `Target = expr`, but lacks P6's structured If All/Any -> Then/Else rule builder with pre-commit diff & exception report; `Edit > Dissolve` and `Renumber Activity IDs` are completely missing.
7. **P6 Docked Bottom Panes (Trace Logic, Usage Profiles & Spreadsheets)** — `F14`, `F53`, and `F55` live in separate windows rather than synchronized bottom panes under the Activity Gantt; Resource/Activity Usage Spreadsheets lack full budgeted/actual/remaining/cumulative rows and inline manual period-unit editing.
8. **Nested All/Any Filters with Relative Data-Date Tokens (`DD+3W`) & Date-Interval Grouping** — `F24` supports flat AND/OR with fixed ISO dates; it lacks nested All/Any groups, relative date tokens (`DD`, `DD+3W`, `PS`, `PF`), weekly/monthly Group & Sort intervals, and Check Schedule one-click Gantt table filtering.
9. **Transactional P6 Entity-Edit CLI/MCP & Playbook Parity** — Solvarium's `server/bridge/` has 48+ strong analysis/optimization `solv.*` tools, but lacks granular P6 CRUD operations (`set_assignment`, `calendar_day`, `add_step`, `update_progress`, `apply_actuals`, `baseline_update`, `global_change`) in an atomic `changes/1`-style batch with per-operation `meta` provenance and `--recalculate false` raw mode.
10. **Lossless Native XER Store, Shared Dictionaries & P6 S-Curve / Earned Hours XLSX** — `writeBackXER` (`IMP-001`) preserves unknown tables only when `opts.source` is retained and re-keys rows through a day-grid model; no shared cross-project enterprise dictionaries (calendars/resources/codes/UDFs), no P6-native multi-sheet XLSX round-trip, and no one-click S-Curve / Earned Hours XLSX export.

---

## 2. Full Feature-by-Feature Coverage Matrix

| Area | OpenXER Feature | OpenXER Ref | Status (Have/Partial/Missing) | Solvarium Files & F-Screens | Gap Details | Size (S/M/L) | Needs Design Decision? |
|---|---|---|---|---|---|---|---|
| 1. XER & Interchange | Lossless XER unknown tables & fields on round-trip | `xer/src/lib.rs`, `interchange/src/xer_export.rs` | Partial | `app/src/io/xer.js` (`writeBackXER`, IMP-001), `app/src/io/xerExport.js` | Carries unknown tables only when `opts.source` is kept; drops rows for unmapped keys; JS day-grid rounding; no Rust XER crate. | L | Yes (D2) |
| 1. XER & Interchange | Multi-project XER picker | `interchange/src/xer_merge.rs`, `desktop/` | Have | `app/src/io/xer.js` (`projectSelection`), `app/src/workspace/windows/F16Window.jsx` (`f16-project`) | Lists all `PROJECT` rows with task counts and lets user switch imported project. | S | No |
| 1. XER & Interchange | Import modes: new / replace / merge-into-existing | `interchange/src/xer_merge.rs`, `automation/README.md` | Partial | `app/src/workspace/windows/F16Xer.jsx`, `app/src/workspace/logic/xerSync.js` | Supports New + Re-import/Sync into open project with diff preview; lacks explicit Replace mode and per-dictionary `keep/update/copy` actions. | M | No |
| 1. XER & Interchange | Undo Last Import | `desktop/`, `interchange/src/xer_merge.rs` | Partial | `app/src/workspace/windows/F05*`, `app/src/workspace/logic/appOps.js` | Version snapshots & Undo restore project state, but no dedicated P6 `Undo Last Import` transactional rollback. | S | No |
| 1. XER & Interchange | P6 XML (`APIBusinessObjects`) import & export | `interchange/src/project_xml.rs`, `project_xml_specs.rs` | Have | `app/src/io/p6xml.js`, `app/src/io/p6xmlWrite.js`, `app/src/io/xerExport.js`, `F12`, `F16` | Full read/write with cross-project link warnings and round-trip tests (`test:xml`). | S | No |
| 1. XER & Interchange | XLSX schedule import & export | `interchange/src/xlsx_import.rs`, `xlsx_export.rs`, `export_template.rs` | Partial | `app/src/io/xlsxGantt.js`, `app/src/io/xlsxTemplates.js`, `F12`, `F16` | Strong Excel Gantt/table importer with learned mapping; lacks P6 multi-sheet TASK/TASKPRED/TASKRSRC round-trip workbook with field-diff preview. | M | No |
| 1. XER & Interchange | S-Curve & Earned Hours XLSX workbooks | `xer/src/scurve.rs`, `interchange/src/scurve_xlsx.rs` | Partial | `app/src/analysis/reports/charts.js`, `app/src/io/xlsxPatch.js`, `F47` | Has SVG S-curves and period pivot exports; no dedicated one-click S-Curve or Cumulative Earned Hours XLSX workbook generator. | S | No |
| 1. XER & Interchange | Shared workspace dictionaries (schema 3) | `xer/src/enterprise.rs`, `automation/README.md` | Missing | Per-project storage (`app/src/projects/store.js`) | Calendars, resources, codes, and UDFs are isolated per project/version; no shared enterprise dictionary with cross-project usage tracking. | L | Yes (D1) |
| 1. XER & Interchange | Export XER with stored baselines | `interchange/src/xer_export.rs` | Partial | `app/src/io/xerExport.js:76-80` | Writes single designated baseline into `TASK.target_*` dates; no multi-baseline `PROJECT` rows in XER (also a gap in OpenXER). | M | No |
| 2. CPM & Calendars | Minute-level calendars (multi-shift days, dated exceptions) | `engine/RULES.md` (CAL-1..10), `engine/src/calendar.rs` | Partial | `app/src/analysis/parity/timeCpm.js` (`WorkCalendar`), `app/src/projects/p6schedule.js`, `F03` | Implemented in JS for analysis/parity (`timeCpm.js`); `engine.js` and Rust `solvarium-core`/`solvarium-cpm` remain day-grid only. | L | No |
| 2. CPM & Calendars | Overnight shifts spanning midnight | `engine/RULES.md` (CAL-1), `engine/src/calendar.rs` | Missing | `app/src/analysis/parity/timeCpm.js:68` | `WorkCalendar` explicitly skips `e <= s`, dropping overnight shifts; day-grid engines have no shifts. | M | No |
| 2. CPM & Calendars | Schedule Options: Retained Logic & Progress Override | `engine/RULES.md` (REL-6..9), `engine/src/options.rs` | Have | `app/src/engine/engine.js`, `app/src/analysis/parity/timeCpm.js`, `F110` | Both modes implemented and toggleable in `F110` Calculation Options. | S | No |
| 2. CPM & Calendars | Schedule Options: Actual Dates out-of-sequence mode | `engine/RULES.md` (REL-8..9), `engine/src/cpm.rs` | Missing | `app/src/analysis/parity/timeCpm.js:27-34`, `F110` | Explicitly NOT DONE; falls back to Retained Logic and rejected by `parity.js`. | M | No |
| 2. CPM & Calendars | Longest Path calculation | `engine/RULES.md` (FLT-1..9), `engine/src/cpm.rs` | Have | `app/src/analysis/parity/timeCpm.js` (`longestPath`), `app/src/analysis/forensics/windows.js`, `F110` | Implemented in both minute-level and day-grid engines; configurable in `F110`. | S | No |
| 2. CPM & Calendars | Multiple Float Paths (TF/FF, target activity or project finish) | `engine/RULES.md` (FEAT-2), `engine/src/features.rs` | Missing | `app/src/analysis/parity/timeCpm.js:45-46`, `app/src/workspace/p6mode/menu.js` | Option parsed from XER but never calculated; all Multiple Critical Path UI controls disabled. | M | No |
| 2. CPM & Calendars | Driving Relationships flag & relationship free float | `engine/PARITY.md`, `engine/src/cpm.rs` | Partial | `app/src/workspace/logic/whyTrace.js`, `app/src/analysis/forensics/windows.js` (`drivingPreds`), `F53` | Day-grid driving preds exist for Why? trace; per-link minute-level `driving` flag & relationship free float not computed in Rust or shown in P6 Relationship grids. | M | No |
| 2. CPM & Calendars | Must Finish By & all 9 P6 constraint types + secondary constraints | `engine/RULES.md` (CON-1..9), `engine/src/cpm.rs` | Have | `app/src/io/xer.js`, `app/src/engine/engine.js`, `app/src/analysis/parity/timeCpm.js`, `test:p6-parity-gaps` (PR #36) | All 9 primary + secondary constraints supported in JS engines (Rust `solvarium-cpm` still falls back to JS). | S | No |
| 2. CPM & Calendars | Level of Effort (`TT_LOE`) & WBS Summary (`TT_WBS`) | `engine/RULES.md` (REL-7, FEAT-1), `engine/src/features.rs` | Have | `app/src/engine/engine.js:587`, `app/src/analysis/parity/timeCpm.js` | Spans predecessors/successors and never drives; Rust `solvarium-cpm` falls back to JS. | S | No |
| 2. CPM & Calendars | Activity Types (`TT_Rsrc`), Duration Types & %-Complete Types | `xer/src/edit/activity.rs`, `engine/RULES.md` (RES-3) | Partial | `app/src/io/p6TaskFields.js`, `app/src/workspace/p6bp/generalStatus.js` | Stored, displayed, and round-tripped; `TT_Rsrc` resource-calendar scheduling and duration-type unit/rate/duration coupling equations not enforced by solver. | M | No |
| 2. CPM & Calendars | Automatic scheduling toggle (live recalc vs manual F9) | `desktop/`, `README.md` | Partial | `app/src/workspace/p6mode/actionsTools.js` (`F9`), `app/src/state/` | Day-grid CPM recalculates automatically on edit and F9 runs calc, but no explicit P6 Auto-Schedule on/off switch to defer CPM until F9. | S | Yes (D1) |
| 2. CPM & Calendars | Schedule Log per F9 run | `desktop/`, `engine/src/scheduler.rs` | Have | `app/src/workspace/windows/F10Window.jsx`, `app/src/workspace/logic/calcReport.js` | Logs calculation aborts, warnings, date deltas, constraints, and open ends after F9. | S | No |
| 2. CPM & Calendars | Pure Rust P6 CPM engine (parity-verified) | `engine/src/` (100% Rust) | Missing | `engine-rs/crates/solvarium-cpm/src/lib.rs` | Rust crate rejects any project with progress, data date, constraints, LOE, or minute calendars (`CpmError::Unsupported`), delegating to JS. | L | No |
| 3. Progress & Periods | Activity table + Status tab editing parity | `xer/src/edit/activity.rs`, `desktop/` | Have | `app/src/workspace/p6bp/Status.jsx`, `app/src/workspace/p6bp/generalStatus.js`, `app/src/views/GanttTab.jsx` | Both surfaces share activity status, actual dates, remaining duration, and % complete edits. | S | No |
| 3. Progress & Periods | Update Progress (auto-progress to new Data Date) | `xer/src/edit/progress.rs`, `automation/README.md` | Partial | `app/src/workspace/windows/F34Window.jsx`, `app/src/workspace/logic/perfApply.js` | `F34` advances period manually and snapshots version; no P6 `Update Progress` auto-estimation to Data Date for all/selected activities. | M | No |
| 3. Progress & Periods | Apply Actuals (honouring `Auto Compute Actuals` flags) | `xer/src/edit/progress.rs`, `automation/COVERAGE.md` | Partial | `F34Window.jsx`, `app/src/workspace/p6mode/menu.js` | No dedicated `Apply Actuals` engine computing actual units/costs from activity/resource/expense `Auto Compute Actuals` flags. | M | No |
| 3. Progress & Periods | Progress Spotlight & Progress Line on Gantt | `desktop/`, `README.md` | Missing | `app/src/workspace/p6mode/menu.js`, `docs/handoff/p6-toolbars.md` | Both `Progress Spotlight` (shaded window after Data Date) and jagged `Progress Line` are disabled / unbuilt. | M | No |
| 3. Progress & Periods | Activity Steps & Step Templates dictionary | `xer/src/edit/steps.rs`, `desktop/src/dictionaries/steps.rs` | Partial | `app/src/workspace/p6bp/Steps.jsx` | Activity-level Steps tab + save/apply template exist; no Enterprise Step Templates dictionary window or multi-activity `Assign > Steps`. | S | No |
| 3. Progress & Periods | Expected Finish (`Use Expected Finish Dates`) | `engine/RULES.md` (EXP-1..2, REL-10) | Partial | `app/src/io/p6Alias.js`, `app/src/analysis/parity/timeCpm.js:40-44` | `p6Alias.js` iterates up to 357 CPM rounds (4–9s per import); `timeCpm.js` does not natively recompute remaining duration or discard finish-side ties. | M | No |
| 3. Progress & Periods | Suspend & Resume dates on in-progress work | `xer/src/edit/activity.rs`, `engine/src/cpm.rs` | Partial | `app/src/workspace/p6bp/Status.jsx`, `app/src/analysis/parity/timeCpm.js:35-37` | Editable in Status tab and handled in `timeCpm.js` (unverified by `parity.js`); day-grid `engine.js` lacks a remaining-start floor. | S | No |
| 3. Progress & Periods | Financial Periods & Store Period Performance | `xer/src/edit/financial_periods.rs`, `desktop/src/enterprise/ops.rs` | Partial | `app/src/workspace/windows/F77Window.jsx`, `F34Window.jsx` | `F77` is a read-only period pivot; no editable Financial Period Calendar dictionary or `Store Period Performance` writing `TASKFIN`/`TRSRCFIN`. | M | No |
| 4. Resources & Leveling | Resources & Roles dictionaries (rates, limits, shifts, calendars) | `xer/src/edit/resources.rs`, `desktop/src/views/resource_edit.rs` | Partial | `F17`, `F51`, `F57`, `F104` | Resources, crews/skills, availability periods, and overtime exist; lacks dedicated P6 Role dictionary, per-resource shift calendars, and 5-tier effective-dated `RSRCRATE` editor. | M | Yes (D1) |
| 4. Resources & Leveling | Resource Curves dictionary (`RSRCCURVDATA`, 21-point curves) | `xer/src/edit/curves.rs`, `automation/README.md` | Partial | `app/src/workspace/logic/curves.js`, `docs/handoff/p6-mode.md:49` | 4 fixed shapes picked per activity in Inspector; `Enterprise > Resource Curves` is greyed out; no 21-point preset/custom curve dictionary per assignment. | M | No |
| 4. Resources & Leveling | Assignment editing (lag, overtime, rate source, actuals, manual units) | `xer/src/assignments.rs`, `xer/src/manual_units.rs` | Partial | `app/src/workspace/p6bp/Resources.jsx`, `RoleAssign.jsx`, `AssignColumns.jsx`, `F104` | Supports resource/role assignment and basic units/actuals; lacks assignment lag, `rate_source` (`resource/role/override`), overtime factor, and typed manual period units. | M | No |
| 4. Resources & Leveling | Expenses, Cost Accounts, Funding Sources & Currencies | `xer/src/edit/funding.rs`, `desktop/src/dictionaries/accounts.rs` | Partial | `app/src/workspace/p6bp/Expenses.jsx`, `F32`, `F58`, `F64`, `F78` | Currencies (`F64`), funding (`F64`), cost centres (`F58`), and per-activity expenses exist; lacks hierarchical P6 Cost Accounts (`ACCOUNT`) dictionary and project-wide Expenses register. | M | No |
| 4. Resources & Leveling | Resource Usage Profile (histogram + cumulative curve + limit line) | `desktop/`, `README.md` | Partial | `app/src/workspace/windows/F14Window.jsx` | Day/week/month histograms and overload strip live in separate `F14` window; not dockable as synchronized bottom pane under Gantt with cumulative S-curve overlay. | M | Yes (D1) |
| 4. Resources & Leveling | Resource & Activity Usage Spreadsheets (time-phased grid) | `xer/src/periods.rs`, `desktop/` | Partial | `app/src/workspace/p6bp/RemainingGrid.jsx`, `F14`, `F47` | `RemainingGrid` shows remaining labor units; lacks full P6 Activity/Resource Usage Spreadsheets with selectable budgeted/actual/remaining/cumulative rows and inline editing. | M | No |
| 4. Resources & Leveling | P6 Resource Leveling (priorities, limits, calendars, within-float) | `engine/RULES.md` (LVL-1..6), `engine/src/scheduler.rs` | Partial | `F18`, `F44`, `engine-rs/crates/solvarium-airl`, `solvarium-rcpsp` | Strong day-grid AIRL/RCPSP/Spider RSC levellers exist, but no P6-exact minute-level resource leveller matching P6 priorities, resource calendars, or leveled XERs. | L | Yes (D2) |
| 4. Resources & Leveling | Leveling Log (what moved, overloads, reasons) | `desktop/`, `README.md` | Have | `app/src/workspace/windows/F44Window.jsx`, `F53Window.jsx` | Reports finish/cost/peak deltas, resource dependencies, resource critical path, and reasons for delay. | S | No |
| 4. Resources & Leveling | Recalculate Assignment Costs | `xer/src/edit/progress.rs`, `automation/COVERAGE.md` | Partial | `F32`, `app/src/workspace/p6mode/menu.js` | Programme cost calculation exists in `F32`, but no dedicated P6 `Tools > Recalculate Assignment Costs` command with `active_only` / `sync_overtime`. | S | No |
| 4. Resources & Leveling | Top-Down Estimation | `xer/src/estimate.rs`, `desktop/src/estimation.rs` | Missing | `app/src/workspace/p6mode/menu.js`, `docs/handoff/p6-toolbars.md` | Explicitly disabled / not implemented. | M | No |
| 5. Baselines & Compare | Maintain Baselines (copy, convert, restore, delete, types) | `interchange/src/baseline.rs`, `automation/src/baseline_ops.rs` | Partial | `F05`, `F54`, `app/src/workspace/p6mode/menu.js` | Version snapshots and single baseline flag exist; no P6 Maintain Baselines dialog with baseline types, convert-from-project, or restore-to-project. | M | Yes (D1) |
| 5. Baselines & Compare | Assign Baselines (Project + 3 User Baselines: Primary/Secondary/Tertiary) | `automation/src/baseline_ops.rs`, `desktop/` | Missing | `app/src/workspace/p6mode/menu.js` (`project.ext.F23.baseline`) | Only one baseline slot per project; no Primary/Secondary/Tertiary user baseline assignment slots. | M | No |
| 5. Baselines & Compare | Update Baseline (selective options + field-by-field diff preview) | `interchange/src/baseline_update.rs`, `automation/src/baseline_ops.rs` | Missing | None | No Update Baseline engine to selectively add/delete/update activities, assignments, or dates in an existing baseline with preview. | L | No |
| 5. Baselines & Compare | Baseline bars on Gantt & variance columns | `desktop/`, `README.md` | Have | `app/src/views/GanttTab.jsx`, `app/src/analysis/gantt/`, `F36`, `F112` | Draws baseline bars and start/finish/duration variance columns against the assigned baseline (needs extension once 3 user baselines exist). | S | No |
| 5. Baselines & Compare | Earned Value (EVM) against chosen baseline | `xer/src/ev.rs`, `automation/COVERAGE.md` | Partial | `app/src/workspace/logic/ganttPanes.js`, `F47`, `app/src/analysis/reports/` | Computes BCWS/BCWP/ACWP/CPI/SPI; cannot switch EVM dynamically across Project vs Primary/Secondary/Tertiary baselines or per-WBS P6 EV techniques. | M | No |
| 5. Baselines & Compare | Schedule Comparison (added/deleted/changed activities, logic, fields) | `xer/src/compare.rs`, `desktop/` | Have | `app/src/workspace/windows/F36Window.jsx`, `F112Window.jsx`, `app/src/analysis/forensics/diff.js` | Full activity/logic/field diff + comparison Gantt already built in `F36` (note: P6 menu item `Tools > Schedule Comparison` is currently greyed out under M10 and should be wired to `F36`). | S | Yes (D1) |
| 6. Table, Gantt & UI | Full P6 columns, widths/titles & `.plf` layouts | `desktop/`, `README.md` | Have | `app/src/workspace/p6bp/`, `app/src/io/plf.js`, `plfLayout.js`, `ganttColFit.js` (PR #40) | 212+ fields, 31 P6 layouts, `.plf` round-trip, and fast content-based column autofit. | S | No |
| 6. Table, Gantt & UI | Group & Sort (WBS/codes/field, band totals, week/month intervals, page breaks) | `desktop/`, `README.md` | Partial | `app/src/views/GanttTab.jsx`, `app/src/workspace/p6mode/CollapseToDialog.jsx`, `test:p6bp-fix2` | WBS/field grouping, band totals, and Collapse To dialog exist; lacks date-interval grouping (week/month) and per-band page breaks. | M | No |
| 6. Table, Gantt & UI | Nested All/Any filters + relative-to-Data-Date tokens (`DD+3W`) | `desktop/`, `README.md` | Partial | `app/src/workspace/windows/F24Window.jsx`, `app/src/workspace/logic/filterBuilder.js` | Flat AND/OR + beam/topology filters + fast Filter-by-Value (PR #40); lacks nested All/Any groups and relative date keywords (`DD`, `DD+3W`, `PS`, `PF`). | M | No |
| 6. Table, Gantt & UI | Gantt bar/link drag, curtains, text attachments, sight lines, line numbers | `desktop/`, `README.md` | Partial | `app/src/views/GanttInteract.jsx`, `GanttTab.jsx`, `p6mode/menu.js` | Bar/link drag and anchored timescale zoom (PR #40) work; curtains, text attachments, sight lines, and row line numbers are missing. | M | No |
| 6. Table, Gantt & UI | Bottom pane switcher (Details, Trace Logic, Network, Usage, 2nd Gantt) | `desktop/`, `README.md` | Partial | `app/src/workspace/p6bp/`, `app/src/workspace/shell/ClassicBody.jsx` | Switches between 16-tab P6 Activity Details, `RemainingGrid`, and Classic dock; cannot host Trace Logic, Network, Usage Profiles, or 2nd Table/Gantt in the bottom dock. | M | Yes (D1) |
| 6. Table, Gantt & UI | Split window tab groups & second editable Activities view | `desktop/`, `README.md` | Partial | `U02` Dockable windows, `p6mode/menu.js` | Supports floating/docked windows and side-by-side version compare, but no P6 horizontal/vertical tab groups or second editable Activities view with independent layout. | M | Yes (D1) |
| 6. Table, Gantt & UI | Trace Logic bottom pane (interactive pred/succ mini-network) | `desktop/`, `README.md` | Partial | `F53Window.jsx`, `F55Window.jsx`, `F191Window.jsx` | Why? trace and network diagrams live in separate windows; no selection-synced Trace Logic bottom pane with critical path in red. | M | No |
| 6. Table, Gantt & UI | Activity Critical Path (backward/forward driving paths + multi-path count) | `desktop/src/critical_path.rs`, `README.md` | Missing | `app/src/workspace/p6mode/menu.js`, `docs/handoff/p6-toolbars.md` | All 6 Activity Critical Path commands (except partial Why? trace mapping) are disabled; depends on Multiple Float Paths in engine. | M | No |
| 6. Table, Gantt & UI | Check Schedule health targets with click-to-filter Gantt | `xer/src/schedule_check.rs`, `desktop/` | Partial | `F85Window.jsx`, `F111Window.jsx`, `app/src/agent/dcma.js` | DCMA-14 and custom checks work in `F85`, but cannot launch directly to one P6 check or filter the main Activity Gantt table in-place to offenders. | S | No |
| 6. Table, Gantt & UI | Global Change (If/Then/Else + dry-run report + commit) | `xer/src/edit/global_change.rs`, `desktop/src/editing/gc.rs` | Partial | `F108Window.jsx` (Formulas), `F26Window.jsx` (Bulk editing) | `F108` runs `Target = expr` formulas; lacks P6's structured If All/Any -> Then/Else rule builder with pre-commit diff report and exception log. | L | Yes (D1) |
| 6. Table, Gantt & UI | Edit > Dissolve Activity & Renumber Activity IDs | `xer/src/edit/dissolve.rs`, `desktop/src/editing/ops.rs` | Missing | `app/src/workspace/p6mode/menu.js` | Both commands explicitly disabled; no bridge-predecessors-to-successors Dissolve or bulk Activity ID renumberer with prefix/increment. | S | No |
| 6. Table, Gantt & UI | New Activity Wizard & New Resource Wizard | `automation/COVERAGE.md`, `desktop/` | Missing | `F190` (whole-project New Schedule only) | No step-by-step New Activity / New Resource wizards with project Defaults auto-numbering (`task_code_prefix/base/step`). | S | Yes (D1) |
| 6. Table, Gantt & UI | EPS hierarchy editor & multi-project side-by-side editing | `desktop/src/enterprise/`, `README.md` | Partial | `F21`, `F75`, `U13` Project tree | Displays portfolios and projects, but only one editable project is open at a time; no EPS node hierarchy editor or multi-project Activities view. | L | Yes (D1) |
| 6. Table, Gantt & UI | Print Preview, Page Setup & vector PDF export | `desktop/`, `automation/README.md` (`export-pdf`) | Have | `F47Window.jsx`, `app/src/io/pdfGantt.js`, `app/src/workspace/logic/printModel.js` | Full Page Setup (paper, margins, headers/footers, fit-to-N, legend) and vector PDF/SVG export. | S | No |
| 6. Table, Gantt & UI | Reports window, starter `.rpt` reports, Report Wizard & Batch Reports | `assets/openxer_reports/` (13 `.rpt`), `desktop/src/reports/` | Partial | `F47Window.jsx`, `F99Window.jsx` | Report designer and template packs exist; lacks P6 `.rpt` import, starter P6 report pack, Report Wizard, and P6 Batch Reports. | M | No |
| 7. AI, Skills & MCP | Built-in AI Chat with live tools, clickable IDs, edit proposals & BYO AI | `chat/src/`, `README.md` | Have | Home Chat, Dock Agent pane, `F194`, `app/src/agent/`, Jev System One | Live schedule inspection, clickable Activity IDs, previewable proposals with Apply/Undo, and BYO/local model support. | S | No |
| 7. AI, Skills & MCP | Prebuilt Markdown scheduling skills library | `assets/skills/` (32 `.md` files) | Have | `F206` Skills, `F86` PlanLab Skills, `app/src/views/skilllab/`, 142 planner templates | Rich skill manager with Auto-picking, health checks, and Markdown authoring (can add P6-specific skill pack if desired). | S | No |
| 7. AI, Skills & MCP | Interactive scheduling playbooks (`openxer_playbook`) | `assets/playbooks/` (11 `.md` files) | Partial | `F42` guided workflows, `F201` 100 workflow tutorials, `app/src/agent/knowledge/` | Strong UI workflows/tutorials, but no structured `solv.playbook.*` MCP/CLI tool returning step-by-step tool recipes for external AI agents. | S | No |
| 7. AI, Skills & MCP | Transactional `changes/1` batch edits with `--dry-run` & `meta` provenance | `automation/README.md`, `xer/src/edit/` | Partial | `server/bridge/tools.mjs` (`solv.changeset.validate`/`.preview`), `app/src/agent/agent.js` | Has changeset validate/preview, but lacks all-or-nothing file batch schema with per-op `meta` provenance, `--recalculate false`, and full P6 table coverage. | M | No |
| 7. AI, Skills & MCP | MCP server & CLI parity for P6 entity editing | `automation/` (40+ CLI cmds, ~35 MCP tools) | Partial | `server/bridge/` (48+ `solv.*` tools: `solv.mjs`, `stdio.mjs`, `http.mjs`) | Exceeds OpenXER on optimization/Monte Carlo/dashboards/generative scheduling, but lacks granular P6 CRUD tools (`set_assignment`, `calendar_day`, `add_step`, `update_progress`, `apply_actuals`, `baseline_update`, `global_change`). | M | No |
| 7. AI, Skills & MCP | One-click "Connect AI Agents" config writer | `README.md`, `openxer-cli connect` | Partial | `F173` Agents and MCP, `server/bridge/oauth.mjs` | Has OAuth/WebMCP and MCP server setup instructions, but no one-click local config writer with backup + connection test for Claude Desktop / Codex / ChatGPT. | S | No |
| 7. AI, Skills & MCP | Automated App-to-CLI/MCP coverage gate | `automation/COVERAGE.md`, `desktop/src/agent_coverage.rs` | Partial | `app/scripts/test-bridge-catalog.mjs`, `test-shell-map.mjs` | Tests bridge catalog consistency, but does not fail CI when a new P6 UI edit command lacks a CLI/MCP operation. | S | No |

---

## 3. Prioritized Phased Implementation Roadmap (Waves 1–4)

> **Permanent `F<n>` Screen Registry Rule:** The current highest screen number in `app/src/workspace/catalog.js` is **`F208`** (198 registered screens; guarded by `npm run test:registry` -> `tools/registry-check.mjs`). Any new dedicated window below takes the next free permanent number starting at **`F209`**, never reuses an existing number, and must include floating-window, favourite-star, and `r=<number>` URL support per Solvarium's workspace rules.

### Wave 1 — Pure Rust P6 CPM, Calendar & Lossless XER Parity (`engine-rs/` first)
**Goal:** Eliminate the JS fallback for real P6 schedules and close the highest-severity scheduling correctness gaps.

- **Rust (`engine-rs/`):**
  1. **Minute-level P6 calendar engine (`solvarium-core` / new `solvarium-p6-cpm` crate):** Port `WorkCalendar` to Rust with full `CAL-1..10` parity including **overnight shifts** spanning midnight, dated exceptions, and O(1) week-pattern cumulative work math.
  2. **Full P6 CPM solver in Rust (`solvarium-cpm` / `solvarium-p6-cpm`):** Support progress (`TK_Active`/`TK_Complete`), data date, all 9 primary + secondary constraints, `Must Finish By`, `TT_LOE`/`TT_WBS`, **`Actual Dates`** out-of-sequence mode (`REL-8..9`), native **Expected Finish** (`EXP-1..2`, `REL-10` — removing the 357-round `p6Alias.js` loop), **Suspend/Resume**, per-link **driving flag & relationship free float**, and **Multiple Float Paths** (`FEAT-2`).
  3. **WASM & `engineApi` door (`solvarium-wasm`):** Expose the Rust minute-level P6 CPM + float-path API behind `app/src/engine/engineApi.js` with `?engine=js` fallback.
  4. **Lossless XER parser/writer crate (optional in Wave 1 or early Wave 2 per D2):** Pure Rust XER table store preserving all unknown tables/columns/rows verbatim on round-trip.
- **JS/TS UI (minimal wiring):**
  - Wire `F110` Calculation Options to honour `Actual Dates`, `Use Expected Finish Dates`, and `Multiple Float Paths`.
  - Wire `p6mode` `Tools > Schedule Comparison` directly to existing `F36` (quick win).
- **New `F<n>` screens:** None.
- **Verification Gates:**
  - `cargo fmt --check`, `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release` in `engine-rs/`
  - `npm run test:engine-rs`, `npm run test:engine-wasm`, `npm run test:cpm-props`, `npm run test:engine`, `npm run test:p6-parity-gaps`, `npm run test:p6-golden` (when `AIRL_P6_DIR` is present), `npm run test:xer-roundtrip-real`, `npm run test:rules`, `npm run typecheck`.

### Wave 2 — Baselines, Progress Automation & P6 Resource Leveling
**Goal:** Close the core project-controls execution loop (weekly updates, multi-baseline EVM, P6 leveling).

- **Rust (`engine-rs/`):**
  1. **Baseline Update & Diff core (`solvarium-p6-cpm` or `solvarium-core`):** Pure Rust/JS contract for Maintain/Assign Baselines (Project + Primary/Secondary/Tertiary User Baselines), selective **Update Baseline** with field-by-field preview, and multi-baseline EVM (`BCWS/BCWP/ACWP` with per-WBS EV techniques).
  2. **Progress automation core:** Pure functions for **Update Progress** (auto-advance to Data Date), **Apply Actuals** (`Auto Compute Actuals` flags), **Store Period Performance** (`TASKFIN`/`TRSRCFIN`), and **Recalculate Assignment Costs**.
  3. **P6-exact minute-level Resource Leveling (per D2):** Extend `solvarium-p6-cpm` / `solvarium-airl` with P6 leveling mode (priorities, resource calendars, within-float, `TT_Rsrc` scheduling) + 21-point `RSRCCURVDATA` spreading.
- **JS/TS UI:**
  - **New screen `F209` — Baselines Manager (Maintain, Assign & Update Baselines):** Project + 3 User Baseline slots, Update Baseline options & diff preview, multi-baseline Gantt bars & variance columns.
  - Extend `F34` (Performance Input) with **Update Progress** and **Apply Actuals** tabs/dialogs, and `F77` with editable **Financial Period Calendars** + **Store Period Performance**.
  - Add **Progress Spotlight** shading and **Progress Line** overlay to `GanttTab.jsx` + wire `p6mode` & `p6Toolbars`.
  - Add **Resource Curves (`RSRCCURVDATA`)** editor (sub-tab in `F17` or new `F210`) and assignment lag / rate-source / overtime fields in `p6bp/Resources.jsx`.
- **New `F<n>` screens:** `F209` (Baselines Manager); optionally `F210` (Resource Curves & Financial Periods dictionary, or house inside `F17`/`F77`).
- **Verification Gates:**
  - Wave 1 Rust gates + `npm run test:baselines`, `npm run test:progress-rules`, `npm run test:curves`, `npm run test:p6bp`, `npm run test:p6mode`, `npm run test:design-tokens`, `npm run test:registry`, `npm run test:rules`, `npm run typecheck`, `npm run build` + Playwright E2E verifying baseline assignment, Update Baseline preview, and Progress Spotlight rendering (`0` pageerrors).

### Wave 3 — P6 Table, Gantt, Logic, Global Change & Reporting UI
**Goal:** Bring day-to-day P6 scheduler ergonomics to parity with OpenXER's desktop UI.

- **Pure Core (JS/TS or Rust):**
  1. **Global Change rule engine:** Structured If (All/Any) -> Then / Else evaluator with dry-run diff table and exception log.
  2. **Dissolve Activity & Renumber Activity IDs:** Pure graph-bridging `dissolveActivity(project, id, { retainLag })` and `renumberActivityIds(project, ids, plan)`.
  3. **Nested All/Any Filter AST + Relative Date Tokens:** Upgrade `app/src/workspace/logic/filterBuilder.js` to support nested groups and `DD`, `DD±nD/W/M`, `PS`, `PF` tokens.
  4. **S-Curve & Earned Hours XLSX generators:** Pure workbook builders in `app/src/io/` for one-click P6 S-Curve and Cumulative Earned Hours exports.
- **JS/TS UI:**
  - **New screen `F211` — Global Change** (or tab inside `F108` per D1): rule list, If/Then/Else editor, dry-run report, Commit/Cancel.
  - **Bottom Pane Switcher upgrades (`p6bp/`):** Add synchronized **Trace Logic**, **Resource/Activity Usage Profile** (with cumulative curve), and **Usage Spreadsheet** (with manual period-unit editing) as selectable bottom panes alongside Activity Details.
  - **Activity Critical Path & Check Schedule filter-in-place:** Wire all 6 Activity Critical Path commands (using Wave 1 Multiple Float Paths) and add "Filter Activity Gantt to offenders" in `F85` + `p6Toolbars`.
  - **Gantt & Table polish:** Weekly/monthly Group & Sort intervals, band page breaks, Gantt curtains, text attachments, sight lines, line numbers, Auto-Schedule toggle, and `Edit > Dissolve` / `Renumber Activity IDs`.
  - **Reports:** Starter P6 scheduling report pack (lookahead, open ends, critical/near-critical, baseline variance, resource usage by week) + `.rpt` importer in `F47`.
- **New `F<n>` screens:** `F211` (Global Change, if standalone per D1).
- **Verification Gates:**
  - `npm run test:design-tokens`, `npm run test:registry`, `npm run test:rules`, `npm run typecheck`, `npm run test:p6mode`, `npm run test:p6-toolbars`, `npm run test:p6bp`, `npm run test:gantt-parity`, `npm run test:fast`, `npm run build` + Playwright E2E verifying Trace Logic bottom pane, Global Change dry-run/commit, nested `DD+3W` filter, and Check Schedule filter-in-place (`0` pageerrors, `0` horizontal overflow).

### Wave 4 — AI Agent P6 CRUD Parity, Transactional Batches, Playbooks & Shared Dictionaries
**Goal:** Match OpenXER's "every app edit is an atomic CLI/MCP operation" guarantee and close enterprise multi-project gaps.

- **Pure Core & Server Bridge (`server/bridge/`):**
  1. **Transactional `solv.changes.apply` (`solvarium-changes/1`):** All-or-nothing batch operation schema with `--dry-run` field-level diff, per-operation `meta` provenance, and `--recalculate false` raw-write mode.
  2. **Granular P6 CRUD `solv.*` MCP/CLI tools:** Add `solv.activity.set/add/delete/dissolve`, `solv.assignment.set/add/remove`, `solv.calendar.day/weekday`, `solv.step.add/set/delete`, `solv.progress.update/applyactuals`, `solv.baseline.list/assign/update`, `solv.globalchange.run`, `solv.export.scurve/earnedhours`.
  3. **Structured Playbooks (`solv.playbook.list/get`) & P6 Skill Pack:** Expose step-by-step tool-calling playbooks to external MCP agents and optionally import/adapt P6-focused workflow skills into `F206`.
  4. **One-click MCP client configurator & CI coverage gate:** Add config writer (backup + test) for Claude Desktop / Claude Code / Codex in `F173` / `solv.mjs`, and add a CI check ensuring every new P6 edit action maps to a `solv.*` operation.
  5. **Enterprise Shared Dictionaries & Multi-Project EPS (optional / per D1 & D4):** Cross-project shared calendars/resources/codes/UDFs and multi-project side-by-side Activities view.
- **New `F<n>` screens:** None (extends `F173`, `F206`, `F21`/`F75`).
- **Verification Gates:**
  - `npm run test:bridge`, `npm run test:bridge-enterprise`, `npm run test:bridge-catalog`, `npm run test:mcp`, `npm run test:mcp-confirm`, `npm run test:solvarium-mcp-pkg`, `npm run test:licences`, `npm run test:fast`, `npm run typecheck`.

---

## 4. Concrete Open Design Decisions for Enrico

| ID | Question | Options | Recommendation |
|---|---|---|---|
| **D1** | **Strict P6 UX vs Solvarium-native UX** for missing dialogs/panes (Global Change, Baselines, Trace Logic, Usage Profiles, Resource Curves, New Activity Wizard, EPS) | **A)** Strict P6 clones (separate `F209`–`F211` dialogs & docked bottom panes matching P6/OpenXER 1:1).<br>**B)** Solvarium-native integration (e.g. Global Change as a tab in `F108`, Resource Curves inside `F17`, keep `F14`/`F53` as windows) with P6 menu items routing to them. | **Hybrid:** Add dedicated `F209` Baselines Manager & docked **Trace Logic / Usage** bottom panes (schedulers rely on these constantly beside the Gantt), keep Global Change as a tab inside `F108` (or `F211` if P6 parity is primary), wire `Tools > Schedule Comparison` to existing `F36`, and skip New Activity/Resource wizards unless requested. |
| **D2** | **Engine scope for Wave 1–2: P6-exact minute-level leveling & lossless Rust XER crate** | **A)** Build full P6 minute-level CPM + P6 resource leveling + lossless Rust XER store in `engine-rs/` (matches OpenXER's 100% corpus parity).<br>**B)** Port only minute-level P6 CPM + float paths + Actual Dates + overnight shifts to Rust, keeping AIRL/RCPSP for leveling and JS `writeBackXER` for XER. | **Option B first (Wave 1), then P6 leveling (Wave 2)** — Solvarium's AIRL/RCPSP optimizer is already a differentiator; get minute-level P6 CPM + float paths into Rust first, then add a P6-compatible leveling mode on top. |
| **D3** | **Wave ordering & priority vs Solvarium's current roadmap** | **A)** Execute Waves 1 -> 2 -> 3 -> 4 sequentially.<br>**B)** Fast-track high-visibility UI/control wins first (Wave 2 Baselines + Wave 3 Trace Logic / Nested `DD+3W` Filters / Dissolve / Check Schedule filter) while Wave 1 Rust CPM runs in parallel. | **Option B (parallel tracks):** One Rust track (Wave 1 engine) + one UI track (Baselines `F209`, Trace Logic bottom pane, `DD+3W` filters, Dissolve/Renumber, `F36` menu wire). |
| **D4** | **Clean-room reimplementation vs porting OpenXER MIT/Apache-2.0 code/assets** | **A)** 100% clean-room reimplementation in Solvarium's architecture (per `AGENTS.md`: copy behavior, not source).<br>**B)** Clean-room for Rust engine/UI, but optionally adapt OpenXER's MIT/Apache-2.0 Markdown skills (`assets/skills/`) or playbooks (`assets/playbooks/`) with attribution in `app/THIRD-PARTY-NOTICES.md`. | **Option A for all Rust/JS code** (keeps Solvarium's architecture, lints, and `engine-rs` invariants clean); **Option B optional** only if Enrico wants OpenXER's 32 Markdown scheduling skills/playbooks adapted with proper MIT/Apache-2.0 notice. |
| **D5** | **Multi-project shared dictionaries & simultaneous multi-project editing** | **A)** Defer to post-Wave 4 (Solvarium's per-project versioned store + `F75` Portfolio is sufficient for current users).<br>**B)** Prioritize shared enterprise dictionaries (schema 3 equivalent) in Wave 4. | **Option A (defer)** unless enterprise multi-project XER editing is a launch-partner requirement; it touches core storage (`app/src/projects/store.js` & server DB). |

---

## 5. License & Attribution Check

- **OpenXER License:** Dual-licensed under **`MIT OR Apache-2.0`** (`Cargo.toml`, `LICENSE-MIT` — `Copyright (c) 2026 The OpenXER Contributors`, `LICENSE-APACHE`).
- **Solvarium License:** Proprietary / `UNLICENSED` (`engine-rs/Cargo.toml` `license = "UNLICENSED"`; `app/package.json` private/unlicensed).
- **Compatibility Verdict:** **Fully compatible.** Both MIT and Apache-2.0 are permissive licenses that permit commercial/proprietary use, modification, and distribution without copyleft obligations.
- **Compliance with `npm run test:licences` & `app/THIRD-PARTY-NOTICES.md`:**
  - `app/scripts/licence-list.mjs` (`test:licences`) classifies `MIT`, `Apache-2.0`, and `MIT OR Apache-2.0` as `ok` (only `AGPL` and `UNKNOWN` fail the gate) and auto-lists all `vendor/` folders and `NOTICE*`/`LICENSE*` files in `app/THIRD-PARTY-NOTICES.md`.
  - **If clean-room reimplemented (recommended for code):** No OpenXER license/copyright notice is legally required; reference OpenXER's public `engine/RULES.md` behavior specs only in internal docs.
  - **If any OpenXER files (e.g. Markdown skills/playbooks or Rust code) are copied/adapted:** Choose MIT (simplest) or Apache-2.0, place the preserved `LICENSE-MIT` + attribution in a `NOTICE-openxer.md` (or `app/vendor/openxer/LICENSE`), and run `npm run test:licences` so `app/THIRD-PARTY-NOTICES.md` records it cleanly. Note that `licence-list.mjs` only scans JS production deps and `app/` notice files, so any Rust-side attribution must also be documented in a repo-root `NOTICE` file.
