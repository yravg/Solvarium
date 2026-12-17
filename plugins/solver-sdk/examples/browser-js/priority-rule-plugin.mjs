// Solvarium Solver Plugin (solvarium.solver.v1) — Zero-Install Browser / ESM JS SSGS.
// Runs directly in the browser or Node.js with zero dependencies.

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function topologicalOrder(activities) {
  const ids = activities.map((a) => a.id);
  const idSet = new Set(ids);
  const indeg = new Map(ids.map((id) => [id, 0]));
  const succs = new Map(ids.map((id) => [id, []]));
  for (const act of activities) {
    for (const pred of act.predecessors || []) {
      if (idSet.has(pred.id)) {
        succs.get(pred.id).push(act.id);
        indeg.set(act.id, indeg.get(act.id) + 1);
      }
    }
  }
  const queue = ids.filter((id) => indeg.get(id) === 0);
  const order = [];
  for (let i = 0; i < queue.length; i++) {
    const u = queue[i];
    order.push(u);
    for (const v of succs.get(u)) {
      const nextDeg = indeg.get(v) - 1;
      indeg.set(v, nextDeg);
      if (nextDeg === 0) queue.push(v);
    }
  }
  if (order.length !== ids.length) {
    throw new Error('Precedence graph contains a cycle.');
  }
  return order;
}

function computeCpmBounds(activities, topo) {
  const byId = new Map(activities.map((a) => [a.id, a]));
  const es = new Map();
  const ef = new Map();
  for (const aid of topo) {
    const act = byId.get(aid);
    const dur = Number(act.duration || 0);
    let start = 0;
    for (const pred of act.predecessors || []) {
      if (!ef.has(pred.id)) continue;
      const type = String(pred.type || 'FS').toUpperCase();
      const lag = Number(pred.lag || 0);
      if (type === 'FS') start = Math.max(start, ef.get(pred.id) + lag);
      else if (type === 'SS') start = Math.max(start, es.get(pred.id) + lag);
      else if (type === 'FF') start = Math.max(start, ef.get(pred.id) + lag - dur);
      else if (type === 'SF') start = Math.max(start, es.get(pred.id) + lag - dur);
    }
    const s = Math.max(0, start);
    es.set(aid, s);
    ef.set(aid, s + dur);
  }
  let horizon = 0;
  for (const v of ef.values()) if (v > horizon) horizon = v;
  const lf = new Map(topo.map((id) => [id, horizon]));
  const ls = new Map();
  for (let i = topo.length - 1; i >= 0; i--) {
    const aid = topo[i];
    const act = byId.get(aid);
    const dur = Number(act.duration || 0);
    const lStart = lf.get(aid) - dur;
    ls.set(aid, lStart);
    for (const pred of act.predecessors || []) {
      if (!lf.has(pred.id)) continue;
      const type = String(pred.type || 'FS').toUpperCase();
      const lag = Number(pred.lag || 0);
      const pDur = Number(byId.get(pred.id).duration || 0);
      if (type === 'FS') lf.set(pred.id, Math.min(lf.get(pred.id), lStart - lag));
      else if (type === 'SS') lf.set(pred.id, Math.min(lf.get(pred.id), lStart - lag + pDur));
      else if (type === 'FF') lf.set(pred.id, Math.min(lf.get(pred.id), lf.get(aid) - lag));
      else if (type === 'SF') lf.set(pred.id, Math.min(lf.get(pred.id), lf.get(aid) - lag + pDur));
    }
  }
  return { es, lf };
}

function resourceFits(usage, caps, reqs, start, finish) {
  if (finish <= start || !reqs || !reqs.length) return { ok: true, next: start };
  const eps = 1e-9;
  for (const req of reqs) {
    const need = Number(req.units || 0);
    if (need <= 0) continue;
    const cap = caps.has(req.id) ? caps.get(req.id) : Infinity;
    if (need > cap + eps) {
      throw new Error(`Resource ${req.id} demand (${need}) exceeds capacity (${cap}).`);
    }
    const intervals = usage.get(req.id) || [];
    if (!intervals.length) continue;
    const points = [start];
    for (const iv of intervals) {
      if (iv.finish > start + eps && iv.start < finish - eps && iv.start >= start) {
        points.push(iv.start);
      }
    }
    points.sort((a, b) => a - b);
    for (const pt of points) {
      let used = 0;
      let earliestRelease = finish;
      for (const iv of intervals) {
        if (iv.start <= pt + eps && iv.finish > pt + eps) {
          used += iv.units;
          if (iv.finish < earliestRelease) earliestRelease = iv.finish;
        }
      }
      if (used + need > cap + eps) {
        return { ok: false, next: Math.max(earliestRelease, pt + 1e-6) };
      }
    }
  }
  return { ok: true, next: start };
}

export function solve(request) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!request || request.protocol !== 'solvarium.solver.v1' || !request.project) {
    return {
      protocol: 'solvarium.solver.v1',
      requestId: String((request && request.requestId) || 'req-0'),
      status: 'error',
      schedule: [],
      error: 'Invalid solvarium.solver.v1 request.',
    };
  }
  try {
    const project = request.project;
    const activities = project.activities || [];
    const resources = project.resources || [];
    const seed = Number.isFinite(Number(request.seed)) ? Number(request.seed) : 42;
    const rule = String((request.options && request.options.priorityRule) || 'LFT').toUpperCase();

    const caps = new Map(resources.map((r) => [r.id, Number(r.capacity)]));
    const byId = new Map(activities.map((a) => [a.id, a]));
    const topo = topologicalOrder(activities);
    const { es, lf } = computeCpmBounds(activities, topo);

    const succCount = new Map(activities.map((a) => [a.id, 0]));
    for (const act of activities) {
      for (const p of act.predecessors || []) {
        if (succCount.has(p.id)) succCount.set(p.id, succCount.get(p.id) + 1);
      }
    }

    const rng = mulberry32(seed);
    const tie = new Map(topo.map((id) => [id, rng()]));
    const scoreOf = (aid) => {
      if (rule === 'EST') return es.get(aid);
      if (rule === 'SPT') return Number(byId.get(aid).duration || 0);
      if (rule === 'MTS') return -succCount.get(aid);
      return lf.get(aid);
    };

    const scheduled = new Map();
    const usage = new Map();
    const remaining = new Set(topo);

    while (remaining.size > 0) {
      const eligible = [];
      for (const aid of remaining) {
        const preds = byId.get(aid).predecessors || [];
        if (preds.every((p) => !byId.has(p.id) || scheduled.has(p.id))) {
          eligible.push(aid);
        }
      }
      if (!eligible.length) throw new Error('Cyclic dependencies.');
      eligible.sort((a, b) => {
        const d = scoreOf(a) - scoreOf(b);
        if (d !== 0) return d;
        const t = tie.get(a) - tie.get(b);
        return t !== 0 ? t : a.localeCompare(b);
      });

      const aid = eligible[0];
      remaining.delete(aid);
      const act = byId.get(aid);
      const dur = Number(act.duration || 0);
      let earliest = 0;
      for (const pred of act.predecessors || []) {
        if (!scheduled.has(pred.id)) continue;
        const ps = scheduled.get(pred.id);
        const type = String(pred.type || 'FS').toUpperCase();
        const lag = Number(pred.lag || 0);
        if (type === 'FS') earliest = Math.max(earliest, ps.finish + lag);
        else if (type === 'SS') earliest = Math.max(earliest, ps.start + lag);
        else if (type === 'FF') earliest = Math.max(earliest, ps.finish + lag - dur);
        else if (type === 'SF') earliest = Math.max(earliest, ps.start + lag - dur);
      }

      let start = Math.max(0, earliest);
      const reqs = act.resources || [];
      while (true) {
        const fit = resourceFits(usage, caps, reqs, start, start + dur);
        if (fit.ok) break;
        start = Math.max(fit.next, start + 1e-6);
      }

      const finish = start + dur;
      scheduled.set(aid, { start, finish });
      if (dur > 0) {
        for (const req of reqs) {
          const units = Number(req.units || 0);
          if (units > 0) {
            if (!usage.has(req.id)) usage.set(req.id, []);
            usage.get(req.id).push({ start, finish, units });
          }
        }
      }
    }

    const schedule = activities.map((a) => ({
      id: a.id,
      start: scheduled.get(a.id).start,
      finish: scheduled.get(a.id).finish,
    }));
    const makespan = schedule.reduce((m, s) => Math.max(m, s.finish), 0);
    const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

    return {
      protocol: 'solvarium.solver.v1',
      requestId: String(request.requestId || 'req-0'),
      status: 'ok',
      solver: {
        id: 'browser-js-ssgs',
        name: 'Browser JS Priority-Rule Solver',
        version: '1.0.0',
        language: 'javascript',
        transport: 'browser',
      },
      solverDurationMs: Math.round(elapsedMs * 1000) / 1000,
      schedule,
      metrics: {
        makespan,
        objectiveValue: makespan,
        iterations: schedule.length,
        priorityRule: rule,
        seed,
      },
      warnings: [],
    };
  } catch (err) {
    return {
      protocol: 'solvarium.solver.v1',
      requestId: String(request.requestId || 'req-0'),
      status: 'infeasible',
      schedule: [],
      error: String(err && err.message ? err.message : err),
    };
  }
}

export default solve;
