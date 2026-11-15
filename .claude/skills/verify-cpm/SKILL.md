---
name: verify-cpm
description: Prove early-start and float properties of solveCPM on generated schedules. Use when a change touches app/src/engine/engine.js or the XER round trip.
---

# Verify CPM

The property is this. On a generated schedule with a 7-day calendar, an early start is never before its finish-to-start or start-to-start predecessor plus a non-negative lag, total float is never negative without a constraint, a second `solveCPM` matches the first, and an XER export then import keeps durations and makespan.

The harm is a successor that starts too early, or a float that goes negative on an unconstrained activity.

## Run

From `app/`:

```bash
npm run test:cpm-props
```

The file is `app/scripts/test-cpm-props.mjs`. It calls `solveCPM` in `app/src/engine/engine.js`. The negative control builds a result whose successor early start is one day too soon and requires the check to reject it.

## Scope

Chains of length 2 to 4 with duration 0 to 2 and lag 0 to 1 are exhaustive. Thirty more networks are random, seeded by `mulberry32`. This is not a proof for every schedule, and it does not cover calendars with weekends, progress, or constraints other than "float may be negative when a constraint is present".

JavaScript has no model checker wired into this repo. Another agent owns `docs/statecharts/`. Do not add a TLA+ model there. This check runs the real function on generated inputs.

## When the code changes

If you change `solveCPM` or `toXER`, run the command again. If you intend a new early-start rule, change the predicate in the test in the same commit and say why. The sync point for this description is the commit that added `test:cpm-props`.
