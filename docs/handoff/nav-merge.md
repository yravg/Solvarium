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
