# Handoff: Dashboard (DSH)

Roadmap: [docs/roadmap/dashboard.md](../roadmap/dashboard.md). PRD: [docs/requirements/dashboard.prd.md](../requirements/dashboard.prd.md).
Canvas: https://claude.ai/artifact/DCPvShGCyb8N57AHjhcbD1 (source `docs/design/dash-canvas/`, listed in `E:/devSchedule/mockups/INDEX.md`). Rewritten after every finished step. Updated 2026-11-04, branch `main`.

## Status

| Step | State | Evidence |
|---|---|---|
| PRD | done | `docs/requirements/dashboard.prd.md`, approach A (one widget description for tile and pane) taken by default: owner silent 10 minutes after the question on 2026-11-04 |
| 0 Canvas | done, owner review open | D00 workflow + D01-D13, 68 stories (4 built, 28 partial, 36 new), Before = real :33033 captures (Riverside demo); `lint_boards.mjs` 13/13, `render.mjs` every view: no overflow, no console error; published 2026-11-04 |
| 1 Description + catalogue core | done | `b5c42d361`: `app/src/dashboard/{describe,catalogue,query,convert}.js`, `scripts/test-dashboard.mjs` 557/557 |
| 2 Board v2 | done | `661a52abe` board.js page ops (`test-dashboard-board.mjs` 69), `75e5f87f6` Board v2 UI (Board.jsx, Chart.jsx, board.css, DashboardTab/DashCompose, state/dashboard.js, wc.js strings), `b44a5720a` review fixes, `b1c1e2492` lazy board context, `e0b8c05a0` Empty page on suggest.js/templates.js; `test-dashboard-ui.mjs` all passed on :33033 (9 XLSX sheets, 375 px 0 px over, viewer lock, drill-down) |
| 3 Tiles = panes | done | `e22134116` description panes, Mode picker, Place in dashboard, shared `evaPane`; `43c09605b` scroll over the cap; `22f2e99e4` house Select; `b6a9a9f8e` placement through board.addWidget; `test-dashboard-panes.mjs` 1381 checks (cost / cumulative / workload / EVA description pane = built-in pane points), PROJGANTTPLACEDIAGRAMSTODASHBOARD bound |
| 4 Templates + suggestions | logic done, gallery UI in step 2 | `469a31093`: `app/src/dashboard/templates.js` (17 built-ins in D02 order, applyTemplate with missing reasons, templatesFromModes, template files), `suggest.js` (suggestWidgets -> { suggested, notSuggested }, suggestTemplates -> [{ template, why, missing }]), `scripts/test-dashboard-templates.mjs` 520 checks |
| 5 Spider Modes import | done | `ff3133110`: `app/src/io/spiderModes.js` (`ext.SPMODES = { modes, report }`), `scripts/test-spider-modes.mjs` 32/32 with the sample (SKIP without `AIRL_SPIDER_MODES_FILE` / key `spider-modes-sample`) |
| 6 Agent | in progress (agent dsh-agent) | — |
| 7 Add-ins | in progress (agent dsh-addins) | — |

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

## Tiles = panes: differences left from D05

- Mode picker, "Panes N · no cap" chip and Place in dashboard sit in the Gantt toolbar, not a separate strip; the Diagrams menu is "+ Pane".
- Description panes draw as lines; histogram bars on panes are not built.
- Placing writes one widget per pane, not one stacked tile.
- Mode ScaleUnit, column widths, filter and sort are not mapped (`shortcut:` in `panes.js` modeSettings).

## What's new entries waiting (whatsNew.js claimed by claude-alice)

- Step 2: "Dashboard pages: start a page from a template, filter every tile by WBS, phase, responsible and period, drag or use the arrow keys to arrange tiles, click a bar to open its activities, export to PDF, PNG, SVG, XLSX or CSV, and present full screen. The overview can now be edited and reset."
- Step 3: "Gantt panes from the dashboard: pick a Mode (a Gantt layout or a Spider Mode) to load its panes, add as many description panes as you need (the Gantt scrolls), and Place in dashboard puts a pane on the dashboard with the same values."

## Suites to register (package.json / ci-suites.mjs / test.yml claimed by cpa-continue)

- FAST + test.yml: `test:dashboard`, `test:dashboard-templates`, `test:dashboard-board`, `test:spider-modes`, `test:dashboard-panes` (each `node scripts/<name>.mjs`).
- NOT_IN_CI: `test:dashboard-ui` (needs a dev server, UI_URL).

## Open questions (owner)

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

Page shape fixed for wave 2: `ext.DASH.boards = { pages: [{ id, title, filters: { wbs, phase, responsible, period }, widgets: [description with layout {x,y,w,h} on 12 columns] }] }`; old `ext.DASH.pages` / `layouts` stay and convert lazily.

Started 2026-11-04 after the owner was silent 10 minutes on the canvas (standing rule). Both commit on their branch only; the lead merges to main.
`app/package.json`, `ci-suites.mjs` and `test.yml` are claimed by `cpa-continue`: the new suites are registered when that claim is released.

## Canvas notes

- Rebuild: `cd docs/design/dash-canvas && node capture.mjs && node slice.mjs && node build.mjs && node render.mjs` (dev server on :33033).
- Literal `{{token}}` text in a board must be written `{&#8203;{token}&#8203;}`: the canvas runtime binds `{{...}}` even after entity decoding.
- Numbers on After views are an illustrative Riverside set (`kit.mjs`); acceptance stays "equal to the existing calculation per period".

## Next step

Owner reviews the canvas. If the owner does not reply within 10 minutes, start step 1 (description + catalogue core) and step 5
(Spider Modes import, `app/src/io/`) with parallel agents (owner's standing instruction, 2026-11-04), then step 2.
