# 0014 The UI never claims more than its proof gate shows

- Status: proposed
- Date: 2026-11-25
- Source: owner goal "state of the art ... correctly proven mathematically" (2026-11-24); docs/handoff/learning-models.md (step 2 failed its gate honestly)

## Context

Solvarium's measured gap on PSPLIB at 1,500 evaluations is j30 +0.26 % over optimum, j60 +0.60 % and j120 +2.65 % over best-known. A learned rule failed its holdout gate on 2026-11-24. A state-of-the-art statement must therefore come from a reproducible gate, not from intent.

## Decision

Every case pack row shows one rung of the claim ladder: `reproduces` (equals a published value), `at best-known`, `within x %`, or `no claim`. The rung is computed by the gate (same seed and evaluation count give the same number, never wall-clock) and a row never shows a rung higher than its proof. A failed gate is shown as failed. Reports quote the measured gap and the sign-test p, and say what was not checked.

## Consequences

- No marketing text or chat answer may say "state of the art" for a set whose row is below `at best-known` on a published bound.
- Proof certificates (data hash, seed, evaluations, reference source) let a third party rerun a row.
