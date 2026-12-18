# Handoff: Planner End-to-End Walkthrough & Friction Fixes (2026-12-18)

## Continue prompt

```text
Repo: yravg/Solvarium (branch main)
Read first: AGENTS.md, docs/ux/planner-e2e-friction-2026-12-18.md, docs/handoff/planner-e2e-friction.md
State: All 11 planner walkthrough friction items (PEF-01..PEF-11) are resolved and live-verified at 1440x900 and 390x844 (0 pageerror, 0 console error, 0 horizontal overflow). PR 1 (#123) fixed PEF-01..PEF-05; PR #119 fixed PEF-09; PR #121 fixed PEF-11; PR 2 fixed PEF-06 (onboarding role -> P6/Spider/Simple mode sync), PEF-07 (Start Here Open demo -> MeuPredio), PEF-08 (DataTab P6 Progress column preset: Orig Dur, Rem Dur, % Comp, Actual Start/Finish, Total Float), and PEF-10 (two-way F34 <-> F218 bridge + P6 menu keyboard shortcut hints).
Next step: Run another end-to-end walkthrough on any new planner workflows (e.g. resource levelling summary + glossary drawer once merged) and keep `test-planner-e2e-friction.mjs` + `test-planner-e2e-friction-ui.mjs` green.
Checks that must pass (from app/ on Node 24):
  node scripts/test-planner-e2e-friction.mjs
  npm run test:design-tokens
  npm run test:rules
  npm run typecheck
  npm run build
  SOLV_URL=https://solvarium.tail314bf8.ts.net node scripts/test-planner-e2e-friction-ui.mjs
```

## Status

| Item | Status | Evidence |
|---|---|---|
| Live P6 weekly job + beginner Playwright walkthrough (`docs/ux/planner-e2e-friction-2026-12-18.md`) | Done | 11 friction items (`PEF-01`..`PEF-11`) logged with severity and `file:line` |
| `PEF-01`: `ModeSwitch` leaves popover + `.menu-backdrop` stuck open on click | Done | `app/src/workspace/shell/ModeSwitch.jsx:13-33`; verified in `test-planner-e2e-friction.mjs` + live Playwright |
| `PEF-02`: P6 top menu dropdowns render behind floating windows (`.gtop` z-index `70` < `.ws-layer` `80`) | Done | `app/src/styles.css:139` raised `.gtop` to `z-index: 95`; verified `Tools -> Update Progress` clickable with `F209` open |
| `PEF-03`: Data Date hidden on `<=1499px` laptops & non-interactive | Done | `app/src/design/b1.css:197`, `app/src/design/b1-screens.css:54`, `app/src/workspace/ShellChrome.jsx:363` — always visible on desktop/laptop and opens `F218` on click |
| `PEF-04`: `F209` Baselines Manager destructive Delete/Restore unconfirmed + `+ Add Baseline` doesn't auto-assign Project Baseline | Done | `app/src/workspace/windows/F209Window.jsx` — inline two-step confirmation (`f209-confirm`) + auto-assign first baseline to `project` slot |
| `PEF-05`: `Simple` / `Full` header switch missing tooltips | Done | `app/src/workspace/shell/SimpleSwitch.jsx:26-27` |
| `PEF-06`: Onboarding role -> workspace mode sync (`Primavera P6` -> P6 mode, `New` -> Simple mode) | Done | `app/src/onboarding/PlannerOnboardingHost.jsx`; verified in unit + Playwright |
| `PEF-07`: Onboarding `Open demo` loads `demo-meupredio` matching MeuPredio copy | Done | `app/src/onboarding/PlannerOnboardingHost.jsx`; verified in unit + Playwright |
| `PEF-08`: `#tab=data` P6 Progress column preset (`Orig Dur`, `Rem Dur`, `% Comp`, `Actual Start`, `Actual Finish`, `Total Float`) | Done | `app/src/views/DataTab.jsx`; auto-default in P6 mode, `PERT & Crash` toggle preserved |
| `PEF-09`: Query deep-link `?r=209` opens `F209` | Done | Handled by `help-guide-links` (PR #119, `viewState.js`); verified in live Playwright |
| `PEF-10`: Direct two-way bridge between `F34` and `F218` + P6 menu `<kbd>` shortcut hints | Done | `F34P6Progress.jsx`, `F34Window.jsx`, `SimpleProgressTab.jsx`, `p6mode/menuItems.js`; verified in unit + Playwright |
| `PEF-11`: Desk signed-in console 404 noise | Done | Handled by `desk-api-noise` (PR #121); verified 0 console errors in live Playwright |
