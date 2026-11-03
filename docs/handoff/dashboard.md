# Handoff: Dashboard (DSH)

Roadmap: [docs/roadmap/dashboard.md](../roadmap/dashboard.md). PRD: [docs/requirements/dashboard.prd.md](../requirements/dashboard.prd.md).
Canvas: not built yet (step 0, next). Rewritten after every finished step. Updated 2026-11-04, branch `main`.

## Status

| Step | State | Evidence |
|---|---|---|
| PRD | done | `docs/requirements/dashboard.prd.md`, approach A (one widget description for tile and pane) taken by default: owner silent 10 minutes after the question on 2026-11-04 |
| 0 Canvas | open | next: canvas-to-app-html on the PRD |
| 1 Description + catalogue core | open | — |
| 2 Board v2 | open | — |
| 3 Tiles = panes | open | — |
| 4 Templates + suggestions | open | — |
| 5 Spider Modes import | open | — |
| 6 Agent | open | — |
| 7 Add-ins | open | — |

## Research behind the PRD (2026-11-03/04)

- Code map: dashboard storage `ext.DASH` (`app/src/workspace/logic/dashboardCompose.js`), Gantt panes `PANELS`
  (`app/src/analysis/gantt/settings.js:17`), plugin placements `dashboard.tile` / `kpi.card` validated but never rendered
  (`app/src/plugins/manifest.js:38-40`), no agent dashboard tool. PRD section 9 lists file:line.
- Spider inventory: 34 Modes in the large Spider sample project (client file; name never written in tracked files), 18
  with panes. Pane XML is `layouts.Source` `<Diags><Diag>`, each pane `<Graph><Source>` series. Style bit 64 = cumulative
  is the only bit confirmed across the sample; the rest are inferred.
- Other Levels Drive library: generic business templates with dummy data, no schedule metrics; 17 project-relevant ones
  parsed for layout and widget genres; 11 templates distilled (PRD 7.3 DSH-021). Not read: one 4.8 MB zip (download
  failed 3 times) and service-desk / sales / HR folders (out of scope).

## Open questions (owner)

PRD section 11: personal copy wanted; template default by project kind; Spider style bits; RD-07 reading; PowerPoint
export.

## Known gaps / notes

- `docs/registry/features.json` rows for DSH are not added yet: the file is claimed by the `claude-alice` session.
  Add them when the claim is released.
- No code changed. No test run (docs only).

## Next step

Run canvas-to-app-html on the PRD; publish; link it here and in `E:/devSchedule/mockups/INDEX.md`. If the owner does not
reply within 10 minutes of the canvas, start steps 1 and 5 with parallel agents (owner's standing instruction, 2026-11-04).
