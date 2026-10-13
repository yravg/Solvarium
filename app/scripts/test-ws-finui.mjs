// Finance and cash boards F-01..F-04 (pure logic behind the windows): dated rate table + multiplier export (F64), cost/material periods,
// cost-centre expenses over a programme, NPV cash-flow field chooser. Synthetic data only.
// Run: node scripts/test-ws-finui.mjs   (npm run test:ws-finui)
import assert from 'node:assert/strict';
import * as FN from '../src/workspace/logic/finance.js';
import * as CT from '../src/workspace/logic/currencyTable.js';
import * as K from '../src/workspace/logic/financeCommands.js';
import * as NF from '../src/workspace/logic/npvFields.js';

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
  eq(NF.unknown(comps, { ...st0, npv: [{ code: 'XYZ', type: 'COST' }] }), 'PROJSETNPV: no cost component XYZ', 'a stale code is named (checkSelection)');
  eq(NF.unknown(comps, st1), null, 'known codes pass');
}

console.log('ws-finui: ' + n + ' checks ok');
