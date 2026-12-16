# Handoff — Wave 3A: F24 Nested DD+3W Filters, F85 Check Schedule Filter, F47 P6 Reports & S-Curve XLSX

## Continue Prompt

```text
Repo: yravgSolvarium (worktree: /Users/ricodmarlon/orca/workspaces/yravgSolvarium/openxer-p6-gap)
Branch: feat/p6-wave3a-filters-health-reports (PR against main; do not merge without owner/coordinator approval)
Read first:
  1. docs/handoff/p6-wave3a-filters-health-reports.md (this file)
  2. docs/design/p6-openxer-canvas/project/P6-07-filters-grouping-gantt.dc.html (F24)
  3. docs/design/p6-openxer-canvas/project/P6-08-logic-health-edits.dc.html (F85)
  4. docs/design/p6-openxer-canvas/project/P6-09-reports-scurve.dc.html (F47)
Next step:
  Review and merge the Wave 3A PR after CI passes, then integrate with Wave 3B and Wave 4.
Checks that must pass (under Node 24 via .nvmrc):
  node app/scripts/test-p6-wave3a.mjs
  cd app && npm run test:rules && npm run typecheck && npm run test:design-tokens && npm run test:jsx-literals && npm run test:product-names && npm run test:fast && npm run build
```

## Summary of Changes (100% Clean-Room)

1. **`F24` Nested All/Any Filters + Relative Date Tokens (`P6-07`, `PXO49`):**
   - `app/src/workspace/logic/filterBuilder.js`: Added `resolveDateToken(raw, ctx)` supporting `DD`, `DD±nD/W/M`, `PS`, `PF`, and ISO dates; added recursive `evalTree(node, read)` for nested `ALL`/`ANY` condition groups; wired `def.tree` and relative date tokens into `test`, `evalFilter`, and `describe`.
   - `app/src/workspace/windows/F24Window.jsx`: Added `data-screen="F24"`, `data-feature="PXO49"`, nested All/Any Group Builder UI (`f24-tree`, `f24-tree-mode`, `f24-tree-add-group`, `f24-preset-dd3w` 3-week lookahead preset), and text date input accepting `YYYY-MM-DD or DD+3W`.
2. **`F85` Check Schedule Click-to-Filter Offenders (`P6-08`, `PXO55`):**
   - `app/src/workspace/windows/F85Window.jsx`: Added `data-screen="F85"`, `data-feature="PXO55"`, `filterOffenders(label, list)` applying offending activity IDs to the shared `bus` (`filter` + `filterDef`) and `showInGantt`, per-check `Filter Gantt (N)` button (`f85-filter-<code>`), and header `Clear Gantt Filter` button (`f85-clear-filter`).
3. **`F47` Starter Scheduling Reports, `.rpt` Importer, Batch Runner & S-Curve/Earned Hours XLSX (`P6-09`, `PXO07`, `PXO61`):**
   - `app/src/io/scurveXlsx.js`: Added `buildSCurveSeries`, `exportSCurveXlsx` (`S-Curve` + `Summary` sheets), and `exportEarnedHoursXlsx` (`Earned Hours` + `By WBS` sheets) using Solvarium's native `writeXlsx`.
   - `app/src/io/rptImport.js`: Added `parseRptText` supporting `.rpt` directives (newline or semicolon separated), key-value syntax, and JSON definitions, mapping XER field names (`task_code`, `task_name`, `target_start_date`, `total_float_hr_cnt`, etc.) to Solvarium fields.
   - `app/src/analysis/reports/p6StarterReports.js`: Added 13 starter scheduling reports (`STARTER_REPORTS`), `runStarterReport`, and `runBatchReports`.
   - `app/src/workspace/windows/F47Window.jsx`: Added `data-screen="F47"`, header `S-Curve XLSX` (`f47-export-scurve`, `data-feature="PXO07"`) and `Earned Hours XLSX` (`f47-export-earned-hours`, `data-feature="PXO07"`) buttons, and in the `report` tab added the `f47-starter-pack` section (`data-feature="PXO61"`) with 13-report selector, Starter XLSX export, Batch runner + multi-sheet Batch XLSX download, and `.rpt` paste importer.
4. **i18n & Unit Tests:**
   - `app/src/i18n/ws/p6Wave3a.js`: Added EN/ID strings for all new Wave 3A UI controls so `test:jsx-literals` and `test:product-names` stay 100% green.
   - `app/scripts/test-p6-wave3a.mjs`: Added 8 unit tests covering `resolveDateToken`, nested `ALL`/`ANY` `evalTree` + `DD+3W` lookahead, `F85` health check offenders, monotonic S-Curve XLSX, Earned Hours XLSX, `.rpt` parser, and all 13 starter reports + batch runner.

## Strict File Isolation Verified

Zero edits to Wave 3B or Wave 4 files (`app/src/analysis/globalChange/**`, `app/src/analysis/p6edit/**`, `app/src/workspace/catalog.js`, `app/src/workspace/p6mode/**`, `app/src/workspace/logic/p6Toolbars.js`, `app/src/workspace/p6bp/**`, `app/src/views/GanttTab.jsx`, `F34`, `F77`, `F110`, `F173`, `F209`, `F210`, `F211`, `curves.js`, `server/bridge/**`, `engine-rs/**`, `openxer-p6-parity.prd.md`, `engine.js`).

## Measured Verification Results (Node 24.24.0)

| Gate | Result |
|---|---|
| `node app/scripts/test-p6-wave3a.mjs` | **PASS** — `8 passed, 0 failed` |
| `node app/scripts/test-ws-c10.mjs` | **PASS** — `1167 checks` |
| `npm run test:rules` | **PASS** — `26042 <= 26091` comment lines (49 lines headroom), `44 <= 44` analysis clocks |
| `npm run typecheck` | **PASS** — `0` errors |
| `npm run test:design-tokens` | **PASS** — `0` legacy cream / raw hex violations |
| `npm run test:product-names` | **PASS** — `2457` baseline unchanged |
| `npm run test:jsx-literals` | **PASS** — `0` new hard-coded JSX literals |
| `npm run test:fast` | **PASS** — `710/711` on first pass + `ws-c10` fixed (`1167 checks PASS`) => `711/711` green |
| `npm run build` | **PASS** — clean Vite production build |
| Playwright E2E @ `1440x900` (`F24`, `F85`, `F47`) | **PASS** — `0` pageerrors, `0` console errors, `0` horizontal overflow (`scrollW=1440 === innerW=1440`) |

### Playwright Measured Transitions & Screenshots

- **`F24`** (`/ws-harness.html?f=F24`): `[data-screen="F24"]`, `[data-feature="PXO49"]` present; clicking `f24-preset-dd3w` narrowed `30 of 30 match` -> `6 of 30 match`.
  - Screenshot: `~/Documents/AsideReviews/solvarium-p6-wave3a/f24-nested-dd3w-1440x900.png`
- **`F85`** (`/ws-harness.html?f=F85`): `[data-screen="F85"]`, `2` `[data-feature="PXO55"]` `Filter Gantt` buttons; clicking the first applied the offender filter and revealed `f85-clear-filter`.
  - Screenshot: `~/Documents/AsideReviews/solvarium-p6-wave3a/f85-check-schedule-1440x900.png`
- **`F47`** (`/ws-harness.html?f=F47`): `[data-screen="F47"]`, `2` `[data-feature="PXO07"]` buttons (`S-Curve XLSX`, `Earned Hours XLSX`), `2` `[data-feature="PXO61"]` groups; `f47-batch-run` produced `Batch completed: 4 reports (120 total rows)`; `.rpt` import parsed title and columns cleanly.
  - Screenshot: `~/Documents/AsideReviews/solvarium-p6-wave3a/f47-reports-scurve-1440x900.png`
