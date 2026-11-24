# Learning models (handoff)

Roadmap: `docs/roadmap/learning-models.md`. Updated: 2026-11-10 (PRD MODEL-TRAIN: apply gate, autoApply off, holdout scoring).

| Step | State | Evidence |
|---|---|---|
| Survey and handwired study | done | roadmap, 2026-10-31 |
| 1 Holdout and gate | done (gate tightened 2026-11-10) | `scripts/lib-holdout.mjs`, `test:agent-holdout`, baseline `src/agent/versions/holdout-baseline.json` |
| 2 Evolved priority rule | built, gate FAIL (2026-11-24) | `app/scripts/evolve-rule.mjs`, `app/bench/evolved-rule.json` |
| 3 Lognormal priors | open | |
| 4 Bug-replay benchmark | open | |
| 5 Planning evals and GEPA | open | |

Decided 2026-11-01 (owner): the names PSPLIB and DSLIB stay, cited as the research basis with https://www.om-db.wi.tum.de/psplib/.

Decided 2026-11-24 (owner, in chat): PSPLIB and DSLIB may be used for the commercial product (used globally); no licence text was found, so this rests on the owner's confirmation.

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

## Step 2 run (2026-11-24, PR #33)

- `node scripts/evolve-rule.mjs --gens 150 --sample 350 --seed 12`: linear rule over 8 features (LST, LFT, TF, ES, transitive successors, dur, work, successors), (1+8) strategy, starts at LST. Split: 709 train / 251 holdout by sha1(id)[0] < 64. Baseline: LST (best single rule on train).
- Train: -0.45 % makespan, 144 wins / 100 losses, p = 0.006. Holdout: -0.09 %, 40 / 42, p = 0.91. Gate (>= 1 %, p < 0.05): FAIL. A 60-generation run: holdout +0.02 % worse. Overfits the train sample; no gain that transfers.
- Reference gap (bench-engines, 1,500 evaluations of the search, not this rule): j30 +0.26 % over optimum, j60 +0.60 %, j120 +2.65 % over best-known.
- Next: richer rule space (genetic programming trees, or a rule per resource-tightness band) and a better serial/parallel generator choice, judged on the same holdout. Not wired into the app.

## 2026-11-25 spec and ADR wave (PR #33, draft)

- Done: `docs/requirements/case-packs.prd.md` (case packs: industries and public research as add-ins; CASE-001..006 framework + PSPLIB, CASE-201..209 value objective incl. the article's `pDRAG = CI x DRAG`, `dV = pDRAG x V_d` as a screening exposure; section 6b open-source licence table). ADR 0012 (packs are data under a new asset kind `cases`), 0013 (Rust first, third-party `.wasm` stays `priority.rule`), 0014 (claim ladder). All proposed, not accepted by the owner.
- Found while checking the code: the manifest validator (`app/src/plugins/manifest.js`) rejects unknown top-level keys and `.wasm` for any point but `priority.rule`; the first draft of the spec assumed a top-level `kind` and was corrected.
- Not built: no Rust crate, no validator change, no Case board. Nothing here changes the app.
- Owner decisions open: accept or change ADR 0012-0014; real case or synthetic for the first value pack; whether SDPM success-probability trends join CASE-205; Esri open-data licences per dataset; AIS data source.
- State-of-the-art evidence: see docs/references/rcpsp-state-of-the-art.md when present (benchmark runs at 50,000 evaluations were still running at the time of this entry).
