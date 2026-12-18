"""Unified Solvarium RCPSP / Schedule Environment.

Supports both Solvarium bench JSON (`level-*.json`) and Spider Project JSON
(`corridor_5.json`, `meupredio.json`, etc.). Provides exact CPM, Serial
Schedule Generation Scheme (SSGS), Forward-Backward Improvement (FBI),
feasibility verification, and 14-dimensional RL state-action features.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np


@dataclass
class Activity:
    idx: int
    id: str
    name: str
    dur: int
    preds: List[Tuple[int, str, int]] = field(default_factory=list)  # (pred_idx, type, lag)
    succs: List[Tuple[int, str, int]] = field(default_factory=list)  # (succ_idx, type, lag)
    req: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int32))


@dataclass
class ScheduleInstance:
    name: str
    source_format: str
    activities: List[Activity]
    resource_ids: List[str]
    resource_names: List[str]
    capacities: np.ndarray  # shape (R,)
    day_cost: float = 0.0
    deadline: Optional[int] = None
    # Precomputed CPM fields
    es: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int32))
    ef: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int32))
    ls: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int32))
    lf: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int32))
    total_float: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int32))
    topo_order: List[int] = field(default_factory=list)
    total_succ_count: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int32))
    rpw: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.float32))
    cp_lb: int = 0
    rc_lb: int = 0

    @property
    def n_act(self) -> int:
        return len(self.activities)

    @property
    def n_res(self) -> int:
        return len(self.resource_ids)


def _parse_spider_dt(val: Optional[str]) -> Optional[datetime]:
    if not val:
        return None
    s = str(val).strip()
    for fmt in ("%m/%d/%y  %H:%M:%S", "%m/%d/%y %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def _parse_float(val, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def load_solvarium_schedule(path: str | Path) -> ScheduleInstance:
    """Load either Solvarium bench JSON or Spider Project JSON into ScheduleInstance."""
    p = Path(path)
    with p.open("r", encoding="utf-8") as f:
        data = json.load(f)

    if "resources" in data and "activities" in data and isinstance(data["activities"], list):
        first = data["activities"][0] if data["activities"] else {}
        if "id" in first and "dur" in first:
            return _load_bench_json(data, p.stem)
        if "Code" in first:
            return _load_spider_json(data, p.stem)

    raise ValueError(f"Unrecognized Solvarium schedule JSON format: {p}")


def _load_bench_json(data: dict, fallback_name: str) -> ScheduleInstance:
    res_list = data.get("resources", [])
    res_ids = [str(r["id"]) for r in res_list]
    res_names = [str(r.get("name", r["id"])) for r in res_list]
    res_idx = {rid: i for i, rid in enumerate(res_ids)}
    caps = np.array([max(1, int(round(_parse_float(r.get("cap", 1), 1)))) for r in res_list], dtype=np.int32)

    raw_acts = data["activities"]
    id_to_idx = {str(a["id"]): i for i, a in enumerate(raw_acts)}
    acts: List[Activity] = []
    for i, a in enumerate(raw_acts):
        req = np.zeros(len(res_ids), dtype=np.int32)
        for rid, qty in (a.get("req") or {}).items():
            if str(rid) in res_idx:
                r_i = res_idx[str(rid)]
                q = int(round(_parse_float(qty, 0)))
                req[r_i] = min(max(0, q), int(caps[r_i]))
        acts.append(
            Activity(
                idx=i,
                id=str(a["id"]),
                name=str(a.get("name", a["id"])),
                dur=max(0, int(round(_parse_float(a.get("dur", 0), 0)))),
                req=req,
            )
        )

    for i, a in enumerate(raw_acts):
        for pred in a.get("preds") or []:
            if isinstance(pred, str):
                pid, ltype, lag = pred, "FS", 0
            elif isinstance(pred, dict):
                pid = str(pred.get("id", pred.get("pred", "")))
                ltype = str(pred.get("type", "FS")).upper()
                lag = int(round(_parse_float(pred.get("lag", 0), 0)))
            else:
                continue
            if pid in id_to_idx and id_to_idx[pid] != i:
                p_idx = id_to_idx[pid]
                acts[i].preds.append((p_idx, ltype, lag))
                acts[p_idx].succs.append((i, ltype, lag))

    inst = ScheduleInstance(
        name=str(data.get("name", fallback_name)),
        source_format="solvarium_bench",
        activities=acts,
        resource_ids=res_ids,
        resource_names=res_names,
        capacities=caps,
        day_cost=_parse_float(data.get("dayCost", 0.0)),
        deadline=int(data["deadlineWd"]) if data.get("deadlineWd") is not None else None,
    )
    _finalize_instance(inst)
    return inst


def _load_spider_json(data: dict, fallback_name: str) -> ScheduleInstance:
    res_list = data.get("resources", [])
    res_ids = [str(r["Code"]) for r in res_list]
    res_names = [str(r.get("Name", r["Code"])) for r in res_list]
    res_idx = {rid: i for i, rid in enumerate(res_ids)}
    caps = np.array(
        [
            max(
                1,
                int(
                    round(
                        _parse_float(r.get("Number"), _parse_float(r.get("NumPlan"), 1.0))
                    )
                ),
            )
            for r in res_list
        ],
        dtype=np.int32,
    )

    raw_acts = data.get("activities", [])
    code_to_idx = {str(a["Code"]): i for i, a in enumerate(raw_acts)}

    # Build resource requirements from assigns
    req_map: Dict[str, np.ndarray] = {}
    for asg in data.get("assigns", []):
        op = str(asg.get("OperCode", ""))
        rc = str(asg.get("ResCode", ""))
        if op not in code_to_idx or rc not in res_idx:
            continue
        if op not in req_map:
            req_map[op] = np.zeros(len(res_ids), dtype=np.int32)
        qty = _parse_float(asg.get("Number"), _parse_float(asg.get("NumPlan"), 1.0))
        load_pct = _parse_float(asg.get("Load"), 100.0) / 100.0
        eff_qty = int(math.ceil(max(0.0, qty * max(0.1, load_pct))))
        r_i = res_idx[rc]
        req_map[op][r_i] = min(int(caps[r_i]), req_map[op][r_i] + eff_qty)

    acts: List[Activity] = []
    for i, a in enumerate(raw_acts):
        code = str(a["Code"])
        dph = str(a.get("DPH", "")).lower()
        if dph == "milestone":
            dur = 0
        else:
            d_days = _parse_float(a.get("DurPlanD"), 0.0)
            if d_days <= 0.0:
                d_hours = _parse_float(a.get("DurPlan"), _parse_float(a.get("DurFact"), 0.0))
                d_days = d_hours / 8.0 if d_hours > 0 else 0.0
            if d_days <= 0.0:
                s_dt = _parse_spider_dt(a.get("TargetStart") or a.get("Start") or a.get("FactStart"))
                f_dt = _parse_spider_dt(a.get("TargetFin") or a.get("Fin") or a.get("FactFin"))
                if s_dt and f_dt and f_dt > s_dt:
                    d_days = max(1.0, (f_dt - s_dt).total_seconds() / 86400.0 * (5.0 / 7.0))
            dur = max(1, int(round(d_days))) if d_days > 0 else 1

        req = req_map.get(code, np.zeros(len(res_ids), dtype=np.int32)).copy()
        acts.append(
            Activity(
                idx=i,
                id=code,
                name=str(a.get("Name", code)),
                dur=dur,
                req=req,
            )
        )

    type_map = {
        "finish-start": "FS",
        "start-start": "SS",
        "finish-finish": "FF",
        "start-finish": "SF",
        "fs": "FS",
        "ss": "SS",
        "ff": "FF",
        "sf": "SF",
    }

    seen_edges = set()
    for lnk in data.get("links", []):
        p_code = str(lnk.get("PredCode", ""))
        s_code = str(lnk.get("SuccCode", ""))
        if p_code not in code_to_idx or s_code not in code_to_idx:
            continue
        p_idx, s_idx = code_to_idx[p_code], code_to_idx[s_code]
        if p_idx == s_idx or (p_idx, s_idx) in seen_edges:
            continue
        ltype = type_map.get(str(lnk.get("TypeSF", "Finish-Start")).strip().lower(), "FS")
        lag_raw = _parse_float(lnk.get("Lag", 0.0), 0.0)
        lag_unit = str(lnk.get("LagUnit", "Day")).strip().lower()
        lag_days = int(round(lag_raw / 8.0)) if lag_unit.startswith("hour") else int(round(lag_raw))
        seen_edges.add((p_idx, s_idx))
        acts[s_idx].preds.append((p_idx, ltype, lag_days))
        acts[p_idx].succs.append((s_idx, ltype, lag_days))

    proj = data.get("project") or {}
    name = str(proj.get("Name") or proj.get("Code") or fallback_name)
    inst = ScheduleInstance(
        name=name,
        source_format="spider_json",
        activities=acts,
        resource_ids=res_ids,
        resource_names=res_names,
        capacities=caps,
    )
    _finalize_instance(inst)
    return inst


def _finalize_instance(inst: ScheduleInstance) -> None:
    """Break any accidental cycles, compute topological order, CPM, and bounds."""
    n = inst.n_act
    # Kahn's topological sort (gracefully breaking back-edges if any exist in exported data)
    in_deg = [len(a.preds) for a in inst.activities]
    queue = [i for i in range(n) if in_deg[i] == 0]
    topo: List[int] = []
    visited = set()
    while len(topo) < n:
        if not queue:
            # Break cycle on remaining node with smallest in_deg
            rem = [i for i in range(n) if i not in visited]
            pick = min(rem, key=lambda x: in_deg[x])
            # Remove incoming edges from unvisited nodes
            inst.activities[pick].preds = [
                (p, t, l) for (p, t, l) in inst.activities[pick].preds if p in visited
            ]
            for p_idx in range(n):
                if p_idx not in visited:
                    inst.activities[p_idx].succs = [
                        (s, t, l) for (s, t, l) in inst.activities[p_idx].succs if s != pick
                    ]
            in_deg[pick] = 0
            queue.append(pick)
        u = queue.pop(0)
        if u in visited:
            continue
        visited.add(u)
        topo.append(u)
        for v, _, _ in inst.activities[u].succs:
            in_deg[v] -= 1
            if in_deg[v] == 0:
                queue.append(v)

    inst.topo_order = topo

    # Forward pass (CPM ES / EF)
    es = np.zeros(n, dtype=np.int32)
    ef = np.zeros(n, dtype=np.int32)
    for u in topo:
        act = inst.activities[u]
        s = 0
        for p, ltype, lag in act.preds:
            if ltype == "FS":
                cand = ef[p] + lag
            elif ltype == "SS":
                cand = es[p] + lag
            elif ltype == "FF":
                cand = ef[p] + lag - act.dur
            else:  # SF
                cand = es[p] + lag - act.dur
            if cand > s:
                s = cand
        es[u] = max(0, s)
        ef[u] = es[u] + act.dur

    makespan_cpm = int(ef.max()) if n > 0 else 0

    # Backward pass (CPM LS / LF)
    lf = np.full(n, makespan_cpm, dtype=np.int32)
    ls = np.full(n, makespan_cpm, dtype=np.int32)
    for u in reversed(topo):
        act = inst.activities[u]
        f = makespan_cpm
        for v, ltype, lag in act.succs:
            if ltype == "FS":
                cand = ls[v] - lag
            elif ltype == "SS":
                cand = ls[v] - lag + act.dur
            elif ltype == "FF":
                cand = lf[v] - lag
            else:  # SF
                cand = lf[v] - lag + act.dur
            if cand < f:
                f = cand
        lf[u] = f
        ls[u] = f - act.dur

    inst.es = es
    inst.ef = ef
    inst.ls = ls
    inst.lf = lf
    inst.total_float = ls - es
    inst.cp_lb = makespan_cpm

    # Total descendants & Rank Positional Weight (GRPW)
    desc_sets: List[set] = [set() for _ in range(n)]
    rpw = np.zeros(n, dtype=np.float32)
    for u in reversed(topo):
        ds = set()
        for v, _, _ in inst.activities[u].succs:
            ds.add(v)
            ds.update(desc_sets[v])
        desc_sets[u] = ds
        rpw[u] = float(inst.activities[u].dur + sum(inst.activities[d].dur for d in ds))
    inst.total_succ_count = np.array([len(ds) for ds in desc_sets], dtype=np.int32)
    inst.rpw = rpw

    # Resource-Constrained Lower Bound: max_r ceil(sum_i dur_i * req_{i,r} / cap_r)
    rc_lb = makespan_cpm
    if inst.n_res > 0 and n > 0:
        work = np.zeros(inst.n_res, dtype=np.float64)
        for act in inst.activities:
            work += act.dur * act.req.astype(np.float64)
        for r in range(inst.n_res):
            if inst.capacities[r] > 0:
                rc_lb = max(rc_lb, int(math.ceil(work[r] / inst.capacities[r])))
    inst.rc_lb = rc_lb


def evaluate_unleveled_cpm(inst: ScheduleInstance) -> dict:
    """Evaluate resource overload and peak utilization of the unleveled CPM schedule."""
    n = inst.n_act
    R = inst.n_res
    horizon = max(1, int(inst.ef.max()))
    usage = np.zeros((horizon, R), dtype=np.int32)
    for u, act in enumerate(inst.activities):
        if act.dur > 0 and act.req.any():
            usage[inst.es[u] : inst.ef[u]] += act.req

    overload = np.maximum(0, usage - inst.capacities[None, :])
    overload_res_days = int(overload.sum())
    peak_ratio = float((usage / np.maximum(1, inst.capacities[None, :])).max()) if R > 0 else 0.0
    overloaded_days = int((overload.sum(axis=1) > 0).sum())
    return {
        "makespan": int(inst.cp_lb),
        "overload_res_days": overload_res_days,
        "overloaded_days": overloaded_days,
        "peak_util_ratio": round(peak_ratio, 3),
        "feasible": overload_res_days == 0,
    }


def decode_ssgs(inst: ScheduleInstance, priority_order: List[int]) -> Tuple[np.ndarray, np.ndarray, int]:
    """Serial Schedule Generation Scheme (SSGS) with dynamic horizon."""
    n = inst.n_act
    R = inst.n_res
    max_horizon = max(16, int(sum(a.dur for a in inst.activities)) + 16)
    usage = np.zeros((max_horizon, R), dtype=np.int32)
    caps = inst.capacities

    starts = np.zeros(n, dtype=np.int32)
    finishes = np.zeros(n, dtype=np.int32)
    scheduled = np.zeros(n, dtype=bool)
    in_rem = np.array([len(a.preds) for a in inst.activities], dtype=np.int32)

    # Map activity to its rank in priority_order for fast eligible selection
    rank = np.empty(n, dtype=np.int32)
    for pos, idx in enumerate(priority_order):
        rank[idx] = pos

    for _ in range(n):
        # Pick highest-priority (lowest rank) unscheduled eligible activity
        eligible = np.where((~scheduled) & (in_rem == 0))[0]
        u = int(eligible[np.argmin(rank[eligible])])
        act = inst.activities[u]

        # Earliest precedence-feasible start
        est = 0
        for p, ltype, lag in act.preds:
            if ltype == "FS":
                cand = int(finishes[p]) + lag
            elif ltype == "SS":
                cand = int(starts[p]) + lag
            elif ltype == "FF":
                cand = int(finishes[p]) + lag - act.dur
            else:
                cand = int(starts[p]) + lag - act.dur
            if cand > est:
                est = cand
        est = max(0, est)

        d = act.dur
        if d == 0 or R == 0 or not act.req.any():
            t = est
        else:
            req = act.req
            t = est
            # Ensure buffer capacity
            while t + d >= usage.shape[0]:
                usage = np.vstack([usage, np.zeros_like(usage)])
            # Scan for earliest resource-feasible window [t, t+d)
            while True:
                if t + d >= usage.shape[0]:
                    usage = np.vstack([usage, np.zeros_like(usage)])
                window = usage[t : t + d]
                exceed = window + req[None, :] > caps[None, :]
                if not exceed.any():
                    break
                # Jump past the last violating day in window
                bad_rows = np.where(exceed.any(axis=1))[0]
                t += int(bad_rows[-1]) + 1
            usage[t : t + d] += req

        starts[u] = t
        finishes[u] = t + d
        scheduled[u] = True
        for v, _, _ in act.succs:
            in_rem[v] -= 1

    makespan = int(finishes.max()) if n > 0 else 0
    return starts, finishes, makespan


def forward_backward_improvement(
    inst: ScheduleInstance, starts: np.ndarray, finishes: np.ndarray, passes: int = 2
) -> Tuple[np.ndarray, np.ndarray, int]:
    """Double Justification / Forward-Backward Improvement (Li & Willis 1992).

    Right-justifies activities in decreasing finish-time order, then
    left-justifies in increasing start-time order. Preserves 100% feasibility
    and strictly improves or maintains makespan.
    """
    n = inst.n_act
    R = inst.n_res
    best_s = starts.copy()
    best_f = finishes.copy()
    best_ms = int(best_f.max()) if n > 0 else 0

    for _ in range(passes):
        horizon = max(1, best_ms)
        caps = inst.capacities

        # Backward pass (right-justify within [0, horizon])
        usage_b = np.zeros((horizon, R), dtype=np.int32)
        s_b = np.zeros(n, dtype=np.int32)
        f_b = np.zeros(n, dtype=np.int32)
        order_b = list(np.argsort(-best_f, kind="mergesort"))
        # Ensure topological reverse order
        placed = np.zeros(n, dtype=bool)
        out_rem = np.array([len(a.succs) for a in inst.activities], dtype=np.int32)
        rank_b = np.empty(n, dtype=np.int32)
        for pos, u in enumerate(order_b):
            rank_b[u] = pos

        for _step in range(n):
            elig = np.where((~placed) & (out_rem == 0))[0]
            u = int(elig[np.argmin(rank_b[elig])])
            act = inst.activities[u]
            lft = horizon
            for v, ltype, lag in act.succs:
                if ltype == "FS":
                    cand = int(s_b[v]) - lag
                elif ltype == "SS":
                    cand = int(s_b[v]) - lag + act.dur
                elif ltype == "FF":
                    cand = int(f_b[v]) - lag
                else:
                    cand = int(f_b[v]) - lag + act.dur
                if cand < lft:
                    lft = cand
            lft = min(horizon, lft)
            d = act.dur
            if d == 0 or R == 0 or not act.req.any():
                fin = lft
            else:
                req = act.req
                fin = lft
                while fin - d >= 0:
                    window = usage_b[fin - d : fin]
                    exceed = window + req[None, :] > caps[None, :]
                    if not exceed.any():
                        break
                    bad_rows = np.where(exceed.any(axis=1))[0]
                    fin = (fin - d) + int(bad_rows[0])
                if fin - d < 0:
                    return best_s, best_f, best_ms
                usage_b[fin - d : fin] += req
            f_b[u] = fin
            s_b[u] = fin - d
            placed[u] = True
            for p, _, _ in act.preds:
                out_rem[p] -= 1

        # Forward pass ordered by increasing backward start times
        order_f = list(np.argsort(s_b, kind="mergesort"))
        s_new, f_new, ms_new = decode_ssgs(inst, order_f)
        if ms_new < best_ms:
            best_s, best_f, best_ms = s_new, f_new, ms_new
        else:
            break

    return best_s, best_f, best_ms


def verify_schedule(inst: ScheduleInstance, starts: np.ndarray, finishes: np.ndarray) -> dict:
    """Strictly verify precedence feasibility and zero resource overload."""
    n = inst.n_act
    R = inst.n_res
    prec_violations = 0
    for u, act in enumerate(inst.activities):
        if int(finishes[u] - starts[u]) != act.dur:
            prec_violations += 1
        for p, ltype, lag in act.preds:
            if ltype == "FS" and starts[u] < finishes[p] + lag:
                prec_violations += 1
            elif ltype == "SS" and starts[u] < starts[p] + lag:
                prec_violations += 1
            elif ltype == "FF" and finishes[u] < finishes[p] + lag:
                prec_violations += 1
            elif ltype == "SF" and finishes[u] < starts[p] + lag:
                prec_violations += 1

    makespan = int(finishes.max()) if n > 0 else 0
    usage = np.zeros((max(1, makespan), R), dtype=np.int32)
    for u, act in enumerate(inst.activities):
        if act.dur > 0 and act.req.any():
            usage[starts[u] : finishes[u]] += act.req
    overload = int(np.maximum(0, usage - inst.capacities[None, :]).sum())
    peak_ratio = float((usage / np.maximum(1, inst.capacities[None, :])).max()) if R > 0 else 0.0
    return {
        "makespan": makespan,
        "prec_violations": prec_violations,
        "overload_res_days": overload,
        "peak_util_ratio": round(peak_ratio, 3),
        "feasible": prec_violations == 0 and overload == 0,
    }


def extract_activity_features(inst: ScheduleInstance) -> np.ndarray:
    """Static 10-dim activity features normalized to [0, 1] per instance."""
    n = inst.n_act
    R = inst.n_res
    feats = np.zeros((n, 10), dtype=np.float32)
    max_dur = max(1.0, float(max((a.dur for a in inst.activities), default=1)))
    cp = max(1.0, float(inst.cp_lb))
    max_succ = max(1.0, float(inst.total_succ_count.max()) if n > 0 else 1.0)
    max_rpw = max(1.0, float(inst.rpw.max()) if n > 0 else 1.0)
    max_direct_succ = max(1.0, float(max((len(a.succs) for a in inst.activities), default=1)))

    # Bottleneck resource scarcity weight
    if R > 0:
        res_load = np.zeros(R, dtype=np.float32)
        for act in inst.activities:
            res_load += act.dur * act.req.astype(np.float32)
        scarcity = res_load / np.maximum(1.0, inst.capacities.astype(np.float32) * cp)
        scarcity = scarcity / max(1e-6, float(scarcity.max()))
    else:
        scarcity = np.zeros(0, dtype=np.float32)

    for u, act in enumerate(inst.activities):
        req_ratio = act.req.astype(np.float32) / np.maximum(1.0, inst.capacities.astype(np.float32)) if R > 0 else np.zeros(1)
        feats[u, 0] = act.dur / max_dur
        feats[u, 1] = inst.es[u] / cp
        feats[u, 2] = inst.ls[u] / cp
        feats[u, 3] = inst.lf[u] / cp
        feats[u, 4] = min(1.0, inst.total_float[u] / cp)
        feats[u, 5] = inst.total_succ_count[u] / max_succ
        feats[u, 6] = len(act.succs) / max_direct_succ
        feats[u, 7] = inst.rpw[u] / max_rpw
        feats[u, 8] = float(req_ratio.mean()) if R > 0 else 0.0
        feats[u, 9] = float((req_ratio * scarcity).sum()) if R > 0 else 0.0
    return feats


class RCPSPEnv:
    """Step-by-step RL environment over Serial SGS eligible-activity selection.

    At each step, the agent observes a dynamic feature matrix of shape
    (n_eligible, 14) and selects which eligible activity to schedule next.
    """

    FEAT_DIM = 14

    def __init__(self, inst: ScheduleInstance, baseline_makespan: Optional[int] = None):
        self.inst = inst
        self.static_feats = extract_activity_features(inst)
        self.baseline_ms = baseline_makespan or max(inst.cp_lb, inst.rc_lb)
        self.max_horizon = max(16, int(sum(a.dur for a in inst.activities)) + 16)
        self.reset()

    def reset(self) -> Tuple[np.ndarray, np.ndarray]:
        n = self.inst.n_act
        R = self.inst.n_res
        self.usage = np.zeros((self.max_horizon, R), dtype=np.int32)
        self.starts = np.zeros(n, dtype=np.int32)
        self.finishes = np.zeros(n, dtype=np.int32)
        self.scheduled = np.zeros(n, dtype=bool)
        self.in_rem = np.array([len(a.preds) for a in self.inst.activities], dtype=np.int32)
        self.cur_makespan = 0
        self.step_count = 0
        self.order: List[int] = []
        return self._get_obs()

    def _earliest_feasible_start(self, u: int) -> Tuple[int, int]:
        act = self.inst.activities[u]
        est = 0
        for p, ltype, lag in act.preds:
            if ltype == "FS":
                cand = int(self.finishes[p]) + lag
            elif ltype == "SS":
                cand = int(self.starts[p]) + lag
            elif ltype == "FF":
                cand = int(self.finishes[p]) + lag - act.dur
            else:
                cand = int(self.starts[p]) + lag - act.dur
            if cand > est:
                est = cand
        est = max(0, est)
        d = act.dur
        R = self.inst.n_res
        if d == 0 or R == 0 or not act.req.any():
            return est, 0
        req = act.req
        caps = self.inst.capacities
        t = est
        while True:
            if t + d >= self.usage.shape[0]:
                self.usage = np.vstack([self.usage, np.zeros_like(self.usage)])
            window = self.usage[t : t + d]
            exceed = window + req[None, :] > caps[None, :]
            if not exceed.any():
                break
            bad_rows = np.where(exceed.any(axis=1))[0]
            t += int(bad_rows[-1]) + 1
        return t, t - est

    def _get_obs(self) -> Tuple[np.ndarray, np.ndarray]:
        eligible = np.where((~self.scheduled) & (self.in_rem == 0))[0]
        if len(eligible) == 0:
            return eligible, np.zeros((0, self.FEAT_DIM), dtype=np.float32)

        cp = max(1.0, float(self.inst.cp_lb))
        prog = self.step_count / max(1.0, float(self.inst.n_act))
        feats = np.zeros((len(eligible), self.FEAT_DIM), dtype=np.float32)
        self._cached_starts: Dict[int, int] = {}
        for k, u in enumerate(eligible):
            t_start, res_delay = self._earliest_feasible_start(int(u))
            self._cached_starts[int(u)] = t_start
            feats[k, :10] = self.static_feats[u]
            feats[k, 10] = t_start / cp
            feats[k, 11] = min(1.0, res_delay / cp)
            feats[k, 12] = max(0.0, (t_start + self.inst.activities[u].dur - self.cur_makespan) / cp)
            feats[k, 13] = prog
        return eligible, feats

    def step(self, action_idx_in_eligible: int, eligible: np.ndarray) -> Tuple[Tuple[np.ndarray, np.ndarray], float, bool, dict]:
        u = int(eligible[action_idx_in_eligible])
        act = self.inst.activities[u]
        t = self._cached_starts.get(u)
        if t is None:
            t, _ = self._earliest_feasible_start(u)
        d = act.dur
        if d > 0 and self.inst.n_res > 0 and act.req.any():
            if t + d >= self.usage.shape[0]:
                self.usage = np.vstack([self.usage, np.zeros_like(self.usage)])
            self.usage[t : t + d] += act.req

        self.starts[u] = t
        self.finishes[u] = t + d
        self.scheduled[u] = True
        self.order.append(u)
        self.step_count += 1
        for v, _, _ in act.succs:
            self.in_rem[v] -= 1

        prev_ms = self.cur_makespan
        self.cur_makespan = max(self.cur_makespan, t + d)
        done = self.step_count >= self.inst.n_act

        # Dense makespan increment shaping + terminal bonus relative to baseline
        reward = -float(self.cur_makespan - prev_ms) / max(1.0, float(self.baseline_ms))
        info: dict = {}
        if done:
            # Apply FBI for final makespan check while keeping pure RL makespan visible
            s_fbi, f_fbi, ms_fbi = forward_backward_improvement(self.inst, self.starts, self.finishes, passes=2)
            reward += float(self.baseline_ms - self.cur_makespan) / max(1.0, float(self.baseline_ms))
            info = {
                "raw_makespan": int(self.cur_makespan),
                "fbi_makespan": int(ms_fbi),
                "starts": self.starts.copy(),
                "finishes": self.finishes.copy(),
                "fbi_starts": s_fbi,
                "fbi_finishes": f_fbi,
            }
        return self._get_obs(), reward, done, info
