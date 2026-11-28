# RCPSP benchmarks: Solvarium against published results on three public libraries (2026-11-28)

Status: measured on 2026-11-28 with an honest schedule count. **Not state of the art** (decision 0014): we are behind the best published results on PSPLIB j60/j120, RG30 and CV. We are ahead of the published reference algorithms on sD at 1,000 and 5,000 schedules. All numbers are reproducible with the commands in section 6.

## 1. What changed and why the old figure was not comparable

- The earlier comparison (`rcpsp-state-of-the-art.md` on branch `claude/peaceful-einstein-s15tul`) counted optimizer *iterations*.
  - One iteration of `solvarium-opt::Search` is one serial SGS plus up to 14 double-justification passes, at 2 schedules per pass.
  - So "50,000 iterations" was at least 150,000 schedules. The literature counts every SGS pass: Kolisch & Hartmann 2006 say a forward-backward pass counts as two schedules on top of the original.
  - That earlier comparison flattered us.
- The new crate `engine-rs/crates/solvarium-rcpsp` counts every SGS call and stops at the budget.
  - The test `the_budget_is_never_exceeded_and_a_seed_repeats_exactly` checks that the count never passes the budget.
  - The crate is pure RCPSP and separate from the day-grid engine. `engine.js` and `solvarium-opt` are untouched.

## 2. How a result is proven

| Proof | What it shows | Where |
|---|---|---|
| Certificate | Every returned schedule satisfies every precedence arc and every resource at every event. The check is an event sweep that shares no code with the search, and a solution that fails it is discarded. | `src/check.rs` (`verify`) |
| Own lower bounds | A theorem about every feasible schedule: critical path; energy over head/tail windows, `T >= a + ceil(E(S)/R) + b`; and a one-machine clique bound over pairwise-incompatible activities. A makespan equal to the bound is optimal. | `src/bounds.rs` |
| Bound soundness | On all 480 j30 instances with a proven optimum, our bound is never above the optimum and the search is never below it. | `tests/rcpsp.rs` |
| Exact solver | OR-Tools CP-SAT (Apache-2.0), with interval variables and cumulative constraints. Status OPTIMAL means the solver proved bound = makespan, and its schedule is re-checked by a separate sweep. Gurobi or any MIP solver could be a second prover. | `tools/exact_cpsat.py` |

Exact runs (CP-SAT, 10 s per instance, 2 workers each; job shop 30 s):

| Set | Instances | Proven optimal by CP-SAT | Agrees with published optimum / best-known | Published value improved | Schedule check failed |
|---|---|---|---|---|---|
| PSPLIB j30 | 480 | 476 | 476 | 0 | 0 |
| PSPLIB j60 | 480 | 410 (58 of them listed as open in `docs/references/psplib-bounds.json`, which is out of date) | 410 | 0 | 0 |
| RCPLIB sD | 390 | 72 | 72 | 0 | 0 |
| JSPLIB job shop (88 instances with at most 300 operations) | 88 | 48 | 48 | 0 | 0 |

## 3. Heuristic results at fixed schedule budgets

Values are the average % above the critical-path bound, over 3 seeds (12, 13, 14). Lower is better. Our runs had 0 verify failures, and no run ever beat a published optimum.

### PSPLIB (TU Munich), against Kolisch & Hartmann 2006 Tables 2-3 and Goncharov 2025 (arXiv 2502.18330)

| Algorithm | j60 1k | j60 5k | j60 50k | j120 1k | j120 5k | j120 50k |
|---|---|---|---|---|---|---|
| **Solvarium `solvarium-rcpsp` v1** | **11.86** | **11.28** | **10.92** | **35.05** | **33.16** | **31.88** |
| GANS, Goncharov 2025 | - | - | 10.48 | - | - | 30.42 |
| DBGA, Debels & Vanhoucke 2007 | - | - | 10.68 | - | - | 30.69 |
| Hybrid GA, Valls et al. | 11.56 | 11.10 | 10.73 | 34.07 | 32.54 | 31.24 |
| Scatter search, Debels et al. 2006 | 11.73 | 11.10 | 10.71 | 35.22 | 33.10 | 31.57 |
| GA, Alcaraz et al. | 11.89 | 11.19 | 10.84 | 36.53 | 33.91 | 31.49 |
| Self-adapting GA, Hartmann 2002 | 12.21 | 11.70 | 11.21 | 37.19 | 35.39 | 33.21 |

Other measures:
- j30: 13.98 / 13.67 / 13.45. At 50k the mean gap over the proven optimum is 0.05 %, and 1398 of 1440 runs hit the optimum.
- j60 at 50k: +0.37 % over best-known. j120 at 50k: +1.84 %.

### RCPLIB (Ghent University OR&S, v2.4, March 2026), against the library's own GA / SS / EM columns (average of 40 runs per instance)

| Set | Solvarium 1k / 5k / 50k | GA 1k / 5k / 50k | SS 1k / 5k / 50k | EM 1k / 5k / 50k | Best published bound (UB-lit) |
|---|---|---|---|---|---|
| RG30 (1,800) | 42.42 / 41.09 / 40.24 | 41.30 / 40.32 / 39.83 | 41.59 / 40.41 / 39.70 | 41.89 / 40.87 / 40.09 | 39.25 |
| CV (623, hard for exact methods) | 151.88 / 148.06 / 145.41 | 148.95 / 145.75 / 144.09 | 149.67 / 146.01 / 143.75 | 150.72 / 147.50 / 144.88 | 142.05 |
| sD (390, hard for heuristics) | **104.16 / 99.18** / 95.69 | 113.68 / 106.45 / 98.67 | 110.02 / 103.42 / 97.04 | 112.54 / 100.63 / **95.48** | 91.80 |
| RG300 (480, 300 activities) | +4.18 / +2.91 / +1.75 % over best-known | no reference columns in the file | | | |

- Our critical path equals the spreadsheet's CPM column on every CV, sD and RG300 instance, so these APDs are comparable.
- RG30 was not cross-checked this way, because its ids carry a folder name.

### JSPLIB job shop (GitHub tamy0612/JSPLIB, 88 instances up to 20x15)

Converted to RCPSP: one capacity-1 resource per machine and one chain per job. The mean gap over the optimum or best-known is +8.23 % at 1k, +5.96 % at 5k and +4.44 % at 50k. Dedicated job-shop methods (tabu search with critical-block moves) reach about 0-1 % on these instances. So this is a case where a general RCPSP search is the wrong engine (section 5).

## 4. Reading

- PSPLIB j60 and j120 (2026 generation): we are behind GANS, DBGA, Valls et al. and the Debels scatter search at 50k. We are ahead of Hartmann 2002, and at 1k on j120 we are ahead of the scatter search and Alcaraz et al.
- RCPLIB: we are behind on RG30 and CV, and ahead at low budgets on sD.
- Per decision 0014, no set may be called "state of the art".
- Parameter tuning on the test sets (restart stall 2/4/8, peak share 0.3/0.5/0.8) moved results by 0.1 points or less, which is seed noise. An elite-mutation move made results worse and was removed. Further gains need a structural method, such as decomposition (DBGA) or neighbourhood search (GANS), not tuning.

## 5. Engines for different cases, one selector (recommendation, not built)

The measurements support the owner's idea of several engines and one selector:

| Case | Best engine today | Evidence |
|---|---|---|
| Real project: calendars, lags, P6 features | day-grid AIRL plus memetic `solvarium-opt` (the app engine) | the only one with calendars and lags |
| Pure RCPSP, large or a tight budget | `solvarium-rcpsp` GA | the tables above |
| Small or medium case where a proof matters | exact CP (CP-SAT; Gurobi optional) | j30 476/480 and j60 410/480 proven in 10 s each |
| Disjunctive, machine-like (many capacity-1 resources) | a dedicated job-shop engine (not built) | +4.44 % gap with a general GA |

- **The selector:** features of the case (size, network complexity, resource factor and strength, share of unit capacities, calendars and lags present) select an engine. A ledger of "features → each engine's result at a budget" teaches the selector. RCPLIB ships these indicators per instance.
- **MCP exposure:** the existing `solvarium` MCP server would expose it as `solv.plan.solve` with `engine: "auto"`, returning the engine chosen, the reason, the result and the certificate.
- **Claims:** the selector must never claim more than the proof gate of the engine it picked.

## 6. Reproduce

```sh
cd engine-rs
cargo test --release -p solvarium-rcpsp            # proofs: j301_1 = 43, bound soundness on all j30, budget, certificate
cargo run --release -p solvarium-rcpsp --example bench -- 50000 3 ../docs/references/psplib-bounds.json ../app/public/uploads/j60.sm
# RCPLIB / JSPLIB: data stays outside git (see section 7)
cargo run --release -p solvarium-rcpsp --example bench -- 5000 3 "$DATA/sD-bounds.json" "$DATA/rcplib-v2.4/x/sD/sD_u/sD"
python3 -m venv .venv && .venv/bin/pip install ortools
.venv/bin/python -I crates/solvarium-rcpsp/tools/exact_cpsat.py 10 exact-j30.jsonl ../app/public/uploads/j30.sm
```

## 7. Data and licences

- PSPLIB is in the repo (`app/public/uploads`). Its commercial use was confirmed by the owner on 2026-11-24.
- RCPLIB v2.4 and JSPLIB are **not** in git. Neither ships a licence file, and the owner has not decided on them. Local copy: `~/Developer/data/scheduling-benchmarks/`. To restore it:
  - Download `RCPLIBv2.4.zip` from https://github.com/mariovanhoucke/RCPLIB-Resource-Constrained-Project-Library/releases and unzip the set zips.
  - `git clone https://github.com/tamy0612/JSPLIB`.
- The bounds files (`<SET>-bounds.json`) were extracted from the release spreadsheet "RCPLIB (Parameters and BKS).xlsx". The scripts that extract them and convert job-shop instances to `.rcp` are described in docs/handoff/rcpsp-sota.md.

## 8. Not verified

- Only 3 seeds were run, with no significance test against the published averages (they are 40-run averages, so the sD lead at 1k/5k is large but untested).
- The 500k budget and j90 were not run. The old `solvarium-opt` search was not re-measured with a schedule counter.
- The literature rows come from the papers' tables as read by a model-assisted fetch on 2026-11-28 (Kolisch & Hartmann 2006 PDF; Goncharov 2025 HTML). Spot-check them against the PDFs before quoting them externally.
- CP-SAT FEASIBLE rows are not proofs. The 4 j30 instances left open at 10 s were not re-run longer.
- Gurobi was not available on this Mac (no `gurobi_cl`, no `gurobipy`), so it was not used. The Claude Science app is installed but cannot be driven from a Claude Code session, so it was not used either.
