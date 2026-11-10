# Learning models (handoff)

Roadmap: `docs/roadmap/learning-models.md`. Updated: 2026-11-10 (PRD MODEL-TRAIN: apply gate, autoApply off, holdout scoring).

| Step | State | Evidence |
|---|---|---|
| Survey and handwired study | done | roadmap, 2026-10-31 |
| 1 Holdout and gate | done (gate tightened 2026-11-10) | `scripts/lib-holdout.mjs`, `test:agent-holdout`, baseline `src/agent/versions/holdout-baseline.json` |
| 2 Evolved priority rule | open | |
| 3 Lognormal priors | open | |
| 4 Bug-replay benchmark | open | |
| 5 Planning evals and GEPA | open | |

Decided 2026-11-01 (owner): the names PSPLIB and DSLIB stay, cited as the research basis with https://www.om-db.wi.tum.de/psplib/.

Open questions: licence for training a commercial product on these sets; no licence text found for either on 2026-11-01. Owner or maintainers answer.

Known failures: none, no code yet.

The holdout is 36 of 153 cases by a hash of the question, 25 passing and scored, 11 pending generative kinds.

## Gate and apply (2026-11-10, PRD MODEL-TRAIN)

- `node scripts/train-apply.mjs snapshot` applies a change only when it loses no holdout case that passed AND gains at least one holdout case the current model does not pass (`gate()` in `scripts/lib-holdout.mjs`: `ok`, `lost`, `gained`). A change that gains nothing is refused with exit 2 and writes no version.
- After a successful snapshot the holdout baseline is rewritten to the applied version's pass set, so the next change must beat that version.
- `autoresearch/prepare.mjs` scores the holdout side (default). `AR_SIDE=train` scores the training side. After switching sides run `node autoresearch/loop.mjs --baseline`, or the loop compares against a `best.json` scored on the other side.
- `autoresearch/` reads its `best.json` and `results.tsv` from before this change: those rows are on the old full-set score and are not comparable.

## Decision pending (owner): autoApply is OFF

- Set 2026-11-10 by the MODEL-TRAIN change: `src/agent/versions/manifest.json` `autoApply` is `false`; `getAutoApply()` returns true only when the manifest or localStorage says so.
- Reason: a learned change must reach the holdout gate and a human before it is live. The gate was not tight enough (it checked only lost cases) and autoscoring ran on the whole set, so auto-apply on the old gate could ship an unproven change.
- Open for the owner: keep it off, or turn it back on. To turn it on: `node scripts/train-apply.mjs snapshot --auto-apply true ...` (after the gate passes) or `setAutoApply(true)` from `src/agent/liveTrain.js`. The browser toggle `airl.liveTrain.autoApply` is separate and is not changed by this.
- Not in this change: the browser chat's live-train toggle (`liveTrainOn`, default on) is a different switch.

## Open questions in this change

- The handoff said "move autoresearch to the train side"; the owner asked for the holdout side. The default is holdout (`AR_SIDE`), and the other reading is one env var away: owner to confirm.
- Step 2 (PSPLIB / DSLIB rule evolution) is still not built: the licence question is open, and no PSPLIB or DSLIB data is used.

Known failures: none in code.

Next step: owner decisions above (autoApply, side of autoresearch). Step 2 needs the PSPLIB terms cleared by the owner.
