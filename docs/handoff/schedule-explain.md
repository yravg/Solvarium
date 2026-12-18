# Plain-Language Schedule Explanations & Remaining Toolbar Tooltips Handoff

## Continue prompt

```text
Repo: yravg/Solvarium (branch main)
Read first: docs/handoff/schedule-explain.md, app/src/analysis/explain/scheduleExplain.js, app/src/onboarding/p6Tooltips.js
State: Plain-language schedule explanations (criticality, Total/Free Float, driving predecessor, constraint effect, out-of-sequence warnings, and F9 calculation log rewrites with suggested fixes) and P6-equivalent tooltips + aria-label audit test across all remaining icon-only buttons are shipped, tested (unit + Playwright 1440x900 & 390x844), and deployed.
Next step: Add plain-language explanations to F06 Float Review and F18 Resource Levelling summary cards if planners request deeper levelling trace copy.
Checks that must pass (from app/ on Node 24):
  node scripts/test-icon-button-a11y.mjs
  node scripts/test-schedule-explain.mjs
  npm run test:design-tokens
  npm run test:rules
  npm run typecheck
  npm run build
  SOLV_URL=https://solvarium.tail314bf8.ts.net node scripts/test-schedule-explain-ui.mjs
```

## Status

| Item | Status | Evidence |
|---|---|---|
| 1. Remaining P6-equivalent tooltips (`title` + `aria-label`) on sub-toolbars, Inspector rail, Header share-toggle, ImportPanel, Reports | Done | `app/src/onboarding/p6Tooltips.js`, `FilterSortMenu.jsx` (`fs-s-open`, `fs-f-open`, `fs-f-clear/undo/redo`), `SelectorBar.jsx` (`f20-level-1..9`, `f20-level-all`, `f20-layout-menu`, zoom arrows), `InspectorPanel.jsx` (`insp-tab-*`, `insp-panes`, `insp-help`), `Header.jsx` (`share-toggle`), `ImportPanel.jsx`, `Reports.jsx` |
| 2. Automated icon-only button `aria-label` test | Done | `app/scripts/test-icon-button-a11y.mjs` (3/3 pass; scans all `app/src/**/*.jsx` excluding `gen/` and fails on any icon-only `<button>` missing `aria-label` or `aria-labelledby`) |
| 3. Pure plain-language schedule explanation engine | Done | `app/src/analysis/explain/scheduleExplain.js` (`explainActivity`, `explainConstraint`, `explainOutOfSequence`, `explainScheduleLogItem` covering all 18 F9 abort/warning rules + `outOfSequence`) |
| 4. Wired into Gantt hover tooltips, Activity Inspector (`Properties` + `Why?`), and `F10` Calculation Report | Done | `app/src/state/ganttView.js`, `app/src/workspace/shell/InspectorDock.jsx`, `app/src/workspace/shell/shell-right.css`, `app/src/workspace/windows/F10Window.jsx`, `app/src/workspace/windows/c04.css` |
| 5. Unit + Playwright live verification (`1440x900` + `390x844`) | Done | `app/scripts/test-schedule-explain.mjs` (6/6), `app/scripts/test-icon-button-a11y.mjs` (3/3), `app/scripts/test-schedule-explain-ui.mjs` (desktop 224 buttons + mobile 75 buttons, 0 pageerror, 0 console error, 0 overflow) |

## Open / Next

- Add plain-language levelling delay summaries to `F18` (Resource Levelling) and `F06` (Float Review) if needed.
- Consider adding a compact P6-to-Solvarium glossary drawer inside the `?` Help popover.
