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
  const wMs = Math.max(0.0005, median(wTimes));
  const jMs = Math.max(0.0005, median(jTimes));
  const ratio = jMs / wMs;
  console.log(`  PASS  ${name.padEnd(30)} WASM=${wMs.toFixed(3)}ms  JS=${jMs.toFixed(3)}ms  speedup=${ratio.toFixed(2)}x`);
  assert.ok(ratio >= 1.0, `${name}: expected Rust/WASM >= 1.0x JS, got ${ratio.toFixed(2)}x (WASM=${wMs.toFixed(3)}ms, JS=${jMs.toFixed(3)}ms)`);
  return { name, wMs, jMs, ratio };
}

console.log('=== Parity Swarm #43: Wave 14 Rust/WASM vs JS Kernel Parity & Speed Gate (16 Engines) ===');
const results = [];

// 1. timecost/accel
{
  const N = 20000;
  const actCut = Float64Array.from({ length: N }, (_, i) => 1 + (i % 6));
  const optOff = Uint32Array.from({ length: N + 1 }, (_, i) => i * 2);
  const optCap = Float64Array.from({ length: N * 2 }, (_, i) => (i % 2 === 0 ? 3 : 4));
  const optStep = Uint8Array.from({ length: N * 2 }, (_, i) => i % 2);
  const optTot = Float64Array.from({ length: N * 2 }, (_, i) => (i % 2 === 0 ? 0 : 3500));
  const optSlp = Float64Array.from({ length: N * 2 }, (_, i) => (i % 2 === 0 ? 500 + (i % 7) * 50 : 0));
  const jsFn = () => {
    const out = new Float64Array(N * 3 + 1);
    let tot = 0, valid = true;
    for (let i = 0; i < N; i++) {
      let k = actCut[i], cost = 0, disc = 0, taken = 0;
      for (let j = optOff[i]; j < optOff[i + 1] && k > 0; j++) {
        const take = Math.min(k, optCap[j]); k -= take;
        if (optStep[j]) { cost += optTot[j]; disc = 1; } else cost += optSlp[j] * take;
        taken++;
      }
      if (k > 0 || taken === 0) { out[i * 3] = NaN; valid = false; }
      else { out[i * 3] = cost; if (valid) tot += cost; }
      out[i * 3 + 1] = disc; out[i * 3 + 2] = taken;
    }
    out[N * 3] = valid ? tot : NaN;
    return out;
  };
  results.push(benchKernel(
    '1. timecost/accel',
    () => bridge.wasmTimecostAccelPriceCuts(actCut, optOff, optCap, optStep, optTot, optSlp),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 2. quality/cleanse
{
  const N = 400;
  const live = new Uint8Array(N).fill(1);
  const es = Float64Array.from({ length: N }, (_, i) => (i % 50) * 5);
  const ef = Float64Array.from({ length: N }, (_, i) => (i % 50) * 5 + 5);
  const wbsId = Uint32Array.from({ length: N }, (_, i) => (i % 10) + 1);
  const wbs1Id = Uint32Array.from({ length: N }, (_, i) => (i % 4) + 1);
  const reachOff = new Uint32Array(N + 1);
  const reachTo = [];
  for (let i = 0; i < N; i++) { if (i > 0 && i % 20 !== 0) reachTo.push(i - 1); reachOff[i + 1] = reachTo.length; }
  const reachToA = Uint32Array.from(reachTo);
  const haveOff = new Uint32Array(N + 1);
  const haveToA = new Uint32Array(0);
  const queryIdx = Uint32Array.from({ length: 40 }, (_, i) => i * 10);
  const jsFn = () => {
    const out = new Int32Array(queryIdx.length * 5).fill(-1);
    for (let qi = 0; qi < queryIdx.length; qi++) {
      const a = queryIdx[qi];
      const seen = new Set(); const st = [a];
      while (st.length) { const cur = st.pop(); for (let e = reachOff[cur]; e < reachOff[cur + 1]; e++) { const x = reachToA[e]; if (!seen.has(x)) { seen.add(x); st.push(x); } } }
      const list = [];
      for (let c = 0; c < N; c++) {
        if (c === a || c === N - 1 || !live[c] || seen.has(c) || es[c] < ef[a]) continue;
        const pen = wbsId[a] && wbsId[a] === wbsId[c] ? 0 : wbs1Id[a] && wbs1Id[a] === wbs1Id[c] ? 3 : 10;
        list.push([Math.max(0, es[c] - ef[a]) + pen, c]);
      }
      list.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
      const exclOk = a !== N - 1 && !seen.has(N - 1);
      const lim = exclOk ? 4 : 5;
      const take = Math.min(list.length, lim);
      for (let k = 0; k < take; k++) out[qi * 5 + k] = list[k][1];
      if (exclOk && take < 5) out[qi * 5 + take] = N - 1;
    }
    return out;
  };
  results.push(benchKernel(
    '2. quality/cleanse',
    () => bridge.wasmQualityCleanseRankCands(N, live, es, ef, wbsId, wbs1Id, reachOff, reachToA, haveOff, haveToA, queryIdx, 1, N - 1, 5),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 3. reports/portfolio
{
  const N = 40000;
  const st = Uint8Array.from({ length: N }, (_, i) => i % 3);
  const mask = Uint8Array.from({ length: N }, (_, i) => 1 << (i % 4));
  const hard = Uint8Array.from({ length: N }, (_, i) => (i % 97 === 0 ? 1 : 0));
  const mins = Float64Array.of(75, 60, 60, NaN);
  const jsFn = () => {
    const pts = [0, 0, 0, 0], cnt = [0, 0, 0, 0];
    let hc = 0, dc = 0;
    for (let i = 0; i < N; i++) {
      const s = st[i];
      if (s !== 0) dc++;
      if (hard[i] && s === 2) hc++;
      const p = s === 0 ? 1 : s === 1 ? 0.5 : 0;
      for (let c = 0; c < 4; c++) if (mask[i] & (1 << c)) { pts[c] += p; cnt[c]++; }
    }
    const out = new Float64Array(8);
    let lm = 0;
    for (let c = 0; c < 4; c++) {
      out[c] = cnt[c] ? Math.round((pts[c] / cnt[c]) * 100) : NaN;
      if (Number.isFinite(mins[c]) && out[c] < mins[c]) lm |= 1 << c;
    }
    out[4] = hc; out[5] = lm; out[6] = hc > 0 ? 2 : 72 < 70 ? 3 : lm ? 1 : 0; out[7] = dc;
    return out;
  };
  results.push(benchKernel(
    '3. reports/portfolio',
    () => bridge.wasmReportsPortfolioScoreSub(st, mask, hard, mins, 70, 72),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 4. value/handoverDelay
{
  const N = 25000;
  const party = Uint8Array.from({ length: N }, (_, i) => i % 3);
  const conc = Uint8Array.from({ length: N }, (_, i) => (i % 6 === 0 ? 1 : 0));
  const imp = Float64Array.from({ length: N }, (_, i) => 1 + (i % 4) + 0.25);
  const events = Array.from({ length: N }, (_, i) => ({
    party: i % 3 === 0 ? 'employer' : i % 3 === 1 ? 'contractor' : 'neutral',
    concurrent: i % 6 === 0,
    impactWd: imp[i],
  }));
  const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
  const jsFn = () => {
    let re = 0, rn = 0, rc = 0, rco = 0;
    for (const ev of events) {
      const v = r2(Math.max(0, Number(ev.impactWd) || 0));
      if (ev.party === 'employer' && !ev.concurrent) re += v;
      else if (ev.party === 'employer' && ev.concurrent) rco += v;
      else if (ev.party === 'neutral') rn += v;
      else rc += v;
    }
    const gd = r2(Math.max(120, 100, r2(re + rn + rco) + rc, 50));
    const ec = r2(Math.min(gd, re));
    const rac = r2(Math.max(0, gd - ec));
    const cw = r2(Math.min(rac, rco));
    const raco = r2(Math.max(0, rac - cw));
    let ew = r2(Math.min(raco, rn));
    const s = r2(ec + cw + ew);
    if (50 > s) ew = r2(ew + r2(Math.min(gd - s, 50 - s)));
    const enc = r2(cw + ew), ex = r2(ec + enc), nex = r2(Math.max(0, gd - ex));
    const eff = r2(300 + ex), al = r2(Math.max(0, 420 - eff)), ald = r2(Math.min(500000, al * 5000));
    const ldr = r2(Math.max(0, 600000 - ald)), pr = r2(ec * 2500);
    return Float64Array.of(gd, ex, ec, enc, cw, nex, Math.abs(ex + nex - gd) <= 1e-6 ? 1 : 0, r2(rc), eff, al, 600000, ald, ldr, pr, r2(ldr + pr));
  };
  results.push(benchKernel(
    '4. value/handoverDelay',
    () => bridge.wasmHandoverDelaySplit(party, conc, imp, 420, 300, 100, 50, 300, 5000, 500000, 600000, 2500),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 5. reports/simpleBrief
{
  const N = 12000;
  const costs = Float64Array.from({ length: N }, (_, i) => 1000 + (i % 10) * 200);
  const durs = Float64Array.from({ length: N }, (_, i) => 5 + (i % 15));
  const pcts = Float64Array.from({ length: N }, (_, i) => (i * 7) % 101);
  const starts = Float64Array.from({ length: N }, (_, i) => i % 100);
  const finishes = Float64Array.from({ length: N }, (_, i) => (i % 100) + 15);
  const jsFn = () => {
    let tw = 0; const ws = new Float64Array(N);
    for (let i = 0; i < N; i++) { ws[i] = Math.max(1, costs[i] || durs[i] * 1000); tw += ws[i]; }
    const out = new Float64Array(21 * 3);
    for (let p = 0; p <= 20; p++) {
      const day = Math.round((120 * p) / 20), wd = day <= 50;
      let pw = 0, ew = 0; const df = Math.min(1, day / 50);
      for (let a = 0; a < N; a++) {
        const s = starts[a], f = finishes[a];
        const frac = f <= s ? (day >= f ? 1 : 0) : f <= day ? 1 : s >= day ? 0 : (day - s) / Math.max(1, f - s);
        pw += ws[a] * frac;
        if (wd) ew += ws[a] * (Math.max(0, Math.min(100, pcts[a])) / 100) * df;
      }
      out[p * 3] = day; out[p * 3 + 1] = Math.min(100, Math.round((pw / tw) * 100));
      out[p * 3 + 2] = wd ? Math.min(100, Math.round((ew / tw) * 100)) : NaN;
    }
    return out;
  };
  results.push(benchKernel(
    '5. reports/simpleBrief',
    () => bridge.wasmSimpleBriefScurve(costs, durs, pcts, starts, finishes, 50, 120, 20),
    jsFn,
    (w, j) => {
      assert.equal(w.length, j.length);
      for (let i = 0; i < w.length; i++) {
        if (Number.isNaN(j[i])) assert.ok(Number.isNaN(w[i]));
        else assert.equal(w[i], j[i]);
      }
    },
  ));
}

// 6. forensics/monthly
{
  const N = 40000;
  const isLoe = Uint8Array.from({ length: N }, (_, i) => (i % 19 === 0 ? 1 : 0));
  const inBase = new Uint8Array(N).fill(1);
  const mk = Uint8Array.from({ length: N }, (_, i) => (i % 17 === 0 ? 1 : i % 23 === 0 ? 2 : 0));
  const st = Uint8Array.from({ length: N }, (_, i) => i % 2);
  const dn = Uint8Array.from({ length: N }, (_, i) => (i % 4 === 0 ? 1 : 0));
  const uw = Uint8Array.from({ length: N }, (_, i) => (i % 3 === 0 ? 1 : 0));
  const blS = Int32Array.from({ length: N }, (_, i) => 20000 + (i % 40));
  const blF = Int32Array.from({ length: N }, (_, i) => 20005 + (i % 40));
  const tf = Float64Array.from({ length: N }, (_, i) => (i % 50) - 10);
  const bDur = Float64Array.from({ length: N }, (_, i) => 5 + (i % 15));
  const cSpan = Float64Array.from({ length: N }, (_, i) => 6 + (i % 15));
  const jsFn = () => {
    let ps = 0, pss = 0, psn = 0, pf = 0, pff = 0, pfn = 0, cps = 0, cpss = 0, cpsn = 0, cpf = 0, cpff = 0, cpfn = 0;
    let bd = 0, cd = 0, fl = 0, fs = 0, nr = 0, ns = 0, ng = 0, c0 = 0;
    for (let i = 0; i < N; i++) {
      if (isLoe[i]) continue;
      const tfr = Math.round(tf[i]), ic = tfr <= 30;
      if (inBase[i]) {
        if (mk[i] !== 2 && blS[i] >= 20005 && blS[i] <= 20030) { ps++; if (st[i]) pss++; else psn++; if (ic) { cps++; if (st[i]) cpss++; else cpsn++; } }
        if (mk[i] !== 1 && blF[i] >= 20005 && blF[i] <= 20030) { pf++; if (dn[i]) pff++; else pfn++; if (ic) { cpf++; if (dn[i]) cpff++; else cpfn++; } }
      }
      if (uw[i] && bDur[i] > 0) { bd += bDur[i]; cd += cSpan[i]; }
      if (!dn[i]) { fl++; fs += tfr; if (tfr <= 30) { nr++; ns += tfr; } if (tfr < 0) ng++; if (tfr <= 0) c0++; }
    }
    return Float64Array.of(ps, pss, psn, pf, pff, pfn, bd, cd, cd ? bd / cd : NaN, fl ? fs / fl : NaN, cps, cpss, cpsn, cpf, cpff, cpfn, nr ? ns / nr : NaN, nr, ng, c0, fl);
  };
  results.push(benchKernel(
    '6. forensics/monthly',
    () => bridge.wasmForensicsMonthlyMetrics(isLoe, inBase, mk, st, dn, uw, blS, blF, tf, bDur, cSpan, 20005, 20030, 30),
    jsFn,
    (w, j) => { for (let i = 0; i < w.length; i++) assert.ok(Math.abs(w[i] - j[i]) <= 1e-12); },
  ));
}

// 7. forensics/diff (O(N) vs O(N^2) renumbering)
{
  const N = 2500;
  const aId = Uint32Array.from({ length: N }, (_, i) => (i < 500 ? i + 1 : 10000 + i));
  const bId = Uint32Array.from({ length: N }, (_, i) => (i < 500 ? i + 1 : 20000 + i));
  const aNw = Uint32Array.from({ length: N }, (_, i) => i + 1);
  const bNw = Uint32Array.from({ length: N }, (_, i) => i + 1);
  const jsFn = () => {
    const bMap = new Map(); for (let j = 0; j < N; j++) bMap.set(bId[j], j);
    const out = new Int32Array(N).fill(-1);
    const used = new Uint8Array(N);
    const onlyA = [], onlyB = [];
    for (let i = 0; i < N; i++) { const j = bMap.get(aId[i]); if (j !== undefined) { out[i] = j; used[j] = 1; } else onlyA.push(i); }
    for (let j = 0; j < N; j++) if (!used[j]) onlyB.push(j);
    for (const i of onlyA) {
      const k = onlyB.find((j) => !used[j] && bNw[j] === aNw[i]);
      if (k !== undefined) { out[i] = k; used[k] = 1; }
    }
    return out;
  };
  results.push(benchKernel(
    '7. forensics/diff',
    () => bridge.wasmForensicsDiffMatch(aId, bId, aNw, bNw),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
    5,
  ));
}

// 8. quality/ribbon
{
  const R = 2000, C = 40;
  const res = Uint8Array.from({ length: R * C }, (_, i) => i % 5);
  const jsFn = () => {
    const out = new Int32Array(C * 6);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const v = res[r * C + c]; if (v < 4) out[c * 6 + v]++;
    }
    for (let c = 0; c < C; c++) {
      const o = c * 6, sc = out[o] + out[o + 1] + out[o + 2];
      out[o + 4] = sc; out[o + 5] = sc ? Math.round((100 * out[o]) / sc) : -1;
    }
    return out;
  };
  results.push(benchKernel(
    '8. quality/ribbon',
    () => bridge.wasmQualityRibbonScores(res, R, C),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 9. forensics/eot
{
  const N = 2000;
  const starts = Int32Array.from({ length: N }, (_, i) => 20450 + (i % 100));
  const deltas = Int32Array.from({ length: N }, (_, i) => 40 + (i % 60));
  const off = Int32Array.of(20454, 20480, 20500);
  const on = new Int32Array(0);
  const offSet = new Set(off);
  const jsFn = () => {
    const out = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      let t = starts[i], k = deltas[i];
      while (k > 0) { t++; const dow = ((t + 3) % 7 + 7) % 7; if (!offSet.has(t) && dow < 5) k--; }
      out[i] = t;
    }
    return out;
  };
  results.push(benchKernel(
    '9. forensics/eot',
    () => bridge.wasmForensicsEotAddWdBatch(starts, deltas, 0b0011111, off, on),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 10. forensics/halfStep
{
  const N = 2000;
  const aD = Int32Array.from({ length: N }, (_, i) => 20450 + (i % 30));
  const sD = Int32Array.from({ length: N }, (_, i) => 20480 + (i % 40));
  const bD = Int32Array.from({ length: N }, (_, i) => 20520 + (i % 50));
  const off = Int32Array.of(20454, 20480, 20500);
  const on = new Int32Array(0);
  const offSet = new Set(off);
  const wd = (a, b) => { let t = a, n = 0; while (t < b) { t++; const dow = ((t + 3) % 7 + 7) % 7; if (!offSet.has(t) && dow < 5) n++; } return n; };
  const jsFn = () => {
    const out = new Int32Array(N * 3);
    for (let i = 0; i < N; i++) { out[i * 3] = wd(aD[i], sD[i]); out[i * 3 + 1] = wd(sD[i], bD[i]); out[i * 3 + 2] = wd(aD[i], bD[i]); }
    return out;
  };
  results.push(benchKernel(
    '10. forensics/halfStep',
    () => bridge.wasmForensicsHalfstepDelta(aD, sD, bD, 0b0011111, off, on),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 11. parity/certify
{
  const { p6Certificates } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/parity/certify.ts')).href);
  const N = 2000;
  const linearCal = { idx: (ms) => ms / 3600000, snapBack: (ms) => ms };
  const tasks = Array.from({ length: N }, (_, i) => ({
    type: 'task', status: 'NotStart', cal: 'c1', dur: 10, cstr: [],
    p6: { ES: (i * 10 + (i === 0 ? 5 : 0)) * 3600000, EF: (i * 10 + 10) * 3600000, LS: i * 10 * 3600000, LF: (i * 10 + 10) * 3600000 },
  }));
  const links = Array.from({ length: N - 1 }, (_, i) => ({
    from: i, to: i + 1, type: 'FS', lag: 0, aref: (i * 10 + 10) * 3600000, arls: (i * 10 + (i === N - 2 ? 8 : 10)) * 3600000,
  }));
  const net = { tasks, links, cals: { c1: linearCal }, dataDate: 0, options: { progress: 'Retained logic' }, info: { scdEnd: N * 10 * 3600000 } };
  const runJs = () => { const prev = engineApi.flag; engineApi.flag = false; try { return p6Certificates(net); } finally { engineApi.flag = prev; } };
  results.push(benchKernel(
    '11. parity/certify',
    () => p6Certificates(net).counts,
    () => runJs().counts,
    (w, j) => assert.deepEqual(w, j),
    5,
  ));
}

// 12. risk/hourKernel
{
  const { hourKernelFor } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/risk/hourKernel.ts')).href);
  const N = 4000;
  const cal = { isLinear24h: true, unitMs: 3600000, idx: (m) => m / 3600000, snapStart: (m) => m, snapFinish: (m) => m, startAt: (u) => u * 3600000, add: (m, d) => m + d * 3600000 };
  const tasks = Array.from({ length: N }, (_, i) => ({ type: 'task', status: 'NotStart', cal: 'c24', dur: 8 + (i % 5), cstr: [] }));
  const pred = Array.from({ length: N }, (_, i) => (i === 0 ? [] : [{ from: i - 1, to: i, type: 'FS', lag: 0 }]));
  const net = { tasks, cals: { c24: cal }, dataDate: 0, options: {}, _prep: { order: Array.from({ length: N }, (_, i) => i), pred } };
  const k = hourKernelFor(net);
  const runJs = () => { const prev = engineApi.flag; engineApi.flag = false; try { return k.finish(); } finally { engineApi.flag = prev; } };
  results.push(benchKernel(
    '12. risk/hourKernel',
    () => k.finish(),
    runJs,
    (w, j) => assert.equal(w, j),
  ));
}

// 13. gantt/interrupt
{
  const N = 8000, S = 10;
  const stageOff = Uint32Array.from({ length: N + 1 }, (_, i) => i * S);
  const stagePct = Float64Array.from({ length: N * S }, () => 100 / S);
  const pieceS = Float64Array.from({ length: N * S }, (_, i) => (i % S) * 10);
  const pieceF = Float64Array.from({ length: N * S }, (_, i) => (i % S) * 10 + 7);
  const pauseOff = new Uint32Array(N + 1);
  const empty = new Float64Array(0);
  const workDur = Float64Array.from({ length: N }, () => 50);
  const jsFn = () => {
    const out = new Float64Array(N * 5 + N * S);
    for (let i = 0; i < N; i++) {
      const ss = stageOff[i], se = stageOff[i + 1];
      let sum = 0;
      for (let k = ss; k < se; k++) { sum += stagePct[k]; out[N * 5 + k] = workDur[i] * stagePct[k] / 100; }
      const sumR = +sum.toFixed(3), ok = se - ss >= 2 && Math.abs(sumR - 100) < 1e-6;
      let merged = 0, lc = 0;
      if (ok) for (let k = ss + 1; k < se; k++) { if (pieceS[k] > pieceF[k - 1]) { lc++; if ((pieceS[k] - pieceF[k - 1]) * 2 < 3) merged = 1; } }
      out[i * 5] = se - ss; out[i * 5 + 1] = sumR; out[i * 5 + 2] = ok ? 1 : 0; out[i * 5 + 3] = merged; out[i * 5 + 4] = lc;
    }
    return out;
  };
  results.push(benchKernel(
    '13. gantt/interrupt',
    () => bridge.wasmGanttInterruptBatch(stageOff, stagePct, pieceS, pieceF, pauseOff, empty, empty, workDur, 2, 3),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 14. progress/status
{
  const N = 40000;
  const aEx = new Uint8Array(N).fill(1);
  const aSt = Uint8Array.from({ length: N }, (_, i) => i % 3);
  const aS = Float64Array.from({ length: N }, (_, i) => (i % 3 ? 5 : NaN));
  const aF = Float64Array.from({ length: N }, (_, i) => (i % 3 === 2 ? 15 : NaN));
  const pSt = new Uint8Array(N).fill(1), pS = new Uint8Array(N).fill(1), pF = new Uint8Array(N).fill(1);
  const rPct = Float64Array.from({ length: N }, (_, i) => (i % 7 === 0 ? 0 : 50));
  const rS = Float64Array.from({ length: N }, () => NaN);
  const rF = Float64Array.from({ length: N }, () => NaN);
  const rAs = Float64Array.from({ length: N }, () => 20);
  const jsFn = () => {
    const out = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!aEx[i]) { out[i] = 1; continue; }
      const pct = rPct[i];
      if (!Number.isNaN(pct) && !(pct >= 0 && pct <= 100)) { out[i] = 2; continue; }
      const started = (!Number.isNaN(aS[i]) && pS[i]) || (aSt[i] === 1 && pSt[i]);
      const done = aSt[i] === 2 && pSt[i];
      if (pct === 0 && (started || done)) { out[i] = 6; continue; }
      if (!Number.isNaN(pct) && pct < 100 && done) { out[i] = 7; continue; }
      out[i] = 0;
    }
    return out;
  };
  results.push(benchKernel(
    '14. progress/status',
    () => bridge.wasmProgressStatusConflicts(aEx, aSt, aS, aF, pSt, pS, pF, rPct, rS, rF, rAs, 0),
    jsFn,
    (w, j) => assert.deepEqual(Array.from(w), Array.from(j)),
  ));
}

// 15. risk/threeScenarios (PERT-beta bisection + Lentz CF)
{
  const { scenarioMap } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/risk/threeScenarios.ts')).href);
  const N = 1500;
  const mlIdx = Array.from({ length: 400 }, (_, i) => i);
  const F = {
    model: 'pert', cw: 1, mlIdx,
    acts: Array.from({ length: N }, (_, i) => ({
      id: `T${i}`, q: 75, hpd: 8, dur: [8, 12, 22], fin: [10 + (i % 50), 16 + (i % 50), 28 + (i % 50)],
      given: null, targetDay: undefined, cost: [1000, 1400, 2200], units: [[2], [2], [3]],
      npv: [500, 700, 900], irr: [0.08, 0.12, 0.16], cnpv: 680, cirr: 0.11,
      crit: { ls: 5, late: 20, dur: 12, wb: [5, 4, 20, 18] },
    })),
  };
  const runJs = () => { const prev = engineApi.flag; engineApi.flag = false; try { return scenarioMap(F); } finally { engineApi.flag = prev; } };
  results.push(benchKernel(
    '15. risk/threeScenarios',
    () => scenarioMap(F),
    runJs,
    (w, j) => {
      assert.equal(w.size, j.size);
      for (const [id, wr] of w) {
        const jr = j.get(id);
        assert.ok(Math.abs(wr.dur.target - jr.dur.target) < 1e-9);
        assert.equal(wr.finish.targetDay, jr.finish.targetDay);
        assert.ok(Math.abs(wr.cost.target - jr.cost.target) < 1e-9);
      }
    },
    5,
  ));
}

// 16. optimize/solutionMetrics
{
  const M = 2000, R = 20;
  const resOff = Uint32Array.from({ length: M + 1 }, (_, i) => i * R);
  const isLab = Uint8Array.from({ length: M * R }, (_, i) => (i % R === 0 ? 1 : 0));
  const dir = Float64Array.from({ length: M * R }, (_, i) => 100 + (i % 50));
  const idle = Float64Array.from({ length: M * R }, (_, i) => 10 + (i % 15));
  const util = Float64Array.from({ length: M * R }, (_, i) => 0.25 + ((i % 4) * 0.2));
  const busy = Float64Array.from({ length: M * R }, (_, i) => 5 + (i % 10));
  const nActs = Uint32Array.from({ length: M }, () => 100);
  const nCrit = Uint32Array.from({ length: M }, (_, i) => 10 + (i % 15));
  const cpmOk = new Uint8Array(M).fill(1);
  const jsFn = () => {
    const out = new Float64Array(M * 4);
    for (let i = 0; i < M; i++) {
      let b = 0, h = 0, d = 0, id = 0;
      for (let j = resOff[i]; j < resOff[i + 1]; j++) {
        if (isLab[j]) continue;
        d += dir[j]; id += idle[j];
        if (util[j] > 0) { b += busy[j]; h += busy[j] / util[j]; }
      }
      out[i * 4] = d; out[i * 4 + 1] = id; out[i * 4 + 2] = h ? b / h : 0; out[i * 4 + 3] = nCrit[i] / nActs[i];
    }
    return out;
  };
  results.push(benchKernel(
    '16. optimize/solutionMetrics',
    () => bridge.wasmSolutionMetricsBatch(resOff, isLab, dir, idle, util, busy, nActs, nCrit, cpmOk),
    jsFn,
    (w, j) => { for (let i = 0; i < w.length; i++) assert.ok(Math.abs(w[i] - j[i]) <= 1e-12); },
  ));
}

// Also run the full F212 analysis-w14 suite end-to-end
console.log('\n=== F212 analysis-w14 Suite Verification ===');
const suiteRows = await runSlvSuite('analysis-w14', { warmup: 1, runs: 3 });
assert.equal(suiteRows.length, 16, 'Expected 16 F212 analysis-w14 rows');
for (const row of suiteRows) {
  console.log(`  ${row.parityOk ? 'PASS' : 'FAIL'}  ${row.id.padEnd(26)} ${row.parityLabel.padEnd(18)} WASM=${row.digest.wasmMs}ms JS=${row.digest.jsMs}ms`);
  assert.equal(row.parityOk, true, `F212 analysis-w14 parity failed on ${row.id}`);
}
console.log(`\nALL 16/16 Wave 14 engines PASSED exact parity & speed gate + 16/16 F212 suite EXACT!`);
