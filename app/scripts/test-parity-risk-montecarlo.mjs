import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-risk-mc-'));
const bundlePath = path.join(tmpDir, 'bundle.mjs');

const entry = `
export { solveCPM, makeCalendar } from ${JSON.stringify(path.join(APP, 'src/engine/engine.js'))};
export { simulate } from ${JSON.stringify(path.join(APP, 'src/analysis/risk/mc.js'))};
export { percentiles, ssiTornado, crucialityTornado, costTornado, confidenceResults, confidenceMd } from ${JSON.stringify(path.join(APP, 'src/analysis/risk/sensitivity.ts'))};
export { registerToCsv, registerFromCsv, registerToXlsx, registerFromXlsx, validateRisk, score } from ${JSON.stringify(path.join(APP, 'src/analysis/risk/register.ts'))};
export { impactBand } from ${JSON.stringify(path.join(APP, 'src/analysis/risk/bands.ts'))};
export { scheduleContingency, driverTornado, activityCriticalityRows, applyContingencyBuffer, applyMitigationToRegister, CONTINGENCY_ACT_ID } from ${JSON.stringify(path.join(APP, 'src/analysis/risk/contingency.ts'))};
export { localInputsKey, loadLocalInputs, saveLocalInputs, loadLocalRegister, saveLocalRegister, loadLocalRiskModel, saveLocalRiskModel } from ${JSON.stringify(path.join(APP, 'src/analysis/risk/riskPersist.ts'))};
export { migrateSchedmateStorage } from ${JSON.stringify(path.join(APP, 'src/util/storageMigrate.ts'))};
export { riskHtml, simFacts } from ${JSON.stringify(path.join(APP, 'src/analysis/reports/pack.ts'))};
`;

await esbuild.build({
  stdin: { contents: entry, resolveDir: APP, loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundlePath,
  logLevel: 'silent',
});

const M = await import(bundlePath);

function makeProject() {
  const wd5 = M.makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 300);
  return {
    name: 'Parity Risk Demo',
    horizon: 300,
    defaultCal: 'wd5',
    dataDate: 0,
    calendars: { wd5 },
    resources: [],
    activities: [
      { id: 'A1', name: 'Engineering', dur: 10, status: 'Not Started', cal: 'wd5', preds: [], req: {} },
      { id: 'A2', name: 'Fabrication', dur: 20, status: 'Not Started', cal: 'wd5', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: {} },
      { id: 'A3', name: 'Parallel Permitting', dur: 8, status: 'Not Started', cal: 'wd5', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: {} },
      { id: 'A4', name: 'Installation', dur: 12, status: 'Not Started', cal: 'wd5', preds: [{ id: 'A2', type: 'FS', lag: 0 }, { id: 'A3', type: 'FS', lag: 0 }], req: {} },
      { id: 'M1', name: 'Handover', dur: 0, status: 'Not Started', cal: 'wd5', preds: [{ id: 'A4', type: 'FS', lag: 0 }], req: {} },
    ],
  };
}

let passed = 0;
const test = (name, fn) => {
  fn();
  console.log(`  ✓ ${name}`);
  passed++;
};

try {
  console.log('Wave 2 Track 5 — Risk / Monte Carlo / Tornado / CI / Contingency parity');

  const project = makeProject();
  const inputs = {
    A1: { o: 8, ml: 10, p: 16, dist: 'tri', basis: 'analyst' },
    A2: { o: 16, ml: 20, p: 34, dist: 'pert', basis: 'analyst' },
    A3: { o: 6, ml: 8, p: 18, dist: 'tri', basis: 'analyst' },
    A4: { o: 10, ml: 12, p: 20, dist: 'pert', basis: 'analyst' },
  };
  const cost = {
    items: {
      A1: { timeDep: 10, fixed: 10 },
      A2: { timeDep: 30, fixed: 20 },
      A3: { timeDep: 5, fixed: 5 },
      A4: { timeDep: 15, fixed: 15 },
    },
    fixedLo: -0.05,
    fixedHi: 0.12,
  };

  let baseRes;
  test('seeded Monte Carlo reproduces identical P10/P50/P80/P90 and fingerprint', () => {
    const r1 = M.simulate(project, { inputs, events: [], cost, mode: 'pre' }, { iterations: 800, seed: 42 });
    const r2 = M.simulate(project, { inputs, events: [], cost, mode: 'pre' }, { iterations: 800, seed: 42 });
    assert.equal(r1.ok, true);
    assert.equal(r1.fingerprint, r2.fingerprint);
    const p = M.percentiles(r1, 0);
    assert.ok(p[10] <= p[50] && p[50] <= p[80] && p[80] <= p[90], 'monotonic percentiles');
    assert.ok(r1.hasCost && r1.cost.length === 800);
    baseRes = r1;
  });

  test('threats delay finish, opportunities accelerate finish, and disabled events are ignored', () => {
    const threat = { id: 'R-01', title: 'Steel delay', kind: 'threat', enabled: true, acts: ['A2'], prob: 0.85, postProb: 0.2, o: 4, ml: 7, p: 12, cost: 15, status: 'accepted' };
    const opportunity = { id: 'R-02', title: 'Modular pre-assembly', kind: 'opportunity', enabled: true, acts: ['A2'], prob: 0.9, postProb: 0.9, o: -8, ml: -5, p: -3, cost: -10, status: 'accepted' };
    const disabledThreat = { ...threat, id: 'R-03', enabled: false };

    const rThreat = M.simulate(project, { inputs, events: [threat], cost, mode: 'pre' }, { iterations: 800, seed: 42 });
    const rOpp = M.simulate(project, { inputs, events: [opportunity], cost, mode: 'pre' }, { iterations: 800, seed: 42 });
    const rDisabled = M.simulate(project, { inputs, events: [disabledThreat], cost, mode: 'pre' }, { iterations: 800, seed: 42 });

    const pBase = M.percentiles(baseRes, 0);
    const pThreat = M.percentiles(rThreat, 0);
    const pOpp = M.percentiles(rOpp, 0);
    const pDis = M.percentiles(rDisabled, 0);

    assert.ok(pThreat[80] > pBase[80], `threat P80 (${pThreat[80]}) > base P80 (${pBase[80]})`);
    assert.ok(pOpp[50] < pBase[50], `opportunity P50 (${pOpp[50]}) < base P50 (${pBase[50]})`);
    assert.equal(pDis[50], pBase[50]);
    assert.equal(pDis[80], pBase[80]);
    assert.equal(rDisabled.fingerprint, baseRes.fingerprint);
    assert.equal(M.impactBand(-5), M.impactBand(5), 'opportunity impact band uses magnitude');
  });

  test('register CSV and XLSX round-trip preserves kind (threat/opportunity) and enabled state', () => {
    const rows = [
      { id: 'R-01', title: 'Delay threat', kind: 'threat', enabled: true, category: 'Duration', source: 'manual', description: '', acts: ['A2'], prob: 60, postProb: 20, o: 2, ml: 5, p: 9, cost: 10, mitigationCost: 2, owner: 'PM', due: '01/05', mitigation: 'Expedite', status: 'accepted' },
      { id: 'R-02', title: 'Prefab opportunity', kind: 'opportunity', enabled: false, category: 'Duration', source: 'manual', description: '', acts: ['A4'], prob: 50, postProb: 50, o: -6, ml: -3, p: -1, cost: -5, mitigationCost: 0, owner: 'Eng', due: '01/06', mitigation: 'Offsite', status: 'accepted' },
    ];
    for (const r of rows) assert.equal(M.validateRisk(r, new Set(['A1', 'A2', 'A3', 'A4', 'M1'])), '');
    const csvBack = M.registerFromCsv(M.registerToCsv(rows));
    assert.equal(csvBack.length, 2);
    assert.equal(csvBack[1].kind, 'opportunity');
    assert.equal(csvBack[1].enabled, false);
    assert.equal(csvBack[1].ml, -3);
    const xlsxBack = M.registerFromXlsx(M.registerToXlsx(rows));
    assert.equal(xlsxBack.length, 2);
    assert.equal(xlsxBack[1].kind, 'opportunity');
    assert.equal(xlsxBack[1].enabled, false);
  });

  test('Tornado ranks true schedule drivers by SSI, correlation (r), and swing days (wd) + CI % per activity', () => {
    const ssi = M.ssiTornado(baseRes, 10);
    const corr = M.driverTornado(baseRes, 'correlation', 10, inputs);
    const swing = M.driverTornado(baseRes, 'swing', 10, inputs);
    const ciRows = M.activityCriticalityRows(baseRes, 10);

    assert.equal(ssi[0].id, 'A2', 'A2 (largest critical spread 16..34) leads SSI');
    assert.equal(corr[0].id, 'A2', 'A2 leads Pearson correlation r');
    assert.ok(corr[0].r > 0.5 && corr[0].r <= 1.0, `A2 correlation ${corr[0].r}`);
    assert.equal(swing[0].id, 'A2', 'A2 leads working-day swing');
    assert.ok(swing[0].swingWd > 8, `A2 swingWd ${swing[0].swingWd} > 8 wd`);

    const ciMap = Object.fromEntries(ciRows.map((x) => [x.id, x.ci]));
    assert.ok(ciMap.A2 > 0.9, `A2 CI ${ciMap.A2} > 90%`);
    assert.ok(ciMap.A3 < 0.25, `parallel slack A3 CI ${ciMap.A3} < 25%`);
  });

  test('Schedule Contingency P80 - Deterministic buffer & Apply/Undo behavior', () => {
    const threat = { id: 'R-01', title: 'Steel delay', kind: 'threat', enabled: true, acts: ['A2'], prob: 0.8, postProb: 0.15, o: 4, ml: 7, p: 12, cost: 10, status: 'accepted' };
    const rPre = M.simulate(project, { inputs, events: [threat], cost, mode: 'pre' }, { iterations: 800, seed: 42 });
    const rPost = M.simulate(project, { inputs, events: [threat], cost, mode: 'post' }, { iterations: 800, seed: 42 });
    const cont = M.scheduleContingency(rPre, 80, rPost);
    assert.ok(cont && cont.bufferWd > 0, `expected positive P80 contingency buffer, got ${cont?.bufferWd}`);
    assert.ok((cont.mitigationSavedWd ?? 0) >= 0, 'post-mitigation reduces or maintains finish');

    const detBefore = M.solveCPM(project);
    const applied = M.applyContingencyBuffer(project, { bufferWd: cont.bufferWd, pLevel: 80, mode: 'buffer', inputs });
    assert.equal(applied.changed, 1);
    assert.equal(applied.bufferId, M.CONTINGENCY_ACT_ID);
    const detAfter = M.solveCPM(applied.project);
    assert.equal(detAfter.makespanWd - detBefore.makespanWd, cont.bufferWd, 'buffer activity shifts CPM makespan by exact bufferWd');
    assert.equal(project.activities.length, 5, 'original project not mutated (Undo safe)');

    const pctApplied = M.applyContingencyBuffer(project, { bufferWd: cont.bufferWd, pLevel: 80, mode: 'percentile', inputs });
    assert.ok(pctApplied.changed > 0);
    const detPct = M.solveCPM(pctApplied.project);
    assert.ok(detPct.makespanWd > detBefore.makespanWd, 'P80 durations extend makespan');

    const mit = M.applyMitigationToRegister([{ ...threat, prob: 80, postProb: 15 }]);
    assert.equal(mit.affected, 1);
    assert.equal(mit.register[0].prob, 15);
  });

  test('Persistence survives migrateSchedmateStorage without losing inputs, register, or model', () => {
    const store = new Map();
    globalThis.localStorage = {
      get length() { return store.size; },
      key: (i) => Array.from(store.keys())[i] ?? null,
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    };
    const ctx = { isDemo: false, project: { name: 'Parity Risk Demo' }, meta: { name: '⬆ Parity Risk Demo' } };
    assert.equal(M.localInputsKey(ctx), 'solv.risk-inputs.Parity Risk Demo');
    M.saveLocalInputs(ctx, inputs);
    M.saveLocalRegister(ctx, [{ id: 'R-01', title: 'Crane risk', kind: 'threat', enabled: true, acts: ['A2'], prob: 40, postProb: 20, o: 1, ml: 3, p: 6, status: 'accepted' }]);
    M.saveLocalRiskModel(ctx, { groups: [{ id: 'G1', acts: ['A1', 'A2'], rho: 0.6 }], branches: [] });

    // Simulate reload running storage migration
    const mig = M.migrateSchedmateStorage(globalThis.localStorage);
    assert.equal(mig.skipped, false);

    // Reload with clean meta.name (no dirty arrow prefix)
    const ctxReload = { isDemo: false, project: { name: 'Parity Risk Demo' }, meta: { name: 'Parity Risk Demo' } };
    const loadedInputs = M.loadLocalInputs(ctxReload);
    const loadedReg = M.loadLocalRegister(ctxReload);
    const loadedMod = M.loadLocalRiskModel(ctxReload);
    assert.equal(loadedInputs?.A2?.p, 34);
    assert.equal(loadedInputs?.A2?.dist, 'pert');
    assert.equal(loadedReg?.length, 1);
    assert.equal(loadedReg?.[0]?.title, 'Crane risk');
    assert.equal(loadedMod?.groups?.length, 1);
  });

  test('Export / report tie-out produces clean Markdown & HTML with SVG charts and zero NaN', () => {
    const cr = M.confidenceResults(baseRes);
    assert.ok(cr.contingencyP80Wd != null && Number.isFinite(cr.contingencyP80Wd));
    const md = M.confidenceMd(cr, { title: 'Risk Confidence Tie-out' });
    assert.ok(md.includes('P80 contingency +'), 'Markdown includes P80 contingency summary');
    assert.ok(!/NaN|undefined/.test(md), 'Markdown contains no NaN or undefined');

    const sf = M.simFacts(baseRes, '2025-01-06');
    const meta = { name: 'Parity Risk Demo', rev: 'R01', dataDate: '06/01/2025' };
    const st = { rev: meta.rev, dataDate: meta.dataDate, parity: 'passed · 0 mismatches', version: 'test', generated: '29/12/2026 00:00', author: '', calc: '', demo: false };
    const html = M.riskHtml(project, meta, sf, st, null);
    assert.ok(html && html.includes('<svg') && html.includes('<polyline') && html.includes('<rect'), 'Risk HTML has non-empty SVG histogram + S-curve');
    assert.ok(!/\bNaN\b|undefined/.test(html), 'Risk HTML contains no NaN or undefined');
  });

  console.log(`\ntest-parity-risk-montecarlo: ${passed} passed, 0 failed`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
