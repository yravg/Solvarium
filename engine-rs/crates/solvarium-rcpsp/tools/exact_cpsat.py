"""Exact RCPSP certificates with OR-Tools CP-SAT (Apache-2.0), independent of the Rust search.

  python3 -I exact_cpsat.py <seconds-per-instance> <out.jsonl> <file-or-dir>...

For every PSPLIB .sm or RCPLIB .rcp file: a time-indexed-free CP model (interval variables, one cumulative
constraint per resource, end-to-start precedences), minimise the makespan. Each line gives the solver status,
the best makespan found and the solver's proven lower bound; status OPTIMAL means bound == makespan, a proof
of optimality by the solver's search. The returned schedule is re-checked here by an event sweep before it is
written. Gurobi or any MIP solver can replace CP-SAT: the claim is only "optimal" when the solver proves it.
"""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor


def parse(path):
    text = open(path).read()
    if path.endswith('.rcp'):
        t = list(map(int, text.split()))
        n, k = t[0], t[1]
        cap, i = t[2:2 + k], 2 + k
        dur, req, succ = [], [], []
        for _ in range(n):
            dur.append(t[i]); req.append(t[i + 1:i + 1 + k]); c = t[i + 1 + k]
            succ.append([s - 1 for s in t[i + 2 + k:i + 2 + k + c]]); i += 2 + k + c
        return n, k, cap, dur, req, succ
    lines = text.splitlines()
    n = int(next(l for l in lines if 'jobs (incl. supersource/sink' in l).rsplit(':', 1)[1])
    pr = next(i for i, l in enumerate(lines) if l.strip().startswith('PRECEDENCE RELATIONS:'))
    rq = next(i for i, l in enumerate(lines) if l.strip().startswith('REQUESTS/DURATIONS:'))
    ra = next(i for i, l in enumerate(lines) if l.strip().startswith('RESOURCEAVAILABILITIES:'))
    succ = [[] for _ in range(n)]
    for l in lines[pr + 2:pr + 2 + n]:
        v = list(map(int, l.split())); succ[v[0] - 1] = [s - 1 for s in v[3:]]
    cap = list(map(int, lines[ra + 2].split())); k = len(cap)
    dur, req = [0] * n, [[0] * k for _ in range(n)]
    for l in lines[rq + 3:rq + 3 + n]:
        v = list(map(int, l.split())); dur[v[0] - 1] = v[2]; req[v[0] - 1] = v[3:3 + k]
    return n, k, cap, dur, req, succ


def check(n, k, cap, dur, req, succ, s):
    for i in range(n):
        if s[i] < 0 or any(s[j] < s[i] + dur[i] for j in succ[i]):
            return False
    for r in range(k):
        ev = sorted([(s[i], req[i][r]) for i in range(n) if dur[i] and req[i][r]] +
                    [(s[i] + dur[i], -req[i][r]) for i in range(n) if dur[i] and req[i][r]])
        used = 0
        for _, d in ev:
            used += d
            if used > cap[r]:
                return False
    return True


def solve(arg):
    path, secs = arg
    from ortools.sat.python import cp_model
    n, k, cap, dur, req, succ = parse(path)
    h = sum(dur)
    m = cp_model.CpModel()
    st = [m.NewIntVar(0, h, f's{i}') for i in range(n)]
    iv = [m.NewFixedSizeIntervalVar(st[i], dur[i], f'i{i}') for i in range(n)]
    for i in range(n):
        for j in succ[i]:
            m.Add(st[j] >= st[i] + dur[i])
    for r in range(k):
        idx = [i for i in range(n) if req[i][r] > 0 and dur[i] > 0]
        if idx:
            m.AddCumulative([iv[i] for i in idx], [req[i][r] for i in idx], cap[r])
    mk = m.NewIntVar(0, h, 'mk')
    for i in range(n):
        m.Add(mk >= st[i] + dur[i])
    m.Minimize(mk)
    sv = cp_model.CpSolver()
    sv.parameters.max_time_in_seconds = secs
    sv.parameters.num_workers = 2
    sv.parameters.random_seed = 12
    status = sv.Solve(m)
    out = {'file': os.path.basename(path), 'dir': os.path.basename(os.path.dirname(path)), 'status': sv.StatusName(status)}
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        s = [sv.Value(x) for x in st]
        out.update(makespan=max(s[i] + dur[i] for i in range(n)), bound=int(sv.BestObjectiveBound()), checked=check(n, k, cap, dur, req, succ, s))
    return out


if __name__ == '__main__':
    secs, out_path, targets = float(sys.argv[1]), sys.argv[2], sys.argv[3:]
    files = []
    for t in targets:
        if os.path.isdir(t):
            files += sorted(os.path.join(t, f) for f in os.listdir(t) if (f.endswith('.sm') or f.endswith('.rcp')) and not f.startswith('._'))
        else:
            files.append(t)
    with ProcessPoolExecutor(max_workers=max(1, (os.cpu_count() or 2) // 2)) as ex, open(out_path, 'w') as fo:
        for r in ex.map(solve, [(f, secs) for f in files]):
            fo.write(json.dumps(r) + '\n'); fo.flush()
    print('done', len(files))
