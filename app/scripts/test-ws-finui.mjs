// Finance and cash boards F-01..F-04 (pure logic behind the windows): dated rate table + multiplier export (F64), cost/material periods,
// cost-centre expenses over a programme, NPV cash-flow field chooser. Synthetic data only.
// Run: node scripts/test-ws-finui.mjs   (npm run test:ws-finui)
import assert from 'node:assert/strict';
import * as FN from '../src/workspace/logic/finance.js';
import * as CT from '../src/workspace/logic/currencyTable.js';
import * as K from '../src/workspace/logic/financeCommands.js';
import * as NF from '../src/workspace/logic/npvFields.js';
import * as E from '../src/engine/engine.js';
import { makeCtx, dayToIso } from '../src/workspace/logic/ctx.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';
import * as PV from '../src/workspace/logic/periodsView.js';
import * as PX from '../src/workspace/logic/portfolioExpenses.js';
import * as G from '../src/workspace/logic/costCentres.js';
import { demoLoader, demoProgramme } from '../src/workspace/logic/portfolioDemo.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m, tol = 1e-9) => { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); n++; };

// ============================================================ F-01 dated rate table and multiplier export
{
  const cur = (id, code, rates) => ({ id, code, symbol: '', name: '', usedFor: '', rates: rates.map(([date, rate]) => ({ date, rate })) });
  const cs = [cur('U1', 'EUR', [['2023-10-02', 0.8672], ['2023-11-01', 0.8704], ['2023-12-01', 0.859], ['2024-01-02', 0.8612]]),
    cur('U2', 'USD', [['2023-11-01', 0.8231]]), cur('U3', 'CHF', [])];
  const T = CT.rateTable(cs, 'GBP', '2023-12-15');
  eq(T.codes, ['EUR', 'USD', 'CHF'], 'one column per foreign currency');
  eq(T.rows.map(r => r.date), ['2023-10-02', '2023-11-01', '2023-12-01', '2024-01-02'], 'one row per date, sorted');
  eq(T.rows.map(r => r.inForce), [false, false, true, false], 'the row in force at the rate date');
  eq(T.rows[0].cells.EUR, { value: 0.8672, kind: 'own' }, 'own cell');
  eq(T.rows[0].cells.USD, { value: 0.8231, kind: 'first' }, 'before the first date the first rate applies (rateAt)');
  eq(T.rows[2].cells.USD, { value: 0.8231, kind: 'carried', from: '2023-11-01' }, 'carried from the row above');
  eq(T.rows[0].cells.CHF, { value: null, kind: 'none' }, 'a currency with no rate has none, never a guess');
  eq(T.noRate, ['CHF'], 'CHF: 0 rates');
  for (const r of T.rows) for (const c of T.codes) { const x = r.cells[c]; if (x.value != null) near(x.value, FN.rateAt(cs.find(k => k.code === c), r.date, 'GBP').rate, 'every shown cell equals rateAt'); }
  eq(CT.rateTable(cs, 'GBP', '2023-09-01').rows.filter(r => r.inForce).map(r => r.date), ['2023-10-02'], 'rate date before every row: the first row applies');
  eq(CT.rateTable([], 'GBP', '2023-12-15').rows, [], 'no currency, no rows');

  let m = { ...FN.normalizeFunding(null), currencies: cs };
  let r = CT.addRateRow(m, '2023-12-01', { EUR: '0.86' });
  ok(!r.ok && r.errors.includes('dup'), 'a date that has a row is refused'); 
  r = CT.addRateRow(m, '2023-12-20', { EUR: '-0.86' }); ok(!r.ok && r.errors.includes('rate'), 'a rate must be above 0');
  r = CT.addRateRow(m, '2023-12-01', { EUR: '-0.86' }); eq(r.errors, ['dup', 'rate'], 'both messages at once');
  // F-01: which new-row fields to outline red for a refused row
  eq(CT.badFields(['dup', 'rate'], { EUR: '-0.86', USD: '' }), { date: true, codes: ['EUR'] }, 'bad fields: dup date + the negative rate only');
  eq(CT.badFields(['empty'], { EUR: '', USD: '' }), { date: false, codes: ['EUR', 'USD'] }, 'bad fields: an empty row marks every rate field');
  eq(CT.badFields(['date'], { EUR: '0.8' }), { date: true, codes: [] }, 'bad fields: only the date');
  r = CT.addRateRow(m, '', { EUR: '0.8' }); ok(!r.ok && r.errors.includes('date'), 'a valid date is required');
  r = CT.addRateRow(m, '2023-12-20', {}); ok(!r.ok && r.errors.includes('empty'), 'a row needs at least one rate');
  r = CT.addRateRow(m, '2023-12-20', { EUR: '0.85', USD: '', CHF: '0.93' });
  ok(r.ok, 'row added'); m = r.model;
  eq(m.currencies.find(c => c.code === 'CHF').rates, [{ date: '2023-12-20', rate: 0.93 }], 'blank cells stay blank, filled cells write currencies[].rates');
  eq(m.currencies.find(c => c.code === 'USD').rates.length, 1, 'USD untouched by a blank cell');
  r = CT.setRateCell(m, 'EUR', '2023-12-20', '0.851'); ok(r.ok, 'edit own cell'); eq(r.model.currencies[0].rates.find(x => x.date === '2023-12-20').rate, 0.851, 'edited'); eq(r.model.currencies[0].rates.length, 5, 'no duplicate date');
  r = CT.setRateCell(m, 'USD', '2023-12-01', '0.82'); ok(r.ok && r.model.currencies[1].rates.length === 2, 'a carried cell becomes its own on typing');
  r = CT.setRateCell(m, 'EUR', '2023-12-20', ''); ok(r.ok && r.model.currencies[0].rates.length === 4, 'clearing a cell removes the rate');
  r = CT.setRateCell(m, 'EUR', '2023-12-20', '0'); ok(!r.ok && r.errors.includes('rate'), 'zero refused');
  ok(!CT.setRateCell(m, 'XXX', '2023-12-20', '1').ok, 'unknown currency refused');

  const comp = (id, code, name, currency, unitCost) => ({ id, code, name, currency, unitCost, system: false });
  const cost = { components: [comp('a', 'LAB', 'Labour', 'GBP', 1), comp('b', 'STL', 'Steel import', 'EUR', 1), comp('c', 'FUN', 'Funding EUR', 'EUR', -3.234),
    comp('d', 'RET', 'Retention', 'EUR', -1), comp('e', 'BRG', 'Bearings', 'CHF', 1), { ...comp('s', 'TD', 'Time-dep', '', 1), system: true }] };
  const P = CT.multiplierPreview(cost, 'GBP', cs, '2023-12-15');
  eq(P.rows.map(x => x.status), ['base', 'sign', 'kept', 'sign', 'error'], 'status per component');
  near(P.rows[1].multiplier, 0.859, 'sign x rate'); near(P.rows[2].multiplier, -3.234, 'kept as it is'); near(P.rows[3].multiplier, -0.859, 'minus one x rate');
  eq(P.rows[4].multiplier, null, 'no rate: no multiplier'); eq(P.counts, { components: 5, kept: 1, errors: 1 }, 'chips');
  ok(P.blocked, 'blocked while an error row exists (ASSUMED, owner decision open)');
  eq(P.rows.map(x => x.status), CT.multiplierPreview(cost, 'GBP', cs, '2023-12-15').rows.map(x => x.status), 'deterministic');
  const csv = CT.multipliersCsv(CT.multiplierPreview({ components: cost.components.slice(0, 4) }, 'GBP', cs, '2023-12-15'), '2023-12-15');
  ok(csv.split('\r\n')[0] === 'Component,Name,Currency,Unit cost,Rate,Multiplier,Status,Export date', 'csv header'); ok(csv.includes('FUN,Funding EUR,EUR,-3.234,0.859,-3.234,kept,2023-12-15'), 'csv keeps -3.234');
  eq(CT.multipliersCsv(P, '2023-12-15'), null, 'no CSV while blocked');
  eq(CT.multiplierPreview(cost, 'GBP', cs, '2023-09-01').rows[1].rate, 0.8672, 'export date before the first rate: first rate (rateAt)');
}

// ============================================================ F-04 NPV cash-flow fields (PROJSETNPV dialog of F73)
{
  const comps = [...FN.textbookComponents(), { name: 'Fees', code: 'FEE', rate: 6, capitalise: false, capRate: null, flows: [-500, -200, 0, 0, 0, 0] }];
  const st0 = K.defaultSettings();
  eq(NF.FIELD_TYPES.map(x => x.type), K.NPV_TYPES, 'the dialog lists the types the engine knows, in its order');
  eq(NF.FIELD_TYPES.filter(x => x.applied).map(x => x.type), ['COST'], 'only COST is applied');
  eq(NF.rows(st0, comps).map(r => [r.code, r.on]), [['INV', false], ['REC', false], ['FEE', false]], 'no field chosen: none ticked');
  const st1 = { ...st0, npv: [{ code: 'INV', type: 'COST' }, { code: 'REC', type: 'COST' }, { code: 'XYZ', type: 'MAT' }] };
  eq(NF.rows(st1, comps).map(r => r.on), [true, true, false], 'ticked = the COST fields in force (a MAT entry never ticks a component)');
  eq(NF.picked(st1), ['INV', 'REC'], 'picked codes of type COST');
  const st2 = NF.withPicked(st1, ['FEE', 'INV']);
  eq(st2.npv, [{ code: 'XYZ', type: 'MAT' }, { code: 'FEE', type: 'COST' }, { code: 'INV', type: 'COST' }], 'Apply replaces the COST fields and keeps the other types (kept, not applied)');
  eq(NF.withPicked(st1, []).npv, [{ code: 'XYZ', type: 'MAT' }], 'none ticked clears the COST fields');
  eq(NF.commandLines(['INV', 'REC']), ['PROJSETNPV (INV, COST);', 'PROJSETNPV (REC, COST);'], 'the lines a script would run');
  const pv = NF.preview(comps, st0, ['INV', 'REC']);
  const all = FN.analyse({ components: K.applyRules(comps, st0), ...K.optsOf(st0) }).npv;
  near(pv.all.npv, all, 'All components = the analysis with no field chosen'); eq(pv.all.n, 3, 'all components counted'); eq(pv.chosen.n, 2, 'chosen counted');
  near(pv.chosen.npv, FN.analyse({ components: comps.slice(0, 2), ...K.optsOf(st0) }).npv, 'Chosen fields = the analysis on those components only');
  ok(Math.abs(pv.chosen.npv - pv.all.npv) > 1, 'the choice changes the NPV'); eq(NF.preview(comps, st0, []).chosen.npv, pv.all.npv, 'none ticked: every component is analysed');
  eq(pv.optionText, 'year · complex · end of period', 'options in force');
  // one click and one command give one result
  const run = K.runCommands(NF.commandLines(['INV', 'FEE']).join(' ') + ' PROJCALCNPV ();', st0, (s) => ({ components: K.applyRules(comps, s) }));
  eq(run.errors, [], 'the lines run clean'); eq(run.settings.npv, NF.withPicked(st0, ['INV', 'FEE']).npv, 'the commands leave the same settings as Apply');
  near(+/NPV = (-?[\d.]+)/.exec(run.output.join(' '))[1], NF.preview(comps, st0, ['INV', 'FEE']).chosen.npv, 'the command prints the preview NPV', 0.005);
  eq(NF.unknown(comps, { ...st0, npv: [{ code: 'XYZ', type: 'COST' }] }), 'PROJSETNPV XYZ, COST: no cost component with code XYZ.', 'a stale code is named in the board wording (checkSelection)');
  eq(NF.clearFields([{ code: 'INV', type: 'COST' }, { code: 'X', type: 'MAT' }], false), [{ code: 'X', type: 'MAT' }], 'Use chosen fields only off, switch off: the COST ticks clear, other types stay');
  eq(NF.clearFields([{ code: 'INV', type: 'COST' }, { code: 'X', type: 'MAT' }], true), [], 'Use chosen fields only off, switch on: every field clears');
  eq(NF.unknown(comps, st1), null, 'known codes pass');
}

// ============================================================ F-02 cost component and material periods
{
  const START = '2024-07-15', mkCtx = (dd) => { const p = { ...E.buildConstruction(), dataDate: dd }; return makeCtx(p, E.solveCPM(p), START); };
  const build = (ctx) => {
    let m = C.seedModel(ctx.project);
    m = C.addComponent(m, { code: 'ACM', name: 'Site cabin', basis: 'amount', quantity: 1, unitCost: 1200 }).model;
    const mat = C.addComponent(m, { code: 'MAT', name: 'Materials', basis: 'volume', unitCost: 1 }); m = mat.model;
    return { m, matId: mat.id };
  };
  const ctx0 = mkCtx(0), ctx30 = mkCtx(30), { m: model, matId } = build(ctx0), calc0 = C.calcModel(model, ctx0), calc30 = C.calcModel(model, ctx30);
  const sum = (a) => a.reduce((s, v) => s + v, 0);

  const V = PV.componentPeriods(calc30, ctx30, { period: 'month', basis: 'total' });
  ok(V.ok && !V.empty, 'periods: a view exists for a project with cost');
  eq(V.cols.map(c => c.key).slice(0, 3), ['2024-07', '2024-08', '2024-09'], 'month columns run in order from the first cost day');
  eq(V.cols.every((c, i) => i === 0 || c.key > V.cols[i - 1].key), true, 'no month is skipped or repeated');
  near(V.grand, calc30.total.total, 'periods: the grand total is the cost model total (to the cent)', 0.01);
  near(sum(V.rows.map(r => r.total)), V.grand, 'rows add up to the grand total', 0.01);
  near(V.rows.find(r => r.code === 'ACM').total, 1200, 'a 1,200 amount component totals 1,200 across the periods', 0.01);
  // the amount is spread evenly over the project's working days: each month holds its share of days
  const days = [...calc30.daily.keys()], perDay = 1200 / days.length, jul = days.filter(t => dayToIso(START, t).startsWith('2024-07')).length;
  near(V.rows.find(r => r.code === 'ACM').cells[0], perDay * jul, 'July holds its working days x the daily share (hand check)', 0.01);

  // phases: actual before the data date, planned after, split where it falls
  eq(V.cols.map(c => c.phase).slice(0, 3), ['actual', 'split', 'planned'], 'phase labels: data date ' + dayToIso(START, 30) + ' splits the month it falls in');
  eq(V.cols[V.cols.length - 1].phase, 'planned', 'the last period is planned');
  const A = PV.componentPeriods(calc30, ctx30, { period: 'month', basis: 'actual' }), P = PV.componentPeriods(calc30, ctx30, { period: 'month', basis: 'planned' });
  near(A.grand, calc30.total.actual, 'basis Actual = the booked cost before the data date', 0.01);
  near(P.grand, calc30.total.planned, 'basis Planned = the cost from the data date', 0.01);
  near(A.grand + P.grand, V.grand, 'Actual + Planned = Total', 0.01);
  ok(A.cols.every((c, i) => c.phase !== 'planned' || A.totals[i] === 0), 'Actual basis holds no money in a planned period');
  near(sum(A.totals), A.grand, 'column totals add up', 0.01);
  eq(V.cum[V.cum.length - 1], V.grand, 'cumulative ends at the grand total');
  near(V.peak.value, Math.max(...V.totals), 'peak = the largest period', 0.001);

  // no data date: everything is planned
  const W = PV.componentPeriods(calc0, ctx0, { period: 'month', basis: 'actual' });
  eq(W.grand, 0, 'no data date: nothing is actual'); eq(PV.componentPeriods(calc0, ctx0, { period: 'month' }).cols.every(c => c.phase === 'planned'), true, 'no data date: every period is planned');

  // every period gives the same money
  const grands = PV.PERIODS.map(p => PV.componentPeriods(calc30, ctx30, { period: p }).grand);
  ok(grands.every(v => Math.abs(v - grands[0]) < 1e-6), 'week, month, quarter and year hold the same total');
  ok(PV.componentPeriods(calc30, ctx30, { period: 'week' }).cols.length > V.cols.length, 'week gives more columns than month');
  eq(PV.componentPeriods(calc30, ctx30, { period: 'year' }).cols.map(c => c.key), ['2024'], 'year: one column for a 2024 project');

  // too many columns is refused with the numbers
  const big = PV.componentPeriods(calc30, ctx30, { period: 'week', max: 10 });
  const weeks = PV.componentPeriods(calc30, ctx30, { period: 'week', max: 1e6 });
  ok(!big.ok && big.error === 'too_fine' && big.n === weeks.cols.length && big.max === 10, 'a period that gives too many columns is refused with the real count: ' + JSON.stringify([big.error, big.n, big.max]));
  ok(big.days > 0 && Math.abs(big.days - weeks.cols.length * 7) < 14, 'the refusal carries the days the data spans: ' + big.days);
  eq(PV.spanOf(1460), { unit: 'year', n: 4 }, 'span: 4 years'); eq(PV.spanOf(365), { unit: 'year', n: 1 }, 'span: 1 year'); eq(PV.spanOf(180), { unit: 'month', n: 6 }, 'span: 6 months'); eq(PV.spanOf(10), { unit: 'month', n: 1 }, 'span: at least 1 month');
  ok(PV.reconcileMaterials(calc0, PV.materialPeriods(M.riversideExample(), ctx0, { period: 'month' })).codes.length === 0, 'no cost row prices materials: no codes for the footnote');
  eq(PV.MAX_COLS, 104, 'ASSUMED column limit 104');

  // nothing to show
  const none = C.calcModel(C.emptyModel(), ctx0);
  ok(PV.componentPeriods(none, ctx0).empty === true, 'no cost components: empty view');
  const CS = PV.chartSeries(V, 1);
  eq(CS.shown.length, 1, 'chart: keep=1 draws one component'); eq(CS.shown[0].total, Math.max(...V.rows.map(r => r.total)), 'chart: the largest component is the one drawn');
  near(CS.other.cells.reduce((s, v) => s + v, 0) + CS.shown[0].total, V.grand, 'chart: the rest group completes the total', 0.01);
  eq(PV.chartSeries(V, 99).other, null, 'chart: nothing left over when every component fits');
  // csv shape
  const rows = PV.periodsCsv(V);
  eq(rows[0].slice(0, 3), ['Component', 'Name', V.cols[0].label], 'csv header'); eq(rows[rows.length - 2][0], 'Total', 'csv: Total row'); eq(rows.every(r => r.length === rows[0].length), true, 'csv: every row has the same width');

  // ---- materials
  const mats = M.riversideExample(), MP = PV.materialPeriods(mats, ctx0, { period: 'month' }), S = M.summarize(mats, ctx0);
  ok(MP.ok && !MP.empty, 'materials: consumption pivoted');
  const byCode = Object.fromEntries(S.map(r => [r.mat.code, r]));
  for (const r of MP.rows) {
    near(r.qtyTotal, byCode[r.code].consumption, r.code + ' quantity total = consumption of the balance page', 1e-6);
    near(r.costTotal, byCode[r.code].cost, r.code + ' cost total = cost plan of the balance page', 0.01);
    near(sum(r.qty), r.qtyTotal, r.code + ' periods add up', 1e-6);
  }
  near(MP.grand, sum(S.map(r => r.cost)), 'grand cost = sum of the material costs', 0.02);
  ok(!MP.rows.some(r => r.code === 'KIT'), 'a set (kit) is split into its members, never a row of its own');
  // price in force: concrete changes price on 2024-09-02
  const c30 = MP.rows.find(r => r.code === 'C30'), i0 = MP.cols.findIndex(c => c.key === '2024-08'), i1 = MP.cols.findIndex(c => c.key === '2024-09');
  if (i0 >= 0 && c30.qty[i0] > 0) near(c30.cost[i0] / c30.qty[i0], 115, 'C30 priced at 115 before the dated change', 0.01);
  if (i1 >= 0 && c30.qty[i1] > 0) ok(c30.cost[i1] / c30.qty[i1] >= 115 - 1e-9, 'C30 priced at the price in force in September');
  // basis follows the data date
  const MA = PV.materialPeriods(mats, ctx30, { period: 'month', basis: 'actual' }), MPl = PV.materialPeriods(mats, ctx30, { period: 'month', basis: 'planned' }), MT = PV.materialPeriods(mats, ctx30, { period: 'month' });
  near((MA.empty ? 0 : MA.grand) + (MPl.empty ? 0 : MPl.grand), MT.grand, 'materials: Actual + Planned = Total', 0.02);
  ok(PV.materialPeriods(M.emptyMaterials(), ctx0).empty, 'no consumption: empty view');
  const mrows = PV.periodsCsv(MP, { kind: 'cost' });
  eq(mrows[0].slice(0, 4), ['Material', 'Name', 'Unit', 'Price'], 'materials csv header'); eq(mrows[mrows.length - 1][0], 'Total', 'materials csv ends with the total');

  // ---- reconciliation of the cost row that prices materials
  eq(PV.reconcileMaterials(calc0, MP).fed, false, 'no cost entry prices a material: nothing to reconcile');
  const c30id = mats.materials.find(x => x.code === 'C30').id;
  const m2 = C.addEntry(model, { comp: matId, kind: 'material', obj: c30id }).model;
  const fedCalc = C.calcModel(m2, ctx0, { materials: mats }), rc = PV.reconcileMaterials(fedCalc, MP);
  eq(rc.fed, true, 'a material entry feeds the cost row'); eq(rc.codes, ['MAT'], 'and names the cost row');
  near(rc.costRow, fedCalc.components[matId].total, 'cost row = what the cost model booked for MAT', 0.01);
  near(rc.diff, rc.costRow - rc.materials, 'diff = cost row - material costs', 0.01);
}

// ============================================================ F-03 cost-centre expenses over a programme (F78)
{
  // each member carries the House A estimate (amounts, 5 centres, Total cost and Cash flow derived), scaled; the util member cannot be read
  const SCALE = { depot: 1, road: 2, land: 0.5 }, dl = demoLoader(E);
  const loader = (spec) => {
    const p = dl(spec), k = SCALE[spec.id] || 1, cm = C.houseAModel();
    cm.components = cm.components.map(c => (c.basis === 'amount' ? { ...c, quantity: c.quantity * k } : c));
    return { ...p, ext: { F32: cm, F58: G.houseACentres(cm) } };
  };
  const prog = demoProgramme(), reads = prog.members.map(m => PX.readMemberCost(E, m, loader));
  eq(reads.map(r => r.status), ['ok', 'ok', 'ok', 'failed'], 'three members read, the unreadable one stays a failed row');
  ok(/checksum/.test(reads[3].error), 'the failed row keeps the reason');
  const V = PX.expenses(reads, { basis: 'total', period: 'month' }), row = (c) => V.rows.find(r => r.code === c);
  eq(V.members.map(m => m.status), ['ok', 'ok', 'ok', 'failed'], 'columns: failed member stays, flagged');
  eq(V.rows.map(r => r.code), ['INV', 'OPE', 'DES', 'RES', 'CT', 'FIN', 'FC'], 'rows follow the centre order; a derived row sits after the last centre it adds (Total cost, Financing, Cash flow)');
  eq(V.rows.map(r => !!r.derived), [false, false, false, false, true, false, true], 'Total cost and Cash flow are flagged derived');
  eq(row('CT').def.map(d => d.code), ['INV', 'OPE', 'DES', 'RES'], 'a derived row carries what it adds'); eq(row('FC').def.map(d => d.code + d.sign), ['CT1', 'FIN1'], 'Cash flow = Total cost + Financing');
  near(row('INV').cells.depot, 43600, 'depot Investimento = C1 + C2 (hand check)', 0.01);
  near(row('INV').cells.road, 87200, 'road works are 2x', 0.01);
  near(row('INV').cells.land, 21800, 'landscape is 0.5x', 0.01);
  eq(row('INV').cells.util, null, 'a failed member has no figure in any row');
  near(row('INV').total, 43600 * 3.5, 'portfolio total leaves the failed member out', 0.01);
  near(row('CT').cells.depot, 51690, 'Total cost = INV + OPE + DES + RES (hand check)', 0.01);
  near(row('FC').cells.depot, 51690 - 55000, 'Cash flow = Total cost + Financing', 0.01);
  near(row('CT').total, 51690 * 3.5, 'derived total adds the members read', 0.01);
  near(row('FC').total, (51690 - 55000) * 3.5, 'cash flow total', 0.01);
  near(V.rows.filter(r => !r.derived && r.spend).reduce((s, r) => s + r.share, 0), 100, 'shares of the spend centres add to 100', 1e-6);
  near(row('INV').share, 43600 / 51690 * 100, 'share = centre / spend total', 1e-6);
  near(row('CT').share, 100, 'Total cost (derived over spend centres only) is 100 % of the spend', 1e-6);
  eq(row('FC').share, null, 'Cash flow (built on a derived centre) has no share');
  near(row('FIN').share, row('FIN').total / V.spendTotal * 100, 'a non-spend base centre (Financing) has a share over the spend total', 1e-6);
  eq(row('INV').comps.map(c => c.code), ['C1', 'C2'], 'a centre expands into its components');
  near(row('INV').comps[0].cells.depot, 40100, 'component figure', 0.01);
  eq(row('CT').comps, [], 'a derived row has no components');
  // basis: Actual + Planned = Total; the data date splits it
  const A = PX.expenses(reads, { basis: 'actual' }), P = PX.expenses(reads, { basis: 'planned' });
  for (const c of ['INV', 'CT', 'FC']) near(A.rows.find(r => r.code === c).total + P.rows.find(r => r.code === c).total, row(c).total, 'Actual + Planned = Total, ' + c, 0.01);
  ok(A.rows.find(r => r.code === 'INV').cells.depot > 0 && A.rows.find(r => r.code === 'INV').cells.depot < 43600, 'depot has money before its data date and after it');
  eq(A.actualOff, false, 'Actual is available when members have a data date');
  // a member with no data date books nothing as Actual
  const noDd = prog.members.map(m => (m.id === 'land' ? { ...m, dataDate: null } : m)).map(m => PX.readMemberCost(E, m, loader));
  eq(noDd[2].hasDd, false, 'land has no data date'); eq(PX.expenses(noDd, { basis: 'actual' }).rows[0].cells.land, 0, 'no data date: nothing actual');
  near(PX.expenses(noDd, { basis: 'planned' }).rows[0].cells.land, 21800, 'no data date: all planned');
  const none = PX.expenses(prog.members.map(m => ({ ...m, dataDate: null })).map(m => PX.readMemberCost(E, m, loader)), { basis: 'total' });
  eq(none.actualOff, true, 'no member has a data date: Actual is off');
  // cash flow per period: the series adds up to the Cash flow row, months and quarters
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  eq(V.series.code, 'FC', 'the chart follows the last derived row');
  near(sum(V.series.values), row('FC').total, 'monthly cash flow adds up to the row total', 0.01);
  const Q = PX.expenses(reads, { basis: 'total', period: 'quarter' });
  near(sum(Q.series.values), row('FC').total, 'quarterly cash flow adds up to the row total', 0.01);
  ok(Q.series.cols.length < V.series.cols.length, 'quarters are fewer than months');
  eq(V.series.cols[0].key, '2024-07', 'first month is the earliest member start');
  // all members failed / no programme
  const bad = PX.expenses([reads[3]], {}); eq(bad.rows, [], 'only failed members: no rows'); eq(bad.empty, true, 'and the view says empty');
  eq(PX.expenses([], {}).empty, true, 'no members: empty');
  // members without any cost data fall back to the seeded model and suggested centres
  const plain = PX.expenses(prog.members.slice(0, 2).map(m => PX.readMemberCost(E, m, dl)), { basis: 'total' });
  ok(plain.rows.some(r => r.code === 'TOT' && r.derived) && plain.rows.find(r => r.code === 'TOT').total > 0, 'no cost data: suggested centres plus a derived Total cost');
  // csv
  const rows = PX.expensesCsv(V);
  eq(rows[0], ['Centre', 'Name', 'Riverside Depot', 'Riverside Road works', 'Riverside Landscape', 'Riverside Utilities', 'Portfolio', 'Share %'], 'csv header');
  eq(rows[rows.length - 1].slice(0, 2), ['FC', 'Fluxo de Caixa'], 'csv ends on the last derived row');
  eq(rows[1][5], '', 'csv: a failed member is blank, not zero');
  // members read one by one, with a step before each read (the "Reading 2 of 3 members" state)
  const steps = [], rd = await PX.readMembers(E, prog.members, loader, { onStep: (i, m, done) => steps.push([i, m.id, done.length]), tick: async () => {} });
  eq(steps.map(s => s.join(':')), ['0:depot:0', '1:road:1', '2:land:2', '3:util:3'], 'one step per member, in order, before its read');
  eq(rd.map(r => r.status), reads.map(r => r.status), 'the stepwise reads are the same reads'); eq(rd[0].calc.lines.length, reads[0].calc.lines.length, 'and the same figures');
  let stop = false; eq(await PX.readMembers(E, prog.members, loader, { tick: async () => {}, onStep: () => { stop = true; }, cancelled: () => stop }), null, 'a cancelled read gives nothing');
}

console.log('ws-finui: ' + n + ' checks ok');