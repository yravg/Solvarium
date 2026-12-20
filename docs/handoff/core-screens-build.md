# Core-Screens Redesign & Planner Workflow Bar (Item 168) — Handoff

## Continue prompt

```text
Repo: yravg/Solvarium (branch: main, latest PRs #153-#157).
Read docs/handoff/core-screens-build.md and AGENTS.md first.
All 5 small PRs for item 168 (Old/New UI toggle + S06 Workflow Bar + S01-S05 Option A behind the toggle) are merged and deployed to https://solvarium.tail314bf8.ts.net.
Next step: once item 167 (navigation option D/E/F) is decided by the owner, optionally coordinate default-on rollout of New UI and remove Old UI fallback when approved.
Checks that must pass:
  cd app
  node scripts/test-core-screens-wf.mjs
  node scripts/test-core-screens-wf-ui.mjs
  node scripts/test-core-screens-s01-ui.mjs
  node scripts/test-core-screens-s02-ui.mjs
  node scripts/test-core-screens-s03-ui.mjs
  node scripts/test-core-screens-s05-ui.mjs
  npm run test:design-tokens && npm run test:rules && npm run typecheck && npm run test:onboarding && node scripts/test-help-guide-links.mjs && node scripts/test-learn-lessons.mjs && npm run build
```

## Status Table

| PR | Scope | Boards / Features | Merge SHA | Status | Evidence |
|---|---|---|---|---|---|
| **PR #153** | Old UI / New UI header toggle + Feedback prompt + S06 7-stage Planner Workflow Bar + 12-locale i18n | `S06` (`CSP18`, `CSP20`, `CSP21`) | `a77add8b9` | **done** | `test-core-screens-wf` (6/6), `test-core-screens-wf-ui` (`1440×900` & `390×844`, Old & New, 0 errors/overlap/overflow) |
| **PR #154** | S01 Gantt 5 labelled 28px toolbar zones + Track (`Baseline F209`, `Update Progress F218`, `Look-Ahead`) + docked selection bar + S04 shared 3-metric status strip | `S01` (`CSP01`–`CSP03`, `CSP15`), `S04` (`CSP13`, `CSP14`) | `87c9a9c69` | **done** | `test-core-screens-s01-ui` (`1440×900` & `390×844`, 28px Track controls, Data Date → `F218`, Critical → filter, 0 errors/overflow) |
| **PR #155** | S02 Data Table one-row toolbar + 28px/32px row density toggle + P6 Progress / PERT & Crash role presets + S04 shared 3-metric status strip | `S02` (`CSP05`–`CSP08`), `S04` (`CSP13`, `CSP14`) | `167cd4ae8` | **done** | `test-core-screens-s02-ui` (`1440×900` & `390×844`, 0 `.dta-tools`, P6 default, 28px↔32px density, critical filter, 0 errors/overflow) |
| **PR #156** | S03 Activity Inspector 5 named sections (`Overview`, `Dates & Float`, `Relationships`, unified `Resources`, `Progress`) + collapsible counted `Advanced` disclosure | `S03` (`CSP09`–`CSP12`) | `18b6a2d59` | **done** | `test-core-screens-s03-ui` (`1440×900`, 5 sections + counted `Advanced`, 0 duplicate Resources card, 0 errors) |
| **PR #157** | S05 Report 2-column layout with `Recent exports` pinned above the fold + inline SolvaHealth/DCMA definition + ribbon group label/view-name alignment | `S05` (`CSP16`, `CSP17`) | `c162279d0` | **done** | `test-core-screens-s05-ui` (`1440×900` & `390×844`, Recent exports `top=403px`, ribbon labels aligned, 0 errors/overflow) |
| **Owner UX Fix (2026-12-20)** | Move `Old UI / New UI` toggle into Settings (`SettingsMenu` & `Settings › General`), keep `Classic \| Modern` for P6 Mode (`#mode=p6`), compact `/demo` Help pills (`Guides`, `Lessons`, `?` `< 150px`), fix 7 `WorkflowBar` & `CoreStatusStrip` data/routing bugs + add collapse toggle | `S04`, `S06` (`CSP13`, `CSP18`, `CSP21`) | `main` | **done** | `test-core-screens-wf` (8/8), `test-core-screens-wf-ui`, `test-core-screens-s01..s05-ui`, `test-aside-retest-fixes`, `test:design-tokens`, `test:rules`, `typecheck`, `vite build` |

## Key Design Decisions & Architecture
- **Toggle default & persistence**: `app/src/workspace/logic/uiMode.js` (`localStorage['solv.uiMode.v1']`, default `'old'`, sets `document.documentElement.dataset.uiMode`). When `'old'`, every touched screen returns the exact original Old UI unchanged.
- **Quick feedback**: `app/src/workspace/shell/UiModeToggle.jsx` saves feedback locally (`airl.ws.feedback.local.v1` for `F204`) AND posts to `POST /api/feedback` when available.
- **Navigation independence**: Menubar and toolbar chrome were left untouched (item 167 Options D/E/F not built). The workflow bar (`WorkflowBar.jsx`) and core-screen updates work independently of whichever navigation option is later chosen.
- **i18n**: All 12 shipped locales (`en`, `id`, `zh-CN`, `ja`, `hi`, `es`, `ar`, `fr`, `bn`, `pt`, `ru`, `ur`) carry 100% of `ws.ui.*`, `ws.wf.*`, and `ws.cs.*` keys.
- **Design tokens**: All new CSS (`ui-mode.css`, `workflow-bar.css`, `core-screens.css`) uses CSS custom properties only (`test:design-tokens` 0 legacy / 0 raw hex).

## Open Items
- Decide navigation option (item 167, draft PR #131) and evaluate switching the default `uiMode` from `'old'` to `'new'` after planner feedback is collected via `F204`.
