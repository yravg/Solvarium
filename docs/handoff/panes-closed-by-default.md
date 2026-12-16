# Handoff: Keep Left Navigator & Right Inspector Panes Closed by Default

## Continue Prompt

```text
Repo: yravg/yravgSolvarium
Branch: fix/panes-closed-by-default
Read first: docs/handoff/panes-closed-by-default.md
Status: Implemented and verified under Node v24.24.0; PR open against main.
Checks: npm run test:design-tokens, npm run test:rules, npm run typecheck, npm run test:prd-record, npm run test:ws-w2, npm run test:shell, npm run test:p6mode, node scripts/test-p6-classic-gantt.mjs, npm run test:fast, npm run build, node scripts/test-panes-default-closed-ui.mjs.
```

## Summary

Fixed all default auto-open and auto-pin paths so both the Left Navigator (`aside.ws-nav`) and Right Inspector (`aside.ws-insp`) start closed (`open: false`, `pinned: false`) on any clean session across all modes (Standard, Primavera P6, Spider, PlanLab, Simple) and screens (Home, Schedule/Gantt, etc.), while keeping the slim Left Rail (`.ws-rail`) and Right Icon Strip (`.ws-insp-icons`) always visible and clickable.

## Root Causes Fixed

| File | Root Cause | Fix |
|---|---|---|
| `app/src/workspace/logic/v3frame.js` | `migrateV3Frame()` set `side = width >= 1280` and wrote `nav.open = true` and `insp.open = true` into `localStorage` on every fresh desktop session. | Removed width-based auto-open; preserves explicit stored `!!nav.open`, `!!nav.pinned`, `!!insp.open`, `!!insp.pinned` (defaults to `false` on clean storage) while keeping bottom Activity Details untouched. |
| `app/src/workspace/logic/panels.js` | `DEFAULTS.nav.pinned` defaulted to `true`, and `sanitize()` coerced missing `pinned` via `n.pinned !== false`. | Changed `DEFAULTS.nav.pinned` to `false` and `sanitize()` to `!!n.pinned` so both panes default to `{ open: false, pinned: false }` with independent state and full reload persistence. |
| `app/src/workspace/shell/NavPanel.jsx` & `app/src/workspace/shell/shell-left.css` | Unpinned Navigator applied `.over` (`position: absolute`) overlay covering the Activity Table/Gantt. | Removed `.over` class and CSS rule so Navigator always uses flex-push layout (`position: relative; flex: none`). |
| `app/src/workspace/p6bp/layouts.js`, `app/src/io/plfLayout.js`, `app/src/workspace/shell/LayoutPresets.jsx` | Applying P6 Global/preset layouts (`p6LayoutPatch`) or `.plf` layouts (`layoutPatchFromPlf`) returned `nav: { open: true }` and `insp: { open: true }`, silently force-opening closed side panes. | Omitted `nav` and `insp` from `p6LayoutPatch` and `layoutPatchFromPlf`, updated `p6Shell()` defaults (`nav: false, panes: []`), and guarded `if (patch.nav)` / `if (patch.insp)` in `LayoutPresets.jsx`. |

## Updated & Added Tests

- **Updated:** `app/scripts/test-ws-w2.mjs` — updated `nav` default expectation (`pinned: false`) and `migrateV3Frame` clean-session expectation (`!nav.open && !insp.open`); added assertions for stored layout preservation, independent `nav`/`insp` open/pin persistence across reload via `sanitize()`, and P6 layout patches not force-opening side panes.
- **Updated:** `app/scripts/test-ws-w2-ui.mjs` — updated unpinned Navigator test to assert flex-push layout (no `.over` overlay) and outside-click/Esc auto-hide + pin persistence.
- **Updated:** `app/scripts/test-main-bugs-ui.mjs` — updated fresh 1600px load expectation from `true,true` to `false,false` (stored layout still wins).
- **Added:** `app/scripts/test-panes-default-closed-ui.mjs` — Playwright E2E (`1440x900`, 23 checks) verifying fresh load (Home & Standard Gantt), mode switch (`Standard` -> `Primavera P6`), row selection, P6 layout & Scheduling Layout template application, on-demand open/pin via Left Rail & Right Icon Strip, flex-push geometry, reload persistence, `0` pageerrors, `0` app console errors, and `0` horizontal overflow.

## Verification Evidence (Node v24.24.0)

- **Center Activity Table + Gantt width gain (`1440x900`, Primavera P6 mode):**
  - Panes closed (default): **1389 px**
  - Both panes opened on demand: **861 px**
  - Net width gain: **+528 px**
- **Proof screenshots:**
  - `~/Documents/AsideReviews/solvarium-panes-default-closed/01-p6-fresh-panes-closed.png`
  - `~/Documents/AsideReviews/solvarium-panes-default-closed/02-panes-opened-on-demand.png`
- **Gates:**
  - `npm run test:design-tokens`: PASS (`0` legacy cream, `0` raw hex)
  - `npm run test:rules`: PASS (`26038 <= 26091` comment lines)
  - `npm run typecheck`: PASS
  - `npm run test:prd-record`: PASS
  - `npm run test:ws-w2`: PASS (373 checks)
  - `npm run test:shell`: PASS
  - `npm run test:p6mode`: PASS (799 + 301 + 36 + 177 checks)
  - `node scripts/test-p6-classic-gantt.mjs`: PASS (11/11)
  - `node scripts/test-panes-default-closed-ui.mjs`: PASS (23/23, `0` pageerror, `0` console error, `0` horizontal overflow)
  - `npm run test:fast`: PASS (**714/714** suites passed, 0 failed)
  - `npm run build`: PASS (`vite build` built cleanly in 22.16s, `built-app-smoke` passed)
