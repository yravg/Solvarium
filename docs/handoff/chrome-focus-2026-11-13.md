# Focus and Home chat space (2026-11-13)

Owner asked for more Home / Assist chat area (Claude Code / Threads), a hide/expand top bar, a clearer open-project pill, and a Focus control. Hub CLI was removed the same day.

On `main` through `3a3a37676`. Desk: http://100.108.253.30:33033. Production https://solvarium.yraveragehub.io is still an older bundle (`index-C_QSqJN0.js`); Focus is not there until a deploy of current `main`.

## Shipped

Focus (Ctrl+Alt+F) is a labelled button on the title bar; when the title row is hidden it sits on the tab row (and on the P6 / Spider menu bars). It remembers `airl.ws.focus.v1`. Tabs stay. Esc or the button leaves Focus. A chevron folds only the title bar (`airl.ws.chromeMin.v1`). Do not use F11 (Main / Projects).

Home thread: full-width column, chat list as a rail (stub + peek in Focus), two-line last-turn preview, Archived + Restore, taller composer (shorter default in Focus), log owns scroll. Assist: last-turn preview, Archived + Restore, Focus folds rails and hides extras (Thread / Network stay). Project pill ellipsizes up to 280 px.

Tickets T-CHROME-01..21 and T-U09-01, T-TASTE-03 are done. Hub CLI (`hub.mjs`, `board_claim`) is gone; file claims stay on `node tools/coord.mjs`; `--card` is a local label.

## Open

| Code | What |
|---|---|
| T-CHROME-22 | Production still the pre-Focus build. Needs a deploy of current `main`. |
| T-TASTE-01 | Owner skip: native confirm, treegrid U02, Ribbon U02. |
| T-TASTE-02 | Owner skip: Acceleration scrim, Fuse hex, PlanLab/Simulate series, 8.5 px headers. |
| T-TASTE-04 | Owner skip: SCH-05, SCH-08, Diagnose check order. |

Verified on the desk (Vite) and Node suites (`test-home-tab`, `test-home-chat`, `test-ws-w3`, `test-whatsnew`, `test-coord`). No browser tools this wave. Playwright `test-ws-w3-ui` Focus checks were updated to keep the tab row but not run here (needs a UI server).
