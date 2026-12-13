# Handoff: Simple mode (chat + tabs, Now ↔ Levelled)

Updated: 2026-12-13. MERGED: PR #38 into main as bfa14159f (owner approved merge + deploy). PR #37 shows merged too (its commits came in with #38); its branch is kept.

## Continue prompt

```
Repo: yravg/yravgSolvarium, branch feat/simple-mode (draft PR #38, do not merge without the owner; PR #37 untouched).
Stage 1 (board E verbatim on the read-only sample "Riverside Depot (canvas sample)") is approved. Stage 2 (board E on the
open project: cards from the schedule, Skedy's chat, Run -> changes -> Apply / Undo) is built: see "Stage 2" below.
Read first: docs/handoff/simple-mode.md ("Stage 2"), app/src/workspace/logic/simpleData.js, simpleRun.js,
app/src/views/simple/e/SimpleReal.jsx, realRun.js, tools/simple-e/ext.js (REAL mode), tools/simple-e/port.mjs (patch 12).
Never hand-edit app/src/views/simple/e/gen/* or the Simple-E token block in app/src/styles.css: change the canvas copy
(docs/design/pipeline-canvas-mockups.html) or tools/simple-e/ext.js / port.mjs, then `node tools/simple-e/port.mjs`.
Checks (from app/): node ../tools/simple-e/port.mjs --check ; npm run test:simple-mode ; npm run test:simple-real ;
  npm run test:rules ; npm run typecheck ; npm run test:design-tokens ; npm run build
Browser: SOLV_API_URL=http://127.0.0.1:9 npx vite --port 33071 --strictPort --host 127.0.0.1
  UI_URL=http://127.0.0.1:33071/ node scripts/test-simple-mode-ui.mjs    (real board on the demo, 1440 + 1024)
  UI_URL=http://127.0.0.1:33071/ node scripts/test-simple-real-ui.mjs    (first P6 file of app/library.local.json; SKIP without)
  APP_URL=http://127.0.0.1:33071/ node scripts/test-simple-mode-e.mjs     (sample vs canvas)
  APP_URL=http://127.0.0.1:33071/ node ../tools/simple-e/visual.mjs ; node ../tools/simple-e/deep-colours.mjs
Next: merged (bfa14159f). Open: production did not update, see "Merge to main and deploys" below.
```

## What it is

- A Simple | Full switch sits right after the Mode button in the top bar (`workspace/shell/SimpleSwitch.jsx`). Ctrl+Shift+M (Cmd+Shift+M on macOS) flips it. The choice is stored per user in the panels store as `header.simple` (sanitized to a boolean; default Full).
- Full is today's app. `App.jsx` returns `views/simple/SimpleShell.jsx` only when Simple is on; nothing else in Full's render changed except the switch in the header.
- Simple: quiet top bar (project name, the switch), Skedy's chat on the left (360 px, 300 px at a 1024 px viewport; tokens `--w-chat`, `--w-chat-narrow`), browser-style tabs on the right (Gantt, Resources, Reports by default; + opens Timeline, Dashboard, Data, Checks). Every tab has Open in Full, which switches to Full on the same view (`appStateFor` in `simpleMode.js`).
- Source chips under an answer open and close the references panel on the right.
- Levelling from the chat in Simple mode is a proposal: `state/agent.js` calls `simpleLevelPropose` instead of committing, and a Now ↔ Levelled tab opens next to the others with both plans side by side. Apply commits through the same `agentLevelCommit` the Full chat uses, with an undo step, closes the tab and shows the Gantt tab with an Undo button. Reject closes it and changes nothing. A proposal on a schedule that changed since is refused (stale), and a viewer cannot apply.
- A tab Skedy opened is held by Skedy ("Skedy is acting in this tab"); Take over gives it to the user (and stops a running turn), Hand back returns it.
- Open in Full on Now ↔ Levelled opens the new screen F208 (`features/F208.js`, `windows/F208Window.jsx`, locked in `app/scripts/fid-lock.json`), the same view with Apply / Reject.
- If something in Simple opens a floating window (`wsOpen`), Simple switches to Full so the window shows; Simple does not draw the window layer.

## Combined with #37 (Pipeline, F207), 2026-12-12

Owner choice: combine #37 (`claude/option-e-pipeline-canvas`) into this branch, #38 as base. #37's commits 2d4f69e89 and 7a90aad4a are merged unchanged (merge 2817b2e06).

- Owner decision (2026-12-12): option B, one app-wide switch. In app Simple the Pipeline (F207) is a tab (+ menu); in app Full it is a normal workspace window (float, drag, resize, dock, favourite star, `r=F207` link). #37's in-window Simple | Full switch, its full-screen overlay and placeholder, the chip's mode item, the Home-density default, `cleanMode` and its test, 8 strings and their styles are removed; the window deletes the old `airl.ws.F207.mode` key once (a user who stored it is not stuck). An earlier interim option C (Pipeline tab plus #37's own switch in Full, commit 2656e0470) is superseded.
- Changed in #37's files: `F207Window.jsx` (one layout, no overlay, no own switch; removes the old stored mode key), `f207.css`, `i18n/ws/pipeline.js`, `logic/pipeline.js` (no `cleanMode`; shared `csvCell` from `util/csv.js`), `features/F207.js` comment, `QuickCore.jsx` back to main's overlay line, `test-ws-pipeline.mjs` (cleanMode check dropped), What's new text. F208 now closes its window after Apply or Reject.
- Fixed on this side: a screen opened from outside the app (`airl-ws-open`) while in Simple was dropped, because only WindowHost listens; the Simple shell now switches to Full and opens it.

## Stage 1 (2026-12-13): board E verbatim on the canvas sample

Owner (13-Dec-2026): build stage 1 = the "E · Simple mode tab" board 100 % inside a selectable read-only sample project "Riverside Depot (canvas sample)" with Reset, its chat as history, every control working on the sample. Stage 2 (real data) not started.

How it is built (same approach as the Clausarium sibling, `tools/simple-e/` there, same canvas file byte for byte):
- `tools/simple-e/port.mjs` reads the canvas copy's own `<style>` and `<script>` and writes `app/src/views/simple/e/gen/engine.js` (the board script inside `createEngine(root, host)`, document listeners scoped to the mount) and `gen/simple-e.css` (scoped under `.sme`, every hex -> one of 99 `--sm-*` tokens in the generated block of `app/src/styles.css`). Labelled patches, each must match once; `--check` fails when the outputs are stale. The generated JS has no comment-only lines (the repo's comment ratchet); the board's one block comment credits Transformlite 0.1.0 (Apache 2.0) as the model for its charts / Template Store, no Transformlite code is in it (Q15).
- `tools/simple-e/ext.js` (appended in the factory) makes the static controls work on the sample: chat box and answers, Ask before changes, Allow / Deny, Take over / Hand back / Stop / Resume, trace .xlsx (app `writeXlsx`), report PDF (print window), one-file page download, Copy link, Rename, New tab page search / ask / starters / app views, project chip pick / Reset / leave, and the Gantt, S-curve and report tabs.
- `app/src/views/simple/e/SimpleSample.jsx` mounts the board, the real status bar under it, and draws the app's real `GanttTab` over the board's `.sme-xt` slot for the Gantt / S-curve tabs (the S-curve tab turns on the Gantt's real S-curve band).
- Sample state: `state.simple.sample` (+ `sampleGen` for Reset), stored as `header.simpleSample`; `?simple=sample` opens it from a fresh browser. Opening it loads the built-in Riverside dataset (`initDataset('construction')`, through `wsGuard` for unsaved work); `simpleSampleRO()` makes `gtIsViewer()` true and `wsCommit` refuse every edit with "…is read-only…". Your projects leaves: Full mode, the Projects page, a blank schedule. The board's layout key is `solvarium.simple.sample.v1`.
- Pickers: the board's project chip popover, the Projects page demo card ("Riverside Depot (canvas sample)"), and a button in the real-data Simple top bar.
- Wording: "Claude" only inside the sample (the canvas text); the real-data Simple shell keeps "Skedy" (Q2). The app status bar is the live bar (it says Skedy · Rules).
- Decisions applied (owner + recommendations): Q1 as recommended; Q2 Claude only in the sample; Q3 real Gantt / S-curve, Resources on the New tab page; Q4 canvas New tab page; Q5 Full = app unchanged, one switch; Q6 kept (see the "kept" row); Q7 PDF + .xlsx + one-file page; Q8 Share items work, "Who can open: Only you" stays as the canvas text (the sample is private to the browser); Q9 Rename renames the sample tab in place, Tidy up tidies, Duplicate / Pin show the canvas's sample toast only (open for stage 2); Q10 Ask before changes works on the sample, mic disabled ("Not built yet: dictation"); Q11 scoped `--sm-*` tokens; Q12 real status bar; Q13 Solvarium only; Q14 1024 rules as the canvas; Q15 no NOTICE (no code copied).
- Not in the sample on purpose: Undo after Apply, Now ↔ Levelled (F208) and the references panel act on real data; they stay in the real-data Simple shell, which stage 2 rebuilds from the board.

Evidence: see "Stage 1 checks" at the end.

## Stage 2 (2026-12-13): board E on the open project

Owner (13-Dec-2026): all of stage 2 at once: cards and wires only from schedule data that exists, "need attention" flags, Run that recalculates (CPM, levelling, checks) and shows the changes first, the project changing only on Apply with a snapshot and Undo, source files never written; the right pane working on real data; "Skedy" on real data, "Claude" only in the sample. Keep the stage 1 look.

How it is built:
- Simple mode on any project (not the sample) is `views/simple/e/SimpleReal.jsx`: the same generated board (`gen/engine.js`) mounted with a real host (`Board` and `RealView` are now exported from `SimpleSample.jsx`). The old PRD-built shell (`SimpleShell.jsx`, `SimpleChat.jsx`) is removed; `SimpleCompare.jsx` stays for F208.
- Data: `workspace/logic/simpleData.js` (pure, `test:simple-real`) reuses F207's `factsOf` / `chartsOf` / `buildGraph` and keeps a card only when the schedule holds its data: progress only with actuals, resource pool and levelling only with resources and demand, Cost and S-curve only with cost rates, Baseline only when the import found a baseline project, look-ahead only with activities in the next 21 days; no Monte Carlo or snapshot card (Run does not build them). What the file lacks is named on one "Not in this file" note. Flags: overloads on Level resources, failing DCMA checks, a late target finish. Chips, tabs (the S-curve tab only with costs), the report and the critical-path sentence come from the project.
- Run: `workspace/logic/simpleRun.js` (pure staged job, `test:simple-real`) + `views/simple/e/realRun.js` (app side). Steps: re-run the critical path (`schedule().cpm`), level resources (`schedule().levelAsync`, the app's own levelling incl. level-of-effort reservation and engine options), the DCMA checks (`runHealth`), compare with the schedule in force (`runChanges`). Each step runs to its end; Take over pauses before the next step (Hand back goes on), Stop drops whatever ends after it. The changes (finish, duration, overloads, activities that move) wait in the pinned summary with Apply / Side by side / Discard; Apply = `simpleLevelApply` (undo snapshot, then the chat's own level commit), Undo = `simpleUndo`, Side by side = F208 in Full. A schedule edited since the run is refused (stale). Nothing writes a file.
- The board (`tools/simple-e/ext.js` REAL mode, port patch 12): the chat goes to Skedy (`agentSend`, the thread is `v.agMsgs`), "Ask before changes" always asks on a real project, the project chip picks the sample or Your projects (Projects page), the Run strip and history record real runs, the pinned summary previews the selected card (the sample keeps the canvas rule: the agent's card), the pinned minimap's cards go to the card, + Chart offers the project's own charts, Templates / Bypass / Risk say "not built yet on a real project" (Risk opens F66 in Full), the invented "Worked for Ns" and "4 minutes ago" are hidden, every "Claude" becomes "Skedy". Layout key per project: `solvarium.simple.real.v1:<project key>`.
- Black circle (owner screenshot): the canvas's globe icon in the pinned header (`.pin .ph2 > svg`) has no size or stroke rule, so the SVG stretched to the card and filled black. Fixed in both sample and real board as a 14 px outline (port.mjs `FIXCSS`, an allowed departure from the canvas).
- Ctrl+Shift+M: the boards draw their own switch, so the shortcut lived only in the header switch; `useSimpleKey` (SimpleSwitch.jsx) now registers it in both boards too (it was also missing in the stage 1 sample).

Test project (owner did not name one): a copy of the newest monthly-update P6 XER of one of the owner's live projects (data date Dec-2026; its name stays out of git, see the data folder) in `~/.local/share/solvarium-preview/simple-stage2/data/` (read-only copy; not in git; the local `app/library.local.json` points the Project folders shelf at it). Why: of six candidate real files it has the newest data date and the most complete set (3,782 activities, 827 with actuals, 12 calendars, 4,324 links, 792 resource-loaded activities, DCMA results); none of the six has cost rates or a baseline project. On it: Cost, S-curve and Baseline are absent and named on the note; Run shows the real levelling failure (an activity needs 5 of a resource whose limit is 1, "it never fits") on the Level resources card and in the pane, nothing to apply. Coordinator decision (option A): prove Run -> Apply -> Undo with one ordinary in-app edit on the copy: the resource capacity raised in the Resource master table (F17) to 40 (the largest single demand, 25, plus 15 units that level-of-effort work reserves in the app's levelling); then Run levels (1480 d -> 1701 d, 1,750 activities move, overloads 15 -> 0), Apply levels the project, Undo puts it back. Cost, S-curve and Baseline cards are exercised on the demo (it has rates) and in `test:simple-real` (synthetic baseline meta).

### Stage 2 status and checks (2026-12-13, measured)

| Item | State | Evidence |
|---|---|---|
| Cards and wires only from data the schedule holds; missing sources named on a note | done | `test:simple-real` 43/43 (demo: Cost, S-curve present; synthetic bare file: progress, resources, levelling, cost, S-curve, baseline absent and named; baseline card only with a baseline project; every wire joins two drawn cards; report traces only drawn cards) |
| Need-attention flags (overloads, DCMA fails, late target finish, failed run steps) | done | UI tests: demo "2 need attention", real copy "4 need attention"; Level resources card shows the failure after Run |
| Run = real CPM, levelling, DCMA checks, compare; changes first; Apply with snapshot; Undo; Discard; Side by side (F208) | done | `test-simple-mode-ui` 64/64 (demo, 1440 + 1024: 93 wd unchanged after Run, Apply 107 wd, Undo 93 wd; Stop and Discard change nothing); `test-simple-real-ui` 28/28 (real copy, 1440 + 1024: levelling fails with the engine's reason, nothing to apply; capacity 1 -> 40 in F17; Run 1480 d -> 1701 d, 1,750 activities move, overloads 15 -> 0; Apply levels; Undo back to 1480 d) |
| Right pane: preview of the selected card with its real content, opens it, × closes, pinned toggle reopens, minimap goes to a card / fits, steps from the real run, Take over / Hand back / Stop control it | done | `test-simple-mode-ui` (every control at 1440 + 1024, 0 page errors, 0 overflow, chat / canvas / pinned summary do not overlap) |
| Black circle in the pinned header | fixed (sample and real) | UI test: icon <= 16 px, fill none; canvas tests: visual 0 diffs, deep-colours 11,438 element-states 0 differ (SVGs are not compared there) |
| Skedy on real data, Claude only in the sample | done | UI tests: no "Claude" on the real board; "Skedy waits" while you have control |
| Stage 1 sample unchanged | done | `test-simple-mode-e` 213/213 (one scenario moved: "drag a card" drags CPM, not DCMA, because at 1024 DCMA lies under the pinned summary where the fixed icon no longer covers the preview); `test:simple-mode` 53/53; `port.mjs --check` up to date |
| Gates | pass | test:rules, typecheck, test:design-tokens, test:jsx-literals, test:i18n-parity-rows, test:css-raw-ratchet, test:safe, test:product-names, test:dead, test:ci-suites, test:registry, test-whatsnew, build |
| Fast gate (`npm test`, 410 suites) | 408 pass | red: test:engine-rs, test:plg-schema (engine / plugin schema, files not touched; red on origin/main and at stage 1, see Known failures) |
| Preview | live | https://solvarium.tail314bf8.ts.net:8444/ (tailnet only; launchd `com.yravg.solvarium.preview-simple2`, `vite preview` on 127.0.0.1:33122 from `~/.local/share/solvarium-preview/simple-stage2/`, library = the copied XER). Projects > Project folders > open the copy, then Simple. Stage 1 stays on :8443. Stop: `launchctl remove com.yravg.solvarium.preview-simple2` and `tailscale --socket=$HOME/.local/share/ts-nodes/solvarium/ts.sock serve --https=8444 off` |

Deliberate differences and open points (stage 2):
- The finish on the cards (day grid: 19-Mar-28) and the status bar's P6 finish (20/03/2028 13:00 "+P6", the P6 minute CPM) differ on P6 files; the board shows the engine's day-grid CPM that Run recalculates. Recommendation: keep, or label the card "day grid".
- Monte Carlo, templates and bypass are not run from the board on a real project ("not built yet"; Risk opens F66 in Full). Duplicate / Pin in the More menu say the same. Rename renames the tab title only.
- At 1024 the tools row clips its last chip ("n need attention"), exactly as the approved sample does (canvas behaviour).
- `vite build` prints "dynamic import will not move module" notices for `state/team.js` -> `help/open.js` and `chat/digest.js` -> `logic/indicators.js` and a chunk-size notice; files not touched here.
- The real-file browser test needs the dev server (`window.__wsApp`); the preview was checked through the UI (Projects > Project folders > Simple > Run) at 1440 and 1024: 15 cards, 0 page errors, no overflow.
- Not checked: Windows, the Tauri window, a phone, a real AI model (Skedy answered on the rules route), a schedule with a baseline project or cost rates from a real file (none of the six candidates has them).

## Canvas board E: inventory and difference list (2026-12-12, before rebuild)

Source of truth: `docs/design/pipeline-canvas-mockups.html` (copy of the owner's "Pipeline Canvas Mockups.html"; sha256 b1c6c2a8…0d796, byte-identical to artifact e76ab67c version 1796968895-0ad4, so the download and the artifact do not differ). Open it in a browser, pick Solvarium, then "E · Simple mode tab"; "1024" switches width. Board code: `topBar` / `tbPops` / `REVL` (lines 682-723 of the file without its image line), `R.E` (850-867), `sidePanel`, `pinCard`, `sharePop`, `morePop`, `nodePop`, `ctxMenu` (883-933).

Screenshots (1440 viewport; the canvas frame is 1600 wide at "Full width"): `docs/handoff/simple-mode-shots/` — `canvas-E-simple-frame-1440.png`, `canvas-E-simple-frame-1024.png`, `canvas-E-whatchanged-1440.png`, `canvas-E-full-frame-1440.png` (canvas); `before-simple-1440.png`, `before-simple-pipeline-1440.png`, `before-simple-pipeline-1024.png` (app at 71d7030d4, the build on the :8443 preview).

Status (2026-12-12): inventory and questions only. Stage 1 was built on 2026-12-13: see "Stage 1" below and the updated inventory.

### Why it differs (root causes)

1. The Simple shell (`views/simple/SimpleShell.jsx`, `simple.css`) was built from the PRD wording ("chat left, browser-style tabs right") without this file. It was never compared with board E.
2. #37 built F207 from board E, including the slim top bar as a full-screen Simple overlay. Option B (commit 71d7030d4) removed that overlay and #37's own switch, and put F207 as one tab inside the PRD-built shell. So the slim bar's controls ended up inside the tab, under a second bar, and the shell bar lost them.
3. Both use the app's B1 tokens (Inter, `--accent` #0A7473, B1 greys) instead of the canvas colours (system-ui 13px, `--acc` #0f766e, `--line` #e6e8eb, `--ink` #1d2329 and the rest in the canvas `:root`).
4. Parts of board E were never built in either: the ebar row (chat toggle, title, •••, Share, pinned toggle, side panel toggle), Share and More menus, the New tab page, the agent ("Claude is working") card, the canvas-style chat composer, the status bar in Simple.

### Inventory (Solvarium, board E) after stage 1 (2026-12-13)

State: matched / still different / missing. Stage 1 rows open: none (row 3 differs by the owner's decision, Q5).

| # | Canvas element / behaviour | State | In the app (stage 1) |
|---|---|---|---|
| **Frame** ||||
| 1 | Simple: one slim top bar 46 px, no app ribbon, no left or right rails | matched | Board's own bar, 46 px at y=0; no `.ribbon`, no `.ws-rail` (test, 1440 + 1024) |
| 2 | App status bar stays at the bottom in Simple | matched | The real app status bar (`StatusBar`), 24 px at the bottom, DUR 93 wd / BAC / OVERLOAD / FINISH. It is the live bar, so it also shows today's cells the canvas picture predates (Feedback, Skedy · Rules) |
| 3 | Full: ribbon, rails and status bar return; the pipeline page inside with the address row and a second Simple / Full | still different (owner decision) | Full = today's app unchanged + the one app switch (Q5). Open in Full mode opens the Pipeline window F207; no canvas address row ("Back to Simple", "Run → report") and no second switch |
| 4 | Colours, font (system-ui 13px) and spacing from the canvas `:root` | matched | Canvas CSS ported, hex -> 99 scoped `--sm-*` tokens in `styles.css`; deep-colours 11,438 element-states, 0 differ |
| **Slim top bar** ||||
| 5 | Logo tile "S" + "Solvarium" (name hidden at 1024) | matched | Ported verbatim; parity test |
| 6 | Project chip "Riverside Depot · Data date 15-Jul-24 ▾" | matched | Ported verbatim; parity test |
| 7 | Project popover: title, sub, Open in Full mode, Copy link, Reset this layout | matched | Ported; the popover also picks the sample: Riverside Depot (canvas sample) · Reset the sample · Your projects |
| 8 | Simple / Full switch (`.msw`) | matched | Ported; switches the app between Simple and Full |
| 9 | Back, Forward, Run history | matched | Ported verbatim; parity test |
| 10 | Run history popover | matched | Ported verbatim; parity test |
| 11 | Search Ctrl+K + popover | matched | Ported verbatim; parity test |
| 12 | "Reviewed n/m" pill | matched | Ported verbatim; parity test |
| 13 | Run split button + ▾ menu | matched | Ported (sample run, as on the canvas) |
| 14 | Export icon + menu | matched | Ported; Report as PDF (print window), Trace to Excel = real .xlsx, Download this page as one file |
| 15 | ••• "What changed in this version (26)" with Show me | matched | Ported verbatim; parity test |
| 16 | Focus toggle | matched | Ported verbatim; parity test |
| **ebar** ||||
| 17 | Chat toggle | matched | Ported |
| 18 | Title of the active tab | matched | Ported; Gantt / S-curve / report tabs give their own title |
| 19 | ••• More menu | matched (2 items toast only) | Ported; Rename renames in place, Open in Full mode is real (Full + F207 window), Tidy up tidies. Duplicate as a new pipeline and Pin to the sidebar show the canvas's toast "(sample)" only: the sample has no pipeline object to copy or pin (Q9, decide in stage 2) |
| 20 | Share menu | matched | Ported; Copy link (`?simple=sample`), report PDF, trace .xlsx, snapshot to chat |
| 21 | Pinned summary toggle | matched | Ported |
| 22 | Side panel toggle | matched | Ported |
| **Chat** ||||
| 23 | Header "Chat" | matched | Ported |
| 24 | User / answer bubbles with "Worked for Ns ▾" | matched | Ported; the canvas exchanges are the chat history |
| 25 | Answer chips light up the canvas | matched | Ported |
| 26 | Composer card | matched | Ported; the placeholder is a real text box, Ask before changes menu, Allow / Deny. One deliberate fix: the @ item chip shortens so Send stays inside the chat (on the canvas Send spills under the canvas at 1024). Mic: disabled with "Not built yet: dictation" |
| **Tab strip** ||||
| 27 | First tab "Pipeline · Riverside Depot" | matched | Ported |
| 28 | Gantt, S-curve, Progress report.docx (hidden at 1024) | matched | Ported and live (static on the canvas): Gantt = the real Gantt on the sample, S-curve = the real Gantt with its real S-curve band, Progress report.docx = the sample report; hidden at 1024 as on the canvas. Resources moved to the New tab page |
| 29 | Item tabs with ×, long names cut | matched | Ported |
| 30 | "+" opens a New tab page | matched | Ported |
| 31 | New tab page | matched | Ported; plus "Ask or open": four starters and the app views (Resources, Timeline, Dashboard, Data, Checks, Pipeline F207), which open in Full mode |
| — | (kept from this branch, not on canvas) Open in Full, Take over / Hand back, Undo, Now ↔ Levelled (F208), references | kept | Sample: Open in Full mode (More menu), Take over / Hand back / Stop / Resume in the pinned summary. Undo, Now ↔ Levelled and references act on real data, so they stay in the real-data Simple shell (stage 2 restyles it); the sample is read-only |
| **Tools row, canvas, right column, charts** ||||
| 32 | Free canvas | Lanes | matched | Ported verbatim; parity + deep-colours |
| 33 | Right pane toggle | matched | Ported verbatim; parity + deep-colours |
| 34 | Tidy up, Snap to grid | matched | Ported verbatim; parity + deep-colours |
| 35 | Show filter | matched | Ported verbatim; parity + deep-colours |
| 36 | Templates, + Chart, Risk | matched | Ported verbatim; parity + deep-colours |
| 37 | Data date / finish, attention pill | matched | Ported verbatim; parity + deep-colours |
| 38 | Six stage bands | matched | Ported verbatim; parity + deep-colours |
| 39 | Cards | matched | Ported verbatim; parity + deep-colours |
| 40 | Wires | matched | Ported verbatim; parity + deep-colours |
| 41 | Sticky note "To agree" | matched | Ported verbatim; parity + deep-colours |
| 42 | "Claude is here" marker | matched | Ported verbatim; parity + deep-colours |
| 43 | Hint line | matched | Ported verbatim; parity + deep-colours |
| 44 | Zoom pill | matched | Ported verbatim; parity + deep-colours |
| 45 | Minimap | matched | Ported verbatim; parity + deep-colours |
| 46 | Quick look | matched | Ported verbatim; parity + deep-colours |
| 47 | Right-click menu | matched | Ported verbatim; parity + deep-colours |
| 48 | Multi-select, align, nudge, delete, undo / redo | matched | Ported verbatim; parity + deep-colours |
| 49 | Run summary strip | matched | Ported verbatim; parity + deep-colours |
| 50 | Pinned summary on the right | matched | Ported verbatim; parity + deep-colours |
| 51 | Side panel Details / Trace / Needs attention | matched | Ported verbatim; parity + deep-colours |
| 52 | Chart cards and big view | matched | Ported verbatim; parity + deep-colours |
| 53 | Templates store | matched | Ported verbatim; parity + deep-colours |
| 54 | Risk panel | matched | Ported verbatim; parity + deep-colours |
| 55-80 | What changed rows 1-26, each with Show me | matched | Parity on every row with a Show me (1, 3, 4, 6-16, 18-24) at 1440 and 1024; row 2 (Full) app test; 5 geometry (visual 0 diffs); 17 drag + Ctrl+Z parity; 25 layout kept after reload; 26 tab titles (app test) |
| **Data** ||||
| 81 | Canvas content is sample data (Riverside Depot) | matched (stage 1) | The sample shows the canvas content; real project data in the board is stage 2 (not started) |
| 82 | A sample project identical to the canvas, selectable at any time | matched | "Riverside Depot (canvas sample)": project chip popover, Projects page demo card, real-data Simple top bar, link `?simple=sample`; read-only (Gantt as viewer, every commit refused), Reset the sample, Your projects to leave |

### Design questions the canvas does not settle (recommendation first)

1. **Canvas sample project (decided: a sample project in the app, selectable any time, identical to the canvas).** Open: where it is picked (recommendation: the project chip popover and the Projects list, named "Riverside Depot (canvas sample)"), whether it is read-only (recommendation: yes, with Reset), and whether its chat shows the canvas's two scripted exchanges as history (recommendation: yes).
2. **Chat = Skedy or "Claude".** The canvas says "Claude is working" and "Claude is here"; the app's assistant is Skedy. Recommendation: keep "Skedy" in real data, "Claude" only in the canvas reference version.
3. **Tabs Gantt, S-curve, Progress report.docx.** The app has a real Gantt, an S-curve inside Reports/Dashboard, and Reports (no .docx tab). Recommendation: Gantt = real Gantt view, S-curve = the real S-curve chart view, "Progress report.docx" = the Reports view exporting .docx; label as on the canvas. Resources (today a default tab) moves to the + / New tab page.
4. **"+" = New tab page vs today's view menu.** Recommendation: the canvas New tab page, with the app views (Timeline, Dashboard, Data, Checks, Resources, Pipeline) listed on it so nothing disappears.
5. **Full mode.** The canvas Full shows the same pipeline page inside the app shell with an address row and Simple | Full in the ebar. Owner chose one app-wide switch (option B). Recommendation: Full = today's app; F207 as a window keeps the canvas address row ("Back to Simple", "Run → report"); the only switch stays the app one (canvas shows a second one in the ebar in Full: drop it, report as a deliberate difference). Confirm.
6. **Branch features not on the canvas** (Open in Full per tab, Take over / Hand back, Undo after Apply, Now ↔ Levelled tab F208, references panel). Recommendation: keep them; Open in Full goes into the ebar ••• More menu ("Open in Full mode" is already there), Take over / Hand back as a small strip under the tab strip only while Skedy holds a tab, Now ↔ Levelled as a normal tab, references as the right side panel.
7. **Export formats.** Canvas: report PDF, trace Excel (.xlsx), one-file page download. F207: report .html, trace .csv. Recommendation: build PDF and .xlsx (the app has xlsx export) and keep the one-file download; confirm PDF is wanted (boss cannot open artifacts, files are the deliverable).
8. **Share menu.** Canvas items are mock-ups ("Who can open: Only you"). Recommendation: Copy link (real `r=F207` link), the two exports, Send a snapshot to chat; "Who can open" shows the real project access from AUTH-MODE.
9. **More menu: Rename, Duplicate as a new pipeline, Pin to the sidebar.** No pipeline object exists to rename or duplicate. Recommendation: Rename / Duplicate act on the saved layout (named copies per project); Pin = favourite star (Solvarium favourites). Confirm or drop.
10. **Mic / dictate and "Ask before changes ▾" in the composer.** Recommendation: "Ask before changes" maps to today's proposal mode (Simple levelling proposes); mic uses the browser speech API where available, hidden otherwise.
11. **Colours vs repo rules.** Raw hex is banned outside `src/styles.css`. Recommendation: a scoped canvas token block in `styles.css` (e.g. `.cvx { --accent:#0f766e; --line:#e6e8eb; … font system-ui }`) applied to the Simple shell and F207, plus `--cv-fs-*` font-size tokens, since `font-size: Npx` is also banned outside the token file. This makes Simple / F207 look different from the rest of the app (B1 teal #0A7473, Inter). Confirm the canvas look wins over B1 there.
12. **Status bar in Simple.** The canvas keeps the full app status bar. Recommendation: render the real status bar in Simple. Confirm.
13. **Clausarium.** Board E has a Clausarium variant (COP-014, Excel ↔ Word, Insert into Part 3). Recommendation: out of this branch; Solvarium only. Confirm.
14. **1024 width.** The canvas hides S-curve / report tabs, the Reviewed pill, the "Solvarium" name and the Ctrl+K hint at 1024, and narrows chat to 300 and pinned to 250. Recommendation: follow exactly.
15. **Chart licence note.** The canvas credits Transformlite 0.1.0 (Apache 2.0). F207 was written in house. Recommendation: no NOTICE needed unless code is copied; confirm nothing was copied.

## Status

| Item | State | Evidence |
|---|---|---|
| Switch, shortcut, stored choice | done | `test:simple-mode` (41 checks), `test:simple-mode-ui` |
| Chat left 360 / 300 px, tabs right, no overlap, no horizontal overflow | done | `test:simple-mode-ui` at 1440 and 1024 |
| Open in Full per tab (same view) | done | UI test: Resources tab lands on the resource Gantt in Full |
| References panel from source chips | done | UI test |
| Take over / Hand back | done | UI test |
| Now ↔ Levelled, Apply, Reject, Undo | done | UI test on Riverside Depot: finish 20-Nov-24 → 10-Dec-24 → Undo 20-Nov-24 |
| Pipeline (F207): tab in Simple, normal window in Full, one switch | done | UI test at 1440 and 1024: 19 cards in the tab; F207 window with favourite star, r=F207, floats, drags, resizes, docks; exactly one Simple / Full switch in both modes |
| F208 in Full | done | UI test, `test:fid-lock`, `test:workspace`, `test:registry` |

## Open, with a recommendation

- Only levelling from the chat opens a comparison tab. Other Skedy edits keep their Apply / Reject buttons in the Simple chat. Recommendation: route `q:optimize` the same way next.
- Open tabs are not remembered across a reload; only Simple or Full is. Recommendation: keep it so until the owner asks.
- `app/package.json`, `app/scripts/ci-suites.mjs`, `.github/workflows/test.yml`, `whatsNew.js`, `fid-lock.json`, `docs/registry/` were edited here while a stale coord claim of `claus-w2-lead` holds them (coordinator approved, 2026-12-12). This branch may need a rebase if that branch lands first.

- F207 is taken by draft PR #37 (`claude/option-e-pipeline-canvas`, "Pipeline"), so this screen is F208. If #37 is dropped, F207 stays unused: numbers are never reused or filled.

## Known failures (not from this branch: same failing checks on origin/main 69b51b4a1)

- Fast gate: 14 suites red on main and here with identical failing lines: analysis-i18n, pl3-tia, engine-rs, ws-c11-server, bridge-rs, surface, ws-c07, run-tests, shell-map, p6-dates, pl2-reports, plg-schema, ws-w2, key-storage.
- `test:perf-budget`: initial JS over the 1347 KB budget on main (1361 KB); this branch adds the switch, the mixin and the strings to the entry chunk.
- `test:ui-props`: `dialogFocusTrap` in the random run on main and here (scripted part passes). Port 33033 is the desk (caddy) on this machine, so run it with `UI_URL`.
- `bench:gate`: calls `nproc` (Linux only); fails the same way on main on macOS.

## Not checked

- No real AI model was connected; the chat used the rules route.
- Not viewed on Windows, in the Tauri desktop window, or on a phone (Simple does not change the phone digest).
- The surface map (`docs/registry/surface.json`) is crawler output and was not regenerated.

## Stage 1 checks (2026-12-13, measured)

| Check | Result |
|---|---|
| `node tools/simple-e/port.mjs --check` | up to date (99 colour tokens + font-size tokens, engine ~135 KB, css ~49 KB) |
| `APP_URL=http://127.0.0.1:33071/ node scripts/test-simple-mode-e.mjs` (board vs app, 1440 + 1024: every What changed Show me, every menu, card, tab, zoom, drag / undo, plus every app control) | 213 pass, 0 fail; 0 page / console errors |
| `node tools/simple-e/visual.mjs` (parts: colours, fonts, borders, radius, geometry; canvas frame height) | 0 style / geometry differences at 1440 (board 1600) and 1024; 0 overflow; 0 page errors |
| `node tools/simple-e/deep-colours.mjs` (every visible element, 27 states incl. menus, popovers, hover) | 11,438 element-states compared, 0 differ |
| `node scripts/test-simple-mode.mjs` | 53 pass (sample: sanitize, link, read-only, wsCommit refused, Reset, leave) |
| `UI_URL=… node scripts/test-simple-mode-ui.mjs` (real-data Simple shell) | 94 pass |
| test:rules, typecheck, test:design-tokens, test:jsx-literals, test:safe, test:css-raw-ratchet, test:product-names, test:dead, test-whatsnew, test:ci-suites, build | pass (SimpleSample is its own lazy chunk) |
| `npm test` (fast gate, 409 suites) | 407 pass; red: test:engine-rs (golden files vs JS engine), test:plg-schema (engine.solve rcpspAuto): engine / plugin schema, files not touched here, both in the origin/main failing list above |
| test:perf-budget | initial JS 1366 KB vs 1347 KB budget (main 1361 KB, already over) |

Side-by-side shots (canvas left, app right): `docs/handoff/simple-mode-shots/stage1-side-by-side-1440.png`, `stage1-side-by-side-1024.png`; real tabs: `stage1-tab-gantt.png`, `stage1-tab-scurve.png`, `stage1-tab-report.png`.

Deliberate differences: row 3 (Full = app unchanged, owner); row 26 composer @ chip shortens at 1024 so Send stays in the chat; row 2 the status bar is the live bar (more cells than the canvas picture); row 19 Duplicate / Pin are the canvas toast only. Product-names baseline: +2 strings ("Spider parity", canvas card text kept verbatim). Not checked: Windows, Tauri window, phone (Simple sample is desktop only), a real AI model (the sample chat answers from the canvas data, no model).

Preview (tailnet only, demo data): https://solvarium.tail314bf8.ts.net:8443/?simple=sample (launchd `com.yravg.solvarium.preview-simple`, `vite preview` on 127.0.0.1:33121 from `~/.local/share/solvarium-preview/simple-stage1/`). Stop: `launchctl remove com.yravg.solvarium.preview-simple`.


## Merge of origin/main into the branch (2026-12-13, measured)

- Merged origin/main 7fbf67e04 into `feat/simple-mode` as d798e02f4 (no force push). Four conflicts, both sides kept: `whatsNew.js` (main's 2026-12-13 shared-access release first, then Simple mode and Pipeline), `ci-suites.mjs` (union: main's `test:shared-access` plus our `test:simple-mode`, `test:simple-real`, `test:ws-pipeline`), `HANDOFF.md`, `STATE.md`.
- Screen numbers: main ends at F206; F207 Pipeline and F208 Now vs Levelled stay as they are. No collision.
- Fast gate `npm test`: 409 of 412. Red: `test:engine-rs` (golden files), `test:plg-schema` (engine.solve via rcpspAuto), `test:licences` (`@yravg/extensions` UNLICENSED, a dependency main added in EXT-009). All three are main's: Rust and `package-lock.json` are byte-identical to main, and this branch adds no dependency.
- `npm run build` green, `test:design-tokens` green, `typecheck` green. Browser (vite on :33071, API pointed nowhere): `test-simple-mode-ui` 64/0, `test-simple-mode-e` 213/0, `test-simple-real-ui` 28/0, each at 1440 and 1024 with 0 page errors.
- Not run: `cargo test` / clippy (no Rust differs from main), the visual and deep-colour scripts.
- Not merged to main: a push to main auto-deploys (see the continue prompt); waiting on the owner.

## Merge to main and deploys (2026-12-13, measured)

- PR #38 merged into main as bfa14159f (merge commit). PR #37 shows MERGED (GitHub marked it, because its head 2817b2e06 is part of #38), so it could not be closed; a comment points at #38. Branch `claude/option-e-pipeline-canvas` kept.
- Mac desk (launchd com.yravg.solvarium.desk-update): rebuilt 7fbf67e04 -> bfa14159f at 14:28 WIB; `/healthz` on :33035 answers `{"ok":true,"commit":"bfa1415"}`; bundle `index-eEbUKTkd.js` 200. https://solvarium.tail314bf8.ts.net answers 302 to /login (accounts gate), /login 200. Built bundle in headless Chromium at 1440 and 1024 on :33035: Simple mode opens (Ctrl+Shift+M), 17 cards, DCMA preview shows "1 of 10 checks to review", 0 page errors, 0 px overflow. Console errors are 404/501 on /api/* only, because :33035 serves no API (caddy :33033 routes it). `test-simple-mode-ui` cannot run on a production build: it reads `window.__wsApp`, set only in dev.
- Production (VPS, read only): `schedmate-autodeploy.timer` active, no hold file, live commit af1cc9d. Every run fails at `npm ci` (7fbf67e04 since at least 07:14Z, bfa14159f at 07:24Z): the deploy user cannot read the private `github:yravg/yravg-extensions` dependency main added in EXT-009 ("Repository not found"). Not caused by #38. Fix: give the VPS deploy user read access (deploy key or token) to yravg-extensions. After that the gate `npm test` still has three suites red on main (test:engine-rs, test:licences, test:plg-schema), which would also block the deploy.
