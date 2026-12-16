# P6 Wave 3B Handoff — Global Change (F211), Docked Bottom Panes, Gantt Overlays & P6 Edits

## Continue prompt
- Repo: `yravgSolvarium`
- Branch: `feat/p6-wave3b-globalchange-panes-gantt`
- Files to read first: `docs/handoff/p6-wave3b-globalchange-panes-gantt.md`, `app/src/analysis/globalChange/globalChange.js`, `app/src/workspace/windows/F211Window.jsx`, `app/src/workspace/p6bp/dockPanes.js`, `app/src/analysis/p6edit/p6EditOps.js`
- Next step: Review and merge the Wave 3B PR against `main` once Wave 3A / Wave 4 coordination is ready.
- Checks that must pass (Node 24): `node scripts/test-p6-wave3b.mjs`, `npm run test:design-tokens`, `npm run test:registry`, `npm run test:rules`, `npm run typecheck`, `npm run test:p6mode`, `npm run test:p6bp`, `npm run test:fast`, `npm run build`, `node scripts/test-p6-wave3b-ui.mjs`.

## Status table

| Board / Area | Scope | Status | Files |
|---|---|---|---|
| `P6-05` (`F211`) | Global Change If (All/Any) -> Then/Else builder, DD+3W tokens, dry-run diff table, milestone/complete warnings, CSV/JSON export, atomic Commit with Undo, permanent `F211` (`r=F211`) | Done | `app/src/analysis/globalChange/globalChange.js`, `app/src/workspace/features/F211.js`, `app/src/workspace/windows/F211Window.jsx`, `app/src/workspace/windows/p6Wave3b.css`, `app/src/workspace/catalog.js`, `app/scripts/fid-lock.json` |
| `P6-06` (`P6BP`) | Docked Bottom Pane Switcher (`Details`, `Trace Logic`, `Usage Profile` with limit line + cumulative S-curve, `Usage Sheet` with inline manual period-unit editing, `Split 2nd View`) | Done | `app/src/workspace/p6bp/dockPanes.js`, `BottomDockSwitcher.jsx`, `TraceLogicPane.jsx`, `UsageProfilePane.jsx`, `UsageSpreadsheetPane.jsx`, `BottomPanel.jsx`, `BottomBody.jsx`, `panels.js` |
| `P6-07` (Gantt & Grouping) | Weekly/monthly date-interval Group & Sort + per-band page breaks, Gantt curtains, text attachments, horizontal sight lines, row line numbers, Auto-Schedule ON/OFF toggle | Done | `app/src/analysis/gantt/settings.js`, `app/src/analysis/gantt/groupSort.js`, `app/src/views/GroupSortDialog.jsx`, `app/src/state/ganttView.js`, `app/src/views/GanttTab.jsx` |
| `P6-08` (Edits / ACP / Wizards) | Pure `dissolveActivity`, `renumberActivityIds`, `computeActivityCriticalPath` (backward/forward/both/resource + multi-path count), `New Activity Wizard`, `New Resource Wizard`, P6 menu & toolbar wiring | Done | `app/src/analysis/p6edit/p6EditOps.js`, `app/src/workspace/p6mode/EditDialogs.jsx`, `actionsEdit.js`, `actionsTools.js`, `actionsView.js`, `mechanics.js`, `p6Toolbars.js` |

## File isolation
- Untouched (strictly isolated for Wave 3A & Wave 4): `F24Window.jsx`, `filterBuilder.js`, `F85Window.jsx`, `F47Window.jsx`, `scurveXlsx.js`, `rptImport.js`, `p6StarterReports.js`, `server/bridge/**`, `F173Window.jsx`, `engine-rs/**`, `docs/requirements/openxer-p6-parity.prd.md`.

## Verification evidence (Node v24.24.0)
- `node scripts/test-p6-wave3b.mjs`: 11/11 PASS
- `npm run test:design-tokens`: PASS (0 raw hex, 0 legacy cream)
- `npm run test:registry`: 486 records OK
- `npm run test:rules`: PASS (26042 comment lines <= 26091 ceiling, 44 analysis clocks <= 44)
- `npm run typecheck`: 0 errors
- `npm run test:p6mode`: PASS (m3 301, m5 36, m6 177 checks; 69/74 dialogs wired)
- `npm run test:p6bp`: 66 checks PASS
- `npm run test:fast`: 711/711 green (including `analysis-i18n`, `jsx-literals`, `product-names`)
- `npm run build`: clean production bundle (`index-HLmGmOzq.js`, 16.87s)
- Playwright E2E (`node scripts/test-p6-wave3b-ui.mjs` @ `1440x900`): PASS (`0` pageerrors, `0` console errors, `0` horizontal overflow; screenshots in `~/Documents/AsideReviews/solvarium-p6-wave3b/`)
