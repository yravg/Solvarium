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
  const RT = await import('../src/workspace/logic/reportTemplates.js');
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
}

// =============================================================================================================== I-02
console.log('Part I-02: data distribution');
{
  const D = await import('../src/workspace/logic/distribution.js');
  const R = await import('../src/workspace/logic/reportsMenu.js');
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

  // menu: Data distribution is filled; three live entries, two soon
  const dd = R.REPORTS_MENU.find(i => i.id === 'ddist');
  eq(dd.children.map(c => [c.id, c.status]), [['d_finish', 'open'], ['d_cum', 'open'], ['d_cost', 'open'], ['d_dur', 'soon'], ['d_res', 'soon']], 'ddist children');
  ok(dd.status === 'open' && R.actOf(dd.children[0]).id === 'F66' && R.actOf(dd.children[2]).props.dist === 'cost', 'finish histogram and cost distribution open F66 results');
  const tr = R.REPORTS_MENU.find(i => i.id === 'transfer');
  ok(tr.status === 'open' && R.actOf(tr).id === 'F47' && R.actOf(tr).props.transfer === true, 'Transfer to results statistics is an open entry that opens the F47 dialog');
}

// =============================================================================================================== I-07
console.log('Part I-07: sample datasets for ctl, sdpm, finmat');
{
  const S = await import('../src/workspace/logic/sampleSets.js');
  const TU = await import('../src/workspace/logic/tutorials.js');
  const { spiderToProject } = await import('../src/io/spider.js');
  const { spiderAnalysis } = await import('../src/analysis/parity/api.js');
  const { default: c01 } = await import('../src/i18n/ws/c01.js');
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
  ok(['ws.f42.sample_ctl', 'ws.f42.sample_sdpm', 'ws.f42.sample_finmat', 'ws.f42.standin', 'ws.f42.sample_err'].every(k => c01.en[k] && c01.id[k] && c01.en[k] !== c01.id[k]), 'EN + ID strings of the three cards, the stand-in chip and the error');
}


console.log('Part I-08: F36 category rail and per-row reference books');
{
  const C = await import('../src/workspace/logic/compare.js');
  const { riverside, edit } = await import('./forensics-fixture.mjs');
  const { defaultFieldSettings } = await import('../src/analysis/forensics/diff.js');
  const { default: imex } = await import('../src/i18n/ws/imex.js');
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
  const need = ['ws.imx.cat_title', 'ws.imx.cat_compare', 'ws.imx.cat_new', 'ws.imx.cat_always', 'ws.imx.cat_note', 'ws.imx.cat_viewer', 'ws.imx.bk_note', 'ws.imx.bk_pick', 'ws.imx.bk_row', 'ws.imx.bk_components', 'ws.imx.bk_materials', 'ws.imx.bk_sets', 'ws.imx.bk_calendars', 'ws.imx.bk_centres', 'ws.imx.bk_fields'];
  ok(need.every(k => imex.en[k] && imex.id[k]), 'EN + ID strings of the rail and the book table');
}

console.log('Part I-03: import from text');
{
  const T = await import('../src/workspace/logic/importText.js');
  const { default: imex } = await import('../src/i18n/ws/imex.js');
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
  eq(['04/01/27', '31/13/27', '29/02/27', '29/02/28', '2027-01-04', '1/2/27'].map(s => T.parseDate(s, 'DMY')), ['2027-01-04', null, null, '2028-02-29', '2027-01-04', '2027-02-01'], 'parseDate: real calendar dates only, ISO always');
  eq([T.parseDate('04/01/27', 'MDY'), T.parseDate('27/01/04', 'YMD'), T.parseDate('27/13/04', 'DMY')], ['2027-04-01', '2027-01-04', null], 'the date order decides');
  const map = T.guessTargets(P0.headers), P = T.plan(base, P0.body, map, { order: 'DMY', ctx });
  eq(P.rows.map(r => r.status), ['new', 'new', 'update', 'new', 'error', 'error'], 'review: new, new, update (existing id), new, two rows with errors');
  eq(P.counts, { rows: 6, ready: 4, errors: 2, new: 3, update: 1, same: 0 }, 'counts');
  ok(P.rows[4].errors[0] === "Start '31/13/27' is not a D-M-Y date", 'the bad date is named as in the mock: ' + P.rows[4].errors[0]);
  ok(P.rows[5].errors.some(e => e === 'Predecessor NOPE is unknown') && P.rows[5].errors.some(e => e === 'Resource GHOST is unknown'), 'an unknown predecessor and an unknown resource are listed with the row');
  ok(/^name .*→Renamed, dur \d+→6$/.test(P.rows[2].note), 'the update names what changes: ' + P.rows[2].note);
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
  const need = ['ws.imx.tx_title', 'ws.imx.tx_s1', 'ws.imx.tx_s2', 'ws.imx.tx_s3', 'ws.imx.tx_import', 'ws.imx.tx_empty', 'ws.imx.tx_map_err', 'ws.imx.tx_viewer', 'ws.imx.tx_t_skip', 'ws.imx.tx_t_id', 'ws.imx.tx_t_res'];
  ok(need.every(k => imex.en[k] && imex.id[k]), 'EN + ID strings of the dialog');
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
