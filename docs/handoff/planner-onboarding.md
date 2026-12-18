# Planner First-Run Onboarding, Guided Tours & Contextual Help Handoff

## Continue prompt

```text
Repo: yravg/Solvarium (branch main)
Read first: docs/ux/planner-first-run-audit.md, docs/handoff/planner-onboarding.md, app/src/onboarding/plannerOnboarding.js
State: Planner first-run welcome + role choice (New / P6 / MS Project / Spider), 6-step persisted Start Here checklist, 5 core-screen spotlight guided tours, per-window "?" help popover (description + 3 main actions + guide link), expanded EmptyState kinds, and P6-equivalent tooltips on icon-only toolbar/rail buttons are shipped, tested (unit + Playwright 1440x900 & 390x844), and deployed.
Next step: Add role-based quick glossary drawer and wire remaining secondary toolbars (Gantt zoom/filter sub-buttons) to P6-equivalent tooltips.
Checks that must pass (from app/ on Node 24):
  node scripts/test-planner-onboarding.mjs
  npm run test:onboarding
  npm run test:design-tokens
  npm run test:rules
  npm run typecheck
  npm run build
  SOLV_URL=https://solvarium.tail314bf8.ts.net node scripts/test-planner-onboarding-ui.mjs
```

## Status

| Item | Status | Evidence |
|---|---|---|
| 1. Live first-run planner UX audit (`docs/ux/planner-first-run-audit.md`) | Done | Playwright crawl of `/demo` (Home, Simple mode, Gantt, Data, F209, F218) recorded 152 buttons / 20 missing `title`s / 0 window `?` help |
| 2a. First-run Welcome + Role Choice (`new`, `p6`, `msp`, `spider`) + persisted 6-step Start Here checklist | Done | `app/src/onboarding/plannerOnboarding.js`, `PlannerOnboardingHost.jsx`; persists in `localStorage['solv.plannerOnboarding.v1']` across reload |
| 2b. 5 core-screen spotlight Guided Tours (`home`, `gantt`, `activities`, `baselines`, `progress`) re-openable from Help/Tour menus | Done | `app/src/onboarding/guidedTours.js`, `TourLaunch.jsx`, `SimpleTopBar.jsx` (`? Help` popover) |
| 2c. `?` Help button in every window title bar (summary, P6 equivalent, 3 main actions, guide + tour links) | Done | `app/src/onboarding/screenHelp.js`, `WindowHelpPopover.jsx`, `app/src/workspace/WindowHost.jsx` — wired to `openGuideForScreen(app, featureId)` in `F220` (with Guide Index fallback) |
| 2f. Start here checklist & guided tour final-step links to `F220` guides | Done | `app/src/onboarding/plannerOnboarding.js`, `guidedTours.js`, `PlannerOnboardingHost.jsx`, `app/scripts/test-help-guide-links.mjs` |
| 2d. Actionable Empty States (`activities`, `gantt`, `progress`, `reports`, `relationships`, `wbs`, `resources`, `baseline`, `risks`) | Done | `app/src/workspace/EmptyState.jsx` |
| 2e. Tooltips (`title` + `aria-label` + P6 equivalent) on icon-only favourites rail & save button | Done | `app/src/onboarding/p6Tooltips.js`, `app/src/workspace/shell/Favs.jsx`, `app/src/workspace/quick/SaveBar.jsx` |
| 3. Unit + Playwright tests (`1440x900` + `390x844`) | Done | `app/scripts/test-planner-onboarding.mjs` (10/10), `app/scripts/test-planner-onboarding-ui.mjs` (desktop + mobile, 0 pageerror, 0 console error, 0 overflow) |

## Open / Next

- Expand P6-equivalent tooltips to secondary icon-only buttons inside Gantt (`fs-s-open`) and Data (`f20-level-1`) sub-toolbars in a follow-up PR once parallel workers settle.
- Add an inline P6 -> Solvarium terminology cheat-sheet tab inside the Help popover.
