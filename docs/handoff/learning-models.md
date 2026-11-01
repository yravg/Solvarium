# Learning models (handoff)

Roadmap: `docs/roadmap/learning-models.md`. Updated: 2026-11-01.

| Step | State | Evidence |
|---|---|---|
| Survey and handwired study | done | roadmap, 2026-10-31 |
| 1 Holdout and gate | done | `scripts/lib-holdout.mjs`, `test:agent-holdout`, baseline `src/agent/versions/holdout-baseline.json` |
| 2 Evolved priority rule | open | |
| 3 Lognormal priors | open | |
| 4 Bug-replay benchmark | open | |
| 5 Planning evals and GEPA | open | |

Decided 2026-11-01 (owner): the names PSPLIB and DSLIB stay, cited as the research basis with https://www.om-db.wi.tum.de/psplib/.

Open questions: licence for training a commercial product on these sets; no licence text found for either on 2026-11-01. Owner or maintainers answer.

Known failures: none, no code yet.

The holdout is 36 of 153 cases by a hash of the question, 25 passing and scored, 11 pending generative kinds. `app/autoresearch/` still scores on the whole broad set; move it to the train side before its next run.

Next step: step 2 needs the PSPLIB terms cleared by the owner.
