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

function assertArrEq(w, j, label, eps = 1e-9) {
  assert.ok(w != null, `${label}: WASM returned null`);
  assert.equal(w.length, j.length, `${label}: length mismatch ${w.length} vs ${j.length}`);
  for (let i = 0; i < j.length; i++) {
    if (Number.isNaN(j[i])) assert.ok(Number.isNaN(w[i]), `${label}[${i}]: expected NaN, got ${w[i]}`);
    else assert.ok(Math.abs(w[i] - j[i]) <= eps, `${label}[${i}]: ${w[i]} vs ${j[i]}`);
  }
}

function benchKernel(name, wasmFn, jsFn, eps = 1e-9, iters = 7) {
  const wOut = wasmFn();
  const jOut = jsFn();
  assertArrEq(wOut, jOut, name, eps);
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

console.log('=== Parity Swarm #48: Wave 16 Rust/WASM vs JS Parity & Speed Gate (24 Engines, 139 Total) ===');
const rows = [];

// 1. gen/regen.ts
{
  const n = 20000, nL = 18000;
  const hasG = new Uint8Array(n), st = new Uint8Array(n), match = new Int32Array(n), dur = new Float64Array(n);
  const hasGD = new Uint8Array(n), gDur = new Float64Array(n), gH = new Float64Array(n), gQ = new Float64Array(n), gC = new Float64Array(n);
  const lH = new Float64Array(nL), lQ = new Float64Array(nL), lC = new Float64Array(nL);
  for (let i = 0; i < n; i++) {
    hasG[i] = i % 10 === 0 ? 0 : 1; st[i] = i % 7 === 0 ? 1 : 0; match[i] = i < nL ? i : -1;
    dur[i] = 2 + (i % 10); hasGD[i] = 1; gDur[i] = i % 5 === 0 ? dur[i] + 1 : dur[i]; gH[i] = dur[i] * 8; gQ[i] = 10 + (i % 50); gC[i] = gQ[i] * 12;
  }
  for (let i = 0; i < nL; i++) { lH[i] = (3 + (i % 10)) * 8; lQ[i] = 12 + (i % 50); lC[i] = lQ[i] * 12; }
  rows.push(benchKernel(
    '1. gen/regen (classify)',
    () => bridge.wasmGenRegenClassify(hasG, st, match, dur, hasGD, gDur, gH, gQ, gC, lH, lQ, lC, 8, 1),
    () => {
      const out = new Float64Array(n * 4 + 6), matched = new Uint8Array(nL);
      let cR = 0, cF = 0, cC = 0, cK = 0, cM = 0;
      for (let i = 0; i < n; i++) {
        if (!hasG[i]) { cM++; out[i * 4] = 0; out[i * 4 + 1] = dur[i]; continue; }
        const li = match[i];
        if (li < 0 || li >= nL) { if (st[i]) { cF++; out[i * 4] = 1; } else { cR++; out[i * 4] = 2; } out[i * 4 + 1] = dur[i]; continue; }
        matched[li] = 1;
        const d = lH[li] <= 0 ? 0 : Math.max(1, Math.ceil(lH[li] / 8 - 1e-9));
        const pGD = hasGD[i] ? gDur[i] : (gH[i] <= 0 ? 0 : Math.max(1, Math.ceil(gH[i] / 8 - 1e-9)));
        const hd = dur[i] !== pGD;
        let m = 0;
        if (gQ[i] !== lQ[li]) m |= 1;
        if (gC[i] !== lC[li]) m |= 2;
        if (!hd && dur[i] !== d) m |= 4;
        if (hd && pGD !== d) m |= 8;
        out[i * 4] = m ? (cC++, 3) : (cK++, 4); out[i * 4 + 1] = hd ? dur[i] : d; out[i * 4 + 2] = hd ? 1 : 0; out[i * 4 + 3] = m;
      }
      let cA = 0; for (let i = 0; i < nL; i++) if (!matched[i]) cA++;
      out[n * 4] = cA; out[n * 4 + 1] = cR; out[n * 4 + 2] = cF; out[n * 4 + 3] = cC; out[n * 4 + 4] = cK; out[n * 4 + 5] = cM;
      return out;
    },
  ));
}

// 2. schedgen/enrich/enrich.ts
{
  const n = 1200, nt = 24;
  const hasP = new Uint8Array(n), aType = new Int32Array(n), mat = new Uint32Array(nt * nt);
  for (let i = 0; i < n; i++) { hasP[i] = i % 3 === 0 ? 0 : 1; aType[i] = i % nt; }
  for (let i = 0; i < nt * nt; i++) mat[i] = (i * 7 + 3) % 40;
  rows.push(benchKernel(
    '2. schedgen/enrich (missingLinks)',
    () => bridge.wasmSchedgenEnrichMissingLinks(hasP, aType, nt, mat),
    () => {
      const out = new Int32Array(n * 2);
      for (let i = 0; i < n; i++) {
        if (i === 0 || hasP[i] || aType[i] < 0) { out[i * 2] = -1; continue; }
        let bj = -1, bn = 0;
        for (let j = 0; j < i; j++) { const tb = aType[j]; if (tb < 0) continue; const c = mat[tb * nt + aType[i]]; if (c > bn) { bn = c; bj = j; } }
        out[i * 2] = bj; out[i * 2 + 1] = bn;
      }
      return out;
    },
    0,
  ));
}

// 3. parity/benchmarkTable.ts
{
  const n = 20000;
  const sS = new Float64Array(n), aS = new Float64Array(n), sF = new Float64Array(n), aF = new Float64Array(n);
  const sTf = new Float64Array(n), aTf = new Float64Array(n), sC = new Float64Array(n), aC = new Float64Array(n), p6 = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    sS[i] = i * 86400000; aS[i] = sS[i] + (i % 19 === 0 ? 120000 : 1000);
    sF[i] = sS[i] + 28800000; aF[i] = sF[i]; sTf[i] = i % 10; aTf[i] = sTf[i]; sC[i] = 1000 + i; aC[i] = sC[i];
  }
  rows.push(benchKernel(
    '3. parity/benchmarkTable (score)',
    () => bridge.wasmParityBenchmarkScore(sS, aS, sF, aF, sTf, aTf, sC, aC, p6, 60000, 0.01, 0.01),
    () => {
      const out = new Float64Array(n * 9 + 2); let pass = 0, fail = 0;
      for (let i = 0; i < n; i++) {
        const ds = aS[i] - sS[i], os = Math.abs(ds) <= 60000 ? 1 : 0;
        const df = aF[i] - sF[i], of_ = Math.abs(df) <= 60000 ? 1 : 0;
        const dtf = aTf[i] - sTf[i], otf = Math.abs(dtf) <= 0.01 ? 1 : 0;
        const dc = aC[i] - sC[i], oc = Math.abs(dc) <= 0.01 ? 1 : 0;
        const rok = os && of_ && otf && oc ? 1 : 0;
        if (rok) pass++; else fail++;
        out.set([ds, os, df, of_, dtf, otf, dc, oc, rok], i * 9);
      }
      out[n * 9] = pass; out[n * 9 + 1] = fail;
      return out;
    },
  ));
}

// 4. schedgen/generate/rules.ts
{
  const n = 20000;
  const cnt = new Uint32Array(n), val = new Uint8Array(n);
  for (let i = 0; i < n; i++) { cnt[i] = (i * 37) % 1000; val[i] = i % 5 === 0 ? 0 : 1; }
  rows.push(benchKernel(
    '4. schedgen/rules (rankCols)',
    () => bridge.wasmSchedgenRulesRankCols(cnt, val, 14),
    () => {
      const idxs = []; for (let i = 0; i < n; i++) if (val[i]) idxs.push(i);
      idxs.sort((a, b) => cnt[b] - cnt[a] || a - b);
      return Uint32Array.from(idxs.slice(0, 14));
    },
    0,
  ));
}

// 5. parity/spiderDelay.ts
{
  const n = 8000, deg = 4, m = n * deg;
  const tHam = new Uint8Array(n), tComp = new Uint8Array(n), tAct = new Uint8Array(n), tNS = new Uint8Array(n).fill(1), tHasEs = new Uint8Array(n).fill(1), tAlap = new Uint8Array(n);
  const dur = new Float64Array(n).fill(480), esW = new Float64Array(n), ddW = new Float64Array(n), esMs = new Float64Array(n), es0 = new Float64Array(n).fill(NaN);
  const toOff = new Uint32Array(n + 1), lOrig = new Int32Array(m), lFrom = new Uint32Array(m), lType = new Uint8Array(m);
  const lShW = new Float64Array(m), lShMs = new Float64Array(m);
  for (let i = 0; i < n; i++) {
    tHam[i] = i % 50 === 0 && i > 0 ? 1 : 0;
    tAlap[i] = i % 40 === 0 ? 1 : 0;
    esW[i] = i * 480; esMs[i] = i * 86400000;
    if (tAlap[i]) es0[i] = esMs[i] - 86400000;
    toOff[i] = i * deg;
    for (let d = 0; d < deg; d++) {
      const k = i * deg + d;
      lOrig[k] = k;
      lFrom[k] = i > d ? i - d - 1 : 0;
      lType[k] = d;
      lShW[k] = d === 0 && i > 0 ? esW[i] : esW[i] - 480;
      lShMs[k] = esMs[i] - d * 3600000;
    }
  }
  toOff[n] = m;
  rows.push(benchKernel(
    '5. parity/spiderDelay (findDrivers)',
    () => bridge.wasmSpiderDelayFindDrivers(tHam, tComp, tAct, tNS, tHasEs, dur, esW, ddW, esMs, es0, tAlap, toOff, lOrig, lFrom, lType, lShW, lShMs, 0),
    () => {
      const out = new Int32Array(n).fill(-1);
      for (let i = 0; i < n; i++) {
        if (!tHasEs[i] || tComp[i]) continue;
        let best = -1;
        if (tHam[i]) {
          let bf = -Infinity, hf = false;
          for (let k = toOff[i]; k < toOff[i + 1]; k++) {
            const lt = lType[k], fr = lFrom[k];
            if ((lt !== 2 && lt !== 3) || tHam[fr] || !tHasEs[fr]) continue;
            if (!hf || lShMs[k] >= bf) { hf = true; bf = lShMs[k]; best = lOrig[k]; }
          }
        } else {
          const w0 = esW[i], d = dur[i], started = tAct[i] !== 0;
          for (let k = toOff[i]; k < toOff[i + 1]; k++) {
            const fr = lFrom[k];
            if (tHam[fr] || !tHasEs[fr]) continue;
            const ss = lType[k] === 0 || lType[k] === 1;
            if (started && ss) continue;
            const req = ss ? lShW[k] : lShW[k] - d;
            if (req === w0) best = lOrig[k];
          }
          if (best < 0 && tNS[i] && w0 === ddW[i]) {
            for (let k = toOff[i]; k < toOff[i + 1]; k++) if (!tNS[lFrom[k]]) { best = lOrig[k]; break; }
          }
        }
        if (best >= 0) out[i] = best;
        if (tAlap[i] && Number.isFinite(es0[i]) && esMs[i] > es0[i]) out[i] = -2;
      }
      return out;
    },
    0,
  ));
}

// 6. progress/credit.ts
{
  const n = 25000, k = 4;
  const off = new Uint32Array(n + 1), sw = new Float64Array(n * k), sd = new Float64Array(n * k);
  const steps = [{ name: 's0', w: 25 }, { name: 's1', w: 25 }, { name: 's2', w: 25 }, { name: 's3', w: 25 }];
  const dones = [];
  for (let i = 0; i < n; i++) {
    off[i] = i * k;
    const d = {};
    for (let j = 0; j < k; j++) {
      const v = ((i + j) % 11) / 10;
      sw[i * k + j] = 25; sd[i * k + j] = v; d[`s${j}`] = v;
    }
    dones.push(d);
  }
  off[n] = n * k;
  rows.push(benchKernel(
    '6. progress/credit (creditBatch)',
    () => bridge.wasmProgressCreditBatch(off, sw, sd),
    () => {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const d = dones[i];
        out[i] = Math.round(steps.reduce((t, s) => t + s.w * Math.max(0, Math.min(1, +d[s.name] || 0)), 0) * 10) / 10;
      }
      return out;
    },
  ));
}

// 7. forensics/history.ts
{
  const na = 6000, nr = 12;
  const st = new Uint8Array(na * nr);
  for (let i = 0; i < na * nr; i++) st[i] = (i * 13) % 3;
  rows.push(benchKernel(
    '7. forensics/history (snapshotMatrix)',
    () => bridge.wasmForensicsSnapshotMatrix(na, nr, st),
    () => {
      const cnt = new Int32Array(nr), outRows = []; let nAct = 0;
      for (let a = 0; a < na; a++) {
        let any = false;
        for (let r = 0; r < nr; r++) if (st[a * nr + r] === 2) { any = true; break; }
        if (!any) continue;
        nAct++; outRows.push(a);
        for (let r = 0; r < nr; r++) {
          const c = st[a * nr + r]; if (c === 2) cnt[r]++;
          outRows.push(r === 0 ? 0 : c === 2 && st[a * nr + r - 1] !== 2 ? 1 : c !== 2 && st[a * nr + r - 1] === 2 ? 2 : 0);
        }
      }
      return Int32Array.from([nAct, ...cnt, ...outRows]);
    },
    0,
  ));
}

// 8. xlg/sequence.ts
{
  const na = 20000, np = 30;
  const pf = new Int32Array(na), ph = new Int32Array(na), s = new Int32Array(na), e = new Int32Array(na), rk = new Uint32Array(na);
  for (let i = 0; i < na; i++) { pf[i] = i % np; ph[i] = i % 8; s[i] = (i % 50) * 2; e[i] = s[i] + 10; rk[i] = i; }
  const rb = new Uint8Array([0, 6, 7, 5, 3, 3]), ra = new Uint8Array([6, 7, 5, 4, 1, 2]), rg = new Int32Array(6);
  rows.push(benchKernel(
    '8. xlg/sequence (sequenceCheck)',
    () => bridge.wasmXlgSequenceCheck(np, pf, ph, s, e, rk, rb, ra, rg, new Int32Array(0), new Uint8Array(0), new Uint8Array(0), new Uint8Array(0), new Int32Array(0)),
    () => {
      const bb = new Int32Array(np * 8).fill(-1), ba = new Int32Array(np * 8).fill(-1);
      for (let i = 0; i < na; i++) {
        const sl = pf[i] * 8 + ph[i];
        if (bb[sl] < 0 || e[i] > e[bb[sl]] || (e[i] === e[bb[sl]] && rk[i] < rk[bb[sl]])) bb[sl] = i;
        if (ba[sl] < 0 || s[i] < s[ba[sl]] || (s[i] === s[ba[sl]] && rk[i] < rk[ba[sl]])) ba[sl] = i;
      }
      const out = [na, 0];
      for (let p = 0; p < np; p++) for (let r = 0; r < 6; r++) {
        const bi = bb[p * 8 + rb[r]], ai = ba[p * 8 + ra[r]];
        if (bi >= 0 && ai >= 0 && s[ai] < e[bi]) out.push(p, r, bi, ai, e[bi] - s[ai], 0);
      }
      return Int32Array.from(out);
    },
    0,
  ));
}

// 9. alice/formula.ts
{
  const { parseFormula } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/alice/formula.ts')).href);
  const ns = 30000;
  const ops = new Uint8Array([1, 1, 5, 0, 4]), args = new Uint32Array([0, 1, 0, 0, 0]), consts = new Float64Array([1.25]);
  const mat = new Float64Array(ns * 2);
  const varSets = new Array(ns);
  for (let i = 0; i < ns; i++) {
    const vol = 100 + (i % 500), rate = 2 + (i % 8);
    mat[i * 2] = vol; mat[i * 2 + 1] = rate;
    varSets[i] = { 'el.vol': vol, 'pr.rate': rate };
  }
  const parsed = parseFormula('(el.vol / pr.rate) * 1.25');
  assert.equal(parsed.ok, true);
  rows.push(benchKernel(
    '9. alice/formula (formulaRange RPN)',
    () => bridge.wasmAliceFormulaRange(ops, args, consts, ns, 2, mat),
    () => {
      let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < ns; i++) {
        const v = parsed.fn(varSets[i]);
        if (v < mn) mn = v; if (v > mx) mx = v;
      }
      return Float64Array.from([mn, mx]);
    },
  ));
}

// 10. gen/levelRange.ts
{
  const na = 600, nr = 4, to = 400;
  const s = new Int32Array(na), f = new Int32Array(na), cal = new Uint32Array(na).fill(0xffffffff);
  const req = new Float64Array(na * nr), lim = new Float64Array([20, 20, 20, 20]);
  for (let i = 0; i < na; i++) { s[i] = i % 350; f[i] = s[i] + 15; for (let r = 0; r < nr; r++) req[i * nr + r] = (i + r) % 3; }
  rows.push(benchKernel(
    '10. gen/levelRange (peaks)',
    () => bridge.wasmGenLevelRangePeaks(0, to, s, f, cal, new Uint32Array([0]), new Uint8Array(0), nr, req, lim, new Uint8Array(0)),
    () => {
      const pk = new Float64Array(nr); let hf = 0, ht = -1, hr = -1, hx = 0;
      for (let t = 0; t < to; t++) {
        for (let r = 0; r < nr; r++) {
          let u = 0;
          for (let a = 0; a < na; a++) if (s[a] <= t && t < f[a]) u += req[a * nr + r];
          if (u > pk[r]) pk[r] = u;
          if (!hf && u > lim[r]) { hf = 1; ht = t; hr = r; hx = u - lim[r]; }
        }
      }
      return Float64Array.from([...pk, hf, ht, hr, hx]);
    },
  ));
}

// 11. xlg/plvKp.ts
{
  const nl = 20, ns = 30000;
  const kf = new Float64Array(nl), kt = new Float64Array(nl).fill(50), jl = new Float64Array(nl).fill(12.2);
  const sl = new Uint32Array(ns), sd = new Float64Array(ns), sj = new Float64Array(ns);
  for (let i = 0; i < ns; i++) { sl[i] = i % nl; sd[i] = i % 100; sj[i] = 10 + (i % 5); }
  rows.push(benchKernel(
    '11. xlg/plvKp (kpStrip)',
    () => bridge.wasmXlgPlvKpStrip(kf, kt, jl, sl, sd, sj, new Uint32Array(0), new Float64Array(0), new Float64Array(0), new Float64Array(0), 50 * 1440),
    () => {
      const laid = new Float64Array(nl);
      for (let i = 0; i < ns; i++) if (sd[i] * 1440 < 50 * 1440) laid[sl[i]] += sj[i];
      const out = new Float64Array(nl * 4);
      for (let l = 0; l < nl; l++) {
        const kp = Math.round(Math.min(kt[l], kf[l] + laid[l] * jl[l] / 1000) * 1000) / 1000;
        out.set([laid[l], kp, kt[l], 0], l * 4);
      }
      return out;
    },
  ));
}

// 12. xlg/plvTally.ts
{
  const n = 15000;
  const lr = new Uint32Array(n), jts = new Float64Array(n), lens = new Float64Array(n);
  for (let i = 0; i < n; i++) { lr[i] = i % 4; jts[i] = (n - i); lens[i] = 12.1 + (i % 3) * 0.1; }
  rows.push(benchKernel(
    '12. xlg/plvTally (tallyCum)',
    () => bridge.wasmXlgPlvTallyCum(lr, jts, lens, 12.2),
    () => {
      const ord = Array.from({ length: n }, (_, i) => i).sort((a, b) => lr[a] - lr[b] || jts[a] - jts[b]);
      const cum = [0, 0, 0, 0], out = new Float64Array(n * 3);
      for (let k = 0; k < n; k++) {
        const i = ord[k]; cum[lr[i]] += lens[i];
        out[k * 3] = i; out[k * 3 + 1] = Math.round(cum[lr[i]]) / 1000; out[k * 3 + 2] = Math.round(jts[i] * 12.2) / 1000;
      }
      return out;
    },
  ));
}

// 13. gen/costVersions.ts
{
  const n = 40000, nc = 200;
  const sc = new Uint32Array(n), sq = new Float64Array(n), uc = new Float64Array(nc);
  const scopeRows = new Array(n);
  const costItems = {};
  for (let c = 0; c < nc; c++) { uc[c] = 10 + c; costItems[`C${c}`] = { unitCost: 10 + c }; }
  for (let i = 0; i < n; i++) { const c = i % nc, q = 1 + (i % 10); sc[i] = c; sq[i] = q; scopeRows[i] = { code: `C${c}`, qty: q }; }
  rows.push(benchKernel(
    '13. gen/costVersions (rollup)',
    () => bridge.wasmGenCostVersionRollup(nc, sc, sq, uc),
    () => {
      const items = {};
      for (let i = 0; i < n; i++) {
        const s = scopeRows[i];
        const it = items[s.code] || (items[s.code] = { qty: 0, unitCost: costItems[s.code].unitCost });
        it.qty += s.qty;
      }
      const out = new Float64Array(nc + 1);
      let tot = 0;
      for (let c = 0; c < nc; c++) { const it = items[`C${c}`]; out[c] = it.qty; tot += it.qty * it.unitCost; }
      out[nc] = Math.round(tot * 100) / 100;
      return out;
    },
  ));
}

// 14. forensics/recovery.ts
{
  const n = 20000;
  const op = new Uint8Array(n), tf = new Float64Array(n), dur = new Float64Array(n);
  for (let i = 0; i < n; i++) { op[i] = i % 3 === 0 ? 0 : 1; tf[i] = i % 4 === 0 ? 0 : 3; dur[i] = (i * 17) % 100; }
  rows.push(benchKernel(
    '14. forensics/recovery (critRank)',
    () => bridge.wasmForensicsRecoveryCritRank(op, tf, dur),
    () => {
      const idxs = []; for (let i = 0; i < n; i++) if (op[i] && tf[i] === 0) idxs.push(i);
      idxs.sort((a, b) => dur[b] - dur[a] || a - b);
      return Uint32Array.from(idxs);
    },
    0,
  ));
}

// 15. forensics/spread.ts
{
  const nv = 20, ns = 6000;
  const sv = new Uint32Array(ns), ss = new Int32Array(ns), se = new Int32Array(ns);
  for (let i = 0; i < ns; i++) { sv[i] = i % nv; ss[i] = (i % 500) * 2; se[i] = ss[i] + 5; }
  rows.push(benchKernel(
    '15. forensics/spread (intervalUnion)',
    () => bridge.wasmForensicsSpreadUnion(nv, sv, ss, se),
    () => {
      const out = new Int32Array(nv * 4 + 1); let tot = 0;
      for (let v = 0; v < nv; v++) {
        const days = new Set(); let cnt = 0;
        for (let i = 0; i < ns; i++) if (sv[i] === v) { cnt++; for (let d = ss[i]; d <= se[i]; d++) days.add(d); }
        const arr = [...days].sort((a, b) => a - b);
        tot += arr.length; out.set([arr.length, cnt, arr[0] ?? 0, arr[arr.length - 1] ?? 0], v * 4);
      }
      out[nv * 4] = tot;
      return out;
    },
    0,
  ));
}

// 16. reports/ldShare.ts
{
  const { ldShareOf } = await import(pathToFileURL(path.join(APP_DIR, 'src/analysis/reports/ldShare.ts')).href);
  const n = 40000;
  const cw = new Float64Array(n), cwList = new Array(n);
  for (let i = 0; i < n; i++) { cw[i] = (i % 20) - 5; cwList[i] = cw[i]; }
  const ld = { rate: 2500, cap: 50000000 };
  rows.push(benchKernel(
    '16. reports/ldShare (batch)',
    () => bridge.wasmReportsLdShareBatch(cw, 2500, 1, 50000000),
    () => {
      const shares = cwList.map((c) => ldShareOf(c, ld));
      const sum = shares.filter((x) => x != null).reduce((a, b) => a + b, 0);
      const out = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) out[i] = shares[i];
      out[n] = Math.min(sum, ld.cap);
      return out;
    },
  ));
}

// 17. alice/zones.ts
{
  const lv = 15, ns = 20, nr = 20, qtys = new Float64Array([1000, 2000]);
  const secs = Array.from({ length: ns }, (_, i) => `S${i + 1}`);
  const recs = Array.from({ length: nr }, (_, i) => `R${i + 1}`);
  rows.push(benchKernel(
    '17. alice/zones (placeholderGrid)',
    () => bridge.wasmAliceZonesGrid(lv, ns, nr, qtys),
    () => {
      const elems = [];
      for (let k = 1; k <= lv; k++) for (let s = 0; s < ns; s++) for (let r = 0; r < nr; r++) {
        const sup = r > 0 ? (k - 1) * ns * nr + s * nr + (r - 1) : k > 1 ? (k - 2) * ns * nr + s * nr + (nr - 1) : -1;
        elems.push({ level: k, sec: s, rec: r, sup, secName: secs[s], recName: recs[r] });
      }
      const out = new Float64Array(2 + elems.length * 4);
      out[0] = qtys[0] / ns; out[1] = qtys[1] / ns;
      for (let i = 0; i < elems.length; i++) {
        const e = elems[i]; out[2 + i * 4] = e.level; out[2 + i * 4 + 1] = e.sec; out[2 + i * 4 + 2] = e.rec; out[2 + i * 4 + 3] = e.sup;
      }
      return out;
    },
  ));
}

// 18. gen/taskActs.ts
{
  const nt = 15000, k = 3;
  const off = new Uint32Array(nt + 1), tb = new Uint8Array(nt * k), q = new Float64Array(nt * k), dout = new Float64Array(nt * k), cr = new Float64Array(nt * k), uc = new Float64Array(nt * k);
  const md = new Uint8Array(nt).fill(1), days = new Float64Array(nt).fill(5);
  for (let t = 0; t < nt; t++) {
    off[t] = t * k;
    for (let j = 0; j < k; j++) { tb[t * k + j] = j === 2 ? 1 : 0; q[t * k + j] = 100; dout[t * k + j] = 25; cr[t * k + j] = 1; uc[t * k + j] = 50; }
  }
  off[nt] = nt * k;
  rows.push(benchKernel(
    '18. gen/taskActs (batch)',
    () => bridge.wasmGenTaskActsBatch(off, tb, q, dout, cr, uc, md, days, 1),
    () => {
      const out = new Float64Array(nt * 5);
      for (let t = 0; t < nt; t++) {
        let raw = 0, qc = 0, tc = 0;
        for (let j = off[t]; j < off[t + 1]; j++) if (!tb[j]) raw += q[j] / dout[j] / Math.max(1, cr[j]);
        const d = Math.max(1, Math.ceil(raw - 1e-9));
        for (let j = off[t]; j < off[t + 1]; j++) if (tb[j]) tc += uc[j] * d; else qc += q[j] * uc[j];
        out.set([raw, d, qc, tc, qc + tc], t * 5);
      }
      return out;
    },
  ));
}

// 19. parity/branches.ts
{
  const n = 5000;
  const dph = new Uint8Array(n), swNo = new Uint8Array(n), prob = new Float64Array(n), forced = new Uint8Array(n);
  const lf = new Uint32Array(n - 1), lt = new Uint32Array(n - 1), lc = new Uint8Array(n - 1);
  dph[0] = 1;
  for (let i = 0; i < n - 1; i++) { lf[i] = i; lt[i] = i + 1; lc[i] = i === 0 ? 3 : 0; }
  rows.push(benchKernel(
    '19. parity/branches (branchState)',
    () => bridge.wasmParityBranchState(dph, swNo, prob, forced, 0, 0, 50, lf, lt, lc),
    () => {
      const states = new Uint8Array(n); states[0] = 1;
      const taken = new Uint8Array(n - 1);
      const into = Array.from({ length: n }, () => []);
      for (let k = 0; k < n - 1; k++) { taken[k] = k === 0 ? 0 : 1; into[lt[k]].push(k); }
      const cancelled = new Uint8Array(n);
      for (let ch = true; ch;) {
        ch = false;
        for (let c = 0; c < n; c++) {
          if (cancelled[c] || !into[c].length) continue;
          if (into[c].every((k) => !taken[k] || cancelled[lf[k]])) { cancelled[c] = 1; ch = true; }
        }
      }
      const live = new Uint8Array(n - 1);
      for (let k = 0; k < n - 1; k++) if (taken[k] && !cancelled[lf[k]] && !cancelled[lt[k]]) live[k] = 1;
      return Uint8Array.from([...states, ...cancelled, ...taken, ...live]);
    },
    0,
  ));
}

// 20. alice/operations.ts
{
  const n = 30000;
  const cont = new Uint8Array(n).fill(1), hrs = new Float64Array(n), ch = new Float64Array(n).fill(8), rq = new Float64Array(n).fill(2);
  const acts = new Array(n);
  for (let i = 0; i < n; i++) {
    hrs[i] = 6 + (i % 10);
    acts[i] = { intr: { continuous: true }, alice: { hours: hrs[i], calendar: 'Default Calendar' }, req: { R1: 2 } };
  }
  rows.push(benchKernel(
    '20. alice/operations (batch)',
    () => bridge.wasmAliceOperationsBatch(cont, hrs, ch, 8, 10, rq),
    () => {
      const out = new Float64Array(n * 3 + 1); let tot = 0;
      for (let i = 0; i < n; i++) {
        const a = acts[i], h = a.alice.hours;
        const w = a.intr.continuous && h > 8 ? 1 : 0;
        const d = Math.max(0, Math.ceil(h / 10 - 1e-6));
        const p = Math.max(0, h - d * 8) * a.req.R1;
        tot += p; out[i * 3] = w; out[i * 3 + 1] = d; out[i * 3 + 2] = p;
      }
      out[n * 3] = tot;
      return out;
    },
  ));
}

// 21. alice/whatIf.ts
{
  const n = 40000;
  const sf = new Float64Array(n), sc = new Float64Array(n), scens = new Array(n);
  for (let i = 0; i < n; i++) {
    sf[i] = 90 + (i % 30); sc[i] = 45000 + i * 1.37;
    scens[i] = { finish: sf[i], cost: sc[i] };
  }
  const base = { finish: 100, cost: 50000 };
  rows.push(benchKernel(
    '21. alice/whatIf (compareBatch)',
    () => bridge.wasmAliceWhatifCompareBatch(100, 50000, sf, sc),
    () => {
      const pairs = scens.map((s) => ({ days: s.finish - base.finish, cost: Math.round((s.cost - base.cost) * 100) / 100 }));
      const out = new Float64Array(n * 2);
      for (let i = 0; i < n; i++) { out[i * 2] = pairs[i].days; out[i * 2 + 1] = pairs[i].cost; }
      return out;
    },
  ));
}

// 22. schedgen/enrich/apply.ts
{
  const na = 10000, nr = 40000;
  const aReq = new Uint8Array(na), rAct = new Int32Array(nr), rK = new Uint8Array(nr), rA = new Uint8Array(nr), rT = new Uint8Array(nr), rD = new Uint8Array(nr);
  for (let i = 0; i < na; i++) aReq[i] = i % 3 === 0 ? 1 : 0;
  for (let i = 0; i < nr; i++) { rAct[i] = i % na; rK[i] = (i % 2) + 1; rA[i] = 1; rT[i] = i % 4 === 0 ? 1 : 0; rD[i] = i % 5 === 0 ? 1 : 0; }
  rows.push(benchKernel(
    '22. schedgen/apply (mergePlan)',
    () => bridge.wasmSchedgenApplyPlan(aReq, rAct, rK, rA, rT, rD),
    () => {
      const out = new Uint8Array(nr);
      for (let i = 0; i < nr; i++) {
        const a = rAct[i];
        if (rK[i] === 1 && rA[i] && !aReq[a]) out[i] = 1;
        else if (rK[i] === 2 && rT[i] && !rD[i]) out[i] = 2;
      }
      return out;
    },
    0,
  ));
}

// 23. xlg/plvCross.ts
{
  const n = 30000;
  const jts = new Float64Array(n), jl = new Float64Array(n).fill(12.2), kpd = new Float64Array(n), sd = new Float64Array(n).fill(300), sl = new Float64Array(n);
  const crossRows = new Array(n);
  const lenMap = new Map([['L1', 12.2]]);
  for (let i = 0; i < n; i++) {
    jts[i] = i + 1; kpd[i] = (i + 1) * 0.012; sl[i] = 280 + (i % 40);
    crossRows[i] = { line: 'L1', joint: jts[i], kpDesign: kpd[i], sepDesign: 300, sepLaid: sl[i] };
  }
  rows.push(benchKernel(
    '23. xlg/plvCross (crossings)',
    () => bridge.wasmXlgPlvCrossings(jts, jl, kpd, sd, sl),
    () => {
      const mapped = crossRows.map((c) => {
        const kpLaid = Math.round(c.joint * lenMap.get(c.line)) / 1000;
        return { kpLaid, kpOff: Math.round((kpLaid - c.kpDesign) * 1000), short: c.sepLaid < c.sepDesign ? 1 : 0 };
      });
      const out = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) { out[i * 3] = mapped[i].kpLaid; out[i * 3 + 1] = mapped[i].kpOff; out[i * 3 + 2] = mapped[i].short; }
      return out;
    },
  ));
}

// 24. forensics/asBuilt.ts
{
  const n = 15000;
  const bs = new Float64Array(n), bf = new Float64Array(n), bfb = new Float64Array(n).fill(5);
  const cs = new Float64Array(n), cf = new Float64Array(n), cfb = new Float64Array(n).fill(7);
  const bc = new Uint32Array(n), cc = new Uint32Array(n), off = new Uint32Array([0, 200]), ib = Int32Array.from({ length: 200 }, (_, i) => i);
  const fv = new Float64Array(n);
  for (let i = 0; i < n; i++) { bs[i] = i % 100; bf[i] = bs[i] + 5; cs[i] = bs[i]; cf[i] = bs[i] + 7; fv[i] = (i % 15) - 4; }
  rows.push(benchKernel(
    '24. forensics/asBuilt (batch)',
    () => bridge.wasmForensicsAsbuiltBatch(bs, bf, bfb, cs, cf, cfb, bc, cc, off, ib, fv),
    () => {
      const durs = new Float64Array(n * 2), slip = [];
      for (let i = 0; i < n; i++) { durs[i * 2] = ib[bf[i]] - ib[bs[i]]; durs[i * 2 + 1] = ib[cf[i]] - ib[cs[i]]; if (fv[i] > 0) slip.push(i); }
      slip.sort((a, b) => fv[b] - fv[a] || a - b);
      return Float64Array.from([...durs, slip.length, ...slip]);
    },
  ));
}

// Verify F212 analysis-w16 suite end-to-end
const w16Suite = await runSlvSuite('analysis-w16', { warmup: 1, runs: 3 });
assert.equal(w16Suite.length, 24, `expected 24 cases in analysis-w16, got ${w16Suite.length}`);
for (const r of w16Suite) {
  assert.equal(r.parityOk, true, `F212 analysis-w16 case ${r.id} failed parity: ${r.parityLabel}`);
}
console.log(`  PASS  F212 analysis-w16 suite: ${w16Suite.length}/24 EXACT`);

const minRatio = Math.min(...rows.map((r) => r.ratio));
const maxRatio = Math.max(...rows.map((r) => r.ratio));
console.log(`\nALL 24/24 WAVE 16 ENGINES PASS (100% EXACT PARITY, speedup ${minRatio.toFixed(2)}x .. ${maxRatio.toFixed(2)}x)`);
