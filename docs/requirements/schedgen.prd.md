# SchedGen: generative scheduling model (T-GEN-01)

Status: first level built 2026-11-11 on `wave/schedgen` (not merged). Live state and how to train or call it: [../handoff/schedgen.md](../handoff/schedgen.md).

## 1. Problem

The owner wants a dedicated learning model that recreates schedules at the detail of the Spider 1 km road demo and of the reference building project (layouts, rules, scripts, every Spider table), for every industry and for existing P6 or Excel projects, exposed over MCP so it can keep training.

## 2. Decisions

- D1 Small explainable model, no neural net: a pattern library of counts and sufficient statistics (`{ n, s, ss, min, max }`) per industry and for all, plus a naive Bayes classifier of activity names. Adding a project is an addition; two libraries merge by addition. Fits the learning-models roadmap rule (models suggest, the engine decides).
- D2 Seed knowledge first, learned values shrink toward it: `knowledge.js` holds the prior (87 work types, 51 crew roles, 19 materials, 10 industry templates). A learned duration or productivity counts only from 3 observations, is shrunk toward the prior (prior worth 5 observations, log scale) and is kept within a factor of 3 of it.
- D3 Client data rule: the committed model (`app/src/schedgen/model/library.js`) is trained only on the repo corpus (Spider samples, the 1 km road JSON exports, the P6 demo XER projects, the agent industry packs, the industry-demos specs once merged). Client files train the local model in `app/schedgen.local/` (gitignored). Source ids are hashes of file contents; no file, project, activity or person name is written outside the local classifier counts. Node callers (bridge, scripts) merge the local model over the committed one; the browser bundle uses the committed model only, so no client-derived counts ship to the live site.
- D4 Gate: training reuses `scripts/lib-holdout.mjs` `gate()` (no holdout case lost, at least one gained). The holdout split is frozen (FNV-1a with mixing, 2026-11-11). autoApply stays OFF: `--apply` writes only when the gate passes; `--init` is the deliberate restart.
- D5 Every output is checked by the app's own code: engine CPM (schedules), `validateProject`, strict DCMA 14 (`runHealth`), Monte Carlo (`analysis/risk/mc.js`), the F49 formula language, the F108 formula table, the F24 filter evaluator and the F71 script parser (`scriptModel`).
- D6 A generated project is a proposal: the chat answers with a preview and Accept opens it as a new project (`open_template` path); "make this schedule realistic" is a `plan_fix` proposal applied as one undo step; a field the project already has is never overwritten; missing logic is flagged with a suggestion and applied only when ticked.
- D7 The chat reads the spec from the words (rules only, `schedgen/intent.js`); a model's tool arguments never reach SchedGen, so the normalizeArgs / resolveEditIntent path is not involved (no edit intent is parsed).
- D8 .sprj output: one call site (`solv.gen.export { format: 'sprj' }`) loads `app/src/io/sprjWrite.js` `encodeSprj` when the industry-demos wave merges it; until then it answers `unavailable` and Spider JSON is the export.

## 3. Requirements

| Id | Requirement | Status |
|---|---|---|
| GEN-01 | Ingest sprj, Spider JSON, XER, MSPDI, Excel / CSV, industry packs into features (`learn/ingest.js`, `learn/features.js`) | done |
| GEN-02 | Classifier name -> work type, trainable by counting (`learn/classify.js`) | done (first level; confusions listed in the handoff) |
| GEN-03 | Library: durations (lognormal), productivity per unit, crews, cost per day, succession n-grams with link type and lag, calendars, progress ratio / slip / done curve, three-point ratios from opt / pes siblings, Spider table counts and columns, layout columns, script commands, formulas, filters | done |
| GEN-04 | Generate 10 industries (commercial building, bridge / civil, road, offshore HUC, refinery turnaround, solar farm, pipeline, mining, hospital fit-out, generic) at zone detail with WBS, quantities, crews, resources with limits, materials, costs and cost centres, calendar with holidays and weather, logic with learned overlaps and lags, baseline, 5 progress versions, opt / exp / pes | done |
| GEN-05 | Rules and automation: user fields with formulas, formula table rows with triggers, saved filters, scripts with run-after hooks, layouts, reports, target areas; all run in the app's evaluators | done |
| GEN-06 | Spider JSON with every table that is non-empty in the corpus or the reference project (90 tables) | done; .sprj waits for D8 |
| GEN-07 | Enrichment proposal for sparse projects (types, quantities, crews, costs, three-point, rules; logic flagged) | done |
| GEN-08 | Realism score: durations per type, links per activity, FS share, lag share, critical share, float, resource roughness, DCMA, progress consistency, table coverage, rules, MC range | done |
| GEN-09 | Training script with the holdout gate, committed and local | done |
| GEN-10 | MCP: solv.gen.industries / generate / enrich / evaluate / export / learn / train and the prompt generate-realistic-schedule | done |
| GEN-11 | Chat route and the New schedule "Generate realistic detail" option | done (browser walk not run) |
| GEN-12 | Target duration ("18-month") fitted by the size driver | done |

## 4. Not in scope of this level

Neural models; learning from PSPLIB / DSLIB (licence open, learning-models roadmap); resource-levelled (RSC) generation; the industry-demos specs as corpus (waits for that merge).
