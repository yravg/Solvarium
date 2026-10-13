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
| RSC | 137 | 62 | 28 | 47 |
| MODE | 15 | 12 | 0 | 3 |
| MAT | 35 | 17 | 5 | 13 |
| COST | 23 | 6 | 9 | 8 |
| COMBO | 32 | 8 | 7 | 17 |
| BRIDGE | 15 | 1 | 11 | 3 |
| CPMV2 | 4 | 0 | 3 | 1 |
| ALL | 323 | 149 | 76 | 98 |

Skipped (98): 76 `v26_material` duplicate rows (verified: raw tables byte-identical to the original row except proj.txt path/timestamps; only a time-phased cost/material report is added),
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
- (fixed by parity/probe-mode: MODE10_detail, COST04 v26_cpm, COMBO01/02 v26_cpm were a harness artefact, the project row is in `wbs_cont`, or in `obs_cont` for some modes.)

RSC (rsc_adv unless noted)
- RSC02_prior_user, RSC30, RSC32: priority tie handling / `PRIOR=DurPlan` (unmodelled). RSC02 and RSC30 settings are `reconstructed (pipeline.sched_line)`: the PROJSETSCHED line may not be what the GUI used (d).
- RSC22_asap_alap_mix, RSC39_alap_rsc: EarlyStart/Fin of an ALAP activity in a levelled run (d).
- RSC35_need2_block, RSC36_backfill, MAT/COST/COMBO `v26_rsc_*`: resource-constrained late dates and float (AlapStart/Fin, Reserv) while Start/Fin match (d, RC float semantics: `res.LS` vs augmented-network TF).
- RSC09, RSC40, RSC41, RSC42 (also v26): Start/Fin with variable load / multi-resource / skill busy / 60 percent partial (a).
- RSC14_skill_prod, RSC20_prod_dur: Fin from productivity-driven duration (a, same cause as CPM10).
- RSC23_minparall_off: `MINPARALL N` (unmodelled; the engine levels as Y).
- RSC33_rsc_backward (rsc, rsc_adv_bwd): `DIRFORW N` backward LEVELLING, now EXACT (fix3-bwd; opt-in `solveSpiderRsc { backward: true, targetFinish }`, see the merge note at the end). The backward CPM is modelled and exact (MODE02_cpm_bwd, RSC33 cpm_bwd): `proj.DirTime` (.sprj tag 0x54) is the target finish, the project starts at the earliest late start, float = late - early, f_CritType blank, DRAG counted from the data date. ASSUMED (d, one or two probes of evidence): the drag reading, the blank f_CritType / f_ReservNeg* in a backward run, and S0 taken from not-started work only.
- MODE05, MODE06 (Optimization), MODE07 (previous version): skipped, cause c (heuristic search / no export).
- MODE09 `WITHOUTFLOAT Y`: modelled (cause a, fixed). `net.options.withoutFloat` makes the Spider-profile engine blank (null) the Super, Flex, Free, signed f_ReservNeg and f_CritType families (`spiderExportFields`); Reserv, ReservFin, NumDays, f_Critical and DRAG stay. The harness scores those blanks against the export (cpm and cpm_float exact). MODE08 `WITHOUTFLOAT Y` (rsc) keeps the `unmodelled` note: the rsc comparison scores no extended float family, so the blanks are not checked there.
- Untested, no probe (kept ASSUMED): backward drag is clamped at 0 (an infeasible target before the data date); a backward run with an Active (in-progress) activity takes S0 from not-started work only and so can place work far after an in-progress predecessor. Add a probe or a hand-computed test before relying on either.
- COST02/COST04 rsc_cost, rsc_costcomp: delay driver of a cost-limit reason (the engine has no cost limit from the file).
- BRIDGE (v26 bridge file): `Bridge_noreslinks/cpm` is exact; every RSC run of it and `Bridge_link/cpm` differ. Settings source is "as stored in project / see scripts", so the options are unknown (d). `Bridge_link/cpm` has stored resource links (`f_ResourLink`): the engine ignores them in CPM, Spider's CPM export dates are earlier than the engine's, so the cause is not the links; open.
- CPMV2 `1km_road.002`: large real-size project (cpm_v2_check), options as stored; (a/d).

Harness-side decisions (cause c, documented in the code):
- Project row of a levelled run (obs_cont level 1): Fin / DurPlan / NumDays are not scored in plain resource runs. In RSC01 the row shows 23/01 while the last activity is levelled to 26/01, in RSC06 26/01 vs 27/01. Start is scored. `--verbose` prints the note. In the v26 material / cost limit runs the row does carry the levelled finish to the minute (MAT02, MAT05, COMBO01: export 16:59, activity 16:59:58), so Fin is scored there, floored to the minute like Start.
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

## Group RSC A (RSC01..RSC22, branch `parity/probe-rscA`)

Scope: 50 manifest rows. Before 26 exact, 8 mismatch, 16 skipped. After 34 exact, 0 mismatch, 16 skipped (12 `v26_material` duplicate rows, 4 OPTIM / OPTIMPLUS runs, cause c). Full pack with `--baseline`: no regression (323 rows: 142 exact before the group, 157 with this branch alone).
Suite: `node scripts/test-probe-rscA.mjs` (`test:probe-rscA`): hand-built cases plus a pack part that SKIPs without the pack. Verified red without the fixes (25 of 32 checks fail), green with them.

Fixed (a, Solvarium or import bug)
- RSC09 (3 rows), RSC40 (rscB scope, now exact): a .sprj stores no `Load` tag when the load is 0, so the decode now writes `Load` 0 (`io/sprj.js`), and `readSpiderResourceModel` skips a demand of Load 0 (`spiderRsc.js`). Spider reports LoadPlan 0 and books nothing. Spider's own JSON export of such an assignment has no `Load` key and `LoadPlan` "0" (11 rows in the pack, all `assigns`), so `spiderLoad(row)` (`io/spider.js`) reads an absent Load with LoadPlan 0 as 0 where the demand is read (`spiderRsc.js`, `network.js` Productivity rate, `resModel.js`, `acceptance.js`) and the source reduce keeps `LoadPlan`; `--input export` now gives RSC09 and RSC40 exact. RSC41 keeps a harness artefact: a zero-load assignment still counts in the resource span of `res.txt` (rscB).
- RSC22, RSC39 (rscB scope, now exact): EarlyStart / EarlyFin of an ALAP-flagged activity in a levelled run are its CPM late dates (`spiderLevel.js` rows `cpmES` / `cpmEF`).
- RSC05, also COST02 and COST04 `rsc_cost` / `rsc_costcomp` (first diff gone): of two logic links that fix the logic start at the same instant, Spider names one of them as the delay reason. Which one is ASSUMED, see below (`wLogic`, `spiderRsc.js`).
- RSC20, RSC14, and the duration of CPM10 / CPM34 activity A: DPH Productivity has no stored `DurPlan`; duration = VolPlan / sum(Number x Prod x Load / 100) over the assignments (`network.js`). CPM10 and CPM34 stay mismatched for another reason (percent-of-volume lag, cpm group).

Assumed (d), marked in code
- RSC05 tie rule "the LAST link in the table is the delay reason": the pack cannot tell it from "the highest predecessor code". All 11 ties between logic links in the pack (RSC05, COST02, COST04, CPM21, CPM25, COMBO02) have table order equal to code order, and the 17 owner RSC exports still reproduce their delay reasons. A probe whose link table is in reverse code order would decide it.
- RSC02: PRIOROPER Y means the Prior of an activity outranks the priority field. Only RSC02 separates the two readings in the pack (263 RSC-bearing rows run both ways, nothing else changes); the owner's earlier exports (spider-rsc-a..q) reproduce with Prior ignored and break with Prior first, so the engine default is unchanged. The harness passes `priorityModel.relative` (Prior per activity) when PRIOROPER is Y; `cleanPriorityModel` now keeps `relative` (opt-in, no app window sets it). RSC02's settings are `reconstructed (pipeline.sched_line)`. Measured: with Prior first, spider-rsc-e goes from 36 to 31 matching starts and spider-rsc-p / -q from 11 to 3, so the rule is not globally true; keep it opt-in and never make `relative` the engine default. Open question for the owner: did the earlier runs use PRIOROPER N?
- RSC14: the two members of one skill pool are alternatives, so only the best one counts in the Productivity rate (Spider leaves the second member unbooked in `assign.txt`). One probe.
- Load enters the Productivity rate (Load / 100): no probe has a load below 100.

Exact but the option is not modelled (the probe does not discriminate, so it is no proof): RSC07 (SPLITDIS Y), RSC08 (WORKMIN Y), RSC18 (PRIORPHASE Y, phase values not passed).
Open for the next session: the engine books both members of a skill pool whose rows both carry a Number (RSC14 shows R2 unbooked in Spider); a competing activity on R2 would expose it. `parity/varload` says it picks the pool member by Spider's rule, merge and re-test RSC14 then.
Note for the bridge group: `bridge_noreslinks` (rsc_adv_prior, rsc_std_prior, rsc_stored) goes from 198 to 200 diffs with this branch. All three were mismatched before and stay so; the first diffs of activity 1.2.1 moved closer to Spider (AlapStart 2023-10-21, was 2023-11-23, expected 2023-09-19). No row went from exact to non-exact. `npm run test:spider-parity` rewrites the tracked `app/bench/spider-parity.json`: do not commit it. `test:safe` (empty catch blocks 187 > 185) and `test:dead` (server/node_modules junction) fail for reasons outside this branch.

Material / funding limits: the engine derives them from the file (`analysis/parity/spiderLimits.js`, option `fileLimits` = the MAT / TOTALCOST / COST flags of the run, which the file does not keep; the harness passes them for v26 runs only). ASSUMED, no probe shows it: a Fix consumer leads its supply by 2 s (MAT02 only); a supplier that resource levelling pushes later supplies at its levelled start and is placed before its consumer (all probe suppliers are free milestones); a consumption with no supply at all is not a limit (no levelled probe has one).

Dispatch order with limits (ASSUMED, COMBO02 `rescost`/`resmatcost` only): with a limit and an AlapStart list, the priority list is the late start of a resource-only levelling (limits off), not the unlimited CPM late start. Evidence: COMBO02 CPM late start puts C first and the engine let C take the whole funding; Spider starts A and B and holds C, and the A, C, B order reproduces every A/B/C/D Start, Finish and delay reason. Not documented by Spider; the same idea may explain some Bridge `noprior` mismatches (told parity-fix-bridge). Still open on COMBO02: F2/S2 AlapStart and Reserv (expected F2 late 01/29 and Reserv 8) and a 2 s lead that leaks into S2 late dates (08:00:02 against 08:00), and the delay reason of A in `resmatcost`.

## Real exports to the second (probe-realexp)

The ten real-export gates (`spider-minute-cpm`, `-golden`, `-floats`, `-rsc`, `-app`, `spider`, `-progress`, `-p6-import`, `agent-spider`, `cpm-float-calendars`) are green on main with `AIRL_SPIDER_DIR` and `AIRL_SPIDER_MAP` set. The only SKIP is `spider-p6-import` (no P6 export mapped: `AIRL_SPIDER_P6_DIR` and `spider-p6-*` keys, so `spider-p6-corp00103` and `-xer` stay unmapped). The gates use the card tolerance of 0.5 h, which hides second-level drift, so `scripts/test-probe-realexp.mjs` (`npm run test:probe-realexp`) scores 16 CPM and 35 RSC exports at 0.5 s, plus tiny hand-built cases.

- Found (cause a, fixed): on the 1 km road Productivity rows `DurPlan` is one second short of the scheduled duration (32.4322222222222 h = 116756 s; the dates show 116757 s). `DurPlanD` x `MeanWorkDay` is right. `networkFromSpider` now prefers it when it is within 1.01 s of `DurPlan`. ASSUMED (cause d): the 1.01 s tolerance rests on two rows (ct1, ct2) of one export; ct1 hand-checked on the Mon-Sat 08-18 calendar (6:56:18 + 20:00:00 + 5:29:39 = 116757 s, DurPlan 116756 s). A scan of all 727 pack rows carrying both fields found DurPlan equal to DurPlanD x MeanWorkDay on every one, so the pack never shows a disagreement and no pack result depends on the rule. Before: 1 to 3 s drift on the activity dates of the Productivity family. After: every activity date exact on all 51 keys.
- Project row (cause c, Spider writes project-level dates to the minute): `obsCont` Fin is written to the minute (11:29:00 while the last activity ends 11:29:05), so the suite compares it truncated to the minute. Evidence: 25 project rows across the 51 keys have a live finish with seconds of 5, 8, 21, 22, 25, 56 and 59; the export is always :00 and always the floor (59 s stays in the same minute, so rounding is excluded); all 153 obsCont Start/Fin/AsapFin values in the pack end in :00. Activity rows are never loosened.
- No probe changes status with this fix (142 of 323 exact, 83 mismatch, 98 skipped, group table identical); `cpm_v2_check:1km_road.002/cpm` drops from 91 to 16 diffs and stays a MISMATCH (the `drl` Start and `drc` AsapFin diffs remain).
- Not run here: the proposed map-key review (`spider-client-b`, `-d`, `-e-findir`, keys ending `rsc` whose file is a CPM export) is listed in `.checkpoints/probe-realexp.md`; `spider.local.map.json` was not edited. Findings for the owner: `spider-client-d`, `spider-client-d-cpd` and `spider-client-e-cpd` all point at the same Thesis_BRIDGE file (re-point at distinct exports); `spider-client-e-findir` points at a client-c family RSC file (checked twice, no financial-direction coverage: re-point at a real financial-direction export); `spider-p6-corp00103` and `-xer` point at files that do not exist (provide them or set `AIRL_SPIDER_P6_DIR`), which is why `test:spider-p6-import` is the only SKIP.

## Resume

1. `git -C E:/devSchedule/wt-parity-probeharness log` on branch `parity/probeharness`; harness is `app/scripts/probe-parity.mjs`.
2. `node scripts/probe-parity.mjs --json now.json --baseline <this baseline json>` before and after an engine change; never merge a change that regresses an exact probe.
3. Next harness work, in order: confirm cause of the CPM10/RSC14 productivity duration (decode `assigns` productivity), pin down the RC late-date semantics (RSC35/36), find why `Bridge_link/cpm` differs, then unmodelled options (DIRFORW N levelling, MINPARALL N, PRIOR=DurPlan).

Merge note (integration-3): cpmA read every Milestone-type activity as reserve 0; matcost (MAT02 S, COST02 F1 exports) shows an isolated Milestone (no link) reserves up to the project finish and a linked one keeps 0. The integrated rule is the matcost one (`spiderFloats.js`), `test-probe-cpmA` was updated to it.

Merge note (integration-3, v26 + rscA/rscB): `priorityModel.first` (Prior propagated to the predecessors outranks the field) reproduces RSC02 and RSC30 and the Bridge runs, `relative` (own Prior ahead of the field) breaks RSC30, so the harness passes `first` only (`relative` stays an engine opt-in). The resource-order links of rscB (`resourceOrder: true`, opt-in now) break Bridge 3.2.1 on top of the resource-feasible late dates of v26, which already give RSC35 / RSC36. Resource span rows count a zero-Load assignment of the resource (RSC41) but not a Load 100 assignment that books nothing (Bridge 1.1.1).

Merge note (integration-3, realexp + cpmB): both branches found the Productivity DurPlan one second short of DurPlanD x MeanWorkDay (1km_road ct1 / ct2). cpmB read DurPlanD always for Productivity, realexp only within a second; the integrated rule is realexp (the pack shows no larger disagreement, DurPlan stays the input otherwise), ASSUMED.

Merge note (fix-bridge, harness 232/323 exact, 211 before): (1) Bridge noprior, 5 rows: Spider dispatches the ready activity that can START earliest (calendar day, resources included) and lets the priority key break the tie (8.1.2 ready 10-23 goes before 7.1.1 ready 10-25). Opt-in `solveSpiderRsc { parallel: true }`, set by the harness only: the older owner exports spider-rsc-d/-i/-j/-l fit the plain priority list (ranks by CPM start even when a lower-ranked activity could start 8 minutes to 4.75 days earlier), so the engine default stays the list; which Spider runs use which is ASSUMED, no option in the pack separates them (MINPARALL is Y in all of them). (2) RSC23: the late (backward) pass booked the full units of a ranged variable load, so B was pushed before A; it books the floor (NumberMin) like the forward pass. The harness counts a topped-up load by its steps (WorkLoadSum 64). (3) OPTIM / OPTIMPLUS (17 rows, was cause c): the GUI optimiser is deterministic (original and v26_material re-run exports identical on all 9 projects that have both) and the engine's own `optimise` variant (shortest of the dispatch variants, a stand-in of ours) gives the same result on 15 of 17; the other 2 (COMBO01/02 `v26_rsc_resmat_optplus`) match the dates but not the delay reason (A none / B resource expected, limit M got; material rule, not touched). ASSUMED that the match is a coincidence of the small probe projects, not Spider's search. (4) RSC33 `rsc_adv_bwd` stays open: the expected dates are the resource-feasible LATE slots anchored at DirTime (D 30 Jan, A 27-29 Jan as late as possible, B 23-26 Jan before A on R with a resource link B>A), i.e. the existing backward pass (lateFeasible) ordered by the priority key (A, first in the list, takes the latest slot) instead of latest levelled finish; Start/Fin, EarlyStart (B 27-28 Jan), DRAG and the delay reasons all derive from it and need a backward-levelling mode of solveSpiderRsc; one probe only, not implemented.

Merge note (fix3-bwd, harness 235/323 exact, 234 before): RSC33 `rsc_adv_bwd` exact. Opt-in `solveSpiderRsc { backward: true, targetFinish }` (also `runSpiderLevel` options, drag options, harness for DIRFORW N with the project DirTime; the F19 direction backward reaches it through state/spider.js `f19Direction`, the script through `DIRFORW : N` + DirTime in cmdSched.js levelSpec). The rule: the resource-feasible late pass (lateFeasible) IS the schedule, anchored at the target, with the ready activities taken in the priority-key order of the forward pass (from the backward CPM) instead of latest levelled finish, so the first in the list takes the latest slot and the others go before it. Start/Fin = the late dates, AlapStart/Fin the same, EarlyStart/Fin = the backward CPM, Reserv 0 and all critical, resource dependency from the activity placed earlier in time to the one that held the resource (B -> A), delay reason on the later activity (resource, days = later start minus earlier start), logic reason as in the forward run (driver = the latest finishing predecessor), DRAG = working days from the data date to the project start without the activity (as the backward CPM drag, spiderDrag.js). ASSUMED (one probe): the priority order decides the slot (not latest levelled finish), the delay days, Reserv 0 / all critical, `parallel` ignored in backward, pool members and demands picked by the forward pass, a started activity keeps its actuals, a drag clamped at 0. Refused with an error: limits, teams, interruptions in a backward run. Not built: a backward run behind the data date, variable-load top-up. Merge note: touches spiderRsc.js (header, hammock loop wrapped in `placeHammocks`, `spanOf`, the late pass, rscDragOne), spiderLevel.js, state/spider.js, cmdSched.js, probe-parity.mjs, the baseline json (refreshed to 235).

Merge note (parity/final3 = final2 + fix3-bwd + fix3-combo + fix3-ui, harness 236/323 exact, 6 mismatch, 81 skipped): the baseline json was regenerated from this run (compact format). Both gains hold together: RSC33 `rsc_adv_bwd` exact (backward mode) and CPMV2 `rsc_stored` exact (all link types in the late pass, 2 s lead floor, start-instant parallel order, slowest pool member for priority-field CPM dates). The late-pass blocks of fix3-bwd (`lateOrder`, `moves`, `back` priority-key pick, `feas = !o.dur || back`) and fix3-combo (`bound(l)`, SS/SF vs FS/FF split, `fsSucc` of every non-hammock link) merged without a textual conflict; in backward mode `fsSucc` now holds all link types too (RSC33 stays exact). Remaining mismatches: COMBO01 + COMBO02 `v26_rsc_resmat_optplus` (2 each), COMBO02 `v26_rsc_rescost` (4), `v26_rsc_resmatcost` (4), `v26_rsc_resmatcostcomp` (4), CPMV2 `1km_road.002/rsc_adv_alapstart` (10).

Resource-order note (branch parity/w4-resord, on parity/final3, harness 239/323 exact, 3 mismatch, 81 skipped, no regression): three rules, each checked against every MAT / COST / COMBO / RSC / CPMV2 probe at once (a candidate that fixed one row and broke another was rejected: the pairing variants start / end / overlap and the lag variants clamp 0 / lead only / real gap were each run over the whole group).
- COMBO02 `rescost`, `resmatcost`, `resmatcostcomp` now EXACT (F2 late 29 Jan 08:00, Reserv 8). ASSUMED: a cost limit (funding, `Object` / `Cost component` label or `strict`) pairs a draw with the supply under the START of the draw only (not every supply the draw overlaps) and its lag is at most the Fix lead (never the real gap to the supply). A material limit keeps the overlap pairing and the real gap (MAT04: S2 must be bound by A although A starts at the later supply, and the 2 s lead of MAT02 / MAT05). The same start / end / overlap pairing on a cost limit and on a material cannot be told apart by the dates alone, so the split by limit kind is the only rule found that satisfies all probes.
- CPMV2 `1km_road.002/rsc_adv_alapstart`: the 8 late-date diffs (drl, drc: AlapStart / AlapFin / Reserv / f_Critical) are EXACT. Spider's link.txt has no resource-link row and its drc finishes (25 Jan 15:22:39 = LS trn) AFTER its forward successor snb starts (22 Jan 12:31:26) on the 2-unit grader, so the generated forward resource links are not constraints of the late pass. The late pass is the resource-feasible one (lateOcc) only; it now uses the forward capacity test `fits` (partial Load channels: three 60 % on 2 units do not fit, RSC42 stays exact with the link gone). A what-if duration (drag) keeps the links (no late search there). `test-probe-rscB` check 8 (3-unit X before Y1 / Y2) was rewritten: X no longer bound to Y2 (ASSUMED, same evidence).
- Still open, one sample each, not forced: `rsc_adv_alapstart` pnd `f_DelayReason.driver` (Spider "drl SS" for an Active pnd whose logic start is the data date; the rsc_stored run of the same project gives no reason, so it depends on the run, not on the project) and rds `resource` (Spider names wrk, our scarcest-capacity rule names bl1; the rsc_stored run of the same project names bl1 among drv / trc / wrk / bl1, so no capacity, demand or table order rule fits both). COMBO01 / COMBO02 `v26_rsc_resmat_optplus` (2 diffs each): same dates as the exact `resmat` run; Spider names A nothing and B `Resource R` (4.375 d), the stand-in optimiser places B before C so B only waits for the stock. The OPTIMPLUS order is Spider's unpublished search, so the reasons cannot be derived (cause c).

Skipped-probe note (branch parity/engB on parity/final4, harness 315/323 exact, 3 mismatch, 5 skipped; 239 / 3 / 81 before, no regression): the 76 `v26_material` rows were skipped only because the harness never compared the General Report (spendrep_wbs_day(.cum).txt); the engine behind it (`workspace/logic/spendReport.js`, script PROJSETSPENDREP* / PROJMAKESPENDREPWBS) already existed. `app/scripts/probe-spend.mjs` now runs the row's own script on the raw tables (SETFILEEXPIMP, PROJSETSCHED line, PROJCALCSCHED or PROJCALCSCHEDRES, the report commands) and compares the document with Spider's file cell by cell (by Code and column name, day and cumulative). First run 290 exact / 28 mismatch / 5 skipped; the mismatches were real gaps, now closed:
- Level limits from the file: the script path (`cmdSched.js levelSpec`) derives MAT / TOTALCOST / COST : Y limits from the Spider file tables (as the harness does), and the reduced `spiderSource` keeps `materials`, `activitiesMaterials`, `costs`, `activitiesCosts` when the file has them (MAT02, MAT05, COST02/04 `rsc_mat` / `rsc_cost`).
- Working-time slices: a Spider plan hands the report the working time of every activity per day (`workPerDay`, `ctx.cpm.slices`). Amounts (materials, volume, workload, fixed / hour / volume cost entries, rate-card cost) are split by it instead of equally over the day-grid days, so a 2 s lead (MAT02, MAT05, COMBO02) and a half-day duration (CPM42) land on the right days; a milestone sits on its Spider day (CPM45, CPM22 hammock). Day-grid plans are unchanged (no slices).
- ASSUMED: a crew / skill row whose members are all listed as plain assignment rows of the activity is not counted twice in WorkLoadSum (RSC40). ASSUMED: an assignment with no workload (Load blank) puts its whole volume on the last day (RSC09, one sample). Resource rate cost (resourcesCosts of the file, F17) is attributed to the Spider cost component the file names, in the share of the hourly rates (COST03, COST04).
- Stays skipped (5, nothing to compare): MODE07 `prevver` (no Spider export exists, the GUI run could not be made), `Bridge_link`, `Bridge_noreslinks`, `Bridge_noreslinks_noprior` as_imported and `1km_road.002` as_stored (the row stores the file without a calculation, so there are no results to score).
- Still mismatching (3, all owned by the delay-reason work, not touched here): COMBO01 and COMBO02 `v26_rsc_resmat_optplus` (OPTIMPLUS reasons) and `cpm_v2_check:1km_road.002/rsc_adv_alapstart` (pnd driver, rds resource).
