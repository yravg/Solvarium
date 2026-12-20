# Solvarium Reinforcement Learning Toolkit (`tools/rl`)

Public-safe Reinforcement Learning suite for Solvarium schedules, What-If value optimization, and local LLM agent training (Apple Silicon MLX + CPU LoRA fallback). Zero client data or private fixture paths are embedded; all tasks are self-contained or derived from clean-room public benchmarks.

## Architecture & Option-Gated Rust/WASM/JS/Python Parity (ADR `0003` & `0004`)

1. **Rust / WASM Option-Gated RL RCPSP Solver (`engine: "rcpsp-rl"`)**
   - `engine-rs/crates/solvarium-rcpsp/src/rl.rs` (`solve_rl`, `solve_lft_greedy`, `decode_priority_order`): Deterministic LFT Serial SGS warm baseline + Group-Relative Policy Optimization (GRPO) with DAPO asymmetric Clip-Higher (`[0.80, 1.28]`), Dynamic Sampling, 14-feature action-masked Serial SGS policy, 1-step rollout lookahead, Forward-Backward Improvement (FBI), and independent `verify()` certificate.
   - `engine-rs/crates/solvarium-wasm/src/lib.rs` (`solve_rcpsp_auto` with `"engine": "rcpsp-rl"`): Exposes option-gated WASM execution without altering default `solve_auto` or `AIRL` outputs (`app/scripts/test-rcpsp-rl.mjs` verifies `8/8` JS + live `wasm32-unknown-unknown` WASM checks).
   - `app/src/engine/rcpspRl.js` (`solveRcpspRlJs`) + `app/src/engine/engineApi.js`: Deterministic `mulberry32`-seeded JS oracle fallback when WASM is loading or `?engine=js` is active; rejects any replay failing `auditSchedule` (`ok: false, verified: false`).

2. **Native Python-to-Rust Bridge (`rust_rcpsp_bridge.py` ↔ `examples/py_bridge.rs`)**
   - `engine-rs/crates/solvarium-rcpsp/examples/py_bridge.rs` + `tools/rl/rust_rcpsp_bridge.py`: Persistent line-protocol stdio worker (`PING`, `LOAD`, `LOAD_PDM`, `DECODE`, `SOLVE_RL`, `SOLVE_DBGA`, `SOLVE_AUTO`) auto-built in `--release`.
   - Executes Serial SGS, 2-pass FBI, and precedence/capacity certificate verification natively in compiled Rust across **100% of schedules** — both pure `FS` lag-0 RCPSP networks (`LOAD`) and generalized PDM (`FS`/`SS`/`FF`/`SF` + signed `lag`) schedules such as `corridor_5` and `meupredio` (`LOAD_PDM`), with `52/52` verified bit-exact SSGS + FBI parity against Python. Falls back transparently to `numpy` or zero-dependency `pure-python` stdlib when `SOLVARIUM_DISABLE_RUST_BRIDGE=1` is set.

3. **Python RL Environment, Benchmarks & 144-Task RLVR Suite (`tools/rl/`)**
   - `level_benchmark.py` (Pillar 1): Compares unleveled CPM, `EST`/`LFT`/`SPT`/`MTS`/`GRPW`, `AIRL_MultiPass`, `SolvaOpt_Search`, `Rust_RCPSP_RL`, and `Rust_RCPSP_DBGA`.
   - `rcpsp_rl_solver.py` (Pillar 2): Action-masked PPO, GRPO-RCPSP + DAPO Clip-Higher, RL + 1-step Rollout Search (accelerated by native Rust SSGS/FBI), and native `Rust_GRPO_DAPO_RL`.
   - `build_rlvr_dataset.py` -> `rlvr_dataset.jsonl` (**144 self-contained tasks** across `priority_order` [48], `bottleneck_triage` [24], `mcp_tool_call` [24], `what_if_value_rank` [24], and `sdpm_lifecycle_gate` [24]).
   - `reward_grader.py` & `rlvr_grpo_trainer.py` (Pillar 3): Zero-LLM-judge deterministic reward verifier (`144/144` `priority_order` rollouts graded in native Rust) + Dr. GRPO + DAPO Clip-Higher (`[0.80, 1.28]`) + Dynamic Sampling trainer:
     - `--dry-run`: Zero-dependency stdlib + Rust verifier dry-run across all 144 tasks.
     - `--cpu-train`: Headless CPU contextual LoRA policy Dr. GRPO + DAPO trainer (`numpy` + Rust `py_bridge`).
     - Default mode: Full `mlx-lm` LoRA LLM training (`nn.value_and_grad` + `make_sampler`) on Apple Silicon Metal GPU.

## Running Verification & Benchmarks

Zero-dependency dry-run + JS/WASM + Rust gates (from repository root):

```bash
python3 tools/rl/rlvr_grpo_trainer.py --dry-run --dataset tools/rl/rlvr_dataset.jsonl
node app/scripts/test-rcpsp-rl.mjs
cargo test --manifest-path engine-rs/Cargo.toml -p solvarium-rcpsp -p solvarium-wasm
```

Full Python + NumPy + MLX + Native Rust suite (gitignored `.local/rl-venv`):

```bash
.local/rl-venv/bin/python tools/rl/level_benchmark.py app/bench/fixtures/level-60.json app/bench/fixtures/level-200.json
.local/rl-venv/bin/python tools/rl/rcpsp_rl_solver.py app/bench/fixtures/level-60.json app/bench/fixtures/level-200.json
.local/rl-venv/bin/python tools/rl/rlvr_grpo_trainer.py --dry-run --dataset tools/rl/rlvr_dataset.jsonl
.local/rl-venv/bin/python tools/rl/rlvr_grpo_trainer.py --cpu-train --steps 200 --group-size 8 --dataset tools/rl/rlvr_dataset.jsonl
```
