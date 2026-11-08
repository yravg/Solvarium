# Handoff: Skedy principal planner

Roadmap: [../roadmap/skedy-principal-planner.md](../roadmap/skedy-principal-planner.md). Related: [skedy-accuracy.md](skedy-accuracy.md), [skedy-agentic.md](skedy-agentic.md). Updated: 2026-11-08.

## Status

| Step | State | Evidence |
|---|---|---|
| P1 Scenario pack | done | `app/src/agent/samples/offshoreScenarios.js`: reuse-total 39 acts / 119 d, reuse-topside 37 / 164 d, two-platforms 45 / 124 d; no builder problem |
| P2 Planner checks | done | b495ae014, 15fd14ed7: all three references 100, sample builder 44, 8 mutations each drop exactly one check |
| P3 Workflow runner | done | `app/src/agent/workflow/scenarioRun.js`, `node scripts/test-skedy-offshore.mjs` (floors in `skedy-offshore.floors.json`) |
| P4 Live-model probe | done | `app/scripts/probe-skedy-offshore-model.mjs` (local, not CI; worker commit 0fa0df4c2). Results below |
| P5 Gap fixes | open | needs P3 |
| P6 Report | open | |

## Baseline probe (2026-11-08, rule parser, no model)

Turns: 9 of 15 pass. Misses: planner shorthand (HLV mob slips, vessel arrives late, WOW), loose scope ("pile installation", "pipelay"), "jacket fabrication slips 2 weeks". DCMA on the references: #12 critical path test FAIL on every one (SS-driven critical activity, G4), critical density FAIL (marine campaign is linear, G5).

## Live-model probe (2026-11-08, builder via Claude login, seed 1)

Builder score (scoreBuild, 0-100) per scenario: reuse-total / reuse-topside / two-platforms.

| source | reuse-total | reuse-topside | two-platforms | note |
|---|--:|--:|--:|---|
| sample data (warehouse) | 47 | 47 | 45 | 12 acts, 66 d every time (G1) |
| sonnet | 45 | 82 | 55 | 35 / 29 / 26 acts; right campaign shape by name; A before B on one HLV; reuse-total 175 d vs 119 (no SS overlap possible) |
| haiku | 53 | 55 | 49 | under-scoped (20 / 17 / 17 acts); piles before jacket set-down on two rows; no donor shut-in; two-platforms installs only |

Model findings, new gaps: G9 the builder prompt says "construction project schedules", allows finish-to-start only and shows `workdays: 5`, so SS overlaps and the 24/7 calendar cannot come out; G10 no demobilise activity visible in any model schedule; G11 `checkSpec` `no_logic` (array order) and `scoreBuild` openEnds (graph) disagree on one haiku schedule. `scoreBuild` phases reads 0-0.11 because it matches WBS names exactly: the concept-based planner checks (P2) are the judge.

## Open questions (owner)

See roadmap: Phase B shape, use of the real schedule as a local fixture, industry order.

## Known failures

None from this work yet.

## Next step

P2 and P4 by workers (briefs in the session that started this file; checkpoint `.checkpoints/<worker>.md` in each worktree), then P3.

## P3 stage table (passes / total, 2026-11-08)

| scenario | build | review (DCMA) | event | impact | recover | score |
|---|---|---|---|---|---|---|
| reuse-total | 1/1 | 16/18 | 5/10 | 5/5 | 3/3 | 81 |
| reuse-topside | 1/1 | 15/18 | 1/2 | 1/1 | 1/1 | 83 |
| two-platforms | 1/1 | 16/18 | 1/1 | 1/1 | 1/1 | 91 |

Pending (rule-parser misses, 6 of 14 event turns; expected, they are the P5 gap list): "Pile installation will be 25% slower" (scope I30,O40,P10,P40,T20, want I30); "HLV mob slips 10 days" and "The heavy lift vessel arrives one week late" (no edit proposed); "Allow 2 days WOW on the topside lift" (no edit); "Pipelay will take 3 days longer" (scope D20,V40, want L10); "Jacket fabrication slips 2 weeks" (no edit).
