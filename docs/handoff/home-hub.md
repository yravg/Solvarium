# Home as hub: live handoff

PRD: [../requirements/home-hub.prd.md](../requirements/home-hub.prd.md) (HUB-, SES-, MOD-, X- rows). Branch `claude/home-hub` (starts at 6789e2c, on top of the Home tab work of PR 17). Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA, version 5.

## State (2026-11-02)

Phase 0 (design) done, waiting for the owner. No app code yet: the owner rule is design first, build after approval.

| Phase | Scope | State |
|---|---|---|
| 0 | Canvas boards HM16 to HM18, owner answers Q1 to Q6 | boards published, owner review open |
| 1 | Work pane HUB-001 to 008, HUB-010, HUB-024 | waits for phase 0 |
| 2 | Catalogue HUB-020 to 023, Session rail SES-001 to 008 | waits for phase 1 and Q1 |
| 3 | SolvaMods MOD-001 to 008, Mods screen, Safe mode | waits for phase 1 and Q3 |
| 4 | P1 rows | waits for phases 2 and 3 |

## Canvas version 5

Three boards in a row right of HM15 (canvas note "Version 5: Home as hub"), each with Before views from the live app and notes citing PRD rows.

- HM16 Work pane (HUB-): Before New, Before a feature (Store floats over Home), Three tabs, Skedy opens it (catalogue answer + Open Calendars chip, pane resized to 760 px), New: Try it here, Too narrow (Q6), Needs a schedule (HUB-007), Load failed (HUB-008), 1024 px overlay.
- HM17 Session rail (SES-): Before (Assist history), Rail open, With work pane, Switch session, No model, Rail closed, 1024 px, Claude Code map (each Claude Code section to its Solvarium section and data source).
- HM18 SolvaMods (MOD-): Before (Store), Band + panel + status item + Skedy › From mods menu group, Slash commands, Mods screen with a contained crash, Safe mode, Install consent, Make a mod (P1), Manifest and flow.

How it was made: `docs/design/home-tab-canvas/build.mjs` (section "Version 5"). Before captures and pane bodies are the live dev server on 2 Nov 2026 with the demo Riverside Depot, `/api/auth/me` answered 404 (the app's no-API state). Pane bodies are the real windows (F85 SolvaHealth, F03 Calendars) captured at pane width with their title row cut. The page, pane frame, rail and mod views are HTML on the tokens. Verified: `build.mjs`, `render.mjs` (`errs []`, no overflow, no broken image) and every changed render read.

## Findings from the captures (input for phase 1)

- Calendars (F03) clips at 560 px and still at 760 px (interval fields). Q6's audit is needed before the pane ships; recommended default: a window below its minimum width opens as a float with a note.
- SolvaHealth (F85) with no project open shows the built-in sample as if it were the user's schedule. HUB-007 replaces that with "Needs an open schedule" in the pane.
- Today the New tab opens the What's new tour in the left panel beside Home; a feature opened from Home floats over it.

## Owner decisions open

Q1 rail on the right; Q2 pane on Home only; Q3 who installs mods; Q4 presets as built-in slash commands; Q5 locked add-ins in the catalogue; Q6 narrow windows. Each has a recommended default in PRD section 8. Also on HM17: section order (as Claude Code, or Changes first).

## Known limits

- The status-bar mod item on HM18 is drawn over the real capture (dashed outline says so).
- Numbers in the rail (context %, outputs, tasks) and the mod band text are a layout draft; the build reads them from the session, `buildGrounding` and `wsJobs`.
- The title row capture shows "Sonnet" on the No model view; only the composer chip was changed to Rules.
- Bundle: `test:perf-budget` is red before this work (1676 KB against 950 KB); the bundle plan on `claude/kind-lovelace-ipayzf` must land first, then each phase stays within it.
