// Import / export / print boards I-01 .. I-09 (mock solvarium-ui-mock-import-export-print): the pure logic behind each screen, hand-checked, synthetic data only.
//   I-01 results statistics store (RPT-002)        I-02 data distribution (MC-003)      I-03 import from text       I-04 MSP UID key and WBS to code (IMP-002)
//   I-05 storage targets (F67)                      I-06 web viewer model (WEB-002)       I-07 sample datasets (APP-012)
//   I-08 F36 category rail and per-row books        I-09 XER field parity and IFC 4D binding
// The windows are covered by scripts/test-imex-ui.mjs.   node scripts/test-imex.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  got ' + JSON.stringify(a) + '  want ' + JSON.stringify(b)));
const word = (t) => /^[\s\S]*$/.test(t);

const project = E.buildFromSMText(readFileSync(join(app, 'public/uploads/j30.sm/j3010_1.sm'), 'utf8'), 'Fixture');
const cpm = E.solveCPM(project);
const plan = E.airl(project, project.activities.map(a => a.id));
const day0 = Math.round(Date.UTC(2026, 9, 12) / 86400000); // Monday 2026-10-12

// =============================================================================================================== I-01
console.log('Part I-01: transfer to results statistics');
{
  const RSt = await import('../src/workspace/logic/resultsStats.js');
  const RT = await import('../src/workspace/logic/reportTemplates.ts');
  const ctx = { project, cpm, plan, day0 };
  ok(RSt.availability('cpm', ctx).ok && RSt.availability('lev', ctx).ok, 'CPM and levelled plan are available with a calculation');
  eq(RSt.availability('mc', ctx), { ok: false, reason: 'no_run' }, 'no Monte Carlo run: the source says so');
  eq(RSt.availability('cpm', { project, cpm: null }), { ok: false, reason: 'no_calc' }, 'without a calculation there is nothing to transfer');
  eq(RSt.availability('lev', { project, cpm, plan: null }), { ok: false, reason: 'no_plan' }, 'no levelled plan');

  const v = RSt.valuesOf('cpm', ctx), w = RSt.valuesOf('lev', ctx);
  eq([v.durWd, v.durD], [cpm.makespanWd, cpm.makespan], 'CPM duration is the makespan of the solve');
  eq(v.finish, new Date((day0 + cpm.makespan) * 86400000).toISOString().slice(0, 10), 'finish = day 0 + makespan');
  eq(v.critical.of, project.activities.length, 'critical: of all activities');
  ok(v.critical.n === project.activities.filter(a => Math.round(cpm.TF[a.id]) === 0).length && v.critical.n > 0, 'critical count = activities with zero total float');
  eq(w.durWd, plan.makespanWd, 'levelled duration is the levelled makespan');
  ok(w.durWd > v.durWd, 'the levelled plan is longer than the CPM here (resource limited)');
  eq(w.critical, null, 'a levelled plan has no total float: critical is not taken');
  ok(v.peaks.length === project.resources.length && v.peaks.every(p => p.peak >= 0 && p.cap > 0), 'one peak row per resource');
  ok(v.cost >= 0, 'total cost is a number');

  const run = { seed: 1, iterations: 5000, p: { 10: 40, 50: 43, 80: 47, 90: 50 } };
  const mcProject = { ...project, ext: { F66: { runs: [run] } } };
  const mctx = { ...ctx, project: mcProject };
  ok(RSt.availability('mc', mctx).ok, 'a Monte Carlo run makes the MC source available');
  eq(RSt.valuesOf('mc', mctx).p, { 50: 43, 80: 47 }, 'P50 / P80 come from the last run');
  eq(RSt.mcRunTag(mcProject), { n: 1, seed: 1 }, 'the last run is named by its position and seed (F66 keeps no run id)');
  eq(RSt.mcRunTag(project), null, 'no run, no tag');

  const label = RSt.defaultLabel('Bridge', 'cpm', '2026-10-13');
  eq(label, 'Bridge CPM 13-10', 'default label as in the mock');
  const row = RSt.buildRow('cpm', ctx, { label, include: ['finish', 'duration'], takenIso: '2026-10-13', by: 'planner' });
  ok(row.finish && row.durWd != null && row.cost === undefined && row.peaks === undefined, 'an unticked value is absent from the row');
  const full = RSt.buildRow('mc', mctx, { label: 'MC row', takenIso: '2026-10-13', include: RSt.VALUES });
  eq([full.p50Wd, full.p80Wd, full.mc], [43, 47, { seed: 1, iterations: 5000 }], 'the MC row keeps P50 / P80 and the run identity');

  eq(RSt.labelState([], ''), { ok: false, reason: 'empty' }, 'empty label refused');
  const a1 = RSt.addRow([], row);
  ok(a1.stats.length === 1 && !a1.replaced, 'first row appended');
  eq(RSt.addRow(a1.stats, { ...row, label: ' bridge cpm 13-10 ' }), { error: 'exists' }, 'a label is unique, case and spaces ignored');
  const a2 = RSt.addRow(a1.stats, { ...row, label: 'BRIDGE CPM 13-10', cost: 1 }, { replace: true });
  ok(a2.stats.length === 1 && a2.replaced && a2.stats[0].cost === 1, 'Replace row swaps the row of the same label');
  const ext = RSt.withStats({ templates: [], keep: 1 }, a1.stats);
  eq([ext.keep, ext.stats.length], [1, 1], 'withStats keeps the other keys of the extension');
  const norm = RT.normalizeStore(ext);
  eq(norm.stats.length, 1, 'the F47 store keeps the statistics rows through normalizeStore (undo / version save carry them)');
  ok(!('stats' in RT.normalizeStore({ templates: [] })), 'a store without rows is byte-identical to before');
  eq(RSt.statsOf({ stats: [{ id: 'a', label: 'x' }, null, { id: 'b' }] }).length, 1, 'statsOf drops broken rows');

  // round 2: on a Spider project the dialog writes what the header shows (Spider minute CPM), to the minute
  const fake = { baseline: 'B', leveled: 'L', E: { computeCosts: (pr, pl) => ({ total: pl === 'B' ? 790 : 812.345 }) }, spiderHeadline: (k) => (k === 'cpm' ? { dur: 28.3, finish: Date.UTC(2020, 1, 3, 11, 29) } : k === 'rsc' ? { dur: 31.5, finish: Date.UTC(2020, 1, 7, 16, 0) } : null) };
  const spProject = { ...project, spiderSource: {} };
  const sp = RSt.spiderOf(fake, spProject);
  eq(sp, { cpm: { finishMs: Date.UTC(2020, 1, 3, 11, 29), durWd: 28.3, cost: 790 }, lev: { finishMs: Date.UTC(2020, 1, 7, 16, 0), durWd: 31.5, cost: 812.35 } }, 'spiderOf reads the Spider headline and the cost of the plan on screen (the header COST card)');
  eq(RSt.spiderOf({ spiderHeadline: () => null }, spProject), null, 'off the Spider profile (or stale): null, the day grid answers');
  eq(RSt.spiderOf(fake, project), null, 'no Spider source: null');
  const sv = RSt.valuesOf('cpm', { ...ctx, spider: sp });
  eq([sv.finish, sv.finishTime, sv.durWd, sv.cost], ['2020-02-03', '11:29', 28.3, 790], 'a Spider project: finish with time, duration and cost are the Spider numbers');
  eq([RSt.valuesOf('cpm', ctx).finishTime, RSt.valuesOf('cpm', ctx).finish], [null, v.finish], 'the day grid has no minute: no time of day invented');
  const sl = RSt.valuesOf('lev', { ...ctx, spider: sp });
  eq([sl.finish, sl.finishTime, sl.durWd], ['2020-02-07', '16:00', 31.5], 'the levelled Spider run has its own finish and duration');
  eq(RSt.valuesOf('lev', { ...ctx, spider: { cpm: sp.cpm } }).durWd, w.durWd, 'a levelled AIRL plan under the Spider profile keeps the day-grid numbers');
  const srow = RSt.buildRow('cpm', { ...ctx, spider: sp }, { label: 'S', takenIso: '2026-10-13', include: ['finish'] });
  eq([srow.finish, srow.finishTime], ['2020-02-03', '11:29'], 'the stored row keeps the minute finish');
  eq(RSt.fmtFinish('2020-02-03', '11:29'), '03/02/20 11:29', 'finish with time as the mock shows it');
}

// =============================================================================================================== I-02
console.log('Part I-02: data distribution');
{
  const D = await import('../src/workspace/logic/distribution.ts');
  const R = await import('../src/workspace/logic/reportsMenu.ts');
  const vals = []; for (let i = 0; i < 100; i++) vals.push(40 + (i % 10)); // ten of each of 40..49
  const d = D.distribution(vals, { bins: 10, whole: true });
  eq([d.n, d.min, d.max, d.bins.length], [100, 40, 49, 10], 'whole-day bins: one per day');
  ok(d.bins.every(b => b.n === 10) && Math.abs(d.bins[9].cum - 1) < 1e-9 && Math.abs(d.bins[4].cum - 0.5) < 1e-9, 'ten each, cumulative reaches 50 % at the middle and 100 % at the end');
  eq(d.p, { 10: 40, 50: 44, 80: 47, 90: 48 }, 'P10 / P50 / P80 / P90 by nearest rank');
  const rows = D.percentileRows(d, 44);
  eq(rows.map(r => r.delta), [-4, 0, 3, 4], 'movement against the plan value');
  eq(D.percentileRows(d, null).every(r => r.delta === null), true, 'no plan value, no movement');
  const c = D.distribution([100, 200, 300, 400], { bins: 2 });
  eq(c.bins.map(b => b.n), [2, 2], 'cost bins are equal width');
  eq(D.distribution([5, 5, 5], { bins: 4 }).bins.length, 1, 'one value: one bin');
  eq(D.distribution([], {}), null, 'no samples, no distribution');
  const txt = D.tableText(d, { quantity: 'finish', plan: 44 });
  ok(txt.split('\n')[0] === 'P\tfinish_wd\tvs_plan' && txt.includes('P80\t47\t3'), 'Copy as table: tab separated with the percentile rows');
  const svg = D.distSvg(d, { quantity: 'finish', title: 'T' });
  ok(svg.startsWith('<svg') && svg.includes('P50') && svg.includes('<polyline') && svg.split('<rect').length - 1 === 11, 'SVG: bars, cumulative line and labelled percentile markers');
  ok(!D.distSvg(d, { cumulative: false }).includes('<polyline') && !D.distSvg(d, { markers: false }).includes('>P50<'), 'cumulative line and markers switch off');
  eq(D.samples({ hasCost: false }, 'cost'), null, 'a run without cost has no cost distribution');
  ok(D.QUANTITIES.join() === 'finish,duration,cost', 'quantities: finish, duration, cost (board control 2)');
  { const res = { finish: [Float64Array.from([10, 12, 14])], wdIdx: Array.from({ length: 20 }, (_, i) => i + 3) };   // working day 3 is the project start
    eq([D.samples(res, 'finish'), D.samples(res, 'duration')], [[13, 15, 17], [10, 12, 14]], 'duration = finish in working days minus the project start'); }
  eq(D.samples({}, 'duration'), null, 'no finish samples, no duration distribution');

  // menu: Data distribution is filled; three live entries, two soon
  const dd = R.REPORTS_MENU.find(i => i.id === 'ddist');
  eq(dd.children.map(c => [c.id, c.status]), [['d_finish', 'open'], ['d_cum', 'open'], ['d_cost', 'open'], ['d_dur', 'soon'], ['d_res', 'soon']], 'ddist children');
  ok(dd.status === 'open' && R.actOf(dd.children[0]).id === 'F66' && R.actOf(dd.children[2]).props.dist === 'cost', 'finish histogram and cost distribution open F66 results');
  // board I-02 edition-locked state: when F66 is locked for the edition, the parent row is locked too and carries the same reason (not only its children)
  const locked = new Map([['F66', { id: 'F66', state: 'gated', gate: { reason: 'Risk module is not in this edition' } }]]);
  const lg = R.reportsGroup({ t: (k) => k, features: locked, role: 'admin', pick: () => {} }).sub.find(r => r.testid === 'reports-menu-ddist');
  ok(lg.disabled && lg.reason === 'Risk module is not in this edition' && lg.sub.filter(r => r.disabled).length === 5, 'edition-locked F66: the Data distribution row is disabled with the reason, children too');
  const og = R.reportsGroup({ t: (k) => k, features: new Map([['F66', { id: 'F66', state: 'open', minRole: 'viewer' }]]), role: 'admin', pick: () => {} }).sub.find(r => r.testid === 'reports-menu-ddist');
  ok(!og.disabled && og.sub.filter(r => !r.disabled).length === 3, 'when F66 is available the row is enabled and three entries are live');
  const cumAct = R.actOf(dd.children[1]).props, finAct = R.actOf(dd.children[0]).props;
  ok(cumAct.cum === true && finAct.cum == null, 'the cumulative entry asks for the cumulative line; the histogram entry leaves it at its default');
  ok(/initial\.cum\) setCum\(true\)/.test((await import('node:fs')).readFileSync(new URL('../src/workspace/windows/F66Dist.tsx', import.meta.url), 'utf8')), 'F66Dist honours the cum prop of the menu entry');
  const trm = (calc) => R.reportsGroup({ t: (k) => k, features: new Map([['F47', { id: 'F47', state: 'open', minRole: 'viewer' }]]), role: 'admin', pick: () => {}, calculated: calc }).sub.find(r => r.testid === 'reports-menu-transfer');
  ok(trm(false).disabled && trm(false).reason === 'ws.imx.av_no_calc', 'I-01 disabled with reason: no calculation, the Transfer entry is disabled and says "Calculate the schedule first (F9)"');
  ok(!trm(true).disabled && !trm(undefined).disabled, 'I-01: with a calculation (or when unknown) the Transfer entry is enabled');
  const tr = R.REPORTS_MENU.find(i => i.id === 'transfer');
  ok(tr.status === 'open' && R.actOf(tr).id === 'F47' && R.actOf(tr).props.transfer === true, 'Transfer to results statistics is an open entry that opens the F47 dialog');
}

// =============================================================================================================== I-07
console.log('Part I-07: sample datasets for ctl, sdpm, finmat');
{
  const S = await import('../src/workspace/logic/sampleSets.ts');
  const TU = await import('../src/workspace/logic/tutorials.ts');
  const { spiderToProject } = await import('../src/io/spider.js');
  const { spiderAnalysis } = await import('../src/analysis/parity/api.ts');
  const { default: c01 } = await import('../src/i18n/ws/c01.json', { with: { type: 'json' } });
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  const load = (key, i = 0) => spiderToProject(JSON.parse(S.SAMPLES[key].files()[i].text)).project;
  eq(S.SAMPLES.ctl.files().map(f => f.name), ['sample-ctl-m1.json', 'sample-ctl-m2.json', 'sample-ctl-m3.json', 'sample-ctl-m4.json'], 'ctl: four update files');
  eq([0, 1, 2, 3].map(i => iso(spiderAnalysis(load('ctl', i)).finish)), ['2024-08-07 17:00', '2024-08-08 17:00', '2024-08-09 17:00', '2024-08-12 17:00'], 'ctl: finish moves one working day per update (18, 19, 20, 21 wd)');
  const sd = spiderAnalysis(load('sdpm'));
  eq(iso(sd.finish), '2024-08-01 17:00', 'sdpm: with option 2 the finish is 14 wd (Thu 01-Aug)');
  const sdj = JSON.parse(S.SAMPLES.sdpm.files()[0].text); sdj.links = sdj.links.filter(l => l.PredCode !== 'D' || l.SuccCode !== 'B2'); sdj.activities = sdj.activities.filter(a => a.Code !== 'B2'); sdj.links = sdj.links.filter(l => l.PredCode !== 'B2' && l.SuccCode !== 'B2');
  eq(iso(spiderAnalysis(spiderToProject(sdj).project).finish), '2024-07-30 17:00', 'sdpm: without option 2 the finish is 12 wd (Tue 30-Jul): the branch costs 2 wd');
  ok(/p 0.7/.test(S.SAMPLES.sdpm.files()[0].text) && /p 0.3/.test(S.SAMPLES.sdpm.files()[0].text), 'sdpm: the branch probabilities are in the names');
  const mj = JSON.parse(S.SAMPLES.finmat.files()[0].text);
  eq([mj.activities.length, mj.resources.length, mj.assigns.length], [12, 3, 14], 'finmat stand-in: 12 activities, 3 resources, 14 assignments');
  eq(iso(spiderAnalysis(load('finmat')).finish), '2024-08-23 17:00', 'finmat stand-in: critical path 30 wd (Fri 23-Aug)');
  ok(S.isStandIn(mj) && !S.isStandIn({ project: { Code: 'SW001' } }) && !S.isStandIn(null), 'a STANDIN- code marks the stand-in');
  const chk = TU.finMatCheck(mj);
  ok(chk.ok && chk.standIn && chk.rows.every(r => r.ok), 'the FinMat check passes the stand-in against its own counts (not red against 54 / 9 / 137)');
  const real = TU.finMatCheck({ project: { Code: 'SW' }, activities: mj.activities, resources: mj.resources, assigns: mj.assigns });
  ok(!real.ok && !real.standIn, 'the same data without the stand-in code is red against 54 / 9 / 137');
  eq(TU.WORKFLOWS.filter(w => !w.fixture && !w.sample).map(w => w.id), ['tam'], 'only tam (stakeholder matrix) still has neither sample nor fixture');
  ok(['ws.f42.sample_ctl', 'ws.f42.sample_sdpm', 'ws.f42.sample_finmat', 'ws.f42.standin', 'ws.f42.sample_fail'].every(k => c01.en[k] && c01.id[k] && c01.en[k] !== c01.id[k]), 'EN + ID strings of the three cards, the stand-in chip and the error');
}


console.log('Part I-08: F36 category rail and per-row reference books');
{
  const C = await import('../src/workspace/logic/compare.ts');
  const { riverside, edit } = await import('./forensics-fixture.mjs');
  const { defaultFieldSettings } = await import('../src/analysis/forensics/diff.ts');
  const { default: imex } = await import('../src/i18n/ws/imex.json', { with: { type: 'json' } });
  const base = riverside();
  const mk = (ext) => edit(base, (q) => { q.ext = ext; });
  const A = mk({ F32: { components: [{ id: 'C1', code: 'C1', name: 'Cable', basis: 'hour', unitCost: 10 }], entries: [], periods: {} }, F59: { materials: [{ id: 'M1', code: 'CEM', name: 'Cement', unit: 't', price: 100 }], sets: [], centres: [], prices: {}, entries: [] } });
  const B = mk({ F32: { components: [{ id: 'C1', code: 'C1', name: 'Cable', basis: 'hour', unitCost: 12 }, { id: 'C2', code: 'C2', name: 'Pipe', basis: 'fixed', unitCost: 3 }], entries: [], periods: {} },
    F59: { materials: [{ id: 'M1', code: 'CEM', name: 'Cement', unit: 't', price: 100 }, { id: 'M2', code: 'SND', name: 'Sand', unit: 't', price: 20 }], sets: [{ id: 'S1', code: 'KIT', name: 'Kit', members: ['M2'] }], centres: [], prices: {}, entries: [] } });
  const sa = C.sideOf('A', A, '2024-07-15'), sb = C.sideOf('B', B, '2024-07-15');
  const d = C.runCompare(sa, sb, { settings: defaultFieldSettings() });
  const rail = C.catRail(d.changes, defaultFieldSettings());
  ok(rail.length === C.CATS.length && rail.every(r => r.k && r.label), 'one rail entry per comparison category');
  eq(rail.filter(r => r.isNew).map(r => r.k), ['resperiods', 'overtime', 'costs', 'materials'], 'the four table categories are flagged NEW');
  ok(rail.filter(r => !r.switchable).every(r => r.on && r.n != null), 'a category with no switchable field is always on and always counted');
  const costs = rail.find(r => r.k === 'costs');
  ok(costs.switchable && costs.on && costs.n === d.changes.filter(r => r.cat === 'costs').length && costs.n > 0, 'costs: switchable, on, and its count equals its rows');
  const off = C.setCat(defaultFieldSettings(), 'costs', false);
  const rail2 = C.catRail(d.changes, off);
  ok(!rail2.find(r => r.k === 'costs').on && rail2.find(r => r.k === 'costs').n === null, 'switching a category off marks it off and drops its count');
  ok(C.runCompare(sa, sb, { settings: off }).changes.every(r => r.cat !== 'costs'), 'the compare run leaves an unticked category out');
  eq(C.catRail(d.changes, C.setCat(off, 'costs', true)).find(r => r.k === 'costs').n, costs.n, 'ticking it again restores the rows');
  ok(JSON.stringify(defaultFieldSettings()) === JSON.stringify(defaultFieldSettings()) && C.setCat(defaultFieldSettings(), 'costs', false) !== defaultFieldSettings(), 'setCat returns a new object and never mutates the defaults');
  const rows = C.bookRows(A, sb.project);
  eq(rows.map(r => r.key).sort(), ['components:C2', 'materials:SND', 'sets:KIT'], 'bookRows lists the reference-book rows only the compared version has');
  ok(rows.find(r => r.key === 'materials:SND').name === 'Sand' && /set KIT/.test(rows.find(r => r.key === 'materials:SND').also), 'a material row names itself and the set that carries it');
  const all = C.createMissing(A, sb);
  const skipped = C.createMissing(A, sb, { skip: new Set(['components:C2']) });
  const codes = (r) => Object.entries(r.books).flatMap(([k, l]) => l.map(c => k + ':' + c)).sort();
  ok(codes(all).includes('components:C2') && !codes(skipped).includes('components:C2') && codes(skipped).includes('materials:SND'), 'an unticked row is not created, the others still are');
  ok(codes(C.createMissing(A, sb, { skip: new Set(rows.map(r => r.key)) })).length === 0, 'skipping every row creates no book entry');
  ok(all.project !== A && !(A.ext.F32.components.some(c => c.code === 'C2')), 'create works on a copy: the open project is not touched');
  // round 2: F58 cost centres are project data, matched by code like every other book; their members follow by code / id
  const A2 = mk({ F32: { components: [{ id: 'C1', code: 'C1', name: 'Cable', basis: 'hour', unitCost: 10 }], entries: [], periods: {} }, F58: { centres: [{ id: 'G1', code: 'OPEX', name: 'Operating', members: [{ type: 'component', id: 'C1' }] }] } });
  const B2 = mk({ F32: { components: [{ id: 'C7', code: 'C1', name: 'Cable', basis: 'hour', unitCost: 10 }, { id: 'C8', code: 'C2', name: 'Pipe', basis: 'fixed', unitCost: 3 }], entries: [], periods: {} },
    F58: { centres: [{ id: 'G4', code: 'opex', name: 'Operating', members: [] }, { id: 'G5', code: 'CC-3', name: 'Site overheads', members: [{ type: 'component', id: 'C8' }, { type: 'component', id: 'C7' }] }, { id: 'G6', code: 'ALL', name: 'All', members: [], derived: [{ centre: 'G5', sign: 1 }, { centre: 'G4', sign: 1 }] }] } });
  const cc = C.bookRows(A2, B2);
  eq(cc.filter(r => r.book === 'costcentres').map(r => r.key).sort(), ['costcentres:ALL', 'costcentres:CC-3'], 'bookRows offers the F58 cost centres the current project lacks (OPEX exists, case-insensitive)');
  ok(cc.find(r => r.key === 'costcentres:CC-3').name === 'Site overheads', 'a cost centre row names itself');
  const mc = C.createMissing(A2, C.sideOf('B', B2, '2024-07-15')).project, f58 = mc.ext.F58.centres, f32 = mc.ext.F32.components;
  const c3 = f58.find(c => c.code === 'CC-3'), c2 = f32.find(c => c.code === 'C2'), c1 = f32.find(c => c.code === 'C1');
  ok(f58.length === 3 && c3.fromCompare && c3.members.some(m => m.id === c2.id) && !c3.members.some(m => m.id === c1.id), 'the new centre keeps the member that was created and leaves the one another centre owns');
  ok(f58.find(c => c.code === 'ALL').derived.length === 2 && f58.find(c => c.code === 'ALL').derived.every(p => f58.some(c => c.id === p.centre)), 'a derived centre points at current centre ids');
  ok(!C.createMissing(A2, C.sideOf('B', B2, '2024-07-15'), { skip: new Set(['costcentres:CC-3']) }).project.ext.F58.centres.some(c => c.code === 'CC-3'), 'an unticked cost centre is not created');
  ok(imex.en['ws.imx.bk_costcentres'] && imex.id['ws.imx.bk_costcentres'], 'EN + ID label of the cost centre book');
  const need = ['ws.imx.cat_title', 'ws.imx.cat_compare', 'ws.imx.cat_new', 'ws.imx.cat_always', 'ws.imx.cat_note', 'ws.imx.cat_viewer', 'ws.imx.bk_note', 'ws.imx.bk_pick', 'ws.imx.bk_row', 'ws.imx.bk_components', 'ws.imx.bk_materials', 'ws.imx.bk_sets', 'ws.imx.bk_calendars', 'ws.imx.bk_centres', 'ws.imx.bk_fields'];
  ok(need.every(k => imex.en[k] && imex.id[k]), 'EN + ID strings of the rail and the book table');
}

console.log('Part I-03: import from text');
{
  const T = await import('../src/workspace/logic/importText.ts');
  const { default: imex } = await import('../src/i18n/ws/imex.json', { with: { type: 'json' } });
  const base = E.buildFromSMText(readFileSync(join(app, 'public/uploads/j30.sm/j3010_1.sm'), 'utf8'), 'Fixture');
  const res0 = (base.resources || [])[0].id, day0 = Date.UTC(2026, 9, 12), ctx = { E, day0 };
  const exist = base.activities[2].id;
  const text = ['Code\tTask\tDur\tStart\tPred\tRes', 'BR-010\tSite mobilisation\t5\t04/01/27\t\t' + res0, 'BR-020\tBored piling\t12\t11/01/27\tBR-010\t' + res0, exist + '\tRenamed\t6\t\t\t',
    'BR-040\tAbutment wall\t8\t04/02/27\tBR-020FS+2\t', 'BR-050\tGirder launching\t6\t31/13/27\tBR-040\t' + res0, 'BR-060\tDeck slab\t8\t17/02/27\tNOPE\tGHOST'].join('\n');
  const P0 = T.parseText(text);
  eq([P0.sep, P0.cols, P0.body.length, P0.lines], ['tab', 6, 6, 7], 'parseText: tab detected, 6 columns, header taken off, 7 lines');
  eq(T.guessTargets(P0.headers), ['id', 'name', 'dur', 'snet', 'preds', 'res'], 'guessTargets reads the header names');
  eq(T.parseText('a;b;c\n1;"x;y";3', { header: false }).body, [['a', 'b', 'c'], ['1', 'x;y', '3']], 'quoted ; stays in one cell');
  eq(T.parseText('Code  Task   Dur\nA1    Dig    4').body, [['A1', 'Dig', '4']], 'fixed columns split on runs of two or more spaces');
  eq(T.parseText('a,b\n1,2', { header: true }).sep, ',', 'comma detected');
  // A-04: the board's headerless sample (id, name, duration) maps by position; a first line of header names is recognised without the checkbox
  const SMP = '1.7.1\tAbutment A backfill\t6\n1.7.2\tAbutment B backfill\t6\n1.8.1\tSurfacing\tx';
  eq([T.looksLikeHeader(SMP), T.looksLikeHeader('Code\tTask\tDur\nA1\tDig\t4'), T.looksLikeHeader('')], [false, true, true], 'A-04: looksLikeHeader tells a header line from data');
  eq([T.guessTargets(T.parseText(SMP, { header: false }).headers, false), T.guessTargets(['Column 1', 'Column 2'], false)], [['id', 'name', 'dur'], ['skip', 'skip']], 'A-04: no header: three columns are id, name, duration by position');
  eq(['04/01/27', '31/13/27', '29/02/27', '29/02/28', '2027-01-04', '1/2/27'].map(s => T.parseDate(s, 'DMY')), ['2027-01-04', null, null, '2028-02-29', '2027-01-04', '2027-02-01'], 'parseDate: real calendar dates only, ISO always');
  eq([T.parseDate('04/01/27', 'MDY'), T.parseDate('27/01/04', 'YMD'), T.parseDate('27/13/04', 'DMY')], ['2027-04-01', '2027-01-04', null], 'the date order decides');
  const map = T.guessTargets(P0.headers), P = T.plan(base, P0.body, map, { order: 'DMY', ctx });
  eq(P.rows.map(r => r.status), ['new', 'new', 'update', 'new', 'error', 'error'], 'review: new, new, update (existing id), new, two rows with errors');
  eq(P.counts, { rows: 6, ready: 4, errors: 2, new: 3, update: 1, same: 0 }, 'counts');
  ok(P.rows[4].errors[0] === "Start '31/13/27' is not a D-M-Y date", 'the bad date is named as in the mock: ' + P.rows[4].errors[0]);
  ok(P.rows[5].errors.some(e => e === 'Predecessor NOPE is unknown') && P.rows[5].errors.some(e => e === 'Resource GHOST is unknown'), 'an unknown predecessor and an unknown resource are listed with the row');
  ok(/^name .*→Renamed, dur \d+→6$/.test(P.rows[2].note), 'the update names what changes: ' + P.rows[2].note);
  const nm = T.plan(base, [[exist, base.activities[2].name, String(base.activities[2].dur + 1)]], ['id', 'name', 'dur']).rows[0];
  ok(nm.status === 'update' && new RegExp('^name same, dur ' + base.activities[2].dur + '→' + (base.activities[2].dur + 1) + '$').test(nm.note), 'the update note says the name is the same, as the mock: ' + nm.note);
  eq(T.plan(base, P0.body, ['skip', 'skip', 'dur', 'skip', 'skip', 'skip']).mapError, 'key', 'no Activity ID and no name column is a mapping error');
  const dup = T.plan(base, [['X1', 'a'], ['X1', 'b']], ['id', 'name']);
  ok(dup.rows[1].status === 'error' && /repeats row 1/.test(dup.rows[1].errors[0]), 'an Activity ID twice in the text is an error on the second row');
  ok(T.plan(base, [['', 'Only a name']], ['id', 'name']).rows[0].status === 'new' && T.plan(base, [['ZZ9', '']], ['id', 'name']).rows[0].status === 'error', 'a name alone adds; a new id without a name is refused');
  ok(T.plan(base, [[exist, '']], ['id', 'name']).rows[0].status === 'same', 'an existing id with nothing different is "same": nothing to write');
  const n0 = base.activities.length;
  const W = T.apply(base, P, { mode: 'both', ctx });
  ok(W.ok && W.added.join() === 'BR-010,BR-020,BR-040' && W.updated.join() === exist && W.failed.length === 0, 'apply (add and update, skip errors) writes 3 new rows and 1 update: ' + JSON.stringify(W.failed));
  const a2 = W.project.activities.find(a => a.id === 'BR-020');
  ok(W.project.activities.length === n0 + 3 && a2.dur === 12 && a2.preds.some(l => l.id === 'BR-010') && (a2.req || {})[res0] === 1, 'the new row has its duration, its link to a row of the same text and the resource');
  ok(W.project.activities.find(a => a.id === 'BR-040').preds.some(l => l.id === 'BR-020' && l.lag === 2), 'link text with a lag (FS+2) is read');
  ok(W.project.activities.find(a => a.id === exist).name === 'Renamed' && W.project.activities.find(a => a.id === exist).dur === 6, 'the existing activity takes the new name and duration');
  ok(base.activities.length === n0 && !base.activities.some(a => a.id === 'BR-010'), 'the open project is not touched');
  eq(T.apply(base, P, { mode: 'add', ctx }).updated, [], 'mode "add new only" updates nothing');
  eq(T.apply(base, P, { mode: 'update', ctx }).added, [], 'mode "update matching only" adds nothing');
  ok(!T.apply(base, P, { skipErrors: false, ctx }).ok && T.apply(base, P, { skipErrors: false, ctx }).failed.length === 2, 'with "skip rows with errors" off, errors stop the import and are listed');
  const need = ['ws.imx.tx_title', 'ws.imx.tx_s1', 'ws.imx.tx_s2', 'ws.imx.tx_s3', 'ws.imx.tx_import', 'ws.imx.tx_empty', 'ws.imx.tx_map_err', 'ws.imx.tx_viewer', 'ws.imx.tx_t_skip', 'ws.imx.tx_t_id', 'ws.imx.tx_t_res', 'ws.imx.tx_import_1', 'ws.imx.tx_loading'];
  ok(need.every(k => imex.en[k] && imex.id[k]), 'EN + ID strings of the dialog');
}

// =============================================================================================================== I-04
console.log('Part I-04: MSP UID key, WBS to code, re-import summary');
{
  const M = await import('../src/workspace/logic/mspMatch.ts');
  const { mspxmlToProject } = await import('../src/io/mspxml.ts');
  const { mspUserData } = await import('../src/workspace/logic/importWizard.ts');
  const task = (uid, name, wbs, lvl, sum, pred) => '<Task><UID>' + uid + '</UID><ID>' + uid + '</ID><Name>' + name + '</Name><Type>0</Type><IsNull>0</IsNull><WBS>' + wbs + '</WBS><OutlineNumber>' + wbs + '</OutlineNumber><OutlineLevel>' + lvl + '</OutlineLevel><Summary>' + sum + '</Summary>'
    + (sum ? '' : '<Duration>PT40H0M0S</Duration>') + (pred ? '<PredecessorLink><PredecessorUID>' + pred + '</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink>' : '') + '</Task>';
  const xml = (tasks) => '<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>Synth</Name><StartDate>2026-01-05T08:00:00</StartDate><Tasks>' + task(0, 'Synth', '0', 0, 1) + tasks + '</Tasks></Project>';
  const load = (tasks) => { const r = mspxmlToProject(xml(tasks)), ud = mspUserData(r.px, r.meta.taskIdMap || {}); r.project.ext = { ...(r.project.ext || {}), F16: ud }; return { project: r.project, userData: ud, counts: { activities: r.project.activities.length }, name: 'f.xml' }; };
  // v1: UID 11 Pile A (1.1.1), 12 Pile B (1.1.2), 13 Deck (1.2), 14 Parapet (1.3); Parapet leaves in v2
  const v1 = load(task(1, 'Civil', '1', 1, 1) + task(2, 'Piling', '1.1', 2, 1) + task(11, 'Pile A', '1.1.1', 3, 0) + task(12, 'Pile B', '1.1.2', 3, 0, 11) + task(13, 'Deck', '1.2', 2, 0, 12) + task(14, 'Parapet', '1.3', 2, 0, 13));
  // v2: a task inserted under Piling renumbers what follows it; UID 12 is renamed; UID 15 is new; UID 14 is gone
  const v2 = load(task(1, 'Civil', '1', 1, 1) + task(2, 'Piling', '1.1', 2, 1) + task(11, 'Pile A', '1.1.1', 3, 0) + task(15, 'Test pile', '1.1.2', 3, 0, 11) + task(12, 'Pile B revised', '1.1.3', 3, 0, 15) + task(13, 'Deck', '1.2', 2, 0, 12));
  const cur = v1.project;
  eq(cur.activities.map(a => a.id), ['1.1.1', '1.1.2', '1.2', '1.3'], 'v1: activity ids are the MSP WBS codes');
  eq(M.openUids(cur), { '1.1.1': '11', '1.1.2': '12', '1.2': '13', '1.3': '14' }, 'the open schedule carries the UIDs of the first import');

  const byId = M.matchPlan(cur, v2.project, 'id', v2.userData.uids);
  eq([byId.counts.matched, byId.counts.new, byId.counts.absent], [3, 1, 1], 'key Activity ID: 1.1.2 now means another task, so ids tie wrong tasks (3 matched by id, 1 new, 1 absent)');
  ok(byId.rows.find(r => r.act === '1.1.2').state === 'matched' && byId.rows.find(r => r.act === '1.1.2').reason === 'name', 'key Activity ID: the wrong tie shows as a name conflict');

  const pu = M.matchPlan(cur, v2.project, 'uid', v2.userData.uids);
  eq([pu.counts.matched, pu.counts.new, pu.counts.absent], [3, 1, 1], 'key UID: 3 matched, 1 new, 1 absent');
  ok(pu.counts.conflicts === 2, 'key UID: 2 conflicts (the renamed task, and the new task whose id is held by a matched one)');
  const t12 = pu.rows.find(r => r.uid === '12'), t15 = pu.rows.find(r => r.uid === '15');
  ok(t12.state === 'matched' && t12.target === '1.1.2' && t12.reason === 'name' && t12.curName === 'Pile B', 'UID 12 keeps the open id 1.1.2 although the file now says 1.1.3, and the name differs');
  ok(t15.state === 'new' && t15.reason === 'id' && t15.target === '1.1.2~2', 'UID 15 is new but the file gives it id 1.1.2, which UID 12 holds: it gets a free suffix');
  eq(pu.absent, ['1.3'], 'the Parapet is in the project, not in the file');

  const nm = M.matchPlan(cur, v2.project, 'name', v2.userData.uids);
  eq([nm.counts.matched, nm.counts.new, nm.counts.absent], [2, 2, 2], 'key Name + WBS: the renamed and the inserted task are not matched, so Pile B is absent');
  const none = M.matchPlan({ ...cur, ext: {} }, v2.project, 'uid', v2.userData.uids);
  eq([none.counts.matched, none.counts.new], [0, 4], 'key UID on an open schedule with no UIDs matches nothing');
  const dup = load(task(21, 'Same', '1', 1, 0) + task(22, 'Same', '2', 1, 0));
  const dp = M.matchPlan({ ...dup.project, activities: dup.project.activities.map(a => ({ ...a, wbs: '' })) }, { ...dup.project, activities: dup.project.activities.map(a => ({ ...a, wbs: '' })) }, 'name', dup.userData.uids);
  ok(dp.counts.conflicts >= 1 && dp.rows.some(r => r.reason === 'dup-open'), 'two open activities with one name + WBS key: a duplicate-key conflict, not a silent pick');

  const full = M.applyMatch(v2, cur, pu, { keepNames: false, uid: { on: true }, wbs: { on: true, set: 'WBS-MSP', sep: '.', levels: 0 } });
  const P = full.A.project;
  eq(P.activities.map(a => a.id).sort(), ['1.1.1', '1.1.2', '1.1.2~2', '1.2', '1.3'], 'applied: renumbered to the open ids, the absent activity kept');
  eq(P.activities.find(a => a.id === '1.1.2').name, 'Pile B revised', 'the name follows the file');
  eq(P.activities.find(a => a.id === '1.1.2').preds.map(l => l.id), ['1.1.2~2'], 'links follow the renumbering (UID 12 now follows the new test pile)');
  eq(P.activities.find(a => a.id === '1.2').preds.map(l => l.id), ['1.1.2'], 'the Deck still follows UID 12');
  eq(P.activities.find(a => a.id === '1.3').preds.map(l => l.id), ['1.2'], 'the kept Parapet keeps its link to the Deck');
  eq(P.ext.F49.values['1.3'].MSP_STATUS, 'not in file', 'the kept activity is flagged in the user field MSP_STATUS');
  eq([P.ext.F49.values['1.1.2'].MSP_UID, P.ext.F49.values['1.1.2~2'].MSP_UID, P.ext.F49.values['1.3'].MSP_UID], ['12', '15', '14'], 'the UID is stored in the user field MSP_UID (kept activity: its old UID)');
  eq(P.ext.F16.uids['1.1.2'], '12', 'ext.F16.uids follows the renumbering');
  eq([P.ext.F16.codes['1.1.1']['WBS-MSP'], P.ext.F16.codes['1.2']['WBS-MSP']], ['1.1', '1'], 'WBS code set: the summary path of each activity (dotted codes are not joined twice)');
  eq(P.ext.F16.codeTypes.find(t => t.name === 'WBS-MSP').values.slice().sort(), ['1', '1.1'], 'the code set lists its values');
  ok(!cur.ext || !cur.ext.F49 || !JSON.stringify(cur.ext.F49).includes('MSP_STATUS'), 'the open project is not touched');
  const keepNm = M.applyMatch(v2, cur, pu, { keepNames: true });
  eq(keepNm.A.project.activities.find(a => a.id === '1.1.2').name, 'Pile B', 'Keep project names: the name stays');
  const idKey = M.applyMatch(v2, cur, byId, {});
  eq(idKey.A.project.activities.map(a => a.id), v2.project.activities.map(a => a.id), 'key Activity ID: no renumbering and no kept activities (today)');
  ok(!idKey.A.project.ext.F49, 'key Activity ID with no options adds no user field');
  eq(M.wbsCode({ wbs: 'A / B / C' }, 2, '-'), 'A-B', 'a code that is not dotted joins the levels with the separator');
  eq(M.wbsCode({ wbs: '1 / 1.1 / 1.1.4' }, 2, '.'), '1.1', 'levels limits the path');
  eq(M.wbsCode({ wbs: '' }, 0, '.'), '', 'no summary path, no code');
  eq(M.wbsDepth(v2.project.activities), 2, 'depth of the summary path');
  // board I-04 states: UID missing (empty), a UID twice (error), WBS names in the preview, the reading line
  const { mspUidCheck, mspReading } = await import('../src/workspace/logic/importWizard.ts');
  const rowsOf = (tasks) => mspxmlToProject(xml(tasks)).px;
  const noUid = (name, wbs) => task(7, name, wbs, 2, 0).replace('<UID>7</UID>', '');
  const gaps = load(task(1, 'Civil', '1', 1, 1) + noUid('Form', '1.1') + noUid('Pour', '1.2') + task(5, 'Cure', '1.3', 2, 0));
  const ck = mspUidCheck(rowsOf(task(1, 'Civil', '1', 1, 1) + noUid('Form', '1.1') + noUid('Pour', '1.2') + task(5, 'Cure', '1.3', 2, 0)));
  eq([ck.missing.length, ck.missing.map(m => m.name), ck.dups.length], [2, ['Form', 'Pour'], 0], 'UID check: two tasks without a UID are listed by name');
  const ck2 = mspUidCheck(rowsOf(task(1, 'Civil', '1', 1, 1) + task(33, 'Pier P1 cap', '1.1', 2, 0) + task(33, 'Pier P2 cap', '1.2', 2, 0)));
  eq([ck2.missing.length, ck2.dups], [0, [{ uid: '33', names: ['Pier P1 cap', 'Pier P2 cap'] }]], 'UID check: a UID twice names both tasks');
  eq(mspUidCheck(rowsOf(task(1, 'Civil', '1', 1, 1) + task(2, 'Piling', '1.1', 2, 0))), { missing: [], dups: [] }, 'UID check: a clean file has none');
  const fb = M.matchPlan(cur, { ...gaps.project, activities: [{ ...gaps.project.activities[0], id: '1.1.1', name: 'Form' }, { ...cur.activities[1] }] }, 'uid', { '1.1.1': '', '1.1.2': '12' });
  ok(fb.rows[0].state === 'matched' && fb.rows[0].target === '1.1.1' && fb.rows[1].state === 'matched', 'key UID: a task without a UID matches by Activity ID instead');
  eq(M.wbsPath({ wbs: '1 / 1.1' }, { '1': 'Civil', '1 / 1.1': 'Piling' }, 0), ['Civil', 'Piling'], 'WBS names of the summary path, for the preview breadcrumb');
  eq(M.wbsPath({ wbs: '1 / 1.1' }, { '1': 'Civil', '1 / 1.1': 'Piling' }, 1), ['Civil'], 'levels limit the names too');
  eq(mspReading(new TextEncoder().encode(xml(task(1, 'Civil', '1', 1, 1) + task(2, 'Pile', '1.1', 2, 0)))), 3, 'reading line: counts the Task elements of an MSP file');
  eq(mspReading(new TextEncoder().encode('<x/>')), null, 'reading line: a file that is not MSP XML has no count');
  const need = ['ws.imx.mm_h1', 'ws.imx.mm_k_id', 'ws.imx.mm_k_uid', 'ws.imx.mm_k_name', 'ws.imx.mm_h2', 'ws.imx.mm_h3', 'ws.imx.mm_matched', 'ws.imx.mm_new', 'ws.imx.mm_absent', 'ws.imx.mm_conflicts', 'ws.imx.mm_no_uid_now', 'ws.imx.mm_uid_missing', 'ws.imx.mm_uid_twice', 'ws.imx.mm_uid_twice_off', 'ws.imx.mm_viewer', 'ws.imx.mm_reading', 'ws.imx.mm_field_assumed'];
  const imex = await import('../src/i18n/ws/imex.json', { with: { type: 'json' } }).then(m => m.default || m);
  ok(need.every(k => imex.en[k] && imex.id[k]), 'EN + ID strings of the MSP match card');
}

// =============================================================================================================== I-06
console.log('Part I-06: web viewer site model');
{
  const W = await import('../src/workspace/logic/webSite.ts'), MM = await import('../src/workspace/logic/measure.ts');
  const mgrs = MM.defaultManagers(project), round = { id: 'R-01', dataDate: '2026-10-12' };
  const users = [{ user: 'm1', password: 'secret-code-1', managerId: mgrs[0].id, name: 'Manager One', access: 'enter' }];
  const s = W.siteFrom(project, round, mgrs, users, { startDate: '2026-10-12' });
  eq(Object.keys(s.rows), [mgrs[0].id], 'rows only for managers that have a user');
  ok(s.rows[mgrs[0].id].length > 0 && s.rows[mgrs[0].id].every(r => r.id && /^\d{4}-\d\d-\d\d$/.test(r.planStart) && r.now === 0), 'a row per open activity with plan dates and the progress now');
  const work = project.activities.filter(a => a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS');
  eq(s.gantt.length, work.length, 'the read-only Gantt has every work activity');
  ok(s.kpi.finish >= s.gantt.reduce((m, g) => (g.start > m ? g.start : m), '') && s.kpi.pct === 0 && s.kpi.criticalLeft > 0 && s.kpi.dataDate === '2026-10-12', 'KPIs: finish is the latest finish, 0 percent done, critical activities left');
  eq(s.users[0], { user: 'm1', password: 'secret-code-1', managerId: mgrs[0].id, name: 'Manager One', access: 'enter' }, 'the user goes to the server with the code (the server hashes it)');
  eq(s.auth, 'codes', 'I-06: the sign-in defaults to access codes');
  eq(W.siteFrom(project, round, mgrs, users, { startDate: '2026-10-12', auth: 'users' }).auth, 'users', 'I-06: the planner can publish with product users');
  eq(W.siteFrom(project, round, mgrs, users, { startDate: '2026-10-12', auth: 'x' }).auth, 'codes', 'I-06: any other value is access codes');
  const done = { ...project, activities: project.activities.map((a, i) => (i === 2 ? { ...a, status: 'Complete' } : a)) };
  ok(W.siteFrom(done, round, mgrs, users, { startDate: '2026-10-12' }).kpi.pct > 0, 'a completed activity raises the percent complete');
  eq(W.returnFor({ entries: [{ id: 'A', pct: 5, note: 'late' }, { id: 'B', actStart: '2026-10-01' }, { id: 'C', pct: 0 }] }), { entries: [{ id: 'A', pct: 5 }, { id: 'B', actStart: '2026-10-01' }, { id: 'C', pct: 0 }], notes: [{ id: 'A', note: 'late' }] }, 'a server return becomes F67 entries; notes are kept apart');
  eq(W.returnFor({ entries: [{ id: 'A', pct: 5, remDays: 7 }, { id: 'B', note: 'x', remDays: 0 }] }).notes, [{ id: 'A', rem: 7 }, { id: 'B', note: 'x', rem: 0 }], 'a remaining duration comes back as a line for the planner, not as a staged field');
  eq(W.returnFor(null), { entries: [], notes: [] }, 'no return, no entries');
  const code = W.accessCode(12, (k) => Uint32Array.from({ length: k }, (_, i) => i * 7919));
  ok(code.length === 12 && !/[0O1lI]/.test(code), 'an access code has no look-alike characters');
  ok(W.accessCode().length === 12 && W.accessCode() !== W.accessCode(), 'a real code is 12 characters and differs every time');
  eq([W.siteSlug('Bridge Plan 2027!'), W.siteSlug('  '), W.siteSlug('A'), W.siteSlug('x'.repeat(80)).length], ['bridge-plan-2027', 'plan', 'ax', 40], 'the address from a project name');
  const imex = await import('../src/i18n/ws/imex.json', { with: { type: 'json' } }).then(m => m.default || m);
  ok(['ws.imx.hv_title', 'ws.imx.hv_publish', 'ws.imx.hv_fetch', 'ws.imx.hv_no_server', 'ws.imx.hv_intro', 'ws.imx.hv_codes_note', 'ws.imx.hv_assumed'].every(k => imex.en[k] && imex.id[k]), 'EN + ID strings of the viewer section');
}

// =============================================================================================================== I-09
console.log('Part I-09: XER field parity (measured) and IFC 4D binding');
{
  const XP = await import('../src/workspace/logic/xerParity.ts');
  const r = XP.xerParity({ E });
  eq(r.rows.map(x => x.id), XP.CATALOG.map(c => c.id), 'one row per catalog entry, in order');
  ok(r.rows.every(x => XP.STATES.includes(x.state) && x.table && x.cols), 'every row has a table, columns and one of three states');
  eq(r.counts.written + r.counts.approximated + r.counts.dropped, r.rows.length, 'the counts add up to the rows');
  const st = Object.fromEntries(r.rows.map(x => [x.id, x.state]));
  // what the writer does today, measured from a test project; a writer change that moves a row must move this list on purpose
  eq(['activity', 'links', 'cstr1', 'cstr2', 'status', 'remain', 'float', 'calendar', 'wbs', 'resource', 'assign', 'udf', 'codes', 'currency'].map(k => st[k]), Array(14).fill('written'), 'activity, links, both constraints, status, remaining, float, calendars, WBS, resources, assignments, user fields, codes and currency are written');
  eq(st.rate, 'approximated', 'a rate that does not divide by the 8 h day is rounded to 4 decimals');
  eq(st.notes, 'written', 'fresh exports write activity notes');
  eq(['steps', 'asgcost', 'actcost', 'sched'].map(k => st[k]), Array(4).fill('dropped'), 'steps, cost per assignment, actual cost and scheduling options are absent from a fresh export');
  const again = XP.xerParity({ E });
  eq(again.rows, r.rows, 'the measurement is repeatable');
  const imex = await import('../src/i18n/ws/imex.json', { with: { type: 'json' } }).then(m => m.default || m);
  ok(XP.CATALOG.every(c => imex.en['ws.imx.xp_f_' + c.id] && imex.id['ws.imx.xp_f_' + c.id]), 'every parity row has an EN + ID label');
  ok(['activity', 'rate', 'notes', 'steps', 'asgcost', 'actcost', 'sched', 'udf', 'codes'].every(k => imex.en['ws.imx.xp_n_' + k] && imex.id['ws.imx.xp_n_' + k]), 'every row note has EN + ID text');
}
{
  const B = await import('../src/workspace/logic/ifcBind.ts');
  const step = (rows) => "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + rows.join('\n') + "\nENDSEC;\nEND-ISO-10303-21;";
  const ifc = step(["#1=IFCPILE('g1',#2,'Bored pile A:12',$,$,#3,#4,$,.NOTDEFINED.);", "#5=IFCPILE('g2',$,'Bored pile A:13',$);", "#6=IFCCOLUMN('g3',#2,'Pier P1 column',$);",
    "#7=IFCWALLSTANDARDCASE('g4',$,'It''s a wall 7',$);", "#8=IFCPROJECT('x',$,'Proj');", "#9=IFCBEAM('g5',$,$,$);"]);
  const g = B.readIfc(ifc);
  eq([g.schema, g.total, g.groups.length], ['IFC4', 5, 4], 'schema, elements counted (the project entity is not an element) and groups');
  eq(g.groups.find(x => x.cls === 'IfcPile'), { key: 'IfcPile|Bored pile A', name: 'Bored pile A', cls: 'IfcPile', n: 2 }, 'two piles with trailing numbers form one group');
  ok(g.groups.some(x => x.name === "It's a wall" && x.cls === 'IfcWall'), 'a doubled quote is read as one quote and the standard-case suffix is dropped from the class');
  ok(g.groups.some(x => x.name === '(no name)' && x.cls === 'IfcBeam'), 'an element with no name is grouped as (no name)');
  for (const bad of ['', 'hello', "ISO-10303-21;\nFILE_SCHEMA(('AUTOMOTIVE'));"]) { let e = ''; try { B.readIfc(bad); } catch (x) { e = x.message; } ok(/not an IFC STEP file/.test(e), 'refused: ' + JSON.stringify(bad.slice(0, 20))); }
  let big = ''; try { B.readIfc('x'.repeat(B.MAX_BYTES + 1)); } catch (x) { big = x.message; } eq(big, 'too large', 'a text over the limit is refused');
  const acts = [{ id: 'BR-020', name: 'Bored piles A install', dur: 5 }, { id: 'BR-060', name: 'Pier P1 column', dur: 3 }, { id: 'BR-061', name: 'Pier P1 column cap', dur: 2 }];
  const auto = B.autoBind(g.groups, acts);
  eq(auto['IfcPile|Bored pile A'], 'BR-020', 'auto-bind: the pile group takes the piles activity (plural folded)');
  ok(!('IfcWall|It\'s a wall' in auto) && !('IfcBeam|(no name)' in auto), 'auto-bind: no shared word, no binding');
  eq(auto['IfcColumn|Pier P1 column'], undefined, 'auto-bind: a tie between two activities binds nothing');
  const rows = B.bindRows(g.groups, { 'IfcPile|Bored pile A': 'BR-020', 'IfcColumn|Pier P1 column': 'GONE' }, acts);
  eq([rows.bound, rows.unbound, rows.total], [2, 3, 5], 'bound and unbound count elements; an activity that is gone counts as unbound');
  eq(rows.rows.map(x => x.state), ['unbound', 'stale', 'bound', 'unbound'], 'states per row (beam, column, pile, wall)');
  ok(rows.rows.find(x => x.activity === 'GONE').state === 'stale', 'a binding to a removed activity is stale');
  const net = { S: { 'BR-020': 2, 'BR-060': 7, M: 4 }, F: { 'BR-020': 7, 'BR-060': 10, M: 4 } };
  eq([0, 2, 6, 7, 20].map(d => B.stateAt(acts[0], net, d)), ['notstarted', 'progress', 'progress', 'done', 'done'], 'an activity is not started before its start, in progress until its finish, done from the finish');
  eq([3, 4].map(d => B.stateAt({ id: 'M', dur: 0 }, net, d)), ['notstarted', 'done'], 'a milestone is done on its day');
  eq(B.stateAt({ id: 'none', dur: 3 }, net, 5), 'notstarted', 'an activity the CPM does not place is not started');
  const f = B.fourD(B.bindRows(g.groups, { 'IfcPile|Bored pile A': 'BR-020' }, acts).rows, acts, net, 8);
  eq(f.counts, { done: 2, progress: 0, notstarted: 0, unbound: 3 }, '4D at day 8: the bound pile group is done (2 elements), the rest unbound');
  ok(B.fourD(B.bindRows(g.groups, {}, acts).rows, acts, net, 0).counts.unbound === 5, '4D with no binding: every element unbound');
  // loading state: chunked read with progress, a 48 MB file is under the ceiling, size line
  ok(B.MAX_BYTES >= 48 * 1048576 && B.fmtSize(48 * 1048576) === '48 MB' && B.fmtSize(2048) === '2 KB', 'a 48 MB model is under the ceiling; the size line reads 48 MB');
  { const body = step(["#1=IFCPILE('g1',$,'P:1',$);"]) + ' '.repeat(300000), pcts = [];
    const got = await B.readTextProgress(new Blob([body]), p => pcts.push(p));
    eq([got === body, pcts[pcts.length - 1], pcts.every((p, i) => !i || p >= pcts[i - 1])], [true, 100, true], 'readTextProgress returns the whole text and reports a rising percent that ends at 100'); }
  const imex = await import('../src/i18n/ws/imex.json', { with: { type: 'json' } }).then(m => m.default || m);
  ok(/nothing is uploaded/.test(imex.en['ws.imx.if_none']) && /export IFC4/i.test(imex.en['ws.imx.if_schema_bad']) && /\{mb\}/.test(imex.en['ws.imx.if_big_to']) && /\{size\}/.test(imex.en['ws.imx.if_reading']), 'board texts: empty state says nothing is uploaded, schema error advises IFC4, reading line');
  ok(['if_reading', 'if_reading_bar', 'xp_ref', 'xp_n_activity'].every(k => imex.en['ws.imx.' + k] && imex.id['ws.imx.' + k]), 'EN + ID strings of the I-09 loading state and head tag');
  ok(['if_title', 'if_open', 'if_auto', 'if_intro', 'if_none', 'if_assumed', 'if_bad', 'if_big', 'if_tiles', 'xp_title', 'xp_intro', 'xp_tab_export', 'xp_tab_ifc'].every(k => imex.en['ws.imx.' + k] && imex.id['ws.imx.' + k]), 'EN + ID strings of the I-09 screens');
}

// SEC-08 / SEC-09 / SEC-11: hostile input stays linear (each case was quadratic or cubic and froze the tab)
{
  const B = await import('../src/workspace/logic/ifcBind.ts'), T = await import('../src/workspace/logic/importText.ts'), M = await import('../src/workspace/logic/mspMatch.ts');
  const timed = (f) => { const t0 = performance.now(); const r = f(); return [r, performance.now() - t0]; };
  const hostile = "ISO-10303-21;\nHEADER;FILE_SCHEMA(('IFC4'));ENDSEC;\nDATA;\n" + '#1=IFCWALL(((\n'.repeat(6000);
  const [g, t1] = timed(() => B.readIfc(hostile));
  ok(t1 < 1000 && g.total === 0, 'SEC-08: 6000 unclosed IFC entities are read in bounded time (' + Math.round(t1) + ' ms)');
  const mixed = "ISO-10303-21;\nHEADER;FILE_SCHEMA(('IFC4'));ENDSEC;\nDATA;\n#1=IFCWALL('g',$,'Wall 1',$);\n#2=IFCWALL(((\n#3=IFCWALL('g',$,'Wall 2',$);\n#4=IFCSLAB('g',$,'Slab A',$);";
  ok(B.readIfc(mixed).total === 1, 'SEC-08: a valid entity before the broken one still counts');
  const ids = new Set(['a', 'b']);
  const [pp, t2] = timed(() => T.parsePreds('a' + ' '.repeat(3000) + 'x', 'z', ids));
  ok(t2 < 500 && pp.errors.length === 1, 'SEC-09: a predecessor cell with 3000 inner spaces is refused fast (' + Math.round(t2) + ' ms)');
  eq(T.parsePreds('a  FS  +2, b SS', 'z', ids).links, [{ id: 'a', type: 'FS', lag: 2 }, { id: 'b', type: 'SS', lag: 0 }], 'SEC-09: ordinary link text with spaces still parses');
  const N = 8000, mk = (p) => Array.from({ length: N }, (_, i) => ({ id: p + i, name: 'Task ' + i, wbs: 'A / B' + (i % 7), dur: 1, preds: [], req: {} }));
  const cur = { activities: mk('C'), calendars: {}, resources: [], defaultCal: 'x' }, file = { activities: mk('F').map((a, i) => ({ ...a, name: 'Task ' + i })), calendars: {}, resources: [], defaultCal: 'x' };
  const uids = Object.fromEntries(file.activities.map((a, i) => [a.id, String(i)]));
  const plan0 = M.matchPlan(cur, file, 'name', uids), A = { project: file, userData: { uids }, counts: {} };
  const [ap, t3] = timed(() => M.applyMatch(A, cur, plan0, { wbs: { on: true } }));
  ok(t3 < 600 && ap.A.project.activities.length === N, 'SEC-11: applyMatch with the WBS code set on ' + N + ' activities is linear (' + Math.round(t3) + ' ms)');
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
