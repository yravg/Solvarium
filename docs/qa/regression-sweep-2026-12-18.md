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

### Fixed in PR `#149` (5 Ratchets + PR `#146` `cargo fmt`)
1. **`ribbon-menus`**: lowered `.import-panel` `z-index` from `520` back to `300` in `app/src/styles.css` so `.wq-cm` (`310`) ribbon Menus dropdown always stacks above the import summary card (root cause fixed; no baseline change).
2. **`safe`**: converted 9 bare `catch {}` blocks (`LearnLessonHost.jsx`, `learnStore.js` ×2, `storageMigrate.js` ×2, `ImportPanel.jsx`, `checklist.js`, `support.js`, `modalFocus.js`) and 6 `.catch(() => {})` calls (`F215Window.jsx` ×3, `F217Window.jsx` ×2, `F173Window.jsx`) to `bestEffort(why)` -> `178 <= 178` empty catches and `24 <= 24` `.catch(() => {})` (root cause fixed; zero baseline bump).
3. **`jsx-literals`**: localized the 4 new `ImportPanel.jsx` literals (`Hide import log`, `View import log`, `Import log`, `Copied`/`Copy`) across all 12 locales (`plannerHelp.json` + 10 locale JSONs), and pruned 8 stale entries from `app/scripts/jsx-literals.baseline.json` (baseline lowered to `617` entries).
4. **`uia`**: updated 4 Help menu assertions in `app/scripts/test-uia.mjs` to match today's intentional PR `#117`/`#125`/`#129` prepended entries (`hp:howto`, `hp:learn`, `hp:glossary`) ahead of `help`, `hk`, `hp:api`, `hp:news`, `hp:support`.
5. **Legacy E2E Welcome dismissal**: seeded `solv.plannerOnboarding.v1` (`welcomeDismissed: true`) in `test-built-app-smoke.mjs` (**PASS**), `test-public-landing-e2e.mjs` (unblocked past Welcome; 25/26 PASS, 1 remaining pre-existing F10 calc report persistence check), and `test-layout-popover-e2e.mjs` (unblocked past Welcome; remaining pre-existing `switch-construction` testid from PR `#112`).
6. **`engine-rs` (`cargo fmt --check`)**: formatted `engine-rs/crates/solvarium-io/src/tabular.rs` from PR `#146`.

### Fixed in PR `#150` (`b0a4aa103`) & PR `#151` (Batch 1 + Batch 2 `test:fast` Sweep)
1. **`public-landing-e2e` (real `/demo` revisit bug, PR `#150`):** Guarded `boot.source === 'session'` in `app/src/App.jsx` with `&& !(demoSandbox && !linked)` so revisiting `/demo` without a hash/query starts pristine with a visible `Restore previous session` button (`home-demo-restore`) instead of leaking `DEMO-RIV` and `F10` Calculation Report from `sessionStorage`.
2. **`planner-guides-e2e` (19/19) & `simple-real-work-e2e` (53/53) (PR `#150`):** Auto-start `vite preview --host 127.0.0.1` on an ephemeral free port when `BASE_URL` is not set (or skip cleanly if `app/dist` is missing), plus seed Welcome dismissal in `simple-real-work-e2e`. Both now run and pass self-contained inside `npm run test:fast`.
3. **`dead` & `clean-room-demos` (PR `#150`):** Deleted unused `app/src/workspace/quick/DocTabs.jsx` (replaced by `ViewTabs.jsx` in PR `#112`), dropped unused `export` on `VersionPicker` in `ProjectsTab.jsx`, and removed the forbidden client marker example in `docs/specs/agent-hub-revamp.md`.
4. **`layout-popover-e2e` (PR `#150`):** Updated removed `switch-construction` selector to `switch-cat-demo-riv`, unblocking all 110 geometry checks (`98/110` pass; exposed real 1440×900 `version-picker-btn` / `hdr-mode` header overlap).
5. **Batch 2 drifted test gates (PR `#151`):** Updated `test-home-starts.mjs` (`demo-meupredio` in gallery), `test-home-drop.mjs` (`.slv`/`.yrm` in `ACCEPT`), `test-home-tab.mjs` (`switcher-name` in `ProjectSwitcher.jsx`), `test-nav-mode.mjs` (`solv.navmode` storage key + `benchmark` tab in `More tools`), and `test-did-update.mjs` (`importPanelClose` named effect).

- **Latest `npm run test:fast` result:** reduced failures from `44/762` -> **`19/763` failed (`744/763` PASS, 97.5% green; 25 suites fixed across PRs `#147`–`#151`)**.

### Remaining Open Items (19 Pre-Existing / Cross-Track `test:fast` Suites)
- **Header geometry (real UI issue):** `layout-popover-e2e` (`98/110` pass; `version-picker-btn` overlaps `hdr-mode` at `1440×900`, and `hdr-focus` clips by 9–18px in P6 mode).
- **CI/deploy & server bridges:** `deploy` (workflow automatic triggers in `.github/workflows/*.yml`), `bridge-rs` (`GET /healthz`), `p6-crud-bridge` (18 granular P6 CRUD tools / `solv.playbook.list`), `cli-chat` (`opencode-login` missing from login group), `agent-apply` (`models-apply-mode` `<select>`), `agent-hub-e2e`.
- **Workspace / shell / surface ratchets:** `shell` (`App.jsx` 828 lines vs 800 cap), `surface` (7 removed `models-*` control ids), `product-names`, `ws-c03`, `ws-c07`, `ws-c08`, `ws-c10`, `ws-w2`, `ws-w3`, `workspace`, `analysis-risk`, `acceptance`.
