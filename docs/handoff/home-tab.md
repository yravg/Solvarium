# Handoff: Home tab (live state)

Roadmap: `docs/roadmap/home-tab.md`. PRD: `docs/requirements/home-tab.prd.md`.
Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA, boards HM01 to HM07, each with Before and After.
The canvas working copy is session scratch: re-read the live canvas before any edit.

| Step | State | Evidence |
|---|---|---|
| PRD | done, awaiting owner review | this commit, 42 rows, HOM-001 to HOM-091 |
| Canvas | done, awaiting owner review | published 2026-11-02, every board and view rendered locally |
| 1 Owner answers and approval | open | Q1 to Q7 |
| 2 to 10 Build | open | nothing built |

## Decisions taken

- Home is a separate tab from Assist. `yravg/chat-tab` is a different effort and is not reused.
- Look: tokens of `app/src/styles.css`, not the Milestone palette. The star, the "works offline" pill and the Crafts banner of the reference are left out.
- Recent schedules is a table, because the Projects home rule says a preview never shows schedule data. Q2 asks the owner.
- Proposals are reviewed in Assist only. Q4 asks the owner.

## How the canvas was made

- Before: live :33033 at 1528 × 960 on the demo Riverside Depot, captured with Playwright on 2026-11-02. `/api/auth/me` was answered with 404 in the capture page, the app's own no-API state, as test scripts do. No sign-in was used.
- After: title row, rail and status bar are captures of the live app, with Home added to the page DOM of the throwaway capture only. The ribbon and document row were hidden there. The page body is HTML on the tokens.
- HM03 numbers, HM04 messages and HM05 text are real output of the app on the demo. The progress line and Copy details are design only.
- The Indonesian on HM07 is a layout draft, not reviewed copy.
- The tab row is under edit by another session, so its look on the boards may shift. Recapture before the side-by-side check.

## Open questions

Q1 to Q7 in the PRD, all for the owner.

## Known limits

- Arabic right-to-left has a PRD row and no board.
- The road demo count on the boards, 17, is the `activities` table of the Spider JSON. The Projects page does not show that figure, so confirm it when the row is built.
- `docs/registry/features.json` has no record yet. Add it when step 2 gives the tab an id and code.

## Next step

Owner reviews the canvas and answers Q1 to Q7. Then start step 2 of the roadmap.
