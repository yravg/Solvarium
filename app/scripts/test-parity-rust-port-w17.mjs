import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');

const wasmPkg = path.join(APP_DIR, 'src/engine/wasm/pkg');
const wasmMod = await import(pathToFileURL(path.join(wasmPkg, 'solvarium_wasm.js')).href);
wasmMod.initSync({ module: readFileSync(path.join(wasmPkg, 'solvarium_wasm_bg.wasm')) });

const { engineApi } = await import(pathToFileURL(path.join(APP_DIR, 'src/engine/engineApi.js')).href);
await engineApi.load(wasmMod);
assert.equal(engineApi.enabled(), true, 'Rust/WASM engine must be enabled');

const { runSlvSuite } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/benchmark/slvBenchSuites.ts')).href);
const bridge = await import(pathToFileURL(path.join(APP_DIR, 'src/engine/analysisWasmBridge.ts')).href);
const { rngOf } = await import(pathToFileURL(path.join(APP_DIR, 'src/schedgen/rng.ts')).href);

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function assertArrEq(w, j, label, eps = 1e-9) {
  assert.ok(w != null, `${label}: WASM returned null`);
  assert.equal(w.length, j.length, `${label}: length mismatch ${w.length} vs ${j.length}`);
  for (let i = 0; i < j.length; i++) {
    if (Number.isNaN(j[i])) assert.ok(Number.isNaN(w[i]), `${label}[${i}]: expected NaN, got ${w[i]}`);
    else assert.ok(Math.abs(w[i] - j[i]) <= eps, `${label}[${i}]: ${w[i]} vs ${j[i]}`);
  }
}

function benchKernel(name, wasmFn, jsFn, verifyFn = (w, j) => assertArrEq(w, j, name, 1e-9), iters = 7) {
  const wOut = wasmFn();
  const jOut = jsFn();
  verifyFn(wOut, jOut);
  for (let i = 0; i < 2; i++) { wasmFn(); jsFn(); }
  const wTimes = [], jTimes = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now(); wasmFn(); wTimes.push(performance.now() - t0);
    const t1 = performance.now(); jsFn(); jTimes.push(performance.now() - t1);
  }
  const wMs = median(wTimes), jMs = median(jTimes);
  const ratio = jMs / Math.max(wMs, 0.0001);
  console.log(`  PASS  ${name.padEnd(40)} WASM=${wMs.toFixed(3)}ms  JS=${jMs.toFixed(3)}ms  speedup=${ratio.toFixed(2)}x`);
  assert.ok(ratio >= 1.0, `${name}: expected WASM >= 1.0x JS speed, got ${ratio.toFixed(2)}x (WASM=${wMs.toFixed(3)}ms, JS=${jMs.toFixed(3)}ms)`);
  return { name, wMs, jMs, ratio };
}

console.log('=== Parity Swarm #49: Wave 17 FINAL Rust/WASM vs JS Parity & Speed Gate (22 Engines, 164/164 = 100%) ===');
const rows = [];

// 1. alice/autoParam.ts
{
  const n = 12000, nr = 16;
  const elig = Uint8Array.from({ length: n }, (_, i) => (i % 8 === 0 ? 0 : 1));
  const dur = Float64Array.from({ length: n }, (_, i) => 4 + (i % 20));
  const rOff = new Uint32Array(n + 1);
  const rr = new Uint32Array(n * 2), rq = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) { rr[i * 2] = i % nr; rq[i * 2] = 2 + (i % 4); rr[i * 2 + 1] = (i + 3) % nr; rq[i * 2 + 1] = 1 + (i % 3); rOff[i + 1] = (i + 1) * 2; }
  const isCrew = Uint8Array.from({ length: nr }, (_, r) => (r % 4 === 0 ? 0 : 1));
  const cap = Float64Array.from({ length: nr }, (_, r) => 6 + (r % 5));
  rows.push(benchKernel(
    '1. alice/autoParam (modes)',
    () => bridge.wasmAliceAutoparamModes(elig, dur, rOff, rr, rq, isCrew, cap),
    () => {
      const out = [0]; let added = 0;
      for (let i = 0; i < n; i++) {
        if (!elig[i] || !(dur[i] > 0)) continue;
        let br = -1, bq = 0;
        for (let k = rOff[i]; k < rOff[i + 1]; k++) { const r = rr[k], q = rq[k]; if (q >= 1 && isCrew[r] && q > bq) { bq = q; br = r; } }
        if (br < 0) continue;
        const cp = cap[br] || bq; let em = false;
        for (let k = Math.max(1, Math.ceil(bq / 2)); k <= Math.min(cp, 2 * bq); k++) {
          if (k !== bq) { out.push(i, br, k, Math.max(1, Math.ceil((dur[i] * bq) / k))); em = true; }
        }
        if (em) added++;
      }
      out[0] = added; return Float64Array.from(out);
    },
  ));
}

// 2. alice/crews.ts
{
  const m = 60000, nr = 32;
  const rr = Uint32Array.from({ length: m }, (_, i) => i % nr);
  const rq = Float64Array.from({ length: m }, (_, i) => 1 + (i % 7));
  rows.push(benchKernel(
    '2. alice/crews (bounds)',
    () => bridge.wasmAliceCrewsBounds(nr, rr, rq),
    () => {
      const out = new Float64Array(nr * 2);
      for (let i = 0; i < m; i++) { const b = rr[i] * 2; if (rq[i] > out[b]) out[b] = rq[i]; out[b + 1] += rq[i]; }
      for (let r = 0; r < nr; r++) if (out[r * 2] > out[r * 2 + 1]) out[r * 2 + 1] = out[r * 2];
      return out;
    },
  ));
}

// 3. alice/rateDur.ts
{
  const n = 20000, nr = 16;
  const elig = Uint8Array.from({ length: n }, (_, i) => (i % 9 === 0 ? 0 : 1));
  const dur = Float64Array.from({ length: n }, (_, i) => 3 + (i % 15));
  const qty = Float64Array.from({ length: n }, (_, i) => 50 + (i % 300));
  const rOff = new Uint32Array(n + 1);
  const rr = new Uint32Array(n * 2), rq = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) { rr[i * 2] = i % nr; rq[i * 2] = 1 + (i % 4); rr[i * 2 + 1] = (i + 5) % nr; rq[i * 2 + 1] = 2 + (i % 3); rOff[i + 1] = (i + 1) * 2; }
  const rate = Float64Array.from({ length: nr }, (_, r) => 5 + r * 2);
  const isCrew = Uint8Array.from({ length: nr }, (_, r) => (r % 5 === 0 ? 0 : 1));
  rows.push(benchKernel(
    '3. alice/rateDur (batch)',
    () => bridge.wasmAliceRatedurBatch(elig, dur, qty, rOff, rr, rq, rate, isCrew, 5),
    () => {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        if (!elig[i] || !(dur[i] > 0)) { out[i] = dur[i]; continue; }
        let br = -1, bq = 0;
        for (let k = rOff[i]; k < rOff[i + 1]; k++) { const r = rr[k], q = rq[k]; if (q >= 1 && isCrew[r] && rate[r] > 0 && q > bq) { bq = q; br = r; } }
        out[i] = br >= 0 && qty[i] > 0 ? Math.max(5, Math.ceil(qty[i] / (rate[br] * bq) / 5 - 1e-9) * 5) : dur[i];
      }
      return out;
    },
  ));
}

// 4. alice/roundUp.ts
{
  const n = 80000;
  const days = Float64Array.from({ length: n }, (_, i) => (i % 13 === 0 ? 0 : (i % 97) * 0.37));
  rows.push(benchKernel(
    '4. alice/roundUp (batch)',
    () => bridge.wasmAliceRoundUpDaysBatch(days, 5),
    () => Float64Array.from(days, (d) => (!(d > 0) ? 0 : Math.max(5, Math.ceil(d / 5 - 1e-9) * 5))),
  ));
}

// 5. gantt/overloadBar.ts
{
  const n = 20000, span = 6000;
  const wf = Int32Array.from({ length: n }, (_, i) => (i * 7) % (span - 10));
  const wt = Int32Array.from({ length: n }, (_, i) => wf[i] + (i % 5));
  rows.push(benchKernel(
    '5. gantt/overloadBar (barRects)',
    () => bridge.wasmGanttOverloadRects(span, wf, wt, 4.5),
    () => {
      const flags = new Uint8Array(span + 2);
      for (let i = 0; i < n; i++) for (let d = wf[i]; d <= wt[i]; d++) flags[d] = 1;
      const out = []; let s = -1;
      for (let d = 0; d < flags.length; d++) {
        if (flags[d] && s < 0) s = d;
        if (!flags[d] && s >= 0) { const a = s, b = d - 1; out.push(a, b, +(a * 4.5).toFixed(1), Math.max(2, +((b - a + 1) * 4.5).toFixed(1))); s = -1; }
      }
      return Float64Array.from(out);
    },
  ));
}

// 6. gantt/progress.ts
{
  const n = 20000, kPer = 4;
  const sOff = new Uint32Array(n + 1);
  const sW = new Float64Array(n * kPer), sP = new Float64Array(n * kPer);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < kPer; k++) { sW[i * kPer + k] = (k + 1) * 10; sP[i * kPer + k] = (i * 7 + k * 23) % 101; }
    sOff[i + 1] = (i + 1) * kPer;
  }
  // Also assert exact parity of progressPctBatch & activityBacBatch
  assertArrEq(
    bridge.wasmGanttProgressPctBatch(Float64Array.of(0, 10), Uint8Array.of(1, 0), Float64Array.of(0, 10), Float64Array.of(0, 4), Float64Array.of(NaN, 65), Float64Array.of(NaN, 50), Float64Array.of(0, 100), 0),
    Float64Array.of(100, 65),
    '6. gantt/progress (progressPctBatch)',
  );
  rows.push(benchKernel(
    '6. gantt/progress (stepsPctBatch)',
    () => bridge.wasmGanttStepsPctBatch(sOff, sW, sP),
    () => {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let ws = 0, wps = 0;
        for (let k = sOff[i]; k < sOff[i + 1]; k++) {
          const w = sW[k]; if (w > 0) { ws += w; wps += w * Math.max(0, Math.min(100, sP[k])); }
        }
        out[i] = ws > 0 ? Math.round(wps / ws) : NaN;
      }
      return out;
    },
  ));
}

// 7. gantt/rowWindow.ts
{
  const nr = 50000, q = 20000;
  const tops = new Float64Array(nr + 1);
  for (let i = 0; i < nr; i++) tops[i + 1] = tops[i] + (24 + (i % 3) * 6);
  const st = Float64Array.from({ length: q }, (_, i) => (i * 113) % tops[nr]);
  const vh = Float64Array.from({ length: q }, () => 720);
  rows.push(benchKernel(
    '7. gantt/rowWindow (windowBatch)',
    () => bridge.wasmGanttRowWindowBatch(tops, st, vh, 12),
    () => {
      const out = new Float64Array(q * 4);
      const at = (y) => { let lo = 0, hi = nr; while (lo < hi) { const m = (lo + hi) >> 1; if (tops[m + 1] <= y) lo = m + 1; else hi = m; } return lo; };
      for (let i = 0; i < q; i++) {
        const fr = Math.max(0, at(st[i]) - 12), to = Math.max(fr, Math.min(nr, at(st[i] + vh[i] - 1) + 13));
        out[i * 4] = fr; out[i * 4 + 1] = to; out[i * 4 + 2] = tops[fr]; out[i * 4 + 3] = tops[nr] - tops[to];
      }
      return out;
    },
  ));
}

// 8. gen/units.ts
{
  const n = 80000;
  const hrs = Float64Array.from({ length: n }, (_, i) => (i % 11 === 0 ? 0 : (i % 200) * 0.5));
  rows.push(benchKernel(
    '8. gen/units (toDaysBatch)',
    () => bridge.wasmGenUnitsToDaysBatch(hrs, 8),
    () => Float64Array.from(hrs, (h) => (h > 0 ? Math.max(1, Math.ceil(h / 8 - 1e-9)) : 0)),
  ));
}

// 9. parity/lagCalendar.ts
{
  const n = 80000;
  const ts = Float64Array.from({ length: n }, (_, i) => 1700000000000 + i * 123456);
  const ns = Float64Array.from({ length: n }, (_, i) => (i % 40) - 10);
  rows.push(benchKernel(
    '9. parity/lagCalendar (elapsedAdd)',
    () => bridge.wasmParityElapsedAddBatch(ts, ns, 60000),
    () => Float64Array.from(ts, (t, i) => (Math.floor(t / 60000) + ns[i]) * 60000),
  ));
}

// 10. parity/mspProgress.ts
{
  const n = 30000, zero = 1704067200000;
  const st = Uint8Array.from({ length: n }, (_, i) => i % 3);
  const dur = Float64Array.from({ length: n }, (_, i) => (1 + (i % 20)) * 480);
  const hpd = Float64Array.from({ length: n }, () => 8);
  const asMs = Float64Array.from({ length: n }, (_, i) => (i % 4 === 0 ? NaN : zero + (i % 30) * 86400000));
  const aeMs = Float64Array.from({ length: n }, (_, i) => (i % 5 === 0 ? NaN : zero + (i % 30 + 4) * 86400000));
  const calMeta = { C0: { hoursPerDay: 8 }, C1: { hoursPerDay: 8 } };
  const jsTasks = Array.from({ length: n }, (_, i) => ({
    id: i,
    cal: i % 2 === 0 ? 'C0' : 'C1',
    status: st[i] === 0 ? 'NotStart' : st[i] === 2 ? 'Complete' : 'Active',
    dur: dur[i],
    actStart: Number.isFinite(asMs[i]) ? asMs[i] : null,
    actEnd: Number.isFinite(aeMs[i]) ? aeMs[i] : null,
  }));
  const byId = new Map(jsTasks.map((t) => ['A' + t.id, { id: 'A' + t.id }]));
  const taskIdMap = Array.from({ length: n }, (_, i) => 'A' + i);
  const day = (ms) => Math.max(0, Math.floor((ms - zero) / 86400000));
  rows.push(benchKernel(
    '10. parity/mspProgress (presentBatch)',
    () => bridge.wasmParityMspPresentBatch(zero, st, dur, hpd, asMs, aeMs),
    () => {
      const out = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) {
        const t = jsTasks[i];
        const a = byId.get(taskIdMap[t.id]);
        if (!a || t.status === 'NotStart') { out[i * 3] = NaN; out[i * 3 + 1] = NaN; out[i * 3 + 2] = NaN; continue; }
        out[i * 3] = t.dur / (60 * calMeta[t.cal].hoursPerDay);
        const aS = t.actStart != null ? day(t.actStart) : NaN;
        const aF = t.actEnd != null ? (Number.isFinite(aS) ? Math.max(aS, Math.ceil((t.actEnd - zero) / 86400000)) : Math.ceil((t.actEnd - zero) / 86400000)) : NaN;
        out[i * 3 + 1] = aS; out[i * 3 + 2] = aF;
      }
      return out;
    },
  ));
}

// 11. parity/rscDragCore.ts
{
  const n = 50000;
  const u = Float64Array.from({ length: n }, (_, i) => (i % 7 === 0 ? NaN : (i % 100) * 60));
  const hpd = Float64Array.from({ length: n }, (_, i) => 8 + (i % 3) * 2);
  const jsUnits = Array.from(u, (v) => (Number.isFinite(v) ? v : null));
  const jsTasks = Array.from({ length: n }, (_, i) => ({ code: 'T' + i, cal: 'C' + (i % 3) }));
  const calMeta = { C0: { hoursPerDay: 8 }, C1: { hoursPerDay: 10 }, C2: { hoursPerDay: 12 } };
  rows.push(benchKernel(
    '11. parity/rscDragCore (dragMap)',
    () => bridge.wasmParityRscDragMap(60000, u, hpd),
    () => {
      const out = new Float64Array(n * 2), U = 3600000 / 60000;
      jsTasks.forEach((t, i) => {
        const val = jsUnits[i];
        if (val == null) { out[i * 2] = NaN; out[i * 2 + 1] = NaN; return; }
        const h = val / U;
        out[i * 2] = h;
        out[i * 2 + 1] = h / ((calMeta[t.cal] || {}).hoursPerDay || 8);
      });
      return out;
    },
  ));
}

// 12. parity/spiderLimits.ts
{
  const nt = 5000, nc = 4, nr = 20, nAsg = 5000, nRc = 80;
  const taskHrs = Float64Array.from({ length: nt }, (_, i) => 8 + (i % 40));
  const acC = Uint32Array.from({ length: nt }, (_, i) => i % nc);
  const acT = Uint32Array.from({ length: nt }, (_, i) => i);
  const acF = Float64Array.from({ length: nt }, (_, i) => 100 + (i % 50));
  const acH = Float64Array.from({ length: nt }, (_, i) => 5 + (i % 10));
  const rcC = Uint32Array.from({ length: nRc }, (_, i) => i % nc);
  const rcR = Uint32Array.from({ length: nRc }, (_, i) => i % nr);
  const rcH = Float64Array.from({ length: nRc }, (_, i) => 10 + (i % 15));
  const asgR = Uint32Array.from({ length: nAsg }, (_, i) => i % nr);
  const asgT = Uint32Array.from({ length: nAsg }, (_, i) => i % nt);
  const asgN = Float64Array.from({ length: nAsg }, (_, i) => 1 + (i % 3));
  rows.push(benchKernel(
    '12. parity/spiderLimits (costAgg)',
    () => bridge.wasmParitySpiderCostLimitsAgg(nt, nc, nr, taskHrs, acC, acT, acF, acH, rcC, rcR, rcH, asgR, asgT, asgN),
    () => {
      const out = new Float64Array((nc + 1) * nt);
      for (let i = 0; i < nt; i++) out[acC[i] * nt + acT[i]] += acF[i] + acH[i] * taskHrs[acT[i]];
      for (let i = 0; i < nRc; i++) for (let j = 0; j < nAsg; j++) if (asgR[j] === rcR[i]) out[rcC[i] * nt + asgT[j]] += rcH[i] * taskHrs[asgT[j]] * asgN[j];
      for (let c = 0; c < nc; c++) for (let t = 0; t < nt; t++) out[nc * nt + t] += out[c * nt + t];
      return out;
    },
    (w, j) => assertArrEq(w, j, '12. parity/spiderLimits', 1e-6),
  ));
}

// 13. parity/spiderPools.ts
{
  const n = 10000;
  const priors = Float64Array.from({ length: n }, (_, i) => (i % 5 === 0 ? NaN : (i * 13) % 50));
  const rates = Float64Array.from({ length: n }, (_, i) => (i % 7 === 0 ? NaN : (i * 17) % 120));
  rows.push(benchKernel(
    '13. parity/spiderPools (orderPool)',
    () => bridge.wasmParitySpiderPoolOrder(priors, rates),
    () => {
      const idx = Array.from({ length: n }, (_, i) => i);
      const at = (i) => (Number.isFinite(priors[i]) ? priors[i] : Infinity);
      const rt = (i) => (Number.isFinite(priors[i]) && Number.isFinite(rates[i]) ? rates[i] : Infinity);
      idx.sort((a, b) => at(a) - at(b) || rt(a) - rt(b) || a - b);
      return Uint32Array.from(idx);
    },
    (w, j) => assertArrEq(w, j, '13. parity/spiderPools', 0),
  ));
}

// 14. parity/spiderProject.ts
{
  const n = 6000, nCal = 200;
  const taskCal = new Uint32Array(n);
  const calOff = Uint32Array.of(0, nCal);
  const calS = Float64Array.from({ length: nCal }, (_, k) => k * 86400000);
  const calE = Float64Array.from({ length: nCal }, (_, k) => k * 86400000 + 28800000);
  const es = Float64Array.from({ length: n }, (_, i) => (i % 150) * 86400000);
  const ef = Float64Array.from({ length: n }, (_, i) => ((i % 150) + 5) * 86400000);
  rows.push(benchKernel(
    '14. parity/spiderProject (duration)',
    () => bridge.wasmParitySpiderProjectDuration(taskCal, es, ef, calOff, calS, calE),
    () => {
      const segs = [];
      for (let i = 0; i < n; i++) {
        let lo = 0, hi = nCal;
        while (lo < hi) { const m = (lo + hi) >> 1; if (calS[m] <= es[i]) lo = m + 1; else hi = m; }
        for (let k = Math.max(0, lo - 1); k < nCal && calS[k] < ef[i]; k++) {
          const a = Math.max(calS[k], es[i]), b = Math.min(calE[k], ef[i]);
          if (b > a) segs.push([a, b]);
        }
      }
      segs.sort((p, q) => p[0] - q[0]);
      let tot = 0, ca = segs[0][0], cb = segs[0][1];
      for (let i = 1; i < segs.length; i++) { if (segs[i][0] <= cb) cb = Math.max(cb, segs[i][1]); else { tot += cb - ca; ca = segs[i][0]; cb = segs[i][1]; } }
      return (tot + cb - ca) / 3600000;
    },
    (w, j) => assert.ok(Math.abs(w - j) <= 1e-9, `spiderProjectDuration: ${w} vs ${j}`),
  ));
}

// 15. progress/dataDate.ts
{
  const n = 50000;
  const act = Float64Array.from({ length: n }, (_, i) => (i % 17 === 0 ? NaN : 1700000000000 + ((i * 997) % 100000) * 1000));
  const jsAct = Array.from(act, (v) => (Number.isFinite(v) ? v : null));
  rows.push(benchKernel(
    '15. progress/dataDate (checkDataDate)',
    () => bridge.wasmProgressCheckDataDate(1700050000000, act),
    () => {
      const xs = jsAct.filter((v) => typeof v === 'number' && Number.isFinite(v));
      let latest = -Infinity;
      for (let i = 0; i < xs.length; i++) if (xs[i] > latest) latest = xs[i];
      return Float64Array.of(1700050000000, latest, 1700050000000 < latest ? 2 : 0);
    },
  ));
}

// 16. quality/trend.ts
{
  const n = 40000;
  const sc = Float64Array.from({ length: n }, (_, i) => (i * 13) % 101);
  const series = Array.from(sc, (score, i) => ({ score, label: 'R' + i }));
  rows.push(benchKernel(
    '16. quality/trend (sparkline)',
    () => bridge.wasmQualityTrendSparkline(sc, 160, 36, 4),
    () => {
      const X = (i) => 4 + (152 * i) / (n - 1);
      const Y = (v) => 32 - (28 * Math.max(0, Math.min(100, v))) / 100;
      const dots = series.map((p, i) => ({ x: X(i), y: Y(p.score), score: p.score, label: p.label }));
      const out = new Float64Array(3 + n * 2);
      out[0] = series[0].score; out[1] = series[n - 1].score; out[2] = Math.round((out[1] - out[0]) * 10) / 10;
      for (let i = 0; i < n; i++) { out[3 + i * 2] = dots[i].x; out[3 + i * 2 + 1] = dots[i].y; }
      return out;
    },
  ));
}

// 17. risk/fingerprint.ts
{
  const n = 400000;
  const bytes = Uint8Array.from({ length: n }, (_, i) => 48 + (i % 74));
  const str = Buffer.from(bytes).toString('latin1');
  rows.push(benchKernel(
    '17. risk/fingerprint (fnv1a)',
    () => bridge.wasmRiskFnv1aBytes(bytes),
    () => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; },
    (w, j) => assert.equal(w, j),
  ));
}

// 18. risk/spiderSampler.ts
{
  const n = 40000, day0 = 1704067200000;
  const rs = Float64Array.from({ length: n }, (_, i) => day0 + (i % 100) * 86400000);
  const rf = Float64Array.from({ length: n }, (_, i) => day0 + ((i % 100) + 5) * 86400000);
  const tf = Float64Array.from({ length: n }, (_, i) => (i % 4 === 0 ? 0 : 10));
  const comp = Uint8Array.from({ length: n }, (_, i) => (i % 9 === 0 ? 1 : 0));
  const jsTasks = Array.from({ length: n }, (_, i) => ({ status: comp[i] ? 'Complete' : 'Active' }));
  const dayOf = (ms) => (ms - day0) / 86400000;
  rows.push(benchKernel(
    '18. risk/spiderSampler (mapDays)',
    () => bridge.wasmRiskSpiderMapDays(day0, rs, rf, tf, comp),
    () => {
      const out = new Float64Array(n * 3);
      jsTasks.forEach((t, i) => {
        const s = Math.floor(dayOf(rs[i]));
        out[i * 3] = s; out[i * 3 + 1] = Math.max(s, Math.ceil(dayOf(rf[i])));
        out[i * 3 + 2] = tf[i] <= 0 && t.status !== 'Complete' ? 1 : 0;
      });
      return out;
    },
  ));
}

// 19. risk/uncertainty.ts
{
  const n = 25000;
  const ic = Uint8Array.from({ length: n }, (_, i) => (i % 10 === 0 ? 1 : 0));
  const il = Uint8Array.from({ length: n }, (_, i) => (i % 15 === 0 ? 1 : 0));
  const ia = Uint8Array.from({ length: n }, (_, i) => (i % 4 === 0 ? 1 : 0));
  const dur = Float64Array.from({ length: n }, (_, i) => 2 + (i % 20));
  const rem = Float64Array.from({ length: n }, (_, i) => 1 + (i % 10));
  const hi = Uint8Array.from({ length: n }, (_, i) => (i % 3 === 0 ? 1 : 0));
  const cr = Uint8Array.from({ length: n }, (_, i) => (i % 6 === 0 ? 1 : 0));
  const es = Float64Array.from({ length: n }, (_, i) => (i * 19) % 500);
  rows.push(benchKernel(
    '19. risk/uncertainty (coverage)',
    () => bridge.wasmRiskUncertaintyCoverage(ic, il, ia, dur, rem, hi, cr, es, true),
    () => {
      let tot = 0, rng = 0; const cs = [];
      for (let i = 0; i < n; i++) {
        if (ic[i] || il[i]) continue;
        const ml = ia[i] ? rem[i] : dur[i];
        if (!(ml > 0)) continue;
        tot++; if (hi[i]) rng++;
        if (cr[i]) cs.push([i, hi[i], es[i]]);
      }
      cs.sort((a, b) => a[2] - b[2]);
      const out = new Int32Array(3 + cs.length * 2);
      out[0] = tot; out[1] = rng; out[2] = tot - rng;
      for (let k = 0; k < cs.length; k++) { out[3 + k * 2] = cs[k][0]; out[3 + k * 2 + 1] = cs[k][1]; }
      return out;
    },
    (w, j) => assertArrEq(w, j, '19. risk/uncertainty', 0),
  ));
}

// 20. saturateLock.ts
{
  const nr = 32, nActs = 4000, m = nActs * 2;
  const rc = Float64Array.from({ length: nr }, (_, r) => 5 + r);
  const pr = Float64Array.from({ length: nr }, (_, r) => (r % 3 === 0 ? 10 : NaN));
  const lk = Uint8Array.from({ length: nr }, (_, r) => (r % 7 === 0 ? 1 : 0));
  const rr = new Uint32Array(m), rq = new Float64Array(m);
  const jsRes = Array.from({ length: nr }, (_, r) => ({ id: 'R' + r, cap: rc[r] }));
  const jsActs = Array.from({ length: nActs }, (_, i) => {
    const r0 = i % nr, r1 = (i + 5) % nr, q0 = 1 + (i % 5), q1 = 1 + ((i + 2) % 4);
    rr[i * 2] = r0; rq[i * 2] = q0; rr[i * 2 + 1] = r1; rq[i * 2 + 1] = q1;
    return { req: { ['R' + r0]: q0, ['R' + r1]: q1 } };
  });
  rows.push(benchKernel(
    '20. saturateLock (saturateCaps)',
    () => bridge.wasmSaturateCaps(nr, rc, pr, lk, rr, rq),
    () => Float64Array.from(jsRes, (r, idx) => {
      if (lk[idx]) return NaN;
      const dem = jsActs.reduce((s, a) => s + ((a.req || {})[r.id] || 0), 0);
      return Math.max(Number.isFinite(pr[idx]) ? pr[idx] : r.cap, dem);
    }),
  ));
}

// 21. schedgen/eval/holdout.ts
{
  const n = 25000, nt = 24;
  const at = Uint32Array.from({ length: n }, (_, i) => i % nt);
  const ad = Float64Array.from({ length: n }, (_, i) => 2 + ((i * 17) % 40));
  const ld = Float64Array.from({ length: nt }, (_, t) => 15 + (t % 10));
  rows.push(benchKernel(
    '21. schedgen/eval/holdout (durEval)',
    () => bridge.wasmSchedgenHoldoutDurEval(at, ad, nt, ld),
    () => {
      const bs = Array.from({ length: nt }, () => []);
      for (let i = 0; i < n; i++) bs[at[i]].push(ad[i]);
      return Int32Array.from(bs, (ds, t) => {
        if (!ds.length) return -1;
        ds.sort((a, b) => a - b);
        const med = ds[ds.length >> 1];
        return Math.abs(Math.log(ld[t] / med)) <= Math.LN2 ? 1 : 0;
      });
    },
    (w, j) => assertArrEq(w, j, '21. schedgen/eval/holdout', 0),
  ));
}

// 22. schedgen/rng.ts
{
  const n = 50000;
  rows.push(benchKernel(
    '22. schedgen/rng (normalBatch)',
    () => bridge.wasmSchedgenNormalBatch(42, n),
    () => {
      const r = rngOf(42), out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = r.normal();
      return out;
    },
    (w, j) => assertArrEq(w, j, '22. schedgen/rng', 1e-12),
  ));
}

// Verify F212 suite integration
const suiteRows = await runSlvSuite('analysis-w17', { warmup: 1, runs: 3 });
assert.equal(suiteRows.length, 22, 'analysis-w17 must report all 22 benchmark rows');
for (const r of suiteRows) {
  assert.equal(r.parityOk, true, `F212 analysis-w17 parity failed for ${r.id}: ${r.parityLabel}`);
}
const minRatio = Math.min(...rows.map((r) => r.ratio));
const maxRatio = Math.max(...rows.map((r) => r.ratio));
console.log(`\nALL 22/22 WAVE 17 FINAL ENGINES PASSED: 100% exact parity, speedup range ${minRatio.toFixed(2)}x .. ${maxRatio.toFixed(2)}x, F212 analysis-w17 suite 22/22 PASS.`);
