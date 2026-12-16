# Three defects from the 13 Dec 2026 review of the live site

## Continue prompt

> Repo yravg/yravgSolvarium, branch `fix/aside-review-defects` (rebased onto `origin/main` `8900a6295`, PR open). Read `docs/handoff/aside-review-defects.md` first. Next step: review and merge the PR when approved. Checks: on Node 24 from `app/`, `npm run test:fast`, `npm run test:design-tokens`, `npm run test:rules`, `npm run typecheck`, `npm run build`, and with a dev server (`SOLV_API_URL=http://127.0.0.1:1`) `UI_URL=http://127.0.0.1:<port> node scripts/test-aside-defects-ui.mjs` (19/19, 0 page errors, 0 console errors).

Source review (owner's machine, not in git): `~/Documents/AsideReviews/solvarium-2026-12-13/report.md`, `shots/`, `aside-run-log.md`. Before and after screenshots from this fix: `~/Documents/AsideReviews/solvarium-2026-12-13/fix-shots/` (`before-*.png`, `after-*.png`). Rebuild them with the UI script above, adding `SHOTS=<folder> LABEL=after`.

## Status

| # | Defect | Reproduced | Root cause (origin/main 7fbf67e04) | Fix | State |
|---|---|---|---|---|---|
| 1 | Home Start-from tiles Schedule health, Critical path and Schedule summary show "Needs a schedule" while the chip names an open schedule | yes (before: tiles `aria-disabled` with the start plan open) | `app/src/views/HomeStarts.jsx:28` reads only `projActive()` (a stored Projects version). The Home chip, the Analyze panel and the menu bar use `HomeTab.jsx` `ctx` (`homeMenu.js openOf`, plus the open `app.project` fallback). The unsaved start plan (live: "New project · 3 activities"; locally the built-in sample) counts for the chip but not for the tiles | `HomeTab` passes its `open` to `HomeStarts`. `homeStarts.js startList` adds `fix: 'ws.home.open_demo'` to a disabled start. When a start is disabled, an "Open a demo" link follows the tiles and runs `openDemoProject` | done |
| 2 | Browser Back skips screens | yes. Home > Learn > SolvaCost > Gantt, then Back left the app (`about:blank`). On the live site it lands on whatever hash was typed earlier (in the review, How it works). The in-app Back went to Home and skipped SolvaCost | `app/src/state/viewUrl.js:51` writes every view with `replaceState`, so no screen ever adds a browser entry. The in-app history has a second cause at `app/src/workspace/quick/QuickCore.jsx:201`: any tab change within 1.5 s of a ribbon group click was flagged a pass, so the item picked right after the group click was flagged too and the next screen replaced it | `viewState.js urlStep`: a new screen (tab) is one `pushState`. Any other change (project, columns, sort, `r=` window, thread) and the first write still use `replaceState`. The screen a group click lands on is a pass, and the next screen within `PASS_MS` (8 s, `history.js`) replaces it, as the in-app Back does. The group-click mark is now used once (`_urlNavUsed` in `viewUrl.js`, `_navPassUsed` in `QuickCore.jsx`), so only the landing screen is a pass. Back from Gantt lands on SolvaCost in both | done |
| 2b | Browser Back jumps to an unrelated project (write review, `~/Documents/AsideReviews/solvarium-write-2026-12-13`, shots 37 and 38: Gantt, then the Resources window, then Back landed on another project's Contract) | Partly covered by 2. Not yet fixed: A Gantt > A Home > open B (Home card) > B Gantt + Resources (F17), then Back went B Dash, A Gantt, A SolvaCost. The project switch had replaced A Home, and the entries came back out of order. In the review the old entry came from a hash typed earlier | Opening another project or version on the same screen used `replaceState` (urlStep looked only at the tab). While Back applied an entry, its half-applied views (new tab with the old project) were written as well | `urlStep`: another project or version is one pushed entry and never a pass, matching the in-app "Update N opened" step. The first project opened still replaces. `viewUrl.js _onHash` pauses writes while an entry opens, then settles it with one replace. Now Back from B Gantt + F17 goes B Dash, A Home, A Gantt. Before: 16/18, after: 18/18 | done |
| 3 | Navigator saved filter "My activities" greyed with no reason | yes. The title was the generic "No activity matches this now" | `app/src/workspace/shell/NavBody.jsx:81` gives every empty chip the same text. Also `NavBody.jsx:262` reads `teamState().me.name`, but the team was only loaded when F89 opened, so a signed-in user had no name and the chip could never work | Smaller fix: keep the chip disabled and give the reason with the way to enable it. `navFilters.js quickWhy` returns `q_mine_user` (sign in first), `q_mine_obs` (no OBS node names you: set the person on an OBS node in View > Diagrams, OBS chart, and give it resources) or `q_mine_res` (your node's resources do no activity). The Navigator also calls the idempotent `app.teamLoad()` on mount, so a signed-in user's name is there | done |

## Tests added

- `app/scripts/test-home-starts.mjs`: a disabled start carries `fix: ws.home.open_demo`, a live start carries none, and the string exists in every language.
- `app/scripts/test-ws-pls.mjs`: 10 `urlStep` checks (3 for project and version switches) (replace on the same screen, on the first write, after the pass window, and for a stale group click; push for a new screen; the pass screen is replaced).
- `app/scripts/test-v3-navfilters.mjs` (runs in `test:ws-w2`): `quickWhy` for no user, no OBS node, a named node without resources (case and spaces ignored), the enabled path through `quickIds`, and other chips.
- `app/scripts/test-home-tab-ui.mjs` step 4: the start plan makes the tiles live. A schedule with no activities disables them and offers Open a demo.
- `app/scripts/test-aside-defects-ui.mjs` (new, `npm run test:aside-defects-ui`, listed as UI in `ci-suites.mjs`): all three flows at 1440x900, plus 2b, Back across two projects. Before: 6/12 (every defect fails). After: 19/19, 0 page errors, 0 console errors, `scrollWidth 1440 <= 1440`.

## Decisions

- HOM-040 (resolved): reworded across `docs/requirements/home-tab.prd.md`, `docs/requirements/prd-record.json`, `docs/requirements/PRD-RECORD.md`, `docs/handoff/home-tab.md`, `docs/design/home-tab-canvas/build.mjs`, `docs/design/home-tab-canvas/project/HM06-no-project.dc.html`, `app/src/workspace/logic/homeMenu.js`, and `app/scripts/test-home-tab.mjs` so the built-in start plan with activities counts as an open schedule and header chip + Home tiles stay aligned.
- Browser history: an in-app Back now adds a forward browser entry, because it is a screen change written with `pushState`. Recommendation: keep it. Browser Back then retraces the screens the user saw.
- The disabled My activities chip is still a disabled `<button>`, so keyboard users cannot focus it to read the title. This is unchanged from before. Recommendation: if wanted, move the quick chips to `aria-disabled` across the board in one change.

## Known failures not caused by this branch (pre-existing on `origin/main` `8900a6295` from PR #40 `6a047cf5b`)

- `npm run test:fast` (Node 24): 705/708 pass (including `built-app-smoke`, `test:rules`, `test:engine-rs`, `test:licences`, `test:plg-schema`, `test:ws-w2`, `test:surface`, `test:home-tab`, `test:home-starts`, `test:ws-pls`). The 3 remaining failures are from PR #40 (`6a047cf5b`) on `origin/main`:
  - `dead`: unused export `src/workspace/logic/ganttCmds.js:displayedText`
  - `shell`: `src/state/ganttView.js` is 880 lines (> 800 line limit)
  - `css-raw-ratchet`: `workspace/quick/quick.css` font-size px count 20 -> 21

## Not checked

- The live site itself. Nothing is deployed. All proof was taken on a local Vite dev server with the accounts API pointed at a dead port (`SOLV_API_URL=http://127.0.0.1:1`), so the app opens without sign-in.
- A real signed-in user with an OBS node on the live desk. That path is covered by the unit test and by `teamSet` in the UI script.
