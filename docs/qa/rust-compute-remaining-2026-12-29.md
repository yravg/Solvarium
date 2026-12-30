# Rust Compute Remaining Inventory (`app/src/analysis/` & `app/src/schedgen/`) — 2026-12-29

Snapshot baseline: `origin/main` at PR #269 (Wave 16, 139 engines ported) updated with **Wave 17 FINAL** (22 engines ported, **161 wave-ported / 164/164 total = 100.0% of `analysis/` & `schedgen/` compute in Rust**).

## Summary Counts & Byte Sizes

| Category | Pre-Wave 10 Files | Pre-Wave 10 Bytes | Post-Wave 14 Files | Post-Wave 14 Bytes | Post-Wave 15 Files | Post-Wave 15 Bytes | Post-Wave 16 Files | Post-Wave 16 Bytes | Post-Wave 17 FINAL Files | Post-Wave 17 FINAL Bytes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `ALREADY_PORTED_RUST` | 43 | 651,724 | 100 | 1,359,149 | 118 | 1,775,667 | 142 | 1,914,305 | **164** | **1,990,246** |
| `PURE_COMPUTE_TO_PORT` | 121 | 1,338,522 | 64 | 631,097 | 46 | 214,579 | 22 | 75,941 | **0** | **0** |
| `UI_FORMATTER_ADAPTER` | 177 | 2,388,617 | 177 | 2,388,617 | 177 | 2,388,617 | 177 | 2,388,617 | 177 | 2,388,617 |
| **Total** | **341** | **4,378,863** | **341** | **4,378,863** | **341** | **4,378,863** | **341** | **4,378,863** | **341** | **4,378,863** |

- **Waves remaining to 100% pure compute in Rust:** **`0` waves (`0` files / `0 B` remaining — COMPLETE!)**.
- **Compute-only coverage (excluding `UI_FORMATTER_ADAPTER`):** Pre-Wave 10: **43/164** (26.2%); Wave 10: **48/164** (29.3%); Wave 11: **58/164** (35.4%); Wave 12: **70/164** (42.7%); Wave 13: **84/164** (51.2%); Wave 14: **100/164** (61.0%); Wave 15: **118/164** (72.0%); Wave 16: **142/164** (86.6%); **Wave 17 FINAL: 164/164 (100.0%)**.

## Wave 17 FINAL Targets (22 Engines — 164/164 = 100.0% Compute in Rust, 0 Remaining)

1. `analysis/alice/autoParam.ts` -> `solvarium-analysis/src/alice_autoparam.rs` (ALICE Automatic Parametrization Variable Crew Modes: `autoParametrize`)
2. `analysis/alice/crews.ts` -> `solvarium-analysis/src/alice_crews.rs` (ALICE Trickle-Down Crew Bounds: `minCrews`)
3. `analysis/alice/rateDur.ts` -> `solvarium-analysis/src/alice_ratedur.rs` (ALICE Production-Rate Duration Batch: `rateDurations`)
4. `analysis/alice/roundUp.ts` -> `solvarium-analysis/src/alice_roundup.rs` (ALICE 1/5/10 Working-Day Rounding Batch: `roundUpDaysBatch`)
5. `analysis/gantt/overloadBar.ts` -> `solvarium-analysis/src/gantt_overload_bar.rs` (Gantt Overload Indicator Segments, Bar Rects, Windows & Deficits: `stripSegments`, `barRects`, `windowsAt`, `reportRows`)
6. `analysis/gantt/progress.ts` -> `solvarium-analysis/src/gantt_progress.rs` (Gantt Physical/Duration/EVA Progress, Weighted Steps & Activity BAC Batch: `evaAvailable`, `progressPct`, `stepsPct`)
7. `analysis/gantt/rowWindow.ts` -> `solvarium-analysis/src/gantt_row_window.rs` (Gantt Variable-Height Row Prefix Sums & Viewport Window Binary Search: `rowTops`, `rowWindowVar`)
8. `analysis/gen/units.ts` -> `solvarium-analysis/src/gen_units.rs` (Intelligent Scheduling Working-Hours/Days/Lag/Minutes Batch Conversions: `toDaysBatch`, `lagToDaysBatch`, `toMinutesBatch`)
9. `analysis/parity/lagCalendar.ts` -> `solvarium-analysis/src/parity_lag_calendar.rs` (Elapsed Lag Calendar Index & Add Batch: `elapsedCalendar`)
10. `analysis/parity/mspProgress.ts` -> `solvarium-analysis/src/parity_msp_progress.rs` (MS Project Progress Presentation & Finish Day: `presentMspProgress`, `mspFinishDay`)
11. `analysis/parity/rscDragCore.ts` -> `solvarium-analysis/src/parity_rsc_drag_core.rs` (Spider Resource Drag Working-Units to Hours/Days Map: `dragMap`)
12. `analysis/parity/spiderLimits.ts` -> `solvarium-analysis/src/parity_spider_limits.rs` (Spider Material & Funding Cost-Component CSR Aggregator: `spiderFileLimits`)
13. `analysis/parity/spiderPools.ts` -> `solvarium-analysis/src/parity_spider_pools.rs` (Spider Skill Pool Priority/Cost Ordering & Resource Rates: `orderPoolMembers`, `resourceRates`)
14. `analysis/parity/spiderProject.ts` -> `solvarium-analysis/src/parity_spider_project.rs` (Spider Project Working-Interval Union Duration, Finish Float & Cost Rollup: `spiderProjectDuration`, `spiderFinishFloat`, `spiderCostRollup`)
15. `analysis/progress/dataDate.ts` -> `solvarium-analysis/src/progress_data_date.rs` (Imported Schedule Status-Date vs Latest-Actual Check: `checkDataDate`)
16. `analysis/quality/trend.ts` -> `solvarium-analysis/src/quality_trend.rs` (Quality Score Trend Sparkline Geometry: `sparkline`)
17. `analysis/risk/fingerprint.ts` -> `solvarium-analysis/src/risk_fingerprint.rs` (Monte Carlo Run Fingerprint FNV-1a 32-bit UTF-16/Bytes Hash: `fnv1a`)
18. `analysis/risk/spiderSampler.ts` -> `solvarium-analysis/src/risk_spider_sampler.rs` (Spider RSC Monte Carlo Duration Scaling & Day-Grid Mapping: `spiderSamplerFor`)
19. `analysis/risk/uncertainty.ts` -> `solvarium-analysis/src/risk_uncertainty.rs` (Three-Point Uncertainty Coverage & Percent-Template Expansion: `coverage`, `expandTemplate`)
20. `analysis/saturateLock.ts` -> `solvarium-analysis/src/saturate_lock.rs` (ALICE Saturate Cap Rule Single-Pass Demand Accumulator: `saturateCaps`)
21. `schedgen/eval/holdout.ts` -> `solvarium-analysis/src/schedgen_holdout.rs` (SchedGen Frozen Holdout Bit-Mix & Duration Median Predictor Evaluator: `isHoldoutSource`, `holdoutRows`)
22. `schedgen/rng.ts` -> `solvarium-analysis/src/schedgen_rng.rs` (SchedGen Mulberry32, Box-Muller Normal/Log-Normal, FNV-1a & Running Stats: `hash32`, `normalBatch`, `statsOf`)

## Duplicate-JS-Body Retirement Progress (Stage 2 Wave 5)

All 164 pure-compute engines are locked in `engine-rs/crates/solvarium-analysis/tests/golden_waves_lock.rs` (15 wave tests covering Waves 2–17).

- [x] **Boot guarantee:** `app/src/engine/analysisWasmBridge.ts` wired to PR #279's sync Node WASM auto-load (`engineApi.loadNodeSync()` / `ioRawCall()`), fail-closed on `SOLV_ENGINE=js` / `?engine=js` in Node while preserving browser pre-boot safety.
- [x] **Golden lock coverage:** `cargo test --release -p solvarium-analysis --test golden_waves_lock` (15/15 PASS) + 162 canonical FNV-1a golden hashes locked in `app/src/analysis/benchmark/slvBenchSuites.ts` (`RETIRED_W2_W17_GOLDEN_HASH`: 68 Batch 1 + 94 Batch 2) with pre-retirement baseline JS timings (`RETIRED_W2_W17_BASELINE_JS_MS`).
- [x] **Batch 1 — Waves 2–12 RETIRED (70 modules, Parity Swarm #56):**
  - Pre-retirement: **70 files**, **18,638 lines**, **995,023 bytes**.
  - Post-retirement: **70 files**, **16,641 lines**, **884,934 bytes** (thin typed WASM facades + preserved UI formatters/adapters).
  - **Exact retired delta (Batch 1):** **-1,997 lines (-10.7%)** and **-110,089 bytes (-11.1%)** of duplicate pure-compute JS bodies removed.
  - Per-wave retired counts: W2 (6), W3 (5), W4 (5), W5 (5), W6 (5), W7 (5), W8 (6), W9 (6), W10 (5), W11 (10), W12 (12).
  - Verified via `npm run test:g:analysis` (43/43 PASS), `npm run test:g:io` (49/49 PASS including PR #274 `test-spidermode.mjs` `main.tsx` fix), `test-parity-rust-port-w{2..12}.mjs` (11/11 PASS, 68/68 golden hashes), and Aside.app F212 E2E (`1440x900` & `390x844`).
- [x] **Batch 2 — Waves 13–17 RETIRED (94 modules, Parity Swarm #60 — 164/164 COMPLETE, 0 remaining):**
  - Pre-retirement: **94 files**, **21,591 lines**, **1,270,154 bytes**.
  - Post-retirement: **94 files**, **20,390 lines**, **1,198,208 bytes** (thin typed WASM facades + preserved UI formatters/adapters).
  - **Exact retired delta (Batch 2):** **-1,201 lines (-5.6%)** and **-71,946 bytes (-5.7%)** of duplicate pure-compute JS bodies removed.
  - Per-wave retired counts: W13 (14), W14 (16), W15 (18), W16 (24), W17 (22).
  - **Cumulative Batch 1 + Batch 2 Totals:** **164/164 modules retired (100.0%, 0 remaining)**; **40,229 -> 37,031 lines (-3,198 lines / -7.9%)**, **2,265,177 -> 2,083,142 bytes (-182,035 bytes / -8.0%)**; **162/162 canonical FNV-1a golden hashes** locked (`w2..w17`).
  - **Architectural edge-case guards preserved (non-WASM input shapes):** `gantt/layers.ts` (`freeFloats` for negative dates or calendars without `wdBefore`), `gen/period.ts` (`taskReport` when calendars lack `idxBefore`), `risk/hourKernel.ts` (non-linear shift calendars when `!allLinear24h`), `parity/benchmarkTable.ts` (`source === 'p6'` cell summary), `alice/formula.ts` (`formulaRange` small-batch `< 16` evaluation; `hoursToDays` requires WASM unconditionally).
  - Verified via `cargo test --release --test golden_waves_lock` (15/15 PASS), `test-parity-rust-port-w{13..17}.mjs` (5/5 PASS, 94/94 golden hashes + spot-check `w2/w7/w12`), `npm run test:g:analysis` (43/43 PASS), `typecheck`, `test:ts-ratchet`, `test:design-tokens`, `test:rules`, `test:dead`, `build`, and Aside.app F212 E2E (`1440x900` & `390x844`).

## Wave 16 Selected Targets (24 Engines — 139 Total Ported, 138,638 B Reduced)

1. `analysis/gen/regen.ts` -> `solvarium-analysis/src/gen_regen.rs` (Intelligent Scheduling Regeneration Classify & Link Diff: `regenerate`)
2. `schedgen/enrich/enrich.ts` -> `solvarium-analysis/src/schedgen_enrich.rs` (SchedGen Enrichment Qty/Cost/Three-Point & Learned Missing-Link Lookup: `enrichProposal`)
3. `analysis/parity/benchmarkTable.ts` -> `solvarium-analysis/src/parity_benchmark.rs` (Parity Benchmark Table Start/Finish/TF/Cost Scorer: `benchmarkTable`)
4. `schedgen/generate/rules.ts` -> `solvarium-analysis/src/schedgen_rules.rs` (SchedGen Automation Column Ranking & Float-Signal Evaluation: `automation`)
5. `analysis/parity/spiderDelay.ts` -> `solvarium-analysis/src/spider_delay.rs` (Spider Delay-Reason Binding Predecessor & ALAP Driver Finder: `spiderDelayReasons`)
6. `analysis/progress/credit.ts` -> `solvarium-analysis/src/progress_credit.rs` (Rules-of-Credit & Installed-Quantity Progress Batch: `creditPct`, `qtyPct`)
7. `analysis/forensics/history.ts` -> `solvarium-analysis/src/forensics_history.rs` (Forensics Snapshot Matrix Transitions & Top-K Finish Movements: `snapshotMatrix`, `finishMovements`)
8. `analysis/xlg/sequence.ts` -> `solvarium-analysis/src/xlg_sequence.rs` (XLG-2 Installation Sequence Rule & Exception Checker: `sequenceCheck`)
9. `analysis/alice/formula.ts` -> `solvarium-analysis/src/alice_formula.rs` (ALICE Formula RPN Batch Evaluator, Range & Hours-to-Days: `formulaRange`, `hoursToDays`)
10. `analysis/gen/levelRange.ts` -> `solvarium-analysis/src/gen_level_range.rs` (Intelligent Scheduling Resource Peaks & First-Overload Scanner: `peaks`, `levelRange`)
11. `analysis/xlg/plvKp.ts` -> `solvarium-analysis/src/xlg_plv_kp.rs` (PLV Book KP Strip, Lay Forecast Scenarios & A&R Ticks: `kpStrip`, `scenarios`, `arTicks`)
12. `analysis/xlg/plvTally.ts` -> `solvarium-analysis/src/xlg_plv_tally.rs` (PLV Pipe Tally Cumulative Measured KM & Cargo Shipment Balance: `tallyRows`, `cargo`)
13. `analysis/gen/costVersions.ts` -> `solvarium-analysis/src/gen_cost_versions.rs` (BoQ Cost Version Rollup & A-vs-B Cost Comparison: `costVersion`, `compareCost`)
14. `analysis/forensics/recovery.ts` -> `solvarium-analysis/src/forensics_recovery.rs` (Forensics TIA Recovery Critical Candidate & Optimiser Gain Ranking: `recoveryPlan`, `recoveryByOptimiser`)
15. `analysis/forensics/spread.ts` -> `solvarium-analysis/src/forensics_spread.rs` (Marine Spread O(S log S) Interval-Union Active-Day Counter: `spreadFromImport`)
16. `analysis/reports/ldShare.ts` -> `solvarium-analysis/src/reports_ld_share.rs` (Reports LD Share Batch & Capped Total: `ldTotal`, `ldShareOf`)
17. `analysis/alice/zones.ts` -> `solvarium-analysis/src/alice_zones.rs` (ALICE Placeholder Zoning Grid & Support Topology: `placeholderElements`)
18. `analysis/gen/taskActs.ts` -> `solvarium-analysis/src/gen_task_acts.rs` (Task Activities Duration Max/Sum & Qty/Time Cost Batch: `taskDuration`, `taskCost`)
19. `analysis/parity/branches.ts` -> `solvarium-analysis/src/parity_branches.rs` (Spider Switch/Trigger Branching & Cancellation Fixed-Point Solver: `branchState`)
20. `analysis/alice/operations.ts` -> `solvarium-analysis/src/alice_operations.rs` (ALICE Operation Continuity & Overtime Premium Hours Batch: `continuityCheck`, `overtimeFor`)
21. `analysis/alice/whatIf.ts` -> `solvarium-analysis/src/alice_whatif.rs` (ALICE What-If Scenario Delta Comparison & Cap Validation: `compare`, `whatIf`)
22. `schedgen/enrich/apply.ts` -> `solvarium-analysis/src/schedgen_apply.rs` (SchedGen Enrichment Non-Overwriting Merge Planner: `applyEnrichment`)
23. `analysis/xlg/plvCross.ts` -> `solvarium-analysis/src/xlg_plv_cross.rs` (PLV Crossings NCRs, A&R Log Totals & Head Target-Box Checks: `crossingRegister`, `arLog`, `headBox`)
24. `analysis/forensics/asBuilt.ts` -> `solvarium-analysis/src/forensics_asbuilt.rs` (Forensics As-Planned vs As-Built Durations & Slipped Ordering: `asPlannedAsBuilt`)

## Wave 15 Selected Targets (18 Engines — 115 Total Ported, 416,518 B Reduced)

1. `analysis/parity/spiderRsc.ts` -> `solvarium-analysis/src/spider_rsc.rs` (Spider RSC Working Segments, Conflict Sweep & Team Weights: `segmentsOf`, `firstConflict`, `teamWeights`)
2. `analysis/risk/mc.js` -> `solvarium-analysis/src/risk_mc.rs` (Monte Carlo Aggregator Convergence/Correlations & Streaming FNV-1a: `Aggregator.result`, `streamFingerprint`)
3. `analysis/quality/metrics.js` -> `solvarium-analysis/src/quality_metrics.rs` (Schedule Quality Composite, ALICE Critical Chain DFS & Start-Peak/Cost-Var: `composite`, `aliceChain`)
4. `analysis/parity/network.js` -> `solvarium-analysis/src/parity_network.rs` (Parity Network O(N+E) Open-Ends & WBS Subtree Membership: `networkFromXer`)
5. `analysis/timecost/costs.js` -> `solvarium-analysis/src/timecost_costs.rs` (Time-Cost Spread Interval Union & LD Exposure/DelayCost Batch: `priceProject`, `delayCost`)
6. `analysis/parity/spiderLevel.js` -> `solvarium-analysis/src/spider_level.rs` (Spider Levelling Variable-Load Duration Extension: `stretchDurations`)
7. `analysis/risk/register.js` -> `solvarium-analysis/src/risk_register.rs` (Risk Register Scores, Heat Map, Sort & Resource Conflict Days: `sortRegister`, `proposeRisks`)
8. `analysis/forensics/tia.js` -> `solvarium-analysis/src/forensics_tia.rs` (Forensics TIA Float-Consumption Paths & Overlay Sort: `floatPaths`, `overlayRows`)
9. `analysis/gen/generate.ts` -> `solvarium-analysis/src/gen_generate.rs` (Intelligent Scheduling Tarjan SCC Cycle Detection & Leaf Hours Batch: `generate`)
10. `analysis/parity/spiderOptimize.ts` -> `solvarium-analysis/src/spider_optimize.rs` (Spider Optimize Sweep-Line Capacity Verifier & Objective Score: `verifySpiderSchedule`, `spiderOptimize`)
11. `analysis/parity/spiderParity.ts` -> `solvarium-analysis/src/spider_parity.rs` (Spider Parity 8-Field Batch Comparison Scorer: `spiderParity`)
12. `schedgen/generate/generate.ts` -> `solvarium-analysis/src/schedgen_generate.rs` (SchedGen CPM Peak Resource Caps & Direct/Indirect Cost Rollup: `generateProject`)
13. `schedgen/learn/library.ts` -> `solvarium-analysis/src/schedgen_library.rs` (SchedGen Pattern Library Parallel Welford Stat Merge & View Projection: `netView`, `mergeLibraries`)
14. `analysis/gen/scopeSets.ts` -> `solvarium-analysis/src/gen_scope_sets.rs` (Scope-Set & Zone-Range Batch Matching & Totals: `matchSet`, `zonesOf`)
15. `analysis/parity/spiderDrag.ts` -> `solvarium-analysis/src/spider_drag.rs` (Spider Drag Hours/Days & Duration Adjustment Bounds: `computeSpiderDrag`, `makeSpiderSolver`)
16. `analysis/forensics/windows.ts` -> `solvarium-analysis/src/forensics_windows.rs` (Forensics Update-Window Longest-Path Driving-Predecessor Trace: `longestPath`)
17. `analysis/tlchart/derive.ts` -> `solvarium-analysis/src/tlchart_derive.rs` (Time-Location Chart Band Deduplication/Sort & Geometry Bands: `deriveChart`, `parseGeometry`)
18. `analysis/gen/period.ts` -> `solvarium-analysis/src/gen_period.rs` (Period Map Status/Baseline Late Matrix & Task Report Working-Day Rollup: `periodMap`, `taskReport`)

## Wave 14 Selected Targets (16 Engines — 97 Total Ported, 295,979 B Reduced)

1. `analysis/timecost/accel.ts` -> `solvarium-analysis/src/timecost_accel.rs` (Time-Cost Acceleration: `priceCuts` & `snapPicks`)
2. `analysis/quality/cleanse.ts` -> `solvarium-analysis/src/quality_cleanse.rs` (Quality Cleanse Open-End Graph Reachability & Candidate Ranking: `proposeCleanse`)
3. `analysis/reports/portfolio.ts` -> `solvarium-analysis/src/reports_portfolio.rs` (Portfolio Submittal Gate Scoring & Top-Risk Count: `scoreSubmission`, `topRiskCount`)
4. `analysis/value/handoverDelay.ts` -> `solvarium-analysis/src/handover_delay.rs` (Forensic Delay Attribution & LD/Prolongation Entitlement Split: `computeForensicDelaySplit`)
5. `analysis/reports/simpleBrief.ts` -> `solvarium-analysis/src/simple_brief.rs` (Simple Mode KPIs & S-Curve Generator: `computeSimpleKpis`, `computeStatusPack`)
6. `analysis/forensics/monthly.ts` -> `solvarium-analysis/src/forensics_monthly.rs` (Forensics Monthly PMR Period Metrics MIP 3.3: `periodMetrics`)
7. `analysis/forensics/diff.ts` -> `solvarium-analysis/src/forensics_diff.rs` (Forensics Diff O(N) Activity Matching/Renumbering & Numeric Diff Flags: `matchActivities`, `diffRevisions`)
8. `analysis/quality/ribbon.ts` -> `solvarium-analysis/src/quality_ribbon.rs` (Quality Ribbon Column Scoring & Row Ordering: `scoreOf`, `ribbonOrder`)
9. `analysis/forensics/eot.ts` -> `solvarium-analysis/src/forensics_eot.rs` (Contract EoT Calendar Working-Day Arithmetic & Register Totals: `addWd`, `wdBetweenIso`, `registerTotals`)
10. `analysis/forensics/halfStep.ts` -> `solvarium-analysis/src/forensics_halfstep.rs` (Forensics Half-Step MIP 3.4 Working-Day Deltas & Plan-Change Classification: `halfStep`, `planChanges`)
11. `analysis/parity/certify.ts` -> `solvarium-analysis/src/parity_certify.rs` (P6 Schedule Self-Contradiction Certificate Fixed-Point Solver: `p6Certificates`)
12. `analysis/risk/hourKernel.ts` -> `solvarium-analysis/src/risk_hour_kernel.rs` (Monte Carlo Forward-Only Hour CPM Kernel: `hourKernelFor`)
13. `analysis/gantt/interrupt.ts` -> `solvarium-analysis/src/gantt_interrupt.rs` (Gantt Activity Interruption Stage Geometry & Pixel-Merge Detection: `interruptGeometry`)
14. `analysis/progress/status.ts` -> `solvarium-analysis/src/progress_status.rs` (Progress Statusing Batch Conflict Detection: `conflictOf`, `statusUpdate`)
15. `analysis/risk/threeScenarios.ts` -> `solvarium-analysis/src/three_scenarios.rs` (Spider Three-Scenarios PERT/Tri/Spider Probability Curves & Buffers: `scenarioMap`)
16. `analysis/optimize/solutionMetrics.ts` -> `solvarium-analysis/src/solution_metrics.rs` (Optimization Solution Direct/Idle Cost, Utilization & Critical Ratio: `metricsOf`)

## Wave 13 Selected Targets (14 Engines — 81 Total Ported, 166,068 B Reduced)

1. `analysis/xlg/stdCore.ts` -> `solvarium-analysis/src/std_core.rs` (XLG Standard DPR Core: `classRollup`, `opMinutes`, `dayCheck`, `ledger`, `toDate`)
2. `analysis/xlg/rulesApply.ts` -> `solvarium-analysis/src/rules_apply.rs` (XLG Rules Apply Monte Carlo `riskRun`, `ldTotal` & CD `evalChecks`)
3. `analysis/xlg/rulesStd.ts` -> `solvarium-analysis/src/rules_std.rs` (XLG Rules Standard: `semverCmp` batch, `sectionCounts`, `validate`, `kmQty`)
4. `analysis/p6edit/p6EditOps.ts` -> `solvarium-analysis/src/p6_edit_ops.rs` (P6 Edit Operations: `computeActivityCriticalPath` BFS & `previewDissolveActivity` link bridge)
5. `analysis/xlg/xlgBook.ts` -> `solvarium-analysis/src/xlg_book.rs` (XLG Book Sync & Compare: `ripplePreview` & `revisionCompare`)
6. `analysis/gantt/layers.ts` -> `solvarium-analysis/src/gantt_layers.rs` (Gantt Schedule Layers: `freeFloats`, `splitGaps`, `resourceDependencies`)
7. `analysis/gantt/timescale.ts` -> `solvarium-analysis/src/gantt_timescale.rs` (Gantt Timescale: `nonWorkBands`, `projectMonth`, `alignDay`)
8. `analysis/risk/registerMap.ts` -> `solvarium-analysis/src/register_map.rs` (Risk Register Mapping: `mapRegister` probability fraction/percent & O/ML/P validation)
9. `analysis/progress/progressModel.ts` -> `solvarium-analysis/src/progress_model.rs` (Canonical Progress Model: `effectiveProgressBatch` & `applyActivityProgressBatch`)
10. `analysis/progress/p6Progress.ts` -> `solvarium-analysis/src/p6_progress.rs` (P6 Progress Operations: `progressLinePoints`, `spotlightActivities`, `previewUpdateProgress`, `recalculateAssignmentCosts`)
11. `analysis/p6dates/p6dates.ts` -> `solvarium-analysis/src/p6_dates.rs` (P6 Exact Dates: `p6ProjectFinish`, `p6DayBatch`, `p6DeltaBatch`)
12. `analysis/xlg/stdPlv.ts` -> `solvarium-analysis/src/std_plv.rs` (XLG Standard PLV Profile: `production`, `lineQuantity`, `balanceDays`, `specialOps`)
13. `analysis/xlg/stdHlv.ts` -> `solvarium-analysis/src/std_hlv.rs` (XLG Standard HLV Profile: `liftRegister`, `pileRegister`, `hookup`, `weightedWbs`, `limitWindows`, `downtimeFlags`)
14. `analysis/xlg/stdDsv.ts` -> `solvarium-analysis/src/std_dsv.rs` (XLG Standard DSV Profile: `diveLog`, `spoolProgress`, `simopsConflicts`)

## Wave 12 Selected Targets (12 Engines — 67 Total Ported, 117,382 B Reduced)

1. `analysis/xlg/dsvLog.ts` -> `solvarium-analysis/src/dsv_log.rs` (DSV Logbook Derivation, Day Check, Breakdowns, Charter Table & Period: `deriveLog`, `dayCheck`, `breakdowns`, `charterTable`, `charterPeriod`)
2. `analysis/xlg/dsvRegisters.ts` -> `solvarium-analysis/src/dsv_registers.rs` (DSV Spool Status, Tie-In Gasket Counts, Lift Check & Punch Summary: `spoolStatus`, `tieInCounts`, `liftCheck`, `punchSummary`)
3. `analysis/xlg/cdRules.ts` -> `solvarium-analysis/src/cd_rules.rs` (Contract CD EDATE, NTP Chain, CD From NTP & Time-to-CD: `edate`, `cdFromNtp`, `ntpChain`, `timeToCd`)
4. `analysis/xlg/cdRegister.ts` -> `solvarium-analysis/src/cd_register.rs` (CD Register & Key Dates Batch Evaluator: `cdRegister`, `keyDates`)
5. `analysis/xlg/excChecks.ts` -> `solvarium-analysis/src/exc_checks.rs` (Exhibit C Check Summary, Submission Calendar & Look-Ahead Filter/Sort: `checkSummary`, `submissionCalendar`, `lookAhead`)
6. `analysis/xlg/fieldActuals.ts` -> `solvarium-analysis/src/field_actuals.rs` (Field Actuals from Logbook, Forecast Rerun & Cut-off Window Filter: `actualsFromLog`, `forecastRerun`, `inWindow`)
7. `analysis/xlg/hlvHookup.ts` -> `solvarium-analysis/src/hlv_hookup.rs` (HLV Hook-up Tracker Counts, Delays, Step Plan & Bar Roll-up: `counts`, `delays`, `stepPlan`, `rollup`)
8. `analysis/xlg/fieldGates.ts` -> `solvarium-analysis/src/field_gates.rs` (Field Gates MWS Chain, Passage Plans & Platform Handover Lags: `mwsChain`, `passagePlans`, `handover`)
9. `analysis/xlg/cdMonitor.ts` -> `solvarium-analysis/src/cd_monitor.rs` (CD Monitor Source Spread, Longest-Path DAG Walk & Seasonal Window Check: `sourceSpread`, `drivingPath`, `interfaces`)
10. `analysis/xlg/rateFeeds.ts` -> `solvarium-analysis/src/rate_feeds.rs` (XLG Rate-to-Duration Batch, Spider, AIRL & Risk Feeds: `rateToDuration`, `spiderFeed`, `airlFeed`, `riskFeed`)
11. `analysis/xlg/rateBench.ts` -> `solvarium-analysis/src/rate_bench.rs` (XLG Rate Benchmark & Tender Estimate: `benchmark`, `tenderEstimate`)
12. `analysis/gantt/resource.ts` -> `solvarium-analysis/src/gantt_resource.rs` (Gantt Resource Departments, Histogram Bucketizer, Workload Sum Series & EVA Panel: `departments`, `bucketize`, `workloadPanel`, `evaPanel`)

## Wave 11 Selected Targets (10 Engines — 55 Total Ported, 88,699 B Reduced)

1. `analysis/optimize/objective.ts` -> `solvarium-analysis/src/objective_score.rs` (Multi-Objective Mobilisation & Ranked Metrics: `mobilisation`, `buildObjective` crews/compact/milestone curves)
2. `analysis/quality/scorecard.ts` -> `solvarium-analysis/src/scorecard_eval.rs` (DCMA Scorecard Weighted Composite, Category Grouping & Maturity Classifier: `compositeOf`, `groupCards`, `maturity`)
3. `analysis/xlg/hlvSimops.ts` -> `solvarium-analysis/src/hlv_simops.rs` (HLV SIMOPS Shift Diving Hours, Main Task Clash/Offer Packing, Vessel Pool Overlap & Fuel Bunkering Plan: `shiftHours`, `checkMain`, `vesselPool`, `fuelPlan`)
4. `analysis/xlg/rateForecast.ts` -> `solvarium-analysis/src/rate_forecast.rs` (XLG Earned-vs-Planned Curve, 3-Day Rolling Rate Alarm & Weekly Report: `earnedVsPlanned`, `rateAlarm`, `weeklyReport`)
5. `analysis/xlg/hlvLifts.ts` -> `solvarium-analysis/src/hlv_lifts.rs` (HLV Lift Register Hook-Load/Utilisation & DPR Period KPIs: `liftRegister`, `liftKpis`)
6. `analysis/xlg/plvLayLog.ts` -> `solvarium-analysis/src/plv_laylog.rs` (PLV Lay Log, Close-Out Summary & Day-Rate Median Cycle: `layLog`, `closeOut`, `dayRate`)
7. `analysis/xlg/fieldDowntime.ts` -> `solvarium-analysis/src/field_downtime.rs` (Field Downtime Campaign, Claims, Balance & Per-Day Aggregation: `downtimeSummary`)
8. `analysis/xlg/fieldPob.ts` -> `solvarium-analysis/src/field_pob.rs` (Field POB Capacity, Daily Move Forecast & Cert/Duplicate Checks: `pobCapacity`, `pobForecast`, `certChecks`)
9. `analysis/xlg/cdRisk.ts` -> `solvarium-analysis/src/cd_risk.rs` (CD Risk Acumen P-Dates, LD Exposure vs Cap & EoT Time-Bar Tracker: `pDates`, `ldExposure`, `eotTracker`)
10. `analysis/alice/adjacency.ts` -> `solvarium-analysis/src/alice_adjacency.rs` (ALICE Spatial Adjacency Reachability & Seeded Spanning Forest: `checkGroups`, `forest` / `solveAdjacency`)

## Wave 10 Selected Targets (5 Engines — 45 Total Ported)

1. `analysis/logic/generate.ts` -> `solvarium-analysis/src/logic_gen.rs` (Schedule Logic Generator & Open-End Graph Engine: `openCounts`, `generateLogic` core graph + incremental cycle-free reachability + date-conflict checks)
2. `analysis/timecost/playback.ts` -> `solvarium-analysis/src/playback_curves.rs` (Time-Cost Playback Curves: `sCurve`, `hoursCurve`, `countCurve`)
3. `analysis/xlg/rateCurves.ts` -> `solvarium-analysis/src/xlg_rate_curves.rs` (XLG Production Rate Dashboard Curves & Statistics: `lineTable`, `sCurve`, `pearson`, `downtimeSplit`, `repairRates`, `histogram`, `pareto`, `matrix`)
4. `analysis/alice/resourceLevel.ts` -> `solvarium-analysis/src/alice_resource_level.rs` (ALICE Resource Tagging Maturity Classifier: `resourceLevel` L1/L2/L3/L4)
5. `analysis/contract/exposure.ts` -> `solvarium-analysis/src/contract_exposure.rs` (Contract LD Exposure & Working-Day Gap Calculator: `exposureFor`, `exposureSummary`)

## Complete File-by-File Classification

### 1. `ALREADY_PORTED_RUST` (43 files, 651,724 bytes, 12,050 lines)

| File | Bytes | Lines | Classification |
|---|---:|---:|---|
| `app/src/analysis/alice/costReport.ts` | 4558 | 123 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/alice/materials.ts` | 14978 | 340 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/baselines/baselineSync.ts` | 18668 | 575 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/forensics/collapsed.ts` | 8303 | 199 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/forensics/dragAnalysis.ts` | 4915 | 131 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/forensics/measuredMile.ts` | 7979 | 154 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/forensics/oos.ts` | 3483 | 51 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/forensics/trend.ts` | 18935 | 306 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/optimize/solutionSet.ts` | 8862 | 195 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/parity/spiderFloats.ts` | 21428 | 395 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/quality/dcma14.ts` | 36272 | 627 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/quality/floatDiag.ts` | 5824 | 132 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/quality/integrity.ts` | 10568 | 190 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/reports/controlKpis.ts` | 20072 | 376 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/acumen.ts` | 29739 | 550 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/benchmark.ts` | 24853 | 356 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/contingency.ts` | 8931 | 268 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/correlate.ts` | 11829 | 218 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/cpmKernel.ts` | 20542 | 385 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/exposure.ts` | 32766 | 464 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/jcl.ts` | 4092 | 90 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/qsra.ts` | 19548 | 280 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/sample.ts` | 7508 | 154 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/sensitivity.ts` | 16249 | 240 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/spiderRisk.ts` | 20433 | 353 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/risk/weather.ts` | 13745 | 225 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/timecost/crash.js` | 24325 | 409 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/timecost/network.ts` | 22852 | 389 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/value/valueFunction.js` | 57623 | 852 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/wbs/wbsRollups.ts` | 13897 | 381 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/xlg/dsvDash.ts` | 19195 | 388 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/xlg/hlvDash.ts` | 6671 | 129 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/xlg/plvDash.ts` | 8720 | 210 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/xlg/rateProfile.ts` | 13352 | 287 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/xlg/tracks.ts` | 14648 | 210 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/xlg/vesselUse.ts` | 6780 | 172 | `ALREADY_PORTED_RUST` |
| `app/src/analysis/xlg/weather.ts` | 7890 | 143 | `ALREADY_PORTED_RUST` |
| `app/src/schedgen/eval/realism.ts` | 9966 | 172 | `ALREADY_PORTED_RUST` |
| `app/src/schedgen/generate/calendar.ts` | 4780 | 96 | `ALREADY_PORTED_RUST` |
| `app/src/schedgen/generate/network.ts` | 19116 | 308 | `ALREADY_PORTED_RUST` |
| `app/src/schedgen/generate/progress.ts` | 6937 | 152 | `ALREADY_PORTED_RUST` |
| `app/src/schedgen/learn/classify.ts` | 5985 | 148 | `ALREADY_PORTED_RUST` |
| `app/src/schedgen/learn/features.ts` | 13907 | 227 | `ALREADY_PORTED_RUST` |

### 2. `PURE_COMPUTE_TO_PORT` (121 files, 1,338,522 bytes, 22,015 lines)

| File | Bytes | Lines | Classification | Wave |
|---|---:|---:|---|---|
| `app/src/analysis/alice/adjacency.ts` | 6684 | 137 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/alice/autoParam.ts` | 2819 | 70 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/alice/crews.ts` | 2105 | 52 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/alice/formula.ts` | 6395 | 127 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/alice/operations.ts` | 4324 | 85 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/alice/rateDur.ts` | 3240 | 73 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/alice/resourceLevel.ts` | 5902 | 133 | `PURE_COMPUTE_TO_PORT` | **Wave 10** |
| `app/src/analysis/alice/roundUp.ts` | 798 | 19 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/alice/whatIf.ts` | 4262 | 58 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/alice/zones.ts` | 4520 | 90 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/contract/exposure.ts` | 7684 | 128 | `PURE_COMPUTE_TO_PORT` | **Wave 10** |
| `app/src/analysis/forensics/asBuilt.ts` | 3953 | 49 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/forensics/diff.ts` | 19025 | 218 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/forensics/eot.ts` | 15647 | 203 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/forensics/halfStep.ts` | 13471 | 268 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/forensics/history.ts` | 6948 | 129 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/forensics/monthly.ts` | 21931 | 226 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/forensics/recovery.ts` | 4975 | 54 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/forensics/spread.ts` | 4894 | 91 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/forensics/tia.js` | 22624 | 292 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/forensics/windows.ts` | 9427 | 136 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/gantt/interrupt.ts` | 10968 | 177 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/gantt/layers.ts` | 11457 | 182 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/gantt/overloadBar.ts` | 3669 | 48 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/gantt/progress.ts` | 3649 | 78 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/gantt/resource.ts` | 9162 | 181 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/gantt/rowWindow.ts` | 2384 | 47 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/gantt/timescale.ts` | 11417 | 219 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/gen/costVersions.ts` | 5252 | 134 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/gen/generate.ts` | 16503 | 322 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/gen/levelRange.ts` | 5857 | 77 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/gen/period.ts` | 8749 | 179 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/gen/regen.ts` | 8659 | 167 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/gen/scopeSets.ts` | 9543 | 224 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/gen/taskActs.ts` | 4498 | 94 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/gen/units.ts` | 844 | 10 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/logic/generate.ts` | 10539 | 207 | `PURE_COMPUTE_TO_PORT` | **Wave 10** |
| `app/src/analysis/optimize/objective.ts` | 12263 | 187 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/optimize/solutionMetrics.ts` | 9411 | 240 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/p6dates/p6dates.ts` | 9159 | 169 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/p6edit/p6EditOps.ts` | 15115 | 467 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/parity/benchmarkTable.ts` | 8072 | 165 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/parity/branches.ts` | 4372 | 82 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/parity/certify.ts` | 12142 | 187 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/parity/lagCalendar.ts` | 678 | 17 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/parity/mspProgress.ts` | 2366 | 58 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/parity/network.js` | 41347 | 468 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/parity/rscDragCore.ts` | 3217 | 71 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/parity/spiderDelay.ts` | 7651 | 131 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/parity/spiderDrag.ts` | 9524 | 107 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/parity/spiderLevel.js` | 28653 | 338 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/parity/spiderLimits.ts` | 3875 | 68 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/parity/spiderOptimize.ts` | 12732 | 198 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/parity/spiderParity.ts` | 11022 | 131 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/parity/spiderPools.ts` | 2774 | 54 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/parity/spiderProject.ts` | 2819 | 67 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/parity/spiderRsc.ts` | 62144 | 952 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/progress/credit.ts` | 7458 | 146 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/progress/dataDate.ts` | 2194 | 35 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/progress/p6Progress.ts` | 9401 | 218 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/progress/progressModel.ts` | 10986 | 294 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/progress/status.ts` | 10944 | 130 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/quality/cleanse.ts` | 33880 | 485 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/quality/metrics.js` | 51412 | 624 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/quality/ribbon.ts` | 17495 | 322 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/quality/scorecard.ts` | 19332 | 288 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/quality/trend.ts` | 2304 | 56 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/reports/ldShare.ts` | 4755 | 91 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/reports/portfolio.ts` | 31386 | 439 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/reports/simpleBrief.ts` | 23172 | 466 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/risk/fingerprint.ts` | 1146 | 28 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/risk/hourKernel.ts` | 11382 | 178 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/risk/mc.js` | 52951 | 781 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/risk/register.js` | 23078 | 280 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/risk/registerMap.ts` | 11221 | 185 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/risk/spiderSampler.ts` | 3667 | 67 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/risk/threeScenarios.ts` | 10944 | 158 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/risk/uncertainty.ts` | 3425 | 58 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/saturateLock.ts` | 1795 | 47 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/analysis/timecost/accel.ts` | 39248 | 557 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/timecost/costs.js` | 37955 | 515 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/timecost/playback.ts` | 9718 | 166 | `PURE_COMPUTE_TO_PORT` | **Wave 10** |
| `app/src/analysis/tlchart/derive.ts` | 9282 | 94 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/analysis/value/handoverDelay.ts` | 24933 | 600 | `PURE_COMPUTE_TO_PORT` | **Wave 14** |
| `app/src/analysis/xlg/cdMonitor.ts` | 8051 | 144 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/cdRegister.ts` | 14813 | 287 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/cdRisk.ts` | 8046 | 127 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/xlg/cdRules.ts` | 6854 | 106 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/dsvLog.ts` | 13919 | 253 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/dsvRegisters.ts` | 11526 | 213 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/excChecks.ts` | 10565 | 185 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/fieldActuals.ts` | 9803 | 177 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/fieldDowntime.ts` | 9329 | 146 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/xlg/fieldGates.ts` | 7869 | 153 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/fieldPob.ts` | 6718 | 91 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/xlg/hlvHookup.ts` | 9458 | 155 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/hlvLifts.ts` | 5396 | 105 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/xlg/hlvSimops.ts` | 8218 | 148 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/xlg/plvCross.ts` | 4039 | 85 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/xlg/plvKp.ts` | 5756 | 130 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/xlg/plvLayLog.ts` | 7260 | 120 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/xlg/plvTally.ts` | 5521 | 93 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/xlg/rateBench.ts` | 6866 | 150 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/rateCurves.ts` | 5454 | 120 | `PURE_COMPUTE_TO_PORT` | **Wave 10** |
| `app/src/analysis/xlg/rateFeeds.ts` | 8496 | 149 | `PURE_COMPUTE_TO_PORT` | **Wave 12** |
| `app/src/analysis/xlg/rateForecast.ts` | 5453 | 112 | `PURE_COMPUTE_TO_PORT` | **Wave 11** |
| `app/src/analysis/xlg/rulesApply.ts` | 16913 | 280 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/xlg/rulesStd.ts` | 16167 | 271 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/xlg/sequence.ts` | 6519 | 135 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/analysis/xlg/stdCore.ts` | 17201 | 254 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/xlg/stdDsv.ts` | 6723 | 156 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/xlg/stdHlv.ts` | 7786 | 175 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/xlg/stdPlv.ts` | 8510 | 172 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/analysis/xlg/xlgBook.ts` | 14012 | 221 | `PURE_COMPUTE_TO_PORT` | **Wave 13** |
| `app/src/schedgen/enrich/apply.ts` | 4080 | 62 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/schedgen/enrich/enrich.ts` | 8102 | 93 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/schedgen/eval/holdout.ts` | 2666 | 51 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |
| `app/src/schedgen/generate/generate.ts` | 9885 | 132 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/schedgen/generate/rules.ts` | 7776 | 89 | `PURE_COMPUTE_TO_PORT` | **Wave 16** |
| `app/src/schedgen/learn/library.ts` | 9687 | 150 | `PURE_COMPUTE_TO_PORT` | **Wave 15** |
| `app/src/schedgen/rng.ts` | 3507 | 76 | `PURE_COMPUTE_TO_PORT` | **Wave 17** |

### 3. `UI_FORMATTER_ADAPTER` (177 files, 2,388,617 bytes, 33,510 lines)

| File | Bytes | Lines | Classification |
|---|---:|---:|---|
| `app/src/analysis/alice/assignDefault.ts` | 1657 | 37 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/alice/ifcModel.ts` | 3538 | 77 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/alice/recipeEdit.ts` | 11114 | 225 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/alice/recipeMatrix.ts` | 21593 | 253 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/baselines/baselines.js` | 11003 | 270 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/benchmark/engineBench.ts` | 19646 | 525 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/benchmark/fixturesBrowser.ts` | 902 | 22 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/benchmark/slvBenchSuites.ts` | 122582 | 2820 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/codes/activityCodes.ts` | 13322 | 382 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/context.ts` | 14253 | 177 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/devAgreement.ts` | 1703 | 31 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/exhibitA.ts` | 4921 | 59 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/exhibitCRun.ts` | 4985 | 118 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/forms.ts` | 7449 | 74 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/model.ts` | 3946 | 46 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/notices.ts` | 3422 | 41 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/scheduleReq.ts` | 6854 | 131 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/scopeView.ts` | 3968 | 89 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/seed.ts` | 5514 | 87 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/sheet.ts` | 2453 | 54 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/contract/view.ts` | 5723 | 128 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/demo/riverside.ts` | 6802 | 155 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/drafts/claimPack.ts` | 5799 | 109 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/drafts/comments.ts` | 5070 | 99 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/drafts/drafts.js` | 36544 | 410 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/drafts/facts.ts` | 18490 | 340 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/drafts/handover.ts` | 11846 | 154 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/drafts/review.ts` | 14024 | 203 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/drafts/reviewDrafts.ts` | 26085 | 247 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/explain/levellingExplain.ts` | 14642 | 458 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/explain/scheduleExplain.js` | 15941 | 357 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/baselineRevision.ts` | 3332 | 89 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/calcPanel.ts` | 7326 | 107 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/claimsPack.ts` | 15788 | 363 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/demo.ts` | 22446 | 350 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/diffReport.ts` | 10028 | 212 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/diffReportStrings.ts` | 3885 | 112 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/diffTables.ts` | 7923 | 92 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/print.ts` | 2843 | 29 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/rev.ts` | 10001 | 144 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/revisions.ts` | 5274 | 121 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/selftest.ts` | 4588 | 64 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/stores.ts` | 1404 | 24 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/windowAttribution.ts` | 7910 | 238 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/forensics/xlsx.ts` | 8539 | 59 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/actSubRows.ts` | 6992 | 151 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/acwpExtra.ts` | 1615 | 37 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/asgTree.ts` | 9773 | 172 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/colors.ts` | 9054 | 116 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/diagrams.js` | 7546 | 77 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/expandRows.ts` | 12327 | 241 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/filters.ts` | 6714 | 83 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/groupSort.ts` | 6912 | 148 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/layouts.ts` | 11323 | 176 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/linkPath.ts` | 3117 | 58 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/markers.ts` | 6274 | 86 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/materialRows.ts` | 6693 | 110 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/resourceRows.ts` | 12078 | 196 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/settings.js` | 15917 | 180 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/spiderCols.ts` | 9230 | 113 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/spiderPanes.ts` | 8464 | 114 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/svgExport.ts` | 15936 | 204 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gantt/viewLens.ts` | 1967 | 50 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gen/boq.ts` | 7973 | 154 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gen/library.ts` | 8597 | 147 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gen/methodology.ts` | 6006 | 107 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gen/skedy.ts` | 3812 | 58 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gen/template.ts` | 13444 | 240 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/gen/views.ts` | 12845 | 260 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/globalChange/globalChange.ts` | 26081 | 593 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/logic/dates.ts` | 1540 | 35 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/logic/review.ts` | 6143 | 133 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/lookahead/lookahead.ts` | 5472 | 60 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/newschedule/adapter.ts` | 18355 | 293 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/newschedule/build.ts` | 13481 | 232 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/newschedule/intent.ts` | 4018 | 49 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/newschedule/merge.ts` | 7037 | 167 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/newschedule/pdf.ts` | 7044 | 91 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/newschedule/questions.ts` | 10902 | 159 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/parity/api.ts` | 13455 | 168 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/parity/parity.ts` | 24290 | 360 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/parity/spiderDrag.worker.ts` | 915 | 17 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/parity/spiderDragPool.ts` | 8304 | 137 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/parity/stamp.ts` | 3712 | 74 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/parity/timeCpm.js` | 70861 | 1032 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/parity/units.ts` | 2980 | 46 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/context.ts` | 18575 | 342 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/deep.ts` | 24921 | 275 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/fuseReports.ts` | 12306 | 205 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/general.ts` | 21201 | 487 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/planlabReports.ts` | 14825 | 147 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/plot.ts` | 21948 | 390 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/printSources.ts` | 3174 | 73 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/riskReports.ts` | 17273 | 425 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/skin.ts` | 2968 | 59 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/studio.ts` | 23143 | 298 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/trendReports.ts` | 6267 | 83 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/visualPlot.ts` | 3380 | 56 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/printLab/visualReports.ts` | 13850 | 330 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/progress/financialPeriods.ts` | 5800 | 149 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/progress/pulls.ts` | 5118 | 93 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/benchmark.ts` | 14344 | 181 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/benchmarkSync.ts` | 2170 | 41 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/benchRunsSync.ts` | 2419 | 41 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/customChecks.ts` | 14288 | 193 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/demo.ts` | 20009 | 257 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/fuse.js` | 27946 | 434 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/fuseLibrary.ts` | 38618 | 91 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/pages.ts` | 20389 | 398 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/preExport.ts` | 1174 | 13 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/schedule.ts` | 11019 | 142 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/schemeStore.ts` | 6472 | 116 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/quality/xlsx.ts` | 6311 | 37 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/audience.ts` | 25192 | 321 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/audit.ts` | 1645 | 39 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/charts.ts` | 9244 | 138 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/collect.ts` | 11452 | 185 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/coreReportPack.ts` | 18731 | 367 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/cover.ts` | 8154 | 131 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/demoInputs.ts` | 8174 | 200 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/demoStore.ts` | 4727 | 102 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/distribution.ts` | 6722 | 158 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/layout.ts` | 12641 | 186 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/manifest.ts` | 7120 | 161 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/narrativeStore.ts` | 9090 | 175 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/p6StarterReports.ts` | 9307 | 138 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/pack.js` | 55780 | 610 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/plan.ts` | 9053 | 123 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/progressStore.ts` | 12014 | 197 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/reports/rewrite.ts` | 4353 | 101 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/retention.ts` | 5034 | 75 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/retentionSync.ts` | 2557 | 40 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/review/workflow.ts` | 17081 | 290 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/acumenState.ts` | 11624 | 226 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/bands.ts` | 350 | 8 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/demo.ts` | 11372 | 132 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/mc.worker.ts` | 941 | 16 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/mcLimits.ts` | 553 | 10 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/mcPool.ts` | 11419 | 202 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/mcWorkerCore.ts` | 4009 | 94 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/riskPersist.ts` | 3769 | 98 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/runState.ts` | 15744 | 208 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/scenarios.ts` | 6999 | 108 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/risk/scenarioSiblings.ts` | 3216 | 72 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/table/savedViewLayouts.ts` | 5569 | 150 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/timecost/demo.ts` | 9287 | 174 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/timecost/model.ts` | 20675 | 243 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/bookHealth.ts` | 17067 | 246 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/contractDemo.ts` | 21121 | 236 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/dsvBookInputs.ts` | 5731 | 116 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/dsvGantt.ts` | 15080 | 307 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/dsvRevisions.ts` | 14694 | 272 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/dsvSample.ts` | 49888 | 810 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/dsvTime.ts` | 1527 | 27 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/fieldActions.ts` | 9190 | 110 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/fieldInbox.ts` | 9101 | 170 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/fieldIssue.ts` | 7202 | 113 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/fieldReview.ts` | 7855 | 128 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/fieldTime.ts` | 2031 | 27 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/fieldUtil.ts` | 4340 | 74 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/hlvGantt.ts` | 15631 | 223 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/hlvSample.ts` | 20359 | 208 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/plvSample.ts` | 19605 | 235 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/rateDemo.ts` | 25427 | 286 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/rateImport.ts` | 6880 | 148 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/reportModel.ts` | 11137 | 164 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/rulesDemo.ts` | 26128 | 297 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/stdDemo.ts` | 24780 | 265 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/stdMomPob.ts` | 9148 | 171 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/stdReports.ts` | 12282 | 217 | `UI_FORMATTER_ADAPTER` |
| `app/src/analysis/xlg/stdView.ts` | 6143 | 85 | `UI_FORMATTER_ADAPTER` |
| `app/src/schedgen/generate/spiderOut.ts` | 23129 | 200 | `UI_FORMATTER_ADAPTER` |
| `app/src/schedgen/index.js` | 6116 | 79 | `UI_FORMATTER_ADAPTER` |
| `app/src/schedgen/intent.ts` | 3121 | 46 | `UI_FORMATTER_ADAPTER` |
| `app/src/schedgen/knowledge.ts` | 27082 | 248 | `UI_FORMATTER_ADAPTER` |
| `app/src/schedgen/learn/ingest.ts` | 4193 | 58 | `UI_FORMATTER_ADAPTER` |
| `app/src/schedgen/model/library.ts` | 312846 | 4 | `UI_FORMATTER_ADAPTER` |
