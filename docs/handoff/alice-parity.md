# ALICE parity: handoff (live state)

Roadmap: [docs/roadmap/alice-parity.md](../roadmap/alice-parity.md). Existing generative layer: [docs/references/generative-scheduling.md](../references/generative-scheduling.md).
Owner request (2026-11-03): cover every gap, including the sources not read yet, then build all gaps.

## Source capture (2026-11-03)

- 11 ALICE videos transcribed with faster-whisper (medium, GPU) and filmed into contact sheets with the `/reanimate` skill (`frames.ts` one frame per 5 s, ETH talk one per 20 s; `sheet.ts filmstrip`). Transcripts, sheets and per-topic notes stay in the session scratchpad, outside the repo (thesis material).
- Reading zips: academic background only. Relevant: RCPSP with Alternative Subgraphs (a recipe = an alternative branch of several activities), feeds G2.
- `/reanimate` installed at `~/.claude/skills/reanimate` from github.com/NiazMorshed2007/reanimate (3f7a55a), Windows patch for `ffmpeg.exe`, notes in its SKILL.md.

## Status

| Step | Rows | State | Evidence |
|---|---|---|---|
| 0 | capture videos + zips | done | three notes (recipes, constraints, ETH talk); roadmap rows G8, G9, G16 corrected, G18-G30 added |
| 1 | G1 + G6 Recipe Matrix import / export, G18 formulas | done (logic + import routing) | `analysis/alice/recipeMatrix.js`, `formula.js`; CSV and XLSX open through `readSchedule` (layout `recipes`); the 4 ALICE sample books open, round trip identical (ALICE_RECIPE_DIR) |
| 2 | G4 crews as modes, G24 trickle down | done (logic) | Min..Max crews -> `ext.OPT.cfg.modes`; `crews.js` `minCrews` |
| 3 | G10 ranked objectives, G13 cost report | done (logic) | `objective.js` `rank` / `preset` / `budgetMs`, `compareScores`; `costReport.js` |
| 4 | UI: ranked objectives, crew sweep, cost report as PlanLab-parity (F90) rows; Recipe Matrix export button, G12 scatter, G25 What If card | done | F90 rows `alice-ranked`, `alice-crews`, `alice-cost`; export in F185; F185 What if tab (`windows/F185WhatIf.jsx`, logic `whatIf.js`, `test-alice-whatif.mjs` 9/9): levers labor / equipment / materials / rates / saturate, scenario list with deltas, generated solutions re-scored on one cost, working days vs cost scatter, card with Apply; checked in the browser on :33033 |
| 5 | G8 adjacency, G9 too-long check, G7 materials, G19 calendar override, G14 overtime | done (logic + F90 rows) | `adjacency.js` (forest search, soft links run `adj`), `materials.js` (stock repair, run `mat`), `operations.js`; F90 rows `alice-adjacency`, `alice-materials`, `alice-continuity` |
| 6 | G2 + G3 + G22 + G23 recipe library and editor window (draws adjacency groups too) | done | F185 Recipes window (`windows/F185Window.jsx`, logic `recipeEdit.js`): status, Copy / Delete / library, op edits incl. G9 continuity and G19 calendar, hours per op, recipe graph, Apply via `api.commit`, export, selective import, adjacency groups typed + solved; checked in the browser on :33033 (edit, Apply, export 2.5 KB xlsx, library, solve F1>F2>F3 fronts) |
| 7 | G15 4D / IFC, G17 .mpp, G26, G27 | done except G17 (parked) | G15 done: IFC reading and 4D playback already existed (F12, `workspace/logic/ifcBind.js`, no dependency); added the baseline generated from the model, `ifcModel.js` (recipe per IFC class, L / W / H / volume / level from the element box, supports from what each element stands on) and "From a BIM model (IFC)" in the F185 Zones tab (`test-alice-ifc.mjs` 5/5, checked on :33033). G26 done: `zones.js` placeholder model (levels x sections x recipes, quantities split, level on level) + re-zoning sweep, F185 Zones tab (`test-alice-zones.mjs` 10/10, checked on :33033). G27 done: `rebuild` keeps status, actual dates, remaining days and the data date (`test-alice-update.mjs` 5/5; What If and the generator already keep them) |

Tests: `node scripts/test-alice-{formula,cost,crews,objectives,recipes,adjacency,materials,operations}.mjs` (from app/), plus `test:objective`, `test:xlsx`, `test:parity-robust`, `test:projects`, `test:generative` green on 2026-11-03.

## Open questions

- Package / CI files (`app/package.json`, `scripts/ci-suites.mjs`, `.github/workflows/test.yml`) are claimed by `cpa-continue`; a new `test:alice` suite needs them (coordinate before commit).

## Parked for the owner

- G17 binary .mpp import. An .mpp file is an OLE compound file whose project streams (Props, FixedData, Var2Data) are undocumented and change between Project versions; the only complete readers are MPXJ (Java / .NET) and commercial libraries. A pure-JS reader means writing the compound-file layer plus reverse-engineering those streams, with no reference files in this repo. Today the import refuses .mpp with a message (`uploadGuard.js` IMP-004) and MS Project XML (MSPXML) is read in full, so users can save as XML from Project. Owner's call (GEN-001): add a dependency or a server-side converter (MPXJ), or keep the XML route.

## Next step

ALICE parity is built except G17 (parked above), G16 hard-coded sequence varied by the search, G28 exact ties on the day grid (partial by design) and G30 (no source). F185 still has no UI smoke script.
