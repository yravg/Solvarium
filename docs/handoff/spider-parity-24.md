# Spider parity 24-file gate — handoff

Worktree `wt-ag-sp-gate`, branch `ag/sp-gate`. Gate: `app/scripts/test-spider-parity24.mjs` (needs `AIRL_SPIDER_PACK`). Run from `app/`: `node scripts/test-spider-parity24.mjs`.

## Status

| Step | State | Commit | Gate (default = alapFinish) |
|------|-------|--------|------------------------------|
| 1. 24-file gate script | done | `1076480a6` | baseline: start asc 144/424 sf, 184/424 fin, 4/24 exact; alapFinish 245/424 sf, 281/424 fin |
| 2. F162 (complete-without-FactFin) | done | `b39affb27` | alapFinish 339/424 sf, 381/424 fin, 24/24 finish exact |
| 3. F163/F166 (default = alapFinish) | done | `656f87bf0` | default 339/424 sf, 381/424 fin, 24/24 exact |
| 4a. in-progress rows (display start) | done | `c76a1068a` | default 376/424 sf, 381/424 fin, 24/24 exact |
| 4b. ties on .001/.002 | blocked | — | see below |
| 5. handoff | done | this file | — |

## What is done

- **Step 1** — `test:spider-parity24` imports each `1km_(road|CS)*.sprj` in `AIRL_SPIDER_PACK/runs/20261104-1816-useinsched-sweep/data`, levels it with `runSpiderLevel` under start / alapStart / alapFinish asc and the app default, and compares every activity Start/Fin (and the `fin` finish) to Spider's `*_oper.txt` to the second. SKIP without the pack; `--json`, `--min-rows`, `--min-finish` gate the default totals. Registered in `NOT_IN_CI`.
- **Step 2** — `networkFromSpider` marks an activity whose volume is fully done (`VolFact == VolPlan > 0`) but whose `FactFin` the scenario export dropped (exp/opt/pes .003/.004/.005) as Complete, finish = `FactStart + DurFact` working hours on the effective calendar. Unit test in `test-spider-progress.mjs`.
- **Step 3** — the default levelling priority is `alapFinish` asc (least float). Changed `state/spider.js` NO_LEVEL, `calcOptions.js` RCS_DEFAULTS, `cmdSession.js` SM_CREATERESDEPS / SM_FIXSKILLSBYWBS, `xlg/rulesDemo.js` ENG-02, `spiderParity.js` `spiderParityRsc` order. `cmdSched.js` DEFAULT_PRIOR = alapStart left: it is the PROJSETSCHED script command, and Spider's own doc (RCS-007, probe RSC03) names AlapStart.
- **Step 4a** — the gate now compares `run.rows.get(code).start` (the ACTUAL start of an in-progress activity) to Spider's `Start` column, not the resume point `res.S[i]`. Spider's `AsapStart` is the resume point.

## Blocked / open (4b and the remaining rows)

After 4a the default is **376/424 start+finish, 381/424 finish, 24/24 finish exact**. The 48 rows that still differ fall into four groups:

1. **trs/brr late-finish "tie" (24 rows, the step-4b target).** `trs` (Traffic signs, 2.5 h) and `brr` (Barriers, 22.7 h) share a crew and both feed `fin`. In the logic CPM they tie on late finish (02/03 11:29), so Solvarium's `alapFinish` field ties and the tie-break (shorter duration) puts trs first. Spider's stored late finishes differ (brr 12:38, trs 15:08) because Spider's `AlapFin` priority uses the **resource-feasible (resource-constrained) late finish**, not the logic CPM late finish, and those chained brr -> trs -> fin. Not a plain tie-break: swapping `duration` and `total float` in `spiderRsc.js keyOf` raised `alapFinish` to 384/424 but **broke 15 checks in test:spider-rsc** (the current "shorter duration, then float" tie-break is documented and probed), so the swap was reverted. A correct fix needs Spider's exact `AlapFin` semantics (a resource-feasible late-dates pass feeding the priority field, or the stored AlapFin reuse). The .sprj does NOT store AlapFin for these rows (only Spider's export does), so there is no stored value to read.
2. **drl complete-without-FactFin finish (9 rows).** Step 2 chose `FactStart + DurFact` on the calendar, which lands at 14:00; Spider's stored FactFin is 18:00 (Spider rounds the 5.6-day actual up to a 6-day boundary on its 10 h/day calendar). The 18:00 value is only in Spider's export, not the .sprj. `FactStart + DurFact` is the documented choice; the bot's 348/424 / 390/424 used Spider's exported Fin directly.
3. **pnd (Retention Pond) duration (10 rows).** A Productivity activity whose computed duration differs from Spider's in the CS and scenario files (66.7 / 74.1 / 90.9 / 51.9 / 46.7 / 63.6 h). Not in the brief's step-4 scope.
4. **codes "2" / "3" start (5 rows, CS files).** Start at 08:00 vs Spider's 18:00. Not investigated (not in the brief's step-4 scope).

## Verification

`test:spider-rsc`, `test:spider-golden`, `test:spider-progress`, `test:spider`, `test:spider-app`, `test:spider-modes`, `test:agent-spider`, `test:spider-noleak`, `test:script-cmds`, `test:res-periods`, `test:xlg-rules`, `test:xlg-rules-apply`, `test:ws-c04`, `test:prev-version`, `test:rcs-relprio`, `test:uiwire`, `test:varload-toggle`, `test:engine`, `test:agent`, `test:dcma-strict` all pass after the four commits.
