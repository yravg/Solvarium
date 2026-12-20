"""Pillar 2: SOTA Reinforcement Learning Policy Solver for Solvarium RCPSP.

Implements three SOTA RL methods over Serial SGS eligible-activity selection
in pure vectorized NumPy (runs out of the box on macOS M-series and Linux):
  1. Action-Masked PPO (2-layer MLP actor-critic, GAE, clipped surrogate, Adam)
  2. GRPO-RCPSP (Group Relative Policy Optimization with DAPO Clip-Higher:
     critic-free group-relative advantages over G trajectories + KL penalty)
  3. RL + Test-Time Rollout Search (uses trained GRPO policy for top-K
     1-step lookahead rollout + Forward-Backward Improvement [FBI])

Respects Solvarium Decision 0003: completely standalone and additive; never
modifies default AIRL/SolvaLevel reference outputs.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np

from solvarium_rcpsp_env import (
    RCPSPEnv,
    ScheduleInstance,
    active_backend,
    decode_ssgs,
    forward_backward_improvement,
    load_solvarium_schedule,
    solve_rcpsp_rust,
    verify_schedule,
)


def _softmax(x: np.ndarray) -> np.ndarray:
    z = x - np.max(x)
    e = np.exp(z)
    return e / np.sum(e)


class AdamOptimizer:
    def __init__(self, params: Dict[str, np.ndarray], lr: float = 3e-3, beta1: float = 0.9, beta2: float = 0.999, eps: float = 1e-8):
        self.lr = lr
        self.beta1 = beta1
        self.beta2 = beta2
        self.eps = eps
        self.t = 0
        self.m = {k: np.zeros_like(v) for k, v in params.items()}
        self.v = {k: np.zeros_like(v) for k, v in params.items()}

    def step(self, params: Dict[str, np.ndarray], grads: Dict[str, np.ndarray], clip_norm: float = 1.0) -> None:
        self.t += 1
        total_sq = sum(float(np.sum(g * g)) for g in grads.values())
        scale = min(1.0, clip_norm / (np.sqrt(total_sq) + 1e-8))
        for k, g in grads.items():
            g_c = g * scale
            self.m[k] = self.beta1 * self.m[k] + (1.0 - self.beta1) * g_c
            self.v[k] = self.beta2 * self.v[k] + (1.0 - self.beta2) * (g_c * g_c)
            m_hat = self.m[k] / (1.0 - self.beta1 ** self.t)
            v_hat = self.v[k] / (1.0 - self.beta2 ** self.t)
            params[k] += self.lr * m_hat / (np.sqrt(v_hat) + self.eps)  # gradient ascent


class ScoringPolicyNet:
    """2-layer MLP scoring each eligible activity: (K, D) -> logits (K,)."""

    def __init__(self, in_dim: int = 14, hidden_dim: int = 32, seed: int = 42):
        rng = np.random.default_rng(seed)
        self.params: Dict[str, np.ndarray] = {
            "W1": (rng.standard_normal((in_dim, hidden_dim)) * np.sqrt(2.0 / in_dim)).astype(np.float32),
            "b1": np.zeros(hidden_dim, dtype=np.float32),
            "W2": (rng.standard_normal((hidden_dim, 1)) * 0.1).astype(np.float32),
            "b2": np.zeros(1, dtype=np.float32),
            # Residual linear skip connection for fast priority-rule warm-start
            "W_skip": np.zeros((in_dim, 1), dtype=np.float32),
        }
        # Mild warm-start bias toward lower LFT & higher RPW (does not lock policy)
        self.params["W_skip"][3, 0] = -1.5  # LFT
        self.params["W_skip"][7, 0] = 1.0   # RPW
        self.params["W_skip"][10, 0] = -0.8 # earliest feasible start

    def clone_params(self) -> Dict[str, np.ndarray]:
        return {k: v.copy() for k, v in self.params.items()}

    def forward(self, feats: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
        h_pre = feats @ self.params["W1"] + self.params["b1"]
        h = np.tanh(h_pre)
        logits = (h @ self.params["W2"] + self.params["b2"] + feats @ self.params["W_skip"]).squeeze(-1)
        probs = _softmax(logits)
        return logits, probs, h

    def sample_action(self, feats: np.ndarray, rng: np.random.Generator, temperature: float = 1.0) -> Tuple[int, float, np.ndarray]:
        logits, _, _ = self.forward(feats)
        probs = _softmax(logits / max(1e-3, temperature))
        action = int(rng.choice(len(probs), p=probs))
        logp = float(np.log(probs[action] + 1e-12))
        return action, logp, probs

    def greedy_action(self, feats: np.ndarray) -> int:
        logits, _, _ = self.forward(feats)
        return int(np.argmax(logits))

    def log_prob_and_grad(self, feats: np.ndarray, action: int) -> Tuple[float, float, Dict[str, np.ndarray]]:
        """Returns (logp(action), entropy, d_logp_d_params)."""
        _, probs, h = self.forward(feats)
        logp = float(np.log(probs[action] + 1e-12))
        entropy = float(-np.sum(probs * np.log(probs + 1e-12)))

        # d(logp)/d(logits) = one_hot(action) - probs
        d_logits = -probs.copy()
        d_logits[action] += 1.0  # shape (K,)
        d_logits_col = d_logits[:, None]

        dW2 = h.T @ d_logits_col
        db2 = np.sum(d_logits_col, axis=0)
        dW_skip = feats.T @ d_logits_col

        dh = d_logits_col @ self.params["W2"].T
        dh_pre = dh * (1.0 - h * h)
        dW1 = feats.T @ dh_pre
        db1 = np.sum(dh_pre, axis=0)

        grads = {"W1": dW1, "b1": db1, "W2": dW2, "b2": db2, "W_skip": dW_skip}
        return logp, entropy, grads


class ValueNet:
    """2-layer MLP critic V(s) over mean-pooled eligible features."""

    def __init__(self, in_dim: int = 14, hidden_dim: int = 32, seed: int = 123):
        rng = np.random.default_rng(seed)
        self.params: Dict[str, np.ndarray] = {
            "W1": (rng.standard_normal((in_dim, hidden_dim)) * np.sqrt(2.0 / in_dim)).astype(np.float32),
            "b1": np.zeros(hidden_dim, dtype=np.float32),
            "W2": (rng.standard_normal((hidden_dim, 1)) * 0.1).astype(np.float32),
            "b2": np.zeros(1, dtype=np.float32),
        }

    def forward(self, feats: np.ndarray) -> Tuple[float, np.ndarray, np.ndarray]:
        x = feats.mean(axis=0, keepdims=True)  # (1, D)
        h = np.tanh(x @ self.params["W1"] + self.params["b1"])
        v = float((h @ self.params["W2"] + self.params["b2"])[0, 0])
        return v, h, x

    def mse_grad(self, feats: np.ndarray, target: float) -> Dict[str, np.ndarray]:
        """Gradient of -0.5 * (target - V(s))^2 for ascent optimizer."""
        v, h, x = self.forward(feats)
        err = target - v  # d(-0.5*(t-v)^2)/dv = (t - v)
        dW2 = h.T * err
        db2 = np.array([err], dtype=np.float32)
        dh = (self.params["W2"].T) * err
        dh_pre = dh * (1.0 - h * h)
        dW1 = x.T @ dh_pre
        db1 = dh_pre.squeeze(0)
        return {"W1": dW1, "b1": db1, "W2": dW2, "b2": db2}


def _rollout_episode(
    env: RCPSPEnv,
    policy: ScoringPolicyNet,
    rng: np.random.Generator,
    temperature: float = 1.0,
    greedy: bool = False,
) -> dict:
    eligible, feats = env.reset()
    traj_feats: List[np.ndarray] = []
    traj_actions: List[int] = []
    traj_logps: List[float] = []
    traj_rewards: List[float] = []

    done = False
    info: dict = {}
    while not done:
        if len(eligible) == 1:
            a = 0
            logp = 0.0
        elif greedy:
            a = policy.greedy_action(feats)
            logp = 0.0
        else:
            a, logp, _ = policy.sample_action(feats, rng, temperature=temperature)
        traj_feats.append(feats)
        traj_actions.append(a)
        traj_logps.append(logp)
        (eligible, feats), r, done, info = env.step(a, eligible)
        traj_rewards.append(r)

    return {
        "feats": traj_feats,
        "actions": traj_actions,
        "logps": traj_logps,
        "rewards": traj_rewards,
        "raw_makespan": info["raw_makespan"],
        "fbi_makespan": info["fbi_makespan"],
        "fbi_starts": info["fbi_starts"],
        "fbi_finishes": info["fbi_finishes"],
    }


def train_masked_ppo(
    inst: ScheduleInstance,
    baseline_ms: int,
    n_updates: int = 28,
    episodes_per_update: int = 6,
    ppo_epochs: int = 2,
    lr: float = 4e-3,
    seed: int = 42,
) -> dict:
    """Train Action-Masked PPO on a Solvarium ScheduleInstance."""
    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)
    env = RCPSPEnv(inst, baseline_makespan=baseline_ms)
    policy = ScoringPolicyNet(RCPSPEnv.FEAT_DIM, hidden_dim=32, seed=seed)
    critic = ValueNet(RCPSPEnv.FEAT_DIM, hidden_dim=32, seed=seed + 1)
    opt_pi = AdamOptimizer(policy.params, lr=lr)
    opt_v = AdamOptimizer(critic.params, lr=lr * 1.5)

    best_ms = 10**9
    best_s = best_f = None
    history: List[dict] = []
    clip_eps = 0.20
    gamma, lam = 0.99, 0.95

    for upd in range(n_updates):
        temp = max(0.35, 1.15 - 0.80 * (upd / max(1, n_updates - 1)))
        batch_trajs = []
        ep_raw_ms = []
        ep_fbi_ms = []

        for _ in range(episodes_per_update):
            tr = _rollout_episode(env, policy, rng, temperature=temp, greedy=False)
            batch_trajs.append(tr)
            ep_raw_ms.append(tr["raw_makespan"])
            ep_fbi_ms.append(tr["fbi_makespan"])
            if tr["fbi_makespan"] < best_ms:
                best_ms = tr["fbi_makespan"]
                best_s = tr["fbi_starts"].copy()
                best_f = tr["fbi_finishes"].copy()

        # Compute GAE advantages and returns
        all_adv = []
        for tr in batch_trajs:
            T = len(tr["rewards"])
            vals = [critic.forward(f)[0] for f in tr["feats"]]
            adv = np.zeros(T, dtype=np.float32)
            gae = 0.0
            for t in reversed(range(T)):
                next_v = vals[t + 1] if t + 1 < T else 0.0
                delta = tr["rewards"][t] + gamma * next_v - vals[t]
                gae = delta + gamma * lam * gae
                adv[t] = gae
            tr["returns"] = adv + np.array(vals, dtype=np.float32)
            tr["adv"] = adv
            all_adv.append(adv)

        flat_adv = np.concatenate(all_adv)
        adv_mean = float(flat_adv.mean())
        adv_std = float(flat_adv.std()) + 1e-8

        # PPO clipped updates
        for _ in range(ppo_epochs):
            pi_grads = {k: np.zeros_like(v) for k, v in policy.params.items()}
            v_grads = {k: np.zeros_like(v) for k, v in critic.params.items()}
            n_steps = 0
            for tr in batch_trajs:
                norm_adv = (tr["adv"] - adv_mean) / adv_std
                for f, a, old_lp, adv_t, ret_t in zip(
                    tr["feats"], tr["actions"], tr["logps"], norm_adv, tr["returns"]
                ):
                    if f.shape[0] <= 1:
                        continue
                    new_lp, _ent, g_lp = policy.log_prob_and_grad(f, a)
                    ratio = float(np.exp(np.clip(new_lp - old_lp, -5.0, 5.0)))
                    # Clipped surrogate gradient gate
                    if (adv_t >= 0 and ratio <= 1.0 + clip_eps) or (adv_t < 0 and ratio >= 1.0 - clip_eps):
                        w = ratio * float(adv_t)
                        for k in pi_grads:
                            pi_grads[k] += w * g_lp[k]
                    vg = critic.mse_grad(f, float(ret_t))
                    for k in v_grads:
                        v_grads[k] += vg[k]
                    n_steps += 1
            if n_steps > 0:
                for k in pi_grads:
                    pi_grads[k] /= n_steps
                for k in v_grads:
                    v_grads[k] /= n_steps
                opt_pi.step(policy.params, pi_grads)
                opt_v.step(critic.params, v_grads)

        # Evaluate greedy policy periodically
        g_tr = _rollout_episode(env, policy, rng, greedy=True)
        if g_tr["fbi_makespan"] < best_ms:
            best_ms = g_tr["fbi_makespan"]
            best_s = g_tr["fbi_starts"].copy()
            best_f = g_tr["fbi_finishes"].copy()

        history.append(
            {
                "update": upd + 1,
                "episodes": (upd + 1) * episodes_per_update,
                "mean_fbi_ms": round(float(np.mean(ep_fbi_ms)), 2),
                "greedy_fbi_ms": int(g_tr["fbi_makespan"]),
                "best_ms": int(best_ms),
            }
        )
        if best_ms <= inst.rc_lb:
            break

    elapsed_s = time.perf_counter() - t0
    ver = verify_schedule(inst, best_s, best_f)
    return {
        "method": "Masked_PPO",
        "best_makespan": int(best_ms),
        "time_s": round(elapsed_s, 2),
        "feasible": ver["feasible"],
        "peak_util_ratio": ver["peak_util_ratio"],
        "history": history,
        "policy": policy,
    }


def train_grpo_rcpsp(
    inst: ScheduleInstance,
    baseline_ms: int,
    n_updates: int = 28,
    group_size: int = 10,
    lr: float = 5e-3,
    clip_low: float = 0.20,
    clip_high: float = 0.28,  # DAPO Clip-Higher for combinatorial exploration
    kl_beta: float = 0.015,
    seed: int = 101,
) -> dict:
    """Train GRPO-RCPSP (Group Relative Policy Optimization + DAPO Clip-Higher).

    Critic-free: samples a group of G trajectories, computes group-relative
    advantages A_i = (R_i - mean(R)) / (std(R) + eps) using exact FBI makespan
    as the verifiable trajectory reward, skips zero-variance groups (DAPO
    Dynamic Sampling), and applies asymmetric Clip-Higher updates.
    """
    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)
    env = RCPSPEnv(inst, baseline_makespan=baseline_ms)
    policy = ScoringPolicyNet(RCPSPEnv.FEAT_DIM, hidden_dim=32, seed=seed)
    ref_params = policy.clone_params()
    ref_policy = ScoringPolicyNet(RCPSPEnv.FEAT_DIM, hidden_dim=32, seed=seed)
    ref_policy.params = ref_params
    opt = AdamOptimizer(policy.params, lr=lr)

    best_ms = 10**9
    best_s = best_f = None
    history: List[dict] = []

    for upd in range(n_updates):
        temp = max(0.35, 1.25 - 0.85 * (upd / max(1, n_updates - 1)))
        group = []
        rewards = []
        for _ in range(group_size):
            tr = _rollout_episode(env, policy, rng, temperature=temp, greedy=False)
            # Verifiable terminal reward: exact FBI makespan + mild raw makespan tie-breaker
            r_tot = -float(tr["fbi_makespan"]) - 0.10 * float(tr["raw_makespan"])
            group.append(tr)
            rewards.append(r_tot)
            if tr["fbi_makespan"] < best_ms:
                best_ms = tr["fbi_makespan"]
                best_s = tr["fbi_starts"].copy()
                best_f = tr["fbi_finishes"].copy()

        r_arr = np.array(rewards, dtype=np.float32)
        r_std = float(r_arr.std())
        if r_std > 1e-6:  # DAPO Dynamic Sampling: only update on informative groups
            advs = (r_arr - float(r_arr.mean())) / (r_std + 1e-8)
            grads = {k: np.zeros_like(v) for k, v in policy.params.items()}
            n_decisions = 0
            for tr, adv_i in zip(group, advs):
                for f, a, old_lp in zip(tr["feats"], tr["actions"], tr["logps"]):
                    if f.shape[0] <= 1:
                        continue
                    new_lp, _ent, g_lp = policy.log_prob_and_grad(f, a)
                    ref_lp, _, _ = ref_policy.log_prob_and_grad(f, a)
                    ratio = float(np.exp(np.clip(new_lp - old_lp, -5.0, 5.0)))
                    # DAPO asymmetric Clip-Higher
                    if (adv_i >= 0 and ratio <= 1.0 + clip_high) or (adv_i < 0 and ratio >= 1.0 - clip_low):
                        # KL penalty gradient approximation: -beta * (new_lp - ref_lp) * grad(new_lp)
                        coeff = ratio * float(adv_i) - kl_beta * (new_lp - ref_lp)
                        for k in grads:
                            grads[k] += coeff * g_lp[k]
                    n_decisions += 1
            if n_decisions > 0:
                for k in grads:
                    grads[k] /= n_decisions
                opt.step(policy.params, grads)

        g_tr = _rollout_episode(env, policy, rng, greedy=True)
        if g_tr["fbi_makespan"] < best_ms:
            best_ms = g_tr["fbi_makespan"]
            best_s = g_tr["fbi_starts"].copy()
            best_f = g_tr["fbi_finishes"].copy()

        history.append(
            {
                "update": upd + 1,
                "episodes": (upd + 1) * group_size,
                "mean_fbi_ms": round(float(np.mean([g["fbi_makespan"] for g in group])), 2),
                "greedy_fbi_ms": int(g_tr["fbi_makespan"]),
                "best_ms": int(best_ms),
            }
        )
        if best_ms <= inst.rc_lb:
            break

    elapsed_s = time.perf_counter() - t0
    ver = verify_schedule(inst, best_s, best_f)
    return {
        "method": "GRPO_RCPSP",
        "best_makespan": int(best_ms),
        "time_s": round(elapsed_s, 2),
        "feasible": ver["feasible"],
        "peak_util_ratio": ver["peak_util_ratio"],
        "history": history,
        "policy": policy,
    }


def run_rl_rollout_search(
    inst: ScheduleInstance,
    policy: ScoringPolicyNet,
    top_k: int = 4,
    n_diverse_starts: int = 3,
    seed: int = 7,
) -> dict:
    """Test-Time Compute: RL Policy + 1-Step Rollout Lookahead + FBI.

    At each decision point with multiple eligible activities, evaluates the
    top-K candidates proposed by the trained RL policy using a fast greedy
    priority completion + FBI check, selecting the candidate with the lowest
    completed makespan.
    """
    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)
    env = RCPSPEnv(inst)

    # Precompute static policy scores for ultra-fast rollout completion
    n = inst.n_act
    best_ms = 10**9
    best_s = best_f = None

    for restart in range(n_diverse_starts):
        eligible, feats = env.reset()
        prefix: List[int] = []
        done = False
        while not done:
            if len(eligible) == 1:
                chosen_idx = 0
            else:
                logits, _, _ = policy.forward(feats)
                if restart > 0:
                    logits = logits + rng.normal(0.0, 0.25 * restart, size=logits.shape)
                k = min(top_k, len(eligible))
                cand_indices = np.argsort(-logits)[:k]

                # Evaluate each candidate via fast SSGS completion ordered by policy logits + LFT
                best_cand = int(cand_indices[0])
                best_cand_ms = 10**9
                # Compute remaining priority score vector once per step
                base_scores = inst.lf.astype(np.float64) / max(1.0, float(inst.lf.max()))
                for ci in cand_indices:
                    u = int(eligible[ci])
                    # Build full priority order: already scheduled prefix + u + remaining by LFT/policy
                    rem_scores = base_scores.copy()
                    for pos, p_u in enumerate(prefix):
                        rem_scores[p_u] = -1e6 + pos
                    rem_scores[u] = -1e5
                    order = list(np.argsort(rem_scores, kind="mergesort"))
                    s_c, f_c, ms_c = decode_ssgs(inst, order)
                    if ms_c < best_cand_ms:
                        best_cand_ms = ms_c
                        best_cand = int(ci)
                chosen_idx = best_cand

            prefix.append(int(eligible[chosen_idx]))
            (eligible, feats), _, done, info = env.step(chosen_idx, eligible)

        if info["fbi_makespan"] < best_ms:
            best_ms = info["fbi_makespan"]
            best_s = info["fbi_starts"].copy()
            best_f = info["fbi_finishes"].copy()
        if best_ms <= inst.rc_lb:
            break

    elapsed_s = time.perf_counter() - t0
    ver = verify_schedule(inst, best_s, best_f)
    return {
        "method": "RL_Rollout_Search",
        "best_makespan": int(best_ms),
        "time_s": round(elapsed_s, 2),
        "feasible": ver["feasible"],
        "peak_util_ratio": ver["peak_util_ratio"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Solvarium Pillar 2 RL RCPSP Solver")
    parser.add_argument("schedules", nargs="+", help="Schedule JSON files to train/solve")
    parser.add_argument("--out", type=str, default="", help="Optional JSON path to write results")
    args = parser.parse_args()

    all_results = []
    for p in args.schedules:
        inst = load_solvarium_schedule(p)
        lft_order = list(np.argsort(inst.lf, kind="mergesort"))
        _, _, lft_ms = decode_ssgs(inst, lft_order)

        n_upd = 26 if inst.n_act <= 100 else 16
        ppo_eps = 6 if inst.n_act <= 100 else 4
        grpo_g = 10 if inst.n_act <= 100 else 6

        print(
            f"\n=== Training SOTA RL on {Path(p).name} "
            f"(backend={active_backend()}, N={inst.n_act}, R={inst.n_res}, RC_LB={inst.rc_lb}d, LFT={lft_ms}d) ==="
        )
        ppo = train_masked_ppo(inst, baseline_ms=lft_ms, n_updates=n_upd, episodes_per_update=ppo_eps)
        print(f"  Masked PPO      : best={ppo['best_makespan']}d | feasible={ppo['feasible']} | {ppo['time_s']}s")

        grpo = train_grpo_rcpsp(inst, baseline_ms=lft_ms, n_updates=n_upd, group_size=grpo_g)
        print(f"  GRPO-RCPSP      : best={grpo['best_makespan']}d | feasible={grpo['feasible']} | {grpo['time_s']}s")

        best_policy = grpo["policy"] if grpo["best_makespan"] <= ppo["best_makespan"] else ppo["policy"]
        rollout = run_rl_rollout_search(inst, best_policy, top_k=4 if inst.n_act <= 100 else 3, n_diverse_starts=3)
        print(f"  RL+Rollout      : best={rollout['best_makespan']}d | feasible={rollout['feasible']} | {rollout['time_s']}s")

        rust_rl_summary: Optional[dict] = None
        t_rs0 = time.perf_counter()
        rs_sol = solve_rcpsp_rust(inst, engine="rcpsp-rl", schedules=400, seed=12)
        dt_rs_ms = (time.perf_counter() - t_rs0) * 1000.0
        if rs_sol is not None:
            ver_rs = verify_schedule(inst, rs_sol["starts"], rs_sol["finishes"])
            rust_rl_summary = {
                "method": "Rust_GRPO_DAPO_RL",
                "best_makespan": int(rs_sol["makespan"]),
                "schedules": int(rs_sol["schedules"]),
                "time_ms": round(dt_rs_ms, 2),
                "feasible": bool(ver_rs["feasible"] and rs_sol["verified"]),
                "peak_util_ratio": ver_rs["peak_util_ratio"],
            }
            print(
                f"  Rust GRPO+DAPO  : best={rust_rl_summary['best_makespan']}d "
                f"(scheds={rust_rl_summary['schedules']}) | feasible={rust_rl_summary['feasible']} | "
                f"{rust_rl_summary['time_ms']:.2f}ms"
            )

        all_results.append(
            {
                "file": Path(p).name,
                "name": inst.name,
                "backend": active_backend(),
                "n_activities": inst.n_act,
                "n_resources": inst.n_res,
                "cp_lb": inst.cp_lb,
                "rc_lb": inst.rc_lb,
                "lft_makespan": int(lft_ms),
                "ppo": {k: v for k, v in ppo.items() if k != "policy"},
                "grpo": {k: v for k, v in grpo.items() if k != "policy"},
                "rl_rollout": rollout,
                "rust_grpo_dapo_rl": rust_rl_summary,
            }
        )

    if args.out:
        out_path = Path(args.out)
        out_path.write_text(json.dumps(all_results, indent=2), encoding="utf-8")
        print(f"\nSaved Pillar 2 results to {out_path}")


if __name__ == "__main__":
    main()
