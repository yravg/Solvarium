import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');

if (!fs.existsSync(PKG_JS) || !fs.existsSync(PKG_WASM)) {
  console.error('FAIL  WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');
  process.exit(1);
}

const wasmMod = await import(pathToFileURL(PKG_JS).href);
wasmMod.initSync({ module: fs.readFileSync(PKG_WASM) });

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
await engineApi.load(wasmMod);
assert.equal(engineApi.enabled(), true, 'Rust/WASM engine must be enabled');

import { runSlvSuite } from '../src/analysis/benchmark/slvBenchSuites.ts';
import { deriveLog, dayCheck, breakdowns, charterTable, charterPeriod } from '../src/analysis/xlg/dsvLog.ts';
import { spoolStatus, tieInCounts, liftCheck, punchSummary } from '../src/analysis/xlg/dsvRegisters.ts';
import { cdFromNtp, ntpChain, timeToCd } from '../src/analysis/xlg/cdRules.ts';
import { cdRegister, keyDates } from '../src/analysis/xlg/cdRegister.ts';
import { checkSummary, submissionCalendar, lookAhead } from '../src/analysis/xlg/excChecks.ts';
import { actualsFromLog, forecastRerun, inWindow } from '../src/analysis/xlg/fieldActuals.ts';
import { counts as hookupCounts, delays as hookupDelays, stepPlan as hookupStepPlan, rollup as hookupRollup } from '../src/analysis/xlg/hlvHookup.ts';
import { mwsChain, passagePlans, handover } from '../src/analysis/xlg/fieldGates.ts';
import { sourceSpread, drivingPath, interfaces as cdInterfaces } from '../src/analysis/xlg/cdMonitor.ts';
import { rateToDuration, spiderFeed, airlFeed, riskFeed } from '../src/analysis/xlg/rateFeeds.ts';
import { benchmark as rateBenchmark, tenderEstimate } from '../src/analysis/xlg/rateBench.ts';
import { departments as ganttDepartments, bucketize as ganttBucketize, evaPanel as ganttEvaPanel, workloadPanel as ganttWorkloadPanel } from '../src/analysis/gantt/resource.ts';
import {
  wasmCdDrivingPath,
  wasmCdEdateBatch,
  wasmCdRegisterBatch,
  wasmDsvCharterTable,
  wasmDsvSpoolStatus,
  wasmExcLookahead,
  wasmFieldActualsFromLog,
  wasmFieldPassagePlans,
  wasmGanttEvaPanel,
  wasmHlvHookupRollup,
  wasmRateBenchmark,
  wasmRateTenderEstimate,
  wasmRateToDurationBatch,
} from '../src/engine/analysisWasmBridge.ts';

function withJs(fn) {
  const prev = engineApi.flag;
  engineApi.flag = false;
  try { return fn(); } finally { engineApi.flag = prev; }
}

function bench(fn, warmup = 3, runs = 7) {
  for (let i = 0; i < warmup; i++) fn();
  const times = [];
  let out;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    out = fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return { ms: times[Math.floor(times.length / 2)], out };
}

let passed = 0;
const summary = [];

function checkCase(name, wasmFn, jsFn, verifyFn) {
  const w = bench(wasmFn);
  const j = bench(jsFn);
  verifyFn(w.out, j.out);
  const speedup = j.ms / Math.max(w.ms, 0.0001);
  assert.ok(speedup >= 1.0, `${name}: expected Rust/WASM >= 1.0x vs JS, got ${speedup.toFixed(2)}x (WASM ${w.ms.toFixed(3)} ms vs JS ${j.ms.toFixed(3)} ms)`);
  console.log(`PASS  ${name.padEnd(46)} WASM=${w.ms.toFixed(3)}ms  JS=${j.ms.toFixed(3)}ms  speedup=${speedup.toFixed(2)}x`);
  summary.push({ name, wasmMs: +w.ms.toFixed(3), jsMs: +j.ms.toFixed(3), speedup: +speedup.toFixed(2) });
  passed++;
}

const dsvBaseMin = Math.floor(Date.UTC(2025, 0, 1) / 60000);
const dsvTypes = [
  { type: 'Dive', category: 'Operational', account: 'OP' },
  { type: 'Weather', category: 'Weather', account: 'WX' },
  { type: 'Equip', category: 'Breakdown', account: 'BD' },
  { type: 'Wait', category: 'Standby (Operator)', account: 'SB' },
];
const dsvShares = { Operational: 1, Weather: 0.5, Breakdown: 0, 'Standby (Operator)': 1 };
const dsvCatOf = (t) => (dsvTypes.find((x) => x.type === t) || { category: 'Operational' }).category;

const dsvInput = Array.from({ length: 4000 }, (_, i) => ({
  start: dsvBaseMin + i * 240, type: dsvTypes[i % 4].type, platform: `P${i % 6}`, endRef: 1,
}));
const dsvEnd = dsvBaseMin + 4000 * 240;
const dsvDerived = deriveLog(dsvInput, { end: dsvEnd });
assert.deepEqual(deriveLog(dsvInput, { end: dsvEnd }), withJs(() => deriveLog(dsvInput, { end: dsvEnd })), 'deriveLog exact parity');
assert.deepEqual(dayCheck(dsvInput, { end: dsvEnd }), withJs(() => dayCheck(dsvInput, { end: dsvEnd })), 'dayCheck exact parity');
assert.deepEqual(breakdowns(dsvDerived, dsvCatOf), withJs(() => breakdowns(dsvDerived, dsvCatOf)), 'breakdowns exact parity');
assert.deepEqual(charterPeriod(dsvDerived, { onHire: dsvBaseMin + 1440, offHire: dsvEnd - 1440 }), withJs(() => charterPeriod(dsvDerived, { onHire: dsvBaseMin + 1440, offHire: dsvEnd - 1440 })), 'charterPeriod exact parity');
{
  const wCt = charterTable(dsvDerived, { lookup: dsvTypes, rateDay: 110000, shares: dsvShares });
  const jCt = withJs(() => charterTable(dsvDerived, { lookup: dsvTypes, rateDay: 110000, shares: dsvShares }));
  assert.deepEqual({ m: wCt.months, c: wCt.cat, t: wCt.totalMin, u: wCt.usd, um: wCt.usdByMonth, un: wCt.unpaid, cl: wCt.claim, pd: wCt.perDay(wCt.months[0]) },
    { m: jCt.months, c: jCt.cat, t: jCt.totalMin, u: jCt.usd, um: jCt.usdByMonth, un: jCt.unpaid, cl: jCt.claim, pd: jCt.perDay(jCt.months[0]) }, 'charterTable exact parity');
}
{
  const starts = Float64Array.from(dsvDerived, (r) => r.start);
  const ends = Float64Array.from(dsvDerived, (r) => r.end);
  const cids = Uint32Array.from(dsvDerived, (_, i) => i % 4);
  const shares = Float64Array.of(1, 0.5, 0, 1);
  const claimFlags = Uint8Array.of(0, 1, 0, 1);
  checkCase(
    '1. xlg/dsvLog (charterTable 4k rows)',
    () => wasmDsvCharterTable(starts, ends, cids, shares, claimFlags, 4, 110000),
    () => withJs(() => charterTable(dsvDerived, { lookup: dsvTypes, rateDay: 110000, shares: dsvShares })),
    (w, j) => { assert.ok(w); const nm = w[0]; assert.equal(w[1 + nm], j.totalMin); assert.equal(w[2 + nm], j.usd); },
  );
}

const spools = Array.from({ length: 4000 }, (_, i) => ({
  id: `SP-${i + 1}`, sealine: `SL-${i % 8}`, name: `Spool ${i + 1}`,
  from: i % 5 === 0 ? 'PB-01' : `SP-${i}`, to: i % 7 === 0 ? 'PLEM-1' : 'existing',
  up: i % 2 === 0 ? '900# RTJ' : '1500# RTJ', down: i % 3 === 0 ? 'weld' : '900# RF',
  dry: i % 11 === 0 ? null : 12 + (i % 40) * 1.5, fab: 'GN', kind: i % 9 === 0 ? 'removal' : 'new',
}));
const spoolSteps = Array.from({ length: 8000 }, (_, k) => ({
  sealine: `SL-${(k % 4000) % 8}`, code: `ST-${k}`, spool: `SP-${(k % 4000) + 1}`,
  weight: 0.5, prog14: (k % 5) * 25, aFinish: k % 4 === 0 ? 10000 + k : null, fFinish: 20000 + k,
}));
const punchItems = Array.from({ length: 2000 }, (_, i) => ({
  no: `PL-${i + 1}`, status: i % 3 === 0 ? 'CLOSED' : 'OPEN', due: 5000 + (i % 500), related: `SL-${i % 8} spool`,
}));
assert.deepEqual([...spoolStatus(spools.slice(0, 200), spoolSteps.slice(0, 400)).entries()], [...withJs(() => spoolStatus(spools.slice(0, 200), spoolSteps.slice(0, 400))).entries()], 'spoolStatus exact parity');
assert.deepEqual(tieInCounts(spools), withJs(() => tieInCounts(spools)), 'tieInCounts exact parity');
assert.deepEqual(liftCheck(spools, { swl: 120 }), withJs(() => liftCheck(spools, { swl: 120 })), 'liftCheck exact parity');
assert.deepEqual(punchSummary(punchItems, { dueBy: 5200 }), withJs(() => punchSummary(punchItems, { dueBy: 5200 })), 'punchSummary exact parity');
{
  const kinds = Uint8Array.from(spools, (s) => (s.kind === 'removal' ? 1 : 0));
  const sIds = Int32Array.from(spoolSteps, (_, k) => k % 4000);
  const sW = Float64Array.from(spoolSteps, (s) => s.weight);
  const sP = Float64Array.from(spoolSteps, (s) => s.prog14);
  const sA = Float64Array.from(spoolSteps, (s) => (s.aFinish == null ? NaN : s.aFinish));
  const sF = Float64Array.from(spoolSteps, (s) => s.fFinish);
  checkCase(
    '2. xlg/dsvRegisters (spoolStatus 4k×8k)',
    () => wasmDsvSpoolStatus(kinds, sIds, sW, sP, sA, sF, spools.length),
    () => withJs(() => spoolStatus(spools.slice(0, 400), spoolSteps.slice(0, 800))),
    (w, j) => { assert.ok(w && w.length === spools.length * 3); assert.equal(j.size, 400); },
  );
}

const ntpsChainIn = Array.from({ length: 2000 }, (_, i) => ({ id: `N${i + 1}`, stated: i === 0 ? '2025-01-15' : undefined, interval: 30 + (i % 15) }));
const ntpSample = {
  effective: '2025-01-31', months: 12,
  first: Array.from({ length: 120 }, (_, i) => ({ code: i % 2 === 0 ? 'Q' : 'U', qty: 1 + (i % 3), platform: `P${i % 4}`, struck: i % 7 === 0 ? 'INS-1' : undefined })),
  further: Array.from({ length: 120 }, (_, i) => ({ code: i % 2 === 0 ? 'O' : 'T', qty: 1 + (i % 2), platform: `P${i % 4}` })),
  extensions: Array.from({ length: 40 }, (_, i) => ({ id: `CO-${i}`, days: 5 + (i % 10), cd: i % 2 === 0 ? 'CD1' : 'CD2', status: i % 3 === 0 ? 'approved' : 'pending' })),
};
const ttForecasts = Array.from({ length: 500 }, (_, i) => ({ source: `S${i}`, finish: `2026-0${1 + (i % 9)}-${String(10 + (i % 18)).padStart(2, '0')}` }));
assert.deepEqual(ntpChain(ntpsChainIn), withJs(() => ntpChain(ntpsChainIn)), 'ntpChain exact parity');
assert.deepEqual(cdFromNtp(ntpSample), withJs(() => cdFromNtp(ntpSample)), 'cdFromNtp exact parity');
assert.deepEqual(timeToCd({ start: '2025-01-01', required: '2026-06-01', dataDate: '2026-01-15', forecasts: ttForecasts }),
  withJs(() => timeToCd({ start: '2025-01-01', required: '2026-06-01', dataDate: '2026-01-15', forecasts: ttForecasts })), 'timeToCd exact parity');
{
  const eDays = Int32Array.from({ length: 5000 }, (_, i) => 20000 + (i % 500));
  const eMon = Int32Array.from({ length: 5000 }, (_, i) => 1 + (i % 24));
  checkCase(
    '3. xlg/cdRules (edate/chain 5k batch)',
    () => wasmCdEdateBatch(eDays, eMon),
    () => withJs(() => ntpChain(ntpsChainIn)),
    (w, j) => { assert.ok(w && w.length === 5000); assert.equal(j.length, 2000); },
  );
}

const cdContract = {
  basis: 'opt2', dataDate: '2026-03-01',
  phases: [{ id: 'E', months: 14 }],
  sources: [{ id: 'P6', label: 'P6', status: 'approved', dataDate: '2026-03-01' }],
  ntps: Array.from({ length: 200 }, (_, i) => ({
    id: `E#${i + 1}`, phase: 'E', issued: '2025-01-01', stated: '2025-01-15', interval: 14,
    platforms: [{ id: `PL-${i}-1`, items: [{ code: 'Q', qty: 1 }] }, { id: `PL-${i}-2`, items: [{ code: 'O', qty: 1 }] }],
  })),
  lines: [],
  cds: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`E#${i + 1}/CD1`, i % 4 === 0 ? { actual: '2026-02-10' } : {}])),
  forecasts: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`E#${i + 1}/CD2`, { P6: '2026-08-15' }])),
  keyDates: Array.from({ length: 400 }, (_, i) => ({
    id: `KD-${i}`, ntp: `E#${(i % 200) + 1}`, label: `Gate ${i}`, months: 6 + (i % 6),
    actual: i % 5 === 0 ? '2025-10-01' : null, forecast: '2025-11-15',
  })),
};
assert.deepEqual(cdRegister(cdContract), withJs(() => cdRegister(cdContract)), 'cdRegister exact parity');
assert.deepEqual(keyDates(cdContract), withJs(() => keyDates(cdContract)), 'keyDates exact parity');
{
  const n = 2000;
  const z = new Int32Array(n).fill(20000);
  const m = new Int32Array(n).fill(14);
  const s1 = new Int32Array(n).fill(7);
  const s2 = new Int32Array(n).fill(15);
  const none = new Int32Array(n).fill(-2147483648);
  const fc = new Int32Array(n).fill(20500);
  checkCase(
    '4. xlg/cdRegister (cdRegisterBatch 2k NTPs)',
    () => wasmCdRegisterBatch(z, z, m, s1, s2, none, fc, none, fc),
    () => withJs(() => cdRegister(cdContract)),
    (w, j) => { assert.ok(w && w.length === n * 10); assert.equal(j.cds, 400); },
  );
}

const excRows = Array.from({ length: 5000 }, (_, i) => ({ result: ['pass', 'warn', 'fail', 'open'][i % 4] }));
const excPack = {
  dataDate: '2026-04-01', anchors: { NTP: '2025-01-01' },
  submissions: Array.from({ length: 1500 }, (_, i) => ({
    id: `SUB-${i}`, label: `Sub ${i}`, basis: 'NTP', offset: 14 + (i % 400), every: i % 5 === 0 ? 7 : 0,
    submitted: i % 4 === 0 ? '2026-01-01' : undefined, approved: i % 6 === 0 ? '2026-02-01' : undefined,
  })),
  lookAhead: Array.from({ length: 4000 }, (_, i) => ({
    cat: 'abcdefghijk'[i % 11], activity: `Act ${i}`,
    start: `2026-0${3 + (i % 3)}-${String(1 + (i % 27)).padStart(2, '0')}`,
    finish: `2026-0${3 + (i % 3)}-${String(2 + (i % 27)).padStart(2, '0')}`,
    done: i % 4 === 0, early: i % 9 === 0,
  })),
};
assert.deepEqual(checkSummary(excRows), withJs(() => checkSummary(excRows)), 'checkSummary exact parity');
assert.deepEqual(submissionCalendar(excPack), withJs(() => submissionCalendar(excPack)), 'submissionCalendar exact parity');
assert.deepEqual(lookAhead(excPack, 60), withJs(() => lookAhead(excPack, 60)), 'lookAhead exact parity');
{
  const st = Int32Array.from({ length: 4000 }, (_, i) => 20500 + (i % 90));
  const fi = Int32Array.from({ length: 4000 }, (_, i) => 20505 + (i % 90));
  const ca = Uint8Array.from({ length: 4000 }, (_, i) => i % 11);
  const dn = Uint8Array.from({ length: 4000 }, (_, i) => (i % 4 === 0 ? 1 : 0));
  const ea = Uint8Array.from({ length: 4000 }, (_, i) => (i % 9 === 0 ? 1 : 0));
  checkCase(
    '5. xlg/excChecks (lookAhead 4k items)',
    () => wasmExcLookahead(st, fi, ca, dn, ea, 20540, 60),
    () => withJs(() => lookAhead(excPack, 60)),
    (w, j) => { assert.ok(w && w[0] > 0); assert.ok(j.rows.length > 0); },
  );
}

const faPlan = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`A${i}`, 24 + (i % 48)]));
const faRows = Array.from({ length: 4000 }, (_, i) => ({
  dpr: `DPR-${i % 40}`, date: '2026-02-01', from: '00:00', to: '04:00',
  start: dsvBaseMin + i * 240, end: dsvBaseMin + (i + 1) * 240, hours: 4, written: 'Work',
  type: i % 3 === 0 ? 'Weather' : 'Dive', category: i % 3 === 0 ? 'Weather' : 'Operational',
  sure: true, desc: '', sealine: '', loc: '', spool: '', activity: `A${i % 400}`, rework: i % 17 === 0, until: null,
}));
const faDprs = Array.from({ length: 40 }, (_, d) => ({
  id: `DPR-${d}`, confirmed: d % 5 !== 0, date: `2026-02-${String(1 + (d % 28)).padStart(2, '0')}`,
  rows: faRows.slice(d * 100, (d + 1) * 100),
}));
const faOpen = Array.from({ length: 400 }, (_, i) => ({ id: `O${i}`, offPath: i % 3 === 0 }));
assert.deepEqual(actualsFromLog(faRows, faPlan, { cutoff: dsvBaseMin + 3000 * 240 }), withJs(() => actualsFromLog(faRows, faPlan, { cutoff: dsvBaseMin + 3000 * 240 })), 'actualsFromLog exact parity');
assert.deepEqual(forecastRerun({ finish: '2026-03-01 06:00', dprs: faDprs, buffer: { id: 'BUF1', remainingH: 24 }, open: faOpen }),
  withJs(() => forecastRerun({ finish: '2026-03-01 06:00', dprs: faDprs, buffer: { id: 'BUF1', remainingH: 24 }, open: faOpen })), 'forecastRerun exact parity');
assert.deepEqual(inWindow(faDprs, '2026-02-05', '2026-02-20'), withJs(() => inWindow(faDprs, '2026-02-05', '2026-02-20')), 'inWindow exact parity');
{
  const aIds = Int32Array.from(faRows, (_, i) => i % 400);
  const rS = Float64Array.from(faRows, (r) => r.start);
  const rE = Float64Array.from(faRows, (r) => r.end);
  const rO = Uint8Array.from(faRows, (r) => (r.category === 'Operational' ? 1 : 0));
  const pH = Float64Array.from({ length: 400 }, (_, i) => 24 + (i % 48));
  checkCase(
    '6. xlg/fieldActuals (actualsFromLog 4k rows)',
    () => wasmFieldActualsFromLog(aIds, rS, rE, rO, pH, dsvBaseMin + 3000 * 240),
    () => withJs(() => actualsFromLog(faRows, faPlan, { cutoff: dsvBaseMin + 3000 * 240 })),
    (w, j) => { assert.ok(w && w.length === 400 * 5); assert.equal(w[2], j.A0.progress); },
  );
}

const hookupPlat = {
  id: 'WHP-A',
  items: Array.from({ length: 800 }, (_, i) => ({
    no: i + 1, bar: `B${i % 12}`,
    steps: {
      F: { target: 100 + (i % 25), done: i % 2 === 0 ? 100 : null },
      W: { target: 102 + (i % 25), done: i % 3 === 0 ? 102 : null },
      V: { target: 104 + (i % 25), done: i % 4 === 0 ? 104 : null },
      N: { target: 106 + (i % 25), done: null },
      P: { target: 108 + (i % 25), done: null },
      O: { target: 110 + (i % 25), done: null },
    },
  })),
  coats: [],
  links: [],
};
assert.deepEqual(hookupCounts(hookupPlat), withJs(() => hookupCounts(hookupPlat)), 'hookupCounts exact parity');
assert.deepEqual(hookupDelays(hookupPlat, 112), withJs(() => hookupDelays(hookupPlat, 112)), 'hookupDelays exact parity');
assert.deepEqual(hookupStepPlan(hookupPlat, 112, 10), withJs(() => hookupStepPlan(hookupPlat, 112, 10)), 'hookupStepPlan exact parity');
assert.deepEqual(hookupRollup(hookupPlat, { paintBar: 'PAINT', summary: 'ALL' }), withJs(() => hookupRollup(hookupPlat, { paintBar: 'PAINT', summary: 'ALL' })), 'hookupRollup exact parity');
{
  const barIds = Uint32Array.from({ length: 4800 }, (_, i) => i % 13);
  const doneFlags = Uint8Array.from({ length: 4800 }, (_, i) => (i % 3 === 0 ? 1 : 0));
  checkCase(
    '7. xlg/hlvHookup (rollup 4.8k steps)',
    () => wasmHlvHookupRollup(barIds, doneFlags, 13),
    () => withJs(() => hookupRollup(hookupPlat, { paintBar: 'PAINT', summary: 'ALL' })),
    (w, j) => { assert.ok(w && w[1] === 4800); assert.equal(j.summary.total, 4800); },
  );
}

const gatePlans = Array.from({ length: 2000 }, (_, i) => ({
  id: `PP-${i}`, route: `R-${i}`, status: i % 10 === 0 ? 'Cancelled' : '',
  steps: [{ who: 'Ops', date: '2026-02-01' }, { who: 'MWS', date: i % 3 === 0 ? '2026-02-02' : null }],
  transit: `2026-02-${String(1 + (i % 27)).padStart(2, '0')} 06:00`,
}));
const gateCerts = Array.from({ length: 200 }, (_, i) => ({ id: `COA-${i}`, type: 'MWS CoA', platform: `P${i}`, date: '2026-01-10', scan: i % 2 === 0 }));
const gateRfis = Array.from({ length: 200 }, (_, i) => ({ platform: `P${i}`, date: '2026-01-15' }));
const gateInstalls = Array.from({ length: 250 }, (_, i) => ({ platform: `P${i}`, date: i % 2 === 0 ? '2026-02-01' : null, planned: i % 2 === 0 ? null : '2026-03-01', coa: `COA-${i}` }));
assert.deepEqual(passagePlans(gatePlans, { leadMin: 720 }), withJs(() => passagePlans(gatePlans, { leadMin: 720 })), 'passagePlans exact parity');
assert.deepEqual(mwsChain({ certs: gateCerts, rfis: gateRfis, installs: gateInstalls }), withJs(() => mwsChain({ certs: gateCerts, rfis: gateRfis, installs: gateInstalls })), 'mwsChain exact parity');
assert.deepEqual(handover({ platform: 'P1', effective: '2026-02-01', siteMemo: '2026-02-04', qcMemo: null, punch: ['Item 1'] }),
  withJs(() => handover({ platform: 'P1', effective: '2026-02-01', siteMemo: '2026-02-04', qcMemo: null, punch: ['Item 1'] })), 'handover exact parity');
{
  const sc = Uint32Array.from({ length: 2000 }, () => 2);
  const dc = Uint32Array.from({ length: 2000 }, (_, i) => (i % 3 === 0 ? 2 : 1));
  const cf = Uint8Array.from({ length: 2000 }, (_, i) => (i % 10 === 0 ? 1 : 0));
  const tm = Float64Array.from({ length: 2000 }, (_, i) => dsvBaseMin + i * 1440);
  checkCase(
    '8. xlg/fieldGates (passagePlans 2k plans)',
    () => wasmFieldPassagePlans(sc, dc, cf, tm, 720),
    () => withJs(() => passagePlans(gatePlans, { leadMin: 720 })),
    (w, j) => { assert.ok(w); assert.equal(w[0], j.routes); assert.equal(w[1], j.approved); assert.equal(w[2], j.cancelled); assert.equal(w[3], j.pending); },
  );
}

const monSpreadIn = Array.from({ length: 1000 }, (_, i) => ({
  key: `CD-${i}`,
  forecasts: [
    { finish: `2026-0${1 + (i % 6)}-${String(10 + (i % 15)).padStart(2, '0')}` },
    { finish: `2026-0${2 + (i % 6)}-${String(12 + (i % 15)).padStart(2, '0')}` },
  ],
}));
const dpActs = Array.from({ length: 6000 }, (_, i) => ({
  id: `DP-${i}`, name: `Act ${i}`, finish: 1000 + i * 2 + (i % 3), tf: i % 5, drag: 1,
  preds: i === 0 ? [] : i === 1 ? ['DP-0'] : [`DP-${i - 1}`, `DP-${i - 2}`],
}));
const seasonalRows = Array.from({ length: 1000 }, (_, i) => ({
  key: `S-${i}`, required: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 27)).padStart(2, '0')}`,
}));
assert.deepEqual(sourceSpread(monSpreadIn), withJs(() => sourceSpread(monSpreadIn)), 'sourceSpread exact parity');
assert.deepEqual(drivingPath(dpActs, 'DP-5999'), withJs(() => drivingPath(dpActs, 'DP-5999')), 'drivingPath exact parity');
assert.deepEqual(cdInterfaces({ interfaces: { seasonal: { from: '11-01', to: '02-28' } } }, { driver: 'P6', rows: seasonalRows }),
  withJs(() => cdInterfaces({ interfaces: { seasonal: { from: '11-01', to: '02-28' } } }, { driver: 'P6', rows: seasonalRows })), 'interfaces exact parity');
{
  const fins = Float64Array.from(dpActs, (a) => a.finish);
  const offs = new Uint32Array(dpActs.length + 1);
  const tgts = [];
  for (let i = 0; i < dpActs.length; i++) {
    offs[i] = tgts.length;
    if (i === 1) tgts.push(0);
    else if (i >= 2) tgts.push(i - 1, i - 2);
  }
  offs[dpActs.length] = tgts.length;
  const tgtsU32 = Uint32Array.from(tgts);
  checkCase(
    '9. xlg/cdMonitor (drivingPath 6k DAG)',
    () => wasmCdDrivingPath(fins, offs, tgtsU32, 5999),
    () => withJs(() => drivingPath(dpActs, 'DP-5999')),
    (w, j) => { assert.ok(w && w.length === j.length); assert.equal(`DP-${w[w.length - 1]}`, j[j.length - 1].id); },
  );
}

{
  const rArgs = { km: 14.5, jointM: 12.2, rate: { value: 6, basis: 'production h' }, u: 0.72, cross: { value: 104, basis: 'calendar day' }, p10: 80, p90: 130, held: { value: 90, days: 12 } };
  assert.deepEqual(rateToDuration(rArgs), withJs(() => rateToDuration(rArgs)), 'rateToDuration exact parity');
  assert.deepEqual(spiderFeed({ joints: 1189, dayRate: 104 }), withJs(() => spiderFeed({ joints: 1189, dayRate: 104 })), 'spiderFeed exact parity');
  assert.deepEqual(airlFeed({ joints: 1189, dayRate: 104, factor: 1.5, firstN: 3, u: 0.72 }), withJs(() => airlFeed({ joints: 1189, dayRate: 104, factor: 1.5, firstN: 3, u: 0.72 })), 'airlFeed exact parity');
  assert.deepEqual(riskFeed({ joints: 1189, p10: 80, p50: 104, p90: 130, rho: 0.5, activities: ['A1', 'A2'], weather: { on: true, u: 0.72, uFree: 0.85 } }),
    withJs(() => riskFeed({ joints: 1189, p10: 80, p50: 104, p90: 130, rho: 0.5, activities: ['A1', 'A2'], weather: { on: true, u: 0.72, uFree: 0.85 } })), 'riskFeed exact parity');
  const kms = Float64Array.from({ length: 2000 }, (_, i) => 10 + (i % 10));
  const jms = new Float64Array(2000).fill(12.2);
  const rvs = new Float64Array(2000).fill(6);
  const rbc = new Uint8Array(2000).fill(0);
  const us = new Float64Array(2000).fill(0.72);
  const cvs = new Float64Array(2000).fill(104);
  const cbc = new Uint8Array(2000).fill(2);
  const p10s = new Float64Array(2000).fill(80);
  const p90s = new Float64Array(2000).fill(130);
  const hds = new Float64Array(2000).fill(12);
  checkCase(
    '10. xlg/rateFeeds (rateToDuration 2k batch)',
    () => {
      const w = wasmRateToDurationBatch(kms, jms, rvs, rbc, us, cvs, cbc, p10s, p90s, hds);
      let s = 0;
      for (let i = 0; i < 2000; i++) s += w[i * 10 + 3];
      return s;
    },
    () => withJs(() => {
      let s = 0;
      for (let i = 0; i < 2000; i++) {
        s += rateToDuration({ km: 10 + (i % 10), jointM: 12.2, rate: { value: 6, basis: 'production h' }, u: 0.72, cross: { value: 104, basis: 'calendar day' }, p10: 80, p90: 130, held: { value: 90, days: 12 } }).days;
      }
      return s;
    }),
    (w, j) => { assert.ok(Math.abs(w - j) <= 1e-9); },
  );
}

const benchPairs = Array.from({ length: 3000 }, (_, i) => ({
  a: { name: `A${i}`, activity: 'Lay', value: 8 + (i % 10), basis: i % 2 === 0 ? 'production h' : 'calendar day' },
  b: { name: `B${i}`, activity: 'Lay', value: 10 + (i % 12), basis: 'calendar day' },
}));
const benchFactors = [{ from: 'production h', to: 'calendar day', activity: 'Lay', factor: 1.25, status: 'verified' }];
const tenderIn = {
  jointM: 12.2, perProdH: 5.5, learn: 1.4, firstN: 3, startEndD: 2, dayRateK: 120, p50: 85,
  lineAverages: [72, 85, 96],
  lines: Array.from({ length: 3000 }, (_, i) => ({ id: `L-${i}`, km: 4 + (i % 25) * 0.5, month: i % 2 === 0 ? 'May' : 'Jun' })),
};
const tenderMonths = { May: 15.5, Jun: 16.2 };
assert.deepEqual(rateBenchmark(benchPairs, benchFactors), withJs(() => rateBenchmark(benchPairs, benchFactors)), 'rateBenchmark exact parity');
assert.deepEqual(tenderEstimate(tenderIn, tenderMonths), withJs(() => tenderEstimate(tenderIn, tenderMonths)), 'tenderEstimate exact parity');
{
  const aV = Float64Array.from(benchPairs, (p) => p.a.value);
  const bV = Float64Array.from(benchPairs, (p) => p.b.value);
  const sb = Uint8Array.from(benchPairs, (p) => (p.a.basis === p.b.basis ? 1 : 0));
  const fv = Float64Array.from(benchPairs, (p) => (p.a.basis === p.b.basis ? NaN : 1.25));
  const kms = Float64Array.from(tenderIn.lines, (l) => l.km);
  const phd = Float64Array.from(tenderIn.lines, (l) => tenderMonths[l.month]);
  const avgs = Float64Array.from(tenderIn.lineAverages);
  checkCase(
    '11. xlg/rateBench (benchmark+tender 3k lines)',
    () => ({ bm: wasmRateBenchmark(aV, bV, sb, fv), te: wasmRateTenderEstimate(12.2, 5.5, 1.4, 3, 2, 120, 85, avgs, kms, phd) }),
    () => withJs(() => ({ bm: rateBenchmark(benchPairs, benchFactors), te: tenderEstimate(tenderIn, tenderMonths) })),
    (w, j) => { assert.equal(w.te[0], j.te.joints); assert.equal(w.te[1], j.te.totalD); assert.equal(w.te[2], j.te.usdK); },
  );
}

const gResList = Array.from({ length: 20 }, (_, r) => ({ id: `R${r}`, name: `Crew ${r}`, type: `Dept-${r % 4}`, rate: 80 + r * 5, cap: 8 }));
const gActs = Array.from({ length: 2000 }, (_, i) => ({ id: `G${i}`, dur: 3 + (i % 12), cal: 'C1', req: { [`R${i % 20}`]: 1 + (i % 3), [`R${(i + 5) % 20}`]: 1 } }));
const gS = {}, gF = {};
for (let i = 0; i < gActs.length; i++) { const s = (i * 7) % 300; gS[gActs[i].id] = s; gF[gActs[i].id] = s + gActs[i].dur; }
const gUsage = Object.fromEntries(gResList.map((r) => [r.id, Array.from({ length: 365 }, (_, d) => (d % 7 < 5 ? 2 + (d % 6) : 0))]));
const gSeries = Array.from({ length: 3650 }, (_, d) => (d % 7 < 5 ? 4 + (d % 8) : 0));
const gProj = { defaultCal: 'C1', dataDate: 120, calendars: { C1: { hoursPerDay: 8 } }, resources: gResList, activities: gActs };
assert.deepEqual(ganttDepartments(gProj, gS, gF), withJs(() => ganttDepartments(gProj, gS, gF)), 'ganttDepartments exact parity');
assert.deepEqual(ganttBucketize(gSeries, 10, 'month', Date.UTC(2025, 0, 1), 'hours'), withJs(() => ganttBucketize(gSeries, 10, 'month', Date.UTC(2025, 0, 1), 'hours')), 'ganttBucketize exact parity');
assert.deepEqual(ganttEvaPanel(gProj, { S: gS, F: gF, makespan: 320 }, { bacOf: (a) => a.dur * 500, pctOf: (a) => (a.dur % 10) * 10 }),
  withJs(() => ganttEvaPanel(gProj, { S: gS, F: gF, makespan: 320 }, { bacOf: (a) => a.dur * 500, pctOf: (a) => (a.dur % 10) * 10 })), 'ganttEvaPanel exact parity');
assert.deepEqual(ganttWorkloadPanel(gProj, gUsage, 365, null, 'hours', true), withJs(() => ganttWorkloadPanel(gProj, gUsage, 365, null, 'hours', true)), 'ganttWorkloadPanel exact parity');
{
  const aS = Float64Array.from(gActs, (a) => gS[a.id]);
  const aF = Float64Array.from(gActs, (a) => gF[a.id]);
  const aBac = Float64Array.from(gActs, (a) => a.dur * 500);
  const aPct = Float64Array.from(gActs, (a) => (a.dur % 10) * 10);
  checkCase(
    '12. gantt/resource (evaPanel 2k acts × 320d)',
    () => wasmGanttEvaPanel(aS, aF, aBac, aPct, 120, 320),
    () => withJs(() => ganttEvaPanel(gProj, { S: gS, F: gF, makespan: 320 }, { bacOf: (a) => a.dur * 500, pctOf: (a) => (a.dur % 10) * 10 })),
    (w, j) => { assert.ok(w && w.length === 324); assert.equal(w[323], j.spi); },
  );
}

const f212Rows = await runSlvSuite('analysis-w12', { warmup: 1, runs: 3 });
assert.equal(f212Rows.length, 12, 'F212 analysis-w12 must have 12 cases');
for (const r of f212Rows) {
  assert.equal(r.parityOk, true, `F212 ${r.id} parity failed: ${r.parityLabel}`);
  console.log(`PASS  F212 ${r.id.padEnd(22)} ${r.parityLabel.padEnd(18)} WASM=${r.digest.wasmMs}ms  JS=${r.digest.jsMs}ms`);
}
passed++;

console.log(`\nALL ${passed}/${passed} Wave 12 parity + speed checks PASSED.`);
console.log(JSON.stringify(summary));
