# Handoff: P6 Mode Wave 2A — Baselines Manager (F209), Curves & Financial Periods (F210), Progress Suite & Spotlight

- **Date:** 2026-12-16
- **Branch:** `feat/p6-wave2a-baselines-progress` (branched from `origin/main` @ `3d87f8b25`)
- **Canvas Boards Built:** `P6-02-baselines-f209.dc.html`, `P6-03-progress-spotlight.dc.html`, `P6-04-curves-periods-f210.dc.html`
- **PRD Updated:** `docs/requirements/openxer-p6-parity.prd.md` (12 Wave 2A features moved to `done`: `PXO-24`, `PXO-25`, `PXO-26`, `PXO-30`, `PXO-32`, `PXO-33`, `PXO-39`, `PXO-40`, `PXO-41`, `PXO-42`, `PXO-43`, `PXO-45`; plus `PXO-46` Schedule Comparison wired to `F36`)

---

## Continue Prompt

```text
Continue Solvarium P6 Mode OpenXER parity after Wave 2A (F209 Baselines Manager, F210 Curves & Financial Periods, F34 Progress Suite & Gantt Spotlight/Progress Line).
- Repo: yravg/yravgSolvarium (branch feat/p6-wave2a-baselines-progress, PR open against main).
- Read first:
  1. AGENTS.md
  2. docs/handoff/p6-wave2a-baselines-progress.md (this file)
  3. docs/plans/openxer-p6-parity.plan.md & docs/requirements/openxer-p6-parity.prd.md
  4. docs/design/p6-openxer-canvas/canvas-states.json
- Next step: Merge Wave 2A PR, then start Wave 3 (F211 Global Change, P6BP Docked Bottom Panes, F24 Nested DD+3W Filters, Gantt Overlays, F85 Check Schedule Filter, Dissolve/Renumber, F47 Reports Pack & S-Curve XLSX).
- Verification gates (Node 24 via .nvmrc):
  npm run test:design-tokens, npm run test:registry, npm run test:rules, npm run typecheck, npm run test:prd-record, npm run test:p6mode, npm run test:p6bp, npm run build, npm run test:fast, node app/scripts/test-p6-wave2a-ui.mjs.
```

---

## Status Table

| Board / Screen | Scope | Status | Verification |
|---|---|---|---|
| `P6-02` / `F209` | Baselines Manager (`app/src/analysis/baselines/baselines.js`, `F209Window.jsx`, `F209.js`): Maintain (copy/convert/restore/delete/types), Assign Project + 3 User Baselines, selective Update Baseline diff preview & commit, multi-baseline EVM | `done` | `test-p6-wave2a.mjs` PASS; Playwright E2E `01-f209-baselines-maintain.png`, `02-f209-update-diff.png` (`r=F209`, 0 pageerrors, 0 overflow) |
| `P6-03` / `F34` + Gantt | Progress Suite (`app/src/analysis/progress/p6Progress.js`, `F34P6Progress.jsx`, `F34Window.jsx`, `GanttTab.jsx`, `ganttView.js`, `settings.js`): Update Progress to Data Date, Apply Actuals (`Auto Compute Actuals`), Recalculate Assignment Costs, Gantt Progress Spotlight & jagged Progress Line | `done` | `test-p6-wave2a.mjs` PASS; Playwright E2E `03-f34-p6-progress.png`, `04-gantt-spotlight-progline.png` (`gantt-spotlight: 1`, `gantt-progress-line: 1`) |
| `P6-04` / `F210` + `F77` + `p6bp` | 21-point `RSRCCURVDATA` Curves (`curves.js`, `F210Window.jsx`, `F210.js`), Financial Period Calendars & Store Period Performance (`financialPeriods.js`), Top-Down Estimation, `F77` link to `F210`, `p6bp/Resources.jsx` (`rateSource`, `overtimeFactor`, `curve`) | `done` | `test-p6-wave2a.mjs` PASS; Playwright E2E `05-f210-curves.png`, `06-f210-financial-periods.png`, `07-f210-topdown.png`, `08-f77-link-f210.png` |
| P6 Menu & Toolbars | Maintain/Assign Baselines -> `F209`, Resource Curves / Financial Periods / Store Period Performance / Top-Down -> `F210`, Update Progress / Apply Actuals -> `F34`, Schedule Comparison -> `F36` | `done` | `test:p6mode` (786 + 293 + 36 + 181 = 1,296 checks), `test:p6bp` (66 checks) |

---

## Verification Evidence (Node v24.24.0)

- **Unit tests (`node app/scripts/test-p6-wave2a.mjs`):** all assertions passed (baselines CRUD, 4-slot assignment, selective update diff, multi-baseline EVM, Update Progress, Apply Actuals, Recalculate Assignment Costs, Spotlight, Progress Line, 21-point `RSRCCURVDATA` prorate/CRUD, Financial Periods & `TASKFIN`/`TRSRCFIN`, Top-Down Estimation, `p6bp/resources.js` fields, P6 menu actions).
- **Repo gates:**
  - `npm run test:design-tokens`: PASS (0 legacy cream, 0 raw hex in `b1.css`)
  - `npm run test:registry`: PASS (`486 records OK`)
  - `npm run test:rules`: PASS (`26085 comment lines <= 26091`, `44 analysis clocks <= 44`)
  - `npm run typecheck`: PASS (0 errors)
  - `npm run test:prd-record`: PASS
  - `npm run test:p6mode`: PASS (`1,296` checks across main, M3, M5, M6)
  - `npm run test:p6bp`: PASS (`66` checks)
  - `node scripts/run-tests.mjs dead product-names jsx-literals p6-wave2a`: `4/4` PASS (closing the only 3 failures from the full `710`-suite `test:fast` run)
  - `npm run build`: PASS (`built in 14.07s`)
- **Playwright State-gate E2E (`node app/scripts/test-p6-wave2a-ui.mjs`, `1440x900`):**
  - `0` pageerrors, `0` console errors, `0` horizontal overflow
  - Verified live DOM rects: `f209: 1017x601`, `f34: 1152x489`, `f210: 1037x601`
  - Verified live Gantt overlays: `gantt-spotlight: 1`, `gantt-progress-line: 1`
  - Screenshots saved in `~/Documents/AsideReviews/solvarium-p6-wave2a/` (`01`..`08`).
- **Wave 1 isolation verified:** Zero edits to `engine-rs/**`, `app/src/engine/engineApi.js`, `app/src/analysis/parity/timeCpm.js`, `app/src/io/p6Alias.js`, or `app/src/workspace/windows/F110Window.jsx`.
