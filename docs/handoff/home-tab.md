# Handoff: Home tab and Assist lab (live state)

Roadmap: `docs/roadmap/home-tab.md`. PRD: `docs/requirements/home-tab.prd.md`.
Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA, version 3, boards HM01 to HM14. HM01 to HM08 have Before and After.
The canvas working copy is session scratch: re-read the live canvas before any edit.

| Step | State | Evidence |
|---|---|---|
| PRD | done, awaiting owner review | 48 rows, HOM-001 to HOM-113, B1 mapping table |
| Canvas | done, awaiting owner review | version 3 published 2026-11-02, all 16 boards and views rendered locally with no overflow or broken image |
| 1 Owner approval | in progress | Q1 to Q7 answered 2026-11-02, Q8 open |
| 2 to 12 Build | open | nothing built |

## Decisions taken

- Home is a separate tab from Assist. `yravg/chat-tab` is a different effort and is not reused.
- Look: tokens of `app/src/styles.css`, not the Milestone palette. The star, the "works offline" pill and the Crafts banner of the reference are left out.
- The owner answered Q1 to Q7, see the PRD. Main effects: opens on Home, cards with thumbnails plus a Table switch, Accept on both screens, greeting with name and random night lines.
- Q2 overrides the Projects home rule that a preview never shows schedule data, for Home only. Add the note to `app/src/design/DESIGN.md` when HOM-031 is built.
- Dropzone: the registry names are wrong for B1 (`r/dropzone-clean.json` 404, `r/dropzone.json` is the classic one), so the source is `dropzone.t1.tsx`, vendored.
- Assist is the lab: five sub-screens, nothing removed. 61 of 69 B1 components are placed.

## How the canvas was made

- Before: live :33033 at 1528 × 960 on the demo Riverside Depot, captured with Playwright on 2026-11-02. `/api/auth/me` was answered with 404 in the capture page, the app's own no-API state, as test scripts do. No sign-in was used.
- After, HM01 to HM07: title row, rail and status bar are captures of the live app, with Home added to the page DOM of the throwaway capture only. The ribbon and document row were hidden there. The page body is HTML on the tokens.
- HM01 to HM07 use real captures of the B1 Dropzone. Its text was changed to schedule names in the DOM of the catalogue page before capture.
- HM08 to HM14 use real renders of the B1 components from https://uiux.yraveragehub.io/components/ with `style=clean&tpl=1`, Neutral, light, trimmed of whitespace. They still hold catalogue sample text. HM08 says so.
- HM03 numbers, HM04 messages and HM05 text are real output of the app on the demo. The progress line and Copy details are design only.
- The road demo card has no Gantt in its default view, so its thumbnail is its table rows. HOM-031 draws thumbnails from data.
- The Indonesian on HM07 is a layout draft, not reviewed copy.
- The tab row is under edit by another session, so its look on the boards may shift. Recapture before the side-by-side check.

## Open questions

Q8 in the PRD, for the owner. Q7 was read as: Home is the first screen and leads the Plan ribbon, and the Plan tab still opens Projects. The owner should confirm that reading on review.

## Known limits

- Arabic right-to-left has a PRD row and no board.
- The road demo count on the boards, 17, is confirmed by the Gantt footer of that demo. The Projects page does not show that figure, so confirm it when the row is built.
- `docs/registry/features.json` has no record yet. Add it when step 2 gives the tab an id and code.
- B1 components are unproven on React 18.3.1. Check each one when it is vendored.
- A comment store and a usage count do not exist. Three components wait for them.

## Next step

Owner reviews the canvas, confirms Q7 and answers Q8. Then start step 2 of the roadmap.
