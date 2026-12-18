# Handoff: Design Points Implementation (Item 130)

Updated: 2026-12-17. Branch `feat/design-points-130` (from `origin/main` `4cf1999f6`). PR open for owner review (not merged).

## Continue prompt

```
Repo: yravg/yravgSolvarium, branch feat/design-points-130.
Read first: docs/handoff/design-points-130.md (this file), then:
- DP1: app/src/projects/store.js (saveInPlace), app/src/state/projects.js (projSaveVersion, projNewUpdate), app/src/projects/ProjectsTab.jsx (NewUpdateModal, VersionPicker), app/src/projects/ProjectsHome.jsx
- DP2: app/src/i18n/ws/a11y.js, app/src/i18n/ws/home.js, app/src/i18n/ws/c10.js, app/src/views/Header.jsx, app/src/workspace/windows/F42Window.jsx, app/src/state/agent.js
- DP3: app/src/projects/ProjectsHome.jsx, app/src/projects/ProjectFolders.jsx, app/src/projects/projects-home.css, app/src/workspace/logic/docTabs.js, app/src/workspace/quick/DocTabs.jsx, app/src/workspace/quick/quick.css
- DP4: app/src/analysis/contract/seed.js, app/src/analysis/contract/devAgreement.js, app/src/workspace/windows/contract/useCt01.js
Tests (from app/, Node 24):
  npm run test:design-points-130
  npm run test:design-points-130-ui
  npm run test:projects
  npm run test:ws-w3
  npm run test:contract-agreement
  npm run test:aside-write
  npm run test:rules
  npm run typecheck
  npm run test:design-tokens
  npm run build
Next: owner reviews and merges the PR.
```

## Status

| # | Design point | Resolution | State | Proof |
|---|---|---|---|---|
| 1 | Save version semantics | Added `store.saveInPlace(cid, body)` so `Save` (`projSaveVersion` / `picker-save-version` / `Ctrl+S`) stores edits in the current version without incrementing the version count or pushing data date +7d, and resets `_wsClean`. Added explicit `New update` (`projNewUpdate`, `NewUpdateModal`, `picker-new-update`, `detail-new-update`, `nav-new-update`) with editable Data date, Label, and Notes. | done | `test:design-points-130` (8 checks), `test:design-points-130-ui` (3 checks), `test:projects` (all passed) |
| 2 | Rename "Simulate" screen to levelling wording | Renamed user-facing `sim` screen labels (`ws.tab.sim` -> `Levelling` / `Perataan`, `ws.gt.right_act`, `ws.home.od.view_sim` / `view_sim_full`, `ws.f42.sd_level`, `Header.jsx` lab-toggle tooltip, `F42Window.jsx` `SCR.sim`, `state/agent.js`). Internal route key `sim` preserved; Classic ribbon `an:sim` (which opens Monte Carlo / SolvaRisk) left untouched. | done | `test:design-points-130` (8 checks), `test:design-points-130-ui` (3 checks) |
| 3 | Surface Delete & Duplicate on project cards + one tab per project with in-tab version switcher | Removed `opacity: 0` hover-hiding on `.pj-a1 .links` in `projects-home.css`, placed card footer actions in normal flow with 0 overlap over card titles, and added `type="button"`, `aria-label`, and `data-testid="project-duplicate-<code>"` / `project-delete-<code>` in `ProjectsHome.jsx` and `ProjectFolders.jsx`. Updated `docTabs.js` to key tabs by project (`pid`), deduplicate legacy multi-version tabs on load, preserve pinned `baselineCid` across version switches, and resolve `compareTarget` across versions of the same project. Updated `DocTabs.jsx` to render an in-tab version `<select data-testid="wq-tab-ver-<pid>">` when a project has multiple versions and one entry per project in the `+` menu. | done | `test:design-points-130` (7 checks), `test:design-points-130-ui` (8 checks), `test:ws-w3` (612 checks) |
| 4 | Contract samples match active project dates & currency | Fixed `seedOptsOf(api)` inclusive finish date calculation (`startDate + Math.max(0, Math.ceil(makespan) - 1)`) to match `Engine.finishDayOf`, exported `normCurrency` with expanded currency symbol map (`£`, `$`, `€`, `¥`, `Rp`, `R$`, `S$`, `A$`, `RM` + 3-letter ISO), and wired `devAgreement` / `withDevAgreement` to forward project `currency`, `startDate`, and `finishDate` into `makeAgreement`. | done | `test:design-points-130` (9 checks), `test:design-points-130-ui` (3 checks), `test:contract-agreement` (all passed) |

## Recorded gate run (Node v24.24.0, from `app/`, `set -eo pipefail`)

Every command below exited `0` in one recorded run:

| Command | Expected / Recorded Output |
|---|---|
| `npm run test:design-points-130` | `test-design-points-130: 32 passed, 0 failed` |
| `npm run test:design-points-130-ui` | `test-design-points-130-ui: 20 passed, 0 failed` (1440x900 Chromium, `1440 <= 1440` overflow, `0` page errors, `0` console errors) |
| `npm run test:projects` | `all passed` |
| `npm run test:ws-w3` | `test-ws-w3: 612 checks passed` |
| `npm run test:contract-agreement` | `all passed` |
| `npm run test:aside-write` | `aside write: all passed` |
| `npm run test:rules` | `rules passed (26031 comment lines, 44 analysis clocks)` |
| `npm run typecheck` | exit 0 (0 TypeScript errors) |
| `npm run test:design-tokens` | `all passed` (0 legacy cream, 0 raw hex) |
| `npm run build` | `✓ built` (exit 0) |

## Constraints respected
- Engine core (`app/src/engine/`, `engine-rs/`) was not modified.
- `test:ci-suites` has 1 pre-existing failure on `origin/main` (`missing test:deploy-wasm-csp`); both new scripts (`test:design-points-130`, `test:design-points-130-ui`) are registered in `app/scripts/ci-suites.mjs` (`NOT_IN_CI`) and pass `test:ci-suites` checks.
