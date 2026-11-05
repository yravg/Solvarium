# Handoff: Skedy accuracy flywheel

Roadmap: [../roadmap/skedy-accuracy.md](../roadmap/skedy-accuracy.md). PRD: [../requirements/skedy-accuracy.prd.md](../requirements/skedy-accuracy.prd.md). Updated: 2026-11-05.

## Status

| Step | State | Evidence |
|---|---|---|
| PRD, roadmap, PlanLab video read, baseline probe | done | this commit; frames in `.reanimate/planlab-skedy/` (git-ignored) |
| S1 PlanLab pack and robustness cases | done | `app/src/agent/evalset.realworld.js` (76 cases, 7 families) + `scripts/test-agent-realworld.mjs`; rules pass 47 / pending 29 / total 76, all 6 PRD §5 probes in. SHAs consolidated below. |
| S2 Ratchet | done | `app/src/agent/versions/ratchet.json` + `scripts/test-agent-ratchet.mjs`; floors: core 37/37, broad 75/116 (41 pending), dash 55/55, realworld 47/76 (29 pending). `--update` raises only; a lost pass or a lost case is red; self-check proves both. SHAs consolidated below. |
| S3 Rule fixes per family | open | needs S1 |
| S4 Scoreboard, rescue rate, default model | open | |
| S5 Builder benchmark | done | `samples/builderBriefs.js` (3 golden briefs), `builderScore.js` (pure, 6 weighted parts), `scripts/test-builder-accuracy.mjs`, `scripts/lib-builder-ratchet.mjs`. Sample-data builder scores: building 100, viaduct 63, process-plant 54 (217/300). Scorer self-checks pass; ratchet folds BUILDER 217/300. SHAs consolidated below. |
| S6 Harvest queue | blocked | needs skedy-agentic A1 |
| S7 Retrain scheduling-agent-3b | blocked | pipeline location (open question 1), skedy-agentic A6 gates |
| S8 Weekly report | open | |

## Baseline probe (2026-11-05)

Rule parser on the construction demo: 2 of 6 probe sentences pass. Misses: Indonesian, number words, code-within-WBS scope, per-child insert (rule path only). Detail in PRD §5.

## Open questions (owner)

See PRD §9: training pipeline location, Claude (login) default, harvested client sentences, first golden brief types.

## Known failures

None from this work (docs only). `docs/requirements/README.md` row not added: the file is claimed by `claude-dashboard` (stale); add the row when the claim is released.

## Next step

S2: ratchet (`versions/ratchet.json` + `scripts/test-agent-ratchet.mjs`), guard the core / broad / dashboard / real-world pass counts; a drop or a lost case is red. S1 done (see the status table). S3/S4 wait for ag-skedy (agent.js / Models tab).
