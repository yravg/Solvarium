# Design canvases

The register of every design canvas this project publishes to. Sessions do not share memory: read this file before you touch a canvas, update it when you publish. The Hub shows it on the project page as the Design canvases panel; the Brief cell is what its Push button sends by default.

Status source for requirements is the coverage table in `docs/requirements/planlabai.prd.md`, never a canvas.

## Canvases

| Key | Canvas | Scope | Boards | Last publish | Last writer | Brief |
|---|---|---|---|---|---|---|
| FS | [SchedMate Spider Feature Screens](https://claude.ai/artifact/WH6FRrvEVi512rGZbHLDRW) | Base programme: F01-F75, U01-U13, ALG, Index. Contract `docs/WORKSPACE.md`, register `docs/plans/canvas-alignment/README.md` | 101 | 2026-10-19 · `1792383983-0ce3` · five Status boards (have vs remaining, per Spider / P6 / Excel import), data `feature-screen-status-2026-10-19.json` | session 28fa60d9 | |
| PL | [Solvarium — full PRD coverage, agents led by Skedy](https://claude.ai/artifact/1MrkeNLectNJjwzs9nv3bv) | PlanLab AI parity. Page Solvarium: S00 build status, S01-S27 on real app chrome with Before / After. Page Original SchedMate boards: cover, requirement matrix, A01-A27, unchanged. PRD `docs/requirements/planlabai.prd.md` | 58 | 2026-11-02 · `1793587056-56a4` · Solvarium page added | session a108ed14 | Set the cover and the requirement matrix from the coverage table in `docs/requirements/planlabai.prd.md` |
| XLG | [Excel Gantt Studio](https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo) | Solvarium as a spreadsheet add-in (Excel / WPS / GridCraft ribbon, Solvarium ADD-IN tab, right task panes, dialogs), FS board format. PRD `docs/plans/excel-gantt-studio.prd.md`, windows F114-F117; rows 6-12 (Solvarium Field tab) PRD `docs/plans/xlg-field.prd.md`; rows 13-14 (Solvarium Contract tab) PRD `docs/plans/xlg-contract.prd.md`; row 15 (Profiles group) PRD `docs/plans/xlg-rates.prd.md` | 76 | 2026-10-21 · `1792590628-e3a2` · row 15 added (boards 71-76, cards XLG-207..230) | session 9ad49350 | |
| EXT | [Extensions and Community](https://claude.ai/artifact/4LsydRnLxYTuJM2WPQzaFv) | Extensions store, Dev Tools, Community pages. PRD `docs/plans/extensions-community.prd.md` | see live canvas | 2026-11-01 read · `1793531681-9c4f` · register row added late | - | |
| GDS | [Solvarium Google Drive and Sheets](https://claude.ai/artifact/VwhpyrwrXga9RiMWy4tNw1) | Google Drive and Sheets, window F188, Home recent strip, Drive links in posts. PRD `docs/requirements/google-drive-sheets.prd.md`, source `docs/design/gds-canvas/` | 5 | 2026-11-05 · `1793811524-c50e` · first publish (cover, GD01-GD04) | session solvarium-60 | |
| CT | [Solvarium Contract tab](https://claude.ai/artifact/DtX5tgDsSAEFih8JSYKAWh) | Contract tab: Agreement, Milestones + LD, LD terms, Exhibit A, Exhibit C, Exposure, Notices + EoT, empty / error / narrow / dark states, F130-F133 panes. HTML canvas, After only, real chrome. PRD `docs/requirements/contract-tab.prd.md`, source `docs/design/contract-canvas/` | 13 | 2026-11-08 · `1794119848-36f7` · first publish (CT01-CT13, 20 states) | worker ct-canvas | |
| OLD | [Earlier canvas](https://claude.ai/artifact/Ku8VUASLmMe3DRtHibJXLD) | Owner-feature and gap cards, logged to 2026-09-30 in `design-canvas-log.md`. Not checked since | - | 2026-09-30 · `1790748683-aab9` | - | |

## Rules for parallel sessions

1. One writer per canvas at a time. Before a publish, look in `.checkpoints/` for another agent whose `task` names the same canvas and whose `next` is not `finished`; if there is one, wait or take other boards.
2. Name the canvas in your checkpoint `task` line as `canvas <key>` (for example `canvas FS`, then the boards), so rule 1 works for the next session and the Hub shows you as its writer.
3. Read `project/canvas.json` again right before the publish. Send it only when the layout changes, and change only your own keys.
4. A refused publish means someone saved meanwhile: re-read the files it names and redo the edit. Never force.
5. After a publish, update the "Last publish" and "Last writer" cells above and add one line to `design-canvas-log.md`, starting with the key: `- <date> · <key> · <version id> · <boards> · <reason>`.
6. A new canvas gets a row here in the same commit that first mentions it.
alice-canvas | canvas (source docs/design/alice-canvas) | https://claude.ai/artifact/JAaMKWfTBe1xbVh4yFhTon | ALICE in Solvarium, version 2: one board per ALICE screen (A01 Recipe List, A02 Import Recipes, A03 recipe graph, A04 task card, A05 DURATION / Operation Continuity, A06 Recipe Matrix in GridCraft, A07 Project Resources, A08 plan view and supports, A09 Adjacent Groups, A10 What If, A11 Optimization and Solutions) plus A00 map. A2 Ledger style on Solvarium tokens, After only, real chrome (:33033). 47 stories: 24 built, 12 partial, 11 new. Roadmap docs/roadmap/alice-parity.md.
