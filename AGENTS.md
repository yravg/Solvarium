<!-- yraverage-hub:start -->
## yraverage Hub

This folder is linked to the yraverage Hub project `schedmate-airlschedulingengine`: http://localhost:49099/projects/schedmate-airlschedulingengine

- Documents can still appear on that board from commits. Do not run `hub.mjs` or `board_claim`. File claims use `node tools/coord.mjs`.
<!-- yraverage-hub:end -->

## Live sync

Through 12 December 2026 (Asia/Jakarta), every finished change goes straight to production and to the Tailscale desk. Fast-forward `origin/main` only. The VPS timer `schedmate-autodeploy.timer` deploys that `main` about every 5 minutes (GitHub Actions stays manual). The desk the owner opens is https://solvarium.tail314bf8.ts.net/ (the `solvarium` Tailscale node, port 33033, `SOLV_ACCOUNTS_TAILNET=1`). Do not send a localhost link. After 12 December, follow `docs/ops/SYNC-LIVE.md` again: push `main` and start the deploy workflow only when asked. Do not use the DCS publish commands in this repo.

Production remains https://solvarium.yraveragehub.io.

Desk sign-in trouble: read `docs/handoff/desk-signin.md` (account, private password file, no-mail reset, login limit).

People & Access (F205) and the Feedback inbox (F204) are the shared yravg-extensions panels (EXT-009, pinned in `app/package.json` and `engine-rs/crates/solvarium-server/Cargo.toml`; never fork them, report needed changes): read `docs/handoff/shared-access-feedback.md`.

## Trust ladder

Use Node 24 (`.nvmrc`, as CI): `nvm use`, then `npm ci` in `app/`. On another Node the engine-rs golden check is skipped and `gen-engine-golden.mjs` refuses to run. Prove a change before you ask a person to review it. The order is the code, then `npm run test:rules` and `npm run typecheck`, then `npm run test:cpm-props`, `npm run test:engine`, and `npm run test:ui-props`, then this file. P6 parity matters. Do not add filler copy. Copy a feature's behaviour, not a competitor's source. A commit on `main` needs an `Evidence:` line. Comment lines may not grow (`docs/rules/RULES.md`). Do not edit `docs/statecharts/`.

## Home, Work Area & Skedy invariants

Follow `docs/rules/HOME-WORKAREA-RULES.md` on every Home, Work Area, or chat change: sync all Home surfaces with `app.project` (the top-left switcher), compute `gantt`/`data`/`dash` viewModels for `st.f203View`, preserve the `home` dock group across project switches, guard `q:optimize`/`q:level` against how/what/why questions, include plain-HTTP clipboard fallbacks, start local desk Vite with `SOLV_ACCOUNTS_TAILNET=1 --host 0.0.0.0`, keep `vite build` warning-free, and prove UI fixes in Playwright with real rendered row/bar/KPI assertions (never shallow `hasSvg` checks).

## Coordination between agents (read first)

Cursor, Claude Code and Hermes bots edit this repo at the same time. Before editing run `node tools/coord.mjs status`, claim your files with `node tools/coord.mjs claim --as <you> --area "..." --files "..."`, run `node tools/coord.mjs check --as <you>` before each commit, and release when done. One rule keeps claims alive: heartbeat on resume, release when done (`node tools/coord.mjs heartbeat --as <you> --done "<step>" --next "<step>"`). `--card T-xx-yy` is a local label on the claim. Never touch another agent's claimed or uncommitted files. Rules: `.claude/skills/coordinate/SKILL.md`.

## Current work

Plain-Language Schedule Explanations & Remaining Toolbar Tooltips (2026-12-18): added P6-equivalent `title`/`aria-label` tooltips across remaining icon-only sub-toolbar & Inspector buttons (`FilterSortMenu.jsx`, `SelectorBar.jsx`, `InspectorPanel.jsx`, `Header.jsx`, `ImportPanel.jsx`, `Reports.jsx`) guarded by `app/scripts/test-icon-button-a11y.mjs`, and built pure deterministic plain-English schedule explanations (`app/src/analysis/explain/scheduleExplain.js`) wired into Gantt bar hover tooltips (`ganttView.js`), Activity Inspector `Properties` & `Why?` panes (`InspectorDock.jsx`), and `F10` Calculation Report (`F10Window.jsx`) with plain-language F9 abort/warning/out-of-sequence messages and suggested fixes; read `docs/handoff/schedule-explain.md`.

Live Half-Baked Feature Sweep (2026-12-18, PRs `#114`, `#116`, `#118`): crawled all 209 permanent screens (`F<n>`/`U<n>`), 22 main tabs, Simple/P6 modes, and mobile (`390×844`) on the live desk; fixed `F212` Benchmark 61 raw `ws.bench.*` i18n keys, `U02` raw `ws.wm.zone_home` key, and `ShellChrome` Layout `Auto` no-op handler (`#114`), wired the last 3 Model ribbon items (`skedy`→`F217`, `ingantt`→`F194:generate`, `bimzones`→`F187:viewer`) and upgraded `Teams` (`TeamChatWindow.jsx`) + `F171` Add-ins to labelled **Preview** states with working Skedy/Community actions (`#116`), and replaced internal `stage`/`track` jargon in `bim.json` and `rpt.json` tooltips with plain-English **Preview** copy (`#118`); read `docs/handoff/half-baked-sweep.md` and `docs/qa/half-baked-backlog-2026-12-18.md`.

Task-Based Planner User Guide & In-App How-to Center (`F220`): 10 step-by-step planner guides under `docs/user-guide/10-*.md`..`19-*.md` with live clean-room screenshots (`docs/user-guide/images/guide-*.webp`) built into `/docs` (`site/build-docs.mjs` + `app/package.json` `postbuild` + `desk-update.sh`), searchable permanent screen `F220` (`How-to Center`, Help menu, `Ctrl+K`, `?r=220`, with Guide Index fallback `props.index`), `resolveGuideTargetForScreen` / `openGuideForScreen` / `openGuideById` (`app/src/help/plannerGuidesMap.js`) wired into every window `?` help popover, Start Here checklist step, and Guided Tour final step (197/197 registered F-numbers verified in `app/scripts/test-help-guide-links.mjs`), and all 3 walkthrough findings (`GWF-01`..`GWF-03`) resolved (`docs/qa/guide-walkthrough-findings.md`); read `docs/handoff/planner-user-guide.md`.

Planner First-Run Onboarding, Guided Tours & Contextual Help: first-run welcome + role selector (`New` / `Primavera P6` / `MS Project` / `Spider Project`), 6-step persisted "Start here" checklist (`localStorage['solv.plannerOnboarding.v1']`), 5 core-screen spotlight guided tours re-openable from Help/Tour menus, `?` help popover in every window title bar (description + 3 main actions + guide link), expanded actionable `EmptyState` kinds, and P6-equivalent `title`/`aria-label` tooltips on icon-only favourites rail and save toolbar buttons; read `docs/ux/planner-first-run-audit.md` and `docs/handoff/planner-onboarding.md`.

Simple Mode Deep Real-Work Use Cases (`SMW37`..`SMW64`, Waves A + B + C, Item 148): **64/64 `SMW` rows `done`**; Real-Work Home + 4 clean-room industry blueprints (`epci-ti`, `meupredio-fitout`, `plant-turnaround`, `erp-golive`), Plan & Baseline Wizard, inline Calendar Picker, persisted snapshot reload fix, permanent screens `F218` (Weekly Progress Update + 2W/3W/6W Look-Ahead + Copy for Excel) and `F219` (4-lever Recovery Lab + Simple TIA), Calendar-Week Crew Overload Mitigation (Add Crew vs Rust/WASM Levelling), 1-Page RAG Status Pack with inline SVG S-Curve, and 1-click `F217`/`F206` "Ask Skedy" bridge; read `docs/handoff/simple-mode-real-work.md` and `docs/specs/simple-mode-real-work.md`.

Clausarium-Style 1-Project Multi-Tab View Strip, Browser-Tab Isolation & Top-Left Real/Demo Project Switcher (Item 149, `CPS01`..`CPS24`): **24/24 requirements shipped**; replaced cross-project `DocTabs` and `wq-bc-project` with 1-project `ViewTabs` (`app/src/workspace/quick/ViewTabs.jsx`), added top-left Real/Demo `ProjectSwitcher` + compact `VersionDropdown` + right-click context menu (`app/src/views/ProjectSwitcher.jsx`) in Modern & Classic/P6 chrome, added `"New tab"` actions in `ProjectsHome.jsx`, and wired strict per-browser-tab `sessionStorage['solv.tabState.v1']` + URL isolation (`app/src/workspace/logic/{viewTabs,projectSwitcher,tabIsolation,compareVersion}.js`); read `docs/handoff/clausarium-project-strip.md` and `docs/specs/clausarium-project-strip.md`.

AI & Agents Hub, OpenXER Agent Parity & App Redundancy Revamp (Waves A + B + C, `AHR01`..`AHR36`): **36/36 requirements shipped**; purged all 9 personal Hermes bots from `app/src/agent/roster.js` (10 curated runnable in-app specialists, 0 dead "Hermes only" badges), consolidated Settings from 14 → 9 pages with `LEGACY_SECTION` redirects, added Rust `/api/ai/{providers/discover-local,providers/:id/test,providers/:id/disconnect,permissions,memory,doctor/run}`, `/api/mcp/clients*`, `/api/skills/playbooks*` (29 built-in: 19 Check + 10 Workflow + custom `.md`), and `/api/chat/{execute,dry-run,apply-diff}`, added permanent screens `F215` (AI & Agents Hub), `F216` (Check Setup Doctor), and `F217` (Schedule Chat, `F8`, Float/Dock), upgraded `F173` (7 external MCP clients) & `F206` (29+ playbooks), and wired the 7-item `AI Agents` top menu in Classic/P6 & Modern modes; read `docs/handoff/agent-hub-revamp.md` and `docs/specs/agent-hub-revamp.md`.

OpenXER P6 parity (PRs `#46`–`#52`, `#80`–`#81` merged to `main`): **68/68 `PXO` rows `done`** (`0` `partial`, `0` `deferred`, `0` `missing`); Rust minute-level P6 CPM/leveling/lossless XER (`engine-rs/`), permanent screens `F209` (Baselines Manager), `F210` (Curves & Financial Periods), `F211` (Global Change), `F213` (Enterprise & Shared Dictionaries), `F214` (EPS & Multi-Project Workspace), docked `P6BP` Trace Logic / Usage Profile / Usage Spreadsheet / Activity Table / Gantt panes, `F24`/`F85`/`F47` P6 upgrades, and 156 `solv.*` MCP/CLI tools (`F173`); read `docs/requirements/openxer-p6-parity.prd.md` and `docs/roadmap/openxer-p6-parity.md`.

`.slv` Universal Spider-Superset Engine & Global OpenXER Parity (PRs `#76`–`#81` merged to `main` + Wave D Part 2 dual review): **48/48 `SLV` rows `done`**; Rust `SLV1` 10-domain engine + `SourceEnvelope` + 7 adapters, in-place `solvarium-sprj`/`solvarium-xer`/`solvarium-p6-cpm`/`solvarium-wasm`, `1k`/`10k`/`35k` ScaleArena & 6-format benchmarks in `F212`, `.slv`/XLSX/multi-baseline interchange + Conflict Policy + Undo Last Import, permanent screens `F212`/`F213`/`F214`, 156 `solv.*` tools (`18/18` OpenXER domains, 14 playbooks), and 5 clean-room `F206` multi-format skills; read `docs/handoff/slv-universal-parity.md` (continue prompt & Spekin dual review verdicts), `docs/architecture/slv-universal-engine.md`, `docs/requirements/slv-universal-parity.prd.md` (`SLV-01`..`SLV-48`), and `docs/design/slv-universal-parity-canvas/project/Main.dc.html`.

Aside write defects (13 Dec 2026 live write test: LD milestone / Setup save, stale Data grid, rename lost, Forensic compare, level notice, save status): branch `fix/aside-write-defects`, local commits only, not pushed; read `docs/handoff/aside-write-defects.md` (continue prompt at the top).

Simple mode (board E stage 1 + 2, Pipeline F207, Now vs Levelled F208): merged to main as bfa14159f (PR #38); production deploy blocked by the private yravg-extensions dependency, read `docs/handoff/simple-mode.md`.
Fast gate on main (2026-12-13): `docs/handoff/fix-main-gate.md` (red suites fixed on yravg/fix-failing-test-suites, PR #39; Node 24 pinned by owner decision).
Aside review defects (Home start tiles, browser Back, My activities; branch `fix/aside-review-defects`): read `docs/handoff/aside-review-defects.md`.

Home product loop (chat answers, Simple density, phone): read `docs/handoff/home-product-loop.md` first (continue prompt at the top). Older Home chrome notes: `docs/handoff/home-opendesign.md`. Full rules: `CLAUDE.md`; state: `STATE.md`.
