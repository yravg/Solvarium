"""Pillar 1: Solvarium Resource Leveling (RL) Benchmark Suite.

Compares Unleveled CPM, classic priority rules (EST, LFT, SPT, MTS, GRPW),
AIRL-style multi-pass bottleneck priority leveling, SolvaOpt-style
memetic / local-search RCPSP optimization with Forward-Backward Improvement,
and native Rust `solvarium-rcpsp` (`rcpsp-rl` and `rcpsp-dbga`) via `py_bridge`.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np

from solvarium_rcpsp_env import (
    ScheduleInstance,
    active_backend,
    decode_ssgs,
    evaluate_unleveled_cpm,
    load_solvarium_schedule,
    solve_rcpsp_rust,
    verify_schedule,
)


def _priority_order(inst: ScheduleInstance, scores: np.ndarray, ascending: bool = True) -> List[int]:
    if ascending:
        return list(np.argsort(scores, kind="mergesort"))
    return list(np.argsort(-scores, kind="mergesort"))


def run_priority_rule(inst: ScheduleInstance, rule: str, use_fbi: bool = False) -> Tuple[int, float, dict]:
    t0 = time.perf_counter()
    if rule == "EST":
        order = _priority_order(inst, inst.es, ascending=True)
    elif rule == "LFT":
        order = _priority_order(inst, inst.lf, ascending=True)
    elif rule == "SPT":
        durs = np.array([a.dur for a in inst.activities], dtype=np.float64)
        order = _priority_order(inst, durs, ascending=True)
    elif rule == "MTS":
        order = _priority_order(inst, inst.total_succ_count, ascending=False)
    elif rule == "GRPW":
        order = _priority_order(inst, inst.rpw, ascending=False)
    else:
        raise ValueError(f"Unknown rule: {rule}")

    s, f, ms = decode_ssgs(inst, order, use_fbi=use_fbi)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    ver = verify_schedule(inst, s, f)
    return ms, elapsed_ms, ver


def run_airl_style(inst: ScheduleInstance) -> Tuple[int, float, dict]:
    """AIRL-style multi-pass priority leveling (SolvaLevel-like)."""
    t0 = time.perf_counter()
    n = inst.n_act
    R = inst.n_res
    cp = max(1.0, float(inst.cp_lb))

    if R > 0:
        res_load = np.zeros(R, dtype=np.float64)
        for act in inst.activities:
            res_load += act.dur * act.req.astype(np.float64)
        scarcity = res_load / np.maximum(1.0, inst.capacities.astype(np.float64) * cp)
        res_pressure = np.array(
            [float((a.req / np.maximum(1.0, inst.capacities) * scarcity).sum()) for a in inst.activities],
            dtype=np.float64,
        )
    else:
        res_pressure = np.zeros(n, dtype=np.float64)

    candidates = [
        inst.lf.astype(np.float64),
        inst.ls.astype(np.float64),
        inst.total_float.astype(np.float64) - 0.15 * res_pressure * cp,
        -inst.rpw.astype(np.float64) - 0.20 * res_pressure * cp,
        inst.lf.astype(np.float64) - 0.25 * inst.total_succ_count.astype(np.float64),
        inst.es.astype(np.float64) + 0.5 * inst.total_float.astype(np.float64),
    ]

    best_ms = 10**9
    best_s = best_f = None
    for score in candidates:
        order = _priority_order(inst, score, ascending=True)
        s, f, ms = decode_ssgs(inst, order, use_fbi=True)
        if ms < best_ms:
            best_ms, best_s, best_f = ms, s, f

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    ver = verify_schedule(inst, best_s, best_f)
    return best_ms, elapsed_ms, ver


def run_solvaopt_style(inst: ScheduleInstance, budget: int = 120, seed: int = 42) -> Tuple[int, float, dict]:
    """SolvaOpt-style memetic / regret-biased sampling + local search + FBI."""
    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)
    n = inst.n_act

    base_scores = [
        inst.lf.astype(np.float64),
        -inst.rpw.astype(np.float64),
        -inst.total_succ_count.astype(np.float64),
    ]
    best_ms = 10**9
    best_order: List[int] = list(range(n))
    best_s = best_f = None

    for sc in base_scores:
        order = _priority_order(inst, sc, ascending=True)
        s, f, ms = decode_ssgs(inst, order, use_fbi=True)
        if ms < best_ms:
            best_ms, best_order, best_s, best_f = ms, order, s, f

    lf_norm = inst.lf.astype(np.float64) / max(1.0, float(inst.lf.max()))
    for it in range(budget):
        if it < budget // 2:
            noise = rng.normal(0.0, 0.18, size=n)
            order = _priority_order(inst, lf_norm + noise, ascending=True)
        else:
            order = best_order.copy()
            k_swaps = int(rng.integers(1, 4))
            for _ in range(k_swaps):
                i = int(rng.integers(0, max(1, n - 1)))
                j = min(n - 1, i + int(rng.integers(1, max(2, min(12, n - i)))))
                order[i], order[j] = order[j], order[i]

        s, f, ms = decode_ssgs(inst, order, use_fbi=False)
        if ms <= best_ms + 3:
            s, f, ms = decode_ssgs(inst, order, use_fbi=True)
        if ms < best_ms:
            best_ms, best_order, best_s, best_f = ms, order, s, f
            if best_ms <= inst.rc_lb:
                break

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    ver = verify_schedule(inst, best_s, best_f)
    return best_ms, elapsed_ms, ver


def benchmark_schedule(path: str | Path, opt_budget: int = 120, rust_budget: int = 400) -> dict:
    inst = load_solvarium_schedule(path)
    cpm = evaluate_unleveled_cpm(inst)
    methods: Dict[str, dict] = {}
    for rule in ["EST", "LFT", "SPT", "MTS", "GRPW"]:
        ms, dt, ver = run_priority_rule(inst, rule, use_fbi=False)
        methods[rule] = {"makespan": ms, "time_ms": round(dt, 2), **ver}

    ms_airl, dt_airl, ver_airl = run_airl_style(inst)
    methods["AIRL_MultiPass"] = {"makespan": ms_airl, "time_ms": round(dt_airl, 2), **ver_airl}

    ms_opt, dt_opt, ver_opt = run_solvaopt_style(inst, budget=opt_budget)
    methods["SolvaOpt_Search"] = {"makespan": ms_opt, "time_ms": round(dt_opt, 2), **ver_opt}

    for label, eng in [("Rust_RCPSP_RL", "rcpsp-rl"), ("Rust_RCPSP_DBGA", "rcpsp-dbga")]:
        t0 = time.perf_counter()
        rs = solve_rcpsp_rust(inst, engine=eng, schedules=rust_budget, seed=12)
        dt_rs = (time.perf_counter() - t0) * 1000.0
        if rs is not None:
            ver_rs = verify_schedule(inst, rs["starts"], rs["finishes"])
            methods[label] = {
                "makespan": int(rs["makespan"]),
                "time_ms": round(dt_rs, 2),
                "schedules": int(rs["schedules"]),
                "rust_verified": bool(rs["verified"]),
                **ver_rs,
            }

    return {
        "file": Path(path).name,
        "name": inst.name,
        "format": inst.source_format,
        "backend": active_backend(),
        "n_activities": inst.n_act,
        "n_resources": inst.n_res,
        "cp_lb": inst.cp_lb,
        "rc_lb": inst.rc_lb,
        "unleveled_cpm": cpm,
        "methods": methods,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Solvarium Pillar 1 Resource Leveling Benchmark")
    parser.add_argument("schedules", nargs="+", help="Schedule JSON files to benchmark")
    parser.add_argument("--out", type=str, default="", help="Optional JSON path to write results")
    args = parser.parse_args()

    results = []
    for p in args.schedules:
        res = benchmark_schedule(p)
        results.append(res)
        cpm = res["unleveled_cpm"]
        print(
            f"\n[{res['file']}] {res['name']} (backend={res['backend']}) | N={res['n_activities']} R={res['n_resources']} | "
            f"CP_LB={res['cp_lb']}d RC_LB={res['rc_lb']}d | "
            f"Unleveled Overload={cpm['overload_res_days']} res-days (peak {cpm['peak_util_ratio']}x)"
        )
        for m, stats in res["methods"].items():
            gap = (stats["makespan"] - res["rc_lb"]) / max(1, res["rc_lb"]) * 100.0
            print(
                f"  {m:16s}: makespan={stats['makespan']:4d}d (gap vs LB: +{gap:5.1f}%) | "
                f"feasible={stats['feasible']} | {stats['time_ms']:6.2f} ms"
            )

    if args.out:
        out_path = Path(args.out)
        out_path.write_text(json.dumps(results, indent=2), encoding="utf-8")
        print(f"\nSaved Pillar 1 results to {out_path}")


if __name__ == "__main__":
    main()
