# Handoff: Home tab and Assist lab (live state)

Roadmap: `docs/roadmap/home-tab.md`. PRD: `docs/requirements/home-tab.prd.md`.
Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA, version 4, boards HM01 to HM15. HM01 to HM08 and HM15 have Before and After.
Canvas source, B1 source and Milestone references are in the repo: start at `docs/design/home-tab-canvas/README.md`. It has the start check, the publish call, the fallback when publish fails, and the owner's rules.

| Step | State | Evidence |
|---|---|---|
| PRD | done, settled to canvas v3 | 52 rows, HOM-001 to HOM-114, B1 mapping table. Rows not on the canvas are marked |
| Canvas | version 4 published 2026-11-02 | `build.mjs` then `render.mjs`: `errs []`, no overflow, no broken image; every HM15 view checked for sideways overflow; renders read by eye |
| 1 Owner approval | done 2026-11-02 | Owner approved canvas version 4 as drawn, the three HM15 points included: items map to `commands.js`, New project stays as the menu bar action, Alerts stays in the side menu |
| 2 Tab, page shell, menu bar | done 2026-11-02 | `test:home-tab` (core, strings, wiring), `test:home-tab-ui` 25/25 on the dev server, `test:ws-w2`, `test:nav-mode`; `test:ws-w2-ui` fails only the three checks that fail on main |
| 3 Composer and Send | done 2026-11-02 | `test:home-composer`; a question sent on Home lands in the Assist thread (UI test). Stop (HOM-014) on Home and Assist through a turn token (`agent/turn.js`), Retry (HOM-062) when no answer comes: done 2026-11-02 |
| 4 Start from and Recent | done 2026-11-02 | `test:home-starts`; starts run, health/critical/summary send the preset in a new Assist chat, cards and table match Projects, thumbnails drawn from the latest version's dates. Demos fill a short list, tagged Demo (HOM-031): done 2026-11-02 |
| 5 Dropzone and import | done 2026-11-02 | `test:home-drop`; B1 Dropzone vendored to `app/vendor/yravg-b1/components/dropzone.t1.jsx` (React 18), every guard extension incl. .sprj, Cancel leaves the project unchanged. Check inside the composer (HOM-023), composer drop highlight below 1100 px (HOM-080), Recent folds while reading (HOM-022): done 2026-11-02 |
| 6 Errors | done 2026-11-02 | `test:home-import`; failure panel inside the composer with role=alert, Try another file, Retry, Copy details, no toast on Home (HOM-060), one message per guard case (HOM-061), Skedy · Rules chip after a provider failure (HOM-063). `test:home-tab-ui` 130/130 |
| 7 to 12 Build | open | step 7 (no project) next |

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

## Step 2 notes (2026-11-02)

- Core `app/src/workspace/logic/homeMenu.js` (menu model, item state, width fold, greeting, context line, side schedules); view `app/src/views/HomeTab.jsx`, lazy; strings `app/src/i18n/ws/home.js`.
- `home` is the first main tab and the first group; `#tab=home` is Home (the old alias to Projects is gone); a fresh start opens Home, a deep link keeps its screen.
- On Home the ribbon row, document row, unsaved banner, Navigator, right dock and bottom panel do not render; their stored state is untouched. Quick pins move to the title row there.
- "No project" on Home means no active Projects version and no loaded schedule with activities (HOM-040; built-in start plan with activities counts as open so chip and tiles stay aligned).
- Twelve groups: the compact tab row now holds up to 1599 px (`design/b1.css`), so 1500 px does not overflow.
- Not yet: Cards or Table in the View tab (step 4), the Notification Stack and other B1 pieces (steps 5 and 11), New chat opens Assist (a fresh session there is step 3).

## Owner decisions open (2026-11-02)

- HOM-062 reading: a provider error that the rule engine then answers counts as answered, so Retry shows only when no answer comes at all. The PRD acceptance line expects Retry after any provider error. Confirm the reading or ask for Retry there too.
- HOM-043 with demos: on an empty store "No schedules yet" still shows, and the demo cards fill below it. Hiding the panel when demos fill would change HOM-043.
- HOM-024: the sheet picker, Spider login and mapper keep working from Home but are not re-run by the browser test.
- After Dismiss of a failed import, the vendored Dropzone keeps the failed row until Clear or Remove.
- Engine baseline: `docs/handoff/engine-options-clash.md` (12 offshore fixture results differ, finish unchanged; recapture needs the owner's machine and sign-off).
- Bundle budget (owner: run the five-step plan, keep 950 KB): done 2026-11-02, initial JS 1676 -> 1278 KB gzip (i18n split and lazy Indonesian, command system, WindowHost and HelpHost, Monte Carlo setup and Select fields, GanttTab). The plan itself tops out near 1090 KB. Left for 950: the scheduling path structures/filterBuilder -> tableEngine (~200 KB), the Gantt state mixins (~110), the agent mixins (~140, agentVals draws the header chip and Home composer at first paint), en.js by area (77), feature descriptors (61), io/spider.js (imported by ~20 core modules). Each needs a structural change, not a lazy import. Owner decision 2026-11-02: budget set to 1300 KB in `test-perf-budget.mjs` (green at 1278; reason and measured load times in the test), target stays 950. Step-down rule: each structural split above lowers the budget to the new measured size plus about 2 %, never raised without the owner. Performance effort goes to Rust for the engine and heavy maths in a worker (engine-rs, solvarium-wasm, engineApi.js fallback), not to a Rust/WASM UI rewrite.

## Known limits

- Arabic right-to-left has a PRD row and no board.
- The road demo count on the boards, 17, is confirmed by the Gantt footer of that demo. The Projects page does not show that figure, so confirm it when the row is built.
- `docs/registry/features.json` has no record yet. Add it when step 2 gives the tab an id and code.
- B1 components are unproven on React 18.3.1. Check each one when it is vendored.
- A comment store and a usage count do not exist. Three components wait for them.
- A cloud session has no `E:/dev/yravgUIUX`, no Milestone on :55105 and no `AIRL_P6_DIR` fixtures. `docs/design/home-tab-canvas/` replaces the first two. Fixture checks skip by design.
- Step 5 and step 11 vendor B1 from `docs/design/home-tab-canvas/b1-src/`, so they also work in a cloud session. Its `README` names the commit.

## Next step

Step 6 of `docs/roadmap/home-tab.md` (errors, HOM-060 to 063), then the open items of steps 3 to 5 listed in the table. `test:home-tab-ui` holds 83 checks over steps 2 to 5 (dev server).
