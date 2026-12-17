# Handoff: P3 Defect Fixes (Item 129)

Updated: 2026-12-17. Branch `fix/p3-defects-129` (from `origin/main` `4cf1999f6`). Pushed for owner review (PR opened; owner merges).

## Continue prompt

```
Repo: yravg/yravgSolvarium, branch fix/p3-defects-129 (PR open for owner review; do not merge without owner).
Read first: docs/handoff/p3-defects-129.md (this file).
Source report (owner machine, not in git): ~/Documents/AsideReviews/solvarium-write-2026-12-13/report.md.
Checks (from app/, Node 24):
  npm run test:rules && npm run typecheck && npm run test:design-tokens && npm run test:dead &&
  npm run test:cpm-props && npm run test:engine && npm run test:dcma-strict && npm run test:report-health &&
  npm run test:dashboard && npm run test:aside-write &&
  node scripts/test-p3-defects-129.mjs && npm run build && node --no-warnings scripts/test-p3-defects-129-ui.mjs
Next: owner reviews and merges the PR.
```

## Status

| # | P3 Defect | State | Root cause | Fix | Proof |
|---|---|---|---|---|---|
| 1 | TF column vs bar colour mismatch after levelling | done | `app/src/state/ganttView.js` used CPM `tfv === 0` for `tfColor` while bars and `idColor` used `isCrit` (`geom.crit`, reflecting levelled RCP when `rcpHighlight` is on). | Extracted `tfCellColor` in `app/src/workspace/logic/ganttColText.js` using `isCrit` (preserving negative-float red and Spider/minute overrides); wired in `app/src/state/ganttView.js`. | Unit: `test-p3-defects-129.mjs` #1; Browser: `test-p3-defects-129-ui.mjs` #1 (30/30 rows matched after Level now, 0 mismatches). |
| 2 | Health counts differ between views | done | SolvaHealth (`runDcma14`) and Export P6 dialog (`preExportDcma`) scored strict DCMA-14 (`group === 'dcma'`, excluding N/A from scored denominator), while Dashboard (`state/dashboard.js`, `dashboard/query.js`) and Narrative (`analysis/reports/pack.js`, `agent/analysisTools.js`) counted all 18 `runHealth` rows (including 4 weight-0 Solvarium extras and N/A rows in the denominator). | Added `dcmaCoreFindings` in `app/src/agent/dcma.js`; updated Dashboard, Dashboard Board query, Narrative, and Analysis tools to count `dcmaCounts(dcmaCoreFindings(...))` with `scored = pass + warn + fail` and explicit `N/A`. | Unit: `test-p3-defects-129.mjs` #2, `test:dashboard` (610/610), `test:dcma-strict`, `test:report-health` (14/14); Browser: Dashboard (`9/10 pass · 3 N/A`), SolvaHealth (`9 pass, 1 fail, 3 N/A`), Export P6 (`9 / 10`), Narrative (`9 of 10 DCMA checks pass`) all agree. |
| 3 | XER import uses code as project name | done | `xerToProject` sets `project.name = proj.proj_short_name` (code) and puts the P6 `PROJWBS` root `wbs_name` on `project.wbsRootName`; `finishImport` did not promote `wbsRootName` to `project.name`. | Exported `importedProjectName` in `app/src/state/io.js` and promoted `project.wbsRootName` onto `project.name` in `finishImport` for XER imports (no engine/parser changes). | Unit: `test-p3-defects-129.mjs` #3 (`ASIDE TEST T1 Warehouse build` instead of `ASIDET1`); Browser: imported XER title shows `ASIDE TEST T1 Warehouse build`. |
| 4 | P6 export claims "no baseline dates" with a baseline set | done | `exportVersionXER` writes the designated baseline (`ext.F23.baseline`) into the XER text, but returns raw `report.project` without `blStart`/`blFinish`; `xerSelect` ran `preExportDcma(report.project, ...)` which then flagged `#11` and `#14` as `no baseline dates`. | Added `withExportBaseline` in `app/src/state/io.js` (`xerSelect`) to hydrate `blStart`/`blFinish` from the designated baseline cutoff (`x.id !== cid`, matching `xerExport.js`) onto the copy passed to `preExportDcma`. | Unit: `test-p3-defects-129.mjs` #4 (0 "no baseline dates" N/A checks); Browser: Update 2 with Update 1 baseline reports 0 "no baseline dates" N/A checks. |
| 5 | Sticky XER info popup covering Setup Save | done | `ImportPanel` (`state.importPanel`) stayed `true` across tab, sub-screen, dataset, and project switches, blocking the top-right Setup Save button. | Added `importPanelClose` effect in `app/src/state/didUpdate.js` (auto-closes on tab/sub/dataset/project change while staying open on the initial import render) and `Escape` key dismiss in `app/src/views/ImportPanel.jsx`. | Unit: `test-p3-defects-129.mjs` #5; Browser: after XER import and navigating to Setup, `import-panel` count is `0` and `tc-save` center `elementFromPoint` hits `BUTTON.btn primary sm` unobstructed. |

Engine core (`src/engine/`, CPM, levelling, import/export core parsers) was NOT modified.

## Exact gate commands and recorded output (Node v24.24.0)

All commands run from `app/` in one recorded pass (exit code `0`, duration 52s):

| Command | Expected / Recorded Output |
|---|---|
| `npm run test:rules` | `rules passed (26035 comment lines, 44 analysis clocks)` |
| `npm run typecheck` | exit 0, 0 errors |
| `npm run test:design-tokens` | `PASS legacy cream colours 0, allowed 0` · `all passed` |
| `npm run test:dead` | `✓ check-dead: no unreachable module, no dead export (2335 modules; 643 exports used only in their own file)` |
| `npm run test:cpm-props` | `cpm properties passed` |
| `npm run test:engine` | all engine self-tests PASS |
| `npm run test:dcma-strict` | `all dcma-strict checks passed` |
| `npm run test:report-health` | `report-health: 14 checks passed` |
| `npm run test:dashboard` | `test-dashboard: 610 checks passed` |
| `npm run test:aside-write` | `aside write: all passed` |
| `node scripts/test-p3-defects-129.mjs` | `Summary: 5 passed, 0 failed` |
| `npm run build` | `✓ built` (2601 modules transformed) |
| `node --no-warnings scripts/test-p3-defects-129-ui.mjs` | `Browser summary: 9 passed, 0 failed` (0 page errors) |

## Changed files

- `app/src/workspace/logic/ganttColText.js`
- `app/src/state/ganttView.js`
- `app/src/agent/dcma.js`
- `app/src/state/dashboard.js`
- `app/src/dashboard/query.js`
- `app/src/analysis/reports/pack.js`
- `app/src/agent/analysisTools.js`
- `app/src/state/io.js`
- `app/src/state/didUpdate.js`
- `app/src/views/ImportPanel.jsx`
- `app/scripts/test-dashboard.mjs`
- `app/scripts/test-p3-defects-129.mjs`
- `app/scripts/test-p3-defects-129-ui.mjs`
- `docs/handoff/p3-defects-129.md`
