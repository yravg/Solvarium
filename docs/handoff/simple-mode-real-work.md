# Handoff: Simple Mode Real Scheduling Workbench (`SMW-01`..`SMW-36`)

Updated: 2026-12-16 · Stage 2 (`/canvas-to-app` implementation of all 36 `SMW-01`..`SMW-36` requirements) complete on branch `feat/simple-mode-real-work-ui`.

## Continue Prompt

```
Repo: yravg/yravgSolvarium
Branch: feat/simple-mode-real-work-ui (all 36 SMW-01..SMW-36 implemented & verified)
Read first:
  1. docs/requirements/simple-mode-real-work.prd.md (36/36 done)
  2. app/src/views/simple/SimpleWorkbench.jsx + SimpleTopBar.jsx + SimpleGanttTab.jsx + SimpleResourcesTab.jsx + SimpleReportsTab.jsx + SimpleExtraTabs.jsx + SimpleChatPane.jsx
  3. app/src/data/demoEpciTi.js, app/src/agent/simplePlaybooks.js, app/src/analysis/reports/simpleBrief.js
Checks (Node v24.24.0, from app/):
  node scripts/test-simple-workbench.mjs ; npm run test:simple-mode ; npm run test:simple-real ;
  npm run test:design-tokens ; npm run test:rules ; npm run typecheck ; npm run test:prd-record ; npm run build
  SOLV_API_URL=http://127.0.0.1:9 npx vite preview --port 33098 --strictPort --host 127.0.0.1
  UI_URL=http://127.0.0.1:33098/ node scripts/test-simple-real-work-ui.mjs
Next step: Merge PR to main and deploy to Tailscale desk / production.
```

## Status Table

| Item | State | Evidence |
|---|---|---|
| Stage 1 Audit + Plan + Roadmap + PRD + `/spec-to-canvas` | done | Merged to `main` via PR #58 (`d000f25f2`) |
| Pillar 1 (`SMW-01`..`SMW-06`): Project Switcher, EPCI/T&I Demo, Drag-Drop Import, New/Rename/Snapshot, Baseline, Undo/Redo & Live Health Strip | done | `SimpleTopBar.jsx`, `demoEpciTi.js`; verified in `test-simple-workbench.mjs` (20/20) + Playwright E2E `01-epci-gantt.png` |
| Pillar 2 (`SMW-07`..`SMW-12`): Simple Gantt Authoring, Inline Edit, Link/Unlink, Quick Filters, `F9` WASM Schedule, Classic/Modern + 5 Themes | done | `SimpleGanttTab.jsx`; Playwright E2E proved Add Activity + Inline Edit `12d` + `F9` WASM Schedule |
| Pillar 3 (`SMW-13`..`SMW-18`): Interactive Resources Histogram, Inline Capacity/Assign, 1-Click WASM Leveling & Inline `Now ↔ Levelled` | done | `SimpleResourcesTab.jsx` + inline `SimpleCompare.jsx`; Playwright E2E `02-now-vs-levelled.png` proved Apply & Undo |
| Pillar 4 (`SMW-19`..`SMW-24`): Executive Status Brief PDF/HTML, 2W/3W/4W Lookahead, S-Curve/Variance `.xlsx`, `.xer`/`.xml`/`.csv`, Offline HTML & Copy Link | done | `SimpleReportsTab.jsx`, `simpleBrief.js`; Playwright E2E `05-reports-export.png` proved real file download |
| Pillar 5 (`SMW-25`..`SMW-30`): Live `+` Tabs (DCMA-14 Checks click-to-focus, KPI Dashboard, Timeline, Data Grid, Per-Project Tab Persistence) | done | `SimpleExtraTabs.jsx`; Playwright E2E `03-dcma-checks.png`, `04-dashboard.png` proved DCMA click-to-focus + zero stub values |
| Pillar 6 (`SMW-31`..`SMW-36`): Skedy 6 Daily Playbooks, Proposal/Diff Cards, Deterministic Local Engine Offline Fallback, Collapsible/Resizable Chat & Simple ↔ Full Continuity | done | `SimpleChatPane.jsx`, `simplePlaybooks.js`; Playwright E2E `06-skedy-playbook.png`, `07-collapsed-demo-mode.png` proved offline TIA Apply/Undo, collapse/expand (`0` overflow), and Simple ↔ Full round-trip |

## Proof Screenshots (`1440×900` against built `dist/`)
Saved under `~/Documents/AsideReviews/solvarium-simple-real-work/`:
- `01-epci-gantt.png`, `02-now-vs-levelled.png`, `03-dcma-checks.png`, `04-dashboard.png`, `05-reports-export.png`, `06-skedy-playbook.png`, `07-collapsed-demo-mode.png`
