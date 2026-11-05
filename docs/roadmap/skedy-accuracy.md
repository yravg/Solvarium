# Roadmap: Skedy accuracy flywheel

PRD: [../requirements/skedy-accuracy.prd.md](../requirements/skedy-accuracy.prd.md). Live state: [../handoff/skedy-accuracy.md](../handoff/skedy-accuracy.md). Related: [skedy-agentic.md](skedy-agentic.md) (A1 traces, A4 builder chat entry, A6 own model), [learning-models.md](learning-models.md) (holdout, GEPA).

## Goal

Every Skedy miss becomes a kept case, every version scores at least as well as the last, and the fallback model and the builder are chosen and tuned by measured numbers.

## Gap list

| # | Gap | Evidence |
|---|---|---|
| G1 | Eval cases are written by us on one demo project; no PlanLab shapes, no Indonesian, no number words, no multi-turn | PRD §5 probe |
| G2 | No ratchet: a set can lose a case without a red gate | `versions/manifest.json` has no pass counts |
| G3 | Model eval results are not stored; no rescue rate; default model is a guess | Models tab `runEval` |
| G4 | Builder output is checked for validity, not for closeness to a good schedule | `scheduleBuilder.checkSpec` |
| G5 | Thumbs and Reject are stored but nothing learns from them | `agentCards.js` `setFeedback` |
| G6 | `scheduling-agent-3b` training pipeline not in the repo | grep 2026-11-05 |

## Steps, in order

| # | Step | Observable acceptance |
|---|---|---|
| S1 | PlanLab pack and robustness families as cases (SKA-001, SKA-002). Failing ones enter as `pending` with a reason. | new suite lists every case with pass / pending; the 6 probe sentences are in it |
| S2 | Ratchet (SKA-005): pass counts per set per version; drop = red. | test fails on a constructed drop, passes when restored; in CI |
| S3 | Rule fixes for the pending cases, one family per commit (number words, Indonesian, scope intersection, per-child insert). | pending count goes down, no other case lost, `test:agent` green |
| S4 | Scoreboard and rescue rate (SKA-010, SKA-011); then the default model decision (SKA-012). | Models tab table after a run; rescue rate shown; owner picks default from the numbers |
| S5 | Builder benchmark (SKA-020), then round-trip briefs (SKA-021). | `test:builder-accuracy` scores the sample-data builder; in CI |
| S6 | Harvest queue (SKA-006), after skedy-agentic A1. | a thumbs-down turn shows as a sanitised candidate; accepting it adds a case |
| S7 | Retrain `scheduling-agent-3b` (SKA-013), gated by skedy-agentic A6. | new tag beats old on holdout, no lost case |
| S8 | Weekly report (SKA-040) and the accuracy number (SKA-041). | report lands in the handoff each week |

## Rules every step keeps

Failing test first; suites of the area; fast gate; CHANGELOG; What's new for a user-visible change; handoff row. No client data in any case. Model never edits.
