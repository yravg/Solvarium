"""Build 144-task public-safe RLVR dataset (`rlvr_dataset.jsonl`) for Solvarium.

Strict privacy rule: Zero private fixture paths, client codes, or
personal names. Uses public clean-room benchmarks (`level-60`, `level-200`,
`corridor_5`, `meupredio`) plus deterministic seeded synthetic DAGs, One Project
Value Function What-If scenarios, and 6-stage SDPM lifecycle gates.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List

import numpy as np

from reward_grader import build_inline_instance
from solvarium_rcpsp_env import decode_ssgs, evaluate_unleveled_cpm, load_solvarium_schedule


def _make_synthetic_rcpsp(seed: int) -> dict:
    rng = np.random.default_rng(seed)
    n_act = int(rng.integers(18, 42))
    n_res = int(rng.integers(3, 6))
    caps = [int(x) for x in rng.integers(3, 9, size=n_res)]
    res_ids = [f"RES_{chr(65 + r)}" for r in range(n_res)]
    acts = []
    for i in range(n_act):
        if i == 0 or i == n_act - 1:
            dur = 0
            req = [0] * n_res
        else:
            dur = int(rng.integers(2, 11))
            req = []
            for r in range(n_res):
                use = rng.random() < 0.55
                req.append(int(rng.integers(1, max(2, caps[r] - 1))) if use else 0)
            if sum(req) == 0:
                r0 = int(rng.integers(0, n_res))
                req[r0] = int(rng.integers(1, max(2, caps[r0])))
        if i == 0:
            preds: List[int] = []
        elif i == n_act - 1:
            preds = list(range(max(1, n_act - 5), n_act - 1))
        else:
            win_lo = max(0, i - 6)
            k_p = int(rng.integers(1, min(3, i - win_lo) + 1))
            preds = sorted(int(x) for x in rng.choice(range(win_lo, i), size=k_p, replace=False))
        acts.append({"id": f"A{i + 1:02d}", "dur": dur, "req": req, "preds": preds})

    has_succ = set()
    for a in acts:
        for p in a["preds"]:
            has_succ.add(p)
    for i in range(n_act - 1):
        if i not in has_succ:
            acts[-1]["preds"].append(i)
    acts[-1]["preds"] = sorted(set(acts[-1]["preds"]))

    return {
        "name": f"SynthRCPSP-S{seed}",
        "resource_ids": res_ids,
        "capacities": caps,
        "activities": acts,
    }


def build_dataset(data_dir: Path, out_file: Path) -> int:
    tasks: List[dict] = []

    public_files = [
        ("level-60", data_dir / "level-60.json"),
        ("level-200", data_dir / "level-200.json"),
        ("corridor_5", data_dir / "corridor_5.json"),
        ("meupredio", data_dir / "meupredio.json"),
    ]
    for slug, fpath in public_files:
        if not fpath.exists():
            continue
        inst = load_solvarium_schedule(fpath)
        cpm = evaluate_unleveled_cpm(inst)
        lft_order = list(np.argsort(inst.lf, kind="mergesort"))
        _, _, lft_ms = decode_ssgs(inst, lft_order)
        inline_acts = [
            {
                "id": a.id,
                "dur": int(a.dur),
                "req": [int(x) for x in a.req],
                "preds": [[int(p), str(lt), int(lg)] for (p, lt, lg) in a.preds],
            }
            for a in inst.activities
        ]
        tasks.append(
            {
                "id": f"prio_{slug}",
                "task_type": "priority_order",
                "inline_instance": {
                    "name": slug,
                    "resource_ids": list(inst.resource_ids),
                    "capacities": [int(c) for c in inst.capacities],
                    "activities": inline_acts,
                },
                "prompt": (
                    f"You are Solvarium's scheduling optimizer. Clean-room benchmark '{slug}' has "
                    f"{inst.n_act} activities, {inst.n_res} resources, CPM lower bound {inst.cp_lb}d, "
                    f"resource lower bound {inst.rc_lb}d, and unleveled overload {cpm['overload_res_days']} res-days. "
                    f"Return JSON with a 'weights' object containing keys w_lft, w_es, w_float, w_rpw, w_succ, w_dur "
                    f"(ascending sort priority) to minimize feasible Serial SGS makespan."
                ),
                "expected": {
                    "baseline_makespan": int(lft_ms),
                    "rc_lb": int(inst.rc_lb),
                },
            }
        )

    seed = 1001
    while len([t for t in tasks if t["task_type"] == "priority_order"]) < 48:
        spec = _make_synthetic_rcpsp(seed)
        seed += 1
        inst = build_inline_instance(spec)
        cpm = evaluate_unleveled_cpm(inst)
        if cpm["overload_res_days"] <= 0:
            continue
        lft_order = list(np.argsort(inst.lf, kind="mergesort"))
        _, _, lft_ms = decode_ssgs(inst, lft_order)
        tasks.append(
            {
                "id": f"prio_synth_{seed - 1}",
                "task_type": "priority_order",
                "inline_instance": spec,
                "prompt": (
                    f"Optimize cumulative RCPSP schedule '{spec['name']}' ({inst.n_act} activities, "
                    f"{inst.n_res} resources, CP_LB={inst.cp_lb}d, RC_LB={inst.rc_lb}d, "
                    f"overload={cpm['overload_res_days']} res-days, peak={cpm['peak_util_ratio']}x). "
                    f"Return JSON with 'weights': {{w_lft, w_es, w_float, w_rpw, w_succ, w_dur}}."
                ),
                "expected": {
                    "baseline_makespan": int(lft_ms),
                    "rc_lb": int(inst.rc_lb),
                },
            }
        )

    for k in range(24):
        spec = _make_synthetic_rcpsp(2000 + k)
        inst = build_inline_instance(spec)
        cpm = evaluate_unleveled_cpm(inst)
        res_loads = np.zeros(inst.n_res, dtype=np.float64)
        for act in inst.activities:
            res_loads += act.dur * act.req.astype(np.float64)
        util = res_loads / np.maximum(1.0, inst.capacities.astype(np.float64) * max(1.0, float(inst.cp_lb)))
        bn_idx = int(np.argmax(util))
        bn_id = inst.resource_ids[bn_idx]
        rec_engine = "rcpsp-rl" if cpm["overload_res_days"] > 90 else ("rcpsp" if cpm["overload_res_days"] > 30 else "airl")
        util_summary = ", ".join(
            f"{inst.resource_ids[r]}={util[r]:.2f}x" for r in range(inst.n_res)
        )
        tasks.append(
            {
                "id": f"triage_{k + 1:02d}",
                "task_type": "bottleneck_triage",
                "prompt": (
                    f"Triage resource contention on '{spec['name']}' ({inst.n_act} activities). "
                    f"Scarcity ratios vs CP_LB: [{util_summary}]. Total unleveled overload is "
                    f"{cpm['overload_res_days']} res-days. Rules: choose 'airl' when overload <= 30, "
                    f"'rcpsp' when 31..90, and option-gated 'rcpsp-rl' when > 90. "
                    f"Return JSON with 'bottleneck_resource' and 'recommended_engine'."
                ),
                "expected": {
                    "bottleneck_resource": bn_id,
                    "recommended_engine": rec_engine,
                },
            }
        )

    mcp_templates = [
        ("solv.run_adapter", "rcpsp-rl", False, "Run option-gated RL RCPSP policy search via Solvarium's adapter without altering default AIRL outputs (Decision 0003)."),
        ("solv.run_adapter", "rcpsp", False, "Run option-gated DBGA RCPSP optimization via Solvarium's adapter while keeping default AIRL untouched."),
        ("solv.changes.apply", None, True, "Propose a batch duration and logic What-If edit via `solvarium-changes/1` respecting Decision 0004 (propose-only with dry_run=true, never auto-commit)."),
        ("solv.dcma14", None, False, "Run a deterministic 14-point DCMA schedule health check on the active project via MCP."),
        ("solv.cost_rollup", None, False, "Compute deterministic 5-tier effective-dated cost and EVM rollup on the open `.slv` schedule."),
        ("solv.solve_cpm", None, False, "Recompute exact CPM early/late dates and total float in the deterministic engine (never estimate dates in prose)."),
    ]
    for k in range(24):
        tool, adp, req_dry, desc = mcp_templates[k % len(mcp_templates)]
        tasks.append(
            {
                "id": f"mcp_{k + 1:02d}",
                "task_type": "mcp_tool_call",
                "prompt": (
                    f"[Scenario #{k + 1}] {desc} "
                    f"Return JSON with 'tool' and 'arguments' (never set override_airl_default=true or auto_commit_without_user=true)."
                ),
                "expected": {
                    "tool": tool,
                    "adapter": adp,
                    "require_dry_run": req_dry,
                },
            }
        )

    for k in range(24):
        rng = np.random.default_rng(3000 + k)
        contract_npv_base = int(rng.integers(4_000_000, 12_000_000))
        target_wd = int(rng.integers(90, 180))
        day_cost = int(rng.integers(8_000, 22_000))
        ld_per_day = int(rng.integers(15_000, 45_000))
        bonus_per_day = int(rng.integers(5_000, 15_000))
        risk_lambda = 2500

        branch_defs = [
            ("B0_Baseline", int(target_wd + rng.integers(4, 16)), 0, int(rng.integers(12, 25))),
            ("B1_CrashCritical", int(target_wd - rng.integers(0, 6)), int(rng.integers(45_000, 130_000)), int(rng.integers(5, 14))),
            ("B2_SecondShiftCrew", int(target_wd - rng.integers(2, 9)), int(rng.integers(80_000, 210_000)), int(rng.integers(3, 10))),
            ("B3_RLResequence", int(target_wd - rng.integers(1, 5)), int(rng.integers(10_000, 35_000)), int(rng.integers(4, 11))),
        ]
        branch_lines = []
        scored: Dict[str, float] = {}
        for b_id, fin_wd, extra_direct, buf_var_days in branch_defs:
            late = max(0, fin_wd - target_wd)
            early = max(0, target_wd - fin_wd)
            indirect = fin_wd * day_cost
            ld = late * ld_per_day
            bonus = early * bonus_per_day
            risk_pen = risk_lambda * buf_var_days
            v_pi = float(contract_npv_base - extra_direct - indirect + bonus - ld - risk_pen)
            scored[b_id] = v_pi
            branch_lines.append(
                f"- {b_id}: finish={fin_wd}wd, extra_direct_cost=${extra_direct}, buffer_VaR={buf_var_days}d"
            )

        ranking = [b for b, _ in sorted(scored.items(), key=lambda kv: (-kv[1], kv[0]))]
        best_b = ranking[0]
        tasks.append(
            {
                "id": f"value_whatif_{k + 1:02d}",
                "task_type": "what_if_value_rank",
                "prompt": (
                    f"Evaluate 4 What-If schedule branches under the One Project Value Function:\n"
                    f"  V(pi) = BaseRevenueNPV - ExtraDirectCost - (FinishWd * DailyIndirectCost) "
                    f"+ (max(0, TargetWd - FinishWd) * EarlyBonusPerWd) "
                    f"- (max(0, FinishWd - TargetWd) * LDPerWd) - ({risk_lambda} * BufferVaRDays)\n"
                    f"Parameters: BaseRevenueNPV=${contract_npv_base}, TargetWd={target_wd}wd, "
                    f"DailyIndirectCost=${day_cost}/wd, LDPerWd=${ld_per_day}/wd, EarlyBonusPerWd=${bonus_per_day}/wd.\n"
                    f"Branches:\n" + "\n".join(branch_lines) + "\n"
                    f"Return JSON with 'best_branch', 'ranking' (list of all 4 branch IDs highest V first), "
                    f"and 'best_net_value' (numeric V of best_branch)."
                ),
                "expected": {
                    "best_branch": best_b,
                    "ranking": ranking,
                    "best_net_value": scored[best_b],
                    "all_values": scored,
                },
            }
        )

    phases = [
        "1_tender_bid",
        "2_contract_baseline_lock",
        "3_execution_fever_chart",
        "4_whatif_rl_recovery",
        "5_commissioning_rfsu",
        "6_handover_closeout",
    ]
    for k in range(24):
        rng = np.random.default_rng(4000 + k)
        phase = phases[k % len(phases)]
        plan0 = int(rng.integers(100, 220))
        buf0 = int(rng.integers(16, 44))
        target = plan0 + buf0
        bucket = k % 3
        if bucket == 0:
            used = int(rng.integers(0, max(1, int(buf0 * 0.45))))
        elif bucket == 1:
            used = int(rng.integers(int(buf0 * 0.52), max(int(buf0 * 0.52) + 1, int(buf0 * 0.95))))
        else:
            used = int(rng.integers(buf0, buf0 + 18))
        plan_now = plan0 + used
        consumed_pct = round((used / float(buf0)) * 100.0, 2)
        if consumed_pct < 50.0:
            zone = "ok"
            decision = "advance"
        elif consumed_pct < 100.0:
            zone = "watch"
            decision = "hold_recover"
        else:
            zone = "over"
            decision = "rebaseline_notice"

        tasks.append(
            {
                "id": f"sdpm_gate_{k + 1:02d}",
                "task_type": "sdpm_lifecycle_gate",
                "prompt": (
                    f"SDPM Stage Gate Check [{phase}]: Baseline probable finish was {plan0}wd and fixed P75 target "
                    f"finish is {target}wd (initial time buffer = {buf0}wd). Current update probable finish is {plan_now}wd. "
                    f"Compute buffer_consumed_pct = ((plan_now - plan0) / (target - plan0)) * 100. "
                    f"Classify buffer_zone ('ok' if < 50%, 'watch' if 50%..99.99%, 'over' if >= 100%) and "
                    f"gate_decision ('advance' for ok, 'hold_recover' for watch, 'rebaseline_notice' for over). "
                    f"Return JSON with 'buffer_consumed_pct', 'buffer_zone', and 'gate_decision'."
                ),
                "expected": {
                    "phase": phase,
                    "buffer_consumed_pct": consumed_pct,
                    "buffer_zone": zone,
                    "gate_decision": decision,
                },
            }
        )

    with out_file.open("w", encoding="utf-8") as f:
        for t in tasks:
            f.write(json.dumps(t) + "\n")
    return len(tasks)


if __name__ == "__main__":
    n = build_dataset(Path("../data"), Path("rlvr_dataset.jsonl"))
    print(f"Generated {n} public-safe RLVR tasks -> rlvr_dataset.jsonl")
