# Learning models (handoff)

Roadmap: `docs/roadmap/learning-models.md`. Updated: 2026-10-31.

| Step | State | Evidence |
|---|---|---|
| Survey and handwired study | done | roadmap, 2026-10-31 |
| 1 Holdout and gate | open | |
| 2 Evolved priority rule | open | |
| 3 Lognormal priors | open | |
| 4 Bug-replay benchmark | open | |
| 5 Planning evals and GEPA | open | |

Open questions: owner clears PSPLIB and DSLIB commercial terms.

Known failures: none, no code yet.

Next step: split `app/src/agent/evalset.js` and `evalset.broad.js` into frozen train and holdout, then gate `app/autoresearch/train-apply.mjs`.
