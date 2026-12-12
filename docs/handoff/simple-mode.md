# Handoff: Simple mode (chat + tabs, Now ↔ Levelled)

Updated: 2026-12-12. Branch `feat/simple-mode`, draft PR (not merged). Worktree `/Users/ricodmarlon/orca/workspaces/yravgSolvarium/trout`.

## Continue prompt

```
Repo: yravg/yravgSolvarium, branch feat/simple-mode (draft PR, do not merge without the owner).
Read first: docs/handoff/simple-mode.md, then app/src/workspace/logic/simpleMode.js, app/src/state/simple.js, app/src/views/simple/SimpleShell.jsx.
Next: owner answers the design questions in "Canvas board E: inventory"; only then rebuild Simple mode to match docs/design/pipeline-canvas-mockups.html (board E).
Checks (from app/): node scripts/test-simple-mode.mjs ; npm run test:rules ; npm run typecheck ; npm run build
Browser: SOLV_API_URL=http://127.0.0.1:9 npx vite --port 33071 --strictPort --host 127.0.0.1
         UI_URL=http://127.0.0.1:33071/ node scripts/test-simple-mode-ui.mjs   (1440 and 1024 wide)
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

## Canvas board E: inventory and difference list (2026-12-12, before rebuild)

Source of truth: `docs/design/pipeline-canvas-mockups.html` (copy of the owner's "Pipeline Canvas Mockups.html"; sha256 b1c6c2a8…0d796, byte-identical to artifact e76ab67c version 1796968895-0ad4, so the download and the artifact do not differ). Open it in a browser, pick Solvarium, then "E · Simple mode tab"; "1024" switches width. Board code: `topBar` / `tbPops` / `REVL` (lines 682-723 of the file without its image line), `R.E` (850-867), `sidePanel`, `pinCard`, `sharePop`, `morePop`, `nodePop`, `ctxMenu` (883-933).

Screenshots (1440 viewport; the canvas frame is 1600 wide at "Full width"): `docs/handoff/simple-mode-shots/` — `canvas-E-simple-frame-1440.png`, `canvas-E-simple-frame-1024.png`, `canvas-E-whatchanged-1440.png`, `canvas-E-full-frame-1440.png` (canvas); `before-simple-1440.png`, `before-simple-pipeline-1440.png`, `before-simple-pipeline-1024.png` (app at 71d7030d4, the build on the :8443 preview).

Status: work stopped on the owner's instruction (inventory and questions only). No code changed in this pass.

### Why it differs (root causes)

1. The Simple shell (`views/simple/SimpleShell.jsx`, `simple.css`) was built from the PRD wording ("chat left, browser-style tabs right") without this file. It was never compared with board E.
2. #37 built F207 from board E, including the slim top bar as a full-screen Simple overlay. Option B (commit 71d7030d4) removed that overlay and #37's own switch, and put F207 as one tab inside the PRD-built shell. So the slim bar's controls ended up inside the tab, under a second bar, and the shell bar lost them.
3. Both use the app's B1 tokens (Inter, `--accent` #0A7473, B1 greys) instead of the canvas colours (system-ui 13px, `--acc` #0f766e, `--line` #e6e8eb, `--ink` #1d2329 and the rest in the canvas `:root`).
4. Parts of board E were never built in either: the ebar row (chat toggle, title, •••, Share, pinned toggle, side panel toggle), Share and More menus, the New tab page, the agent ("Claude is working") card, the canvas-style chat composer, the status bar in Simple.

### Inventory (Solvarium, board E). M = matched, D = built but different, X = missing

| # | Canvas element / behaviour | State | Now in the app |
|---|---|---|---|
| **Frame** ||||
| 1 | Simple: one slim top bar 46 px, no app ribbon, no left or right rails | D | Shell bar 36 px with only project name and switch; rails hidden |
| 2 | App status bar stays at the bottom in Simple (DUR, BAC, OVERLOAD, FINISH, BASELINE…) | X | No status bar in Simple |
| 3 | Full: ribbon, rails and status bar return; the same pipeline page inside, with the address row (`solvarium://pipeline/riverside-depot`, Back to Simple, Run → report) and Simple | Full in the ebar | D | Full is the normal app; F207 is a window with its own bar and an address breadcrumb, no "Back to Simple", no "Run → report" |
| 4 | Colours, font (system-ui 13px) and spacing from the canvas `:root` | D | App B1 tokens and Inter |
| **Slim top bar (left to right)** ||||
| 5 | Logo tile "S" (22 px, teal) + "Solvarium" (name hidden at 1024) | X | "Riverside · 30" text |
| 6 | Project chip "Riverside Depot · Data date 15-Jul-24 ▾" (max 290 / 150 px) | D | Inside F207's own bar, not in the app bar |
| 7 | Project popover: title, sub, Open in Full mode, Copy link, Reset this layout | D | F207 chip popover has facts + Reset; no Open in Full, no Copy link |
| 8 | Simple / Full switch (`.msw`, teal pressed) | D | Switch exists (app-wide, owner's option B), different look |
| 9 | Back ←, Forward →, Run history ⌄ | D | In F207's inner bar only |
| 10 | Run history popover ("Runs in this session") | D | In F207 inner bar |
| 11 | Search "Search  Ctrl+K" (min 180 px; kbd hidden at 1024) + popover (input, results, "Enter opens the first match · Esc closes") | D | In F207 inner bar |
| 12 | "Reviewed n/m" pill (only when flagged cards exist; hidden at 1024) | D | In F207 inner bar |
| 13 | Run split button with count + ▾ menu (Run what changed, Run up to <card>, Open the report, Run history) | D | In F207 inner bar |
| 14 | Export icon ⤓ + menu (Report as PDF, Trace to Excel, Download this page as one file, Issue the monthly report gated on review, Review the flagged items) | D | F207 "Export ▾" text button; report is .html, trace .csv; no PDF / xlsx / one-file page download |
| 15 | ••• "What changed in this version (26)" with Show me per row | D | Exists in F207 (26 rows); it lives in the inner bar; Show me targets point at F207's bar, not the app bar (rows 1, 2, 5 depend on the slim bar) |
| 16 | Focus toggle (hides chat and pinned summary, Esc brings back) | D | F207 Focus hides F207's pinned only; app chat stays |
| **ebar (second row, 38 px)** ||||
| 17 | Chat toggle (sidebar icon) | X | none |
| 18 | Title of the active tab ("Pipeline · Riverside Depot", "New tab", item name) | X | none |
| 19 | ••• More menu: Rename, Duplicate as a new pipeline, Open in Full mode, Tidy up the canvas, Pin to the sidebar | X | none |
| 20 | Share (Copy link, report PDF, trace Excel, Send a snapshot to chat, "Who can open: Only you") | X | none |
| 21 | Pinned summary toggle | D | F207 has a pinned toggle in its tools row |
| 22 | Side panel toggle | D | F207 right-pane toggle in its tools row |
| **Chat (left, 360 / 300 px at 1024)** ||||
| 23 | Header "Chat" | D | "Chat with Skedy" with an icon |
| 24 | User bubbles right (#eef2f6), answers left (white, border) with "Worked for Ns ▾" | D | App chat bubbles, no "Worked for" |
| 25 | Answer chips (teal pills) light up / select the card on the canvas | D | Source chips open the references panel, not the canvas |
| 26 | Composer card: placeholder 'Reply, @ for an item, or "trace line 3.1"…', +, "Ask before changes ▾", "@ <selected card>", mic, round dark send | D | Plain "Ask Skedy" box + Send button |
| **Tab strip (grey #eef0f2, 7 px top radius)** ||||
| 27 | First tab "Pipeline · Riverside Depot" (always present, default) | D | Pipeline opens only from +, as the 4th tab, labelled "Pipeline" |
| 28 | Gantt, S-curve, Progress report.docx (hidden at 1024) | D | Gantt, Resources, Reports with icons; no S-curve tab; Resources extra |
| 29 | Item tabs opened from cards, with × (long names cut, full name on hover) | D | F207 opens item tabs in its own inner tab row |
| 30 | "+" opens a New tab page | D | + opens a menu of app views |
| 31 | New tab page: logo, Search / Ask box (Tab switches), Start from a template (featured + Browse all n), Recent / Needs attention cards, All items › | X | none |
| — | (kept from this branch, not on canvas) Open in Full per tab, Take over / Hand back, Undo, Now ↔ Levelled tab (F208), references panel | keep | must not disappear; placement to decide (Q6) |
| **Tools row (in the Pipeline tab)** ||||
| 32 | Free canvas | Lanes segment | M | F207 (look differs, item 4) |
| 33 | Right pane icon toggle | M | F207 |
| 34 | Tidy up, Snap to grid (pressed button) | D | F207 Snap is a checkbox |
| 35 | Show: All ▾ (All / Needs attention / Edited or re-run / Charts) | M | F207 |
| 36 | Templates, + Chart, Risk (bordered buttons, right after Show) | D | F207: Templates and + Chart pushed right; Risk not in the row (check placement) |
| 37 | Right side: "Data date 15-Jul-24 · finish 20-Nov-24" and "16 need attention" pill | D | F207 puts dates and "Sample data" in its chip; attention pill missing in the row |
| **Canvas** ||||
| 38 | Six stage bands with counts: Sources, Calendars & rules, Engine runs, Checks, Views, Charts & report | D | F207 bands: Sources, Calendars and rules, Engine runs, Checks, Views… (wording / last band to check) |
| 39 | Cards: kind colour bar, kind label, title, sub, status tag (re-run, Check, Done), port dots, chart mini-previews | D | F207 cards (19) differ in size, colours, content |
| 40 | Wires (curved, teal on selection, dashed risk / gap) | D | F207 wires, colours differ |
| 41 | Sticky note "To agree" | X | none |
| 42 | "Claude is here" marker on the card the agent works on | D | F207 marks "Skedy is here" |
| 43 | Hint line "Drag to pan · scroll to zoom · drag a card to move it · double-click for a quick look · right-click for more" | D | F207 hint at top, different wording |
| 44 | Zoom pill bottom-left (undo, redo, −, %, +, Fit, ?) | D | F207 has it, look differs |
| 45 | Minimap bottom-right 152×98 | M | F207 (look) |
| 46 | Quick look pop-up (double-click) with Open in a tab, Show in right pane, Trace | M/D | F207 has quick look; check buttons |
| 47 | Right-click menu: Show in right pane, Show trace in right pane, Quick look, Open in a tab, Add a chart from this, Run up to here, Bypass, Copy link, review | M/D | F207 has a menu; wording to check |
| 48 | Multi-select bar, align / space, arrow nudge, Delete added card, undo / redo | M | F207 |
| 49 | Run summary strip | M | F207 |
| **Right column** ||||
| 50 | Pinned summary on the RIGHT of the canvas: file preview (click opens tab), "Claude is working · step 3 of 4", task "Updating the July schedule" and its 4 steps, "Where it is on the canvas" mini map, 23 items / 16 need attention / 16 to re-run, "Report: … · run R-0037" | D | F207 Pinned is on the LEFT, task "Bring the pipeline up to date / Skedy's next run", no file preview |
| 51 | Side panel tabs Details / Trace / Needs attention (n) | M/D | F207 RightPane; check tab names |
| **Charts and templates** ||||
| 52 | Chart cards (S-curve, crew demand, float spread, DCMA vs 95 %, Monte Carlo finish), big view with Data, PNG / SVG export, Add to status report | D | F207 charts; PNG export and "Add to status report" to check |
| 53 | Templates store (4 categories, 7 templates) | M | F207 |
| 54 | Risk panel (Monte Carlo, P50 / P80) | M | F207 |
| **What changed (26), each with Show me** ||||
| 55-80 | Rows 1-26 of `REVL` (slim bar; Simple / Full; project chip; Run + menu; no address row in Simple; back / forward; search; Focus; Export; Issue locked; Mark reviewed; comments; run summary; run history; floating controls; minimap; undo / redo; remove added card; charts land in free space; shift-click align; arrow keys; Show filter; faded charts; legend and shortcuts; layout kept; long tab names cut) | D | All 26 rows exist in F207; rows 1, 2, 5, 6, 8 only make sense once the slim bar is the app bar; rows 3 and 26 need the canvas chip and tab strip |
| **Data** ||||
| 81 | Canvas content is sample data (Riverside Depot) | decided | Owner 2026-12-12: real project data; the canvas sample content when no project is open |
| 82 | A sample project identical to the canvas, selectable at any time | X (decided) | Owner 2026-12-12: a sample project inside the app, content identical to board E (23 cards, chat, tabs, sticky note, agent task, figures) |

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
