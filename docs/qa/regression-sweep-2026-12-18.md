# Regression Sweep Report — 2026-12-18 (PRs #114–#146)

- **Date:** 2026-12-18 (Asia/Jakarta)
- **Baseline audited:** `origin/main` @ `53611852a` (PR #145), rebased through `27cd089fd` (PR #146) and verified after PR `#147` (`f6c727be3`) + follow-up PR `#148`
- **Live desk verified:** `https://solvarium.tail314bf8.ts.net` (`HTTP/2 200`, desktop `1440×900` + mobile `390×844`)
- **Node / Rust toolchain:** Node `v24.24.0` (`.nvmrc`), Rust release profile (`engine-rs/`)

## 1. Core Gates & Rust Verification

| Gate / Command | Baseline (`53611852a`) | After Fixes | Notes |
|---|---|---|---|
| `npm run test:design-tokens` | PASS | PASS | 0 legacy cream colours, 0 raw hex in `b1.css` |
| `npm run test:rules` | PASS | PASS | `commentLines 25387 <= 26091`, `analysisClocks 44 <= 44` |
| `npm run typecheck` | PASS | PASS | `tsc --noEmit` 0 errors |
| `npm run test:fid-lock` | PASS | PASS | 198 F-numbers locked, highest `F221` |
| `npm run test:server-rs-data` | PASS | PASS | `challenges`, `community`, `openapi`, `releases` synced |
| `npm run test:server-rs` | PASS | PASS | `1518/1518` steps, `0` GAP, `0` failed, `0/228` routes unported |
| `cargo clippy --release --all-targets -- -D warnings` | PASS | PASS | 0 warnings |
| `cargo test --release` | PASS | PASS | All workspace crates green |
| `cargo fmt --check` (`engine-rs/`) | **FAIL** | **PASS** | Fixed in PR `#147` (`mspxml.rs`, `document.rs`, `interchange.rs`) |
| `npm run test:shell-map` | **FAIL** | **PASS** | Regenerated `docs/reference/solvarium-latest/shell.json` in PR `#147` |
| `npm run build` (+ `site/build-docs.mjs`) | PASS | PASS | Clean Vite build + 126 docs pages, 15 images |

## 2. All 16 Unit Test Scripts Added Today (PRs #114–#145)

| Script | Baseline | After PR `#147` | Notes |
|---|---|---|---|
| `test-aside-usability-fixes.mjs` | PASS (8/8) | PASS (8/8) | — |
| `test-half-baked-p1.mjs` | PASS | PASS | — |
| `test-half-baked-p2.mjs` | PASS | PASS | — |
| `test-half-baked-p3.mjs` | PASS | PASS | — |
| `test-help-guide-links.mjs` | PASS | PASS | 197/197 F-numbers mapped |
| `test-help-i18n.mjs` | PASS (85/85) | PASS (85/85) | 466 keys × 12 locales |
| `test-icon-button-a11y.mjs` | PASS | PASS | — |
| `test-import-results.mjs` | PASS | PASS | — |
| `test-learn-lessons.mjs` | PASS | PASS | — |
| `test-levelling-explain.mjs` | PASS | PASS | — |
| `test-msp-spider-friction.mjs` | PASS | PASS | — |
| `test-planner-e2e-friction.mjs` | **FAIL** | **PASS (10/10)** | PR #130/#143 localized `SimpleSwitch.jsx` & `DataTab.jsx`; updated PEF-05 & PEF-08 assertions |
| `test-planner-glossary.mjs` | PASS | PASS | — |
| `test-planner-guides.mjs` | PASS | PASS | — |
| `test-planner-onboarding.mjs` | PASS | PASS | — |
| `test-schedule-explain.mjs` | PASS | PASS | — |

## 3. All 11 Playwright UI Suites Added Today (Live on `https://solvarium.tail314bf8.ts.net`)

| Script | Baseline (`53611852a`) | After PR `#147` | After PR `#148` | Root Cause / Fix |
|---|---|---|---|---|
| `test-help-guide-links-ui.mjs` | PASS | PASS | PASS | — |
| `test-help-i18n-ui.mjs` | PASS | PASS | PASS | All 12 locales + RTL `ar`/`ur` |
| `test-import-results-ui.mjs` | PASS | PASS | PASS | Demo XER + broken file at 1440×900 & 390×844 |
| `test-learn-lessons-ui.mjs` | **FAIL** | **FAIL** | **PASS** | `po-welcome-backdrop` & `po-dock` checklist intercepted clicks on `/demo?r=221`; fixed by `suppressDeepLink` in `PlannerOnboardingHost.jsx` |
| `test-levelling-glossary-ui.mjs` | PASS | PASS | PASS | Levelling summary + Glossary drawer from column hint |
| `test-msp-spider-friction-ui.mjs` | PASS | PASS | PASS | — |
| `test-planner-e2e-friction-ui.mjs` | PASS | PASS | PASS | — |
| `test-planner-guides-e2e.mjs` | **FAIL** | **FAIL** | **PASS** | `po-welcome-backdrop` & `po-dock` checklist blocked `/demo?r=220`; fixed by `suppressDeepLink` in `PlannerOnboardingHost.jsx` |
| `test-planner-onboarding-ui.mjs` | PASS | PASS | PASS | Welcome, role, checklist persistence, tour |
| `test-schedule-explain-ui.mjs` | **FAIL** | **PASS** | **PASS** | `planner-checklist` overlapped right-docked Activity Inspector; minimized checklist after role select |
| `test-secondary-screen-guides-ui.mjs` | PASS | PASS | PASS | — |

## 4. Live Regression Sweep on `https://solvarium.tail314bf8.ts.net` (`1440×900` & `390×844`)

- **Signed-out routes** (`/`, `/login`, `/help`, `/howto`, `/docs/`): `HTTP 200`, `0` console/page errors, `0` overflow (`1440/1440`, `390/390`), `0` raw i18n keys. `/help` and `/howto` redirect cleanly to `/docs/`.
- **Standalone `/demo` welcome & role picker**: visible & centered (`1440×900` & `390×844`), `0` overflow, `0` raw keys.
- **Guided tours**:
  - **Regression found & fixed (PR `#147`):** on mobile (`390×844`), `html[data-phone="1"] .ws-layer { z-index: 126 }` sat above `.po-tour-card` (`121`), `.po-spot-ring` (`120`), `.po-whelp-pop` (`115`), and mobile `.po-dock`/`.po-pill` (`105`), burying the `progress` tour under `F218` and blocking `Next`. Raised to `145` / `150` / `151` / `160` / `135` in `planner-onboarding.css`.
  - **Verified after deploy:** `gantt` (3 steps) and `progress` (2 steps) tours complete cleanly on both `1440×900` and `390×844`.
- **`?` help popover on 10 screens** (`F06`, `F10`, `F18`, `F27`, `F34`, `F44`, `F209`, `F218`, `F219`, `F220`): **10/10 PASS**, `0` raw i18n keys.
- **`F220` How-to Center & guide**: opens cleanly and renders guide body on both `1440×900` and `390×844`, `0` overflow.
- **`F221` Learn Mode**: 2 full lessons (`add-activities`, `run-f9-cpm`) completed end-to-end via `Show me`, `0` overflow, `0` errors.
- **Glossary drawer from column hint, F9 plain result, XER + broken file import**: verified via `test-levelling-glossary-ui.mjs`, `test-schedule-explain-ui.mjs`, and `test-import-results-ui.mjs` on live desk (`0` errors, `0` overflow).
- **Locales `id` (Indonesian, `dir=ltr`) and `ar` (Arabic, `dir=rtl`)**: verified on both `1440×900` and `390×844` (`0` overflow, `0` raw i18n keys, `0` console/page errors).
- **Screenshots saved under:** `docs/qa/screenshots/regression-sweep-2026-12-18/` (`01-demo-welcome-{desktop,mobile}.png`, `02-f220-{desktop,mobile}.png`, `03-f221-desktop.png`, `07-locale-{id,ar}-{desktop,mobile}.png`).

## 5. `npm run test:fast` Cross-PR Triage (762 suites)

Baseline `npm run test:fast` had `44` failures out of `762` suites.

### Fixed in PR `#147`
1. `engine-rs` (`cargo fmt --check`): formatted `mspxml.rs`, `document.rs`, `interchange.rs`.
2. `shell-map`: regenerated `docs/reference/solvarium-latest/shell.json`, `README.md`, `shell-map.html`.
3. `planner-e2e-friction`: updated PEF-05 & PEF-08 assertions to check localized `tr(...)` keys + `plannerHelp.json`.
4. `session-rail`: allowed `?optional=1` query param in mock `/records/` fetch (from PR `#121`).
5. `a11y-i18n`: accepted `formatToolbarTip(..., api.t('ws.a11y.layout_menu'))` in `SelectorBar.jsx` (from PR `#120`).
6. `reports-menu`: updated R3 assertion for plain-English `Preview` tooltip copy (from PR `#118`).
7. `commit-edit`: updated toast duration unit assertion for expanded `working days` / `calendar days` (from PR `#136`).
8. `aside-persist-mode` & `ws-w2` (ribbon key): updated `migrateV3Frame` assertion from `schedmate.ribbon` to `solv.ribbon` (from PR `#136`).
9. `dead` (2 of 4 findings from today): removed unused exports `GLOSSARY_SECTIONS` (`plannerGlossaryData.js`) and `closeGuidedTour` (`plannerOnboarding.js`).

### Remaining Open Items (Pre-Existing / Cross-Track Follow-ups)
- **Onboarding Welcome modal vs legacy E2E tests** (`public-landing-e2e`, `built-app-smoke`, `layout-popover-e2e`): these older Playwright suites navigate to `/demo` without dismissing `[data-testid="planner-welcome"]`; update those suites to dismiss Welcome (or seed `solv.plannerOnboarding.v1`).
- **Z-index clash in `ribbon-menus`**: PR `#133` set `.import-panel { z-index: 520 }` in `app/src/styles.css`, above the ribbon menu dropdown; lower `.import-panel` below `.ws-mdd` or raise `.ws-mdd` once `styles.css` is unclaimed.
- **Ratchets & allowlists**:
  - `safe`: empty `catch` blocks `186` (max `178`) and `.catch(() => {})` `30` (max `24`).
  - `jsx-literals`: 8 stale baseline entries + 4 new literals in `ImportPanel.jsx` (PR `#133`/`#146`).
  - `dead`: remaining 2 pre-today items (`src/workspace/quick/DocTabs.jsx`, `src/projects/ProjectsTab.jsx:VersionPicker` from PR `#112`).
  - `shell`: `App.jsx` is `829` lines (cap `800`).
  - `uia`: 4 Help menu assertions expecting pre-PR `#117`/`#125`/`#129` order (before `hp:howto`, `hp:learn`, `hp:glossary`).
  - `clean-room-demos`: `"BUN4"` mention in `docs/specs/agent-hub-revamp.md`.
- **Environment-local suites**: `slv-engine` (requires `node scripts/build-engine-wasm.mjs` in fresh worktree), `simple-real-work-e2e` (expects local preview server on `:4178`), plus pre-existing workspace/home/surface suites (`surface`, `home-tab`, `home-starts`, `home-drop`, `did-update`, `nav-mode`, `ws-c03`, `ws-c07`, `ws-c08`, `ws-c10`, `ws-w3`, `workspace`, `p6-crud-bridge`, `bridge-rs`, `agent-apply`, `agent-hub-e2e`, `analysis-risk`, `acceptance`, `cli-chat`, `product-names`, `rust-bridge-parity`, `deploy`).
