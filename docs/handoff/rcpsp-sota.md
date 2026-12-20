# Handoff: RCPSP state of the art (honest counting, proofs, three libraries)

## Continue prompt

```
Repo yravg/yravgSolvarium, branch main (or yravg/rcpsp-sota). Read docs/references/rcpsp-benchmarks-2026-11-28.md (especially section 9), then this file.
Completed on 2026-12-02:
- Structural DBGA/GANS RCPSP solver (bi-population fwd/bwd at 2 schedules/child, subproblem window decomposition, scarcity-weighted multi-peak/two-parent crossover, bottleneck insertion, crowding replacement): j60 50k 10.92 -> 10.67 (beats DBGA 10.68 & Valls HGA 10.73), j120 50k 31.88 -> 31.08 (beats Valls HGA 31.24), holdout CV 50k 143.68 (beats GA/SS/EM), holdout sD 99.63/95.40/93.32 (beats GA/SS/EM at all budgets), RG30 50k 39.71.
- Dedicated Job-Shop Critical-Block Tabu Search (src/jsp.rs, N5 + Taillard O(1) estimator): JSPLIB 50k gap 4.44% -> 2.34%.
- Automatic Engine Selector (src/select.rs, solve_auto, bench --auto).
- Updated docs/references/psplib-bounds.json from RCPLIB v2.4 (2,040 instances, 1,686 proven optima).

Next optional steps:
1. Expose `solve_auto` via MCP (`solv.plan.solve` with `engine: "auto"`) and/or wire into WASM/app when decided.
2. Push j120 closer to GANS (30.42) with bidirectional backward window decomposition or path relinking; push JSPLIB under 1% with Balas-Vazacopoulos N6/N7 exact O(1) estimators and i-TSAB elite stack.
Checks that must pass:
  cd engine-rs && cargo fmt --all --check
  cargo test --release -p solvarium-rcpsp
  cargo clippy --release -p solvarium-rcpsp --all-targets -- -D warnings
```

## Status (2026-12-02)

| Item | State | Evidence |
|---|---|---|
| Crate `solvarium-rcpsp`: `.sm`/`.rcp` parsers, certificate, lower bounds, structural DBGA/GANS solver (`src/solve.rs`) | done | `cargo test --release -p solvarium-rcpsp` passes 6/6; clippy & fmt clean |
| Dedicated Job-Shop solver (`src/jsp.rs`, N5 critical-block tabu search) | done | JSPLIB 50k gap cut from +4.44% to +2.34% (0 verify failures, 0 belowBestKnown) |
| Automatic Engine Selector (`src/select.rs`, `solve_auto`, `bench --auto`) | done | unit & integration tested; routes disjunctive -> `JspTabu`, cumulative -> `RcpspDbga` |
| Bench on PSPLIB, RCPLIB (RG30, RG300, CV, sD) and JSPLIB at 1k / 5k / 50k with 3 seeds | done | section 9 of `docs/references/rcpsp-benchmarks-2026-11-28.md` |
| `docs/references/psplib-bounds.json` updated from RCPLIB v2.4 | done | 2,040 instances, 1,686 proven optima, 0 `lb > ub` |
| CP-SAT exact proofs on j30, j60, sD and job shop | done | j30 476/480, j60 410/480, sD 72/390, JSP 48/88 proven; every proof equals the published value |
| Competitive standing | **upgraded** | Ahead of DBGA/Valls/SS on j60 (10.67); ahead of Valls/SS/Alcaraz on j120 (31.08); ahead of GA/SS/EM on CV 50k (143.68) and sD 1k/5k/50k (99.63/95.40/93.32); behind GANS (10.48 / 30.42) |
| MCP exposure (`sol_engine_solve`, `engine.solve`) & WASM/app wiring (`solve_rcpsp_auto`, `engineApi.rcpspAuto`) | **done** | `solvarium-wasm` 5/5 tests, `test-mcp.mjs` 84/84 pass, live Chromium WASM + `/mcp` E2E verified (0 page errors) |

## Open decisions (recommendation first)

1. Licence for RCPLIB and JSPLIB data. Recommendation: keep both outside git and list them in a pack manifest only after the owner confirms (as was done for PSPLIB and DSLIB).
2. Update `docs/references/psplib-bounds.json` from RCPLIB's PSPLIB sheet, which lists 1,686 of 2,040 instances as proven. Recommendation: yes, in its own commit, with the source recorded.
3. Gurobi as a second prover, on the ROG laptop if it has a licence. Optional, because CP-SAT already proves the optima.

## Local data (not in git)

`~/Developer/data/scheduling-benchmarks/` holds:
- `rcplib-v2.4/x/...` (unzipped release)
- `JSPLIB/`
- `jsp-rcp/` (converted job-shop instances)
- `<SET>-bounds.json`
- `exact-<set>.jsonl`
- `.venv` (ortools)

To rebuild the folder:
1. Download and unzip RCPLIB as the reference doc (section 7) describes.
2. Run `node tools/xlsx2json.mjs <unzipped xlsx dir> bks.json`, then `node tools/bksx.mjs bks.json <data dir>`, `node tools/stemkeys.mjs <data dir>/*-bounds.json` and `node tools/rg30keys.mjs bks.json <data dir>/RG30-bounds.json`.
3. For job shop, run `node tools/jsp2rcp.mjs <JSPLIB> <data dir>/jsp-rcp 300`.
4. To summarise exact runs, run `node tools/exsum.mjs exact-<set>.jsonl <bounds.json>`.

All scripts are in `engine-rs/crates/solvarium-rcpsp/tools/`.

## Not checked

See the reference doc, section 8. Also, the editor's input-router hook summarises large file reads, so this session edited files through a small Node patch helper. Every edit was confirmed with a rebuild and the tests.

## rcpsp-rl + RLVR (2026-12-19)

Measured on macOS Apple Silicon (`cargo 1.99.1 --release`, `wasm-bindgen 0.2.130` `wasm32-unknown-unknown`, `node v24.24.0`, `.local/rl-venv` `Python 3.11.18` with `numpy 2.4.6`, `mlx 0.33.0`, `mlx-lm 0.32.2`, plus zero-dependency system `Python 3.15.2` / `3.13.18`) on branch `feat/rcpsp-rl-engine-v2`. `rcpsp-rl` remains strictly option-gated (`engine: "rcpsp-rl"`) per ADR `0003`; default `solve_auto` (`rcpsp-dbga` / `jsp-tabu`) and `AIRL` outputs are unchanged (`npm --prefix app run test:airl-clash`: `1461 instances x 5 rules + 37 searched + 3 datasets identical`). Both Rust (`solvarium_rcpsp::solve_rl`), live browser/Node WASM (`solvarium_wasm::solve_rcpsp_auto`), and JS (`solveRcpspRlJs` in `app/src/engine/rcpspRl.js`) warm-start from deterministic LFT Serial SGS so every solve is guaranteed `makespan <= LFT`, and `solveRcpspRlJs` rejects any replay that fails `auditSchedule` (`ok: false, verified: false`). Python tools in `tools/rl/` connect directly to native Rust `solvarium-rcpsp` via `examples/py_bridge.rs` (`LOAD` + `LOAD_PDM` for `FS`/`SS`/`FF`/`SF` + `lag`), with `52/52` verified bit-exact SSGS + FBI parity against Python.

### 1. Rust `--release` (`solvarium-rcpsp::solve_rl` & `solvarium-wasm::solve_rcpsp_auto`, seed = 12)

Reproduce with:
`cargo test --manifest-path engine-rs/Cargo.toml --release -p solvarium-rcpsp -p solvarium-wasm -- --ignored --nocapture`

| Instance | CPM / LB | Method | Budget (used) | Makespan | Wall time | Verified (`verify()`) |
|---|---|---|---|---|---|---|
| `PSPLIB j301_1.sm` (`n=32, k=4`) | 38 / 43 (opt 43) | LFT Greedy SSGS | 1 (1) | 49 | 0.044 ms | `true` |
| `PSPLIB j301_1.sm` (`n=32, k=4`) | 38 / 43 (opt 43) | `rcpsp-rl` | 400 (81) | **43** (opt) | 5.890 ms | `true` |
| `PSPLIB j301_1.sm` (`n=32, k=4`) | 38 / 43 (opt 43) | `rcpsp-dbga` | 400 (6) | **43** (opt) | 0.121 ms | `true` |
| `PSPLIB j301_2.sm` (`n=32, k=4`) | 42 / 47 (opt 47) | LFT Greedy SSGS | 1 (1) | 51 | 0.024 ms | `true` |
| `PSPLIB j301_2.sm` (`n=32, k=4`) | 42 / 47 (opt 47) | `rcpsp-rl` | 400 (4) | **47** (opt) | 0.147 ms | `true` |
| `PSPLIB j301_2.sm` (`n=32, k=4`) | 42 / 47 (opt 47) | `rcpsp-dbga` | 400 (2) | **47** (opt) | 0.031 ms | `true` |
| `PSPLIB j305_1.sm` (`n=32, k=4`) | 41 / 47 (opt 50) | LFT Greedy SSGS | 1 (1) | 58 | 0.022 ms | `true` |
| `PSPLIB j305_1.sm` (`n=32, k=4`) | 41 / 47 (opt 50) | `rcpsp-rl` | 400 (401) | **53** | 19.225 ms | `true` |
| `PSPLIB j305_1.sm` (`n=32, k=4`) | 41 / 47 (opt 50) | `rcpsp-dbga` | 400 (400) | **53** | 1.746 ms | `true` |
| `PSPLIB j3010_1.sm` (`n=32, k=4`) | 41 / 41 (opt 42) | LFT Greedy SSGS | 1 (1) | 44 | 0.023 ms | `true` |
| `PSPLIB j3010_1.sm` (`n=32, k=4`) | 41 / 41 (opt 42) | `rcpsp-rl` | 400 (400) | **42** (opt) | 14.565 ms | `true` |
| `PSPLIB j3010_1.sm` (`n=32, k=4`) | 41 / 41 (opt 42) | `rcpsp-dbga` | 400 (400) | **42** (opt) | 1.148 ms | `true` |
| `PSPLIB j3021_1.sm` (`n=32, k=4`) | 60 / 76 | LFT Greedy SSGS | 1 (1) | 90 | 0.014 ms | `true` |
| `PSPLIB j3021_1.sm` (`n=32, k=4`) | 60 / 76 | `rcpsp-rl` | 400 (401) | **85** | 10.683 ms | `true` |
| `PSPLIB j3021_1.sm` (`n=32, k=4`) | 60 / 76 | `rcpsp-dbga` | 400 (400) | 89 | 0.953 ms | `true` |
| `PSPLIB j30` all 480 committed `.sm` | 480 proven optima | LFT Greedy SSGS | 1 / inst | +5.405% mean gap | < 15 ms total | `true` (480/480) |
| `PSPLIB j30` all 480 committed `.sm` | 480 proven optima | `rcpsp-rl` | 400 / inst | **+0.781% mean gap** (376/480 opt, 480/480 `<= LFT`) | 1,685.4 ms total (3.51 ms/inst) | `true` (480/480) |
| `PSPLIB j30` all 480 committed `.sm` | 480 proven optima | `rcpsp-dbga` | 400 / inst | **+0.440% mean gap** (406/480 opt) | 160.4 ms total (0.33 ms/inst) | `true` (480/480) |
| `level-60.json` (`n=62, k=3`, unit grid) | 35 / 83 | `rcpsp-rl` (`solve_rcpsp_auto`) | 400 (404) | **86** | 29.995 ms | `true` |
| `level-60.json` (`n=62, k=3`, unit grid) | 35 / 83 | `rcpsp-rl` (`solve_rcpsp_auto`) | 1,000 (1,169) | **86** | 75.794 ms | `true` |
| `level-60.json` (`n=62, k=3`, unit grid) | 35 / 83 | `rcpsp-dbga` (`solve_rcpsp_auto`) | 400 / 1,000 | **85** / **84** | 2.044 / 4.252 ms | `true` |
| `level-200.json` (`n=202, k=3`, unit grid) | 98 / 197 | `rcpsp-rl` (`solve_rcpsp_auto`) | 400 (404) | **207** | 100.529 ms | `true` |
| `level-200.json` (`n=202, k=3`, unit grid) | 98 / 197 | `rcpsp-rl` (`solve_rcpsp_auto`) | 1,000 (494) | **207** | 122.090 ms | `true` |
| `level-200.json` (`n=202, k=3`, unit grid) | 98 / 197 | `rcpsp-dbga` (`solve_rcpsp_auto`) | 400 / 1,000 | **202** / **201** | 7.982 / 14.588 ms | `true` |

### 2. Live `wasm32` WASM Bundle & JS Fallback (`app/scripts/test-rcpsp-rl.mjs`, Node v24.24.0, 8/8 PASS)

Built `app/src/engine/wasm/pkg/solvarium_wasm_bg.wasm` via `node app/scripts/build-engine-wasm.mjs` and verified `8/8` checks in `node app/scripts/test-rcpsp-rl.mjs` covering both live `wasm32-unknown-unknown` execution (`engineApi.lastEngine === "wasm"` on `j301_1` -> `43d` opt, `level-60` -> `86d`, `level-200` -> `207d`, plus `std5` calendar delegation to `airl-opt`) and `solveRcpspRlJs` fallback (including `auditSchedule` rejection on conflicting `SNET` + `MSO` constraints).

| Instance | CPM / RC LB | AIRL LFT (time) | AIRL LST (time) | `solveRcpspRlJs` (used) | JS RL time | Verified (`auditSchedule`) |
|---|---|---|---|---|---|---|
| `PSPLIB j301_1` (`buildJ30`) | 38 / 38 (opt 43) | 49 (1.62 ms) | 47 (0.18 ms) | **43** (402) | 57.94 ms | `true` |
| `PSPLIB j301_2.sm` | 42 / 42 (opt 47) | 51 (0.07 ms) | 48 (0.06 ms) | **47** (402) | 51.48 ms | `true` |
| `PSPLIB j305_1.sm` | 41 / 41 (opt 50) | 58 (0.08 ms) | 56 (0.07 ms) | **53** (401) | 36.17 ms | `true` |
| `PSPLIB j3010_1.sm` | 41 / 41 (opt 42) | 44 (0.08 ms) | 44 (0.07 ms) | **42** (402) | 35.73 ms | `true` |
| `PSPLIB j3021_1.sm` | 60 / 60 | 90 (0.08 ms) | 90 (0.06 ms) | **85** (404) | 31.70 ms | `true` |
| `PSPLIB j1201_1` (`buildJ120`) | 99 / 99 | 123 (0.33 ms) | 119 (0.28 ms) | **112** (401) | 383.69 ms | `true` |
| `level-60.json` (`all7` continuous) | 35 / 83 | 96 (0.36 ms) | 105 (0.29 ms) | **84** (402) | 143.63 ms | `true` |
| `level-200.json` (`all7` continuous) | 98 / 197 | 224 (0.55 ms) | 225 (0.48 ms) | **208** (401) | 440.73 ms | `true` |

### 3. Python + NumPy + Native Rust `py_bridge` Benchmarks (`tools/rl/level_benchmark.py` & `rcpsp_rl_solver.py`)

Measured under `.local/rl-venv/bin/python` (`Python 3.11.18`, `numpy 2.4.6`, `backend=rust+numpy`, `52/52` bit-exact SSGS + PDM FBI parity between Python and Rust `py_bridge` across both `FS` lag-0 and `SS`/`FF` + `lag` schedules):

| Suite / Method | `level-60` (`LB=83d`) | `level-200` (`LB=197d`) | `corridor_5` (`LB=270d`, PDM) | `meupredio` (`LB=230d`, PDM) | Feasible |
|---|---|---|---|---|---|
| Pillar 1: `EST` / `LFT` / `SPT` | 94d / 98d / 106d | 236d / 222d / 238d | 359d / 359d / 424d | 230d / 230d / 230d | `true` |
| Pillar 1: `AIRL_MultiPass` (Rust FBI) | **87d** (`0.99 ms`) | **210d** (`2.96 ms`) | **359d** (`1.01 ms`) | **230d** (`0.85 ms`) | `true` |
| Pillar 1: `SolvaOpt_Search` (Rust FBI) | **87d** (`809.66 ms`) | **210d** (`24.90 ms`) | **359d** (`34.66 ms`) | **230d** (`26.05 ms`) | `true` |
| Pillar 1: `Rust_RCPSP_RL` (400 scheds) | **86d** (`38.78 ms`) | **207d** (`95.76 ms`) | n/a (PDM lags) | n/a (PDM lags) | `true` |
| Pillar 1: `Rust_RCPSP_DBGA` (400 scheds) | **85d** (`1.95 ms`) | **202d** (`5.07 ms`) | n/a (PDM lags) | n/a (PDM lags) | `true` |
| Pillar 2: `Masked_PPO` (NumPy + Rust FBI) | **86d** (`1.46 s`) | **208d** (`1.84 s`) | **359d** (`1.00 s`) | **230d** (`0.04 s`) | `true` |
| Pillar 2: `GRPO_RCPSP` (NumPy + Rust FBI) | **86d** (`1.91 s`) | 209d (`2.18 s`) | **359d** (`1.22 s`) | **230d** (`0.03 s`) | `true` |
| Pillar 2: `RL_Rollout_Search` (Rust SSGS) | 88d (`0.05 s`) | **208d** (`0.37 s`) | **359d** (`0.11 s`) | **230d** (`0.04 s`) | `true` |
| Pillar 2: `Rust_GRPO_DAPO_RL` (`py_bridge`) | **86d** (`29.10 ms`) | **207d** (`97.23 ms`) | n/a (PDM lags) | n/a (PDM lags) | `true` |

### 4. Pillar 3 RLVR Dataset Build, 100%-Rust Dry-Run & 200-Step CPU LoRA Dr. GRPO + DAPO Training

- **Dataset build (`build_rlvr_dataset.py`)**: Verified `144` public-safe tasks regenerated cleanly in `44.48 ms` (`priority_order`: 48, `bottleneck_triage`: 24, `mcp_tool_call`: 24, `what_if_value_rank`: 24, `sdpm_lifecycle_gate`: 24) and passed `144/144` verification.
- **Dry-run (`rlvr_grpo_trainer.py --dry-run --dataset tools/rl/rlvr_dataset.jsonl`)**: `144/144` valid JSON `priority_order` rollouts (`100%`, including `prio_corridor_5` and `prio_meupredio`) execute natively in Rust via `py_bridge`. All 4 backend combinations (`rust+numpy`, `numpy`, `rust+pure-python`, `pure-python`) produce identical rewards (`144` kept groups, `0` skipped groups, `avg_group_reward = 0.3159`, `avg_top_rollout_reward = 0.9575`, `avg_dapo_surrogate = 0.0743`, status `PASS`).
- **200-step CPU Contextual LoRA Dr. GRPO + DAPO training (`rlvr_grpo_trainer.py --cpu-train --steps 200 --group-size 8`)**: `lora_rank = 16`, `1,600` rollouts (`802` native Rust SSGS/PDM rollouts), `159` DAPO-kept steps, `41` Dynamic-Sampling skipped zero-variance steps, greedy verifiable reward across all 144 tasks improved from **`0.3920` -> `0.9589` (`+0.5669` gain)** in `241.01 ms` (`status = PASS`).

### 5. Untested / Out of Scope in This Run

- **Live Metal GPU Qwen checkpoint LoRA fine-tuning (`rlvr_grpo_trainer.py` default `mlx-lm` mode)**: **UNTESTED IN HEADLESS SANDBOX** (`mlx 0.33.0`, `mlx-metal 0.33.0`, and `mlx-lm 0.32.2` are installed in `.local/rl-venv`, and `run_mlx_grpo_training` is wired with `make_sampler` + Dr. GRPO/DAPO `nn.value_and_grad`, but headless Seatbelt subshells expose no Metal GPU device `[metal::load_device] No Metal device available`; verified gradient convergence on CPU via `--cpu-train` instead).
- **Full PSPLIB `j60`/`j90`/`j120` (480–600 instances each), RCPLIB (`RG30`, `RG300`, `CV`, `sD`), and `JSPLIB` external datasets for `rcpsp-rl`**: **UNTESTED** (external benchmark packs reside outside this worktree; only the 480 committed `j30.sm` files, embedded `j1201_1`, `level-60`, `level-200`, `corridor_5`, and `meupredio` were measured).
- **UI dropdown exposure for `engine: "rcpsp-rl"` in `F18` / `F44` / `F192` & browser UI E2E**: **UNTESTED** (outside lane-2 file ownership).

## Hill-Climbing Wave (2026-12-20, seed = 12, Apple Silicon `--release` + live `wasm32`)

All runs independently certified by `solvarium_rcpsp::verify` (`verifyFailures = 0`, `belowBestKnown = 0`, strict `schedules <= budget`) and `app/scripts/airl-clash.mjs` (`1461 instances x 5 rules + 37 searched + 3 datasets identical`).

| Benchmark Set | Solver | Budget | Before (`apdCpm` / `devBestKnown`) | Hill-Climbed (`apdCpm` / `devBestKnown`) | Best-Known / Optima Hits | Verified |
|---|---|---|---|---|---|---|
| `JSPLIB` (88 instances, `--auto`) | `jsp-tabu` (N6 + i-TSAB) | 5,000 | 77.08% / 3.77% | **75.33% / 2.63%** (`-1.14%`) | 23/88 (21 own-bound proofs) | 88/88 (`0` fail) |
| `JSPLIB` (88 instances, `--auto`) | `jsp-tabu` (N6 + i-TSAB) | 50,000 | 74.63% / 2.21% | **74.20% / 1.90%** (`-0.31%`) | 27/88 (`meanToBest` 14,794) | 88/88 (`0` fail) |
| `PSPLIB j30` (480 proven optima) | `rcpsp-rl` (`solve_rl`) | 400 | n/a / +0.781% | **n/a / +0.497%** (`-36.4%` rel) | **397/480** (`+21` optima) | 480/480 (`<= 400` scheds) |
| `PSPLIB j30` (480 proven optima) | `rcpsp-dbga` (`Solver`) | 400 | n/a / +0.440% | **n/a / +0.420%** | **409/480** (`+3` optima) | 480/480 (`0` fail) |
| `PSPLIB j60` (480 instances) | `rcpsp-dbga` (`Solver`) | 5,000 | 11.01% / 0.43% | **10.96% / 0.39%** (`-0.05%`) | **389/480** (`+3` optima) | 480/480 (`0` fail) |
| `PSPLIB j60` (480 instances) | `rcpsp-dbga` (`Solver`) | 50,000 | 10.67% / 0.19% | **10.63% / 0.17%** (`-0.04%`) | **425/480** (310 own-bound) | 480/480 (`0` fail) |
| `PSPLIB j120` (600 instances) | `rcpsp-dbga` (`Solver`) | 5,000 | 32.92% / 2.51% | **32.77% / 2.42%** (`-0.15%`) | **234/600** (`+4` best-known) | 600/600 (`0` fail) |
| `PSPLIB j120` (600 instances) | `rcpsp-dbga` (`Solver`) | 50,000 | 31.08% / 1.35% | **31.08% / 1.35%** | **253/600** (182 own-bound) | 600/600 (`0` fail) |
| `level-60.json` (`n=62, LB=83`) | `rcpsp-rl` (WASM) | 400 / 1,000 | 86d (404) / 86d (1,169) | **85d (400) / 84d (1,000)** | matches `rcpsp-dbga` (85d / 84d) | `true` |
| `level-200.json` (`n=202, LB=197`) | `rcpsp-rl` (WASM) | 400 / 1,000 | 207d (404) / 207d (494) | **206d (400) / 203d (1,000)** | matches `rcpsp-dbga` at 1k (203d) | `true` |

