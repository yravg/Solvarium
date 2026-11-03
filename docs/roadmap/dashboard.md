# Roadmap: Dashboard (DSH)

PRD: [docs/requirements/dashboard.prd.md](../requirements/dashboard.prd.md). Live state: [docs/handoff/dashboard.md](../handoff/dashboard.md).
This file changes only when scope changes. Written 2026-11-04.

## Goal

One Dashboard per project that can draw every Spider chart and pane (PRD section 6), starts from templates and
suggestions, is built or tailored by the chat agent through Propose / Accept, and takes widgets and templates from
Community and company add-ins. One widget description draws as a dashboard tile and as a Gantt pane.

## Gap list (2026-11-04, from the repo)

| Area | Today | Gap |
|---|---|---|
| Board | fixed overview + custom pages in `ext.DASH`, 6 element types, 4-column flow, no export | drag / resize grid, filters, data date band, drill-down, export, present mode |
| Charts | 14 Gantt pane types tied to the Gantt timescale, max 4; standalone SVG builders in reports, risk, lob, diagrams | one description for tile and pane; banana, baseline overlay, stacked components, IN / OUT, series options, distributions `d_dur` / `d_res`, PBS, calendar Gantt |
| Templates | named copies of pages per project, none built in | gallery, 11 study templates + schedule packs + Spider Mode sets, save / import / export / publish, suggestions |
| Spider Modes | not imported (`layouts.Source` `<Diags>` never parsed) | Modes to descriptions and Gantt layouts, unknown bits reported |
| Agent | no dashboard tool; `chatTlChart` precedent | create / add / remove / move / explain tools, eval cases, other doors |
| Add-ins | `dashboard.tile` / `kpi.card` validated, not rendered; no `dashboards` asset kind; no chart node in the view tree | template-only add-ins, code tiles, Showcase share |

## Steps (each with observable acceptance)

| # | Step | Acceptance |
|---|---|---|
| 0 | Canvas (canvas-to-app-html): Before / After boards for board v2, gallery, catalogue, widget editor, tile-as-pane, agent proposal, add-in tile, Mode import | canvas published, listed in `E:/devSchedule/mockups/INDEX.md`; owner review or the 10-minute rule |
| 1 | Widget description + catalogue core (pure, no UI) | `test:dashboard` (new): every PRD section 6 row has a query; values equal the existing builder on the construction demo; Mode 035 total = indirect + direct at every period; deterministic twice |
| 2 | Board v2 (12-column drag / resize grid, filters, data date band, drill-down, export, present mode) | old `ext.DASH` boards open with identical values (`test:wc-dashboard-compose` green); filter changes every tile; 375 px stacks without horizontal scroll |
| 3 | Tiles = panes | a description placed on the Gantt draws on the Gantt timescale with the same values; "Place in dashboard" makes the tile; Mode 047 draws 8 panes |
| 4 | Templates + suggestions | gallery with previews; every built-in template applies on the demo with no empty widget; suggestions say why and never offer cost charts without costs |
| 5 | Spider Modes import | every Mode of the large Spider sample project imports (fixture test, skips without the file); unknown bits listed |
| 6 | Agent tools + doors | agent eval cases in PRD 7.5 pass; nothing changes before Accept; one undo step; CLI / MCP hash equal |
| 7 | Add-ins | template-only add-in installs into the gallery with a badge; code tile sandboxed, scope-limited, placeholder after uninstall; Showcase share |

Order: 0, then 1, then 2 and 5 in parallel (2 owns the board UI, 5 owns `app/src/io/`), then 3, 4, 6, 7 (4 and 6
can run in parallel once 1 and 2 are on main).

## Open questions

See PRD section 11. Owner answers are recorded in the handoff.
