# Canvas boards: build the boards that differ

Goal: every screen on the Solvarium page of the design canvas matches the app, with no existing control lost.

Canvas: https://claude.ai/artifact/1MrkeNLectNJjwzs9nv3bv (page `solvarium`, boards S00 to S27). The page `schedmate` and the older canvas https://claude.ai/artifact/WH6FRrvEVi512rGZbHLDRW stay as they are.

## Gap at the start (2026-11-02)

PRD `docs/requirements/planlabai.prd.md`: 232 of 272 done, 35 partial, 5 missing (OPT-004, RSK-003, SEC-005, SEC-009, NFR-006).
Layouts: 5 close (S01, S04, S15, S17, S22), 16 differ, 5 need a live run (S02, S11, S12, S23, S26), 1 has no screen (S24).
Not in `app/src`: "Skedy", "Skill lab", "View AI summary", "Reading the schedule".

## Steps, in order

Each step is one commit, with a failing test first. Accept when the board's layout matches, the screen suite and `test:surface` pass, and the global checks pass.

1. New tab: 1, 3, 5, 7 days, tick and tour (added by the owner).
2. Harbour Viaduct sample on the demos shelf.
3. Demo pack: every demo shows every feature unless the demo states a scope. Seed baseline, scenarios, alerts (`ext.F76`), risks.
4. S05 + S19 Alerts.
5. S03 Changes.
6. S13 Optimize / F80.
7. S10 time-location (chainage from / to on Harbour Viaduct).
8. S07, S08, S27 skills.
9. S14 wiki.
10. S16 import.
11. S21 admin.
12. S06, S20 risk; S18 drag; S25 reports; S09 models. These overlap the main-pages wave (`docs/roadmap/main-pages-ui.md`): check that wave's state first.
13. Run S02, S11, S12, S23, S26 live and judge them. Decide S24.
14. Update the canvas status from the real app.
15. Skedy (S24 and the boards that show it). Accept: the answering assistant is Skedy in the UI; only Skedy answers unless the user @-mentions an agent; a finished reply names its worker; the Agent team window F183 opens from the Agent page; a proposal shows "Agents propose, Skedy merges, you accept"; model args still pass `normalizeArgs` then `resolveEditIntent`. A specialist is a name for real tools of `agent/tiers.js`. A multi-agent run is out of scope until a backend exists.

## Global checks for every board

No control removed for looks. A colour that carries data meaning stays. Before / After on the board. Each page at 1024 px, with longer strings, by keyboard, and with no project open.

## Open questions

- PRD codes for commits: the Hub is offline, so cards cannot be claimed until the owner authorises `yraverage-hub` through /mcp.
