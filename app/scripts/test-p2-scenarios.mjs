// P2: the three-scenario workflow driven by reference books (REF-005) and multi-currency (FIN-006), hand-computed on small synthetic projects.
// Spider doc statements this follows (PRD 9.1, 13.1, 8.4): the three versions may differ in durations, volumes, productivities and costs; optimistic / most
// likely / pessimistic reference books drive them; currencies are cost components with unit-cost multipliers, which the product exports.
// No Spider export that carries three scenario versions or CostCur values is available, so nothing here is claimed as "same as Spider" beyond those statements.
//
// Usage: npm run test:p2-scenarios
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import { variantProject, evaluate, threeVersions, scenOf, setRate, setVol } from '../src/workspace/logic/riskScenarios.js';
import { generateFromBooks, bookPreview, goalSummary } from '../src/workspace/logic/riskVersions.js';
import * as NB from '../src/workspace/logic/normBooks.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as FN from '../src/workspace/logic/finance.js';
import * as C from '../src/workspace/logic/costModel.js';
import { projectTables } from '../src/workspace/logic/tableExport.js';
import { executeCommand } from '../src/workspace/logic/cmdRef.js';
import { scenarioTrendPanel } from '../src/workspace/logic/ganttPanes.js';
import { finishTriples } from '../src/workspace/logic/riskScenarios.js';
import { createStore } from '../src/projects/store.js';
import { spiderToProject, projectToSpiderJSON } from '../src/io/spider.js';
import { build, act } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + (Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b} +/- ${tol}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// N1 -> N2 -> N3 on a 5-day week, 8 h days. N1 moves 1280 m3 with 2 EXC at 40 m3/h: 1280 / (40 x 2) = 16 h = 2 d. EXC costs 100 a day, LAB 50.
//   ML: 2 + 4 + 3 = 9 wd; cost N1 2 x (2 x 100) = 400, N2 4 x 50 = 200, N3 3 x 100 = 300 = 900.
function base() {
  const E0 = E.buildConstruction(), act = (id, dur, preds, req) => ({ id, name: id, dur, preds, req, cal: 'wd5' });
  let p = { ...E0, name: 'P2 sample', resources: [{ id: 'EXC', name: 'Excavator', cap: 5, rate: 100 }, { id: 'LAB', name: 'Labour', cap: 5, rate: 50 }], dayCost: 0,
    activities: [act('N1', 2, [], { EXC: 2 }), act('N2', 4, [{ id: 'N1', type: 'FS', lag: 0 }], { LAB: 1 }), act('N3', 3, [{ id: 'N2', type: 'FS', lag: 0 }], { EXC: 1 })], ext: undefined };
  p = RM.setAssignment(p, 'N1|r|EXC', { typeKey: 'ZEM_EX', unit: 'm3', prod: 40 }).project;
  return RM.setVolume(p, 'N1', 1280, 'm3').project;
}
const prodBook = (code, v) => NB.newBook({ code, kind: 'productivity', rows: [{ key: 'ZEM_EX', value: v, unit: 'm3/h' }] });
const costBook = (code, rows) => NB.newBook({ code, kind: 'unitcost', rows: rows.map(([key, value]) => ({ key, value, unit: 'per day' })) });
const durs = (p) => p.activities.map(a => a.dur);
const rateIds = (p) => p.resources.map(r => r.rate);

await t('the sample project: 9 wd and 900 (hand computed)', () => {
  const p = base(), e = evaluate(p);
  eq([e.wd, e.cost, durs(p)], [9, 900, [2, 4, 3]], 'ML 9 wd, cost 400 + 200 + 300');
  eq(RM.volumeOf(p, 'N1').vol, 1280, 'N1 volume 1280 m3');
});

await t('a unit-cost book sets the resource rates (per day), by resource id', () => {
  const p = base(), r = NB.applyUnitCosts(p, costBook('OPT-COST', [['EXC', 80], ['LAB', 40], ['GHOST', 9]]));
  eq(r.problems, [], 'the book passes the gate');
  eq(rateIds(r.project), [80, 40], 'EXC 100 -> 80, LAB 50 -> 40');
  eq(r.rows.map(x => [x.res, x.before, x.after]), [['EXC', 100, 80], ['LAB', 50, 40]], 'the diff');
  eq(r.unmatched.map(x => [x.key, x.reason]), [['GHOST', 'no_resource']], 'a key with no resource is reported, not silently dropped');
  eq(rateIds(p), [100, 50], 'the open project is not mutated');
  eq(NB.applyUnitCosts(p, prodBook('X', 1)).problems.map(x => x.code), ['not_applicable'], 'a productivity book is not a unit-cost book');
});

await t('three books, three versions: finish and cost (hand computed)', () => {
  const p = base();
  // opt: unit-cost book EXC 80 / LAB 40, volume x 0.5, duration x 0.5.
  //   N1 volume 640 -> 640 / (40 x 2) = 8 h = 1 d; x 0.5 = 0.5 -> 1 (never 0 for work). N2 4 x 0.5 = 2. N3 3 x 0.5 = 1.5 -> 2.  Finish 1 + 2 + 2 = 5 wd.
  //   Cost N1 1 x (2 x 80) = 160, N2 2 x 40 = 80, N3 2 x 80 = 160 = 400.
  // pes: productivity book 20 m3/h, volume x 1.25, cost x 1.5, duration x 1.4 (only what the norm drives is scaled, as for any productivity book).
  //   N1 at 20 m3/h: 1280 / 40 = 32 h = 4 d; volume 1600 -> 1600 / 40 = 40 h = 5 d; x 1.4 = 7 d. N2 and N3 keep 4 and 3.  Finish 7 + 4 + 3 = 14 wd.
  //   Rates EXC 150, LAB 75: N1 7 x (2 x 150) = 2100, N2 4 x 75 = 300, N3 3 x 150 = 450 = 2850.
  const g = generateFromBooks(p, { opt: { book: costBook('OPT-COST', [['EXC', 80], ['LAB', 40]]), vol: 0.5, mult: 0.5 }, pes: { book: prodBook('PES', 20), vol: 1.25, cost: 1.5, mult: 1.4 } });
  eq(g.problems, [], 'books pass the gate');
  const v = Object.fromEntries(['opt', 'exp', 'pes'].map(w => [w, variantProject(g.project, w)]));
  eq([durs(v.opt), durs(v.exp), durs(v.pes)], [[1, 2, 2], [2, 4, 3], [7, 4, 3]], 'durations of the three versions');
  eq([rateIds(v.opt), rateIds(v.exp), rateIds(v.pes)], [[80, 40], [100, 50], [150, 75]], 'resource rates of the three versions');
  eq([RM.volumeOf(v.opt, 'N1').vol, RM.volumeOf(v.exp, 'N1').vol, RM.volumeOf(v.pes, 'N1').vol], [640, 1280, 1600], 'volumes of the three versions');
  const three = threeVersions(g.project);
  eq(['opt', 'exp', 'pes'].map(w => [three[w].wd, three[w].cost]), [[5, 400], [9, 900], [14, 2850]], 'finish (wd) and cost of the three versions');
  eq(g.changed, { opt: ['N1', 'N2', 'N3'], pes: ['N1'] }, 'activities whose duration moved');
  eq(g.rates, { opt: ['EXC', 'LAB'], exp: [], pes: ['EXC', 'LAB'] }, 'resources whose rate moved');
  const gs = goalSummary(three, 'P2');
  eq([gs.time.wd, gs.range.wd, gs.cost.amount], [4, 5, 500], 'buffers: time ML - OPT 4 wd, range PES - ML 5 wd, cost ML - OPT 500');
  eq(bookPreview(p, { opt: { book: costBook('OPT-COST', [['EXC', 80]]), vol: 0.5, mult: 0.5 }, pes: {} }, 'N1').map(x => [x.which, x.before, x.after]), [['opt', 2, 1], ['exp', 2, 2], ['pes', 2, 2]], 'preview of one activity');
  eq([scenOf(g.project).opt.rates, scenOf(g.project).pes.vols.N1], [{ EXC: 80, LAB: 40 }, { vol: 1600, unit: 'm3' }], 'the overrides are kept in ext.F60');
});

await t('a volume factor on an activity with no productivity scales its duration with the volume (assumed)', () => {
  let p = base(); p = RM.setVolume(p, 'N2', 100, 'm3').project; // N2 has a volume but its LAB assignment has no productivity
  const g = generateFromBooks(p, { opt: { vol: 0.5 }, pes: { vol: 2 } }), v = (w) => variantProject(g.project, w);
  eq([durs(v('opt')), durs(v('pes'))], [[1, 2, 3], [4, 8, 3]], 'N1 recomputed from hours (640 / 80 = 8 h = 1 d; 2560 / 80 = 32 h = 4 d); N2 4 x 0.5 = 2 and 4 x 2 = 8; N3 has no volume');
  eq([RM.volumeOf(v('opt'), 'N2').vol, RM.volumeOf(v('pes'), 'N2').vol], [50, 200], 'N2 volumes');
});

await t('a bad book is reported, nothing is generated from it; a finished activity is history', () => {
  const p = base();
  eq(generateFromBooks(p, { opt: { book: { ...costBook('X', [['EXC', 1]]), code: '' } } }).problems.map(x => x.which), ['opt'], 'bad unit-cost book');
  eq(generateFromBooks(p, { pes: { book: NB.newBook({ code: 'CAL', kind: 'calendar', rows: [{ key: 'wd5', value: 8, unit: 'h/day' }] }) } }).problems.map(x => [x.which, x.code]), [['pes', 'not_applicable']], 'a calendar book does not drive a scenario');
  const done = { ...p, activities: p.activities.map(a => (a.id === 'N1' ? { ...a, status: 'Complete' } : a)) };
  const g = generateFromBooks(done, { opt: { vol: 0.5, mult: 0.5 } });
  eq(durs(variantProject(g.project, 'opt')), [2, 2, 2], 'N1 is complete and stays 2; N2 and N3 x 0.5 (4 -> 2, 3 -> 1.5 -> 2)');
  const same = generateFromBooks(p, { opt: { mult: 1, cost: 1, vol: 1 }, pes: { mult: 1 } });
  eq([same.changed.opt, same.changed.pes, same.rates.opt], [[], [], []], 'x 1.00 everywhere changes nothing');
  const ml = generateFromBooks(p, { exp: { book: costBook('ML-COST', [['EXC', 120]]) } });
  eq([rateIds(ml.project), ml.rates.exp], [[120, 50], ['EXC']], 'a unit-cost book on the most likely row is applied to the open version');
});

await t('finished work is history: no factor and no book re-prices it (cost factor, unit-cost book)', () => {
  const done = { ...base(), activities: base().activities.map(a => (a.id === 'N1' ? { ...a, status: 'Complete' } : a)) };
  // N1 stays 2 x (2 x 100) = 400 in every version. opt: cost x 0.5 -> N2 4 x 25 = 100, N3 3 x 50 = 150 = 650. pes: cost x 2 -> N2 4 x 100 = 400, N3 3 x 200 = 600 = 1400.
  const g = generateFromBooks(done, { opt: { cost: 0.5 }, pes: { cost: 2 } }), three = threeVersions(g.project);
  eq(['opt', 'exp', 'pes'].map(w => three[w].cost), [650, 900, 1400], 'cost of the three versions with N1 complete');
  eq(['opt', 'exp', 'pes'].map(w => finishTriples(g.project).acts.N1.cost[{ opt: 'o', exp: 'ml', pes: 'p' }[w]]), [400, 400, 400], 'N1 cost in the three-point table');
  // a unit-cost book on pes (EXC 200, LAB 100): N1 400, N2 4 x 100 = 400, N3 3 x 200 = 600 = 1400
  const b = threeVersions(generateFromBooks(done, { pes: { book: costBook('PES-COST', [['EXC', 200], ['LAB', 100]]) } }).project);
  eq(b.pes.cost, 1400, 'unit-cost book: N1 not re-priced');
});

await t('rates the scenario does not change are not touched or rounded', () => {
  const p = base(); p.resources = [{ id: 'EXC', name: 'Excavator', cap: 5, rate: 10.125 }, { id: 'LAB', name: 'Labour', cap: 5, rate: 100 / 3 }];
  const g = generateFromBooks(p, { opt: { mult: 0.5 }, pes: { mult: 2 } });
  eq([g.rates, scenOf(g.project).opt.rates, scenOf(g.project).pes.rates], [{ opt: [], exp: [], pes: [] }, {}, {}], 'a duration-only scenario has no rate overrides');
  const q = base(); q.resources = [{ id: 'EXC', name: 'Excavator', cap: 5, rate: 100.456 }, { id: 'LAB', name: 'Labour', cap: 5, rate: 50 }];
  eq(scenOf(generateFromBooks(q, { pes: { cost: 2 } }).project).pes.rates, { EXC: 200.91, LAB: 100 }, 'a scaled rate is rounded to cents (assumed)');
});

await t('the cost factor also scales the indirect day cost (REF-005); factor 1 or no day cost leaves it alone', () => {
  // dayCost 10 a working day, 9 wd in every version, own cost 900. opt: cost x 0.5 -> 450 + 5 x 9 = 495. pes: cost x 2 -> 1800 + 20 x 9 = 1980. ml: 900 + 90 = 990.
  const p = { ...base(), dayCost: 10 }, g = generateFromBooks(p, { opt: { cost: 0.5 }, pes: { cost: 2 } }), three = threeVersions(g.project);
  eq(['opt', 'exp', 'pes'].map(w => three[w].cost), [495, 990, 1980], 'cost of the three versions with a day cost');
  eq(['opt', 'exp', 'pes'].map(w => variantProject(g.project, w).dayCost), [5, 10, 20], 'the variant projects carry the scaled day cost (the saved CODE_opt / _pes versions)');
  eq(scenOf(generateFromBooks(p, { opt: { mult: 0.5 }, pes: { mult: 2 } }).project).opt.dayCost == null, true, 'a duration-only scenario keeps the ML day cost');
  eq(scenOf(generateFromBooks(base(), { pes: { cost: 2 } }).project).pes.dayCost == null, true, 'no day cost on the project: nothing to scale');
  eq(variantProject(generateFromBooks({ ...p, dayCost: 10.555 }, { pes: { cost: 2 } }).project, 'pes').dayCost, 21.11, 'a scaled day cost is rounded to cents (assumed, like the rates)');
});

await t('the scenario project references of the proj header (Pes / Exp / Opt Code, Ver, Path) are read on import and written on export (REF-005)', () => {
  // values of probe cpm_v2_check 1km_road raw/proj.txt (the SDPM versions are linked projects 1km_road_opt / _exp / _pes, version 2)
  const PATH = 'C:\\Program Files (x86)\\English Spider\\Professional\\Projects', refs = { PesCode: '1km_road_pes', PesVer: '2', PesPath: PATH, ExpCode: '1km_road_exp', ExpVer: '2', ExpPath: PATH, OptCode: '1km_road_opt', OptVer: '2', OptPath: PATH };
  const src = build({ acts: [act('A', 16)] }), withRefs = { ...src, project: { ...src.project, ...refs } };
  eq(spiderToProject(withRefs).project.spiderRefs, refs, 'all nine references are kept on the imported project');
  eq(spiderToProject(src).project.spiderRefs, undefined, 'a file without them leaves the project without the field');
  const out = JSON.parse(projectToSpiderJSON(spiderToProject(withRefs).project, null, { day0: '2024-01-01' }).replace(/^\uFEFF/, '')).project;
  eq(Object.fromEntries(Object.keys(refs).map(k => [k, out[k]])), refs, 'the export writes them back unchanged');
  eq(Object.keys(JSON.parse(projectToSpiderJSON(spiderToProject(src).project, null, { day0: '2024-01-01' }).replace(/^\uFEFF/, '')).project).some(k => /^(Pes|Exp|Opt)/.test(k)), false, 'no references to write: none are invented');
  // ASSUMED: nothing matches or loads the linked projects; the app keeps the references so a re-export does not lose the link to the Spider scenario projects
});

await t('a duration is rounded once: volume factor and duration factor on a volume without productivity', () => {
  let p = base(); p = RM.setVolume({ ...p, activities: p.activities.map(a => (a.id === 'N2' ? { ...a, dur: 5 } : a)) }, 'N2', 100, 'm3').project;
  // N2 5 d x 0.5 (volume) x 0.5 (duration) = 1.25 -> 1 (not 2.5 -> 3, 1.5 -> 2)
  eq(durs(variantProject(generateFromBooks(p, { opt: { vol: 0.5, mult: 0.5 } }).project, 'opt'))[1], 1, 'N2 in opt');
});

await t('a cost-only scenario shows on the Gantt trend layer', () => {
  const g = generateFromBooks(base(), { opt: { cost: 0.8 }, pes: { cost: 1.5 } });
  ok(scenarioTrendPanel(g.project).series, 'the trend panel has its series');
});

await t('the three versions are saved through the version store and come back with the same finish and cost', async () => {
  const api = createStore({ E, storage: mem(), fetchText: async () => '' });
  const proj = await api.createProject({ from_template: 'blank' }), cut = proj.cutoffs[0];
  const g = generateFromBooks(base(), { opt: { book: costBook('OPT-COST', [['EXC', 80], ['LAB', 40]]), vol: 0.5, mult: 0.5 }, pes: { book: prodBook('PES', 20), vol: 1.25, cost: 1.5, mult: 1.4 } });
  const labels = { opt: 'P2_opt', exp: 'P2_exp', pes: 'P2_pes' }, ids = {};
  let day = 20;
  for (const w of ['opt', 'exp', 'pes']) { const c = await api.saveVersion(cut.id, { project: variantProject(g.project, w), label: labels[w], cutoff_date: '2030-01-' + (day++) }); ids[w] = c.id; }
  const back = {};
  for (const w of ['opt', 'exp', 'pes']) { back[w] = (await api.loadVersion(ids[w])).project; const e = evaluate(back[w]); back[w].r = [e.wd, e.cost]; }
  eq([back.opt.r, back.exp.r, back.pes.r], [[5, 400], [9, 900], [14, 2850]], 'reloaded versions: finish and cost');
  eq([RM.volumeOf(back.opt, 'N1').vol, RM.volumeOf(back.pes, 'N1').vol, back.pes.resources.map(r => r.rate), back.opt.ext && back.opt.ext.F60], [640, 1600, [150, 75], undefined], 'volumes and rates are stored in the version, no scenario data inside it');
  eq((await api.projects()).find(p => p.id === proj.id).cutoffs.filter(c => /^P2_/.test(c.label)).map(c => c.label), ['P2_opt', 'P2_exp', 'P2_pes'], 'three labelled versions in the project');
});

// ================================================================================================================== currencies
const fund = () => ({ ...FN.normalizeFunding(null), base: 'BRL', reporting: 'BRL', reportDate: '2009-06-22', currencies: [
  { id: 'U1', code: 'EUR', symbol: '€', name: 'Euro', usedFor: '', rates: [{ date: '2009-05-11', rate: 2.8 }, { date: '2009-06-22', rate: 2.7364 }] },
  { id: 'U2', code: 'GBP', symbol: '£', name: 'Pound', usedFor: '', rates: [{ date: '2024-07-15', rate: 4 }] }] });

await t('conversion round-trips, through the base and across two currencies, at any rate date', () => {
  const m = fund(), cv = (a, f, to, d) => FN.convert(a, f, to, d, m.currencies, 'BRL').amount;
  near(cv(1000, 'EUR', 'BRL', '2009-06-22'), 2736.4, 1e-9, '1000 EUR = 2,736.40 BRL at 2.7364');
  near(cv(1000, 'EUR', 'BRL', '2009-05-20'), 2800, 1e-9, 'the rate in force on 20/05/2009 is the one dated 11/05/2009');
  for (const d of ['2009-01-01', '2009-05-11', '2009-06-22', '2024-07-15']) {
    near(cv(cv(1000, 'EUR', 'BRL', d), 'BRL', 'EUR', d), 1000, 1e-9, 'EUR -> BRL -> EUR at ' + d);
    near(cv(cv(1234.56, 'EUR', 'GBP', d), 'GBP', 'EUR', d), 1234.56, 1e-9, 'EUR -> GBP -> EUR at ' + d);
  }
  near(cv(100, 'GBP', 'EUR', '2009-06-22'), 100 * 4 / 2.7364, 1e-9, 'cross rate through the base: 146.18');
});

await t('base-currency selection re-expresses every rate: all conversions are unchanged', () => {
  const m = fund(), r = FN.setBase(m, 'EUR', 'BRL');
  ok(r.ok && r.model.base === 'EUR', 'EUR becomes the base');
  eq(r.model.currencies.map(c => c.code).sort(), ['BRL', 'GBP'], 'the old base is a currency now; the new base is not a row');
  const brl = r.model.currencies.find(c => c.code === 'BRL');
  near(brl.rates[0].rate, 1 / 2.8, 1e-12, 'BRL = 1 / 2.8 EUR on 11/05/2009'); near(brl.rates[1].rate, 1 / 2.7364, 1e-12, 'BRL = 1 / 2.7364 EUR on 22/06/2009');
  for (const d of ['2009-01-01', '2009-05-11', '2009-05-20', '2009-06-22', '2024-07-15', '2030-01-01']) {
    for (const [a, b] of [['EUR', 'BRL'], ['BRL', 'GBP'], ['GBP', 'EUR']]) {
      const was = FN.convert(1000, a, b, d, m.currencies, 'BRL').amount, now = FN.convert(1000, a, b, d, r.model.currencies, 'EUR').amount;
      near(now, was, 1e-9, a + ' -> ' + b + ' at ' + d + ' is unchanged by the new base');
    }
  }
  const back = FN.setBase(r.model, 'BRL', 'EUR');
  ok(back.ok && back.model.base === 'BRL', 'and back to BRL');
  const eur = back.model.currencies.find(c => c.code === 'EUR');
  near(eur.rates.find(x => x.date === '2009-05-11').rate, 2.8, 1e-12, 'EUR 2.8 again'); near(eur.rates.find(x => x.date === '2009-06-22').rate, 2.7364, 1e-12, 'EUR 2.7364 again');
  eq(FN.setBase(m, 'XXX', 'BRL').ok, false, 'an unknown currency cannot become the base');
  eq(FN.setBase(m, 'BRL', 'BRL').model.currencies.map(c => c.code), ['EUR', 'GBP'], 'the base itself: nothing changes');
});

await t('export as multipliers: a foreign-currency component carries its rate to the base (assumed reading, flagged)', () => {
  const m = fund(), cost = C.normalizeModel({ components: [
    { id: 'C1', code: 'FEUR', name: 'Funding EUR', unitCost: -1, funding: true, currency: 'EUR' },
    { id: 'C2', code: 'RGBP', name: 'Rent GBP', unitCost: 1, currency: 'GBP' },
    { id: 'C3', code: 'LOC', name: 'Local', unitCost: 2, currency: '' },
    { id: 'C4', code: 'IMP', name: 'Imported', unitCost: -3.234, currency: 'EUR' },
    { id: 'C5', code: 'XXX', name: 'Unknown', unitCost: 1, currency: 'JPY' },
    { id: 'TD', code: 'TD', name: 'Time', unitCost: 0, system: 'td' }] });
  const x = FN.exportMultipliers(cost, 'BRL', m.currencies, '2009-06-22'), by = Object.fromEntries(x.map(r => [r.comp, r]));
  eq(x.map(r => r.comp), ['C1', 'C2', 'C3', 'C4', 'C5'], 'system components are not exported as currencies');
  near(by.C1.multiplier, -2.7364, 1e-12, 'funding EUR: -1 x 2.7364'); near(by.C2.multiplier, 4, 1e-12, 'GBP: before its first dated rate the first one applies: 4');
  eq([by.C3.multiplier, by.C3.rate], [2, 1], 'a base-currency component keeps its unit cost');
  eq([by.C4.multiplier, by.C4.kept], [-3.234, true], 'a unit cost that is not +-1 is already a Spider multiplier: kept as is, and flagged');
  ok(by.C5.error && by.C5.multiplier == null, 'a currency with no rate is an error row, never a guessed multiplier');
  near(1000 * by.C1.multiplier / FN.convert(1000, 'EUR', 'BRL', '2009-06-22', m.currencies, 'BRL').amount, -1, 1e-12, 'round trip: amount x multiplier = the converted amount');
  const p = { ...base(), ext: { F32: cost, F64: m } }, tb = projectTables(p, null, '2009-06-22').costs;
  eq(tb.cols.slice(0, 3), ['Component', 'Code', 'Currency'], 'the export table');
  eq(tb.rows.map(r => [r[1], r[2], r[5]]), [['FEUR', 'EUR', -2.7364], ['RGBP', 'GBP', 4], ['LOC', 'BRL', 2], ['IMP', 'EUR', -3.234], ['XXX', 'JPY', '']], 'code, currency and exported multiplier per component');
});

await t('rates are deterministic and versioned with the project', async () => {
  const m = fund(), shuffled = { ...m, currencies: m.currencies.map(c => ({ ...c, rates: c.rates.slice().reverse() })) };
  eq(FN.rateAt(shuffled.currencies[0], '2009-06-22', 'BRL'), FN.rateAt(m.currencies[0], '2009-06-22', 'BRL'), 'the order the rates are stored in does not matter');
  const api = createStore({ E, storage: mem(), fetchText: async () => '' });
  const proj = await api.createProject({ from_template: 'blank' });
  const c = await api.saveVersion(proj.cutoffs[0].id, { project: { ...base(), ext: { F64: m } }, label: 'with rates', cutoff_date: '2030-02-01' });
  eq((await api.loadVersion(c.id)).project.ext.F64, m, 'the currency table (base, reporting currency, dated rates) comes back unchanged from a saved version');
});

await t('the costs table is read at the report date through Copy as new document', () => {
  const m = { ...fund(), reportDate: '' }, cost = C.normalizeModel({ components: [{ id: 'C1', code: 'FEUR', name: 'Funding EUR', unitCost: -1, funding: true, currency: 'EUR' }] });
  const p = { ...base(), ext: { F32: cost, F64: m } }, r = executeCommand('PROJTABDOCCOPY', ['costs'], { project: p, cpm: null, startISO: '2010-01-01' });
  ok(Object.values(r.doc.rows[0]).includes(-2.7364), 'multiplier -2.7364, the rate in force on 2010-01-01');
});

// real Spider exports: none carries three scenario versions or CostCur values on this machine
if (!process.env.AIRL_SPIDER_DIR || !fs.existsSync(process.env.AIRL_SPIDER_DIR)) console.log('  SKIP real-export gate: AIRL_SPIDER_DIR not set, and no export with Opt / Pes versions or CostCur values is known');

console.log(`\ntest-p2-scenarios: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
