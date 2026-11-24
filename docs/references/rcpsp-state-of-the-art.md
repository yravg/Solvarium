# RCPSP on PSPLIB: where Solvarium stands against published results (2026-11-25)

Status: measured here, compared with one readable paper. This is not a claim that Solvarium is state of the art: at the budgets compared it is behind (section 3).

## 1. Published reference (one source read in full for its tables)

Goncharov, E. N., "A hybrid heuristic algorithm for the resource-constrained project scheduling problem", arXiv 2502.18330 v2 (12 Sep 2025), https://arxiv.org/abs/2502.18330. Tables 2 (j60) and 4 (j120), read from the paper's HTML version through a model-assisted fetch (the PDF was unreadable); numbers are as printed, decimal comma written as a point. APD = average percent deviation of the makespan from the critical-path lower bound, over the whole set. Columns are the paper's λ budgets; the paper's definition of λ was not verified here (it reads as a schedule count; confirm in the paper's experiment section).

| Algorithm (as listed in the paper) | j60 λ=50,000 | j60 λ=500,000 | j120 λ=50,000 | j120 λ=500,000 |
|---|---|---|---|---|
| GANS, Goncharov (this paper, 2024) | 10.48 | 10.37 | 30.42 | 29.37 |
| GA, Goncharov [19] (2022) | 10.50 | 10.40 | 30.46 | 29.63 |
| GA, Goncharov and Leonov [18] (2017) | 10.52 | 10.42 | 30.50 | 29.74 |
| TS, VNS, Goncharov [20] (2022) | 10.55 | 10.44 | 30.56 | 29.88 |
| Sequential SS(FBI), Berthaut et al. [3] (2018) | 10.58 | 10.45 | not read | not read |
| GA, Lim et al. [30] (2013) | 10.63 | 10.51 | 30.66 | 29.91 |
| GA, Valls et al. [40] (2008) | not read | not read | 31.24 | 30.95 |

The paper also states that optimal solutions for the instances of j60, j90 and j120 are unknown, and that for j60 the heuristic solutions have not changed since 2008. The paper has no j30 table. Not read: the 2025 two-phase genetic algorithm paper (arXiv 2506.21915, unreadable PDF) and the PSPLIB solutions page (HTTP 404).

## 2. Measured here (seed 12, fixed evaluation count, every plan replay-checked through plain `airl()`)

Command: `cd app && node scripts/bench-apd.mjs <j30|j60|j120> <iterations>` (writes nothing). Node 22.23.5.

| Set | Instances | Iterations | APD over CPM bound | Mean over PSPLIB best-known | At best-known | Replay failures |
|---|---|---|---|---|---|---|
| j30 | 480 | 1,500 | 13.77 % (stored `bench/engines-summary.json`: 13.75 %) | +0.27 % over optimum (stored +0.26 %) | 436 of 480 (stored run) | 0 |
| j60 | 480 | 50,000 | 10.87 % | +0.33 % | not counted in this run | 0 |
| j120 | 600 | 50,000 | 31.54 % | +1.62 % | not counted in this run | 0 |

Stored at 1,500 iterations (`app/bench/engines-summary.json`, owner dataset): j60 11.30 % over the bound and +0.60 % over best-known (478 instances); j120 33.28 % and +2.65 % (598 instances).

## 3. Reading

| Set | Solvarium at 50,000 | Best published row at 50,000 | Gap | Weakest quoted row |
|---|---|---|---|---|
| j60 | 10.87 | 10.48 | +0.39 points | 10.63 (Solvarium +0.24 above it) |
| j120 | 31.54 | 30.42 | +1.12 points | 31.24 (Solvarium +0.30 above it) |

- On j60 Solvarium is slightly above every quoted row; on j120 it is above all of them, including a 2008 algorithm. At the same budget it is not state of the art on either set.
- The figures are consistent: a 0.39 point gap in the bound-relative deviation matches the 0.33 % over best-known on j60 (the bound is below the makespan, so the two measures differ by a scale factor).
- Claim-ladder rung for each row today (docs/decisions/0014): j30 within 0.3 % of optimum; j60 within 0.33 % of best-known; j120 within 1.62 % of best-known. None is "at best-known", and none may be described as state of the art.
- The published rows improve by about one point on j120 between λ=50,000 and λ=500,000 (30.42 to 29.37), so more budget alone moves the number; whether ours does is not measured.

## 4. What was not verified

- That one optimizer iteration equals one generated schedule (j60 runs in about 3 s per instance at 50,000 iterations, which suggests a fast kernel but is not a count). Comparison with λ is therefore approximate. CASE-002 should count real schedules in the Rust runner.
- The paper's definition of λ; the PSPLIB j60 and j120 best-known values in `docs/references/psplib-bounds.json` (their source and date are not recorded in the file; the repo's own note says j30 are proven optima and j60 / j120 are heuristic upper bounds from the PSPLIB heuristic lists).
- Variance: one seed (12). Hardware and run time are not compared with the paper.
- The numbers in section 1 come from one paper's tables through a model-assisted read; they should be spot-checked against the PDF before being quoted externally.
- j90 and the 500,000-iteration budget were not run. The tiny difference from the stored j30 figures (13.77 vs 13.75, +0.27 vs +0.26) is unexplained.
- How the best-known values were obtained: for j30 the repo says exact methods (proven optima). For j60 and j120 the paper says optima are unknown and the bounds are heuristic. I found no source saying a commercial solver such as Gurobi produced them. Exact methods using constraint programming with clause learning (Schutt, Feydy, Stuckey and Wallace, J. Scheduling 2013, https://doi.org/10.1007/s10951-012-0285-x) are documented for the related RCPSP/max problem, not for these sets.

## 5. What would close the gap (to be specified and measured under CASE-006)

Forward-backward improvement and a stronger population search, a larger budget, several seeds, and a schedule counter. Each is judged on the same gate: same data, seed list, evaluation count, replay check; a change that does not lower the j60 or j120 APD is reported as such.
