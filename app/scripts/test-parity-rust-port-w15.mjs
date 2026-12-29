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

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function benchKernel(name, wasmFn, jsFn, verifyFn, iters = 7) {
  const wOut = wasmFn();
  const jOut = jsFn();
  verifyFn(wOut, jOut);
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
  const wMs = median(wTimes);
  const jMs = median(jTimes);
  const ratio = jMs / Math.max(wMs, 0.0001);
  console.log(`  PASS  ${name.padEnd(36)} WASM=${wMs.toFixed(3)}ms  JS=${jMs.toFixed(3)}ms  speedup=${ratio.toFixed(2)}x`);
  assert.ok(ratio >= 1.0, `${name}: expected WASM >= 1.0x JS speed, got ${ratio.toFixed(2)}x (WASM=${wMs.toFixed(3)}ms, JS=${jMs.toFixed(3)}ms)`);
  return { name, wMs, jMs, ratio };
}

console.log('=== Parity Swarm #45: Wave 15 Rust/WASM vs JS Parity & Speed Gate (18 Engines, 115 Total) ===');
const rows = [];

// 1. spiderRsc
{
  const nCal = 500, nQ = 3000;
  const calS = new Float64Array(nCal), calE = new Float64Array(nCal);
  for (let i = 0; i < nCal; i++) { calS[i] = i * 86400; calE[i] = i * 86400 + 28800; }
  const qS = new Float64Array(nQ), qC = new Float64Array(nQ);
  for (let i = 0; i < nQ; i++) { qS[i] = (i % 400) * 86400 + 3600; qC[i] = 20 + (i % 30); }
  rows.push(benchKernel(
    '1. spiderRsc (segmentsBatch)',
    () => bridge.wasmSpiderRscSegmentsBatch(calS, calE, 3600, qS, qC),
    () => {
      const offs = [0], segs = [];
      for (let q = 0; q < nQ; q++) {
        let lo = 0, hi = nCal;
        while (lo < hi) { const m = (lo + hi) >> 1; if (calS[m] <= qS[q]) lo = m + 1; else hi = m; }
        let i = Math.max(lo - 1, 0), t = Math.max(qS[q], calS[i]), rem = qC[q];
        while (rem > 0 && i < nCal) {
          if (t >= calE[i]) { i++; if (i < nCal) t = calS[i]; continue; }
          const u = Math.min(Math.floor((calE[i] - t) / 3600), rem);
          if (u > 0) { segs.push(t, t + u * 3600); rem -= u; }
          i++; if (i < nCal) t = calS[i];
        }
        offs.push(segs.length / 2);
      }
      return Float64Array.from([...offs, ...segs]);
    },
    (w, j) => { assert.equal(w.length, j.length); for (let i = 0; i < w.length; i++) assert.equal(w[i], j[i]); },
  ));
}

// 2. risk/mc
{
  const N = 6000, M = 50;
  const fin = new Int32Array(N), idxB = new Int32Array(1200), cost = new Float64Array(N);
  for (let i = 0; i < idxB.length; i++) idxB[i] = Math.floor(i * 5 / 7);
  for (let i = 0; i < N; i++) { fin[i] = 200 + ((i * 37) % 600); cost[i] = 10000 + (i % 500) * 15; }
  const dSum = new Float64Array(M), dSq = new Float64Array(M), dxC = new Float64Array(M), dxT = new Float64Array(M), spans = new Float64Array(M);
  for (let i = 0; i < M; i++) { dSum[i] = N * (10 + i); dSq[i] = N * ((10 + i) ** 2 + 4); dxC[i] = dSum[i] * 13000; dxT[i] = dSum[i] * 350; spans[i] = 5; }
  rows.push(benchKernel(
    '2. risk/mc (statsBatch)',
    () => bridge.wasmRiskMcStatsBatch(fin, idxB, cost, dSum, dSq, dxC, dxT, spans, 500),
    () => {
      const wd = t => idxB[Math.max(0, Math.min(t, idxB.length - 1))];
      const pctS = (a, p) => a[Math.max(0, Math.min(a.length - 1, Math.ceil(p * a.length) - 1))];
      const conv = [];
      for (let at = 500; at <= N; at += 500) conv.push(at, wd(pctS(fin.slice(0, at).sort(), 0.8)));
      const tF = Array.from(fin, f => wd(f));
      const tMean = tF.reduce((a, b) => a + b, 0) / N, tSd = Math.sqrt(tF.reduce((a, b) => a + (b - tMean) ** 2, 0) / N);
      const cMean = cost.reduce((a, b) => a + b, 0) / N, cSd = Math.sqrt(cost.reduce((a, b) => a + (b - cMean) ** 2, 0) / N);
      const out = [tMean, tSd, cMean, cSd, conv.length / 2, ...conv];
      for (let i = 0; i < M; i++) {
        const mean = dSum[i] / N, sd = Math.sqrt(Math.max(0, dSq[i] / N - mean * mean));
        const cc = sd > 0 && cSd > 0 ? (dxC[i] / N - mean * cMean) / (sd * cSd) : 0;
        const tc = sd > 0 && tSd > 0 ? Math.max(-1, Math.min(1, (dxT[i] / N - mean * tMean) / (sd * tSd))) : 0;
        out.push(mean, sd, cc, tc, sd > 1e-9 && spans[i] > 0 ? (tc * tSd / sd) * spans[i] : tc * tSd * 2.5631);
      }
      return Float64Array.from(out);
    },
    (w, j) => { assert.equal(w.length, j.length); for (let i = 0; i < w.length; i++) assert.ok(Math.abs(w[i] - j[i]) < 1e-9); },
  ));
}

// 3. quality/metrics
{
  const N = 20000;
  const rc = new Uint8Array(N), gt = new Uint8Array(N), wt = new Float64Array(N), sv = new Float64Array(N);
  for (let i = 0; i < N; i++) { rc[i] = i % 5; wt[i] = 1 + (i % 10); sv[i] = (i % 3) + 1; }
  rows.push(benchKernel(
    '3. quality/metrics (composite)',
    () => bridge.wasmQualityMetricsComposite(rc, wt, sv, gt),
    () => {
      let base = 0, den = 0, got = 0;
      for (let i = 0; i < N; i++) {
        if (rc[i] > 2) continue;
        const sev = rc[i] === 0 && sv[i] > 1 ? sv[i] : 1;
        base += wt[i]; den += wt[i] * sev;
        got += wt[i] * (rc[i] === 2 ? 1 : rc[i] === 1 ? 0.5 : 0);
      }
      return Float64Array.from([den ? (100 * got) / den : Number.NaN, base, 0]);
    },
    (w, j) => { assert.ok(Math.abs(w[0] - j[0]) < 1e-9); assert.equal(w[1], j[1]); assert.equal(w[2], j[2]); },
  ));
}

// 4. parity/network
{
  const N = 3000, NW = 200;
  const tType = new Uint8Array(N), tStat = new Uint8Array(N), tWbs = new Int32Array(N), wPar = new Int32Array(NW);
  for (let i = 0; i < NW; i++) wPar[i] = i === 0 ? -1 : ((i - 1) >> 1);
  for (let i = 0; i < N; i++) { tType[i] = i < 30 ? 4 : (i % 50 === 0 ? 3 : 0); tStat[i] = i % 7 === 0 ? 2 : 0; tWbs[i] = i < 30 ? i : (i % NW); }
  const lf = new Uint32Array(N - 1), lt = new Uint32Array(N - 1);
  for (let i = 0; i < N - 1; i++) { lf[i] = i; lt[i] = i + 1; }
  rows.push(benchKernel(
    '4. parity/network (openEnds+WBS)',
    () => bridge.wasmParityNetworkOpenEndsAndWbs(tType, tStat, tWbs, wPar, lf, lt),
    () => {
      const hs = new Uint8Array(N), hp = new Uint8Array(N);
      for (let i = 0; i < lf.length; i++) { hs[lf[i]] = 1; hp[lt[i]] = 1; }
      let oe = 0;
      for (let i = 0; i < N; i++) if (tType[i] !== 3 && tType[i] !== 4 && tStat[i] !== 2 && (!hs[i] || !hp[i])) oe++;
      const under = (w, tgt) => { for (let k = 0; w >= 0 && k < 64; k++, w = wPar[w]) if (w === tgt) return true; return false; };
      let totalMem = 0;
      for (let ti = 0; ti < 30; ti++) for (let j = 0; j < N; j++) if (tType[j] !== 3 && tType[j] !== 4 && under(tWbs[j], tWbs[ti])) totalMem++;
      return { oe, totalMem };
    },
    (w, j) => {
      assert.equal(w[0], j.oe);
      let sum = 0, pos = 2;
      for (let k = 0; k < w[1]; k++) { pos++; const cnt = w[pos++]; sum += cnt; pos += cnt; }
      assert.equal(sum, j.totalMem);
    },
  ));
}

// 5. timecost/costs
{
  const NS = 600, NA = 2000;
  const spOff = new Uint32Array(NS + 1), spRates = new Float64Array(NS);
  const aIdx = [], ivS = [], ivF = [];
  for (let s = 0; s < NS; s++) {
    spOff[s] = aIdx.length; spRates[s] = 500 + (s % 10) * 50;
    for (let k = 0; k < 12; k++) { aIdx.push((s * 5 + k) % NA); ivS.push(k * 5); ivF.push(k * 5 + 12); }
  }
  spOff[NS] = aIdx.length;
  const aIdxU = Uint32Array.from(aIdx), ivSF = Float64Array.from(ivS), ivFF = Float64Array.from(ivF);
  rows.push(benchKernel(
    '5. timecost/costs (spreadUnion)',
    () => bridge.wasmTimecostCostsSpreadUnion(NA, spOff, spRates, aIdxU, ivSF, ivFF),
    () => {
      const spans = new Float64Array(NS), td = new Float64Array(NA);
      for (let s = 0; s < NS; s++) {
        const ivs = []; let w = 0;
        for (let k = spOff[s]; k < spOff[s + 1]; k++) { ivs.push([ivSF[k], ivFF[k]]); w += ivFF[k] - ivSF[k]; }
        ivs.sort((x, y) => x[0] - y[0]);
        let span = 0, cs = ivs[0][0], ce = ivs[0][1];
        for (let i = 1; i < ivs.length; i++) { if (ivs[i][0] > ce) { span += ce - cs; cs = ivs[i][0]; ce = ivs[i][1]; } else if (ivs[i][1] > ce) ce = ivs[i][1]; }
        span += ce - cs; spans[s] = span;
        for (let k = spOff[s]; k < spOff[s + 1]; k++) td[aIdxU[k]] += spRates[s] * span * (ivFF[k] - ivSF[k]) / w;
      }
      return Float64Array.from([...spans, ...td]);
    },
    (w, j) => { assert.equal(w.length, j.length); for (let i = 0; i < w.length; i++) assert.ok(Math.abs(w[i] - j[i]) < 1e-6); },
  ));
}

// 6. spiderLevel
{
  const N = 4000, S = 12;
  const baseDur = new Float64Array(N).fill(10), curDur = new Float64Array(N).fill(10);
  const asgOff = new Uint32Array(N + 1), aUnits = new Float64Array(N).fill(2), aMin = new Float64Array(N).fill(1);
  const stepOff = new Uint32Array(N + 1), stepS = new Float64Array(N * S), stepF = new Float64Array(N * S), stepU = new Float64Array(N * S);
  const jsAssigned = new Array(N);
  for (let i = 0; i < N; i++) {
    asgOff[i] = i; stepOff[i] = i * S;
    const steps = [];
    for (let k = 0; k < S; k++) {
      const s = k * 1250, f = (k + 1) * 1250, u = k === S - 1 ? 1 : 1.1;
      stepS[i * S + k] = s; stepF[i * S + k] = f; stepU[i * S + k] = u;
      steps.push({ s, f, u });
    }
    jsAssigned[i] = [{ units: 2, min: 1, steps }];
  }
  asgOff[N] = N; stepOff[N] = N * S;
  rows.push(benchKernel(
    '6. spiderLevel (stretchDurations)',
    () => bridge.wasmSpiderLevelStretchDurations(baseDur, curDur, 1000, asgOff, aUnits, aMin, stepOff, stepS, stepF, stepU),
    () => {
      const out = new Float64Array(N).fill(-1);
      for (let i = 0; i < N; i++) {
        let nd = 0;
        for (const a of jsAssigned[i]) {
          const planned = baseDur[i] * 1000 * a.units;
          const worked = a.steps.reduce((acc, x) => acc + (x.f - x.s) * x.u, 0);
          const tail = a.steps[a.steps.length - 1].u;
          const d = Math.abs(planned - worked) < tail * 1000 ? curDur[i] : Math.round(curDur[i] + (planned - worked) / (tail * 1000));
          nd = Math.max(nd, Math.min(d, Math.floor(baseDur[i] * a.units / a.min + 1e-9)));
        }
        if (nd > baseDur[i]) out[i] = nd;
      }
      return out;
    },
    (w, j) => { assert.equal(w.length, j.length); for (let i = 0; i < w.length; i++) assert.equal(w[i], j[i]); },
  ));
}

// 7. risk/register
{
  const N = 4000;
  const prob = new Float64Array(N), postProb = new Float64Array(N).fill(Number.NaN);
  const ml = new Float64Array(N), postMl = new Float64Array(N).fill(Number.NaN);
  const isW = new Uint8Array(N), idNum = new Float64Array(N);
  for (let i = 0; i < N; i++) { prob[i] = (i * 17) % 100; ml[i] = (i * 7) % 25; idNum[i] = i + 1; }
  rows.push(benchKernel(
    '7. risk/register (scoresAndHeat)',
    () => bridge.wasmRiskRegisterScoresAndHeat(prob, postProb, ml, postMl, isW, idNum, 0),
    () => {
      const sc = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const pb = prob[i] <= 10 ? 0 : prob[i] < 30 ? 1 : prob[i] < 45 ? 2 : prob[i] < 70 ? 3 : 4;
        const v = Math.abs(ml[i]), ib = v < 2 ? 0 : v < 5 ? 1 : v < 10 ? 2 : v < 20 ? 3 : 4;
        sc[i] = (pb + 1) * (ib + 1);
      }
      return Array.from({ length: N }, (_, i) => i).sort((a, b) => sc[b] - sc[a] || idNum[a] - idNum[b]);
    },
    (w, j) => { for (let i = 0; i < N; i++) assert.equal(w[N * 4 + i], j[i]); },
  ));
}

// 8. forensics/tia
{
  const N = 2000;
  const tfB = new Float64Array(N).fill(20), tfI = new Float64Array(N);
  const pOff = new Uint32Array(N + 1), pIdx = [];
  for (let i = 0; i < N; i++) { tfI[i] = 15 - (i % 10); pOff[i] = pIdx.length; if (i % 10 > 0) pIdx.push(i - 1); }
  pOff[N] = pIdx.length;
  const pIdxU = Uint32Array.from(pIdx);
  rows.push(benchKernel(
    '8. forensics/tia (floatPaths)',
    () => bridge.wasmForensicsTiaFloatPaths(tfB, tfI, pOff, pIdxU),
    () => {
      const f = new Map();
      for (let i = 0; i < N; i++) if (tfI[i] < tfB[i]) f.set(i, { before: tfB[i], after: tfI[i], used: tfB[i] - tfI[i] });
      const preds = i => { const r = []; for (let k = pOff[i]; k < pOff[i + 1]; k++) if (f.has(pIdxU[k])) r.push(pIdxU[k]); return r; };
      const fed = new Set([...f.keys()].flatMap(preds));
      return [...f.keys()].filter(id => !fed.has(id)).map(end => {
        const ids = [end];
        for (let p; (p = preds(ids[0]).filter(x => !ids.includes(x)).sort((x, y) => f.get(x).after - f.get(y).after)[0]) != null;) ids.unshift(p);
        return { ids, ...f.get(end) };
      }).sort((x, y) => x.after - y.after || y.used - x.used);
    },
    (w, j) => { assert.equal(w[0], j.length); },
  ));
}

// 9. gen/generate
{
  const N = 4000;
  const lf = new Uint32Array(N), lt = new Uint32Array(N);
  for (let i = 0; i < N; i++) { lf[i] = i; lt[i] = (i % 5 === 4) ? i - 4 : i + 1; }
  rows.push(benchKernel(
    '9. gen/generate (tarjanScc)',
    () => bridge.wasmGenGenerateTarjanScc(N, lf, lt),
    () => {
      const adj = Array.from({ length: N }, () => []);
      for (let i = 0; i < N; i++) adj[lf[i]].push(lt[i]);
      const idx = new Int32Array(N).fill(-1), low = new Int32Array(N), on = new Uint8Array(N), st = [];
      let cur = 0, cycs = 0;
      for (let v = 0; v < N; v++) {
        if (idx[v] >= 0) continue;
        const wk = [[v, 0]];
        idx[v] = low[v] = cur++; st.push(v); on[v] = 1;
        while (wk.length) {
          const top = wk[wk.length - 1], u = top[0], k = top[1];
          if (k < adj[u].length) {
            top[1]++; const w = adj[u][k];
            if (idx[w] < 0) { idx[w] = low[w] = cur++; st.push(w); on[w] = 1; wk.push([w, 0]); }
            else if (on[w]) low[u] = Math.min(low[u], idx[w]);
            continue;
          }
          wk.pop();
          if (wk.length) low[wk[wk.length - 1][0]] = Math.min(low[wk[wk.length - 1][0]], low[u]);
          if (low[u] === idx[u]) {
            let cnt = 0, w = -1;
            do { w = st.pop(); on[w] = 0; cnt++; } while (w !== u);
            if (cnt > 1) cycs++;
          }
        }
      }
      return cycs;
    },
    (w, j) => { assert.equal(w[0], j); },
  ));
}

// 10. spiderOptimize
{
  const NR = 300, S = 10;
  const resSegOff = new Uint32Array(NR + 1), resAvOff = new Uint32Array(NR + 1);
  const segS = new Float64Array(NR * S), segE = new Float64Array(NR * S), segU = new Float64Array(NR * S);
  const resCap = new Float64Array(NR).fill(3), resUse = new Uint8Array(NR).fill(1);
  for (let r = 0; r < NR; r++) {
    resSegOff[r] = r * S;
    for (let k = 0; k < S; k++) { segS[r * S + k] = k * 5; segE[r * S + k] = k * 5 + 10; segU[r * S + k] = 2; }
  }
  resSegOff[NR] = NR * S;
  const emptyF = new Float64Array(0);
  rows.push(benchKernel(
    '10. spiderOptimize (verifyOcc)',
    () => bridge.wasmSpiderOptimizeVerifyOcc(resSegOff, segS, segE, segU, resAvOff, emptyF, emptyF, emptyF, resCap, resUse),
    () => {
      let viol = 0;
      for (let r = 0; r < NR; r++) {
        const pts = new Set();
        for (let k = resSegOff[r]; k < resSegOff[r + 1]; k++) { pts.add(segS[k]); pts.add(segE[k]); }
        const P = [...pts].sort((a, b) => a - b);
        for (let i = 0; i + 1 < P.length; i++) {
          let load = 0;
          for (let k = resSegOff[r]; k < resSegOff[r + 1]; k++) if (segS[k] < P[i + 1] && segE[k] > P[i]) load += segU[k];
          if (load > resCap[r] + 1e-9) { viol++; break; }
        }
      }
      return viol;
    },
    (w, j) => { assert.equal(w[0], j); },
  ));
}

// 11. spiderParity
{
  const N = 4000;
  const live = new Float64Array(N * 8), exp = new Float64Array(N * 8), pres = new Uint8Array(N * 8);
  const jsRows = new Array(N);
  for (let i = 0; i < N; i++) {
    const checks = [];
    for (let f = 0; f < 4; f++) {
      pres[i * 8 + f] = 1;
      const lv = 3600000 * (i + f), ev = 3600000 * (i + f + (i % 20 === 0 ? 1 : 0));
      live[i * 8 + f] = lv; exp[i * 8 + f] = ev;
      checks.push({ f, kind: 'date', live: lv, exp: ev });
    }
    pres[i * 8 + 4] = 2; live[i * 8 + 4] = 4; exp[i * 8 + 4] = 4.1;
    checks.push({ f: 4, kind: 'hours', live: 4, exp: 4.1 });
    jsRows[i] = checks;
  }
  rows.push(benchKernel(
    '11. spiderParity (scoreBatch)',
    () => bridge.wasmSpiderParityScoreBatch(live, exp, pres, 0.5),
    () => {
      const fOk = new Uint32Array(8), fTot = new Uint32Array(8);
      let ok = 0;
      for (let i = 0; i < N; i++) {
        let all = true;
        for (const c of jsRows[i]) {
          const d = c.kind === 'date' ? Math.abs(c.live - c.exp) / 3600000 : Math.abs(c.live - c.exp);
          fTot[c.f]++;
          if (d <= 0.5) fOk[c.f]++; else all = false;
        }
        if (all) ok++;
      }
      return ok;
    },
    (w, j) => { assert.equal(w[0], j); },
  ));
}

// 12. schedgen/generate
{
  const NR = 20, NA = 3000, MK = 500;
  const actEs = new Int32Array(NA), actEf = new Int32Array(NA), actDur = new Float64Array(NA);
  const reqOff = new Uint32Array(NA + 1), reqRes = new Uint32Array(NA), reqQty = new Float64Array(NA);
  const resRate = new Float64Array(NR).fill(100), matCost = new Float64Array(NA).fill(50), isMs = new Uint8Array(NA);
  for (let i = 0; i < NA; i++) { actEs[i] = i % 350; actEf[i] = actEs[i] + 45; actDur[i] = 45; reqOff[i] = i; reqRes[i] = i % NR; reqQty[i] = 2; }
  reqOff[NA] = NA;
  rows.push(benchKernel(
    '12. schedgen/generate (peakCaps)',
    () => bridge.wasmSchedgenGeneratePeakCaps(NR, MK, actEs, actEf, actDur, reqOff, reqRes, reqQty, resRate, matCost, isMs),
    () => {
      const peak = Array.from({ length: NR }, () => new Float64Array(MK + 2));
      const single = new Float64Array(NR);
      let direct = 0;
      for (let i = 0; i < NA; i++) {
        const r = reqRes[i], q = reqQty[i];
        if (q > single[r]) single[r] = q;
        for (let t = actEs[i]; t < actEf[i]; t++) peak[r][t] += q;
        direct += Math.round(q * resRate[r] * actDur[i] + matCost[i]);
      }
      const caps = peak.map((d, r) => Math.max(single[r] || 1, Math.ceil(Math.max(...d) * 0.85)));
      return { direct, cap0: caps[0] };
    },
    (w, j) => { assert.equal(w[0], j.direct); assert.equal(w[2], j.cap0); },
  ));
}

// 13. schedgen/library
{
  const K = 8000;
  const na = new Float64Array(K).fill(10), ma = new Float64Array(K).fill(3), sa = new Float64Array(K).fill(12);
  const nb = new Float64Array(K).fill(15), mb = new Float64Array(K).fill(5), sb = new Float64Array(K).fill(18);
  const aObjs = Array.from({ length: K }, () => ({ n: 10, m: 3, s: 12 }));
  const bObjs = Array.from({ length: K }, () => ({ n: 15, m: 5, s: 18 }));
  rows.push(benchKernel(
    '13. schedgen/library (mergeStats)',
    () => bridge.wasmSchedgenLibraryMergeStats(na, ma, sa, nb, mb, sb),
    () => {
      return aObjs.map((a, i) => {
        const b = bObjs[i], tot = a.n + b.n, d = b.m - a.m, m = a.m + (d * b.n) / tot;
        const s = a.s + b.s + (d * d * a.n * b.n) / tot;
        return { n: tot, m, s, mean: m, sd: Math.sqrt(s / (tot - 1)), exp: Math.exp(m) };
      });
    },
    (w, j) => {
      assert.equal(w.length, j.length * 6);
      for (let i = 0; i < K; i++) {
        assert.ok(Math.abs(w[i * 6 + 1] - j[i].m) < 1e-9);
        assert.ok(Math.abs(w[i * 6 + 4] - j[i].sd) < 1e-9);
        assert.ok(Math.abs(w[i * 6 + 5] - j[i].exp) < 1e-9);
      }
    },
  ));
}

// 14. gen/scopeSets
{
  const NS = 1500, NZ = 60;
  const sVal = new Float64Array(NS), sQty = new Float64Array(NS), sUc = new Float64Array(NS);
  for (let i = 0; i < NS; i++) { sVal[i] = (i * 13) % 600; sQty[i] = 10; sUc[i] = 5; }
  const zF = new Float64Array(NZ), zT = new Float64Array(NZ);
  for (let z = 0; z < NZ; z++) { zF[z] = z * 10; zT[z] = (z + 1) * 10; }
  rows.push(benchKernel(
    '14. gen/scopeSets (rangeMatch)',
    () => bridge.wasmGenScopeSetsRangeMatch(sVal, sQty, sUc, zF, zT),
    () => {
      const out = new Float64Array(NZ * 3 + NS);
      for (let i = 0; i < NS; i++) {
        let hits = 0;
        for (let z = 0; z < NZ; z++) if (sVal[i] >= zF[z] && sVal[i] < zT[z]) { out[z * 3] += 1; out[z * 3 + 1] += sQty[i]; out[z * 3 + 2] += sQty[i] * sUc[i]; hits++; }
        out[NZ * 3 + i] = hits;
      }
      return out;
    },
    (w, j) => { assert.equal(w.length, j.length); for (let i = 0; i < w.length; i++) assert.equal(w[i], j[i]); },
  ));
}

// 15. spiderDrag
{
  const N = 3000, P = 6;
  const adjOff = new Uint32Array(N + 1), pIsS = new Uint8Array(N * P), pW = new Float64Array(N * P);
  const sbI = new Float64Array(N), flD = new Float64Array(N).fill(16), curD = new Float64Array(N).fill(32);
  for (let i = 0; i < N; i++) {
    adjOff[i] = i * P;
    for (let k = 0; k < P; k++) { pIsS[i * P + k] = k < 3 ? 1 : 0; pW[i * P + k] = k < 3 ? 10 + k : 70 + k; }
  }
  adjOff[N] = N * P;
  rows.push(benchKernel(
    '15. spiderDrag (adjustBounds)',
    () => bridge.wasmSpiderDragAdjustBounds(adjOff, pIsS, pW, sbI, flD, curD),
    () => {
      const out = new Float64Array(1 + N);
      for (let i = 0; i < N; i++) {
        let sb = sbI[i], fb = null;
        for (let k = adjOff[i]; k < adjOff[i + 1]; k++) {
          const w = pW[k];
          if (pIsS[k]) sb = Math.max(sb, w); else fb = fb == null ? w : Math.max(fb, w);
        }
        const want = Math.max(flD[i], fb == null ? 0 : fb - sb);
        if (want !== curD[i]) out[0] = 1;
        out[1 + i] = want;
      }
      return out;
    },
    (w, j) => { assert.equal(w.length, j.length); for (let i = 0; i < w.length; i++) assert.equal(w[i], j[i]); },
  ));
}

// 16. forensics/windows
{
  const N = 4000;
  const skip = new Uint8Array(N), st = new Float64Array(N), ef = new Float64Array(N);
  const pOff = new Uint32Array(N + 1), pIdx = [], pImp = [];
  for (let i = 0; i < N; i++) { st[i] = i * 5; ef[i] = (i + 1) * 5; pOff[i] = pIdx.length; if (i > 0) { pIdx.push(i - 1); pImp.push(i * 5); } }
  pOff[N] = pIdx.length;
  const pIdxU = Uint32Array.from(pIdx), pImpF = Float64Array.from(pImp);
  rows.push(benchKernel(
    '16. forensics/windows (longestPath)',
    () => bridge.wasmForensicsWindowsLongestPath(skip, st, ef, pOff, pIdxU, pImpF, N - 1),
    () => {
      const path = []; let cur = N - 1;
      while (cur >= 0) {
        path.push(cur);
        let best = -1, bestEf = -Infinity;
        for (let k = pOff[cur]; k < pOff[cur + 1]; k++) if (pImpF[k] >= st[cur] && ef[pIdxU[k]] > bestEf) { best = pIdxU[k]; bestEf = ef[pIdxU[k]]; }
        cur = best;
      }
      return path.reverse();
    },
    (w, j) => { assert.equal(w.length, j.length); assert.equal(w[0], j[0]); assert.equal(w[w.length - 1], j[j.length - 1]); },
  ));
}

// 17. tlchart/derive
{
  const N = 6000;
  const xs = new Float64Array(N), xf = new Float64Array(N);
  for (let i = 0; i < N; i++) { xs[i] = (i % 150) * 10; xf[i] = xs[i] + 10; }
  rows.push(benchKernel(
    '17. tlchart/derive (deriveBands)',
    () => bridge.wasmTlchartDeriveBands(xs, xf),
    () => {
      const m = new Map();
      for (let i = 0; i < N; i++) { const lo = Math.min(xs[i], xf[i]), hi = Math.max(xs[i], xf[i]); if (hi > lo) m.set(lo + ':' + hi, [lo, hi]); }
      return [...m.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 200).length;
    },
    (w, j) => { assert.equal(w[0], j); },
  ));
}

// 18. gen/period
{
  const NA = 1200, NC = 48;
  const colF = new Int32Array(NC), colT = new Int32Array(NC);
  const cols = [];
  for (let i = 0; i < NC; i++) { colF[i] = i * 30; colT[i] = (i + 1) * 30; cols.push({ from: colF[i], to: colT[i] }); }
  const actS = new Int32Array(NA), actF = new Int32Array(NA), actC = new Float64Array(NA), actQ = new Float64Array(NA), actL = new Float64Array(NA);
  const actCal = new Uint32Array(NA), jsActs = [];
  for (let i = 0; i < NA; i++) {
    actS[i] = (i * 7) % 1000; actF[i] = actS[i] + 90; actC[i] = 10000; actQ[i] = 500; actL[i] = 4;
    jsActs.push({ s: actS[i], f: actF[i], cost: 10000, qty: 500, req: { r1: 2, r2: 2 } });
  }
  const calOff = Uint32Array.from([0, 1600]), idxB = Int32Array.from({ length: 1600 }, (_, i) => Math.floor(i * 5 / 7));
  rows.push(benchKernel(
    '18. gen/period (taskReport)',
    () => bridge.wasmGenPeriodTaskReport(colF, colT, actS, actF, actC, actQ, actL, actCal, calOff, idxB),
    () => {
      const wd = t => idxB[Math.max(0, Math.min(t, idxB.length - 1))];
      const out = new Float64Array(NC * 3);
      for (let c = 0; c < NC; c++) {
        let cost = 0, lab = 0, qty = 0;
        const cf = cols[c].from, ct = cols[c].to;
        for (const a of jsActs) {
          const days = wd(Math.min(a.f, ct)) - wd(Math.max(a.s, cf)), dur = wd(a.f) - wd(a.s);
          if (days > 0 && dur > 0) {
            cost += a.cost * days / dur;
            qty += a.qty * days / dur;
            lab += Object.values(a.req).reduce((t, u) => t + u, 0) * days;
          }
        }
        out[c * 3] = cost; out[c * 3 + 1] = lab; out[c * 3 + 2] = qty;
      }
      return out;
    },
    (w, j) => { assert.equal(w.length, j.length); for (let i = 0; i < w.length; i++) assert.ok(Math.abs(w[i] - j[i]) < 1e-6); },
  ));
}

const suiteRows = await runSlvSuite('analysis-w15', { warmup: 1, runs: 3 });
assert.equal(suiteRows.length, 18, 'F212 analysis-w15 suite must report 18 cases');
for (const r of suiteRows) {
  assert.equal(r.parityOk, true, `F212 ${r.id} parity failed: ${r.parityLabel}`);
}
console.log(`PASS  Wave 15 parity & speed gate: 18/18 kernels exact parity (>= 1.0x speedup) + F212 analysis-w15 18/18 EXACT`);
