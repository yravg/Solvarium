# Spider probe-pack parity: baseline

Harness: `app/scripts/probe-parity.mjs` (`npm run test:probe-parity`). Branch `parity/probeharness`, 13 Oct 2026.
Ground truth is Spider's own raw exports (GUI runs) in the owner's Spider-Probes-Pack. The harness never loosens a tolerance:
dates equal to the second, floats equal to 1e-9 relative (Spider prints full precision), flags and codes equal.

## Run it

```
cd app
node scripts/probe-parity.mjs                          # every MANIFEST row, ~1 min
node scripts/probe-parity.mjs --group RSC              # CPM RSC MODE MAT COST COMBO BRIDGE CPMV2 v26, or a probe-id prefix (RSC35, CPM10_pct)
node scripts/probe-parity.mjs --group RSC35 --verbose  # all diffs + notes
node scripts/probe-parity.mjs --json out.json          # machine record (per probe: status, options, unmodelled, assumed, compared[field]=[ok,total], diffs)
node scripts/probe-parity.mjs --baseline old.json      # exit 1 when a probe that was exact in old.json is not exact now (regression guard)
node scripts/probe-parity.mjs --input export           # use the Spider JSON derived from the export instead of the decoded .sprj (cross-check only)
PROBE_PACK=<folder with MANIFEST.csv>                  # default: the owner's copy; a missing pack SKIPs with exit 0 (CI)
```

Exit code is 0 unless `--baseline` finds a regression: the harness reports, group agents fix the engine.

## What is compared

Input: the probe's `.sprj` decoded by `io/sprj.js` (the export's `spider_json` has other calendar key names and a shifted `CurTime`; harness artefact, avoided).
Options: the row's `PROJSETSCHED` line (TYPE, PRIOR field, ORDERASC, PRIOROPER; `*_noprior` runs read every Prior as empty).

| Run | Engine | Compared against `raw/oper.txt` |
|---|---|---|
| CPM | `networkFromSpider` + `solveTimeCpm` + `spiderExportFields` + `computeSpiderDrag` | AsapStart/Fin, AlapStart/Fin, Start/Fin, Reserv (TF), ReservD, ReservFin, free float, Super/Flex, negative float, NumDays, f_Critical, f_CritType, DRAG h/d (each family only when the file carries it; Academy GUI-only columns are always scored, v26 only when populated), plus the project row (obs_cont level 1) |
| RSC | `runSpiderLevel` (+ `runSpiderRscDrag` up to 80 activities) | Start/Fin (levelled), EarlyStart/Fin (unlevelled CPM), AlapStart/Fin (resource-constrained late), Reserv, f_Critical, delay reason (kind, resource, days, driver and link type), DRAG, generated resource dependencies (`link.txt` f_ResourLink), resource Start/Fin/WorkLoadSum (`res.txt`), project Start |

## Baseline (323 MANIFEST rows)

| Group | Total | Exact | Mismatch | Skipped |
|---|---:|---:|---:|---:|
| CPM | 62 | 43 | 13 | 6 |
| RSC | 137 | 61 | 29 | 47 |
| MODE | 15 | 9 | 3 | 3 |
| MAT | 35 | 17 | 5 | 13 |
| COST | 23 | 5 | 10 | 8 |
| COMBO | 32 | 6 | 9 | 17 |
| BRIDGE | 15 | 1 | 11 | 3 |
| CPMV2 | 4 | 0 | 3 | 1 |
| ALL | 323 | 142 | 83 | 98 |

Skipped (98): 76 `v26_material` duplicate rows (raw export identical to the original row, only a time-phased cost/material report is added),
17 OPTIM/OPTIMPLUS runs (cause c: a heuristic search the export cannot express, the pack rates it closeness only), 4 `as_imported`/`as_stored`
(no calculation run), 1 run that could not be made.

## Mismatch list and cause (a Solvarium bug, b harness artefact, c Spider GUI-only, d ambiguous rule)

Every line below is a probe whose first diff the group agents own. Cause is the harness author's reading from the first diffs, to be confirmed by the group agent.

CPM
- CPM10_pct_lag, CPM34_ss_pct: (a) an activity with `DPH=Productivity` has no `DurPlan` in the .sprj (Spider derives it from volume / productivity at calculation); the engine reads 0 duration. Percent-of-volume lag follows.
- CPM21_ALAP: (a) per-activity `Alap=ALAP` is not honoured by the CPM (the engine's ALAP placement is the project-level opt-in `net.options.asap`).
- CPM20_FNL, CPM40_lag_cal_default_rev, CPM48_FNL_pred_chain: (a/d) late dates with FNL constraint / lag calendar default.
- CPM17_hour_round, MAT02/MAT04/COST02/COST04 `cpm`: Super/Flex float (ReservSuperH, FlexFin) on a hammock-free net; (a/d).
- CPM22_hammock, CPM50_hammock_ss_ff: hammock criticality flags (f_CritType / f_Critical).
- CPM27_double_lag, CPM49_night_cal: double lag and night calendar, DRAG (a/d).
- MODE10_detail, COST04 v26_cpm, COMBO01/02 v26_cpm: project/last-activity Fin and DurPlan (a/d).

RSC (rsc_adv unless noted)
- RSC02_prior_user, RSC30, RSC32: priority tie handling / `PRIOR=DurPlan` (unmodelled). RSC02 and RSC30 settings are `reconstructed (pipeline.sched_line)`: the PROJSETSCHED line may not be what the GUI used (d).
- RSC22_asap_alap_mix, RSC39_alap_rsc: EarlyStart/Fin of an ALAP activity in a levelled run (d).
- RSC35_need2_block, RSC36_backfill, MAT/COST/COMBO `v26_rsc_*`: resource-constrained late dates and float (AlapStart/Fin, Reserv) while Start/Fin match (d, RC float semantics: `res.LS` vs augmented-network TF).
- RSC09, RSC40, RSC41, RSC42 (also v26): Start/Fin with variable load / multi-resource / skill busy / 60 percent partial (a).
- RSC14_skill_prod, RSC20_prod_dur: Fin from productivity-driven duration (a, same cause as CPM10).
- RSC23_minparall_off: `MINPARALL N` (unmodelled; the engine levels as Y).
- RSC33_rsc_backward, MODE02_cpm_bwd: `DIRFORW N` backward levelling / backward CPM (unmodelled).
- MODE09_cpm_withoutfloat: `WITHOUTFLOAT Y` (unmodelled).
- COST02/COST04 rsc_cost, rsc_costcomp: delay driver of a cost-limit reason (the engine has no cost limit from the file).
- BRIDGE (v26 bridge file): `Bridge_noreslinks/cpm` is exact; every RSC run of it and `Bridge_link/cpm` differ. Settings source is "as stored in project / see scripts", so the options are unknown (d). `Bridge_link/cpm` has stored resource links (`f_ResourLink`): the engine ignores them in CPM, Spider's CPM export dates are earlier than the engine's, so the cause is not the links; open.
- CPMV2 `1km_road.002`: large real-size project (cpm_v2_check), options as stored; (a/d).

Harness-side decisions (cause c, documented in the code):
- Project row of a levelled run (obs_cont level 1): Fin / DurPlan / NumDays are not scored. In RSC01 the row shows 23/01 while the last activity is levelled to 26/01, in RSC06 26/01 vs 27/01. Start is scored. `--verbose` prints the note.
- `norm/usage.csv` is pack-derived, not ground truth; resource usage is checked through `res.txt` and `assign.txt`.
- Cost and material time-phased reports: no first-principles engine, not compared.

Assumed rules (cause d) the harness states per probe in `assumed`: `MINPARALL Y` is not passed to the engine (engine default is the
sequence rule; the 61 exact RSC probes use it, so it matches Spider on those); rows with reconstructed settings are flagged.

## probe-cpmA (CPM01..CPM25, branch parity/probe-cpmA)

CPM01..25 rows: 29, exact 21 -> 25 (full pack 142 -> 157 exact incl. RSC14, no regression). Fixed:
- Productivity duration (`network.js`): VolPlan / sum(Number x Load/100 x Prod); CPM10, CPM34, RSC20. The members of one skill pool are alternatives and count once (RSC14: R1 and R2 of pool S, Number 1, Prod 10, export DurPlan 10 h; summing gave 5 h). ASSUMED for Load below 100 and for several resources outside any pool (no probe has either).
- Harness project row (`probe-parity.mjs`): wbs_cont (all activities) else obs_cont (resource organisation only).
- CPM17: a Duration activity of length 0 keeps super/flex (only a Milestone-type one is 0).
- CPM10/CPM34: super reserve and flex finish are capped by a driving volume SS lag when SS links are the only successors (client exports with SS+FF volume pairs and time SS lags unchanged; ASSUMED beyond the driving case).
- CPM21: per-activity `Alap=ALAP` slides to its late dates in the CPM (`solveSpiderPlaced`), flexStart from the ASAP start; also RSC22, RSC39.
- CPM22 (Academy 23.08): critical hammock has f_Critical 1, f_CritType blank.
Not made exact: `CPM22_hammock/v26_cpm` (cause d: Spider v26.10 leaves f_Critical blank for the same hammock, an edition difference the engine does not model); `CPM20_FNL/cpm` is a MISMATCH on this branch (3 diffs: A AlapStart, AlapFin, f_CritType) and exact only with parity/cpm (`res.alap`, critType M), verified read-only; the harness reads `res.alap || res`. MERGE NOTE: `git merge-tree` of this branch with parity/cpm conflicts in `app/src/analysis/parity/spiderFloats.js`; resolve by hand and keep both the critType M logic and the volume-SS cap / hammock flag changes here.
Regression suite: `npm run test:probe-cpmA`.

## Resume

1. `git -C E:/devSchedule/wt-parity-probeharness log` on branch `parity/probeharness`; harness is `app/scripts/probe-parity.mjs`.
2. `node scripts/probe-parity.mjs --json now.json --baseline <this baseline json>` before and after an engine change; never merge a change that regresses an exact probe.
3. Next harness work, in order: confirm cause of the CPM10/RSC14 productivity duration (decode `assigns` productivity), pin down the RC late-date semantics (RSC35/36), find why `Bridge_link/cpm` differs, then unmodelled options (DIRFORW N, WITHOUTFLOAT, MINPARALL N, PRIOR=DurPlan).
