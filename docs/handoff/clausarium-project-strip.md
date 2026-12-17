# Handoff: Clausarium-Style 1-Project Multi-Tab Strip, Browser-Tab Isolation & Top-Left Real/Demo Project Switcher (Item 149)

## Continue Prompt (Paste into Any Agent to Resume / Maintain)

```text
Repo: yravg/Solvarium
Branch: main (Stage 1 + Stage 2 merged and deployed live)
Read first:
  1. docs/specs/clausarium-project-strip.md (full architecture spec, CPS01..CPS24 coverage matrix, sessionStorage isolation contract)
  2. docs/handoff/clausarium-project-strip.md (this file)

Status:
  All 4 Stage 2 waves shipped (24/24 CPS01..CPS24 requirements done):
  - Pure cores: app/src/workspace/logic/{projectSwitcher,viewTabs,tabIsolation,compareVersion}.js
  - Top-left Real/Demo Switcher & Version dropdown + right-click context menu: app/src/views/ProjectSwitcher.jsx, Header.jsx, header-deck.css, ProjectsHome.jsx
  - 1-project multi-tab ViewTabs strip under menubar: app/src/workspace/quick/{ViewTabs.jsx,QuickCore.jsx,QuickStrip.jsx,quick.css}
  - Per-browser-tab sessionStorage ('solv.tabState.v1') + URL isolation & deterministic boot precedence: app/src/App.jsx, app/src/state/{projects,viewUrl}.js
  - Tests: app/scripts/test-clausarium-strip.mjs (6/6 node:test) + app/scripts/test-clausarium-strip-ui.mjs (31/31 2-browser-tab Playwright E2E)

Checks that must stay green:
  - npm run typecheck && npm run test:fid-lock && npm run test:design-tokens && npm run test:jsx-literals && npm run test:a11y-i18n && npm run test:rules && npm run test:unit && npm run build
  - node --test app/scripts/test-clausarium-strip.mjs
  - UI_URL=http://127.0.0.1:4173/demo node app/scripts/test-clausarium-strip-ui.mjs
```

---

## Status Table

| Stage / Deliverable | Status | Evidence / Path |
|---|---|---|
| Stage 1: Spec, Audit & `/spec-to-canvas` Boards (`S01`..`S03`, 11 states) | `done` | `docs/specs/clausarium-project-strip.md`, `docs/design/clausarium-project-strip-canvas/project/*.dc.html` (`f092b9833`) |
| Wave 1: Pure Core & Per-Browser-Tab Isolation (`CPS17`..`CPS21`) | `done` | `app/src/workspace/logic/{projectSwitcher,viewTabs,tabIsolation,compareVersion}.js`, `app/src/App.jsx`, `app/src/state/{projects,viewUrl}.js` |
| Wave 2: Top-Left Real/Demo Switcher & Version UX (`CPS01`..`CPS08`, `CPS22`) | `done` | `app/src/views/ProjectSwitcher.jsx`, `app/src/views/Header.jsx`, `app/src/views/header-deck.css`, `app/src/projects/ProjectsHome.jsx` |
| Wave 3: 1-Project Multi-Tab View Strip (`CPS09`..`CPS16`, `CPS23`) | `done` | `app/src/workspace/quick/{ViewTabs.jsx,QuickCore.jsx,QuickStrip.jsx,quick.css}`, `app/src/workspace/windows/U08Window.jsx`, `app/src/workspace/logic/commands.js` |
| Wave 4: Unit Tests, 2-Browser-Tab Playwright E2E & Migration (`CPS24`) | `done` | `app/scripts/test-clausarium-strip.mjs` (6/6 pass), `app/scripts/test-clausarium-strip-ui.mjs` (31/31 pass), `test-back-ui.mjs`, `test-first-run-ui.mjs`, `whatsNew.js` |
| Spekin Spec + Standards Dual Review | `done` | Spec: 24/24 `CPS01..CPS24` PASS; Standards: 0 raw hex, 0 new JSX literals (baseline 610 -> 609), 0 Simple Mode files touched, 0 `fid-lock` regressions, `gate: no new failures` |
| Merge to `main`, Live Deploy & Live Verification | `done` | Deployed via `desk-update.sh` and verified live on `https://solvarium.tail314bf8.ts.net/demo` |

---

## Verification Output (Exact)

1. **Pure unit tests (`node --test app/scripts/test-clausarium-strip.mjs`):** `6 pass, 0 fail`.
2. **2-Browser-Tab Playwright E2E (`test-clausarium-strip-ui.mjs`):** `31/31 PASS` (`0` page errors across both tabs, `0` horizontal overflow at `1790x1000` and `1280x800` in both Modern and Classic/P6 modes, Tab 1 & Tab 2 survive reload with zero cross-tab clobbering).
3. **Static & repo gates:**
   - `npm run typecheck`: `0` errors
   - `npm run test:fid-lock`: `194 F numbers locked, highest F217` — all passed
   - `npm run test:design-tokens`: `0` legacy cream, `0` raw hex — all passed
   - `npm run test:jsx-literals`: `3 passed, 0 failed` (`609` baseline)
   - `npm run test:a11y-i18n`: `964 checks passed`
   - `npm run test:rules`: `rules passed (25342 comment lines <= 26091, 44 analysis clocks)`
   - `gate.mjs check --dir app`: `pass typecheck`, `pass test:unit`, `pass build` — `gate: no new failures`.
