---
name: skedy-update
description: Run the periodic update cycle (weekly or monthly) on a schedule - data date, progress, re-forecast, variance to baseline and to last period, new critical path, float erosion, narrative. Use when statusing a programme or comparing schedule versions.
---

# Skedy update

Code: `app/src/agent/update/periodUpdate.js` (`runUpdate`, `updateCycle`), built on `analysis/progress/status.js` and `forensics/monthly.js`.

Steps per period:
1. Set the data date from the status source.
2. Apply progress: actual start, actual finish, remaining duration. Keep out-of-sequence progress and name the logic mode.
3. Re-forecast with CPM.
4. Variance to baseline and to the last period: finish, critical path, float on the near-critical set.
5. Explain each movement by path and cause (`../skedy-mode/principles/explain-the-movement.md`).
6. Write the narrative: progress, forecast, variance, next-period risks.

Run: `node scripts/skedy.mjs update <baseline> <v2> [<v3> ...]` from `app/`. Public demo data for tests: the five Spider `1km_road.00N.sprj` versions.

Cadence comes from the contract (`../skedy-industry/references/contracts.md`), else the pack.
