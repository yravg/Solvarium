# Solvarium Reinforcement Learning Toolkit (`tools/rl`)

Public-safe Reinforcement Learning suite for Solvarium schedules, What-If value optimization, and local LLM agent training (Apple Silicon MLX). Zero client data or private fixture paths are embedded; all tasks are self-contained or derived from clean-room public benchmarks.

## Architecture & Option-Gated Rust/JS Parity (ADR `0003` & `0004`)

1. **Rust / WASM Option-Gated RL RCPSP Solver (`engine: "rcpsp-rl"`)**
   - `engine-rs/crates/solvarium-rcpsp/src/rl.rs` (`pub fn solve_rl`): Group-Relative Policy Optimization (GRPO) with DAPO asymmetric Clip-Higher (`[0.80, 1.28]`), Dynamic Sampling, 14-feature action-masked Serial SGS policy, 1-step rollout lookahead, Forward-Backward Improvement (FBI), and independent `verify()` certificate.
   - `engine-rs/crates/solvarium-wasm/src/lib.rs` (`solve_rcpsp_auto` with `"engine": "rcpsp-rl"`): Exposes option-gated WASM execution without altering default `solve_auto` or `AIRL` outputs.
   - `app/src/engine/rcpspRl.js` (`solveRcpspRlJs`) + `app/src/engine/engineApi.js`: Deterministic `mulberry32`-seeded JS oracle fallback when WASM is loading or `?engine=js` is active (reaches proven optimal `43d` on `PSPLIB j301_1` and `84d` vs `83d` RC lower bound on `level-60`).

2. **Python RL Environment & Benchmarks (`tools/rl/`)**
   - `solvarium_rcpsp_env.py`: CPM, Serial SGS, FBI, feasibility verifier, and 14-D dynamic state-action features.
   - `level_benchmark.py`: Resource leveling benchmark across priority heuristics, multi-pass `AIRL`, and `SolvaOpt`.
   - `rcpsp_rl_solver.py`: Action-masked PPO (GAE) + GRPO-RCPSP + 1-step rollout + FBI benchmark runner.

3. **144-Task Deterministic RLVR / Dr. GRPO + DAPO Suite**
   - `build_rlvr_dataset.py` -> `rlvr_dataset.jsonl` (**144 self-contained tasks** across 5 families):
     - `priority_order` (48 tasks): Composite SSGS priority weight synthesis on 4 clean-room schedules + 44 synthetic multi-resource DAGs, graded live by SSGS + precedence/capacity verifier.
     - `bottleneck_triage` (24 tasks): Scarcity-ratio bottleneck identification and `airl` / `rcpsp` / `rcpsp-rl` routing.
     - `mcp_tool_call` (24 tasks): `solv.*` MCP / `solvarium-changes/1` proposal synthesis enforcing ADR `0003` (option-gated) and ADR `0004` (`dry_run: true`, propose-only).
     - `what_if_value_rank` (24 tasks): Multi-branch What-If ranking under the **One Project Value Function** $V(\pi)$.
     - `sdpm_lifecycle_gate` (24 tasks): 6-phase SDPM Fever-Chart buffer consumption and stage-gate verdicts.
   - `reward_grader.py`: Zero-LLM-judge deterministic reward verifier across all 5 families.
   - `rlvr_grpo_trainer.py`: Dr. GRPO + DAPO Clip-Higher (`[0.80, 1.28]`) + Dynamic Sampling trainer for `mlx-lm` LoRA on Apple Silicon.

## Quick Verification

```bash
cd tools/rl
python3 rlvr_grpo_trainer.py --dry-run --dataset rlvr_dataset.jsonl
```
