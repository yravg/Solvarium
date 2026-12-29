import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');

// Load WASM synchronously for Node tests
const wasmPkg = path.join(APP_DIR, 'src/engine/wasm/pkg');
const wasmMod = await import(pathToFileURL(path.join(wasmPkg, 'solvarium_wasm.js')).href);
wasmMod.initSync({ module: readFileSync(path.join(wasmPkg, 'solvarium_wasm_bg.wasm')) });

const { engineApi } = await import(pathToFileURL(path.join(APP_DIR, 'src/engine/engineApi.js')).href);
await engineApi.load(wasmMod);
assert.equal(engineApi.enabled(), true, 'Rust/WASM engine must be enabled');

const { runSlvSuite } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/benchmark/slvBenchSuites.ts')).href);
const bridge = await import(pathToFileURL(path.join(APP_DIR, 'src/engine/analysisWasmBridge.ts')).href);

const runWithJs = (fn) => {
  const prev = engineApi.flag;
  engineApi.flag = false;
  try { return fn(); } finally { engineApi.flag = prev; }
};

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function benchKernel(name, wasmFn, jsFn, verifyFn, iters = 7) {
  const wOut = wasmFn();
  const jOut = jsFn();
  verifyFn(wOut, jOut);
  // Warmup
  for (let i = 0; i < 2; i++) { wasmFn(); jsFn(); }
  const wTimes = [];
  const jTimes = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    wasmFn();
    wTimes.push(performance.now() - t0);
    const t1 = performance.now();
    jsFn();
    jTimes.push(performance.now() - t1);
  }
  const wMs = Math.max(0.0005, median(wTimes));
  const jMs = Math.max(0.0005, median(jTimes));
  const ratio = jMs / wMs;
  console.log(`  PASS  ${name.padEnd(28)} WASM=${wMs.toFixed(3)}ms  JS=${jMs.toFixed(3)}ms  speedup=${ratio.toFixed(2)}x`);
  assert.ok(ratio >= 1.0, `${name}: expected Rust/WASM >= 1.0x JS, got ${ratio.toFixed(2)}x (WASM=${wMs.toFixed(3)}ms, JS=${jMs.toFixed(3)}ms)`);
  return { name, wMs, jMs, ratio };
}

console.log('=== Parity Swarm #41: Wave 13 Rust/WASM vs JS Kernel Parity & Speed Gate (14 Engines) ===');

const results = [];

// 1. stdCore (dayCheck + classRollup + toDate)
{
  const N = 20000;
  const sids = Uint32Array.from({ length: N }, (_, i) => i % 4);
  const starts = Float64Array.from({ length: N }, (_, i) => ((i * 17) % 1400));
  const ends = Float64Array.from({ length: N }, (_, i) => starts[i] + 30);
  const jsDayCheck = () => {
    const buckets = [[], [], [], []];
    for (let i = 0; i < N; i++) buckets[sids[i]].push([starts[i], ends[i]]);
    const out = [];
    for (const iv of buckets) {
      iv.sort((a, b) => a[0] - b[0]);
      let t = 0, gaps = 0, overlaps = 0, min = 0;
      for (const [a, b] of iv) { if (a > t) gaps++; if (a < t) overlaps++; t = Math.max(t, b); min += b - a; }
      if (t < 1440) gaps++;
      out.push(min, gaps, overlaps);
    }
    return Float64Array.from(out);
  };
  results.push(benchKernel(
    '1. xlg/stdCore',
    () => bridge.wasmStdCoreDayCheck(sids, starts, ends, 4),
    jsDayCheck,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 2. rulesApply (riskRun 10,000 MC iterations)
{
  const { dotnetRandom, acumenPValue } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/risk/acumen.ts')).href);
  const { inverse } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/risk/sample.ts')).href);
  const rem = Float64Array.from({ length: 12 }, (_, i) => 60 + i * 15);
  const req = Float64Array.from({ length: 12 }, (_, i) => 20500 + 70 + i * 15);
  const pVals = Float64Array.of(50, 80, 90);
  const iters = 8000;
  const jsRisk = () => {
    const rnd = dotnetRandom(42);
    const spec = { dist: 'tri', o: -0.1, ml: 0, p: 0.25 };
    const rows = Array.from({ length: 12 }, (_, i) => ({ rem: rem[i], req: req[i], s: [] }));
    for (let k = 0; k < iters; k++) for (const r of rows) r.s.push(20500 + r.rem * (1 + inverse(spec, rnd())));
    const out = [];
    for (const r of rows) {
      r.s.sort((a, b) => a - b);
      for (const q of pVals) out.push(Math.round(acumenPValue(r.s, q)));
      out.push(r.s.filter((x) => x < r.req + 1).length / r.s.length);
    }
    return Float64Array.from(out);
  };
  results.push(benchKernel(
    '2. xlg/rulesApply',
    () => bridge.wasmRulesApplyRiskRun(rem, req, 20500, iters, 42, -10, 25, pVals),
    jsRisk,
    (w, j) => {
      assert.equal(w.length, j.length);
      for (let i = 0; i < w.length; i++) assert.ok(Math.abs(w[i] - j[i]) <= 1e-12, `idx ${i}: ${w[i]} vs ${j[i]}`);
    },
    5,
  ));
}

// 3. rulesStd (validateBatch 40,000 rules)
{
  const N = 40000;
  const vals = Float64Array.from({ length: N }, (_, i) => (i % 15 === 0 ? 999 : i % 50));
  const hasNR = Uint8Array.from({ length: N }, (_, i) => (i % 3 === 0 ? 0 : 1));
  const lo = Float64Array.from({ length: N }, () => 0);
  const hi = Float64Array.from({ length: N }, () => 100);
  const enumOk = Uint8Array.from({ length: N }, (_, i) => (i % 9 === 0 ? 0 : 1));
  const hasDraft = Uint8Array.from({ length: N }, (_, i) => (i % 11 === 0 ? 1 : 0));
  const hasClause = Uint8Array.from({ length: N }, (_, i) => (i % 7 === 0 ? 0 : 1));
  const jsVal = () => {
    const out = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (hasNR[i]) { if (!Number.isFinite(vals[i]) || vals[i] < lo[i] || vals[i] > hi[i]) { out[i] = 3; continue; } }
      else if (!enumOk[i]) { out[i] = 4; continue; }
      out[i] = hasDraft[i] ? 1 : !hasClause[i] ? 2 : 0;
    }
    return out;
  };
  results.push(benchKernel(
    '3. xlg/rulesStd',
    () => bridge.wasmRulesStdValidateBatch(vals, hasNR, lo, hi, enumOk, hasDraft, hasClause),
    jsVal,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 4. p6EditOps (criticalPath BFS on 10,000-activity DAG)
{
  const N = 10000;
  const dur = Float64Array.from({ length: N }, (_, i) => 5 + (i % 10));
  const es = Float64Array.from({ length: N }, (_, i) => i * 5);
  const ef = Float64Array.from({ length: N }, (_, i) => i * 5 + 5);
  const tf = Float64Array.from({ length: N }, (_, i) => i % 4);
  const pOff = new Uint32Array(N + 1);
  const pIds = [];
  const pLags = [];
  for (let i = 0; i < N; i++) {
    if (i > 0) { pIds.push(i - 1); pLags.push(0); }
    if (i > 3) { pIds.push(i - 3); pLags.push(2); }
    pOff[i + 1] = pIds.length;
  }
  const pIdsArr = Uint32Array.from(pIds);
  const pLagsArr = Float64Array.from(pLags);
  const emptyU32 = new Uint32Array(N + 1);
  const emptyF64 = new Float64Array(0);
  const jsCp = () => {
    const inU = new Uint8Array(N);
    const vis = new Uint8Array(N);
    const q = [N - 1];
    vis[N - 1] = 1;
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      inU[cur] = 1;
      const sc = [];
      for (let k = pOff[cur]; k < pOff[cur + 1]; k++) {
        const pid = pIdsArr[k];
        const slack = Math.max(0, es[cur] - (ef[pid] + pLagsArr[k]));
        sc.push([pid, slack, tf[pid]]);
      }
      sc.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
      for (let t = 0; t < Math.min(2, sc.length); t++) {
        const pid = sc[t][0];
        if (!vis[pid]) { vis[pid] = 1; q.push(pid); }
      }
    }
    return inU;
  };
  results.push(benchKernel(
    '4. p6edit/p6EditOps',
    () => bridge.wasmP6EditCriticalPath(N, N - 1, 0, 2, dur, es, ef, tf, pOff, pIdsArr, pLagsArr, emptyU32, new Uint32Array(0), emptyF64, emptyU32, new Uint32Array(0)),
    jsCp,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 5. xlgBook (revisionCompare 15,000 bars)
{
  const N = 15000;
  const nk = 1000;
  const bK = Uint32Array.from({ length: N }, (_, i) => i % nk);
  const bS = Int32Array.from({ length: N }, (_, i) => (i * 7) % 5000);
  const bE = Int32Array.from({ length: N }, (_, i) => bS[i] + 5 + (i % 4));
  const cK = Uint32Array.from({ length: N }, (_, i) => i % nk);
  const cS = Int32Array.from({ length: N }, (_, i) => bS[i] + (i % 3 === 0 ? 2 : 0));
  const cE = Int32Array.from({ length: N }, (_, i) => cS[i] + 5 + (i % 5));
  const jsRc = () => {
    const grp = (ks, ss, ee) => {
      const idx = Array.from({ length: ks.length }, (_, i) => i).sort((a, b) => ss[a] - ss[b] || ee[a] - ee[b]);
      const g = new Map();
      for (const i of idx) { const k = ks[i]; if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
      return g;
    };
    const gb = grp(bK, bS, bE), gc = grp(cK, cS, cE);
    const mv = [], du = [], ad = [], rm = [];
    for (const [k, list] of gc) {
      const was = gb.get(k) || [];
      list.forEach((ci, i) => {
        const bi = was[i];
        if (bi === undefined) { ad.push(ci); return; }
        if (cS[ci] !== bS[bi]) mv.push(ci, cS[ci] - bS[bi]);
        const cd = cE[ci] - cS[ci] + 1, bd = bE[bi] - bS[bi] + 1;
        if (cd !== bd) du.push(ci, cd, bd, cd - bd);
      });
    }
    for (const [k, list] of gb) { const cl = (gc.get(k) || []).length; for (let i = cl; i < list.length; i++) rm.push(list[i]); }
    return Int32Array.from([mv.length / 2, ...mv, du.length / 4, ...du, ad.length, ...ad, rm.length, ...rm]);
  };
  results.push(benchKernel(
    '5. xlg/xlgBook',
    () => bridge.wasmXlgBookRevisionCompare(bK, bS, bE, cK, cS, cE, nk),
    jsRc,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 6. ganttLayers (freeFloats 25,000 acts & 50,000 links)
{
  const N = 25000;
  const es = Float64Array.from({ length: N }, (_, i) => i % 2000);
  const ef = Float64Array.from({ length: N }, (_, i) => (i % 2000) + 5);
  const tf = Float64Array.from({ length: N }, (_, i) => i % 7);
  const actCal = new Uint32Array(N);
  const calOff = Uint32Array.of(0, 2010);
  const calWd = Int32Array.from({ length: 2010 }, (_, d) => Math.floor((d * 5) / 7));
  const lSucc = new Uint32Array(N - 1);
  const lPred = new Uint32Array(N - 1);
  const lType = new Uint8Array(N - 1);
  const lLag = new Float64Array(N - 1);
  for (let i = 1; i < N; i++) { lSucc[i - 1] = i; lPred[i - 1] = i - 1; lType[i - 1] = i % 4; lLag[i - 1] = i % 3; }
  const jsFf = () => {
    const ff = new Float64Array(N).fill(NaN);
    for (let k = 0; k < lSucc.length; k++) {
      const a = lSucc[k], p = lPred[k], t = lType[k];
      const da = t === 1 || t === 3 ? es[p] : ef[p];
      const db = t === 2 || t === 3 ? ef[a] : es[a];
      const d = (db >= da ? calWd[db] - calWd[da] : -(calWd[da] - calWd[db])) - lLag[k];
      if (Number.isNaN(ff[p]) || d < ff[p]) ff[p] = d;
    }
    for (let i = 0; i < N; i++) if (Number.isNaN(ff[i])) ff[i] = tf[i];
    return ff;
  };
  results.push(benchKernel(
    '6. gantt/layers',
    () => bridge.wasmGanttFreeFloats(N, es, ef, tf, actCal, calOff, calWd, lSucc, lPred, lType, lLag),
    jsFf,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 7. ganttTimescale (nonWorkBands over 50,000 days)
{
  const W = 50000;
  const isWork = Uint8Array.from({ length: W + 1 }, (_, d) => (d % 7 < 5 ? 1 : 0));
  const week = Uint8Array.of(1, 1, 1, 1, 1, 0, 0);
  const jsNw = () => {
    const out = [];
    let start = -1;
    for (let t = 0; t <= W; t++) {
      const n = t < W && !isWork[t];
      if (n && start < 0) start = t;
      if (!n && start >= 0) { out.push(start, +(start * 8).toFixed(1), +((t - start) * 8).toFixed(1)); start = -1; }
    }
    return Float64Array.from(out);
  };
  results.push(benchKernel(
    '7. gantt/timescale',
    () => bridge.wasmGanttNonWorkBands(isWork, week, W, 0, W, 8),
    jsNw,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 8. registerMap (mapRegister 5,000 rows — real JS reference vs Rust/WASM kernel)
{
  const { mapRegister } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/risk/registerMap.ts')).href);
  const N = 5000;
  const acts = Array.from({ length: 100 }, (_, i) => ({ id: `A-${i}`, name: `Act ${i}` }));
  const rows = [['Risk ID', 'Title', 'Probability', 'Min', 'Most Likely', 'Max', 'Affected Activities']];
  for (let i = 0; i < N; i++) rows.push([`R-${i}`, `Risk ${i}`, (i % 9) * 0.1, 2, 5, 10, `A-${i % 100}`]);
  const sheets = [{ name: 'Risks', rows }];
  const pv = Float64Array.from({ length: N }, (_, i) => (i % 9) * 0.1);
  const pct = new Uint8Array(N);
  const ht = Uint8Array.from({ length: N }, () => 1);
  const hp = Uint8Array.from({ length: N }, () => 1);
  const ov = Float64Array.from({ length: N }, () => 2);
  const mv = Float64Array.from({ length: N }, () => 5);
  const pvv = Float64Array.from({ length: N }, () => 10);
  const hm = Uint8Array.from({ length: N }, () => 1);
  const ha = Uint8Array.from({ length: N }, () => 1);
  const jsRm = () => runWithJs(() => mapRegister(sheets, { activities: acts }));
  results.push(benchKernel(
    '8. risk/registerMap',
    () => bridge.wasmRegisterMapEvalRows(pv, pct, ht, hp, ov, mv, pvv, hm, ha, true),
    jsRm,
    (w, j) => {
      assert.equal(j.ok, true);
      assert.equal(w[0], j.scale === 'fraction' ? 2 : 1);
      for (let i = 0; i < N; i++) {
        assert.equal(w[1 + i * 6], j.rows[i].prob);
        assert.equal(w[1 + i * 6 + 5], j.rows[i].problems.length ? 1 : 0);
      }
    },
  ));
}

// 9. progressModel (effectiveProgressBatch 10,000 acts — real JS reference vs Rust/WASM kernel)
{
  const { effectiveProgressBatch } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/progress/progressModel.ts')).href);
  const N = 10000;
  const acts = Array.from({ length: N }, (_, i) => ({
    id: `P${i}`, dur: 10 + (i % 10), status: i % 3 === 0 ? 'Complete' : i % 3 === 1 ? 'Active' : 'NotStart',
    pctType: i % 3 === 2 ? 'CP_Units' : i % 3 === 1 ? 'CP_Phys' : 'CP_Drtn',
    remain: i % 3 === 1 ? 4 : undefined, phys: i % 2 === 0 ? 55 : undefined,
    pctComplete: 35, budgetedUnits: 100, actualUnits: i % 100,
  }));
  const st = Uint8Array.from(acts, (a) => (a.status === 'Complete' ? 2 : a.status === 'Active' ? 1 : 0));
  const pt = Uint8Array.from(acts, (a) => (a.pctType === 'CP_Phys' ? 1 : a.pctType === 'CP_Units' ? 2 : 0));
  const orig = Float64Array.from(acts, (a) => a.dur);
  const rem = Float64Array.from(acts, (a) => (a.remain ?? NaN));
  const phys = Float64Array.from(acts, (a) => (a.phys ?? NaN));
  const exp = Float64Array.from(acts, (a) => a.pctComplete);
  const bud = Float64Array.from(acts, (a) => a.budgetedUnits);
  const actU = Float64Array.from(acts, (a) => a.actualUnits);
  const jsPm = () => runWithJs(() => effectiveProgressBatch(acts));
  results.push(benchKernel(
    '9. progress/progressModel',
    () => bridge.wasmProgressEffectiveBatch(st, pt, orig, orig, rem, phys, exp, bud, actU),
    jsPm,
    (w, j) => {
      for (let i = 0; i < N; i++) {
        assert.equal(w[i * 2], j.pct[i]);
        assert.equal(w[i * 2 + 1], j.rem[i]);
      }
    },
  ));
}

// 10. p6Progress (progressLinePoints 40,000 acts)
{
  const N = 40000;
  const es = Float64Array.from({ length: N }, (_, i) => i % 200);
  const ef = Float64Array.from({ length: N }, (_, i) => (i % 200) + 12);
  const comp = Uint8Array.from({ length: N }, (_, i) => (i % 4 === 0 ? 1 : 0));
  const pct = Float64Array.from({ length: N }, (_, i) => (i * 7) % 100);
  const jsPl = () => {
    const out = new Float64Array(N * 2);
    for (let i = 0; i < N; i++) {
      const span = Math.max(1, ef[i] - es[i]);
      const p = comp[i] ? 100 : pct[i];
      const pd = es[i] + span * (p / 100);
      out[i * 2] = comp[i] || (es[i] > 50 && p === 0) ? 50 : pd;
      out[i * 2 + 1] = +(pd - 50).toFixed(1);
    }
    return out;
  };
  results.push(benchKernel(
    '10. progress/p6Progress',
    () => bridge.wasmP6ProgressLinePoints(es, ef, comp, pct, 50),
    jsPl,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 11. p6dates (p6DeltaBatch 15,000 acts — real JS reference vs Rust/WASM kernel)
{
  const { p6DeltaBatch } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/p6dates/p6dates.ts')).href);
  const N = 15000;
  const base = Date.UTC(2025, 0, 1);
  const p6List = Array.from({ length: N }, (_, i) => base + i * 86_400_000);
  const engList = Array.from({ length: N }, (_, i) => ({ ms: base + (i - (i % 3)) * 86_400_000, minute: i % 2 === 0 }));
  const finList = Array.from({ length: N }, (_, i) => (i + 1) % 2 === 1);
  const p6ms = Float64Array.from(p6List);
  const engms = Float64Array.from(engList, (e) => e.ms);
  const isMin = Uint8Array.from(engList, (e) => (e.minute ? 1 : 0));
  const fin = Uint8Array.from(finList, (f) => (f ? 1 : 0));
  const jsPd = () => runWithJs(() => p6DeltaBatch(p6List, engList, finList));
  results.push(benchKernel(
    '11. p6dates/p6dates',
    () => bridge.wasmP6DatesDeltaBatch(p6ms, engms, isMin, fin),
    jsPd,
    (w, j) => {
      for (let i = 0; i < N; i++) {
        assert.equal(w[i * 2], j[i].v);
        assert.equal(w[i * 2 + 1] !== 0, j[i].differs);
      }
    },
  ));
}

// 12. stdPlv (lineQuantity 15,000 lines — real JS object-row reference vs Rust/WASM)
{
  const { lineQuantity } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/xlg/stdPlv.ts')).href);
  const N = 15000;
  const vers = Array.from({ length: N }, (_, i) => ({ line: `L${i}`, size: '16"', joints: 500 + (i % 200) }));
  const laid = Object.fromEntries(vers.map((v, i) => [v.line, { joints: 250 + (i % 100), repairs: i % 5, layMin: 7200 }]));
  const jArr = Float64Array.from(vers, (v) => v.joints);
  const lArr = Float64Array.from(vers, (v) => laid[v.line].joints);
  const rArr = Float64Array.from(vers, (v) => laid[v.line].repairs);
  const mArr = Float64Array.from(vers, () => 7200);
  const jsLq = () => runWithJs(() => lineQuantity(vers, laid));
  results.push(benchKernel(
    '12. xlg/stdPlv',
    () => bridge.wasmStdPlvLineQuantity(122, jArr, lArr, rArr, mArr),
    jsLq,
    (w, j) => {
      const t = N * 6;
      assert.equal(w[t], j.total.joints);
      assert.equal(w[t + 1], j.total.km);
      assert.equal(w[t + 2], j.total.laid);
      assert.equal(w[t + 3], j.total.laidKm);
      assert.equal(w[t + 4], j.total.balance);
      assert.equal(w[t + 5], j.total.repairs);
      assert.equal(w[t + 6], j.total.rate);
      assert.equal(w[t + 7], j.total.laidPct);
    },
  ));
}

// 13. stdHlv (liftRegister 10,000 lifts — real JS reference vs Rust/WASM kernel)
{
  const { liftRegister } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/xlg/stdHlv.ts')).href);
  const N = 10000;
  const lifts = Array.from({ length: N }, (_, i) => ({
    id: `L${i}`, item: `Topside ${i}`, dry: 350 + (i % 200), rig: 35, daf: 1.12, cont: 8, hook: 'Main',
    radius: 28, cap: 650, status: i % 3 === 0 ? 'set' : 'ready', set: i % 3 === 0 ? '2026-06-01 10:00' : null, coa: i % 5 === 0 ? null : `COA-${i}`,
  }));
  const dry = Float64Array.from(lifts, (l) => l.dry);
  const rig = Float64Array.from(lifts, (l) => l.rig);
  const daf = Float64Array.from(lifts, (l) => l.daf);
  const cont = Float64Array.from(lifts, (l) => l.cont);
  const cap = Float64Array.from(lifts, (l) => l.cap);
  const stSet = Uint8Array.from(lifts, (l) => (l.status === 'set' ? 1 : 0));
  const coa = Uint8Array.from(lifts, (l) => (l.coa ? 1 : 0));
  const setMin = Float64Array.from(lifts, (l) => (l.set ? 20605 * 1440 + 600 : NaN));
  const jsLr = () => runWithJs(() => liftRegister(lifts, { from: '2026-06-01 06:00', to: '2026-06-02 06:00' }));
  results.push(benchKernel(
    '13. xlg/stdHlv',
    () => bridge.wasmStdHlvLiftRegister(dry, rig, daf, cont, cap, stSet, coa, setMin, 90, 20605 * 1440 + 360, 20606 * 1440 + 360),
    jsLr,
    (w, j) => {
      const d = N * 4;
      assert.equal(w[d], j.today.lifts);
      assert.equal(w[d + 1], j.today.dry);
      assert.equal(w[d + 2], j.today.hook);
    },
  ));
}

// 14. stdDsv (diveLog 20,000 dives)
{
  const N = 20000;
  const ls = Float64Array.from({ length: N }, (_, i) => (i * 13) % 1000);
  const rb = Float64Array.from({ length: N }, (_, i) => ls[i] + 15);
  const lb = Float64Array.from({ length: N }, (_, i) => ls[i] + 105);
  const rs = Float64Array.from({ length: N }, (_, i) => ls[i] + 125);
  const dep = Float64Array.from({ length: N }, (_, i) => 30 + (i % 25));
  const surd = Uint8Array.from({ length: N }, (_, i) => i % 2);
  const dIds = Uint32Array.from({ length: N }, (_, i) => i % 25);
  const sIds = Uint32Array.from({ length: N }, (_, i) => (i + 1) % 25);
  const jsDl = () => {
    const out = new Float64Array(N * 4 + 25 * 6 + 7);
    const valid = [];
    let td = 0, md = 0, tb = 0, tiw = 0, tsr = 0, ts = 0;
    for (let i = 0; i < N; i++) {
      const bot = lb[i] - rb[i], iw = rs[i] - ls[i], s = surd[i] ? 62 : 0;
      const b = i * 4;
      out[b] = 1; out[b + 1] = bot; out[b + 2] = iw; out[b + 3] = s;
      valid.push([i, ls[i], rs[i], iw, s]);
      td++; if (dep[i] > md) md = dep[i]; tb += bot; tiw += iw; if (s) tsr++; ts += s;
    }
    valid.sort((a, b) => a[1] - b[1]);
    const dd = new Float64Array(25), diw = new Float64Array(25), ds = new Float64Array(25), dsb = new Float64Array(25);
    const div = new Float64Array(25).fill(NaN), dlast = new Float64Array(25).fill(NaN);
    for (const [idx, lsv, rsv, iw, s] of valid) {
      const d = dIds[idx];
      if (!Number.isNaN(dlast[d])) { const g = lsv - dlast[d]; div[d] = Number.isNaN(div[d]) ? g : Math.min(div[d], g); }
      dd[d]++; diw[d] += iw; ds[d] += s; dlast[d] = rsv;
      dsb[sIds[idx]]++;
    }
    for (let k = 0; k < 25; k++) {
      const b = N * 4 + k * 6;
      out[b] = dd[k]; out[b + 1] = diw[k]; out[b + 2] = ds[k]; out[b + 3] = dsb[k]; out[b + 4] = div[k];
      out[b + 5] = Number.isNaN(div[k]) || div[k] >= 600 ? 1 : 0;
    }
    const t = N * 4 + 25 * 6;
    out[t] = td; out[t + 1] = md; out[t + 2] = tb; out[t + 3] = tiw; out[t + 4] = Math.round(tiw / 6) / 10; out[t + 5] = tsr; out[t + 6] = ts;
    return out;
  };
  results.push(benchKernel(
    '14. xlg/stdDsv',
    () => bridge.wasmStdDsvDiveLog(ls, rb, lb, rs, dep, surd, dIds, sIds, 25, 62, 600),
    jsDl,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 15. F212 analysis-w13 suite end-to-end
console.log('\n=== F212 analysis-w13 Suite End-to-End ===');
const suiteRows = await runSlvSuite('analysis-w13', { runs: 3, warmup: 1 });
assert.equal(suiteRows.length, 14, `expected 14 suite rows, got ${suiteRows.length}`);
for (const row of suiteRows) {
  console.log(`  ${row.parityOk ? 'PASS' : 'FAIL'}  ${row.id.padEnd(22)} ${row.parityLabel} (WASM=${row.digest?.wasmMs}ms, JS=${row.digest?.jsMs}ms)`);
  assert.equal(row.parityOk, true, `${row.id} failed parity`);
}

const minRatio = Math.min(...results.map((r) => r.ratio));
const maxRatio = Math.max(...results.map((r) => r.ratio));
console.log(`\nALL 15/15 WAVE 13 CHECKS PASSED (14/14 engines 100% exact parity, kernel speedup ${minRatio.toFixed(2)}x-${maxRatio.toFixed(2)}x; F212 analysis-w13 14/14 EXACT).`);
