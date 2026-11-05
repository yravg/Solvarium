# Handoff: Skedy accuracy flywheel

Roadmap: [../roadmap/skedy-accuracy.md](../roadmap/skedy-accuracy.md). PRD: [../requirements/skedy-accuracy.prd.md](../requirements/skedy-accuracy.prd.md). Updated: 2026-11-05.

## Status

| Step | State | Evidence |
|---|---|---|
| PRD, roadmap, PlanLab video read, baseline probe | done | this commit; frames in `.reanimate/planlab-skedy/` (git-ignored) |
| S1 PlanLab pack and robustness cases | open (next) | |
| S2 Ratchet | open | |
| S3 Rule fixes per family | open | needs S1 |
| S4 Scoreboard, rescue rate, default model | open | |
| S5 Builder benchmark | open | |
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

S1: add `app/src/agent/evalset.realworld.js` with the PlanLab and robustness cases (pending allowed), a suite `test:agent-realworld` in CI, failing first. Claim the files with `node tools/coord.mjs claim` before editing.
