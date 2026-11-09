# Handoff: Dashboard (DSH)

Roadmap: [docs/roadmap/dashboard.md](../roadmap/dashboard.md). PRD: [docs/requirements/dashboard.prd.md](../requirements/dashboard.prd.md).
Canvas: https://claude.ai/artifact/DCPvShGCyb8N57AHjhcbD1 (source `docs/design/dash-canvas/`, listed in `E:/devSchedule/mockups/INDEX.md`). Rewritten after every finished step. Updated 2026-11-04, branch `main`.

## Status

| Step | State | Evidence |
|---|---|---|
| PRD | done | `docs/requirements/dashboard.prd.md`, approach A (one widget description for tile and pane) taken by default: owner silent 10 minutes after the question on 2026-11-04 |
| 0 Canvas | done, approved by the owner 2026-11-09 | D00 workflow + D01-D13, 68 stories (4 built, 28 partial, 36 new), Before = real :33033 captures (Riverside demo); `lint_boards.mjs` 13/13, `render.mjs` every view: no overflow, no console error; published 2026-11-04 |
| 1 Description + catalogue core | done | `b5c42d361`: `app/src/dashboard/{describe,catalogue,query,convert}.js`, `scripts/test-dashboard.mjs` 557/557 |
| 2 Board v2 | done | `661a52abe` board.js page ops (`test-dashboard-board.mjs` 69), `75e5f87f6` Board v2 UI (Board.jsx, Chart.jsx, board.css, DashboardTab/DashCompose, state/dashboard.js, wc.js strings), `b44a5720a` review fixes, `b1c1e2492` lazy board context, `e0b8c05a0` Empty page on suggest.js/templates.js; `test-dashboard-ui.mjs` all passed on :33033 (9 XLSX sheets, 375 px 0 px over, viewer lock, drill-down) |
| 3 Tiles = panes | done | `e22134116` description panes, Mode picker, Place in dashboard, shared `evaPane`; `43c09605b` scroll over the cap; `22f2e99e4` house Select; `b6a9a9f8e` placement through board.addWidget; `test-dashboard-panes.mjs` 1381 checks (cost / cumulative / workload / EVA description pane = built-in pane points), PROJGANTTPLACEDIAGRAMSTODASHBOARD bound |
| 4 Templates + suggestions | done (gallery in the Board, `e0b8c05a0`) | `469a31093`: `app/src/dashboard/templates.js` (17 built-ins in D02 order, applyTemplate with missing reasons, templatesFromModes, template files), `suggest.js` (suggestWidgets -> { suggested, notSuggested }, suggestTemplates -> [{ template, why, missing }]), `scripts/test-dashboard-templates.mjs` 520 checks |
| 5 Spider Modes import | done | `ff3133110`: `app/src/io/spiderModes.js` (`ext.SPMODES = { modes, report }`), `scripts/test-spider-modes.mjs` 32/32 with the sample (SKIP without `AIRL_SPIDER_MODES_FILE` / key `spider-modes-sample`) |
| 6 Agent | done, doors done | `75d43e373` tools.js (8 tools, runDashTool, dashHash) + agent/dashChat.js + proposal card, `4ee99af83` page ids, `dd62a2a11` wiring in agent/dashApp.js; `test-dashboard-agent.mjs` 85/85, test:agent "eval: dashboard cases 11/11", `test-dashboard-agent-ui.mjs` all passed. Doors: `3484beef0` pricedOrRated to costs.js, `2aa3509ec` server/bridge/dash.mjs (tools `solv.dashboard.<tool>` without underscores, e.g. addwidget; WebMCP `dashboard_<tool>` behind its switch), `test-dashboard-doors.mjs` equal hash on core / MCP / CLI / WebMCP |
| 7 Add-ins | done; Publish needs a server line | `aae077558` logic (dashboards asset kind, code tile form addin, kill reasons, share), `ff14bfabc` Board UI, `f5688cdd9` jsx-literals; `test-dashboard-addins.mjs` 58, `test-dashboard-addins-ui.mjs` 13/13 on a fresh Vite. A real Publish gets 400 until `server/community.mjs` accepts kind dashboard (claimed by hard-sec) |
| Canvas gaps D01/D04/D11/D13 | done | `2be349c83` ragOf in board.js, `3bba0ab9d` agent widget under the KPI strip, `f53bca6e0` ghost tile + From your words + Change… (WidgetEditor.jsx), `d5bf90a69` one-image page PNG, `22c69a633` one-row toolbar with More; board 83, agent 107, UI walks green on a fresh Vite |
| Canvas gaps D05 | done | `db0446873` panes by form, stacked tile per Mode, ScaleUnit zoom, pane strip; panes 1674 |
| Doors DSH-033 | done | `3484beef0`, `2aa3509ec` (see step 6) |
| What's new + registry | done | `144e6e7d4`, `13bf32bae`, `b83bce5b4`, `a4964bd0e` (DSH-2/3/3B/6/7/11/33); HT-88, HT-461-462 |
| D4 decisions (PRD 11) | recorded | `bdfe820fe`: personal + shared, no forced template per kind, no PowerPoint, Possible x Feasible follows the sample |
| Last gaps + personal copy for every role | done | `20a19f880`+`11a7cf81c` personal copy for every role (Shared / My copy under More, Reset to shared, per user + project), `1c3f012f6` proposed-page tab, `8fd26b333`+`da56dfaf0` Edit widget… from a tile + Show on Gantt, `ad99f0ef8` page PNG borders and fills, `7172c6c5e` banana band in pane SVG; What's new `f3d9ecd06`, CHANGELOG `2171b7430`; gate at 2171b7430: all 275 suites + build |
| Showcase Publish (DSH-042) | done | `024d0799c`: server/community.mjs accepts attachment kind dashboard (template file only, else 400); test-server-community 178; owner released the file from the hard-sec claim on 2026-11-04; gate 275/275 + build at d7294df05 |

## Research behind the PRD (2026-11-03/04)

- Code map: dashboard storage `ext.DASH` (`app/src/workspace/logic/dashboardCompose.js`), Gantt panes `PANELS`
  (`app/src/analysis/gantt/settings.js:17`), plugin placements `dashboard.tile` / `kpi.card` validated but never rendered
  (`app/src/plugins/manifest.js:38-40`), no agent dashboard tool. PRD section 9 lists file:line.
- Spider inventory: 34 Modes in the large Spider sample project (client file; name never written in tracked files), 15
  with panes (43 panes; first count of 18 corrected by the importer test). Pane XML is `layouts.Source` `<Diags><Diag>`, each pane `<Graph><Source>` series. Style bit 64 = cumulative
  is the only bit confirmed across the sample; the rest are inferred.
- Other Levels Drive library: generic business templates with dummy data, no schedule metrics; 17 project-relevant ones
  parsed for layout and widget genres; 11 templates distilled (PRD 7.3 DSH-021). Not read: one 4.8 MB zip (download
  failed 3 times) and service-desk / sales / HR folders (out of scope).

## Board v2: differences left from the canvas

- Old toolbar controls (Recalculate, zoom, layouts) stay, so the toolbar wraps to two rows.
- Phase shows only All and Responsible lists crews (Riverside WBS has one level, no responsible field); `shortcut:` in code.
- Data date chip on board pages only; the fixed overview keeps its title band.
- Page PNG export saves one PNG per chart tile, not one page image.
- At 375 px the Navigator stays open, so the pane is narrow (no sideways scroll).
- Each editor filter click saves to the page (one undo step); viewer filters stay on screen only.
- `saveLayout` does not include board pages. KPI cells show the unit on the first value only.

## Tiles = panes: D05 gaps closed (`db0446873`, 2026-11-04)

- Panes draw by form (histogram / flow bars, stacked, banana band), one stacked tile per Mode on Place in dashboard (TOTAL dashed), Mode ScaleUnit (seconds per pixel) sets the day / week / month zoom, pane strip above the Gantt. `test-dashboard-panes` 1674 checks.
- Still left: panes that differ by owner place one widget each; the toast counts panes, not tiles; the banana band is not in the SVG export; flow OUT / Expense draw above zero; no motion.

## Tiles = panes: differences left from D05 (before db0446873)

- Mode picker, "Panes N · no cap" chip and Place in dashboard sit in the Gantt toolbar, not a separate strip; the Diagrams menu is "+ Pane".
- Description panes draw as lines; histogram bars on panes are not built.
- Placing writes one widget per pane, not one stacked tile.
- Mode ScaleUnit, column widths, filter and sort are not mapped (`shortcut:` in `panes.js` modeSettings).

## What's new entries (recorded: 144e6e7d4, 13bf32bae, b83bce5b4)

- Step 2: "Dashboard pages: start a page from a template, filter every tile by WBS, phase, responsible and period, drag or use the arrow keys to arrange tiles, click a bar to open its activities, export to PDF, PNG, SVG, XLSX or CSV, and present full screen. The overview can now be edited and reset."
- Step 3: "Gantt panes from the dashboard: pick a Mode (a Gantt layout or a Spider Mode) to load its panes, add as many description panes as you need (the Gantt scrolls), and Place in dashboard puts a pane on the dashboard with the same values."
- Step 6: "Skedy builds dashboards: ask for a page ('make me an executive dashboard') or a tile ('add a banana curve for phase 2', 'remove the pie'), see the proposal card with what will change, Accept for one undo step; ask 'why is SPI red' to get the tile's values and thresholds. Skedy writes descriptions only, never code." Also: the "twelve specialists" line becomes thirteen.
- Step 7: "Dashboard add-ins: add-ins can bring dashboard templates (shown in Browse with a By Community or By your company badge) and code tiles that draw in their own sandboxed frame; an uninstalled add-in leaves a named placeholder, a stopped one says why. Share a page to the Community Showcase as a template (no names, no values); install it from the post into your gallery."

## Suites to register (package.json / ci-suites.mjs / test.yml claimed by cpa-continue)

- FAST + test.yml: `test:dashboard`, `test:dashboard-templates`, `test:dashboard-board`, `test:spider-modes`, `test:dashboard-panes`, `test:dashboard-agent`, `test:dashboard-addins` (each `node scripts/<name>.mjs`).
- NOT_IN_CI: `test:dashboard-ui`, `test:dashboard-agent-ui`, `test:dashboard-addins-ui` (need a dev server, UI_URL).

## Lines waiting for claimed files

- `server/community.mjs` (hard-sec, stale) ~249-252: accept `kind === 'dashboard'` with string `data` like `layout`, and store `data`; until then Publish from the Dashboard returns 400.
- Doors (cpa-continue): new `server/bridge/dash.mjs` exporting `dashTools` = DASH_TOOLS mapped to `solv.dashboard.<tool>` (input SOURCE + args; run = runDashTool(t, ext.DASH, normalizeDashArgs(project, t, args).args, { project, schedule: E.solveCPM(p), ctx: { startIso, priced } }); ctx.priced must equal the app's gtCostPlan for equal hashes); `index.mjs` adds `...dashTools` to TOOLS; `registry.json` one `dashboard_<tool>` entry per tool; `webmcp.js` registers the same 8 names. CLI: `solv solv.dashboard.add_widget --dataset construction --args '{"catalogue":"C08"}'`.
- `whatsNew.js` (claude-alice): the entries above.
- `docs/registry/features.json` (claude-alice): DSH rows.

## Steps 6-7: differences left from D11 / D12

- D11: no ghost tile on the board, no "Change…" button to the widget editor, no "From your words" line; explain gives values, thresholds and source but no driver activities; new widgets go to the bottom row; no page named = first page; `ragOf` copied from Chart.jsx (`shortcut:`), move both to board.js; rules parser answers dashboard requests before the model.
- D12: no Store Dashboards category; the stopped message has no "since when"; a user-disabled add-in shows "not installed"; long tile titles are cut by the badges.
- Behaviour change: an add-in package with any data file that fails validation is now refused whole, naming the file (`extInstall.installPackage`); before, bad items were skipped silently.
- The long-running :33033 dev server failed the add-in tile picker until restarted (stale module graph); a fresh Vite from the same tree passes 13/13.

## Manager decisions (2026-11-04, owner asleep, mandate in .checkpoints/manager-mandate.md)

- `server/community.mjs`: no takeover of the stale hard-sec claim (coordinate skill: never take over a claim, not even a stale one). Showcase Publish of a dashboard template is blocked (400) until the owner releases or reassigns the claim; check `E:/devSchedule/wt-hard-sec` for uncommitted edits first.
- `whatsNew.js` / `features.json` / `catalog.js` (claude-alice) and `package.json` / `ci-suites.mjs` / `test.yml` (cpa-continue): no edits here; the holders add the lines. The CPA session "Plugins for Community status" was sent the suite and door lines on 2026-11-04.

## Open questions (owner)

- **Showcase Publish (owner):** release or reassign the hard-sec claim on `server/community.mjs` so it can accept kind `dashboard` (lines in "Lines waiting for claimed files"). hard-sec has 3 unmerged security commits and uncommitted edits in `E:/devSchedule/wt-hard-sec`, so nobody touches the file until you decide. Until then Publish returns 400.
- **Gate 262/264:** the 2 failures sit in claimed files: `test:agent` csv case reads `app/src/io/readSchedule.js` (claude-alice), `test:cpa` checks `server/bridge/registry.json` (cpa-continue). Their holders fix them.

PRD section 11: personal copy wanted; template default by project kind; Spider style bits; RD-07 reading; PowerPoint
export.

## Known gaps / notes

- `docs/registry/features.json` rows for DSH are not added yet: the file is claimed by the `claude-alice` session.
  Add them when the claim is released.
- No code changed. No test run (docs only).

## Agents running (registry)

| Agent | Step | Worktree | Checkpoint |
|---|---|---|---|
| dsh-core | 1 description + catalogue core (`app/src/dashboard/`, `test-dashboard.mjs`) | Agent-tool worktree under `.claude/worktrees/` | `.checkpoints/dsh-core.md` in its worktree |
| dsh-modes | 5 Spider Modes import (`app/src/io/spiderModes.js`, `test-spider-modes.mjs`) | Agent-tool worktree under `.claude/worktrees/` | `.checkpoints/dsh-modes.md` in its worktree |
| dsh-board | 2 Board v2 (`app/src/dashboard/board.js`, `Chart.jsx`, `views/DashboardTab.jsx`, `DashCompose.jsx`, `test-dashboard-board.mjs`, `test-dashboard-ui.mjs`) | Agent-tool worktree, Vite :33091 | `.checkpoints/dsh-board.md` |
| dsh-panes | 3 Tiles = panes (`analysis/gantt/*`, `state/ganttView.js`, `test-dashboard-panes.mjs`) | Agent-tool worktree, Vite :33092 | `.checkpoints/dsh-panes.md` |
| dsh-templates | 4 Templates + suggestions logic (`app/src/dashboard/templates.js`, `suggest.js`, `test-dashboard-templates.mjs`) | Agent-tool worktree | `.checkpoints/dsh-templates.md` |
| dsh-agent | 6 Agent tools (`app/src/dashboard/tools.js`, `app/src/agent/**`, evalset, `test-dashboard-agent.mjs`); doors reported as lines (bridge claimed by cpa-continue) | Agent-tool worktree, Vite :33093 | `.checkpoints/dsh-agent.md` |
| dsh-addins | 7 Add-ins (`dashboards` asset kind, code tiles on Board.jsx, Showcase share, `test-dashboard-addins.mjs`) | Agent-tool worktree, Vite :33094 | `.checkpoints/dsh-addins.md` |
| dsh-gaps-board | D11 ghost tile, Change… button, From your words, row-2 placement, ragOf to board.js, one-image page PNG, one-row toolbar | Agent-tool worktree (removed) | finished: `2be349c83`..`22c69a633` |
| dsh-gaps-panes | D05 pane bars by form, stacked placement, Mode ScaleUnit, pane strip | Agent-tool worktree (removed) | finished: `db0446873` |
| dsh-doors | DSH-033 doors (`server/bridge/dash.mjs`, index.mjs, webmcp.js, bridge.manifest.json, `test-dashboard-doors.mjs`) | Agent-tool worktree (removed) | finished |
| dsh-last-gaps | personal copy for every role + 4 small gaps | Agent-tool worktree (removed) | finished |

Page shape fixed for wave 2: `ext.DASH.boards = { pages: [{ id, title, filters: { wbs, phase, responsible, period }, widgets: [description with layout {x,y,w,h} on 12 columns] }] }`; old `ext.DASH.pages` / `layouts` stay and convert lazily.

Started 2026-11-04 after the owner was silent 10 minutes on the canvas (standing rule). Both commit on their branch only; the lead merges to main.
`app/package.json`, `ci-suites.mjs` and `test.yml` are claimed by `cpa-continue`: the new suites are registered when that claim is released.

## Canvas notes

- Rebuild: `cd docs/design/dash-canvas && node capture.mjs && node slice.mjs && node build.mjs && node render.mjs` (dev server on :33033).
- Literal `{{token}}` text in a board must be written `{&#8203;{token}&#8203;}`: the canvas runtime binds `{{...}}` even after entity decoding.
- Numbers on After views are an illustrative Riverside set (`kit.mjs`); acceptance stays "equal to the existing calculation per period".

## Next step

Dashboard is complete on origin/main (last DSH code `da56dfaf0`, 2026-11-04). Left for the owner: review the canvas. Next feature proposed: Power BI-style Format pane, 12 chart styles (uiux A1-A6 / B1-B6) and charts published to yravgUIUX (owner choice pending: canvas first or build). Small differences still open: the copy switch sits under More, not on the page bar; personal copies live in this browser only, without undo; the page PNG skips CSS pseudo-elements (milestone joining line); the proposed-page tab has no filter rail; the D05 tile menu has no "Show on Gantt" (the D04 editor switch does it). GitHub Actions is off: gate locally (`AIRL_P6_DIR=/nonexistent node scripts/run-suites.mjs < /dev/null` + vite build) before any push; commit with `git commit -o <paths>` in the shared main checkout.
