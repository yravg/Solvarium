# Plan: Solvarium P6 Mode — OpenXER Parity (Waves 1–4)

- **Status:** Implemented across Waves 1–4 (PRs `#46`–`#52` merged to `main`; 58 `done`, 8 `partial`, 2 `deferred` per Decision D5, 0 `missing`)
- **Date:** 2026-12-16
- **Owner:** Enrico
- **Audit Source:** [openxer-p6-gap-audit.md](../handoff/openxer-p6-gap-audit.md) (68 audited capabilities: 58 Done, 8 Partial, 2 Deferred, 0 Missing after PRs `#46`–`#52`)
- **PRD / Spec:** [openxer-p6-parity.prd.md](../requirements/openxer-p6-parity.prd.md) (`PXO-01`..`PXO-68`)
- **Roadmap:** [openxer-p6-parity.md](../roadmap/openxer-p6-parity.md)
- **Design Canvas:** [docs/design/p6-openxer-canvas/project/Main.dc.html](../design/p6-openxer-canvas/project/Main.dc.html) (10 feature boards + Cover + Index)

---

## 1. Strategic Objective & UX Architecture Rule

Bring Solvarium's **P6 Mode** to full functional and ergonomic parity with **OpenXER v0.1.2** (and Primavera P6 desktop behavior) across all 7 scheduling domains — while preserving Solvarium's existing differentiators (AIRL/RCPSP optimization, Monte Carlo risk, PlanLab, Home Chat, Spider/Simple modes).

### Hybrid + All P6 Clones UX Rule
1. **Never remove or rename existing Solvarium controls.** All existing screens (`F110`, `F34`, `F77`, `F14`, `F24`, `F36`, `F47`, `F53`, `F85`, `F108`, `F173`, `P6BP`) retain every existing control and URL route.
2. **Dedicated permanent `F<n>` screens for first-class P6 workflows** (registered in `app/src/workspace/catalog.js` and `app/scripts/fid-lock.json`, never reusing or renumbering existing IDs, with floating window, favourite star, and `r=<number>` URL support):
   - **`F209` — Baselines Manager** (Maintain Baselines, Assign Project + 3 User Baselines, Update Baseline with field-by-field diff preview, multi-baseline EVM selector).
   - **`F210` — Resource Curves & Financial Periods** (21-point `RSRCCURVDATA` curve editor, Financial Period Calendars dictionary, Store Period Performance `TASKFIN`/`TRSRCFIN`, assignment lag / rate-source / overtime rules).
   - **`F211` — Global Change** (structured If All/Any -> Then/Else rule builder, dry-run diff table, exception log, Commit/Cancel — reachable from P6 `Tools > Global Change` and cross-linked from `F108` Formulas).
3. **Synchronized P6 Docked Bottom Panes (`P6BP`):** Extend the Activity Gantt bottom dock switcher to host **Activity Details (16 tabs)**, **Trace Logic** (selection-synced predecessor/successor mini-network), **Resource Usage Profile** (histogram + cumulative S-curve + limit line), and **Activity / Resource Usage Spreadsheets** (budgeted/actual/remaining/cumulative + inline manual period units), while keeping standalone `F14`/`F53`/`F55` windows intact.
4. **Menu & Toolbar Parity:** Wire every P6 menu leaf (`app/src/workspace/p6mode/menu.js`) and toolbar button (`app/src/workspace/logic/p6Toolbars.js`) to the live Solvarium screen or command (including quick win `Tools > Schedule Comparison` -> `F36`).
5. **Clean-Room Rust-First Core:** All scheduling math (`CAL-1..10`, CPM, Actual Dates, Expected Finish, Multiple Float Paths, Suspend/Resume, P6 leveling) is clean-room implemented in `engine-rs/` (following OpenXER's public `engine/RULES.md` behavior specs, zero copied source) and exposed via `solvarium-wasm` + `engineApi.js` with `?engine=js` fallback.

---

## 2. Permanent Screen & Board Allocation

| Screen ID | Title | Type | Canvas Board | Wave | Primary PRD IDs |
|---|---|---|---|---|---|
| `F110` | Schedule Options & Rust P6 CPM | Extended | `P6-01-cpm-options.dc.html` | Wave 1 | `PXO-10`..`PXO-22` |
| `F209` | Baselines Manager (Maintain, Assign & Update) | **New** | `P6-02-baselines-f209.dc.html` | Wave 2 | `PXO-41`..`PXO-46` |
| `F34` + Gantt | Progress Automation, Spotlight & Progress Line | Extended | `P6-03-progress-spotlight.dc.html` | Wave 2 | `PXO-23`..`PXO-30` |
| `F210` (+ `F77`) | Resource Curves (`RSRCCURVDATA`) & Financial Periods | **New** | `P6-04-curves-periods-f210.dc.html` | Wave 2 | `PXO-31`..`PXO-40` |
| `F211` (+ `F108`) | Global Change (If/Then/Else + Dry-Run Diff) | **New** | `P6-05-global-change-f211.dc.html` | Wave 3 | `PXO-56` |
| `P6BP` | Docked Bottom Pane Switcher (Details, Trace Logic, Usage) | Extended | `P6-06-docked-bottom-panes.dc.html` | Wave 3 | `PXO-35`, `PXO-36`, `PXO-51`..`PXO-53` |
| `F24` + Gantt | Nested All/Any Filters (`DD+3W`), Grouping & Gantt Overlays | Extended | `P6-07-filters-grouping-gantt.dc.html` | Wave 3 | `PXO-47`..`PXO-50` |
| `F85` + P6 Menus | Activity Critical Path, Check Schedule Filter, Dissolve & Wizards | Extended | `P6-08-logic-health-edits.dc.html` | Wave 3 | `PXO-46`, `PXO-54`, `PXO-55`, `PXO-57`..`PXO-59` |
| `F47` | P6 Reports Pack, `.rpt` Importer, Batch Reports & S-Curve XLSX | Extended | `P6-09-reports-scurve.dc.html` | Wave 3 | `PXO-07`, `PXO-60`, `PXO-61` |
| `F173` (+ `server/bridge`) | Transactional `solvarium-changes/1`, P6 CRUD MCP/CLI & Playbooks | Extended | `P6-10-agent-p6-crud.dc.html` | Wave 4 | `PXO-01`..`PXO-09`, `PXO-62`..`PXO-68` |

---

## 3. Four-Wave Implementation Plan

### Wave 1 — Pure Rust P6 Minute-Level CPM, Calendar Engine & `F110` Options
- **Goal:** Remove the JS fallback for real P6 schedules and reach 100% behavioral parity on P6 CPM rules.
- **Engine (`engine-rs/crates/solvarium-p6-cpm`, `solvarium-wasm`):**
  - Minute-level `WorkCalendar` (`CAL-1..10`) including **overnight shifts** spanning midnight, dated exceptions, and O(1) week-pattern cumulative work math.
  - Full P6 CPM forward/backward pass: progress (`TK_Active`, `TK_Complete`), Data Date, all 9 primary + secondary constraints, `Must Finish By`, `TT_LOE`/`TT_WBS`, **Actual Dates** out-of-sequence mode (`REL-8..9`), native **Expected Finish** (`EXP-1..2`, `REL-10` — retiring the 357-round `p6Alias.js` loop), **Suspend/Resume**, per-link driving flag & relationship free float, and **Multiple Float Paths** (`FEAT-2`, TF/FF, target activity or project finish, configurable path count).
  - Expose through `solvarium-wasm` and `app/src/engine/engineApi.js` with `?engine=js` fallback.
- **UI & Wiring:**
  - `F110Window.jsx`: add `Actual Dates` OOS radio, `Use Expected Finish Dates` checkbox, `Calculate Multiple Float Paths` (TF/FF, target activity, count), and `Auto-Schedule on Edit` toggle.
  - Wire P6 menu `Tools > Schedule Comparison` directly to existing `F36`.
- **Dependencies:** None (foundational wave).
- **Verification Gates:**
  - `cargo fmt --check`, `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release` in `engine-rs/`
  - `npm run test:engine-rs`, `npm run test:engine-wasm`, `npm run test:cpm-props`, `npm run test:engine`, `npm run test:p6-parity-gaps`, `npm run test:p6-golden` (when `AIRL_P6_DIR` is set), `npm run test:rules`, `npm run typecheck`.

### Wave 2 — Baselines (`F209`), Progress Suite (`F34` + Gantt), Curves & Financial Periods (`F210`)
- **Goal:** Deliver the complete weekly project-controls execution loop (update, progress spotlight, store period performance, multi-baseline EVM, P6 curves & leveling).
- **Engine & Core (`engine-rs/` + `app/src/analysis/`):**
  - Multi-baseline store (`Project` + `Primary`, `Secondary`, `Tertiary` User Baselines), `Maintain Baselines` (copy/convert/restore/delete/types), selective `Update Baseline` with field-by-field diff preview, and dynamic multi-baseline EVM (`BCWS`/`BCWP`/`ACWP`/`CPI`/`SPI` + per-WBS EV techniques).
  - Progress automation: `Update Progress` (auto-advance all/selected activities to Data Date), `Apply Actuals` (honouring `Auto Compute Actuals` flags), `Recalculate Assignment Costs` (`active_only` / `sync_overtime`), and `Store Period Performance` (`TASKFIN`/`TRSRCFIN`).
  - 21-point `RSRCCURVDATA` curve spreading, assignment lag / `rate_source` (`resource`/`role`/`override`) / overtime factor, and P6-exact minute-level leveling mode (priorities, resource calendars, within-float, `TT_Rsrc`).
- **UI & Screens:**
  - Register `F209` (Baselines Manager) and `F210` (Resource Curves & Financial Periods) in `catalog.js` and `fid-lock.json`.
  - Extend `F34Window.jsx` with `Update Progress` and `Apply Actuals` flows; extend `GanttTab.jsx` with `Progress Spotlight` shading and jagged `Progress Line` overlay.
  - Extend `F77Window.jsx` and `p6bp/Resources.jsx` with Financial Period Calendar editing and assignment lag/rate-source/overtime columns.
- **Dependencies:** Wave 1 CPM & calendar engine (for accurate Data Date / remaining duration math).
- **Verification Gates:**
  - Wave 1 Rust gates + `npm run test:baselines`, `npm run test:progress-rules`, `npm run test:curves`, `npm run test:p6bp`, `npm run test:p6mode`, `npm run test:design-tokens`, `npm run test:registry`, `npm run test:rules`, `npm run typecheck`, `npm run build` + Playwright E2E (`0` pageerrors, `0` horizontal overflow).

### Wave 3 — P6 Table, Gantt, Docked Bottom Panes, Global Change (`F211`), Logic & Reports
- **Goal:** Close every day-to-day P6 scheduler UI/ergonomics gap.
- **Pure Core:**
  - Global Change rule evaluator (`If All/Any -> Then / Else`, dry-run diff report, exception log).
  - Pure graph edits: `dissolveActivity(project, id, { retainLag })` and `renumberActivityIds(project, ids, plan)`.
  - Upgraded `filterBuilder.js`: nested All/Any groups + relative-to-Data-Date tokens (`DD`, `DD+3W`, `DD-2W`, `PS`, `PF`).
  - S-Curve & Cumulative Earned Hours XLSX workbook generators (`app/src/io/`).
- **UI & Screens:**
  - Register `F211` (Global Change) in `catalog.js` and `fid-lock.json`, cross-linked from `F108` and P6 `Tools > Global Change`.
  - `P6BP` Docked Bottom Pane switcher: Activity Details (16 tabs) | Trace Logic (interactive pred/succ mini-network with red critical path) | Resource Usage Profile (histogram + cumulative S-curve + limit line) | Activity & Resource Usage Spreadsheets (inline manual period-unit editing).
  - `F24` nested filter builder + `DD+3W` tokens; Gantt weekly/monthly Group & Sort intervals, band page breaks, curtains, text attachments, sight lines, row line numbers.
  - `F85` Check Schedule click-to-filter Gantt in place; Activity Critical Path 6 commands (powered by Wave 1 Multiple Float Paths); `Edit > Dissolve`, `Renumber Activity IDs`, New Activity & New Resource Wizards; `F47` Starter P6 Reports Pack, `.rpt` importer, and Batch Reports.
- **Dependencies:** Wave 1 (Multiple Float Paths for Activity Critical Path) and Wave 2 (curves/periods for Usage Spreadsheets).
- **Verification Gates:**
  - `npm run test:design-tokens`, `npm run test:registry`, `npm run test:rules`, `npm run typecheck`, `npm run test:p6mode`, `npm run test:p6-toolbars`, `npm run test:p6bp`, `npm run test:gantt-parity`, `npm run test:fast`, `npm run build` + Playwright E2E across `F211`, `P6BP`, `F24`, `F85`, `F47` (`0` pageerrors, `0` horizontal overflow).

### Wave 4 — AI Agent P6 CRUD Parity, Transactional Batches, Lossless XER & Playbooks
- **Goal:** Match OpenXER's "every UI edit has an atomic CLI/MCP operation" guarantee and close enterprise interchange gaps.
- **Server Bridge & Interchange (`server/bridge/`, `engine-rs/`):**
  - Transactional `solv.changes.apply` (`solvarium-changes/1` batch schema): all-or-nothing apply, `--dry-run` field-level diff, per-operation `meta` provenance, `--recalculate false` raw-write mode.
  - Granular P6 CRUD `solv.*` MCP/CLI tools: `solv.activity.set/add/delete/dissolve`, `solv.assignment.set/add/remove`, `solv.calendar.day/weekday`, `solv.step.add/set/delete`, `solv.progress.update/applyactuals`, `solv.baseline.list/assign/update`, `solv.globalchange.run`, `solv.export.scurve/earnedhours`.
  - Structured Playbooks (`solv.playbook.list/get`) returning step-by-step tool recipes for external AI agents, plus P6 scheduling skill pack in `F206`.
  - One-click "Connect AI Agents" local config writer (with backup + connection test) for Claude Desktop, Claude Code, Codex, and ChatGPT inside `F173` / `solv.mjs`.
  - Automated App-to-CLI/MCP coverage gate failing CI when a P6 UI edit lacks a matching `solv.*` tool.
  - Lossless Rust XER store + Replace/Merge import modes + `Undo Last Import` + optional Enterprise Shared Dictionaries (per Decision D5).
- **Dependencies:** Waves 1–3 domain operations (so MCP/CLI tools call the same pure core).
- **Verification Gates:**
  - `npm run test:bridge`, `npm run test:bridge-enterprise`, `npm run test:bridge-catalog`, `npm run test:mcp`, `npm run test:mcp-confirm`, `npm run test:solvarium-mcp-pkg`, `npm run test:licences`, `npm run test:fast`, `npm run typecheck`.

---

## 4. Spekin Stage & Gate Checklist

| Stage | Artifact | Gate |
|---|---|---|
| **Stage 1: Planning** (`?stage=planning`) | `docs/plans/openxer-p6-parity.plan.md`, `docs/roadmap/openxer-p6-parity.md`, `docs/handoff/openxer-p6-gap-audit.md` | Committed & reviewed on `main` |
| **Stage 2: Spec** (`?stage=spec`) | `docs/requirements/openxer-p6-parity.prd.md` (`PXO-01`..`PXO-68`) | `prd_status.mjs` parses 68 rows; `npm run test:prd-record` green |
| **Stage 3: Design** (`?stage=design`) | `docs/design/p6-openxer-canvas/project/*.dc.html` + `canvas.json` + `canvas-states.json` | Tastestack slop-scan 0 errors, contrast >= 4.5:1, `lint_boards.mjs` 0 fails, `render_boards.mjs` 0 errors/0 overflow |
| **Stage 4+: Build** (`/canvas-to-app`) | Waves 1–4 implementation PRs | Per-wave Rust + JS + Playwright State Gate (<= 1% pixel diff, 0 pageerrors) |
