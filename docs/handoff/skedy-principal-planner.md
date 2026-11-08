# Handoff: Skedy principal planner

Roadmap: [../roadmap/skedy-principal-planner.md](../roadmap/skedy-principal-planner.md). Related: [skedy-accuracy.md](skedy-accuracy.md), [skedy-agentic.md](skedy-agentic.md). Updated: 2026-11-08.

## Status

| Step | State | Evidence |
|---|---|---|
| P1 Scenario pack | done | `app/src/agent/samples/offshoreScenarios.js`: reuse-total 39 acts / 119 d, reuse-topside 37 / 164 d, two-platforms 45 / 124 d; no builder problem |
| P2 Planner checks | open | worker brief below |
| P3 Workflow runner | open | needs P2 |
| P4 Live-model probe | open | |
| P5 Gap fixes | open | needs P3 |
| P6 Report | open | |

## Baseline probe (2026-11-08, rule parser, no model)

Turns: 9 of 15 pass. Misses: planner shorthand (HLV mob slips, vessel arrives late, WOW), loose scope ("pile installation", "pipelay"), "jacket fabrication slips 2 weeks". DCMA on the references: #12 critical path test FAIL on every one (SS-driven critical activity, G4), critical density FAIL (marine campaign is linear, G5).

## Open questions (owner)

See roadmap: Phase B shape, use of the real schedule as a local fixture, industry order.

## Known failures

None from this work yet.

## Next step

P2 and P4 by workers (briefs in the session that started this file; checkpoint `.checkpoints/<worker>.md` in each worktree), then P3.
