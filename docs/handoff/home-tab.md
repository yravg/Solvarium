# Handoff: Home tab and Assist lab (live state)

Roadmap: `docs/roadmap/home-tab.md`. PRD: `docs/requirements/home-tab.prd.md`.
Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA, version 4, boards HM01 to HM15. HM01 to HM08 and HM15 have Before and After.
Canvas source, B1 source and Milestone references are in the repo: start at `docs/design/home-tab-canvas/README.md`. It has the start check, the publish call, the fallback when publish fails, and the owner's rules.

| Step | State | Evidence |
|---|---|---|
| PRD | done, settled to canvas v3 | 52 rows, HOM-001 to HOM-114, B1 mapping table. Rows not on the canvas are marked |
| Canvas | version 4 published 2026-11-02 | `build.mjs` then `render.mjs`: `errs []`, no overflow, no broken image; every HM15 view checked for sideways overflow; renders read by eye |
| 1 Owner approval | waiting on the owner | Q1 to Q8 answered 2026-11-02. Version 4 waits for review: HM15 tabs and items, the Alerts group, the open points below |
| 2 to 12 Build | open | nothing built |

## Decisions taken

- Home is a separate tab from Assist. `yravg/chat-tab` is a different effort and is not reused.
- Look: tokens of `app/src/styles.css`, not the Milestone palette. The star, the "works offline" pill and the Crafts banner of the reference are left out.
- The owner answered Q1 to Q8, see the PRD. Main effects: opens on Home, cards with thumbnails plus a Table switch, Accept on both screens, greeting with name and random night lines.
- Q7 is final: the Home tab opens Home, the Plan tab opens Projects. The earlier idea of listing Home in the Plan ribbon is dropped.
- Q8 is final: run log first, and labelled sample data for the showcase until a logged run replaces it (HOM-113, HOM-114).
- Home gets its own menu bar (HOM-007 to 009). The owner named milestone.yraveragehub.io as the level of detail. The live site was read on 2026-11-02: its detail is the Ribbon of 13 tabs, plus the Home top bar and side menu. The proposed Solvarium tabs are in HOM-007, and every item must be a real `cmdRegistry` command. Board HM15 confirms them with the owner.
- Q2 overrides the Projects home rule that a preview never shows schedule data, for Home only. Add the note to `app/src/design/DESIGN.md` when HOM-031 is built.
- Dropzone: the registry names are wrong for B1 (`r/dropzone-clean.json` 404, `r/dropzone.json` is the classic one), so the source is `dropzone.t1.tsx`, vendored.
- Assist is the lab: five sub-screens, nothing removed. 61 of 69 B1 components are placed.

## PRD rows changed to match canvas v3

- HOM-010 the hint line. HOM-020 a drop anywhere counts, the page fades. HOM-022 progress sits in the Dropzone row, not the composer. HOM-030 the More in Assist link. HOM-050 the Dropzone folds with Start from. HOM-060 the Dropzone folds with the error panel. HOM-080 no Dropzone at 1024 px, as on HM07.
- The canvas shows no drop highlight at 1024 px. The PRD gives it to the composer. Show it on the next board pass.
- The HM07 Indonesian view says "All projects" where the rest say "Go to Plan". The PRD keeps Go to Plan. Fix the board.
- HM09 says the Toaster shows failed imports, and HOM-060 says no toast on a failure. The PRD keeps HOM-060. Fix the caption.
- Five HM09 pieces have no place on a page board. HM15 places them.

## How the canvas was made

- Before: live :33033 at 1528 × 960 on the demo Riverside Depot, captured with Playwright on 2026-11-02. `/api/auth/me` was answered with 404 in the capture page, the app's own no-API state, as test scripts do. No sign-in was used.
- After, HM01 to HM07: title row, rail and status bar are captures of the live app, with Home added to the page DOM of the throwaway capture only. The ribbon and document row were hidden there. The page body is HTML on the tokens.
- HM01 to HM07 use real captures of the B1 Dropzone. Its text was changed to schedule names in the DOM of the catalogue page before capture.
- HM08 to HM14 use real renders of the B1 components from https://uiux.yraveragehub.io/components/ with `style=clean&tpl=1`, Neutral, light, trimmed of whitespace. They still hold catalogue sample text. HM08 says so.
- HM03 numbers, HM04 messages and HM05 text are real output of the app on the demo. The progress line and Copy details are design only.
- The road demo card has no Gantt in its default view, so its thumbnail is its table rows. HOM-031 draws thumbnails from data.
- The Indonesian on HM07 is a layout draft, not reviewed copy.
- The tab row is under edit by another session, so its look on the boards may shift. Recapture before the side-by-side check.

## Canvas version 4 (2026-11-02)

- HM15 added: six menu tabs (File, Connections, Skedy, View, Help, Quick access), side menu, First run, Nothing open, 1024 px, and a Command map that names the command of every item. It sits beside the cover and the Index.
- The five HM09 pieces are placed on HM15: Smart Recommendation under the composer, Setup Guide and Progress Tracker on first run, Tips Panel when nothing is open, Notification Stack in a new side menu group "Alerts and what is new".
- HM07: a Drop view (the composer takes the highlight at 1024 px), the Indonesian view gains Recent as Table with Go to Plan, and the greeting has the name.
- HM08 note now reads HOM-112 and HOM-114. HM09 Toaster caption matches HOM-060. HM11 to HM13: "Sample data" label on the 16 run log pieces; comment and usage pieces keep their EmptyState.
- The Index grows with the boards. Before this, its fixed height clipped HM13 and HM14.

## Open points for the owner on HM15

- HOM-007 says every item calls a `cmdRegistry` command. `app/src/workspace/logic/cmdRegistry.js` is the Spider script registry. The UI command list is `commands.js` (`buildCommands`, F28), and HM15 maps to it. Confirm, then fix the HOM-007 wording.
- No palette command exists for New project (`menuBar.js` action `new-project`), New chat (Assist) or Templates. HM15 marks the first two amber and leaves Templates out of Places.
- Alerts is a side menu group that HOM-008 does not list. Confirm or move it.

## Known limits

- Arabic right-to-left has a PRD row and no board.
- The road demo count on the boards, 17, is confirmed by the Gantt footer of that demo. The Projects page does not show that figure, so confirm it when the row is built.
- `docs/registry/features.json` has no record yet. Add it when step 2 gives the tab an id and code.
- B1 components are unproven on React 18.3.1. Check each one when it is vendored.
- A comment store and a usage count do not exist. Three components wait for them.
- A cloud session has no `E:/dev/yravgUIUX`, no Milestone on :55105 and no `AIRL_P6_DIR` fixtures. `docs/design/home-tab-canvas/` replaces the first two. Fixture checks skip by design.
- Step 5 and step 11 vendor B1 from `docs/design/home-tab-canvas/b1-src/`, so they also work in a cloud session. Its `README` names the commit.

## Next step

Owner reviews canvas version 4, HM15 first, and answers the three open points above. Then fix the HOM-007 wording, mark the HM15 row of "Needs a board before build" in the PRD as done, and start step 2. No app code until the owner approves.
