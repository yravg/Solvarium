// DSH step 1: the widget description (describe.js), the catalogue (catalogue.js), the query evaluator (query.js) and the ext.DASH
// converter (convert.js). Node, no browser. Every value is checked against the existing builder it reuses, on the construction demo.
// Usage: node scripts/test-dashboard.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { normalizeDescription, FORM_KEYS, SOURCE_KEYS } from '../src/dashboard/describe.js';
import { FORMS, CATALOGUE, searchCatalogue } from '../src/dashboard/catalogue.js';
import { evaluateQuery } from '../src/dashboard/query.js';
import { toDescription, fromDescription, boardDescriptions } from '../src/dashboard/convert.js';
import { costPanel, workloadPanel, evaPanel, bucketize } from '../src/analysis/gantt/resource.js';
import { materialPanel, cashFlowPanel, earnedSeries } from '../src/workspace/logic/ganttPanes.js';
import { materialSeries } from '../src/workspace/logic/materials.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import { emptyFunding, addTranche } from '../src/workspace/logic/finance.js';
import { runHealth, dcmaCounts, dcmaCoreFindings } from '../src/agent/dcma.js';
import { progressPct } from '../src/analysis/gantt/progress.js';
import * as DC from '../src/workspace/logic/dashboardCompose.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-6, m + ' (' + a + ' vs ' + b + ')'); n++; };
const here = dirname(fileURLToPath(import.meta.url));
const START = '2024-07-15', DAY0 = Date.UTC(2024, 6, 15);
const vals = (s) => s.pts.map(q => q.v);

// ---------------------------------------------------------------- the construction demo (Riverside) with a cost plan, materials, funding and progress
const base = E.buildConstruction();
const F59 = { v: 1, materials: [{ id: 'M1', code: 'CON', name: 'Concrete', unit: 'm3', type: 'consumable', opening: 50 }, { id: 'M2', code: 'STL', name: 'Steel', unit: 't', type: 'consumable', opening: 10 }],
  entries: [{ id: 'N1', kind: 'activity', obj: 'A5', mat: 'M1', mode: 'fixed', qty: 40, timing: 'even' }, { id: 'N2', kind: 'activity', obj: 'A9', mat: 'M1', mode: 'fixed', qty: 60, timing: 'start' },
    { id: 'N3', kind: 'activity', obj: 'A11', mat: 'M2', mode: 'fixed', qty: 25, timing: 'finish' }],
  deliveries: [{ id: 'D1', mat: 'M1', date: '2024-08-20', qty: 80 }, { id: 'D2', mat: 'M2', date: '2024-09-10', qty: 30 }] };
let fund = emptyFunding();
for (const [date, amount] of [['2024-07-15', 200], ['2024-09-02', 300], ['2024-10-15', 250]]) fund = addTranche(fund, { date, amount }).model;
const plain = { ...base, ext: {} };
const P = { ...base, ext: { F59, F64: { ...fund, limit: { amount: 0, period: 'month' } } } };
const cpm = E.solveCPM(P);
// the app's cost plan on this demo is the resource-rated fallback (analysis/timecost/costs.js pricedOrRated: units x rate x days / 1000);
// the same amounts go in here as lump sums through the real priceProject, so the evaluator and the builders read one real cost plan
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const priced = priceProject(P, cpm, { ...emptyInputs(), lumpSums }, null).per;
const BAC = P.activities.reduce((s, a) => s + (priced[a.id] ? (priced[a.id].td || 0) + (priced[a.id].fixed || 0) : 0), 0);
const ctx = { priced, startIso: START, day0: DAY0 };
const q = (o) => ({ period: 'day', cumulative: false, ...o });
ok(BAC > 0, 'the demo has a cost plan (BAC ' + BAC.toFixed(1) + ')');

console.log('describe: a description is validated at the trust boundary');
{
  const good = { v: 1, id: 'w1', title: 'Cost', form: 'histogram', query: { source: 'cost', period: 'week', cumulative: false }, options: { followFilters: true } };
  const r = normalizeDescription(good);
  ok(r.ok, 'a minimal description normalizes');
  eq(r.value.query.period, 'week', 'the period stays');
  eq(FORM_KEYS.length, 33, '33 render-form keys: 25 + the 5 DFS-031 dense forms + 3 AUTO-DASH forms (F06 baseline overlay is a query option, not a form)');
  eq(SOURCE_KEYS.length, 16, '16 query sources (AD-60 bridge, AD-61 register)');
  const bad = (x, why) => { const o = normalizeDescription(x); ok(!o.ok && typeof o.error === 'string' && o.error.includes(why), 'refused: ' + why + ' (got ' + o.error + ')'); };
  bad(null, 'object'); bad('x', 'object'); bad([], 'object');
  bad({ ...good, v: 2 }, 'version');
  bad({ ...good, id: '' }, 'id');
  bad({ ...good, form: 'radar' }, "unknown form 'radar'");
  bad({ ...good, query: { ...good.query, source: 'ledger' } }, "unknown source 'ledger'");
  bad({ ...good, query: { ...good.query, period: 'year' } }, "unknown period 'year'");
  bad({ ...good, query: { ...good.query, split: 'cake' } }, "unknown split 'cake'");
  bad({ ...good, query: { ...good.query, owner: { type: 'galaxy' } } }, "unknown owner type 'galaxy'");
  bad({ ...good, query: { ...good.query, spend: 'theft' } }, "unknown spend 'theft'");
  bad({ ...good, catalogue: 'C99' }, "unknown catalogue row 'C99'");
  bad({ ...good, catalogue: { toString: () => 'C01' } }, 'unknown catalogue row'); // only a string names a row
  bad({ ...good, query: null }, 'query');
  const raw = { Diag: { Style: 64, nested: [1, { x: 'y' }] } };
  const big = normalizeDescription({ ...good, title: 'T'.repeat(5000), junk: 1, query: { ...good.query, extra: 2, raw, measure: 'm'.repeat(500), ids: Array.from({ length: 500 }, (_, i) => 'R' + i) },
    options: { decimals: 99, height: 99999, junk: 3, thresholds: [{ at: 0.95, below: 'red' }, { at: 'x', below: 'red' }, { at: 1, above: 'purple' }], colors: { main: '#123456', bad: 'javascript:alert(1)' }, followFilters: 'yes' },
    layout: { x: 11, y: -4, w: 40, h: 0, z: 9 } }).value;
  eq(big.title.length, 120, 'title capped at 120 characters');
  ok(!('junk' in big) && !('extra' in big.query) && !('junk' in big.options) && !('z' in big.layout), 'unknown keys are dropped (top level, query, options, layout)');
  eq(big.query.raw, raw, 'query.raw is kept as-is');
  eq(big.query.measure.length, 64, 'measure capped at 64');
  eq(big.query.ids.length, 200, 'ids capped at 200');
  eq([big.options.decimals, big.options.height], [6, 800], 'decimals and height clamped');
  eq(big.options.thresholds, [{ at: 0.95, below: 'red' }], 'a threshold without a number or with an unknown colour is dropped');
  eq(big.options.colors, { main: '#123456' }, 'only #rrggbb colours stay');
  eq(big.options.followFilters, true, 'followFilters is a boolean');
  eq(big.layout, { x: 0, y: 0, w: 12, h: 1 }, 'layout clamped to the 12-column grid (x + w <= 12)');
  eq(normalizeDescription({ ...good, layout: { x: 9, y: 2, w: 6, h: 4 } }).value.layout, { x: 6, y: 2, w: 6, h: 4 }, 'a tile that would overflow the grid moves left');
  eq(normalizeDescription(r.value).value, r.value, 'normalize is idempotent');
}

console.log('catalogue: 34 forms, 54 rows, every row normalizes, statuses equal the PRD');
{
  eq(FORMS.map(f => f.id), Array.from({ length: 34 }, (_, i) => 'F' + String(i + 1).padStart(2, '0')), 'forms F01..F26');
  eq(CATALOGUE.map(c => c.id), Array.from({ length: 54 }, (_, i) => 'C' + String(i + 1).padStart(2, '0')), 'rows C01..C54 (C44-C48: DFS-031, C49-C54: AUTO-DASH)');
  ok(FORMS.every(f => ['built', 'partial', 'new'].includes(f.status)), 'every form has a status built / partial / new');
  ok(FORMS.every(f => f.form === null ? f.id === 'F06' : FORM_KEYS.includes(f.form)), 'every form maps to a form key (F06 = the baseline overlay option)');
  eq(new Set(FORMS.filter(f => f.form).map(f => f.form)).size, 33, 'each form key once');
  for (const c of CATALOGUE) {
    const r = normalizeDescription(c.description);
    ok(r.ok, c.id + ' default description normalizes: ' + (r.error || ''));
    eq([r.value.catalogue, r.value.id], [c.id, c.id], c.id + ' description names its row');
    ok(['cost', 'resources', 'materials', 'cash', 'eva', 'risk', 'structure', 'controls', 'business'].includes(c.family), c.id + ' has a family');
  }
  eq(searchCatalogue('banana').map(c => c.id), ['C08'], 'search "banana" finds C08 (DSH-011)');
  ok(searchCatalogue('035').some(c => c.id === 'C01'), 'search by Spider Mode number 035 finds C01');
  ok(searchCatalogue('Mode 570').some(c => c.id === 'C17'), 'search "Mode 570" finds the cash flow');
  ok(searchCatalogue('workload').some(c => c.description.query.source === 'resource'), 'search by measure finds a resource row');
  eq(searchCatalogue('').length, 54, 'an empty search lists every row');
  const prd = join(here, '../../docs/requirements/dashboard.prd.md');
  if (!existsSync(prd)) console.log('  SKIP PRD status check (docs/ not checked out)');
  else {
    const md = readFileSync(prd, 'utf8'), row = (id) => md.split('\n').find(l => l.startsWith('| DSH-' + id + ' |'));
    const STATUS = { B: 'built', P: 'partial', M: 'new' };
    for (const f of FORMS) {
      const cells = row(f.id) ? row(f.id).split('|').map(s => s.trim()) : null;
      eq(f.status, cells ? STATUS[cells[3][0]] : 'new', f.id + ' status equals the PRD 6.1 table (F19-F26 are listed as added, i.e. new)');
    }
    for (const c of CATALOGUE.filter(x => x.id <= 'C43')) { const cells = row(c.id).split('|').map(s => s.trim()); eq(c.status, cells[cells.length - 2].replace(/\s*\(.*\)$/, ''), c.id + ' status equals the PRD table'); }
  }
}

console.log('query: cost equals the cost pane per period, buckets and cumulative add up');
{
  const day = evaluateQuery(P, cpm, q({ source: 'cost' }), ctx);
  eq(day.series.map(vals), [vals(costPanel(P, cpm, priced, false).series[0])], 'daily cost = costPanel per day');
  eq(vals(evaluateQuery(P, cpm, q({ source: 'cost', cumulative: true }), ctx).series[0]), vals(costPanel(P, cpm, priced, true).series[0]), 'daily cumulative = the S-curve pane');
  const total = vals(day.series[0]).reduce((s, v) => s + v, 0);
  near(total, BAC, 'daily cost sums to BAC');
  for (const period of ['week', 'month']) {
    const b = evaluateQuery(P, cpm, q({ source: 'cost', period }), ctx).series[0], ref = bucketize(vals(day.series[0]), 0, period, DAY0, 'hours');
    eq(b.pts.map(p => p.t), ref.map(r => r.t0), period + ': one point per bucket at its first day');
    b.pts.forEach((p, i) => near(p.v, ref[i].v, period + ' bucket ' + i + ' = the sum of its days'));
    near(vals(b).reduce((s, v) => s + v, 0), total, period + ' buckets sum to the daily total');
    const c = evaluateQuery(P, cpm, q({ source: 'cost', period, cumulative: true }), ctx).series[0];
    near(c.pts[c.pts.length - 1].v, total, period + ' cumulative last point = the total');
  }
  const pr = evaluateQuery(P, cpm, q({ source: 'cost', period: 'project' }), ctx).series[0];
  eq(pr.pts.length, 1, 'period project: one point'); near(pr.pts[0].v, total, 'period project = the total');
  const sp = evaluateQuery(P, cpm, q({ source: 'cost', split: 'costCentre' }), ctx);
  ok(sp.series.length === 1 && /cost centres/.test(sp.note), 'split without cost centres: the total and a note saying the split needs cost centres');
  eq(evaluateQuery(plain, cpm, q({ source: 'cost' }), { ...ctx, priced: null }), { series: [], unit: '', note: 'No costs entered (F42)' }, 'no cost plan: no series, a note');
  // Mode 035 shape: a Spider file with TOTAL / INDIRECT / DIRECT cost centres; TOTAL = INDIRECT + DIRECT at every period
  const acts = P.activities.filter(a => priced[a.id]);
  const fileRows = { costCenters: [{ Code: 'T', Name: 'TOTAL' }, { Code: 'I', Name: 'INDIRECT' }, { Code: 'D', Name: 'DIRECT' }],
    activitiesCenters: acts.flatMap((a, i) => { const tot = priced[a.id].total || priced[a.id].fixed || 10, ind = i % 3 ? tot * 0.25 : 0; return [{ OperCode: a.id, CentCode: 'T', Total: String(tot) }, { OperCode: a.id, CentCode: 'I', Total: String(ind) }, { OperCode: a.id, CentCode: 'D', Total: String(tot - ind) }]; }) };
  const SP = { ...P, spiderSource: { fileRows } };
  for (const period of ['day', 'week', 'month']) {
    const r = evaluateQuery(SP, cpm, q({ source: 'cost', split: 'costCentre', period }), ctx), by = Object.fromEntries(r.series.map(s => [s.name, vals(s)]));
    eq(Object.keys(by), ['TOTAL', 'INDIRECT', 'DIRECT'], period + ': one series per cost centre');
    by.TOTAL.forEach((v, i) => near(v, by.INDIRECT[i] + by.DIRECT[i], period + ' ' + i + ': TOTAL = INDIRECT + DIRECT'));
  }
}

console.log('query: banana (early and ALAP cumulative)');
{
  const r = evaluateQuery(P, cpm, q({ source: 'cost', cumulative: true, alap: true }), ctx);
  const early = r.series.find(s => /Early/.test(s.name)), late = r.series.find(s => /ALAP/.test(s.name));
  ok(early && late, 'two series: early and late (ALAP)');
  near(early.pts[early.pts.length - 1].v, BAC, 'early ends at BAC'); near(late.pts[late.pts.length - 1].v, BAC, 'late ends at BAC');
  ok(late.pts.every((p, i) => p.v <= early.pts[i].v + 1e-6), 'late never spends ahead of early');
  ok(late.pts.some((p, i) => p.v < early.pts[i].v - 1e-6), 'late spends later somewhere (the demo has float)');
  const w = evaluateQuery(P, cpm, q({ source: 'cost', cumulative: true, alap: true, period: 'week' }), ctx);
  near(w.series[1].pts[w.series[1].pts.length - 1].v, BAC, 'weekly late ends at BAC');
}

console.log('query: resource workload with cap equals the workload pane and bucketize');
{
  const win = Math.ceil(cpm.makespan);
  const one = evaluateQuery(P, cpm, q({ source: 'resource', ids: ['LAB'] }), ctx), ref = workloadPanel(P, cpm.usage, win, 'LAB', 'units', false);
  eq(vals(one.series[0]), vals(ref.series[0]), 'one resource per day = workloadPanel');
  ok(one.series[1].name === 'Capacity' && one.series[1].pts.every(p => p.v === ref.cap), 'the capacity line at the pane cap');
  const all = evaluateQuery(P, cpm, q({ source: 'resource' }), ctx);
  eq(vals(all.series[0]), vals(workloadPanel(P, cpm.usage, win, '', 'units', true).series[0]), 'no ids = the resource centre (all resources)');
  for (const mode of ['units', 'hours']) {
    const w = evaluateQuery(P, cpm, q({ source: 'resource', ids: ['LAB'], measure: mode, period: 'week' }), ctx), b = bucketize(vals(workloadPanel(P, cpm.usage, win, 'LAB', mode, false).series[0]), P.resources[0].cap, 'week', DAY0, mode);
    eq(vals(w.series[0]), b.map(x => x.v), mode + ': weekly = bucketize (peak for units, sum for hours)');
    eq(vals(w.series[1]), b.map(x => x.avail), mode + ': weekly capacity = bucketize avail');
  }
  const mem = evaluateQuery(P, cpm, q({ source: 'resource', split: 'member', ids: ['LAB', 'EXC'] }), ctx);
  eq(mem.series.map(s => s.name), ['Laborers', 'Excavators', 'Capacity'], 'split member: one series per resource');
  eq(evaluateQuery({ ...P, resources: [] }, cpm, q({ source: 'resource' }), ctx).note, 'No resources in this project', 'no resources: a note');
}

console.log('query: material stock, IN / OUT, cash, EVA equal their panes');
{
  const span = Math.max(1, Math.ceil(cpm.makespan)), mctx = makeCtx(P, cpm, START);
  eq(vals(evaluateQuery(P, cpm, q({ source: 'material', ids: ['M1'] }), ctx).series[0]), vals(materialPanel(P, mctx, 'M1', span).series[0]), 'M1 balance = materialPanel');
  eq(vals(evaluateQuery(P, cpm, q({ source: 'material' }), ctx).series[0]), vals(materialPanel(P, mctx, '', span).series[0]), 'all materials = materialPanel');
  const io = evaluateQuery(P, cpm, q({ source: 'material', ids: ['M1'], measure: 'inout' }), ctx), ms = materialSeries(F59, mctx, 'M1', span);
  eq([vals(io.series[0]), vals(io.series[1])], [ms.sup, ms.cons], 'IN / OUT = materialSeries supply / consumption');
  const wb = evaluateQuery(P, cpm, q({ source: 'material', ids: ['M1'], period: 'week' }), ctx).series[0], bal = vals(materialPanel(P, mctx, 'M1', span).series[0]);
  eq(vals(wb), bucketize(bal, 0, 'week', DAY0, 'hours').map(b => bal[b.t1 - 1]), 'weekly stock = the balance at the end of each week');
  const ioC = evaQ(P, { source: 'material', ids: ['M1'], measure: 'inout', cumulative: true, period: 'week' });
  near(ioC.series[0].pts[ioC.series[0].pts.length - 1].v, ms.sup.reduce((s, v) => s + v, 0), 'cumulative IN ends at the total supply');
  eq(evaluateQuery(plain, cpm, q({ source: 'material' }), ctx).note, 'No materials entered (F59)', 'no materials: a note');

  const cash = evaluateQuery(P, cpm, q({ source: 'cash', cumulative: true }), ctx), cref = cashFlowPanel(P, cpm, priced, START);
  eq(cash.series.map(vals), cref.series.map(vals), 'daily cumulative cash = cashFlowPanel (expense, funding, balance)');
  eq(evaQ(P, { source: 'cash', spend: 'income' }).series.map(s => s.name), ['Funding'], 'spend income = the funding line');
  const cm = evaQ(P, { source: 'cash', period: 'month', cumulative: true });
  cm.series.forEach((s, i) => near(s.pts[s.pts.length - 1].v, cref.series[i].pts[cref.series[i].pts.length - 1].v, s.name + ': monthly cumulative ends where the pane ends'));
  const cmf = evaQ(P, { source: 'cash', period: 'month', spend: 'expense' }).series[0];
  near(vals(cmf).reduce((s, v) => s + v, 0), BAC, 'monthly expense per period sums to BAC');
  eq(evaluateQuery(plain, cpm, q({ source: 'cash' }), ctx).note, 'No financing entered (F64)', 'no funding: the F64 note');

  // EVA on a progressed copy: work that finished before day 40 is complete, one activity is under way
  const dd = 40, prog = { ...P, dataDate: dd, activities: P.activities.map(a => (cpm.F[a.id] <= dd ? { ...a, status: 'Complete', actStart: cpm.S[a.id], actFinish: cpm.F[a.id] } : cpm.S[a.id] < dd ? { ...a, status: 'Active', actStart: cpm.S[a.id], pct: 50 } : a)) };
  const pc = E.solveCPM(prog), pp = priceProject(prog, pc, { ...emptyInputs(), lumpSums }, null).per;
  const bacOf = a => { const c = pp[a.id]; return c ? (c.td || 0) + (c.fixed || 0) : 0; }, pctOf = a => progressPct(a, 'phys', { bac: 1 });
  const eva = evaluateQuery(prog, pc, q({ source: 'eva', cumulative: true }), { ...ctx, priced: pp }), ref = evaPanel(prog, pc, { bacOf, pctOf });
  eq(vals(eva.series.find(s => s.name === 'PV')), vals(ref.series[0]), 'PV = evaPanel');
  eq(vals(eva.series.find(s => s.name === 'EV')), vals({ pts: earnedSeries(prog, bacOf, pctOf) }), 'EV = earnedSeries (BCWP over time)');
  const evw = evaluateQuery(prog, pc, q({ source: 'eva', period: 'week', cumulative: true }), { ...ctx, priced: pp }), ev = evw.series.find(s => s.name === 'EV');
  ok(ev.pts[ev.pts.length - 1].t <= dd, 'weekly EV stops at the data date');
  eq(evaluateQuery(plain, cpm, q({ source: 'eva' }), { ...ctx, priced: null }).note, 'No costs entered (F42)', 'EVA without costs: a note');
  function evaQ(p, o) { return evaluateQuery(p, cpm, q(o), ctx); }
}

console.log('query: DCMA, milestones, float, risk notes');
{
  const f = runHealth(P, cpm), c = dcmaCounts(dcmaCoreFindings(f)), d = evaluateQuery(P, cpm, q({ source: 'dcma', period: 'project' }), ctx);
  near(d.series[0].pts[0].v, (100 * c.pass) / (c.pass + c.warn + c.fail), 'DCMA pass share = dcmaCounts of DCMA-14 core findings');
  eq(d.unit, '%', 'DCMA share in percent');
  const ms = evaluateQuery(P, cpm, q({ source: 'milestones', period: 'project' }), ctx), mids = P.activities.filter(a => a.dur === 0);
  eq(vals(ms.series[0]), mids.map(a => cpm.S[a.id]).sort((x, y) => x - y), 'milestone forecast = the schedule day of every zero-duration activity');
  const msb = evaluateQuery(P, cpm, q({ source: 'milestones', period: 'project', baseline: 'cpm' }), { ...ctx, baseline: cpm });
  ok(msb.series.some(s => s.name === 'Slip (days)' && s.pts.every(p => p.v === 0)), 'baseline = the same schedule: zero slip');
  ok(evaluateQuery(P, cpm, q({ source: 'float', period: 'project' }), ctx).series[0].pts.reduce((s, p) => s + p.v, 0) === P.activities.length, 'float buckets count every activity');
  eq(evaluateQuery(P, cpm, q({ source: 'risk', measure: 'distribution' }), ctx).note, 'Run a Monte Carlo first', 'no Monte Carlo run: a note');
  eq(evaluateQuery(P, cpm, q({ source: 'trend' }), ctx).note, 'Needs at least two stored revisions', 'no revisions: a note');
  ok(evaluateQuery(P, cpm, q({ source: 'structure' }), ctx).series[0].pts.length === P.activities.length, 'structure: the network of the schedule (values in test:dash-data)');
  ok(/Time x Location/.test(evaluateQuery(P, cpm, q({ source: 'structure', measure: '2d' }), ctx).note), 'the 2D model: a note pointing to F72');
  const mc = { ...P, ext: { ...P.ext, F66: { runs: [{ seed: 1, iterations: 500, p: { 10: 120, 50: 131, 80: 140, 90: 146 } }] } } };
  eq(evaluateQuery(mc, cpm, q({ source: 'risk', measure: 'distribution' }), ctx).series[0].pts.map(p => [p.t, p.v]), [[10, 120], [50, 131], [80, 140], [90, 146]], 'distribution = the P-values of the last run');
}

console.log('query: invalid queries and baseline overlay');
{
  ok(/unknown source/.test(evaluateQuery(P, cpm, { source: 'nope', period: 'day', cumulative: false }, ctx).note), 'an invalid query returns a note, never throws');
  const broken = evaluateQuery({ ...P, ext: { F59: { materials: 'not a list' } } }, cpm, q({ source: 'material' }), ctx);
  ok(broken.series.length === 0 && /^Could not evaluate material/.test(broken.note), 'a malformed imported ext gives a visible note, not a crash');
  const early = evaluateQuery({ ...P, spiderSource: { fileRows: {} } }, cpm, q({ source: 'eva', period: 'week', cumulative: true }), { ...ctx, priced: null });
  ok(typeof early.note === 'string', 'a Spider project without cost centres or costs: a note');
  const bl = evaluateQuery(P, cpm, q({ source: 'cost', cumulative: true, baseline: 'cpm' }), { ...ctx, baseline: cpm });
  eq(bl.series.map(s => s.name), ['Cumulative cost', 'Baseline · Cumulative cost'], 'baseline overlay adds the same series from the baseline schedule');
  eq(vals(bl.series[1]), vals(bl.series[0]), 'same schedule as baseline: the overlay equals the series');
  ok(/baseline/.test(evaluateQuery(P, cpm, q({ source: 'cost', baseline: 'cpm' }), ctx).note), 'baseline asked but none given: a note');
}

console.log('convert: ext.DASH elements round-trip and draw the same values');
{
  const elCtx = { project: P, TF: cpm.TF, usage: P.resources.map(r => ({ label: r.name, util: 42.5 })), tornado: [{ name: 'Piling', value: 12.345 }, { name: 'Steel', value: -3.21 }] };
  const els = [
    { type: 'diagram', source: 'wbs', name: 'By WBS', w: 2, h: 300, decimals: 0, color: '#2F6B4F', tag: 't1' }, { type: 'diagram', source: 'status' }, { type: 'diagram', source: 'resources', decimals: 2 },
    { type: 'histogram', source: 'duration' }, { type: 'histogram', source: 'float', w: 4 }, { type: 'pie', source: 'status' }, { type: 'pie', source: 'wbs', name: 'Pie' },
    { type: 'tornado', source: 'risk', decimals: 1 }, { type: 'text', text: 'Riverside has {{activities}} activities', name: 'Note' }, { type: 'picture', picture: 'https://example.com/a.png', w: 3, h: 500 },
  ].map((e, i) => DC.normalizeElement({ id: 'E' + (i + 1), ...e }, i));
  eq(new Set(els.map(e => e.type)).size, DC.TYPES.length, 'every element type is covered');
  for (const el of els) {
    const d = toDescription(el), r = normalizeDescription(d);
    ok(r.ok, el.type + '/' + el.source + ' converts to a valid description: ' + (r.error || ''));
    eq(fromDescription(r.value), el, el.type + '/' + el.source + ' round-trips without loss');
    const want = DC.elementData(el, elCtx), got = evaluateQuery(P, cpm, r.value.query, { ...ctx, dash: elCtx });
    if (want.rows) eq(got.series[0].pts.map(p => [p.label, el.type === 'pie' ? p.v : Math.round(p.v * 10 ** el.decimals) / 10 ** el.decimals]), want.rows.map(x => [x.label, x.value]), el.type + '/' + el.source + ': the same values as the custom page');
  }
  eq(normalizeDescription(toDescription(els[0])).value.layout.w, 6, 'width 2 of 4 columns = 6 of 12');
  const proj = { ...P, ext: { DASH: { pages: [{ id: 'P1', name: 'One', elements: els }, { id: 'P2', name: 'Two', elements: [] }], layouts: [], zoom: 120 } } };
  const before = JSON.stringify(DC.stateOf(proj)), pages = boardDescriptions(proj);
  eq(pages.map(p => [p.id, p.name, p.widgets.length]), [['P1', 'One', els.length], ['P2', 'Two', 0]], 'a stored board converts page by page');
  eq(JSON.stringify(DC.stateOf(proj)), before, 'the stored board is untouched (old boards keep opening unchanged)');
  eq(boardDescriptions(plain), [], 'no board: no pages');
}

console.log('determinism: every catalogue row evaluates twice to the same answer');
{
  const full = { ...ctx, baseline: cpm, dash: { project: P, TF: cpm.TF, usage: null, tornado: null } };
  const run = () => CATALOGUE.map(c => evaluateQuery(P, cpm, c.description.query, full));
  const a = run(), b = run();
  eq(JSON.stringify(a), JSON.stringify(b), 'deterministic twice');
  a.forEach((r, i) => ok(Array.isArray(r.series) && (r.series.length > 0 || typeof r.note === 'string' && r.note.length > 0), CATALOGUE[i].id + ' returns series or a note'));
  const noted = CATALOGUE.filter((c, i) => !a[i].series.length).map(c => c.id);
  console.log('  rows with series: ' + CATALOGUE.filter((c, i) => a[i].series.length).map(c => c.id).join(' '));
  console.log('  rows with a note only: ' + noted.join(' '));
}

console.log('test-dashboard: ' + n + ' checks passed');
