# Spider parity 24-file gate — handoff

Worktree `wt-ag-sp-gate`, branch `ag/sp-gate`. Gate: `app/scripts/test-spider-parity24.mjs` (needs `AIRL_SPIDER_PACK`). Run from `app/`: `node scripts/test-spider-parity24.mjs`.

## Status

| Step | State | Commit | Gate (default = alapFinish) |
|------|-------|--------|------------------------------|
| 1. 24-file gate script | done | `1076480a6` | baseline: start asc 144/424 sf, 184/424 fin, 4/24 exact; alapFinish 245/424 sf, 281/424 fin |
| 2. F162 (complete-without-FactFin) | done | `b39affb27` | alapFinish 339/424 sf, 381/424 fin, 24/24 finish exact |
| 3. F163/F166 (default = alapFinish) | done | `656f87bf0` | default 339/424 sf, 381/424 fin, 24/24 exact |
| 4a. in-progress rows (display start) | done | `c76a1068a` | default 376/424 sf, 381/424 fin, 24/24 exact |
| 4c. F162 needs DurFact (minute-cpm regression) | done | `e0f602e0b` | 381/424 fin (unchanged) |
| 4d. F162 finish rounds DurFact to a whole day | done | `2c69b4df3` | default 390/424 fin, 24/24 exact |
| 4b. trs/brr + pnd (34 rows) | blocked | — | see below |
| 5. handoff | done | this file | — |

## What is done

- **Step 1** — `test:spider-parity24` imports each `1km_(road|CS)*.sprj` in `AIRL_SPIDER_PACK/runs/20261104-1816-useinsched-sweep/data`, levels it with `runSpiderLevel` under start / alapStart / alapFinish asc and the app default, and compares every activity Start/Fin (and the `fin` finish) to Spider's `*_oper.txt` to the second. SKIP without the pack; `--json`, `--min-rows`, `--min-finish` gate the default totals. Registered in `NOT_IN_CI`.
- **Step 2** — `networkFromSpider` marks an activity whose volume is fully done (`VolFact == VolPlan > 0`) but whose `FactFin` the scenario export dropped (exp/opt/pes .003/.004/.005) as Complete, finish = `FactStart + ceil(DurFact / hoursPerDay) × hoursPerDay` on the effective calendar (a completed activity has `DurFact > 0`; its finish is the end of the last working day it touched, so a 5.6-day actual rounds to 6 days). Unit tests in `test-spider-progress.mjs` and `test-spider-minute-cpm.mjs`.
- **Step 3** — the default levelling priority is `alapFinish` asc (least float). Changed `state/spider.js` NO_LEVEL, `calcOptions.js` RCS_DEFAULTS, `cmdSession.js` SM_CREATERESDEPS / SM_FIXSKILLSBYWBS, `xlg/rulesDemo.js` ENG-02, `spiderParity.js` `spiderParityRsc` order. `cmdSched.js` DEFAULT_PRIOR = alapStart left: it is the PROJSETSCHED script command, and Spider's own doc (RCS-007, probe RSC03) names AlapStart.
- **Step 4a** — the gate now compares `run.rows.get(code).start` (the ACTUAL start of an in-progress activity) to Spider's `Start` column, not the resume point `res.S[i]`. Spider's `AsapStart` is the resume point.

## Blocked / open (4b and the remaining rows)

After wave 3 (commits 5+6) the default is **390/424 start+finish, 390/424 finish, 24/24 finish exact**. The 34 rows that still differ are two groups:

1. **pnd (Retention Pond) start (10 rows).** A Productivity activity whose duration is CORRECT (VolPlan / rate matches Spider's export: 66.667 h in CS, 74.074 h in road) but whose **start** the leveller serializes after `drl` because they share resources (mch, wrk, bld, bl1). The CPM is right (pnd ES = drl start + 50%-volume SS lag = 01/03 08:50); `solveSpiderRsc` pushes it to drl's finish (01/06 09:40). Spider overlaps them — its 50%-volume SS link frees resources progressively. Fix needs Spider's volume-link resource semantics in the leveller.
2. **trs/brr late-finish "tie" (24 rows, the step-4b target).** `trs` (Traffic signs, 2.5 h) and `brr` (Barriers, 22.7 h) share a crew and both feed `fin`. In the logic CPM they tie on late finish, so Solvarium's `alapFinish` field ties and the tie-break (shorter duration) puts trs first. Spider's stored late finishes differ because Spider's `AlapFin` priority uses the **resource-feasible (resource-constrained) late finish**, not the logic CPM late finish. Swapping `duration` and `total float` in `spiderRsc.js keyOf` raised `alapFinish` to 384/424 but **broke 15 checks in test:spider-rsc**, so the swap was reverted. A correct fix needs Spider's exact `AlapFin` semantics (a backward resource-constrained pass whose late finishes feed the priority field). The .sprj does NOT store AlapFin for these rows.

Closed this wave:
- **drl complete-without-FactFin finish (9 rows)** — fixed by `2c69b4df3`: the finish is `FactStart + ceil(DurFact / hoursPerDay) × hoursPerDay` (56 h / 10 h-day → 6 days → 60 h → 18:00).
- **codes "2"/"3" start (5 rows)** — already resolved by F167 (merged); the inverted-hammock collapse lands the Cost-of-Delay / Penalties hammocks at 18:00 exactly.

## Rust goldens (for ag-rust)

`test:engine-rs` reports 3 STALE goldens (pre-existing, from F167 and the alapFinish default — not wave 3):
- `fields-floats.json` (RS-FLD.7): F167 hammock collapse — mirror `timeCpm.js solveSpiderCpm` / `spiderRsc.js solveSpiderRsc` in `engine-rs/crates/solvarium-cpm/src/lib.rs` + `engine-rs/crates/solvarium-fields/src/floats.rs float_set`.
- `xlg-rules.json` (RS-XLG.18) and `xlg-rules-apply.json` (RS-XLG.23): alapFinish default — mirror `rulesDemo.js` ENG-02 (`field: 'start'` → `'alapFinish'`) in `engine-rs/crates/solvarium-xlg/src/rules.rs` and `rules_apply.rs`.

## Verification

`test:spider-rsc`, `test:spider-golden`, `test:spider-progress`, `test:spider`, `test:spider-app`, `test:spider-modes`, `test:agent-spider`, `test:spider-noleak`, `test:script-cmds`, `test:res-periods`, `test:xlg-rules`, `test:xlg-rules-apply`, `test:ws-c04`, `test:prev-version`, `test:rcs-relprio`, `test:uiwire`, `test:varload-toggle`, `test:engine`, `test:agent`, `test:dcma-strict` all pass after the four commits.
