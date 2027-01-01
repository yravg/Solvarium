import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { runHealth } from '../src/agent/dcma.js';
import { runDcma14 } from '../src/analysis/quality/dcma14.ts';
import { scheduleOf } from '../src/analysis/quality/schedule.ts';
import { preExportDcma } from '../src/analysis/quality/preExport.ts';
import { dashboardActions } from '../src/state/dashboard.ts';
import { facts, narrative } from '../src/analysis/reports/pack.ts';
import { xerToProject } from '../src/io/xer.js';
import { planFor, applyPlan } from '../src/io/xerPlan.ts';
import { ioActions } from '../src/state/io.js';
import { runDidUpdate } from '../src/state/didUpdate.ts';

let passed = 0;
let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log('PASS:', name);
    passed++;
  } catch (err) {
    console.log('FAIL:', name, '->', err && err.message ? err.message : String(err));
    failed++;
  }
}

function makeMiniProject(name = 'ASIDE TEST T1 Warehouse build') {
  const cal = E.makeCalendar('wd5', '5-day', [false, true, true, true, true, true, false], [], 8);
  return {
    key: 'custom',
    name,
    unit: 'd',
    horizon: 120,
    defaultCal: 'wd5',
    calendars: { wd5: cal },
    resources: [{ id: 'R1', name: 'Crane', cap: 1, color: '#3E7CB1' }],
    dataDate: 0,
    activities: [
      { id: 'A1', name: 'Start', dur: 0, preds: [], req: {}, cal: 'wd5' },
      { id: 'A2', name: 'Excavate', dur: 5, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { R1: 1 }, cal: 'wd5' },
      { id: 'A3', name: 'Pour', dur: 5, preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' },
      { id: 'A4', name: 'Steel', dur: 4, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { R1: 1 }, cal: 'wd5' },
      { id: 'A5', name: 'Finish', dur: 0, preds: [{ id: 'A3', type: 'FS', lag: 0 }, { id: 'A4', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' },
    ],
  };
}

await check('1. TF column colour matches bar colour after levelling (RCP on & off)', async () => {
  const src = readFileSync(new URL('../src/state/ganttView.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('(mr ? mr.critical : tfv === 0)'), 'ganttView.js must not use CPM tfv === 0 for tfColor instead of isCrit');
  const mod = await import('../src/workspace/logic/ganttColText.js');
  assert.equal(typeof mod.tfCellColor, 'function', 'tfCellColor helper exported from ganttColText.js');
  assert.equal(mod.tfCellColor({ flv: 0, isCrit: false, critColor: '#C2410C' }), '#6B6B6B', 'CPM TF=0 but non-RCP blue bar gets non-critical TF colour');
  assert.equal(mod.tfCellColor({ flv: 9, isCrit: true, critColor: '#C2410C' }), '#C2410C', 'CPM TF=9 but RCP red bar gets critical TF colour');
  assert.equal(mod.tfCellColor({ flv: -2, isCrit: false, critColor: '#C2410C' }), '#C2410C', 'Negative float stays critical colour');
});

await check('2. Health counts agree across SolvaHealth, Export dialog, Dashboard, and Narrative', () => {
  const p = E.datasets.construction();
  const cpm = E.solveCPM(p);
  const d14 = runDcma14(scheduleOf(p, cpm));
  const pre = preExportDcma(p, cpm);
  const prePass = pre.scored.filter(r => r.status === 'pass').length;
  const preScored = pre.scored.filter(r => r.status !== 'info').length;
  const preFail = pre.scored.filter(r => r.status === 'fail').length;
  const preNa = pre.na.length;

  assert.equal(d14.counts.pass, prePass, 'SolvaHealth pass == Export dialog pass');
  assert.equal(d14.counts.fail, preFail, 'SolvaHealth fail == Export dialog fail');
  assert.equal(d14.counts['n/c'], preNa, 'SolvaHealth N/A == Export dialog N/A');

  const findings = runHealth(p, cpm);
  const dashApp = {
    E,
    project: p,
    baseline: cpm,
    leveled: null,
    scenarios: [],
    activeScenarioId: null,
    state: { tab: 'dash', startDate: '2024-07-01', dcma: findings, updates: [], an: {}, agent: { msgs: [] } },
    startUTC: () => Date.UTC(2024, 6, 1),
    fmtDate: (d) => 'D' + d,
    p6Cpm: () => null,
    spiderDisplay: () => null,
    unit: () => 'wd',
    span: (r) => r.makespan,
    indicatorInputs: () => null,
    wsApi: () => ({ role: () => 'editor', setExt: () => {} }),
    runDcmaChecks: () => {},
    crashScenRows: () => [],
    setState: () => {},
    ...dashboardActions,
  };
  const dv = dashApp.dashVals(dashApp.state, { kind: 'cpm', S: cpm.ES, F: cpm.EF, makespan: cpm.makespan, usage: {} }, '', '', '');
  const healthCard = dv.cards.find(c => c.key === 'health');
  assert.equal(healthCard.sub, `${prePass} pass · 0 warn · ${preFail} fail · ${preNa} N/A`, `Dashboard card sub matches DCMA-14 (got: ${healthCard.sub})`);
  assert.equal(dv.healthLine, `${prePass}/${preScored} pass · ${preNa} N/A`, `Dashboard healthLine matches DCMA-14 (got: ${dv.healthLine})`);

  const F = facts(E, p, '2024-07-01', null);
  const nar = narrative(p, { name: p.name, rev: 'Update 1', dataDate: '2024-07-01' }, F, null, null);
  const qLine = nar.sections.find(s => s.label === 'Quality').lines[0].text;
  // UX-003: the narrative quotes the one canonical tally clause; every listed bucket counts toward the stated total.
  const m = qLine.match(/^Schedule quality scores ([\d.]+): ((?:\d+ (?:pass|warn|fail|N\/A|informational))(?:, \d+ (?:pass|warn|fail|N\/A|informational))*) across (\d+) DCMA checks?\.$/);
  assert.ok(m, `Narrative quotes the canonical tally (got: ${qLine})`);
  const listed = [...qLine.matchAll(/(\d+) (pass|warn|fail|N\/A|informational)/g)].map(x => [+x[1], x[2]]);
  const bucket = (k) => (listed.find(([, n]) => n === k) || [0, 0])[0];
  const statedTotal = +m[3];
  assert.equal(listed.reduce((a, b) => a + b[0], 0), statedTotal, `Narrative buckets sum to its stated total (got: ${qLine})`);
  assert.equal(bucket('pass'), prePass, 'Narrative pass == Export dialog pass');
  assert.equal(bucket('fail'), preFail, 'Narrative fail == Export dialog fail');
  assert.equal(bucket('N/A'), preNa, 'Narrative N/A == Export dialog N/A');
});

await check('3. XER import extracts project name from PROJWBS root instead of proj_short_name code', () => {
  const src = makeMiniProject('ASIDE TEST T1 Warehouse build');
  const cpm = E.solveCPM(src);
  const rawXer = E.toXER(src, cpm, { cpm, start: new Date(Date.UTC(2024, 6, 15)) });
  const plan = planFor(src, { cpm, start: '2024-07-15' });
  const xerText = applyPlan(rawXer, src, plan, { code: 'ASIDET1' });
  const { project, meta } = xerToProject(xerText);
  assert.equal(meta.projShortName, 'ASIDET1', 'XER proj_short_name is code');
  assert.equal(project.wbsRootName, 'ASIDE TEST T1 Warehouse build', 'XER PROJWBS root holds actual project name');

  let filedProject = null;
  const mockApp = {
    baseline: cpm,
    state: { tab: 'projects', startDate: '2024-07-15' },
    setCustom: () => {},
    projFromImport: (_k, _n, proj) => { filedProject = proj; },
    setState: () => {},
    initDataset: () => {},
    buildImportSummary: () => ({}),
    toastUndo: () => {},
    ...ioActions,
  };
  mockApp.finishImport('XER', 'ASIDET1_Update-5_2024-08-12.xer', project, meta, xerText, { toProject: true });
  assert.equal(filedProject.name, 'ASIDE TEST T1 Warehouse build', `Imported project name must be actual name, not code (got: ${filedProject.name})`);
});

await check('4. P6 export dialog does not claim "no baseline dates" when a baseline version is set', async () => {
  const v1 = makeMiniProject('Baseline Test');
  const v2 = makeMiniProject('Baseline Test');
  v2.activities[1].dur = 7;
  v2.ext = { F23: { baseline: { code: 'BLTEST', version: '1' } } };
  const rows = [{ id: 10, code: 'BLTEST', name: 'Baseline Test', cutoffs: [{ id: 101, ver: 1, label: 'Update 1', cutoff_date: '2024-07-15' }, { id: 102, ver: 2, label: 'Update 2', cutoff_date: '2024-07-22' }] }];
  const store = {
    projects: async () => rows,
    loadVersion: async (cid) => ({ project: cid === 101 ? structuredClone(v1) : structuredClone(v2), startDate: '2024-07-15' }),
  };
  let lastState = { xerDlg: { versions: rows[0].cutoffs, selected: 102, format: 'xer', report: null, dcma: null }, projRows: rows };
  let doneResolve;
  const done = new Promise(r => { doneResolve = r; });
  const mockApp = {
    E,
    projApi: store,
    baseline: E.solveCPM(v2),
    leveled: null,
    state: lastState,
    projActive: () => ({ project: rows[0], cutoff: rows[0].cutoffs[1] }),
    exportRes: () => mockApp.baseline,
    spiderRunOf: () => null,
    toastUndo: (m) => { throw new Error('Unexpected toast: ' + m); },
    setState(patch) {
      const next = typeof patch === 'function' ? patch(this.state) : patch;
      if (next) this.state = { ...this.state, ...next };
      if (this.state.xerDlg && this.state.xerDlg.report) doneResolve();
    },
    ...ioActions,
  };
  mockApp.xerSelect(102, 'xer');
  await done;
  const dcma = mockApp.state.xerDlg.dcma;
  assert.ok(dcma, 'dcma computed');
  const blNa = dcma.na.filter(r => r.why && /no baseline dates/i.test(r.why));
  assert.equal(blNa.length, 0, `Expected 0 "no baseline dates" N/A checks when baseline is set, got: ${JSON.stringify(blNa)}`);
});

await check('5. Sticky XER import panel closes on tab/sub-screen or project switch, stays open on initial import', () => {
  const mkApp = (st) => {
    const app = {
      state: st,
      _custom: null,
      project: null,
      leveled: null,
      _persistedLeveled: null,
      viewUrlWrite: () => {},
      setState(patch) { const next = typeof patch === 'function' ? patch(this.state) : patch; if (next) this.state = { ...this.state, ...next }; },
    };
    return app;
  };
  const base = { importPanel: true, tab: 'dash', sub: {}, datasetKey: 'custom', customName: 'ASIDET1.xer', customKind: 'XER', an: {}, agent: { msgs: [] }, updates: [] };

  const appTab = mkApp({ ...base, tab: 'timecost', sub: { timecost: 'setup' } });
  runDidUpdate(appTab, base);
  assert.equal(appTab.state.importPanel, false, 'importPanel closes when navigating to Setup tab');

  const appProj = mkApp({ ...base, customName: 'Riverside', customKind: 'PRJ' });
  runDidUpdate(appProj, base);
  assert.equal(appProj.state.importPanel, false, 'importPanel closes when switching projects');

  const appOpen = mkApp({ ...base, importPanel: true, tab: 'dash' });
  runDidUpdate(appOpen, { ...base, importPanel: false, tab: 'projects' });
  assert.equal(appOpen.state.importPanel, true, 'importPanel stays open on the initial render that opens it');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
