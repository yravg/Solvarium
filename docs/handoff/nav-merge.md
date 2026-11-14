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
