# Learning models (roadmap)

Goal: small, explainable models that keep improving scheduling, planning, risk analysis and app development, each proven on data it never trained on. Handoff: `docs/handoff/learning-models.md`.

Decision: build small models, skip neural reinforcement learning. A survey of high-star repositories and papers (2026-10-31) found no neural scheduler that beats a tuned priority rule plus search on this kind of instance at this size of data, and none that can explain a result to a planner.

## Rules every model follows

- Train only on public or synthetic data with a manifest. Client data stays out unless the owner says otherwise.
- Frozen train and holdout split. The gate: beats the current model on holdout and loses no case that passed.
- Each artefact is versioned with data hash and seed in `versions/manifest.json`, with a rollback flag.
- A model only suggests: a seed, a rule, a prior, a proposal. Orders replay through plain `airl(project, order)`. Edits go through `normalizeArgs`, `resolveEditIntent` and Accept.
- `src/engine/engine.js` stays untouched. j301_1 stays at 43.

## Fix first

- The eval sets have no holdout: 37/37 and 71/71 are training scores.
- `app/autoresearch/train-apply.mjs` has no gate, yet `autoApply` is on in the manifest.

## Steps, in order

| # | Step | Observable acceptance |
|---|---|---|
| 1 | Holdout split for `evalset.js` and `evalset.broad.js`, gate in `train-apply.mjs` | a change that loses a holdout case is refused |
| 2 | Scheduling: priority rule evolved by genetic programming (Chand 2018) in the `priority.rule` host, CP-SAT offline bounds | beats best of `RULES` by at least 1 % on holdout, sign test p < 0.05, replays through `airl`, j301_1 stays 43 |
| 3 | Risk: lognormal calibration of duration priors, nearest neighbour through `memory/similarity.js`; NumPyro and MAPIE offline | P50 and P80 coverage within 5 points on holdout |
| 4 | App development: bug-replay benchmark on the repo's own fix commits (SWE-bench method), repaired `app/autoresearch/`, Inspect for the runs | score reported per release, no lost case |
| 5 | Planning: engine-scored eval set extending `evalset.broad.js`, DSLIB cases, DSPy GEPA offline | beats the current prompt on holdout |

Watch, do not build yet: Wheatley (job-shop GNN).

## Open questions

- Owner: the names PSPLIB and DSLIB stay, cited as the research basis (decided 2026-11-01). The licence for commercial training is not verified.
- The pass bars above are first guesses. Set them after the first holdout run.
- arXiv 2607.27698 is worth reading before step 2.

## Handwired study (2026-10-31)

Studied `chenglou/handwired` for the surface map. Skip the runtime: it is a research Float32 relu and matrix runtime in a private package and has no DOM fit. The link to quran.oyenza.com is unconfirmed (the site answers 403, its metrics are unverified). Two ideas were adopted in the surface map: an independent oracle (exact id match) and every limit reports its fallback. Worth measuring only: `:has()` cost (about 19 rules, `.ws-center:has(.ws-bottom.max)` in `shell-bottom.css`) with a Gantt scroll trace, alternating before and after, medians.

Spec for benchmark and industry add-ins: `docs/requirements/case-packs.prd.md` (CASE-001 to 006). Step 2 here failed its gate on 2026-11-24; see docs/handoff/learning-models.md.
