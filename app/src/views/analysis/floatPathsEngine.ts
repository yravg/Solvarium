export type FloatPathOrderBy = 'TotalFloat' | 'FreeFloat';

export interface FloatPathLinkInput {
  id: string;
  type?: string;
  lag?: number;
}

export interface FloatPathSegmentInput {
  start: number;
  finish: number;
}

export interface FloatPathActivityInput {
  id: string;
  name?: string;
  dur?: number;
  preds?: FloatPathLinkInput[];
  es?: number;
  ef?: number;
  ls?: number;
  lf?: number;
  tf?: number;
  ff?: number;
  status?: string;
  segments?: FloatPathSegmentInput[];
}

export interface FloatPathRequest {
  activities: FloatPathActivityInput[];
  maxPaths: number;
  orderBy: FloatPathOrderBy;
  targetId?: string | null;
  dataDate?: number;
}

export interface FloatPathNode {
  id: string;
  name: string;
  es: number;
  ef: number;
  ls: number;
  lf: number;
  tf: number;
  ff: number;
  drivingPredId: string | null;
  linkType: string | null;
  lag: number;
}

export interface RankedFloatPath {
  pathNo: number;
  totalFloat: number;
  freeFloat: number;
  start: number;
  finish: number;
  duration: number;
  critical: boolean;
  activityIds: string[];
  nodes: FloatPathNode[];
}

export interface FloatPathResult {
  ok: boolean;
  projectFinish: number;
  targetId: string | null;
  orderBy: FloatPathOrderBy;
  paths: RankedFloatPath[];
  activityPathMap: Record<string, number>;
  error: string | null;
  engine: 'rust-wasm' | 'ts-fallback';
}

export interface ProjectLikeForFloatPaths {
  dataDate?: number;
  activities?: Array<{
    id: string;
    name?: string;
    dur?: number;
    status?: string;
    preds?: Array<{ id: string; type?: string; lag?: number }>;
    segments?: Array<{ start: number; finish: number }>;
  }>;
}

export interface CpmLikeForFloatPaths {
  ES?: Record<string, number>;
  EF?: Record<string, number>;
  LS?: Record<string, number>;
  LF?: Record<string, number>;
  TF?: Record<string, number>;
  FF?: Record<string, number>;
  S?: Record<string, number>;
  F?: Record<string, number>;
}

interface WasmFloatPathsModule {
  compute_float_paths?: (input: string) => string;
}

export interface FloatPathHighlightState {
  pathNo: number | null;
  activityIds: string[];
}

let activeHighlight: FloatPathHighlightState = { pathNo: null, activityIds: [] };
const highlightListeners = new Set<() => void>();

export function getHighlightedFloatPath(): FloatPathHighlightState {
  return activeHighlight;
}

export function setHighlightedFloatPath(pathNo: number | null, activityIds: string[]): void {
  activeHighlight = { pathNo, activityIds: pathNo === null ? [] : activityIds.slice() };
  highlightListeners.forEach((fn) => fn());
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ops-float-path-highlight', { detail: activeHighlight }));
  }
}

export function subscribeHighlightedFloatPath(listener: () => void): () => void {
  highlightListeners.add(listener);
  return () => {
    highlightListeners.delete(listener);
  };
}

let cachedWasm: WasmFloatPathsModule | null = null;

export function registerFloatPathsWasm(mod: WasmFloatPathsModule | null): void {
  cachedWasm = mod;
}

function getLoadedWasm(): WasmFloatPathsModule | null {
  if (cachedWasm && typeof cachedWasm.compute_float_paths === 'function') return cachedWasm;
  const g = globalThis as Record<string, unknown>;
  const maybe = g.__SOLVARIUM_WASM__ as WasmFloatPathsModule | undefined;
  if (maybe && typeof maybe.compute_float_paths === 'function') return maybe;
  return null;
}

export function buildFloatPathRequest(
  project: ProjectLikeForFloatPaths | null | undefined,
  cpm: CpmLikeForFloatPaths | null | undefined,
  options: { maxPaths?: number; orderBy?: FloatPathOrderBy; targetId?: string | null } = {},
): FloatPathRequest {
  const acts = project?.activities || [];
  const dataDate = typeof project?.dataDate === 'number' && Number.isFinite(project.dataDate) ? Math.round(project.dataDate) : 0;
  const activities: FloatPathActivityInput[] = acts.map((a) => {
    const es = cpm?.ES?.[a.id] ?? cpm?.S?.[a.id];
    const ef = cpm?.EF?.[a.id] ?? cpm?.F?.[a.id];
    const ls = cpm?.LS?.[a.id];
    const lf = cpm?.LF?.[a.id];
    const tf = cpm?.TF?.[a.id];
    const ff = cpm?.FF?.[a.id];
    return {
      id: a.id,
      name: a.name || a.id,
      dur: Math.max(0, Math.round(Number(a.dur || 0))),
      preds: (a.preds || []).map((p) => ({
        id: p.id,
        type: p.type || 'FS',
        lag: Math.round(Number(p.lag || 0)),
      })),
      ...(typeof es === 'number' && Number.isFinite(es) ? { es: Math.round(es) } : {}),
      ...(typeof ef === 'number' && Number.isFinite(ef) ? { ef: Math.round(ef) } : {}),
      ...(typeof ls === 'number' && Number.isFinite(ls) ? { ls: Math.round(ls) } : {}),
      ...(typeof lf === 'number' && Number.isFinite(lf) ? { lf: Math.round(lf) } : {}),
      ...(typeof tf === 'number' && Number.isFinite(tf) ? { tf: Math.round(tf) } : {}),
      ...(typeof ff === 'number' && Number.isFinite(ff) ? { ff: Math.round(ff) } : {}),
      ...(a.status ? { status: a.status } : {}),
      ...(Array.isArray(a.segments) && a.segments.length >= 2
        ? {
            segments: a.segments.map((s) => ({
              start: Math.round(Number(s.start)),
              finish: Math.round(Number(s.finish)),
            })),
          }
        : {}),
    };
  });
  return {
    activities,
    maxPaths: Math.max(1, Math.min(50, Math.round(options.maxPaths ?? 10))),
    orderBy: options.orderBy ?? 'TotalFloat',
    targetId: options.targetId || null,
    dataDate,
  };
}

interface InternalEdge {
  from: number;
  to: number;
  kind: 'FS' | 'SS' | 'FF' | 'SF';
  lag: number;
}

function parseLinkKind(raw?: string): 'FS' | 'SS' | 'FF' | 'SF' {
  const s = (raw || 'FS').trim().toUpperCase();
  if (s === 'SS' || s === 'FF' || s === 'SF') return s;
  return 'FS';
}

function effectiveDur(a: FloatPathActivityInput): number {
  const base = Math.max(0, Math.round(Number(a.dur || 0)));
  if (Array.isArray(a.segments) && a.segments.length >= 2) {
    let minS = Infinity;
    let maxF = -Infinity;
    for (const seg of a.segments) {
      if (seg.start < minS) minS = seg.start;
      if (seg.finish > maxF) maxF = seg.finish;
    }
    const span = maxF - minS;
    if (Number.isFinite(span) && span > 0) return Math.max(base, Math.round(span));
  }
  return base;
}

function isCompleteStatus(status?: string): boolean {
  if (!status) return false;
  const s = status.toLowerCase();
  return s === 'complete' || s === 'completed' || s === 'done' || s === 'tk_complete';
}

export function computeFloatPathsFallback(req: FloatPathRequest): FloatPathResult {
  const acts = req.activities || [];
  const n = acts.length;
  const dataDate = Math.round(Number(req.dataDate || 0));
  const maxPaths = Math.max(0, Math.round(req.maxPaths));
  if (n === 0 || maxPaths === 0) {
    return {
      ok: true,
      projectFinish: dataDate,
      targetId: req.targetId || null,
      orderBy: req.orderBy,
      paths: [],
      activityPathMap: {},
      error: null,
      engine: 'ts-fallback',
    };
  }

  const idToIdx = new Map<string, number>();
  acts.forEach((a, i) => idToIdx.set(a.id, i));

  const edges: InternalEdge[] = [];
  const preds: Array<Array<[number, number]>> = Array.from({ length: n }, () => []);
  const succs: Array<Array<[number, number]>> = Array.from({ length: n }, () => []);
  const indeg = new Array<number>(n).fill(0);

  acts.forEach((a, to) => {
    for (const p of a.preds || []) {
      const from = idToIdx.get(p.id);
      if (from === undefined || from === to) continue;
      const ei = edges.length;
      edges.push({ from, to, kind: parseLinkKind(p.type), lag: Math.round(Number(p.lag || 0)) });
      preds[to].push([from, ei]);
      succs[from].push([to, ei]);
      indeg[to] += 1;
    }
  });

  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (indeg[i] === 0) queue.push(i);
  }
  const topo: number[] = [];
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    topo.push(u);
    for (const [v] of succs[u]) {
      indeg[v] -= 1;
      if (indeg[v] === 0) queue.push(v);
    }
  }
  if (topo.length !== n) {
    return {
      ok: false,
      projectFinish: dataDate,
      targetId: req.targetId || null,
      orderBy: req.orderBy,
      paths: [],
      activityPathMap: {},
      error: 'Cycle detected in schedule network',
      engine: 'ts-fallback',
    };
  }

  const durs = acts.map(effectiveDur);
  const hasPresolved = acts.every(
    (a) => typeof a.es === 'number' && typeof a.ef === 'number' && typeof a.ls === 'number' && typeof a.lf === 'number',
  );

  let es: number[];
  let ef: number[];
  let ls: number[];
  let lf: number[];
  let tf: number[];

  if (hasPresolved) {
    es = acts.map((a) => Math.round(a.es as number));
    ef = acts.map((a) => Math.round(a.ef as number));
    ls = acts.map((a) => Math.round(a.ls as number));
    lf = acts.map((a) => Math.round(a.lf as number));
    tf = acts.map((a, i) => (typeof a.tf === 'number' ? Math.round(a.tf) : ls[i] - es[i]));
  } else {
    es = new Array<number>(n).fill(dataDate);
    ef = new Array<number>(n).fill(dataDate);
    for (const u of topo) {
      let s = dataDate;
      for (const [p, ei] of preds[u]) {
        const e = edges[ei];
        let reqS = ef[p] + e.lag;
        if (e.kind === 'SS') reqS = es[p] + e.lag;
        else if (e.kind === 'FF') reqS = ef[p] + e.lag - durs[u];
        else if (e.kind === 'SF') reqS = es[p] + e.lag - durs[u];
        if (reqS > s) s = reqS;
      }
      es[u] = s;
      ef[u] = s + durs[u];
    }
    const pf = Math.max(dataDate, ...ef);
    lf = new Array<number>(n).fill(pf);
    ls = new Array<number>(n).fill(pf);
    for (let k = topo.length - 1; k >= 0; k--) {
      const u = topo[k];
      let f = pf;
      for (const [v, ei] of succs[u]) {
        const e = edges[ei];
        let reqF = ls[v] - e.lag;
        if (e.kind === 'SS') reqF = ls[v] - e.lag + durs[u];
        else if (e.kind === 'FF') reqF = lf[v] - e.lag;
        else if (e.kind === 'SF') reqF = lf[v] - e.lag + durs[u];
        if (reqF < f) f = reqF;
      }
      lf[u] = f;
      ls[u] = f - durs[u];
    }
    tf = es.map((s, i) => ls[i] - s);
  }

  const projectFinish = Math.max(dataDate, ...ef);
  const linkFf = new Array<number>(edges.length).fill(0);
  const drv: Array<Array<[number, number]>> = Array.from({ length: n }, () => []);
  edges.forEach((e, ei) => {
    let slack = es[e.to] - (ef[e.from] + e.lag);
    if (e.kind === 'SS') slack = es[e.to] - (es[e.from] + e.lag);
    else if (e.kind === 'FF') slack = ef[e.to] - (ef[e.from] + e.lag);
    else if (e.kind === 'SF') slack = ef[e.to] - (es[e.from] + e.lag);
    linkFf[ei] = slack;
    if (slack <= 0) drv[e.to].push([e.from, ei]);
  });

  const ff = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (typeof acts[i].ff === 'number') {
      ff[i] = Math.round(acts[i].ff as number);
    } else if (succs[i].length === 0) {
      ff[i] = Math.max(0, projectFinish - ef[i]);
    } else {
      ff[i] = Math.max(0, Math.min(...succs[i].map(([, ei]) => linkFf[ei])));
    }
  }

  const live = acts.map((a) => !isCompleteStatus(a.status));
  const targets: number[] = [];
  if (req.targetId) {
    const tidx = idToIdx.get(req.targetId);
    if (tidx === undefined) {
      return {
        ok: false,
        projectFinish,
        targetId: req.targetId,
        orderBy: req.orderBy,
        paths: [],
        activityPathMap: {},
        error: `Target activity '${req.targetId}' not found`,
        engine: 'ts-fallback',
      };
    }
    targets.push(tidx);
  } else {
    for (let i = 0; i < n; i++) {
      if (live[i] && ef[i] === projectFinish) targets.push(i);
    }
    if (targets.length === 0) {
      for (let i = 0; i < n; i++) {
        if (ef[i] === projectFinish) targets.push(i);
      }
    }
  }

  const reachable = new Array<boolean>(n).fill(false);
  const stack = targets.slice();
  while (stack.length > 0) {
    const u = stack.pop() as number;
    if (reachable[u]) continue;
    reachable[u] = true;
    for (const [p] of preds[u]) {
      if (!reachable[p]) stack.push(p);
    }
  }

  const metric = (i: number, ei: number | null): number =>
    req.orderBy === 'FreeFloat' ? (ei !== null ? linkFf[ei] : ff[i]) : tf[i];

  const assigned = new Array<boolean>(n).fill(false);
  const rawPaths: Array<[number, Array<[number, number | null]>]> = [];

  const traceFrom = (seed: number): [number, Array<[number, number | null]>] | null => {
    const chain: Array<[number, number | null]> = [];
    let cur = seed;
    let bestFloat = metric(cur, null);
    for (let guard = 0; guard <= n && !assigned[cur]; guard++) {
      assigned[cur] = true;
      const curF = req.orderBy === 'FreeFloat' ? ff[cur] : tf[cur];
      if (curF < bestFloat) bestFloat = curF;
      let best: [boolean, number, number, number] | null = null;
      for (const [p, ei] of preds[cur]) {
        if (!reachable[p] || assigned[p] || !live[p]) continue;
        const isDrv = drv[cur].some(([dp]) => dp === p);
        const sc = metric(p, ei);
        if (
          !best ||
          (!best[0] && isDrv) ||
          (best[0] === isDrv && (sc < best[1] || (sc === best[1] && p < best[2])))
        ) {
          best = [isDrv, sc, p, ei];
        }
      }
      if (best) {
        chain.push([cur, best[3]]);
        cur = best[2];
      } else {
        chain.push([cur, null]);
        break;
      }
    }
    if (!chain.length) return null;
    chain.reverse();
    return [bestFloat, chain];
  };

  targets.sort((a, b) => metric(a, null) - metric(b, null) || a - b);
  for (const t of targets) {
    if (rawPaths.length >= maxPaths) break;
    if (!assigned[t]) {
      const r = traceFrom(t);
      if (r) rawPaths.push(r);
    }
  }

  while (rawPaths.length < maxPaths) {
    let best: [number, number] | null = null;
    for (let u = 0; u < n; u++) {
      if (!assigned[u]) continue;
      for (const [p, ei] of preds[u]) {
        if (!reachable[p] || assigned[p] || !live[p]) continue;
        const sc = metric(p, ei);
        if (!best || sc < best[0] || (sc === best[0] && p < best[1])) {
          best = [sc, p];
        }
      }
    }
    if (!best) break;
    const r = traceFrom(best[1]);
    if (!r) break;
    rawPaths.push([req.orderBy === 'FreeFloat' ? best[0] : r[0], r[1]]);
  }

  if (rawPaths.length < maxPaths) {
    const leftovers: number[] = [];
    for (let i = 0; i < n; i++) {
      if (reachable[i] && !assigned[i] && live[i]) leftovers.push(i);
    }
    leftovers.sort((a, b) => metric(a, null) - metric(b, null) || a - b);
    for (const seed of leftovers) {
      if (rawPaths.length >= maxPaths) break;
      if (!assigned[seed]) {
        const r = traceFrom(seed);
        if (r) rawPaths.push(r);
      }
    }
  }

  const activityPathMap: Record<string, number> = {};
  const paths: RankedFloatPath[] = rawPaths.map(([pathMetric, chain], idx) => {
    const pathNo = idx + 1;
    const activityIds: string[] = [];
    const nodes: FloatPathNode[] = [];
    let pStart = Infinity;
    let pFinish = -Infinity;
    let minTf = Infinity;
    let minFf = Infinity;

    for (const [i, edgeIdx] of chain) {
      const a = acts[i];
      activityPathMap[a.id] = pathNo;
      activityIds.push(a.id);
      if (es[i] < pStart) pStart = es[i];
      if (ef[i] > pFinish) pFinish = ef[i];
      if (tf[i] < minTf) minTf = tf[i];
      if (ff[i] < minFf) minFf = ff[i];
      const e = edgeIdx !== null ? edges[edgeIdx] : null;
      nodes.push({
        id: a.id,
        name: a.name || a.id,
        es: es[i],
        ef: ef[i],
        ls: ls[i],
        lf: lf[i],
        tf: tf[i],
        ff: ff[i],
        drivingPredId: e ? acts[e.from].id : null,
        linkType: e ? e.kind : null,
        lag: e ? e.lag : 0,
      });
    }

    const totalFloat = Number.isFinite(minTf) ? minTf : 0;
    const freeFloat = req.orderBy === 'FreeFloat' ? pathMetric : Number.isFinite(minFf) ? minFf : 0;
    const start = Number.isFinite(pStart) ? pStart : 0;
    const finish = Number.isFinite(pFinish) ? pFinish : 0;

    return {
      pathNo,
      totalFloat,
      freeFloat,
      start,
      finish,
      duration: Math.max(0, finish - start),
      critical: pathNo === 1 || totalFloat <= 0,
      activityIds,
      nodes,
    };
  });

  return {
    ok: true,
    projectFinish,
    targetId: req.targetId || null,
    orderBy: req.orderBy,
    paths,
    activityPathMap,
    error: null,
    engine: 'ts-fallback',
  };
}

export function computeFloatPaths(
  project: ProjectLikeForFloatPaths | null | undefined,
  cpm: CpmLikeForFloatPaths | null | undefined,
  options: { maxPaths?: number; orderBy?: FloatPathOrderBy; targetId?: string | null } = {},
): FloatPathResult {
  const req = buildFloatPathRequest(project, cpm, options);
  const wasm = getLoadedWasm();
  if (wasm && typeof wasm.compute_float_paths === 'function') {
    try {
      const raw = wasm.compute_float_paths(JSON.stringify(req));
      const parsed = JSON.parse(raw) as Omit<FloatPathResult, 'engine'>;
      if (parsed && typeof parsed.ok === 'boolean') {
        return { ...parsed, engine: 'rust-wasm' };
      }
    } catch {
      return computeFloatPathsFallback(req);
    }
  }
  return computeFloatPathsFallback(req);
}
