# Handoff: Google Drive and Google Sheets (GDS)

Roadmap: [docs/roadmap/google-drive-sheets.md](../roadmap/google-drive-sheets.md). PRD: [docs/requirements/google-drive-sheets.prd.md](../requirements/google-drive-sheets.prd.md).

Updated 2026-11-05 (canvas v2).

## Decisions (decided overnight by lead, owner to confirm)

- D1: the client id and the Picker key come from the build env: `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_API_KEY` in `app/.env.local` (never committed). Without them F188 says so and every Google button stays off. The owner still has to register the Google Cloud project, consent screen and allowed origins (localhost:33033, live host).
- D2: browser-only tokens (Google Identity Services token client). No server secret, no stored token; the token lives in the F188 module for the tab session.
- D3: Sheets sync lives in its own window F188 "Google Drive and Sheets", opened from Home > Connections > Google. No existing control moved or removed.

## Status

| Step | State | Evidence |
|---|---|---|
| 0 Owner decisions D1-D3 | decided overnight, owner to confirm | this file |
| 1 Canvas | done (v2) | https://claude.ai/artifact/VwhpyrwrXga9RiMWy4tNw1 version 1793822687-5160. Owner said v1 was not good: it failed every board-anatomy check (0/4 lint). v2 source `docs/design/gds-canvas/build.mjs` (kit from alice-canvas): cover, index, GD01-GD05, Before = real :33033 capture plus 3-4 drawn states each, NEW / PARTIAL markers, notes, four aside cards, reference strip; lint 5/5, render clean (no console errors, no broken images) |
| 2 Auth (connect, revoke, config gate) | done | `io/google/drive.js`, `test:gds` |
| 3 Open from Drive (Picker, import preview) | done | F188 Open from Drive, `app.importFile(..., { preview: true })` |
| 4 Save to Drive (new file or new revision) | done | `app.captureFiles` in `state/io.js` reuses the XER / P6 XML / MSP exporters |
| 5 Sheets push | done | `sheetCreate`, `tableOf` (ID, Name, Duration) |
| 6 Sheets pull with review | done | `diffSheet` / `applySheet`, tick rows, Apply through `api.commit` (undo, Spider sync) |
| 7 Recent Drive files on Home, Community Drive link (GDS-004, GDS-008) | done | GDS-004 recent strip (`pushRecent`, Home), GDS-008 link cards (`community/drive.js`); `test:gds`, `test:community-model`, `test:gds-ui` |
| 9-13 Canvas v2 build items | open | roadmap steps 9-13: GDS-007 Linked Sheet (new), F188 tabs + recent rows + Replace confirm, review table, GOOGLE group on Connections, Drive cards on Home |
| 8 Release items | done | What's new GDS-1, CHANGELOG, `test:gds` in CI |

Not verified against real Google (no client id on this machine): the Picker and token popups, real upload / Sheets responses. `test:gds` checks the request shapes on a fake fetch.

Known failures: none from GDS.

Owner action (open): register the Google Cloud project, consent screen and origins (localhost:33033, live host), set `VITE_GOOGLE_CLIENT_ID` and `VITE_GOOGLE_API_KEY` in `app/.env.local`, rebuild, try Open / Save / Send / Read on a real Drive; confirm D1-D3; review the canvas.

Canvas v2 notes: the reference strip uses a public Google Sheets page (cropped, gitignored `docs/design/gds-canvas/project/ref/`, recrop from a capture of the public Sheets API sample). No public source shows the Picker, the consent popup or the Drive file list without sign-in; each board says so in its caption. The capture came in the Chinese locale; a recapture with `locale: 'en-US'` timed out on 2026-11-05.

Next step: GDS-007 (Sheet link kept on the project, last pushed / pulled, conflict warning) after the owner's real-Google check.
