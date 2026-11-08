# Handoff: Skedy principal planner

Roadmap: [../roadmap/skedy-principal-planner.md](../roadmap/skedy-principal-planner.md). Related: [skedy-accuracy.md](skedy-accuracy.md), [skedy-agentic.md](skedy-agentic.md). Updated: 2026-11-08.

## Status

| Step | State | Evidence |
|---|---|---|
| P1 Scenario pack | done | `app/src/agent/samples/offshoreScenarios.js`: reuse-total 39 acts / 119 d, reuse-topside 37 / 164 d, two-platforms 45 / 124 d; no builder problem |
| P2 Planner checks | done | b495ae014, 15fd14ed7: all three references 100, sample builder 44, 8 mutations each drop exactly one check |
| P3 Workflow runner | done | `app/src/agent/workflow/scenarioRun.js`, `node scripts/test-skedy-offshore.mjs` (floors in `skedy-offshore.floors.json`) |
| P4 Live-model probe | done | `app/scripts/probe-skedy-offshore-model.mjs` (local, not CI; worker commit 0fa0df4c2). Results below |
| P5 Gap fixes | done | a2ece13b4, 42f78f9cf, e1f572d4c (merge 4a0d0f4d6): shorthand expands on the edit path only; `test:skedy-p5`; BUILDER ratchet 64 |
| P6 Report | done | scorecard https://claude.ai/artifact/NB58nGArNZhb8TWKMwphp1 (stage table, 12 packs, explore, gap table) |
| B1 Packs core + 4 packs | done | 258b1d3ff, merge 0468d4d40; `test:industry-packs` in CI; follow-up: concepts widened to real planner wording (sk-packs-a) |
| B2 8 more packs | done | a00387ee3; second planner review fixes d1a262263 (merge 34bbcb252): every reference 100, ≤ 35 acts |
| B3 Plugin + CLI | done | 6e37fd6c6, cacebb057; `node scripts/build-skedy-plugin.mjs --check` (15 files from 12 packs); zip `E:/dev/yra-plugins/skedy.zip` |
| B4 App uses packs | done | 3ce0f9734, a10890b88; builder sample 89-100 per pack (`test:skedy-b4`); BUILDER ratchet re-baselined 217 -> 49 by owner, now 64 |
| C1 Update cycle | done | 004ecb76f; `test:skedy-updates` on the five 1 km road versions |
| C2 Development folder | done | cc61ee0ce, 20c55c169, d0e6ac433: 16 projects on Projects home, run panel, saved runs, update cycle; `test:devfolder-ui` (CI e2e) |
| C3 Jev judge | done | 3bb742ce0; `test:jev-scope` in CI; live offshore 1 right / 0 wrong / 3 abstain |
| C4 Real-data probe | done | 64f391a19 `probe-skedy-real.mjs` (local, gitignored paths). Findings: real offshore wording leaves half the pack concepts unmatched; DCMA #12 fails on the real schedule too |
| C5 Explore scenarios | done | 019fe54ff, 358d6846b, fe5c2ea2a: what-ifs, 10-12 solutions each, time vs cost scatter in the Development run panel; `test:skedy-explore` |

Worker rules learned 2026-11-08: worktrees on E (`E:/devSchedule/wt-sk-*`) with their own `npm ci --cache /e/npm-cache`; never junction node_modules (a `git worktree remove --force` deleted through it); no OpenCode workers for now (its DB filled C:); workers never `git stash` (the stash list is shared).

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

None from this work. Pre-existing fast-gate failures owned elsewhere: analysis-reports, analysis-i18n, help, ws-c10, engine-rs, acumen-risk-golden (uncommitted edit of another session).

## Open gaps (2026-11-08)

- DCMA #12 on the real P6 export: passes since B4 (the earliest critical activity drives its successors only by SS; the test now picks the next one, delay 10 wd moves the finish 10 wd). Remaining real-file fails: #2 leads, #3 lags, #4 FS share, #6 high float, #8 high duration (schedule design, not engine).
- reuse-topside review 17/18: high float 13.5 % (engineering and procurement chains not tied to need dates).
- Clause numbers flagged verify in `contracts.js` (NEC4 63.5, A201 15.1.3, JCT master programme): confirm before the Contract tab shows them.
- Plugin pressure scenarios: 6 / 6 PASS (`plugins/skedy/tests/pressure-results.md`); no case reached a CPM run.
- Standards deferred until titles are confirmed: ASME PTC 46, IEC 61400-22, EN 50600, TIA-942.

## Next step

Pressure run with a schedule file attached (CPM half of cases 1, 4, 6); confirm NEC4 63.3 vs 63.5. Contract tab work is its own feature: `docs/handoff/contract-tab.md` (lead session on branch `ct/contract-tab`).

## P3 stage table (passes / total, 2026-11-08)

| scenario | build | review (DCMA) | event | impact | recover | score |
|---|---|---|---|---|---|---|
| reuse-total | 1/1 | 16/18 | 5/10 | 5/5 | 3/3 | 81 |
| reuse-topside | 1/1 | 15/18 | 1/2 | 1/1 | 1/1 | 83 |
| two-platforms | 1/1 | 16/18 | 1/1 | 1/1 | 1/1 | 91 |

Pending (rule-parser misses, 6 of 14 event turns; expected, they are the P5 gap list): "Pile installation will be 25% slower" (scope I30,O40,P10,P40,T20, want I30); "HLV mob slips 10 days" and "The heavy lift vessel arrives one week late" (no edit proposed); "Allow 2 days WOW on the topside lift" (no edit); "Pipelay will take 3 days longer" (scope D20,V40, want L10); "Jacket fabrication slips 2 weeks" (no edit).
