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
| 4 | UI: Recipe Matrix export button, ranked objectives + run time in Optimize, crew sweep, cost report, G12 scatter, G25 What If card | open | |
| 5 | G8 adjacency, G9 too-long check, G7 materials, G16 supports, G19 calendar override | open | |
| 6 | G2 + G3 + G14 + G22 + G23 recipe library, editor, overtime | open | |
| 7 | G15 4D / IFC, G17 .mpp, G26, G27 | open | |

Tests: `node scripts/test-alice-{formula,cost,crews,objectives,recipes}.mjs` (from app/), plus `test:objective`, `test:xlsx`, `test:parity-robust`, `test:projects`, `test:generative` green on 2026-11-03.

## Open questions

- Package / CI files (`app/package.json`, `scripts/ci-suites.mjs`, `.github/workflows/test.yml`) are claimed by `cpa-continue`; a new `test:alice` suite needs them (coordinate before commit).

## Next step

Step 4: the UI for what step 1-3 built (Optimize window: ranked objectives, run time, crew sweep, cost report; strategy front scatter), then step 5 engine constraints.
