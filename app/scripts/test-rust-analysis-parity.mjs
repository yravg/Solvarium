// Item #140 (Wave 2A): Parity & Speed Gate for `solvarium-analysis` (Rust Native + Rust WASM vs JS reference).
// Clean-room fixtures only: Riverside Depot, Solvarium Bridge #5 (corridor_5.json), and deterministic synthetic schedules.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import * as E from '../src/engine/engine.js';
import { engineApi } from '../src/engine/engineApi.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { runDcma14 } from '../src/analysis/quality/dcma14.js';
import { evaCompute } from '../src/workspace/logic/eva.js';
import { diffRevisions } from '../src/analysis/forensics/diff.js';
import { tiaRun } from '../src/analysis/forensics/tia.js';
import { buildKernel } from '../src/analysis/risk/cpmKernel.js';
import { blockRng, inverse, pct } from '../src/analysis/risk/sample.js';
import { acumenPValue } from '../src/analysis/risk/acumen.js';
import { spiderToProject } from '../src/io/spider.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const engineRs = join(repoRoot, 'engine-rs');
const goldenDir = join(engineRs, 'golden');
const WRITE_GOLDEN = process.argv.includes('--write-golden');

let fails = 0;
let checks = 0;
const assertEq = (cond, msg) => {
  checks++;
  if (!cond) {
    fails++;
    console.error('FAIL  ' + msg);
  }
};
const assertNear = (a, b, tol, msg) => {
  checks++;
  if (a == null && b == null) return;
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > tol) {
    fails++;
    console.error(`FAIL  ${msg}: got ${a}, expected ${b} (tol ${tol})`);
  }
};

// 1. Ensure WASM bundle and native release CLI binary are built
const pkgDir = join(here, '..', 'src', 'engine', 'wasm', 'pkg');
if (!existsSync(join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  const b = spawnSync(process.execPath, [join(here, 'build-engine-wasm.mjs')], { encoding: 'utf8' });
  if (b.status === 2) {
    console.log(`SKIP  ${b.stdout.trim()}`);
    process.exit(0);
  }
  if (b.status !== 0) {
    console.error(b.stdout, b.stderr);
    process.exit(1);
  }
}
const cliBin = join(engineRs, 'target', 'release', process.platform === 'win32' ? 'solvarium.exe' : 'solvarium');
if (!existsSync(cliBin)) {
  const cb = spawnSync('cargo', ['build', '--release', '-p', 'solvarium-cli'], { cwd: engineRs, encoding: 'utf8' });
  if (cb.status !== 0) {
    console.error(cb.stdout, cb.stderr);
    process.exit(1);
  }
}

const wasmMod = await import(pathToFileURL(join(pkgDir, 'solvarium_wasm.js')).href);
wasmMod.initSync({ module: readFileSync(join(pkgDir, 'solvarium_wasm_bg.wasm')) });
await engineApi.load(wasmMod);
engineApi.flag = true;

function runCli(moduleName, payloadObj, benchIters = 1) {
  const args = ['analyze', moduleName];
  if (benchIters > 1) args.push('--bench', String(benchIters));
  const r = spawnSync(cliBin, args, {
    input: JSON.stringify(payloadObj),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) {
    throw new Error(`CLI analyze ${moduleName} failed (${r.status}): ${r.stderr}`);
  }
  return JSON.parse(r.stdout);
}

// 2. Clean-room fixture builders
function enrichProject(p, dd = 10) {
  const cpm0 = E.solveCPM(p);
  const acts = p.activities.map((a, i) => {
    const es = cpm0.ES[a.id] ?? 0;
    const ef = cpm0.EF[a.id] ?? es + a.dur;
    const done = ef <= dd && a.dur > 0;
    const active = !done && es < dd && ef > dd && a.dur > 0;
    const status = done ? 'Complete' : active ? 'Active' : 'NotStart';
    const pctDone = done ? 100 : active ? Math.min(95, Math.max(5, Math.round((100 * (dd - es)) / Math.max(1, ef - es)))) : 0;
    const remain = active ? Math.max(1, Math.round(a.dur * (1 - pctDone / 100))) : undefined;
    const cost = a.cost > 0 ? a.cost : Math.max(1000, (a.dur || 1) * 500 + (i % 7) * 250);
    const actCost = done ? Math.round(cost * 1.04) : active ? Math.round(cost * (pctDone / 100) * 1.08) : 0;
    return {
      ...a,
      wbs: a.wbs || `Phase ${(i % 4) + 1}`,
      status,
      remain,
      actStart: done || active ? es : undefined,
      actFinish: done ? ef : undefined,
      blStart: es,
      blFinish: ef,
      cost,
      actCost,
      pctComplete: pctDone,
      p6: { ...(a.p6 || {}), phys: pctDone },
    };
  });
  return { ...p, dataDate: dd, startDate: p.startDate || '2024-07-15', activities: acts };
}

function makeSyntheticProject(nActs, seed = 2026) {
  const rng = E.mulberry32(seed);
  const horizon = Math.max(400, Math.ceil(nActs * 1.6));
  const cal = E.makeCalendar('wd5', 'Standard 5d', [1, 1, 1, 1, 1, 0, 0], 0, horizon);
  const resources = [
    { id: 'R1', name: 'Civil Crew', cap: 12, rate: 120 },
    { id: 'R2', name: 'Mech Crew', cap: 10, rate: 145 },
    { id: 'R3', name: 'Elec Crew', cap: 8, rate: 135 },
    { id: 'R4', name: 'Crane', cap: 4, rate: 300 },
    { id: 'R5', name: 'QA Team', cap: 6, rate: 110 },
  ];
  const phases = ['Engineering', 'Procurement', 'Civil', 'Structural', 'Mechanical', 'Commissioning'];
  const activities = [];
  const laneCount = 8;
  for (let i = 0; i < nActs; i++) {
    const id = `A${String(i + 1).padStart(4, '0')}`;
    const lane = i % laneCount;
    const stage = Math.floor(i / laneCount);
    const dur = i === 0 || i === nActs - 1 ? 0 : 2 + Math.floor(rng() * 14);
    const preds = [];
    if (i > 0) {
      const prevInLane = (stage - 1) * laneCount + lane;
      if (prevInLane >= 0) {
        const lag = rng() < 0.08 ? 2 : 0;
        const type = rng() < 0.06 ? 'SS' : 'FS';
        preds.push({ id: `A${String(prevInLane + 1).padStart(4, '0')}`, type, lag });
      } else {
        preds.push({ id: 'A0001', type: 'FS', lag: 0 });
      }
      if (stage > 0 && lane > 0 && rng() < 0.35) {
        const cross = (stage - 1) * laneCount + (lane - 1);
        preds.push({ id: `A${String(cross + 1).padStart(4, '0')}`, type: 'FS', lag: 0 });
      }
    }
    const req = {};
    if (dur > 0) {
      const r1 = resources[i % resources.length].id;
      req[r1] = 1 + (i % 3);
      if (rng() < 0.3) {
        const r2 = resources[(i + 2) % resources.length].id;
        req[r2] = 1;
      }
    }
    activities.push({
      id,
      name: `${phases[i % phases.length]} Task ${i + 1}`,
      wbs: phases[i % phases.length],
      dur,
      cal: 'wd5',
      preds,
      req,
      cost: dur > 0 ? dur * 1000 + (i % 5) * 200 : 0,
    });
  }
  const base = {
    horizon,
    defaultCal: 'wd5',
    dataDate: 0,
    startDate: '2025-01-06',
    deadlineWd: Math.ceil(nActs * 0.9),
    dayCost: 1500,
    penaltyPerDay: 2500,
    calendars: { wd5: cal },
    resources,
    activities,
  };
  return enrichProject(base, 25);
}

function makeUpdatedProject(baseProj) {
  const acts = baseProj.activities.map((a, i) => {
    const copy = { ...a, preds: a.preds.map(l => ({ ...l })), req: { ...(a.req || {}) } };
    if (i % 15 === 3 && copy.dur > 2) copy.dur += 2;
    if (i % 25 === 7 && copy.dur > 3) copy.dur -= 1;
    if (i === 12) copy.id = copy.id + '_REN';
    return copy;
  });
  // Fix any pred referencing renamed act 12
  const oldId = baseProj.activities[12]?.id;
  if (oldId) {
    for (const a of acts) {
      for (const l of a.preds) {
        if (l.id === oldId) l.id = oldId + '_REN';
      }
    }
  }
  return { ...baseProj, dataDate: baseProj.dataDate + 5, activities: acts };
}

// JS reference implementation of Monte Carlo (matching solvarium-analysis::risk::simulate_mc & sample.js)
function jsRiskReference(project, inputs, iterations, seed, topDrivers = 15) {
  const H = Math.max(project.horizon || 365, 365) * 3 + 120;
  const calendars = {};
  for (const [k, c] of Object.entries(project.calendars)) {
    calendars[k] = E.makeCalendar(c.id, c.name, c.week, c.day0, H, { nonWorkDays: c.exceptions, workDays: c.workExceptions });
  }
  const wide = { ...project, calendars, horizon: H };
  const kernel = buildKernel(wide);
  if (!kernel.ok) return { ok: false, error: kernel.reason };
  const n = wide.activities.length;
  const baseD = new Int32Array(n);
  const baseR = new Int32Array(n);
  const compiled = [];
  for (let i = 0; i < n; i++) {
    const a = wide.activities[i];
    baseD[i] = a.dur | 0;
    baseR[i] = a.status === 'Active' ? (a.remain ?? -1) : -1;
    if (a.status !== 'Complete' && a.kind !== 'LOE' && a.kind !== 'WBS' && inputs[a.id]) {
      const sp = inputs[a.id];
      if (sp.o >= 0 && sp.o <= sp.ml && sp.ml <= sp.p) {
        compiled.push({ idx: i, isActive: a.status === 'Active', spec: sp });
      }
    }
  }
  kernel.solve(baseD, baseR);
  const detFinish = kernel.makespan;

  const D = new Int32Array(baseD);
  const R = new Int32Array(baseR);
  const finishes = new Int32Array(iterations);
  const critCount = new Uint32Array(n);
  const sumX = new Float64Array(n);
  const sumX2 = new Float64Array(n);
  const sumXY = new Float64Array(n);
  let sumY = 0;
  let sumY2 = 0;
  let curBlk = -1;
  let rng = null;

  for (let it = 0; it < iterations; it++) {
    const blk = Math.floor(it / 250);
    if (blk !== curBlk) {
      curBlk = blk;
      rng = blockRng(seed, blk);
    }
    D.set(baseD);
    R.set(baseR);
    for (let j = 0; j < compiled.length; j++) {
      const ca = compiled[j];
      const u = rng();
      const sampled = Math.max(0, Math.round(inverse(ca.spec, u)));
      if (ca.isActive) R[ca.idx] = sampled;
      else D[ca.idx] = sampled;
    }
    kernel.solve(D, R);
    const y = kernel.makespan;
    finishes[it] = y;
    sumY += y;
    sumY2 += y * y;
    for (let i = 0; i < n; i++) {
      if (kernel.crit[i]) critCount[i]++;
      const x = wide.activities[i].status === 'Active' && R[i] >= 0 ? R[i] : D[i];
      sumX[i] += x;
      sumX2[i] += x * x;
      sumXY[i] += x * y;
    }
  }

  const meanY = sumY / iterations;
  const stdY = Math.sqrt(Math.max(0, sumY2 / iterations - meanY * meanY));
  const sorted = Int32Array.from(finishes).sort();
  let leDet = 0;
  for (let i = 0; i < iterations; i++) if (sorted[i] <= detFinish) leDet++;

  const drivers = [];
  for (let i = 0; i < n; i++) {
    const a = wide.activities[i];
    if (a.status === 'Complete' || a.kind === 'LOE' || a.kind === 'WBS') continue;
    const criticality = critCount[i] / iterations;
    const meanX = sumX[i] / iterations;
    const stdX = Math.sqrt(Math.max(0, sumX2[i] / iterations - meanX * meanX));
    const cov = sumXY[i] / iterations - meanX * meanY;
    const correlation = stdX > 1e-12 && stdY > 1e-12 ? Math.max(-1, Math.min(1, cov / (stdX * stdY))) : 0;
    const ssi = stdY > 1e-12 ? criticality * (stdX / stdY) : 0;
    const cruciality = Math.abs(correlation);
    const driverScore = ssi > 0 ? ssi : criticality * cruciality;
    if (criticality > 0 || cruciality > 0) {
      drivers.push({ id: a.id, name: a.name, criticality, correlation, ssi, cruciality, meanDur: meanX, driverScore });
    }
  }
  drivers.sort((a, b) => (b.driverScore - a.driverScore) || (b.criticality - a.criticality) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    ok: true,
    iterations,
    seed,
    modelled: compiled.length,
    finish: {
      det: detFinish,
      detPercentile: (leDet / iterations) * 100,
      mean: meanY,
      stdDev: stdY,
      min: sorted[0],
      max: sorted[iterations - 1],
      p10: pct(sorted, 0.1),
      p50: pct(sorted, 0.5),
      p80: pct(sorted, 0.8),
      p90: pct(sorted, 0.9),
      p95: pct(sorted, 0.95),
      acumenP80: acumenPValue(sorted, 80),
    },
    drivers: drivers.slice(0, topDrivers),
  };
}

// JS reference implementation of schedule & resource feasibility verifier + KPI scorer
function jsVerifyReference(project, weights = { makespan: 1, overload: 100, violation: 1000, cost: 0 }) {
  const cpm = E.solveCPM(project);
  if (!cpm.ok) return { ok: false, error: cpm.error, feasible: false };
  const acts = project.activities;
  const byId = new Map(acts.map((a, i) => [a.id, i]));
  const cals = project.calendars;
  const defCal = cals[project.defaultCal] || Object.values(cals)[0];
  const calOf = a => cals[a.cal || project.defaultCal] || defCal;
  const s = acts.map(a => a.start ?? cpm.S[a.id]);
  const f = acts.map((a, i) => a.finish ?? cpm.F[a.id]);
  let makespan = 0;
  for (let i = 0; i < f.length; i++) if (f[i] > makespan) makespan = f[i];

  let durViol = 0;
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i], cal = calOf(a), d = Math.max(0, a.dur | 0);
    const expF = a.status === 'Complete' ? f[i]
      : a.status === 'Active' ? ((a.remain ?? d) > 0 ? E.addWork(cal, cpm.RS[a.id], a.remain ?? d) : cpm.RS[a.id])
      : (d === 0 ? s[i] : E.addWork(cal, s[i], d));
    if (s[i] < 0 || f[i] < s[i] || (a.status !== 'Complete' && a.kind !== 'LOE' && f[i] !== expF)) durViol++;
  }

  let precViol = 0;
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i], calTo = calOf(a), dTo = Math.max(0, a.dur | 0);
    for (const l of a.preds || []) {
      const pi = byId.get(l.id);
      if (pi == null) continue;
      const calFrom = calOf(acts[pi]), t = l.type || 'FS', lag = l.lag | 0;
      let req;
      if (t === 'FS') req = E.advanceWork(calFrom, f[pi], lag);
      else if (t === 'SS') req = E.advanceWork(calFrom, s[pi], lag);
      else if (t === 'FF') req = E.minStartForFinish(calTo, E.advanceWork(calFrom, f[pi], lag), dTo);
      else req = E.minStartForFinish(calTo, E.advanceWork(calFrom, s[pi], lag), dTo);
      if (s[i] < req) precViol++;
    }
  }

  const resList = project.resources || [];
  const resIdx = new Map(resList.map((r, i) => [r.id, i]));
  const span = Math.max(0, makespan);
  const usage = resList.map(() => new Float64Array(span));
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.dur <= 0 || !a.req) continue;
    const cal = calOf(a), t0 = Math.max(0, s[i]), t1 = Math.min(span, Math.max(0, f[i]));
    for (const [rid, u] of Object.entries(a.req)) {
      const ri = resIdx.get(rid);
      if (ri == null || !(u > 0)) continue;
      const row = usage[ri];
      for (let t = t0; t < t1; t++) if (cal.isWork[t]) row[t] += u;
    }
  }

  let ovSpans = 0, peakOv = 0, totOv = 0, utilSum = 0, utilCnt = 0;
  const makespanWd = E.wdBetween(defCal, 0, makespan);
  for (let ri = 0; ri < resList.length; ri++) {
    const cap = +resList[ri].cap || 0, row = usage[ri];
    let inSpan = false, used = 0;
    for (let t = 0; t < span; t++) {
      const u = row[t];
      used += u;
      if (u > cap + 1e-9) {
        const ov = u - cap;
        totOv += ov;
        if (ov > peakOv) peakOv = ov;
        if (!inSpan) { inSpan = true; ovSpans++; }
      } else inSpan = false;
    }
    if (cap > 0) { utilSum += used / (cap * Math.max(1, makespanWd)); utilCnt++; }
  }
  const lateWd = project.deadlineWd != null ? Math.max(0, makespanWd - project.deadlineWd) : 0;
  const timeCost = makespanWd * (+project.dayCost || 0);
  const penalty = lateWd * (+project.penaltyPerDay || 0);
  const weightedScore = weights.makespan * makespanWd + weights.overload * totOv + weights.violation * (precViol + durViol) + weights.cost * (timeCost + penalty);
  return {
    ok: true,
    feasible: precViol === 0 && durViol === 0 && ovSpans === 0,
    makespan,
    makespanWd,
    criticalCount: cpm.critical.size,
    precedenceViolationCount: precViol,
    durationViolationCount: durViol,
    resourceOverloadSpans: ovSpans,
    peakOverload: peakOv,
    totalOverloadUnits: totOv,
    meanUtilization: utilCnt ? utilSum / utilCnt : 0,
    lateWd,
    timeCost,
    penalty,
    weightedScore,
  };
}

// 3. Build fixtures: Riverside Depot, Solvarium Bridge #5, and 1,200-act Synthetic
const riverside = enrichProject(E.buildConstruction(), 15);
const bridge5Raw = readFileSync(join(here, '..', 'public', 'uploads', 'solvarium-demo', 'corridor_5.json'), 'utf8');
const bridge5 = enrichProject(spiderToProject(bridge5Raw).project, 10);
const synth1200 = makeSyntheticProject(1200, 2026);
const synth1200Upd = makeUpdatedProject(synth1200);

function makeRiskInputs(proj, maxActs = 120) {
  const inputs = {};
  let cnt = 0;
  for (const a of proj.activities) {
    if (a.status === 'Complete' || a.kind === 'LOE' || a.dur <= 0) continue;
    const base = a.status === 'Active' ? (a.remain ?? a.dur) : a.dur;
    inputs[a.id] = {
      o: Math.max(1, Math.floor(base * 0.8)),
      ml: base,
      p: Math.ceil(base * 1.4) + 1,
      dist: cnt % 3 === 0 ? 'tri' : cnt % 3 === 1 ? 'pert' : 'uni',
    };
    cnt++;
    if (cnt >= maxActs) break;
  }
  return inputs;
}

// 4. Parity checks across Riverside Depot, Solvarium Bridge #5, and Synthetic 1,200
function checkDcmaParity(name, proj) {
  const jsRes = runDcma14(scheduleOf(proj, E.solveCPM(proj)));
  const wasmRes = engineApi.analysisDcma(proj);
  const cliRes = runCli('dcma', { project: engineApi.analysisProjectInput(proj) }).result;
  assertEq(engineApi.lastEngine === 'wasm', `${name} dcma ran in wasm`);
  for (const [tag, rs] of [['wasm', wasmRes], ['native', cliRes]]) {
    assertEq(rs.ok === true, `${name} dcma ${tag} ok`);
    assertEq(rs.rows.length === 14, `${name} dcma ${tag} 14 rows`);
    assertEq(rs.counts.pass === jsRes.counts.pass && rs.counts.warn === jsRes.counts.warn && rs.counts.fail === jsRes.counts.fail, `${name} dcma ${tag} counts match`);
    for (let i = 0; i < 14; i++) {
      const jr = jsRes.rows[i], rr = rs.rows[i];
      assertEq(jr.key === rr.key && jr.result === rr.result, `${name} dcma ${tag} row #${jr.no} (${jr.key}) result ${rr.result} == ${jr.result}`);
      assertNear(rr.value, jr.value, 1e-6, `${name} dcma ${tag} row #${jr.no} value`);
      assertEq(rr.ids.length === jr.ids.length, `${name} dcma ${tag} row #${jr.no} ids len`);
    }
  }
  return { input: { project: engineApi.analysisProjectInput(proj) }, expected: cliRes };
}

function checkRiskParity(name, proj, iterations = 1000) {
  const inputs = makeRiskInputs(proj, 80);
  const jsRes = jsRiskReference(proj, inputs, iterations, 42, 15);
  const wasmRes = engineApi.analysisRisk(proj, { inputs }, { iterations, seed: 42, topDrivers: 15 });
  const cliPayload = { project: engineApi.analysisProjectInput(proj), inputs, events: [], iterations, seed: 42, topDrivers: 15, includeSamples: false };
  const cliRes = runCli('risk', cliPayload).result;
  assertEq(engineApi.lastEngine === 'wasm', `${name} risk ran in wasm`);
  for (const [tag, rs] of [['wasm', wasmRes], ['native', cliRes]]) {
    assertEq(rs.ok === true && rs.modelled === jsRes.modelled, `${name} risk ${tag} ok & modelled`);
    assertEq(rs.finish.det === jsRes.finish.det && rs.finish.p50 === jsRes.finish.p50 && rs.finish.p80 === jsRes.finish.p80 && rs.finish.p90 === jsRes.finish.p90, `${name} risk ${tag} exact det/p50/p80/p90`);
    assertNear(rs.finish.mean, jsRes.finish.mean, 1e-6, `${name} risk ${tag} mean`);
    assertNear(rs.finish.stdDev, jsRes.finish.stdDev, 1e-6, `${name} risk ${tag} stdDev`);
    assertNear(rs.finish.acumenP80, jsRes.finish.acumenP80, 1e-6, `${name} risk ${tag} acumenP80`);
    assertEq(rs.drivers.length === jsRes.drivers.length, `${name} risk ${tag} drivers count`);
    for (let i = 0; i < Math.min(5, jsRes.drivers.length); i++) {
      assertEq(rs.drivers[i].id === jsRes.drivers[i].id, `${name} risk ${tag} driver[${i}] id ${rs.drivers[i].id} == ${jsRes.drivers[i].id}`);
      assertNear(rs.drivers[i].driverScore, jsRes.drivers[i].driverScore, 1e-6, `${name} risk ${tag} driver[${i}] score`);
    }
  }
  return { input: cliPayload, expected: cliRes };
}

function checkEvaParity(name, proj) {
  const jsRes = evaCompute({ project: proj, startDate: proj.startDate, param: { kind: 'cost' } });
  const matAc = (proj.ext?.F59?.actuals || []).reduce((t, a) => t + (Number.isFinite(+a.cost) ? +a.cost : 0), 0);
  const wasmRes = engineApi.analysisEva({ project: proj, dd: proj.dataDate, includeCurve: true });
  const cliPayload = { project: engineApi.analysisProjectInput(proj), dd: proj.dataDate, materialActualCost: matAc, includeCurve: true };
  const cliRes = runCli('eva', cliPayload).result;
  assertEq(engineApi.lastEngine === 'wasm', `${name} eva ran in wasm`);
  for (const [tag, rs] of [['wasm', wasmRes], ['native', cliRes]]) {
    assertEq(rs.ok === true, `${name} eva ${tag} ok`);
    for (const k of ['bac', 'bcws', 'bcwp', 'acwp', 'sv', 'cv', 'spi', 'cpi', 'eac', 'vac', 'tcpi', 'esWd', 'spit']) {
      assertNear(rs.project[k], jsRes.project[k], 1e-5, `${name} eva ${tag} project.${k}`);
    }
    assertEq(rs.phases.length === jsRes.phases.length, `${name} eva ${tag} phases count`);
    assertEq(rs.activities.length === jsRes.activities.length, `${name} eva ${tag} activities count`);
  }
  return { input: cliPayload, expected: cliRes };
}

function checkForensicsParity(name, baseProj, updProj) {
  const baseRev = { label: 'BL', startDate: baseProj.startDate || '2024-07-15', project: baseProj };
  const updRev = { label: 'U1', startDate: updProj.startDate || '2024-07-15', project: updProj };
  const jsDiff = diffRevisions(baseRev, updRev);
  const wasmDiff = engineApi.analysisForensicsDiff(baseRev, updRev);
  const cliPayload = {
    base: { label: 'BL', startDate: baseRev.startDate, project: engineApi.analysisProjectInput(baseProj) },
    compare: { label: 'U1', startDate: updRev.startDate, project: engineApi.analysisProjectInput(updProj) },
  };
  const cliDiff = runCli('forensics', cliPayload).result;
  assertEq(engineApi.lastEngine === 'wasm', `${name} forensics diff ran in wasm`);
  for (const [tag, rs] of [['wasm', wasmDiff], ['native', cliDiff]]) {
    assertEq(rs.ok === true, `${name} forensics ${tag} ok`);
    assertEq(rs.matched === jsDiff.matched && rs.durShiftWd === jsDiff.durShiftWd && rs.total === jsDiff.total, `${name} forensics ${tag} matched=${rs.matched}/${jsDiff.matched} durShift=${rs.durShiftWd}/${jsDiff.durShiftWd} total=${rs.total}/${jsDiff.total}`);
    assertNear(rs.pctChanged, jsDiff.pctChanged, 1e-6, `${name} forensics ${tag} pctChanged`);
  }

  // TIA check
  const midAct = baseProj.activities[Math.min(5, baseProj.activities.length - 1)];
  const nextAct = baseProj.activities[Math.min(6, baseProj.activities.length - 1)];
  const tiaEvents = [{
    id: 'EV-01',
    title: 'Delay event',
    date: baseRev.startDate,
    tag: 'employer',
    fragnet: {
      acts: [{ id: 'F1', name: 'Wait approval', dur: 5 }],
      links: [],
      ties: [
        { from: midAct.id, to: 'F1', type: 'FS', lag: 0 },
        { from: 'F1', to: nextAct.id, type: 'FS', lag: 0 },
      ],
    },
  }];
  const jsTia = tiaRun([baseRev], tiaEvents, [], 'sequential');
  const wasmTia = engineApi.analysisForensicsTia({ revisions: [baseRev], events: tiaEvents, milestones: [], mode: 'sequential' });
  assertEq(wasmTia.ok === true && wasmTia.totalImpactWd === (jsTia.rows[0]?.sum ?? 0), `${name} forensics TIA wasm parity (${wasmTia.totalImpactWd} == ${jsTia.rows[0]?.sum})`);
  return { input: cliPayload, expected: cliDiff };
}

function checkVerifyParity(name, proj) {
  const jsRes = jsVerifyReference(proj);
  const wasmRes = engineApi.analysisVerify({ project: proj });
  const cliPayload = { project: engineApi.analysisProjectInput(proj) };
  const cliRes = runCli('verify', cliPayload).result;
  assertEq(engineApi.lastEngine === 'wasm', `${name} verify ran in wasm`);
  for (const [tag, rs] of [['wasm', wasmRes], ['native', cliRes]]) {
    assertEq(rs.ok === true && rs.feasible === jsRes.feasible, `${name} verify ${tag} feasible`);
    assertEq(rs.makespan === jsRes.makespan && rs.makespanWd === jsRes.makespanWd && rs.criticalCount === jsRes.criticalCount, `${name} verify ${tag} makespan & critical`);
    assertEq(rs.precedenceViolationCount === jsRes.precedenceViolationCount && rs.durationViolationCount === jsRes.durationViolationCount && rs.resourceOverloadSpans === jsRes.resourceOverloadSpans, `${name} verify ${tag} violation counts`);
    assertNear(rs.peakOverload, jsRes.peakOverload, 1e-6, `${name} verify ${tag} peakOverload`);
    assertNear(rs.totalOverloadUnits, jsRes.totalOverloadUnits, 1e-6, `${name} verify ${tag} totalOverloadUnits`);
    assertNear(rs.weightedScore, jsRes.weightedScore, 1e-6, `${name} verify ${tag} weightedScore`);
  }
  return { input: cliPayload, expected: cliRes };
}

// Run parity suite on clean-room demos + 1,200-act synthetic
const gDcma = checkDcmaParity('Riverside Depot', riverside);
checkDcmaParity('Solvarium Bridge #5', bridge5);
checkDcmaParity('Synthetic 1200', synth1200);

const gRisk = checkRiskParity('Riverside Depot', riverside, 1000);
checkRiskParity('Solvarium Bridge #5', bridge5, 500);

const gEva = checkEvaParity('Riverside Depot', riverside);
checkEvaParity('Solvarium Bridge #5', bridge5);
checkEvaParity('Synthetic 1200', synth1200);

const gForensics = checkForensicsParity('Riverside Depot', riverside, makeUpdatedProject(riverside));
checkForensicsParity('Synthetic 1200', synth1200, synth1200Upd);

const gVerify = checkVerifyParity('Riverside Depot', riverside);
checkVerifyParity('Solvarium Bridge #5', bridge5);
checkVerifyParity('Synthetic 1200', synth1200);

// Fallback check when opted out
engineApi.flag = false;
const fbRes = engineApi.analysisDcma(riverside, null, (p) => runDcma14(scheduleOf(p, E.solveCPM(p))));
assertEq(engineApi.lastEngine === 'js' && fbRes.rows.length === 14, 'engineApi.analysisDcma JS fallback works');
engineApi.flag = true;

if (WRITE_GOLDEN) {
  mkdirSync(goldenDir, { recursive: true });
  writeFileSync(join(goldenDir, 'analysis-dcma.json'), JSON.stringify(gDcma, null, 2) + '\n');
  writeFileSync(join(goldenDir, 'analysis-risk.json'), JSON.stringify(gRisk, null, 2) + '\n');
  writeFileSync(join(goldenDir, 'analysis-eva.json'), JSON.stringify(gEva, null, 2) + '\n');
  writeFileSync(join(goldenDir, 'analysis-forensics.json'), JSON.stringify(gForensics, null, 2) + '\n');
  writeFileSync(join(goldenDir, 'analysis-verify.json'), JSON.stringify(gVerify, null, 2) + '\n');
  console.log('Wrote engine-rs/golden/analysis-*.json');
}

// 5. Warm steady-state speed benchmark (1,200-act schedule for dcma/eva/forensics/verify, 1,200 trials for risk)
function benchJs(fn, warm = 3, iters = 10) {
  for (let i = 0; i < warm; i++) fn();
  let sum = 0;
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    fn();
    sum += performance.now() - t0;
  }
  return sum / iters;
}

const benchRows = [];

// DCMA 1,200 acts
{
  const jsMs = benchJs(() => runDcma14(scheduleOf(synth1200, E.solveCPM(synth1200))), 2, 8);
  const sess = engineApi.analysisSession(synth1200);
  const wasmMs = benchJs(() => JSON.parse(sess.dcma('')), 2, 8);
  const nativeMs = runCli('dcma', { project: engineApi.analysisProjectInput(synth1200) }, 8).timingMs;
  benchRows.push({ mod: 'dcma', workload: '1,200 acts', jsMs, nativeMs, wasmMs });
}

// Risk 1,200 MC trials on 200-act synthetic schedule
{
  const synth200 = makeSyntheticProject(200, 99);
  const riskIn = makeRiskInputs(synth200, 120);
  const payload = { project: engineApi.analysisProjectInput(synth200), inputs: riskIn, events: [], iterations: 1200, seed: 42, topDrivers: 15, includeSamples: false };
  const payloadStr = JSON.stringify(payload);
  const jsMs = benchJs(() => jsRiskReference(synth200, riskIn, 1200, 42, 15), 1, 5);
  const wasmMs = benchJs(() => JSON.parse(wasmMod.analysis_risk(payloadStr)), 1, 5);
  const nativeMs = runCli('risk', payload, 5).timingMs;
  benchRows.push({ mod: 'risk', workload: '1,200 trials (200 acts)', jsMs, nativeMs, wasmMs });
}

// EVA 1,200 acts
{
  const jsMs = benchJs(() => evaCompute({ project: synth1200, startDate: synth1200.startDate, param: { kind: 'cost' } }), 2, 8);
  const sess = engineApi.analysisSession(synth1200);
  const wasmMs = benchJs(() => JSON.parse(sess.eva(synth1200.dataDate, true)), 2, 8);
  const nativeMs = runCli('eva', { project: engineApi.analysisProjectInput(synth1200), dd: synth1200.dataDate, includeCurve: true }, 8).timingMs;
  benchRows.push({ mod: 'eva', workload: '1,200 acts', jsMs, nativeMs, wasmMs });
}

// Forensics 1,200 acts diff
{
  const baseRev = { label: 'BL', startDate: synth1200.startDate, project: synth1200 };
  const updRev = { label: 'U1', startDate: synth1200Upd.startDate, project: synth1200Upd };
  const jsMs = benchJs(() => diffRevisions(baseRev, updRev), 2, 8);
  const sess = engineApi.analysisSession(synth1200);
  sess.set_compare(JSON.stringify({ label: 'U1', startDate: updRev.startDate, project: engineApi.analysisProjectInput(synth1200Upd) }));
  const wasmMs = benchJs(() => JSON.parse(sess.diff()), 2, 8);
  const cliPayload = {
    base: { label: 'BL', startDate: baseRev.startDate, project: engineApi.analysisProjectInput(synth1200) },
    compare: { label: 'U1', startDate: updRev.startDate, project: engineApi.analysisProjectInput(synth1200Upd) },
  };
  const nativeMs = runCli('forensics', cliPayload, 8).timingMs;
  benchRows.push({ mod: 'forensics', workload: '1,200 acts diff', jsMs, nativeMs, wasmMs });
}

// Verify 1,200 acts
{
  const jsMs = benchJs(() => jsVerifyReference(synth1200), 2, 8);
  const sess = engineApi.analysisSession(synth1200);
  const wasmMs = benchJs(() => JSON.parse(sess.verify()), 2, 8);
  const nativeMs = runCli('verify', { project: engineApi.analysisProjectInput(synth1200) }, 8).timingMs;
  benchRows.push({ mod: 'verify', workload: '1,200 acts', jsMs, nativeMs, wasmMs });
}

console.log('\nModule | Workload | JS (ms) | Rust Native (ms) | Rust WASM (ms) | Native Speedup | WASM Speedup | Parity');
console.log('---|---|---|---|---|---|---|---');
for (const r of benchRows) {
  const natSp = r.jsMs / Math.max(0.0001, r.nativeMs);
  const wasmSp = r.jsMs / Math.max(0.0001, r.wasmMs);
  const speedOk = r.nativeMs <= r.jsMs && r.wasmMs <= r.jsMs;
  assertEq(speedOk, `${r.mod} speed gate: native=${r.nativeMs.toFixed(2)}ms wasm=${r.wasmMs.toFixed(2)}ms <= js=${r.jsMs.toFixed(2)}ms`);
  console.log(`${r.mod} | ${r.workload} | ${r.jsMs.toFixed(2)} | ${r.nativeMs.toFixed(2)} | ${r.wasmMs.toFixed(2)} | ${natSp.toFixed(2)}x | ${wasmSp.toFixed(2)}x | ${fails === 0 ? 'PASS' : 'CHECK'}`);
}

console.log(`\nrust-analysis-parity: ${checks - fails}/${checks} checks passed`);
if (fails > 0) process.exit(1);
