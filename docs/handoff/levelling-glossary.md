# Plain-Language Levelling Summaries & P6-to-Solvarium Glossary Drawer Handoff

## Continue prompt

```text
Repo: yravg/Solvarium (branch main)
Read first: docs/handoff/levelling-glossary.md, app/src/analysis/explain/levellingExplain.js, app/src/help/plannerGlossaryCore.js, app/src/help/GlossaryDrawer.jsx
State: Plain-language levelling summaries (moved count, finish delay, top 10 moved activities with resource over-allocation dates/limit/demand, and suggested fix) are wired into F18, F44, and F06; inline P6/MS Project/Spider-to-Solvarium Glossary Drawer (single-sourced from docs/user-guide/19-planner-glossary.md) is wired into Help menu, Simple mode ? Help popover, window ? help popovers, Ctrl+K "glossary", and ? hints next to jargon column headers in Gantt and F06.
Next step: Extend levelling summaries to Spider RSC hour-level over-allocation traces when Spider profile is active if planners request per-hour shift explanations.
Checks that must pass (from app/ on Node 24):
  node scripts/test-levelling-explain.mjs
  node scripts/test-planner-glossary.mjs
  node scripts/test-icon-button-a11y.mjs
  npm run test:design-tokens
  npm run test:rules
  npm run typecheck
  npm run build
  SOLV_URL=https://solvarium.tail314bf8.ts.net node scripts/test-levelling-glossary-ui.mjs
```

## Status

| Item | Status | Evidence |
|---|---|---|
| 1. Pure deterministic levelling explainer (`explainLevelling`) | Done | `app/src/analysis/explain/levellingExplain.js` (re-exported from `scheduleExplain.js`), `app/scripts/test-levelling-explain.mjs` (5/5 pass) |
| 2. Levelling summary card wired into F18, F44, and F06 | Done | `app/src/workspace/windows/LevellingSummaryCard.jsx`, `F18Window.jsx`, `F44Window.jsx`, `F06Window.jsx`, `c04.css` (CSS tokens only) |
| 3. Single-source P6 / MS Project / Spider glossary parser & data module | Done | `app/src/help/plannerGlossaryCore.js`, `app/src/help/plannerGlossaryData.js` (imports `docs/user-guide/19-planner-glossary.md?raw` — 0 duplicated text), `app/scripts/test-planner-glossary.mjs` (5/5 pass) |
| 4. Inline Glossary Drawer & entry points (Help menu, Ctrl+K, `?` column hints, SimpleTopBar, WindowHelpPopover) | Done | `app/src/help/GlossaryDrawer.jsx`, `glossary-drawer.css`, `GlossaryHint.jsx`, `App.jsx`, `commands.js`, `commandLabels.js`, `menuBar.js`, `barActions.js`, `SimpleTopBar.jsx`, `WindowHelpPopover.jsx`, `F06Window.jsx`, `GanttTab.jsx` |
| 5. Live Playwright verification (`1440x900` + `390x844`) | Done | `app/scripts/test-levelling-glossary-ui.mjs` (0 pageerror, 0 console error, 0 horizontal overflow, verified screenshots) |

## Open / Next

- For Spider RSC projects where `app.leveled` uses Spider's hour-level run (`run.rows`), `explainLevelling` currently reads day-grid `baseline.S`/`leveled.S`; adding a Spider-native `run.rows` adapter is a clean follow-up.
