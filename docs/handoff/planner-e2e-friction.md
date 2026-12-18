# Handoff: Planner End-to-End Walkthrough & Friction Fixes (2026-12-18)

## Continue prompt

```text
Repo: yravg/Solvarium (branch main)
Read first: AGENTS.md, docs/ux/planner-e2e-friction-2026-12-18.md, docs/handoff/planner-e2e-friction.md
State: Completed live P6 site-planner weekly job walkthrough (XER/MS Project XML import, WBS/activities/relationships, F9, Baselines F209, Weekly Progress & 3-week Look-Ahead F218, Delay vs Baseline F219, Export) and complete beginner walkthrough (Welcome + Start Here checklist + F220 How-to Center + Simple mode). Shipped PR 1 fixing PEF-01..PEF-05: ModeSwitch closes popover/backdrop on click, .gtop z-index raised above .ws-layer (95 > 80) so P6/header dropdowns work over floating windows, Data Date stays visible on laptops and clicks straight into F218, F209 Baselines Manager confirms destructive Delete/Restore and auto-assigns the first Project Baseline, and SimpleSwitch pills show Ctrl+Shift+M tooltips.
Next step: Follow up on PEF-10 (direct bridge between P6 Tools -> Update Progress F34 and F218 Weekly Progress & 3-Week Look-Ahead + keyboard hints in P6 menus) once sibling workers settle.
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
| `PEF-06`..`PEF-09`, `PEF-11` | Deferred to sibling workers | Owned by `help-guide-links`, `schedule-explain`, and `desk-api-noise` (avoided editing their claimed files) |
| `PEF-10`: Link P6 `Tools -> Update Progress` (`F34`) and `F218` + menu shortcuts | Open | Candidate for follow-up PR |
