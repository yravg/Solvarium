#!/usr/bin/env python3
"""Solvarium Solver Plugin (solvarium.solver.v1) — Pure Python 3 Stdlib SSGS.

Reads one solvarium.solver.v1 request JSON object from stdin and writes one
solvarium.solver.v1 response JSON object to stdout. Zero third-party packages
are required. Optional extension hooks for OR-Tools, SciPy, PuLP, and PyTorch
are shown in `try_optional_backend`.
"""
from __future__ import annotations

import json
import math
import random
import sys
import time
from collections import defaultdict, deque
from typing import Any, Dict, List, Optional, Tuple


def _topological_order(activities: List[Dict[str, Any]]) -> List[str]:
    ids = [a["id"] for a in activities]
    id_set = set(ids)
    indeg: Dict[str, int] = {aid: 0 for aid in ids}
    succs: Dict[str, List[str]] = defaultdict(list)
    for act in activities:
        aid = act["id"]
        for pred in act.get("predecessors") or []:
            pid = pred.get("id")
            if pid in id_set:
                succs[pid].append(aid)
                indeg[aid] += 1
    q = deque(aid for aid in ids if indeg[aid] == 0)
    order: List[str] = []
    while q:
        u = q.popleft()
        order.append(u)
        for v in succs[u]:
            indeg[v] -= 1
            if indeg[v] == 0:
                q.append(v)
    if len(order) != len(ids):
        raise ValueError("Precedence graph contains a cycle.")
    return order


def _cpm_bounds(
    activities: List[Dict[str, Any]], topo: List[str]
) -> Tuple[Dict[str, float], Dict[str, float]]:
    by_id = {a["id"]: a for a in activities}
    es: Dict[str, float] = {aid: 0.0 for aid in topo}
    ef: Dict[str, float] = {}
    for aid in topo:
        act = by_id[aid]
        dur = float(act.get("duration", 0.0))
        start = 0.0
        for pred in act.get("predecessors") or []:
            pid = pred["id"]
            if pid not in ef:
                continue
            ptype = (pred.get("type") or "FS").upper()
            lag = float(pred.get("lag", 0.0))
            if ptype == "FS":
                start = max(start, ef[pid] + lag)
            elif ptype == "SS":
                start = max(start, es[pid] + lag)
            elif ptype == "FF":
                start = max(start, ef[pid] + lag - dur)
            elif ptype == "SF":
                start = max(start, es[pid] + lag - dur)
        es[aid] = max(0.0, start)
        ef[aid] = es[aid] + dur

    horizon = max(ef.values(), default=0.0)
    lf: Dict[str, float] = {aid: horizon for aid in topo}
    ls: Dict[str, float] = {}
    for aid in reversed(topo):
        act = by_id[aid]
        dur = float(act.get("duration", 0.0))
        ls[aid] = lf[aid] - dur
        for pred in act.get("predecessors") or []:
            pid = pred["id"]
            if pid not in lf:
                continue
            ptype = (pred.get("type") or "FS").upper()
            lag = float(pred.get("lag", 0.0))
            p_dur = float(by_id[pid].get("duration", 0.0))
            if ptype == "FS":
                lf[pid] = min(lf[pid], ls[aid] - lag)
            elif ptype == "SS":
                lf[pid] = min(lf[pid], ls[aid] - lag + p_dur)
            elif ptype == "FF":
                lf[pid] = min(lf[pid], lf[aid] - lag)
            elif ptype == "SF":
                lf[pid] = min(lf[pid], lf[aid] - lag + p_dur)
    return es, lf


def _resource_fits(
    usage: Dict[str, List[Tuple[float, float, float]]],
    caps: Dict[str, float],
    reqs: List[Dict[str, Any]],
    start: float,
    finish: float,
) -> Tuple[bool, float]:
    if finish <= start or not reqs:
        return True, start
    eps = 1e-9
    for req in reqs:
        rid = req["id"]
        need = float(req.get("units", 0.0))
        if need <= 0.0:
            continue
        cap = caps.get(rid, math.inf)
        if need > cap + eps:
            raise ValueError(f"Resource {rid} demand ({need}) exceeds capacity ({cap}).")
        intervals = usage[rid]
        if not intervals:
            continue
        # Check all event points in [start, finish)
        points = {start}
        for s0, f0, _ in intervals:
            if f0 > start + eps and s0 < finish - eps:
                if s0 >= start:
                    points.add(s0)
        for pt in sorted(points):
            used = 0.0
            earliest_release = finish
            for s0, f0, u0 in intervals:
                if s0 <= pt + eps and f0 > pt + eps:
                    used += u0
                    if f0 < earliest_release:
                        earliest_release = f0
            if used + need > cap + eps:
                return False, max(earliest_release, pt + 1e-6)
    return True, start


def solve_ssgs(request: Dict[str, Any]) -> Dict[str, Any]:
    t0 = time.perf_counter()
    project = request["project"]
    activities: List[Dict[str, Any]] = project.get("activities") or []
    resources: List[Dict[str, Any]] = project.get("resources") or []
    seed = int(request.get("seed", 42))
    options = request.get("options") or {}
    rule = str(options.get("priorityRule", "LFT")).upper()

    caps: Dict[str, float] = {r["id"]: float(r["capacity"]) for r in resources}
    by_id = {a["id"]: a for a in activities}
    topo = _topological_order(activities)
    es, lf = _cpm_bounds(activities, topo)

    succ_count: Dict[str, int] = {a["id"]: 0 for a in activities}
    preds_map: Dict[str, List[Dict[str, Any]]] = {}
    for act in activities:
        aid = act["id"]
        preds = act.get("predecessors") or []
        preds_map[aid] = preds
        for p in preds:
            if p["id"] in succ_count:
                succ_count[p["id"]] += 1

    rng = random.Random(seed)
    tie_break = {aid: rng.random() for aid in topo}

    def priority_key(aid: str) -> Tuple[float, float, str]:
        dur = float(by_id[aid].get("duration", 0.0))
        if rule == "EST":
            return (es[aid], tie_break[aid], aid)
        if rule == "SPT":
            return (dur, tie_break[aid], aid)
        if rule == "MTS":
            return (-float(succ_count[aid]), tie_break[aid], aid)
        return (lf[aid], tie_break[aid], aid)

    scheduled: Dict[str, Tuple[float, float]] = {}
    usage: Dict[str, List[Tuple[float, float, float]]] = defaultdict(list)
    remaining = set(topo)

    while remaining:
        eligible = [
            aid
            for aid in remaining
            if all(p["id"] in scheduled for p in preds_map[aid] if p["id"] in by_id)
        ]
        if not eligible:
            raise ValueError("Unable to find eligible activity (cyclic dependencies).")
        eligible.sort(key=priority_key)
        aid = eligible[0]
        remaining.remove(aid)

        act = by_id[aid]
        dur = float(act.get("duration", 0.0))
        earliest = 0.0
        for pred in preds_map[aid]:
            pid = pred["id"]
            if pid not in scheduled:
                continue
            ps, pf = scheduled[pid]
            ptype = (pred.get("type") or "FS").upper()
            lag = float(pred.get("lag", 0.0))
            if ptype == "FS":
                earliest = max(earliest, pf + lag)
            elif ptype == "SS":
                earliest = max(earliest, ps + lag)
            elif ptype == "FF":
                earliest = max(earliest, pf + lag - dur)
            elif ptype == "SF":
                earliest = max(earliest, ps + lag - dur)

        start = max(0.0, earliest)
        reqs = act.get("resources") or []
        while True:
            ok, next_t = _resource_fits(usage, caps, reqs, start, start + dur)
            if ok:
                break
            start = max(next_t, start + 1e-6)

        finish = start + dur
        scheduled[aid] = (start, finish)
        if dur > 0.0:
            for req in reqs:
                units = float(req.get("units", 0.0))
                if units > 0.0:
                    usage[req["id"]].append((start, finish, units))

    schedule_out = [
        {"id": a["id"], "start": scheduled[a["id"]][0], "finish": scheduled[a["id"]][1]}
        for a in activities
    ]
    makespan = max((item["finish"] for item in schedule_out), default=0.0)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "protocol": "solvarium.solver.v1",
        "requestId": str(request.get("requestId", "req-0")),
        "status": "ok",
        "solver": {
            "id": "python-ssgs",
            "name": "Python SSGS Priority-Rule Solver",
            "version": "1.0.0",
            "language": "python",
            "transport": "stdio",
        },
        "solverDurationMs": round(elapsed_ms, 3),
        "schedule": schedule_out,
        "metrics": {
            "makespan": makespan,
            "objectiveValue": makespan,
            "iterations": len(schedule_out),
            "priorityRule": rule,
            "seed": seed,
        },
        "warnings": [],
    }


def try_optional_backend(request: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Optional hook for external Python libraries (OR-Tools, SciPy, PuLP, PyTorch).

    To plug in a custom CP-SAT / MILP / ML policy, set `options.backend` to
    "ortools", "scipy", "pulp", or "torch" and install the corresponding package.
    When unset or unavailable, this plugin falls back cleanly to pure-stdlib SSGS.
    """
    backend = str((request.get("options") or {}).get("backend", "stdlib")).lower()
    if backend == "ortools":
        # Example hook:
        # from ortools.sat.python import cp_model
        # model = cp_model.CpModel(); ...
        return None
    if backend in ("scipy", "pulp", "torch"):
        return None
    return None


def main() -> int:
    raw = sys.stdin.read()
    if not raw.strip():
        sys.stderr.write("Expected solvarium.solver.v1 JSON on stdin.\n")
        return 2
    request = json.loads(raw)
    if request.get("protocol") != "solvarium.solver.v1":
        out = {
            "protocol": "solvarium.solver.v1",
            "requestId": str(request.get("requestId", "req-0")),
            "status": "error",
            "schedule": [],
            "error": "Unsupported protocol version.",
        }
        sys.stdout.write(json.dumps(out))
        return 0
    try:
        result = try_optional_backend(request) or solve_ssgs(request)
    except Exception as exc:
        result = {
            "protocol": "solvarium.solver.v1",
            "requestId": str(request.get("requestId", "req-0")),
            "status": "infeasible",
            "schedule": [],
            "error": str(exc),
        }
    sys.stdout.write(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
