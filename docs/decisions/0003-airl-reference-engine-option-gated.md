# 0003 AIRL levelling is the reference; engine features are option-gated, default off

- Status: accepted (owner standing rule, 2026-10-05 review)
- Source: docs/plans/decisions-2026-10-05-review.md "Standing rules" 1

## Context
AIRL (SolvaLevel) already matches or beats the reference tools on the benchmarks; the owner fears regressions in the engine that is already correct.

## Decision
Do not change AIRL results. Any feature touching `engine.js`, `analysis/parity/spider*.js` or AIRL levelling (F18, F57, ...) is option-gated, default off, and proven by a before/after clash check (`app/scripts/airl-clash.mjs`, PSPLIB j30/j120, repo fixtures) that shows identical results with the option off. Golden hashes and the invariants in CLAUDE.md stay green.

## Consequences
Finish-wave features were built only behind switches whose default keeps today's output. Benchmarks are a must (OPT-020): docs/references/benchmarks-2026-10-05.md.
