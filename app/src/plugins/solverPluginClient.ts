// Solvarium Solver Plugin Client (solvarium.solver.v1)
// Handles zero-install browser solver execution, client-side schedule verification,
// and server API calls to /api/plugins/solver/list and /api/plugins/solver/run.

export interface SolverPluginDescriptor {
  protocol?: string;
  id: string;
  name: string;
  version?: string;
  language?: string;
  transport?: string;
  enabled?: boolean;
  industries?: string[];
}

export interface SolverScheduleItem {
  id: string;
  start: number;
  finish: number;
}

export interface SolverVerificationViolation {
  kind: string;
  activityId?: string;
  predecessorId?: string;
  resourceId?: string;
  time?: number;
  message: string;
}

export interface SolverVerificationResult {
  feasible: boolean;
  violations: SolverVerificationViolation[];
  kpis: {
    makespan: number;
    activityCount: number;
    criticalCount: number;
    peakUtilizationPct: number;
  };
}

export const SOLVER_PROTOCOL = 'solvarium.solver.v1';
const EPS = 1e-6;

let wasmPkg: Record<string, () => Promise<any>> = {};
try { wasmPkg = (import.meta as any).glob('../engine/wasm/pkg/solvarium_wasm.js'); } catch { /* Node: use setWasmSolverModule(mod) */ }
let cachedWasmMod: any = null;
let wasmLoadPromise: Promise<any> | null = null;

export function setWasmSolverModule(mod: any): void {
  cachedWasmMod = mod || null;
}

async function getWasmSolverModule(): Promise<any> {
  if (cachedWasmMod) return cachedWasmMod;
  if (!wasmLoadPromise) {
    const imp = Object.values(wasmPkg)[0];
    wasmLoadPromise = !imp
      ? Promise.resolve(null)
      : imp()
          .then(async (m: any) => {
            if (typeof m.default === 'function') await m.default();
            cachedWasmMod = m;
            return m;
          })
          .catch(() => null);
  }
  return wasmLoadPromise;
}

function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function topoOrder(activities: any[]): string[] {
  const ids: string[] = activities.map((a) => a.id);
  const idSet = new Set(ids);
  const indeg = new Map<string, number>(ids.map((id) => [id, 0]));
  const succs = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const act of activities) {
    for (const p of act.predecessors || []) {
      if (idSet.has(p.id)) {
        succs.get(p.id)!.push(act.id);
        indeg.set(act.id, indeg.get(act.id)! + 1);
      }
    }
  }
  const q = ids.filter((id) => indeg.get(id) === 0);
  const out: string[] = [];
  for (let i = 0; i < q.length; i++) {
    const u = q[i];
    out.push(u);
    for (const v of succs.get(u)!) {
      const next = indeg.get(v)! - 1;
      indeg.set(v, next);
      if (next === 0) q.push(v);
    }
  }
  if (out.length !== ids.length) throw new Error('Precedence graph contains a cycle.');
  return out;
}

function solveSsgsLocal(request: any, solverMeta: any) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const project = request.project;
  const activities: any[] = project.activities || [];
  const resources: any[] = project.resources || [];
  const seed = Number.isFinite(Number(request.seed)) ? Number(request.seed) : 42;
  const rule = String((request.options && request.options.priorityRule) || 'LFT').toUpperCase();

  const caps = new Map<string, number>(resources.map((r) => [r.id, Number(r.capacity)]));
  const byId = new Map<string, any>(activities.map((a) => [a.id, a]));
  const topo = topoOrder(activities);

  const es = new Map<string, number>();
  const ef = new Map<string, number>();
  for (const aid of topo) {
    const act = byId.get(aid);
    const dur = Number(act.duration || 0);
    let s = 0;
    for (const p of act.predecessors || []) {
      if (!ef.has(p.id)) continue;
      const rel = String(p.type || 'FS').toUpperCase();
      const lag = Number(p.lag || 0);
      if (rel === 'SS') s = Math.max(s, es.get(p.id)! + lag);
      else if (rel === 'FF') s = Math.max(s, ef.get(p.id)! + lag - dur);
      else if (rel === 'SF') s = Math.max(s, es.get(p.id)! + lag - dur);
      else s = Math.max(s, ef.get(p.id)! + lag);
    }
    const start = Math.max(0, s);
    es.set(aid, start);
    ef.set(aid, start + dur);
  }
  let horizon = 0;
  for (const v of ef.values()) if (v > horizon) horizon = v;
  const lf = new Map<string, number>(topo.map((id) => [id, horizon]));
  for (let i = topo.length - 1; i >= 0; i--) {
    const aid = topo[i];
    const act = byId.get(aid);
    const dur = Number(act.duration || 0);
    const ls = lf.get(aid)! - dur;
    for (const p of act.predecessors || []) {
      if (!lf.has(p.id)) continue;
      const rel = String(p.type || 'FS').toUpperCase();
      const lag = Number(p.lag || 0);
      const pDur = Number(byId.get(p.id).duration || 0);
      if (rel === 'SS') lf.set(p.id, Math.min(lf.get(p.id)!, ls - lag + pDur));
      else if (rel === 'FF') lf.set(p.id, Math.min(lf.get(p.id)!, lf.get(aid)! - lag));
      else if (rel === 'SF') lf.set(p.id, Math.min(lf.get(p.id)!, lf.get(aid)! - lag + pDur));
      else lf.set(p.id, Math.min(lf.get(p.id)!, ls - lag));
    }
  }

  const succCount = new Map<string, number>(activities.map((a) => [a.id, 0]));
  for (const act of activities) {
    for (const p of act.predecessors || []) {
      if (succCount.has(p.id)) succCount.set(p.id, succCount.get(p.id)! + 1);
    }
  }

  const rng = mulberry32(seed);
  const tie = new Map<string, number>(topo.map((id) => [id, rng()]));
  const randomizedTie = Boolean(request.options && request.options.randomizedTieBreak);
  const scoreOf = (aid: string): number => {
    if (rule === 'EST') return es.get(aid)!;
    if (rule === 'SPT') return Number(byId.get(aid).duration || 0);
    if (rule === 'MTS') return -succCount.get(aid)!;
    return lf.get(aid)!;
  };

  const scheduled = new Map<string, { start: number; finish: number }>();
  const usage = new Map<string, Array<{ start: number; finish: number; units: number }>>();
  const remaining = new Set(topo);
  while (remaining.size > 0) {
    const eligible: string[] = [];
    for (const aid of remaining) {
      const preds = byId.get(aid).predecessors || [];
      if (preds.every((p: any) => !byId.has(p.id) || scheduled.has(p.id))) eligible.push(aid);
    }
    eligible.sort((a, b) => {
      const d = scoreOf(a) - scoreOf(b);
      if (d !== 0) return d;
      if (randomizedTie) {
        const t = tie.get(a)! - tie.get(b)!;
        if (t !== 0) return t;
      }
      return a < b ? -1 : a > b ? 1 : 0;
    });
    const aid = eligible[0];
    remaining.delete(aid);
    const act = byId.get(aid);
    const dur = Number(act.duration || 0);
    let start = 0;
    for (const p of act.predecessors || []) {
      if (!scheduled.has(p.id)) continue;
      const ps = scheduled.get(p.id)!;
      const rel = String(p.type || 'FS').toUpperCase();
      const lag = Number(p.lag || 0);
      if (rel === 'SS') start = Math.max(start, ps.start + lag);
      else if (rel === 'FF') start = Math.max(start, ps.finish + lag - dur);
      else if (rel === 'SF') start = Math.max(start, ps.start + lag - dur);
      else start = Math.max(start, ps.finish + lag);
    }
    start = Math.max(0, start);
    const reqs = act.resources || [];
    while (dur > 0 && reqs.length > 0) {
      let conflict: number | null = null;
      const finish = start + dur;
      for (const req of reqs) {
        const need = Number(req.units || 0);
        if (need <= 0) continue;
        const cap = caps.has(req.id) ? caps.get(req.id)! : Infinity;
        if (need > cap + EPS) {
          throw new Error(`Resource ${req.id} demand (${need}) exceeds capacity (${cap}).`);
        }
        const ivs = usage.get(req.id) || [];
        const pts = [start];
        for (const iv of ivs) if (iv.finish > start + EPS && iv.start < finish - EPS && iv.start >= start) pts.push(iv.start);
        pts.sort((a, b) => a - b);
        for (const pt of pts) {
          let used = 0;
          let relT = finish;
          for (const iv of ivs) {
            if (iv.start <= pt + EPS && iv.finish > pt + EPS) {
              used += iv.units;
              if (iv.finish < relT) relT = iv.finish;
            }
          }
          if (used + need > cap + EPS) {
            conflict = Math.max(relT, pt + EPS);
            break;
          }
        }
        if (conflict != null) break;
      }
      if (conflict == null) break;
      start = conflict;
    }
    const finish = start + dur;
    scheduled.set(aid, { start, finish });
    if (dur > 0) {
      for (const req of reqs) {
        const units = Number(req.units || 0);
        if (units > 0) {
          if (!usage.has(req.id)) usage.set(req.id, []);
          usage.get(req.id)!.push({ start, finish, units });
        }
      }
    }
  }

  const schedule: SolverScheduleItem[] = activities.map((a) => ({
    id: a.id,
    start: scheduled.get(a.id)!.start,
    finish: scheduled.get(a.id)!.finish,
  }));
  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return {
    protocol: SOLVER_PROTOCOL,
    requestId: String(request.requestId || 'req-browser'),
    status: 'ok',
    solver: solverMeta,
    solverDurationMs: Math.round(elapsedMs * 1000) / 1000,
    schedule,
    metrics: { makespan: schedule.reduce((m, x) => Math.max(m, x.finish), 0) },
    warnings: [] as string[],
  };
}

export function verifyScheduleClient(project: any, schedule: SolverScheduleItem[] | null | undefined): SolverVerificationResult {
  const violations: SolverVerificationViolation[] = [];
  const acts: any[] = project.activities || [];
  const resources: any[] = project.resources || [];
  const actMap = new Map<string, any>(acts.map((a) => [a.id, a]));
  const capMap = new Map<string, number>(resources.map((r) => [r.id, Number(r.capacity)]));
  const schedMap = new Map<string, SolverScheduleItem>();

  for (const it of schedule || []) {
    if (!actMap.has(it.id)) {
      violations.push({ kind: 'unknown_activity', activityId: it.id, message: `Unknown activity '${it.id}'.` });
      continue;
    }
    if (schedMap.has(it.id)) {
      violations.push({ kind: 'duplicate_activity', activityId: it.id, message: `Duplicate activity '${it.id}'.` });
      continue;
    }
    schedMap.set(it.id, it);
  }

  for (const act of acts) {
    const it = schedMap.get(act.id);
    if (!it) {
      violations.push({ kind: 'missing_activity', activityId: act.id, message: `Missing activity '${act.id}'.` });
      continue;
    }
    if (!Number.isFinite(it.start) || !Number.isFinite(it.finish) || it.start < -EPS || it.finish + EPS < it.start) {
      violations.push({ kind: 'invalid_time', activityId: act.id, message: `Invalid dates for '${act.id}'.` });
      continue;
    }
    if (Math.abs((it.finish - it.start) - Number(act.duration || 0)) > EPS) {
      violations.push({ kind: 'duration_mismatch', activityId: act.id, message: `Duration mismatch for '${act.id}'.` });
    }
  }

  for (const act of acts) {
    const succ = schedMap.get(act.id);
    if (!succ) continue;
    for (const p of act.predecessors || []) {
      const pred = schedMap.get(p.id);
      if (!pred) continue;
      const rel = String(p.type || 'FS').toUpperCase();
      const lag = Number(p.lag || 0);
      const ok = rel === 'SS'
        ? succ.start + EPS >= pred.start + lag
        : rel === 'FF'
          ? succ.finish + EPS >= pred.finish + lag
          : rel === 'SF'
            ? succ.finish + EPS >= pred.start + lag
            : succ.start + EPS >= pred.finish + lag;
      if (!ok) {
        violations.push({ kind: 'precedence_violation', activityId: act.id, predecessorId: p.id, message: `${rel} ${p.id} -> ${act.id} violated.` });
      }
    }
  }

  const byRes = new Map<string, Array<[number, number, number]>>();
  for (const act of acts) {
    const it = schedMap.get(act.id);
    if (!it || it.finish <= it.start + EPS) continue;
    for (const req of act.resources || []) {
      const u = Number(req.units || 0);
      if (u > 0) {
        if (!byRes.has(req.id)) byRes.set(req.id, []);
        byRes.get(req.id)!.push([it.start, it.finish, u]);
      }
    }
  }

  const makespan = (schedule || []).reduce((m, s) => (Number.isFinite(s.finish) ? Math.max(m, s.finish) : m), 0);
  let peakUtil = 0;
  for (const r of resources) {
    const cap = capMap.get(r.id) || 0;
    const ivs = byRes.get(r.id) || [];
    const pts = [...new Set(ivs.map((x) => x[0]))].sort((a, b) => a - b);
    for (const pt of pts) {
      let used = 0;
      for (const [s, f, u] of ivs) if (s <= pt + EPS && f > pt + EPS) used += u;
      if (cap > EPS) peakUtil = Math.max(peakUtil, (used / cap) * 100);
      if (used > cap + EPS) {
        violations.push({ kind: 'resource_overload', resourceId: r.id, time: pt, message: `Resource '${r.id}' overloaded at t=${pt}.` });
      }
    }
  }

  return {
    feasible: violations.length === 0,
    violations,
    kpis: {
      makespan: Math.round(makespan * 1000) / 1000,
      activityCount: acts.length,
      criticalCount: (schedule || []).filter((s) => makespan > 0 && Math.abs(s.finish - makespan) <= EPS).length,
      peakUtilizationPct: Math.round(peakUtil * 10) / 10,
    },
  };
}

export const BUILTIN_BROWSER_PLUGINS: SolverPluginDescriptor[] = [
  {
    protocol: SOLVER_PROTOCOL,
    id: 'browser-js-ssgs',
    name: 'Browser JS Priority-Rule Solver',
    version: '1.0.0',
    language: 'javascript',
    transport: 'browser',
    enabled: true,
    industries: ['construction', 'manufacturing', 'software', 'clinical', 'logistics'],
  },
  {
    protocol: SOLVER_PROTOCOL,
    id: 'wasm-rust-ssgs',
    name: 'Solvarium Rust/WASM SSGS Solver',
    version: '1.0.0',
    language: 'rust',
    transport: 'wasm',
    enabled: true,
    industries: ['construction', 'manufacturing', 'software', 'clinical', 'logistics'],
  },
];

export function buildCleanRoomBenchSchedule(preset = 'riverside-rcpsp') {
  if (preset === 'multi-industry-24') {
    const activities = [];
    for (let i = 1; i <= 24; i++) {
      const preds = [];
      if (i > 1 && i % 4 !== 1) preds.push({ id: `T${i - 1}`, type: 'FS', lag: 0 });
      if (i > 4) preds.push({ id: `T${i - 4}`, type: 'FS', lag: 0 });
      activities.push({
        id: `T${i}`,
        name: `Work Package ${i}`,
        duration: 2 + ((i * 3) % 5),
        predecessors: preds,
        resources: [
          { id: 'CREW', units: 1 + (i % 3) },
          { id: 'EQUIP', units: i % 2 === 0 ? 2 : 1 },
        ],
      });
    }
    return {
      id: 'multi-industry-24',
      name: 'Synthetic Multi-Industry RCPSP (24 activities)',
      unit: 'days',
      resources: [
        { id: 'CREW', name: 'Primary Crew', capacity: 5 },
        { id: 'EQUIP', name: 'Shared Equipment', capacity: 3 },
      ],
      activities,
    };
  }
  return {
    id: 'riverside-depot-rcpsp',
    name: 'Riverside Depot Clean-Room RCPSP (10 activities)',
    unit: 'days',
    resources: [
      { id: 'CIVIL', name: 'Civil Crew', capacity: 4 },
      { id: 'CRANE', name: 'Mobile Crane', capacity: 2 },
    ],
    activities: [
      { id: 'A1', name: 'Site Mobilization', duration: 2, predecessors: [], resources: [{ id: 'CIVIL', units: 2 }] },
      { id: 'A2', name: 'Excavation & Grading', duration: 4, predecessors: [{ id: 'A1', type: 'FS', lag: 0 }], resources: [{ id: 'CIVIL', units: 3 }] },
      { id: 'A3', name: 'Utility Ducting', duration: 3, predecessors: [{ id: 'A1', type: 'FS', lag: 0 }], resources: [{ id: 'CIVIL', units: 2 }] },
      { id: 'A4', name: 'Slab Foundations', duration: 5, predecessors: [{ id: 'A2', type: 'FS', lag: 0 }], resources: [{ id: 'CIVIL', units: 3 }, { id: 'CRANE', units: 1 }] },
      { id: 'A5', name: 'Steel Frame Erection', duration: 4, predecessors: [{ id: 'A4', type: 'FS', lag: 0 }], resources: [{ id: 'CIVIL', units: 2 }, { id: 'CRANE', units: 2 }] },
      { id: 'A6', name: 'Roof & Cladding', duration: 3, predecessors: [{ id: 'A5', type: 'FS', lag: 0 }], resources: [{ id: 'CIVIL', units: 2 }, { id: 'CRANE', units: 1 }] },
      { id: 'A7', name: 'MEP Rough-In', duration: 4, predecessors: [{ id: 'A3', type: 'FS', lag: 0 }, { id: 'A5', type: 'SS', lag: 1 }], resources: [{ id: 'CIVIL', units: 2 }] },
      { id: 'A8', name: 'Depot Paving', duration: 3, predecessors: [{ id: 'A4', type: 'FS', lag: 0 }], resources: [{ id: 'CIVIL', units: 2 }] },
      { id: 'A9', name: 'Commissioning', duration: 2, predecessors: [{ id: 'A6', type: 'FS', lag: 0 }, { id: 'A7', type: 'FS', lag: 0 }], resources: [{ id: 'CIVIL', units: 2 }] },
      { id: 'A10', name: 'Handover Milestone', duration: 0, predecessors: [{ id: 'A8', type: 'FS', lag: 0 }, { id: 'A9', type: 'FS', lag: 0 }], resources: [] },
    ],
  };
}

export async function fetchServerSolverPlugins(baseUrl = '') {
  try {
    const res = await fetch(`${baseUrl}/api/plugins/solver/list`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { serverPluginsEnabled: false, plugins: [...BUILTIN_BROWSER_PLUGINS], status: res.status };
    }
    const data = await res.json();
    const byId = new Map(BUILTIN_BROWSER_PLUGINS.map((p) => [p.id, p]));
    for (const p of data.plugins || []) byId.set(p.id, p);
    return {
      serverPluginsEnabled: Boolean(data.serverPluginsEnabled),
      plugins: [...byId.values()],
      status: res.status,
    };
  } catch (err: any) {
    return {
      serverPluginsEnabled: false,
      plugins: [...BUILTIN_BROWSER_PLUGINS],
      error: String(err && err.message ? err.message : err),
    };
  }
}

async function runWasmSsgsIfAvailable(request: any): Promise<any> {
  try {
    const mod = await getWasmSolverModule();
    if (!mod || typeof mod.solve_plugin_ssgs !== 'function') return null;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const raw = mod.solve_plugin_ssgs(JSON.stringify(request));
    const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    const parsed = JSON.parse(raw);
    return {
      ...parsed,
      solverDurationMs: Math.round(elapsedMs * 1000) / 1000,
    };
  } catch {
    return null;
  }
}

export async function runSolverPluginHeadToHead({
  plugin,
  project,
  seed = 42,
  priorityRule = 'LFT',
  baseUrl = '',
}: {
  plugin?: SolverPluginDescriptor | null;
  project: any;
  seed?: number;
  priorityRule?: string;
  baseUrl?: string;
}) {
  const requestId = `f212-${Date.now()}`;
  const request = {
    protocol: SOLVER_PROTOCOL,
    requestId,
    seed,
    objective: 'makespan',
    options: { priorityRule },
    project,
  };

  if (!plugin || plugin.transport === 'browser' || plugin.transport === 'wasm') {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const wasmBaseline = await runWasmSsgsIfAvailable({
      ...request,
      options: { priorityRule },
    });
    let resp;
    if (plugin && plugin.transport === 'wasm') {
      if (wasmBaseline) {
        resp = wasmBaseline;
      } else {
        resp = solveSsgsLocal(
          { ...request, options: { priorityRule, deterministicTieBreak: true } },
          plugin,
        );
        resp.warnings = [...(resp.warnings || []), 'WASM module unavailable; executed deterministic JS fallback.'];
      }
    } else {
      resp = solveSsgsLocal(request, plugin || BUILTIN_BROWSER_PLUGINS[0]);
    }
    const totalRoundTripMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 1000) / 1000;
    const verification = verifyScheduleClient(project, resp.schedule || []);
    const baselineResp = wasmBaseline || solveSsgsLocal(
      { ...request, options: { priorityRule, deterministicTieBreak: true } },
      {
        id: 'solvarium-js-fallback',
        name: 'Solvarium JS Fallback Baseline',
        version: '1.0.0',
        language: 'javascript',
        transport: 'browser',
      },
    );
    const baseVer = verifyScheduleClient(project, baselineResp.schedule || []);
    return {
      protocol: SOLVER_PROTOCOL,
      requestId,
      plugin: plugin || BUILTIN_BROWSER_PLUGINS[0],
      status: resp.status,
      feasible: verification.feasible && resp.status === 'ok',
      violations: verification.violations,
      kpis: verification.kpis,
      solverDurationMs: resp.solverDurationMs,
      totalRoundTripMs,
      schedule: resp.schedule,
      warnings: resp.warnings || [],
      baseline: {
        solverId: wasmBaseline ? 'solvarium-wasm-baseline' : 'solvarium-js-fallback',
        feasible: baseVer.feasible,
        makespan: baseVer.kpis.makespan,
        durationMs: baselineResp.solverDurationMs,
        kpis: baseVer.kpis,
        schedule: baselineResp.schedule,
      },
    };
  }

  const res = await fetch(`${baseUrl}/api/plugins/solver/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      pluginId: plugin.id,
      compareBaseline: true,
      request,
    }),
  });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) {
    throw new Error(data.error || `Solver plugin failed (HTTP ${res.status}).`);
  }
  return data;
}
