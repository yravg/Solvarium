import * as SP from '../src/io/spider.js';
import { build, act } from './spider-synth.mjs';
import * as RM from '../src/workspace/logic/resModel.js';
import * as PR from '../src/workspace/logic/periods.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore } from '../src/projects/store.ts';
import { STORAGE_KEYS } from '../src/ids.ts';
import { simpleGanttModel } from '../src/workspace/logic/ganttModel.ts';
import { budgetOf, evaCompute } from '../src/workspace/logic/eva.ts';
import { pageRows, viewerHtml } from '../src/workspace/logic/publish.ts';
const rule = (applies) => ({ tiers: [{ comp: '*', from: '17:00', to: '19:00', days: [0, 1, 2, 3, 4], pct: 50 }], weekly: { regular: 40, pct: 0 }, applies });
const otFile = () => build({
  acts: [act('a', 40), act('b', 16)], links: [{ PredCode: 'a', SuccCode: 'b', TypeSF: 'Finish-Start', LagType: 'Time' }],
  over: { resources: [{ Code: 'R2', Name: 'Crew', Calen: 'CAL', Number: '1' }], resourcesCosts: [{ ResCode: 'R2', CostCode: 'x', Hour: '10' }], assigns: [{ OperCode: 'a', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'b', ResCode: 'R2', Number: '1', Load: '100' }] },
});
const otProj = () => SP.spiderToProject(otFile()).project;
const p0 = otProj(), rowA = (p) => RM.readAssignments(p).rows.find(x => x.key === 'a|r|R2');
const cost = PR.setOvertime(p0, rule('cost')).project, both = PR.setOvertime(p0, rule('cost-time')).project;

const project = { activities: [{ id: 'A', name: 'Work', dur: 5 }, { id: 'B', name: 'Close', dur: 0, preds: [{ id: 'A' }] }] };
const sched = { S: { A: 0, B: 5 }, F: { A: 5, B: 5 } };
const input = { project, sched, startISO: '2026-01-26' };
const ctx = { ...input, cpm: { ES: sched.S, EF: sched.F } };
test('closing milestone prints Friday in both views', () => {
  for (const dates of [simpleGanttModel(input).rows[1].cells.slice(3), pageRows(ctx)[1].slice(4, 6)])
    assert.deepEqual(dates, ['2026-01-30', '2026-01-30']);
});
test('link hits the milestone anchor', () => {
  const g = simpleGanttModel(input);
  assert.ok(g.links[0].d.endsWith('L' + g.rows[1].ms.x + ',30'));
});
test('explicit day zero survives publishing', () => {
  assert.equal(simpleGanttModel(input).dd, null);
  assert.equal(simpleGanttModel({ ...input, project: { ...project, dataDate: 0 } }).dd.x, 0);
  assert.equal(simpleGanttModel({ ...input, dataDay: 0 }).dd.x, 0);
  assert.match(viewerHtml(ctx, { dataDay: 0, scope: 'gantt' }), /data date 2026-01-26/);
});
test('cost-time assignment and EVA agree and retain separate baseline', () => {
  for (const p of [p0, cost, both]) {
    const a = p.activities.find(x => x.id === 'a');
    assert.ok(Math.abs(budgetOf(p, a, { kind: 'cost' }) - rowA(p).cost) < 1e-6);
  }
  const run = baseline => evaCompute({ project: both, baseline, startDate: input.startISO, dd: 1 });
  assert.ok(Math.abs(run(p0).project.bac - 560) < 1e-6);
  assert.ok(Math.abs(run(null).project.bac - 616) < 1e-6);
});
test('SS and FF links use drawn edges across calendar gaps and leads', () => {
  const activities = [{ id: 'A', name: 'Work', dur: 5 }, { id: 'B', name: 'Lead', dur: 1, cal: 'C', preds: [{ id: 'A', type: 'SS' }, { id: 'A', type: 'FF' }] }];
  const calendars = { C: { workList: [2], firstIdxAtOrAfter: [0,0,0] } };
  const g = simpleGanttModel({ ...input, project: { activities, calendars }, sched: { S: { A: 0, B: 1 }, F: { A: 5, B: 3 } } });
  assert.ok(g.links[0].d.endsWith('L12,30'));
  assert.ok(g.links[1].d.endsWith('L18,30'));
});
test('rejected local delete preserves the version and records', async () => {
  const k = STORAGE_KEYS.projects, m = new Map([[k, JSON.stringify({ projects: [{ id: 1, code: 'ONE', kind: 'my', cutoffs: [{ id: 3 }] }, { id: 2, kind: 'my' }] })]]);
  for (const kind of ['p','r','l']) m.set(k + '.' + kind + '.3', '{}');
  const before = new Map(m);
  const store = createStore({ storage: { getItem: x => m.get(x), removeItem: x => m.delete(x), setItem() { throw Error('quota'); } } });
  await assert.rejects(store.deleteProject(1, 'ONE'), /quota/);
  assert.deepEqual(m, before);
});

test('F46 and F209 reconcile physical progress, zero-budget spend and work calendars', async () => {
  const {addBaselineCopy} = await import('../src/analysis/baselines/baselines.ts');
  const {computeFullBaselineEvm, materializeBaselineProject} = await import('../src/analysis/baselines/baselineSync.ts');
  const {datasets} = await import('../src/engine/engine.js');
  const p = addBaselineCopy(datasets.construction(), {name:'BL'}).project;
  p.dataDate = 28;
  Object.assign(p.activities.find(a => a.id === 'A1'), {actCost:4000});
  Object.assign(p.activities.find(a => a.id === 'A2'), {status:'Active', remain:3, actCost:6000, p6:{phys:50}});
  const ev = evaCompute({ project:p, baseline:materializeBaselineProject(p).project }).project;
  const cmp = computeFullBaselineEvm(p);
  assert.equal(ev.acwp,10000);
  assert.equal(ev.bcwp,1650);
  for (const k of ['bac','bcws','bcwp','acwp','sv','cv','eac','etc','vac','cpi','spi']) assert.equal(cmp[k],ev[k],k);
  for (const k of ['bac','bcws','bcwp','acwp']) assert.ok(Math.abs(cmp.byWbs.reduce((s,row)=>s+row[k],0)-ev[k]) < 0.001,k);
});
test('new snapshots keep overtime and do not invent a price for uncosted work', async () => {
  const { addBaselineCopy } = await import('../src/analysis/baselines/baselines.ts');
  const { computeFullBaselineEvm } = await import('../src/analysis/baselines/baselineSync.ts');
  const p = structuredClone(both);
  p.activities.push({ ...p.activities[0], id:'free', cost:0, req:{}, asg:[] });
  const frozen = addBaselineCopy(p, {name:'OT'}).project;
  assert.equal(computeFullBaselineEvm(frozen).bac, 616);
});
test('selected units and physical progress take precedence over stale imported values', async () => {
  const { earnedPercent } = await import('../src/workspace/logic/eva.ts');
  const a = { status:'Active', budgetedUnits:80, actualUnits:20, phys:60, p6:{phys:0} };
  assert.equal(earnedPercent({...a, pctType:'CP_Units'}), 25);
  assert.equal(earnedPercent({...a, pctType:'CP_Phys'}), 60);
  assert.equal(earnedPercent({...a, status:'Complete'}), 100);
});
test('cleared EVM slot falls back to the same baseline in Maintain, Compare and EVA', async () => {
  const { addBaselineCopy, assignBaselineSlot, setEvmBaselineSlot } = await import('../src/analysis/baselines/baselines.ts');
  const { computeFullBaselineEvm, materializeBaselineProject } = await import('../src/analysis/baselines/baselineSync.ts');
  const original = addBaselineCopy(p0, {name:'Contract'}).project;
  const assigned = assignBaselineSlot(original, 'primary', 'BL-00').project;
  const p = setEvmBaselineSlot(assigned, 'secondary').project;
  assert.equal(computeFullBaselineEvm(p).baselineId, materializeBaselineProject(p).baseline.id);
  assert.equal(computeFullBaselineEvm(p, 'secondary').baselineId, null);
});
