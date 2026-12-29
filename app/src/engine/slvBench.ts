import { engineApi } from './engineApi.js';

export interface ScaleGraph {
  count: number;
  linkCount: number;
  durMin: Int32Array;
  predOffsets: Uint32Array;
  predNode: Uint32Array;
  predType: Uint8Array;
  predLag: Int32Array;
  succOffsets: Uint32Array;
  succNode: Uint32Array;
  succType: Uint8Array;
  succLag: Int32Array;
  indegree: Uint32Array;
}

export interface SlvBenchOptions {
  sizes?: number[];
  seed?: number;
  wasm?: {
    slv_bench_cpm_only?: (n: number, seed: number) => string;
    slv_bench_scale?: (n: number, seed: number) => string;
  } | null;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateJsScaleGraph(nActivities: number, seed = 42): ScaleGraph {
  const rng = mulberry32(seed);
  const durMin = new Int32Array(nActivities);
  const predOffsets = new Uint32Array(nActivities + 1);
  const succOffsets = new Uint32Array(nActivities + 1);
  const predCounts = new Uint32Array(nActivities);
  const succCounts = new Uint32Array(nActivities);
  const rawU = [];
  const rawV = [];
  const rawT = [];
  const rawLag = [];

  for (let i = 0; i < nActivities; i++) {
    const durDays = 1 + Math.floor(rng() * 15);
    durMin[i] = i % 50 === 49 ? 0 : durDays * 480;
    if (i > 0) {
      const span = Math.min(i, 24);
      const p1 = i - 1 - Math.min(Math.floor(rng() * span), span - 1);
      const ltRoll = Math.floor(rng() * 10);
      const lt = ltRoll <= 7 ? 0 : ltRoll === 8 ? 1 : 2;
      const lag = ltRoll === 7 ? 480 : 0;
      rawU.push(p1); rawV.push(i); rawT.push(lt); rawLag.push(lag);
      succCounts[p1]++; predCounts[i]++;
      if (i > 4 && rng() > 0.35) {
        const span2 = Math.min(i, 64);
        const p2 = i - 1 - Math.min(Math.floor(rng() * span2), i - 1);
        if (p2 !== p1) {
          rawU.push(p2); rawV.push(i); rawT.push(0); rawLag.push(0);
          succCounts[p2]++; predCounts[i]++;
        }
      }
    }
  }
  for (let i = 0; i < nActivities; i++) {
    predOffsets[i + 1] = predOffsets[i] + predCounts[i];
    succOffsets[i + 1] = succOffsets[i] + succCounts[i];
  }
  const m = rawU.length;
  const predNode = new Uint32Array(m);
  const predType = new Uint8Array(m);
  const predLag = new Int32Array(m);
  const succNode = new Uint32Array(m);
  const succType = new Uint8Array(m);
  const succLag = new Int32Array(m);
  const pCur = predOffsets.slice(0, nActivities);
  const sCur = succOffsets.slice(0, nActivities);
  for (let e = 0; e < m; e++) {
    const u = rawU[e], v = rawV[e], lt = rawT[e], lag = rawLag[e];
    const si = sCur[u]++; succNode[si] = v; succType[si] = lt; succLag[si] = lag;
    const pi = pCur[v]++; predNode[pi] = u; predType[pi] = lt; predLag[pi] = lag;
  }
  return { count: nActivities, linkCount: m, durMin, predOffsets, predNode, predType, predLag, succOffsets, succNode, succType, succLag, indegree: predCounts };
}

export function solveJsScaleOracle(g: ScaleGraph) {
  const n = g.count;
  const indeg = new Uint32Array(g.indegree);
  const order = new Uint32Array(n);
  let tail = 0;
  for (let i = 0; i < n; i++) if (indeg[i] === 0) order[tail++] = i;
  for (let head = 0; head < tail; head++) {
    const u = order[head];
    const s0 = g.succOffsets[u], s1 = g.succOffsets[u + 1];
    for (let e = s0; e < s1; e++) {
      const v = g.succNode[e];
      if (--indeg[v] === 0) order[tail++] = v;
    }
  }
  const es = new Float64Array(n);
  const ef = new Float64Array(n);
  let makespan = 0;
  for (let k = 0; k < n; k++) {
    const u = order[k], dur = g.durMin[u];
    const p0 = g.predOffsets[u], p1 = g.predOffsets[u + 1];
    let s = 0;
    for (let e = p0; e < p1; e++) {
      const p = g.predNode[e], lt = g.predType[e], lag = g.predLag[e];
      const req = lt === 0 ? ef[p] + lag : lt === 1 ? es[p] + lag : lt === 2 ? ef[p] + lag - dur : es[p] + lag - dur;
      if (req > s) s = req;
    }
    es[u] = s;
    const f = s + dur;
    ef[u] = f;
    if (f > makespan) makespan = f;
  }
  const lf = new Float64Array(n);
  const ls = new Float64Array(n);
  const tf = new Float64Array(n);
  let criticalCount = 0;
  for (let k = n - 1; k >= 0; k--) {
    const u = order[k], dur = g.durMin[u];
    const s0 = g.succOffsets[u], s1 = g.succOffsets[u + 1];
    let latestFin = makespan;
    for (let e = s0; e < s1; e++) {
      const v = g.succNode[e], lt = g.succType[e], lag = g.succLag[e];
      const lim = lt === 0 ? ls[v] - lag : lt === 1 ? ls[v] - lag + dur : lt === 2 ? lf[v] - lag : lf[v] - lag + dur;
      if (lim < latestFin) latestFin = lim;
    }
    lf[u] = latestFin;
    ls[u] = latestFin - dur;
    const totalF = ls[u] - es[u];
    tf[u] = totalF;
    if (totalF <= 0) criticalCount++;
  }
  let hash = 0xcbf29ce484222325n;
  const prime = 0x0100000001b3n;
  const mask = 0xffffffffffffffffn;
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < n; i++) {
    const vals = [es[i], ef[i], ls[i], lf[i], tf[i]];
    for (let vi = 0; vi < 5; vi++) {
      view.setBigInt64(0, BigInt(Math.trunc(vals[vi])), true);
      for (let b = 0; b < 8; b++) {
        hash ^= BigInt(bytes[b]);
        hash = (hash * prime) & mask;
      }
    }
  }
  return { ok: true, activityCount: n, linkCount: g.linkCount, makespanMin: makespan, criticalCount, checksum: hash.toString() };
}

export async function runSlvScaleBench(options: SlvBenchOptions = {}) {
  const sizes = options.sizes || [1000, 10000, 35000];
  const seed = options.seed ?? 42;
  const wasmMod = options.wasm || null;
  if (!wasmMod) await engineApi.load();
  const rows = [];
  for (const n of sizes) {
    const t0Js = performance.now();
    const g = generateJsScaleGraph(n, seed);
    const jsRes = solveJsScaleOracle(g);
    const jsMs = performance.now() - t0Js;

    let wasmCpmMs = null;
    let wasmRes = null;
    let slvRoundtripMs = null;
    let slvBytesLen = 0;
    const callCpm = wasmMod && typeof wasmMod.slv_bench_cpm_only === 'function'
      ? () => JSON.parse(wasmMod.slv_bench_cpm_only!(n, seed))
      : () => engineApi.slvBenchCpmOnly(n, seed);
    const callScale = wasmMod && typeof wasmMod.slv_bench_scale === 'function'
      ? () => JSON.parse(wasmMod.slv_bench_scale!(n, seed))
      : () => engineApi.slvBenchScale(n, seed);

    const t0W = performance.now();
    wasmRes = callCpm();
    wasmCpmMs = performance.now() - t0W;

    const t0S = performance.now();
    const scaleRes = callScale();
    slvRoundtripMs = performance.now() - t0S;
    slvBytesLen = (scaleRes && scaleRes.slvBytesLen) || 0;

    const exactMatch = !!(wasmRes && wasmRes.ok && wasmRes.checksum === jsRes.checksum && wasmRes.makespanMin === jsRes.makespanMin);
    rows.push({
      activities: n,
      links: jsRes.linkCount,
      makespanMin: jsRes.makespanMin,
      criticalCount: jsRes.criticalCount,
      jsOracleMs: Number(jsMs.toFixed(2)),
      wasmCpmMs: Number(wasmCpmMs.toFixed(2)),
      slvRoundtripMs: Number(slvRoundtripMs.toFixed(2)),
      slvBytesLen,
      speedup: wasmCpmMs > 0 ? Number((jsMs / wasmCpmMs).toFixed(2)) : 0,
      checksum: jsRes.checksum,
      wasmChecksum: (wasmRes && wasmRes.checksum) || null,
      exactMatch,
      slvDecodedOk: !!(scaleRes && scaleRes.decodedOk),
    });
  }
  return { ok: rows.every((r) => r.exactMatch && r.slvDecodedOk), seed, rows };
}
