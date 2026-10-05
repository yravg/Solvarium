# Engine benchmark vs Primavera P6 and Spider Project (OPT-020 / OPT-022)

The PlanLab blog (https://www.planlab.ai/blog/resource-scheduling-benchmarks) reports, on PSPLIB resource-loaded sets, that MS Project
makes schedules 26 % longer than their optimiser, Oracle P6 21 % longer, Spider Project 9 % longer. The owner wants the same table for
Solvarium's SolvaLevel (AIRL) engine, benchmarked as SolvaBench (solver benchmarks), reproducible, visual and kept as a standing gate. This page says how to run it, where the data is, which XER
column the P6 figure comes from and how to read the result.

## Run

```
cd app
NODE_ENV=development node scripts/bench-engines.mjs --quick            # 12 instances per set + the Spider exports (~15 s)
NODE_ENV=development node scripts/bench-engines.mjs --set j30          # one whole set (~50 s); j60 ~90 s; j120 ~6 min
NODE_ENV=development node scripts/bench-engines.mjs --set j60 --append # keep the other sets' rows in the TSV
NODE_ENV=development node scripts/bench-engines.mjs --set spider --append
NODE_ENV=development node scripts/bench-engines.mjs --summary          # recompute engines-summary.json from the TSV, no engine runs
NODE_ENV=development node scripts/bench-engines-html.mjs ../docs/snapshots/<date>-engine-benchmark.html
NODE_ENV=development node scripts/bench-engines.mjs --quick --gate     # the standing gate (exit 1 when > 1 % worse than engines-best.json)
NODE_ENV=development node scripts/bench-engines.mjs --quick --update   # store the quick result as the new best (only after a change meant to move it)
npm run test:bench-engines                                             # harness self-test, synthetic data, runs in CI
```

Flags: `--iters N` (evaluations per instance, default 1,500; never wall-clock so every machine gets the same makespan), `--seed N`
(default 12), `--from A --to B` (slice of a set, for chunked runs), `--out <tsv>`, `--no-spider`. The whole dataset takes about
8 minutes on the owner's laptop; `--set` per set keeps each run under the 10-minute terminal limit, `--append` merges.

## Data (never copied into the repo)

| What | Where | Env var |
|---|---|---|
| PSPLIB `.sm` + the P6 export `.sm.xer` for each instance, folders `j30 xer.tgz` (480), `j60 xer.tgz` (478), `j120 xer.tgz` (598) | OneDrive `(88) NexPlan Solutions/P6/(0) All P6/planlabai_dataset/` | `AIRL_PSPLIB_XER_DIR` |
| Spider Project JSON exports; the benchmark takes the ones named `*RSC*` (resource-constrained, with Spider's levelled dates) | `E:/devSchedule/Generative Scheduler/outputs/spider-import-cache/` | `AIRL_SPIDER_BENCH_DIR` |
| PSPLIB best-known values: j30 proven optima (Demeulemeester / Herroelen, `j30opt.sm`), j60 / j120 heuristic upper bounds (`j60hrs.sm`, `j120hrs.sm`) from om-db.wi.tum.de/psplib | `app/bench/psplib-best-known.json` (committed, 26 KB) | — |

The dataset lacks j601_1, j601_2, j1201_1, j1201_2 (no `.sm` on disk). Missing folders make the run print SKIP and, in CI, the gate
step passes with that note (`.github/workflows/bench.yml`, variables `PSPLIB_XER_DIR` / `SPIDER_BENCH_DIR`).

## What each column holds (`app/bench/engines-results.tsv`)

| column | meaning |
|---|---|
| `cpm_lb` | critical-path makespan of the `.sm` (the lower bound PSPLIB deviations are reported against) |
| `p6`, `p6_source` | P6's makespan: last `early_end_date` minus first `early_start_date` of the paired XER, in days (the XER calendar is 7x24, `day_hr_cnt` 24, so hours ÷ 24 = days and every PSPLIB day is one calendar day) |
| `p6_feasible`, `p6_problems` | the P6 dates checked as a schedule with the engine's `auditSchedule` (precedence + resource capacity); 1 = feasible |
| `airl_lst` | AIRL one-pass levelling with the LST order: what the app's Level button does |
| `airl`, `airl_ok` | the AIRL optimiser's best (`createOptimizer`, objective time, seed 12, 1,500 evaluations); `airl_ok` = feasible and replays through plain `airl(project, order)` |
| `best_known`, `best_kind` | PSPLIB value (`optimal` on j30, `best-known upper bound` on j60 / j120) |
| `spider` | Spider's levelled span in working days of the project calendar (`activities[].Start/Fin` of the RSC export) |
| `d_*_pct` | deltas in % : `d_p6_airl_pct` = (P6 − AIRL) / AIRL (the PlanLab figure; blank when P6's dates are infeasible), `d_airl_lb_pct`, `d_airl_bk_pct`, `d_spider_airl_pct` |
| `note` | skip reason or feasibility finding, e.g. `p6 dates infeasible: R 1: 14/12 at day 0` |

`engines-summary.json` holds the per-set means computed from the TSV (never typed by hand); the HTML page is rendered from the same rows.

## Which P6 dates, and what they turned out to hold

The XER TASK table carries `early_*`, `late_*`, `target_*`, `restart_date / reend_date` and `rem_late_*`. On every file in the dataset
the early, late, target and restart dates are identical (one span) and `rem_late_*` is a stub. The harness reads `early_start_date /
early_end_date` through the repo importer (`xerToProject` → `meta.p6Dates[id].ESd / EFd`), shifts so the earliest start is day 0,
books the resources per day and runs `auditSchedule`.

Finding (2026-10-05): in all 1,556 files the P6 span equals the CPM lower bound, and in 1,316 of them the dates are over capacity
(`RSRC.level_flag = N` on every resource, `PROJECT.last_schedule_date` set). The XERs were scheduled (F9) but not resource-levelled in P6.
The 240 that pass the audit are the loose-capacity parameter groups (4, 8, …, 48 of j30 and j60), where the CPM already fits. So the
dataset does not carry a P6 levelled result and the "P6 % longer than AIRL" bar cannot be measured from it. The harness reports this
honestly (feasible count per set, 0 % on the trivially feasible rows) rather than printing a number in Solvarium's favour.

To get the real figure: open each XER in P6, Tools → Level Resources (all resources, no float threshold, preserve logic), reschedule,
export again, and re-run the benchmark; the same columns then hold the levelled dates and the audit passes on every file.

## How to read the page (`docs/snapshots/<date>-engine-benchmark.html`)

1. The bar chart repeats PlanLab's three claims in grey and Solvarium's measured bars in blue, each labelled with its sample size.
2. The per-set table: instances run, P6 feasible / with XER, P6 = CPM bound, the PlanLab figure (feasible only), AIRL ≤ / = / > P6,
   deviation from the CPM bound for Level, optimiser and P6, deviation from best-known and the count at best-known, infeasible plans, run time.
3. Spider: every levelled export, span vs AIRL in working days. The sample is small (nine exports of four projects); two carry no
   resource demand, so AIRL there is just the CPM.
4. j12051_2: the instance of PlanLab's video (P6 312, Spider 249, PlanLab 227, repo replay 227, PSPLIB best-known 220).
5. Where the others beat AIRL: P6 shorter (feasible only), Spider shorter, and the ten worst AIRL results against the best-known.
6. The gate subset and its stored means.

## Measured 2026-10-05 (seed 12, 1,500 evaluations)

| set | instances | AIRL optimiser over CPM bound | over best-known | at best-known | Level (LST) over CPM bound | P6 feasible |
|---|---|---|---|---|---|---|
| j30 | 480 | 13.75 % | 0.26 % (optimal) | 436 / 480 | 19.89 % | 120 / 480 |
| j60 | 478 | 11.30 % | 0.60 % | 372 / 478 | 17.57 % | 120 / 478 |
| j120 | 598 | 33.28 % | 2.65 % | 229 / 598 | 46.87 % | 0 / 598 |
| Spider | 9 exports | — | — | — | — | Spider +4.15 % longer than AIRL; AIRL ≤ / = / > Spider 7 / 0 / 2 |

Literature for scale (Kolisch & Hartmann's PSPLIB surveys, as commonly quoted): the best published heuristics reach roughly 13.4 % (j30),
10.5–11 % (j60) and 30–31 % (j120) over the CPM bound at 50,000 schedules; AIRL at 1,500 evaluations is within about 0.3–2.7 % of those.
These literature values are not in the TSV; check the PSPLIB site before quoting them to a client.
