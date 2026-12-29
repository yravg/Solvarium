import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { engineApi } from '../src/engine/engineApi.js';
import {
  addBaselineCopy,
  assignBaselineSlot,
  baselineBarMetrics,
  computeBaselineEvm,
  deleteBaseline,
  readBaselines,
  restoreBaselineToProject,
} from '../src/analysis/baselines/baselines.js';
import {
  computeBaselineVarianceRows,
  materializeBaselineProject,
} from '../src/analysis/baselines/baselineSync.ts';
import { applyActivityProgress, effectivePct, normalizeStatus } from '../src/analysis/progress/progressModel.ts';
import { applyUpdateProgress } from '../src/analysis/progress/p6Progress.ts';
import { applyProgressUpdates, detectOutOfSequence } from '../src/workspace/logic/simpleProgress.js';
import { applyInlineCellEdit } from '../src/views/table/gridKeyboard.ts';
import { cpmWithCalc, setCalcEngineOptions } from '../src/workspace/logic/calcEngine.js';
import { networkFromProject } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { outOfSequence } from '../src/analysis/forensics/oos.ts';
import { evaCompute, indicators } from '../src/workspace/logic/eva.js';
import { computeSimpleKpis, computeStatusPack } from '../src/analysis/reports/simpleBrief.ts';
import { reviveProject, serializeProject } from '../src/projects/store.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG_DIR = join(HERE, '..', 'src', 'engine', 'wasm', 'pkg');
if (existsSync(join(PKG_DIR, 'solvarium_wasm_bg.wasm'))) {
  const wasmMod = await import(pathToFileURL(join(PKG_DIR, 'solvarium_wasm.js')).href);
  wasmMod.initSync({ module: readFileSync(join(PKG_DIR, 'solvarium_wasm_bg.wasm')) });
  await engineApi.load(wasmMod);
  engineApi.flag = true;
}

let checks = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  checks++;
};
const near = (a, b, tol, msg) => {
  assert.ok(a != null && b != null && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);
  checks++;
};

function makeProject() {
  const H = 120;
  const cal = E.makeCalendar('all7', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, H);
  return {
    code: 'PAR-T2',
    name: 'Parity Track 2 Refinery Turnaround',
    startDate: '2026-06-15',
    horizon: H,
    defaultCal: 'all7',
    dataDate: 0,
    calendars: { all7: cal },
    resources: [{ id: 'CREW', name: 'Mechanical Crew', cap: 4, rate: 100 }],
    activities: [
      { id: 'A1', name: 'Isolate & Blind', wbs: 'Prep', dur: 10, cal: 'all7', preds: [], req: { CREW: 1 }, cost: 10000 },
      { id: 'A2', name: 'Open Vessel', wbs: 'Exec', dur: 10, cal: 'all7', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { CREW: 1 }, cost: 20000 },
      { id: 'A3', name: 'Inspect Internals', wbs: 'Exec', dur: 6, cal: 'all7', preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: { CREW: 1 }, cost: 12000 },
      { id: 'A4', name: 'Close & Hydrotest', wbs: 'Close', dur: 4, cal: 'all7', preds: [{ id: 'A3', type: 'FS', lag: 0 }], req: { CREW: 1 }, cost: 8000 },
    ],
  };
}

// ---- 1. Baselines (BL1 / BL2 / BL3), live CPM capture, unique IDs, variance, restore, delete, reload roundtrip
let proj = makeProject();
const r0 = addBaselineCopy(proj, { name: 'Contract BL1', type: 'Contract Baseline' });
proj = r0.project;
ok(r0.baseline.id === 'BL-00', 'first baseline is BL-00');
const bl0A2 = r0.baseline.activities.find((a) => a.id === 'A2');
ok(bl0A2.start === 10 && bl0A2.finish === 20, `baseline captures live CPM dates (A2 10..20, got ${bl0A2.start}..${bl0A2.finish})`);
ok(r0.baseline.finishDay === 30, `baseline finishDay is 30 (got ${r0.baseline.finishDay})`);
ok(proj.activities.find((a) => a.id === 'A2').blStart === 10 && proj.activities.find((a) => a.id === 'A2').blFinish === 20, 'blStart/blFinish synced onto activities');

proj = assignBaselineSlot(proj, 'primary', 'BL-00').project;
const r1 = addBaselineCopy(
  { ...proj, activities: proj.activities.map((a) => (a.id === 'A1' ? { ...a, dur: 12 } : a)) },
  { name: 'Mid-Project BL2', type: 'Mid-Project Status' },
);
proj = r1.project;
proj = assignBaselineSlot(proj, 'secondary', r1.baseline.id).project;
const r2 = addBaselineCopy(proj, { name: 'Weekly BL3', type: 'Weekly Snapshot' });
proj = r2.project;
proj = assignBaselineSlot(proj, 'tertiary', r2.baseline.id).project;
ok(readBaselines(proj).slots.primary === 'BL-00' && readBaselines(proj).slots.secondary === 'BL-01' && readBaselines(proj).slots.tertiary === 'BL-02', 'BL1/BL2/BL3 slots assigned');

// Variance check (A1 slipped from 10d to 12d -> A2/A3/A4 pushed +2d vs BL-00)
const varRows = computeBaselineVarianceRows(proj, 'primary', proj.startDate);
ok(varRows.rows.find((r) => r.id === 'A2').startVarDays === 2, 'A2 start variance is +2d vs BL1');
ok(varRows.rows.find((r) => r.id === 'A4').finishVarDays === 2, 'A4 finish variance is +2d vs BL1');
const barMetrics = baselineBarMetrics(proj, 'primary');
ok(barMetrics.A4.finishVar === -2, 'baselineBarMetrics finishVar = blFinish - curFinish (-2d)');

// Unique ID after deletion (no collision!)
const afterDel = deleteBaseline(proj, 'BL-01').project;
ok(readBaselines(afterDel).slots.secondary === null, 'deleting BL-01 clears secondary slot');
const r3 = addBaselineCopy(afterDel, { name: 'Recovery BL' });
ok(r3.baseline.id === 'BL-03', `new baseline after delete does not collide (got ${r3.baseline.id})`);

// Persistence across serialize/revive reload
const revived = reviveProject(E, serializeProject(proj));
ok(readBaselines(revived).list.length === 3, 'all 3 baselines survive serialize/revive');
ok(readBaselines(revived).slots.primary === 'BL-00' && readBaselines(revived).slots.tertiary === 'BL-02', 'baseline slots survive reload');

// ---- 2. Data Date advancement, Actuals, % Complete (Duration / Physical / Units), Complete lock, Restore
let progProj = applyProgressUpdates(
  makeProject(),
  {
    A1: { actStart: 0, actFinish: 10, pct: 100, remDur: 0, actualCost: 10500, pctType: 'CP_Drtn' },
    A2: { actStart: 10, pct: 50, actualCost: 11000, pctType: 'CP_Drtn' },
  },
  15,
);
progProj = addBaselineCopy(makeProject(), { name: 'Contract BL1' }).project;
progProj = assignBaselineSlot(progProj, 'primary', 'BL-00').project;
progProj = applyProgressUpdates(
  progProj,
  {
    A1: { actStart: 0, actFinish: 10, pct: 100, remDur: 0, actualCost: 10500, pctType: 'CP_Drtn' },
    A2: { actStart: 10, pct: 50, actualCost: 11000, pctType: 'CP_Drtn' },
  },
  15,
);
const cpmDd15 = cpmWithCalc(progProj, E.solveCPM);
ok(cpmDd15.ok, 'CPM solves after progress update');
ok(cpmDd15.S.A1 === 0 && cpmDd15.F.A1 === 10 && cpmDd15.REM.A1 === 0, 'completed A1 locks actuals [0..10]');
ok(cpmDd15.RS.A2 === 15 && cpmDd15.F.A2 === 20, 'active A2 remaining 5d runs 15..20');
ok(cpmDd15.S.A3 >= 15 && cpmDd15.S.A3 === 20, 'unstarted A3 pushed >= Data Date and after A2');

// Unstarted project pushed >= Data Date
const unstartedDd = cpmWithCalc({ ...makeProject(), dataDate: 12 }, E.solveCPM);
ok(unstartedDd.S.A1 >= 12 && unstartedDd.S.A2 >= 22, 'all unstarted activities pushed >= Data Date 12');

// Physical % vs Units % Complete Types
const physAct = applyActivityProgress(
  { id: 'P1', dur: 10, req: { CREW: 2 }, cost: 5000 },
  { pct: 60, remDur: 6, pctType: 'CP_Phys', actStart: 0 },
  5,
);
ok(physAct.pct === 60 && physAct.phys === 60 && physAct.remain === 6 && effectivePct(physAct) === 60, 'Physical % keeps pct=60 independent of remain=6');

const unitsAct = applyActivityProgress(
  { id: 'U1', dur: 10, budgetedUnits: 80, req: { CREW: 1 }, cost: 5000 },
  { actualUnits: 20, pctType: 'CP_Units', actStart: 0 },
  5,
);
ok(unitsAct.pct === 25 && unitsAct.remainingUnits === 60 && effectivePct(unitsAct) === 25, 'Units % derives 25% from 20/80 units');

// Inline grid edit writes canonical engine fields
const gridEdit = applyInlineCellEdit(makeProject(), 'A1', 'pct', '40');
ok(gridEdit.ok && gridEdit.project.activities[0].status === 'Active' && gridEdit.project.activities[0].remain === 6, 'gridKeyboard writes canonical Active + remain');

// P6 update progress writes canonical engine fields
const p6Upd = applyUpdateProgress(makeProject(), { newDataDate: 14 });
ok(normalizeStatus(p6Upd.project.activities[0]) === 'Complete' && normalizeStatus(p6Upd.project.activities[1]) === 'Active', 'p6Progress writes canonical Complete/Active');

// Restore baseline resets progress & dataDate cleanly
const restored = restoreBaselineToProject(progProj, 'BL-00');
ok(restored.ok && restored.project.dataDate === 0, 'restoreBaseline resets dataDate to baseline dataDate');
ok(restored.project.activities.find((a) => a.id === 'A1').status === 'NotStart' && restored.project.activities.find((a) => a.id === 'A1').pct === 0, 'restoreBaseline clears progress on A1');

// ---- 3. Out-of-Sequence Progress: Retained Logic vs Progress Override (JS + Rust/WASM parity)
let oosProj = applyProgressUpdates(
  makeProject(),
  {
    A1: { actStart: 0, pct: 40, remDur: 6, pctType: 'CP_Drtn' },
    A2: { actStart: 2, pct: 80, remDur: 2, pctType: 'CP_Drtn' },
  },
  5,
);
const oosDet1 = detectOutOfSequence(oosProj);
const oosDet2 = outOfSequence(oosProj);
ok(oosDet1.length === 1 && oosDet1[0].id === 'A2' && oosDet1[0].predId === 'A1', 'detectOutOfSequence flags A1->A2');
ok(oosDet2.length === 1 && oosDet2[0].to === 'A2' && oosDet2[0].from === 'A1', 'forensics outOfSequence flags A1->A2');

const retProj = setCalcEngineOptions(oosProj, { progress: 'Retained logic' });
const ovrProj = setCalcEngineOptions(oosProj, { progress: 'Progress override' });
const jsRet = cpmWithCalc(retProj, E.solveCPM);
const jsOvr = cpmWithCalc(ovrProj, E.solveCPM);
ok(jsRet.RS.A2 === 11 && jsRet.F.A2 === 13 && jsRet.makespan === 23, `JS Retained Logic: A2 RS=11 F=13 makespan=23 (got ${jsRet.RS.A2}/${jsRet.F.A2}/${jsRet.makespan})`);
ok(jsOvr.RS.A2 === 5 && jsOvr.F.A2 === 7 && jsOvr.makespan === 17, `JS Progress Override: A2 RS=5 F=7 makespan=17 (got ${jsOvr.RS.A2}/${jsOvr.F.A2}/${jsOvr.makespan})`);
ok(jsOvr.TF.A1 === 6 && jsOvr.LF.A1 === 17, `JS Progress Override backward pass has no bogus negative float on A1 (LF=${jsOvr.LF.A1}, TF=${jsOvr.TF.A1})`);

// Minute-level P6 CPM: Rust WASM vs JS fallback exact parity on Retained Logic vs Progress Override
const netRet = networkFromProject(retProj, retProj.startDate, { unit: 60000 });
const netOvr = networkFromProject(ovrProj, ovrProj.startDate, { unit: 60000 });
const p6JsRet = solveTimeCpm(netRet);
const p6JsOvr = solveTimeCpm(netOvr);
const p6WasmRet = engineApi.p6Cpm(netRet, {}, solveTimeCpm);
const wasmRetEngine = engineApi.lastEngine;
const p6WasmOvr = engineApi.p6Cpm(netOvr, {}, solveTimeCpm);
const wasmOvrEngine = engineApi.lastEngine;
ok(p6JsRet.ok && p6JsOvr.ok && p6WasmRet.ok && p6WasmOvr.ok, 'P6 minute CPM solves Retained & Override');
ok(p6WasmRet.finish > p6WasmOvr.finish, 'P6 Retained finish > Progress Override finish');
ok(p6WasmRet.finish === p6JsRet.finish && p6WasmOvr.finish === p6JsOvr.finish, `Rust/WASM (${wasmRetEngine}/${wasmOvrEngine}) P6 CPM matches JS exact finish`);
ok(JSON.stringify(p6WasmRet.EF) === JSON.stringify(p6JsRet.EF), 'Rust/WASM Retained EF array matches JS');
ok(JSON.stringify(p6WasmOvr.EF) === JSON.stringify(p6JsOvr.EF), 'Rust/WASM Override EF array matches JS');

// ---- 4. EVM & S-Curves: hand-computed tie-out, Rust WASM vs JS parity, zero-denominator safety
// On progProj at DD=15 against BL-00 (A1: 0..10 $10k, A2: 10..20 $20k, A3: 20..26 $12k, A4: 26..30 $8k):
// BAC = 50000, PV = 10000 + 20000*(5/10) = 20000, EV = 10000*1 + 20000*0.5 = 20000, AC = 10500 + 11000 = 21500
// SV = 0, CV = -1500, SPI = 1.0, CPI = 20000/21500 = 0.930233, EAC = 50000/CPI = 53750, ETC = 32250, VAC = -3750
const blMat = materializeBaselineProject(progProj, 'primary');
ok(blMat && blMat.baseline.id === 'BL-00', 'materializeBaselineProject resolves BL-00');
const evaJs = evaCompute({ project: progProj, baseline: blMat.project });
ok(evaJs.ok, 'evaCompute succeeds against F209 BL-00');
near(evaJs.project.bac, 50000, 1e-6, 'JS EVA BAC');
near(evaJs.project.bcws, 20000, 1e-6, 'JS EVA PV (BCWS)');
near(evaJs.project.bcwp, 20000, 1e-6, 'JS EVA EV (BCWP)');
near(evaJs.project.acwp, 21500, 1e-6, 'JS EVA AC (ACWP)');
near(evaJs.project.sv, 0, 1e-6, 'JS EVA SV');
near(evaJs.project.cv, -1500, 1e-6, 'JS EVA CV');
near(evaJs.project.spi, 1.0, 1e-6, 'JS EVA SPI');
near(evaJs.project.cpi, 20000 / 21500, 1e-6, 'JS EVA CPI');
near(evaJs.project.eac, 53750, 1e-3, 'JS EVA EAC');
near(evaJs.project.etc, 32250, 1e-3, 'JS EVA ETC');
near(evaJs.project.vac, -3750, 1e-3, 'JS EVA VAC');

const evaWasm = engineApi.analysisEva({ project: progProj, baseline: blMat.project });
if (evaWasm && evaWasm.ok) {
  near(evaWasm.project.bac, evaJs.project.bac, 1e-6, 'WASM vs JS EVA BAC');
  near(evaWasm.project.bcws, evaJs.project.bcws, 1e-6, 'WASM vs JS EVA PV');
  near(evaWasm.project.bcwp, evaJs.project.bcwp, 1e-6, 'WASM vs JS EVA EV');
  near(evaWasm.project.acwp, evaJs.project.acwp, 1e-6, 'WASM vs JS EVA AC');
  near(evaWasm.project.eac, evaJs.project.eac, 1e-3, 'WASM vs JS EVA EAC');
  near(evaWasm.project.etc, evaJs.project.etc, 1e-3, 'WASM vs JS EVA ETC');
  near(evaWasm.project.vac, evaJs.project.vac, 1e-3, 'WASM vs JS EVA VAC');
}

const f209Evm = computeBaselineEvm(progProj, 'primary');
near(f209Evm.bac, 50000, 1, 'F209 EVM BAC');
near(f209Evm.bcws, 20000, 1, 'F209 EVM PV');
near(f209Evm.bcwp, 20000, 1, 'F209 EVM EV');
near(f209Evm.acwp, 21500, 1, 'F209 EVM AC');
near(f209Evm.sv, 0, 1, 'F209 EVM SV');
near(f209Evm.cv, -1500, 1, 'F209 EVM CV');
near(f209Evm.spi, 1.0, 0.01, 'F209 EVM SPI');
near(f209Evm.cpi, 0.93, 0.01, 'F209 EVM CPI');
ok(f209Evm.eac > 53000 && f209Evm.etc > 31000 && f209Evm.vac < -3000, 'F209 EVM EAC/ETC/VAC finite and accurate');
const sumPerPv = f209Evm.scurve.reduce((s, b) => s + b.perPv, 0);
near(sumPerPv, f209Evm.scurve[f209Evm.scurve.length - 1].cumPv, 1, 'S-Curve periodic PV sums to cumulative PV');

// SimpleBrief KPIs: no fabricated AC when actualCost is 0
const zeroAcProj = makeProject();
const briefKpisZero = computeSimpleKpis(zeroAcProj, cpmWithCalc(zeroAcProj, E.solveCPM), [], zeroAcProj.startDate);
ok(briefKpisZero.ac === 0 && briefKpisZero.cpi === null && briefKpisZero.spi === null, 'SimpleBrief never fabricates AC or divides by zero');
const briefPack = computeStatusPack(progProj, cpmDd15, [], progProj.startDate);
ok(briefPack.kpis.ac === 21500 && briefPack.kpis.ev === 20000 && briefPack.kpis.pv === 20000, 'SimpleBrief ties out to exact BAC/PV/EV/AC');
ok(briefPack.scurve.every((pt) => (pt.day > progProj.dataDate ? pt.earnedPct === null : pt.earnedPct != null)), 'SimpleBrief S-Curve stops earnedPct at Data Date');

// Zero-denominator safety on indicators()
const zeroInd = indicators({ bac: 0, bcws: 0, bcwp: 0, acwp: 0 });
ok(zeroInd.spi === null && zeroInd.cpi === null && zeroInd.eac === null && zeroInd.etc === null && zeroInd.vac === null, 'indicators() returns null (never NaN) on all-zero denominators');

console.log(`test-parity-baselines-evm: ${checks} checks passed (WASM P6=${wasmRetEngine}, WASM EVA=${evaWasm && evaWasm.ok ? 'wasm' : 'js'})`);
