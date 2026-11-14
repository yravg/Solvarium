# Navigation merge (NAV): live state

PRD: docs/requirements/nav-merge.prd.md. Blueprint: docs/plans/nav-merge-blueprint.md. ADR 0009.

## 2026-11-14, design signed off, build not started
- Canvas and prototype published and signed off by the owner (links in the PRD). Owner comments applied: Add-ins and Community keep their tabs (9 groups, not 7); top bar revamp added (NAV-050); Feature map by-group dropdown, Ask Skedy and a 50-template pack added (NAV-011 to NAV-014).
- Evidence was derived by running `headerNav.js`, `ribbon.js`, `styleBars.js`, `menuBar.js` on main at 576ffbd96: 14 groups, 21 tabs, 36 sub-screens, 615 ribbon items, 191 windows.
- Known before the build (from the blueprint): `test-mode-tab.mjs` already fails on main (`visibleGroups(1280).more`); `panels.js` `GROUP_TABS` uses stale group ids, so the last-screen memory is dropped on reload. Stage 1 fixes both.
- Open: every NAV row. Design boards still being drawn at this commit: merged Health / Logic bodies, Delay / Compare / Parity / Generate, the ribbon with every button, modes and the other two navigation layouts.
- Not verified: nothing is built; no suite was run for this commit (docs only).

## Steps (one per canvas board)
1. Stage 1a: nine groups, Mode switch, Guided review button, Generate button, New clusters on Learn (NAV-001 to NAV-004, NAV-007, NAV-008). Failing test first: `scripts/test-nav-ia.mjs`.
2. Stage 1b: `generate` and `whatsnew` page tabs (NAV-005, NAV-006).
3. Stage 2: Feature map F202 (NAV-010 to NAV-014).
4. Stage 3: plain names (NAV-020).
5. Stage 4: Health, Logic, Delay, Compare, Parity & benchmark (NAV-030 to NAV-034).
6. Stage 5: no silent jump (NAV-040 to NAV-042).
7. Stage 6: top bar (NAV-050), after the owner answers the Optimize question.

## 2026-11-14 (later), every board drawn; source data kept in docs/plans/nav-merge/
- Canvas version 9 holds boards 1 to 20; the prototype (version 5) has the top bar, the Feature map by group with a cell dropdown, Ask Skedy and a template pack. Owner comments answered and resolved on the canvas; one question still open on the prototype (does Optimize keep its own top-bar button).
- Kept in the repo so the next session does not depend on a scratch folder: `docs/plans/nav-merge/ia.json` (the signed-off spec), `coverage.json` (252 destinations, 0 unplaced, 48 low confidence), `ribbon-map.json` (615 ribbon items, 0 dropped; checked a second time against the inventory: all 598 distinct keys present), `nav-findings.md`, `gen-nav-inventory.mjs` (rebuilds the inventory from the app's own modules).
- Defects found in today's app by the boards (not fixed yet):
  1. P6 mode, "Solvarium > Mode…" back route opens an empty page: `app/src/workspace/p6mode/menuItems.js:117` sets `tab: 'mode'`, which is not a screen. Stage 1 fixes it (Mode stops being a tab).
  2. Flat tab row at 1440 px wraps and prints "Community" and "Lab" over the classic menu bar.
  3. Health gives two answers for one schedule: Validation scores the open schedule (demo: 90, #3 Lags fail 3 / 41), the SolvaHealth sub-screens score a built-in sample revision (78.0, #3 warn). Stage 4 runs all Health views on the open schedule.
  4. F85 counts "N/A not scored 4" where Validation says 3 N/A + 1 info for the same run.
  5. `test-mode-tab.mjs` fails on main; `panels.js` `GROUP_TABS` uses stale group ids (from the blueprint).
  6. Schedule ribbon "More" panel has no background below its first row; the Gantt shows through.
  7. Home, Add-ins, Models and Tutorials draw no ribbon (Focus tabs), so Add-ins' 12 ribbon buttons are not visible on its own screen.
- Design questions raised by the boards, each with a recommendation on its board; none decided by the owner yet: Health A to J (board 10 and 11), Delay / Compare / Parity 1 to 8 (boards 12 to 15, for example four pills on Parity & benchmark and the "More windows" menus), ribbon B16-1 to B16-6 (20 judgement placements), modes M1 to M5, flat row F1 to F3 (F1 removes the Lab menu button), C1, C2.
- Not verified: no screen reader pass, no 200 % zoom; the real-desktop click-through reached Add-ins, Community and New only; the app is not built, so every After frame is a drawing or a real body under a drawn strip.

## 2026-11-14, stage 1a on main: nine header groups
- Merged: GROUPS = home, plan, schedule, analyse, report, assist, addins, community, learn; all nine show from 1280 px; `GROUP_ALIAS` / `canonGroup` for old group ids; Mode is the top-bar switch `hdr-mode` (shell/ModeSwitch.jsx) in every mode and both header layouts; Analyse > Guided review (`rb-guided`) with four in-group steps, the other Assure buttons as tools; Schedule > Generate (`rb-generate`) shows the Model steps; the What's new clusters sit on the Learn ribbon. The P6 and Spider "Solvarium > Mode…" routes open the Mode switch and stay on the open screen (was the empty `#tab=mode` page). `panels.js` GROUP_TABS matches the groups again.
- Deviations from the blueprint, on purpose: Learn lists How it works before Tutorials (Tutorials draws no ribbon, landing there hid the What's new buttons); `didUpdate.js` newTab left for stage 1b; Guided review from Drag, Validation or PlanLab parity opens the Diagnose step.
- Verified: test-nav-ia 180, test-ws-w2 362, test-mode-tab 49 (was red on main), test-ribbon-model, test-style-bars (56 toolbars, 288 buttons, unchanged), test-surface, test-ids, test-did-update, test-whatsnew 66, test-ci-suites, render suites (blank-gantt, rtl, pl2-schedule 162), i18n parity rows, check-dead, vite build, single-file size. Browser: `test-nav-ia-ui.mjs` 132 PASS, 0 FAIL, 0 SKIP at 1440 and 1280 px against the built app (same suite on the old app: 86 PASS, 36 FAIL). Builder's parallel run of every suite: 651 of 658; the 7 red also fail on a clean copy of the previous main (acumen-risk-golden, jsx-literals, ws-c07, ws-c01 timing, p6-dates, safe, shell: ganttView.js 802 lines).
- Not verified: ten browser suites edited for the new controls were not run (test-fuse-ribbon-ui, test-ws-w2-ui, test-model-ui, test-spidermode-ui, test-acumen-risk-ui, test-edition-gating-ui, test-whatsnew-ui, test-craft-shell, test-review-ux, the ribbon-menus browser part); dark mode, 1024 and 390 px, keyboard-only and a screen reader on the real app; the flat tab row layout in a browser. Known: at 1280 px the Generate step strip clips its last tools.
- Open next: stage 1b (page tabs) and the twelve packages built in parallel (see docs/plans/nav-merge/ and the next section).
