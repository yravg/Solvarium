// Cluster c06, part 2: cost centres (F58), finance maths (F64, F73), payments, commands, constrained scheduling (F64, F68).
// Run through: npm run test:ws-c06   (this file follows test-ws-c06.mjs)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { makeCtx, dayToIso } from '../src/workspace/logic/ctx.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';
import * as G from '../src/workspace/logic/costCentres.js';
import * as FN from '../src/workspace/logic/finance.js';
import * as P from '../src/workspace/logic/payments.js';
import * as K from '../src/workspace/logic/financeCommands.js';
import * as X from '../src/workspace/logic/constrain.js';
import * as FA from '../src/workspace/logic/fundingActs.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const near = (a, b, m, tol = 0.005) => { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); n++; };
const START = '2024-07-15';
const mk = (p = E.buildConstruction()) => { const cpm = E.solveCPM(p); return { p, cpm, ctx: makeCtx(p, cpm, START) }; };

function miniProject() {
  const cal = E.makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 200);
  const A = (id, dur, preds, req) => ({ id, name: id, dur, preds, req: req || {}, cal: 'wd5', wbs: 'W' });
  return { key: 'mini', name: 'mini', unit: 'wd', horizon: 200, defaultCal: 'wd5', calendars: { wd5: cal }, resources: [{ id: 'C', name: 'Resource C', cap: 5, rate: 10 }],
    activities: [A('A1', 5, [], {}), A('A2', 5, [{ id: 'A1', type: 'FS', lag: 0 }], { C: 1 }), A('A3', 5, [{ id: 'A2', type: 'FS', lag: 0 }], {})], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£' };
}

// ============================================================ F58 centres (SP-08-04, SP-20-19, SP-18-16, SP-05-11)
{
  const { p, ctx } = mk();
  const cf = C.houseAModel(), cc = C.calcModel(cf, ctx), cm = G.houseACentres(cf), v = G.centreValues(cc, cm);
  const by = Object.fromEntries(cm.centres.map(c => [c.code, v[c.id]]));
  near(by.INV.value, 43600, 'Investimento 43,600.00'); near(by.OPE.value, 2880, 'Operacao 2,880.00'); near(by.DES.value, 1200, 'Despesas 1,200.00'); near(by.RES.value, 4010, 'Reserva 4,010.00');
  near(by.FIN.value, -55000, 'Financiamento -55,000.00 (respects the unit cost of -3.234)'); near(by.CT.value, 51690, 'Custo Total 51,690.00'); near(by.FC.value, -3310, 'Fluxo de Caixa -3,310.00 = Custo Total + Financiamento');
  near(by.FIN.formulaTotal, 27368.58, 'formula total 27,368.58 beside the centre'); ok(by.FIN.mode === 'applied' && by.INV.formulaTotal == null, 'unit cost applied; formula total only where a formula exists');
  ok(Math.abs(by.FIN.value) !== Math.abs(by.FIN.formulaTotal), 'the two are not presented as equal (no conversion)');
  near(by.FIN.qty, 55000 / 3.234, 'ignoring the unit cost gives the quantity');
  const finId = cm.centres.find(c => c.code === 'FIN').id;
  const cm2 = G.updateCentre(cm, finId, { ignoreUnitCost: true }).model, v2 = G.centreValues(cc, cm2); near(v2[finId].shown, 55000 / 3.234, 'unit cost ignored: shown = quantity');
  const tot = G.centreTotals(cc, cm); near(tot.spend, 51690, 'IncSpend centres add to 51,690'); near(tot.profit, -55000, 'IncProf centre carries the income');
  eq(cm.centres.length, 7, '5 centres + 2 derived'); const ids = cm.centres.map(c => c.id);
  eq(G.moveCentre(cm, ids[1], -1).centres[0].id, ids[1], 'reorder up'); eq(G.moveCentre(cm, ids[0], -1).centres[0].id, ids[0], 'first stays first');
  eq(G.moveCentreTo(cm, ids[3], ids[0]).centres.map(c => c.id).join(), [ids[3], ids[0], ids[1], ids[2], ...ids.slice(4)].join(), 'drag a centre before another (drag to reorder)'); eq(G.moveCentreTo(cm, ids[0], null).centres[6].id, ids[0], 'dropped on the end: last'); eq(G.moveCentreTo(cm, ids[2], ids[2]), cm, 'dropped on itself: unchanged'); eq(G.moveCentreTo(cm, 'nope', ids[0]), cm, 'unknown id: unchanged');
  const comp1 = cf.components[0].id, moved = G.setMember(cm, ids[1], 'component', comp1, true);
  ok(!moved.centres[0].members.some(m => m.id === comp1) && moved.centres[1].members.some(m => m.id === comp1), 'a component is in one centre: moving takes it out of the previous one');
  const ct = cm.centres.find(c => c.code === 'CT'), fc = cm.centres.find(c => c.code === 'FC');
  ok(!G.updateCentre(cm, ct.id, { derived: [{ centre: fc.id, sign: 1 }] }).ok, 'derived centres cannot be circular');
  ok(!G.addCentre(cm, { code: 'inv' }).ok, 'duplicate centre code refused'); eq(G.centreIssues(cm, cf).length, 0, 'no issues on the example');
  const model = C.seedModel(p), calc = C.calcModel(model, ctx), rc = G.suggestCentres(p, model);
  const colOf = (c) => rc.centres.find(x => x.code === c).id;
  const ph = G.rollup(calc, rc, 'phase');
  near(ph.totals.total, calc.total.total, 'phase roll-up adds to the total'); near(ph.totals[colOf('PRE')], 790500, 'Prelims = time-related cost 8,500 x 93 held at project level');
  near(ph.totals[colOf('LAB')] + ph.totals[colOf('PLA')], 222870, 'labour + plant = the rate card'); eq(ph.columns.map(c => c.code).join(), 'LAB,PLA,MAT,PRE', 'centres in order');
  const rr = G.rollup(calc, rc, 'resource'); let excTot = 0; for (const a of p.activities) if (a.req.EXC) excTot += a.dur * a.req.EXC * 600;
  near(rr.rows.find(r => r.key === 'EXC').total, excTot, 'excavators: units x rate x days'); near(rr.rows.find(r => r.key === 'EXC').cells[colOf('PLA')], excTot, 'all of it in the Plant centre');
  const asg = G.rollup(calc, rc, 'assignment'); near(asg.rows.find(r => r.key === 'A4|EXC').total, 9600, 'A4 EXC x 2: 8 wd x 600 x 2 = 9,600'); near(asg.rows.find(r => r.key === 'A4|LAB').total, 5280, 'A4 LAB x 3: 8 x 220 x 3 = 5,280');
  const ac = G.rollup(calc, rc, 'activity'); near(ac.rows.find(r => r.key === 'A4').total, 14880, 'activity A4 = 14,880');
  const mm = G.setMember(rc, colOf('MAT'), 'material', 'M1', true); ok(mm.centres.find(c => c.code === 'MAT').members.some(m => m.id === 'M1'), 'material member');
  // a material's cost lands in its material centre, and a centre that ignores unit cost rolls up quantities
  let mat = M.emptyMaterials(); const mr = M.addMaterial(mat, { code: 'C30', name: 'Concrete', unit: 'm3', price: 100 }); mat = mr.model;
  mat = M.addEntry(mat, { mat: mr.id, kind: 'activity', obj: 'A12', mode: 'fixed', qty: 20 }).model;
  let cmod = C.seedModel(p); const hc = C.addComponent(cmod, { code: 'MAT', name: 'Material cost', basis: 'volume', unitCost: 100 }); cmod = hc.model; cmod = C.addEntry(cmod, { comp: hc.id, kind: 'material', obj: mr.id }).model;
  const c2 = C.calcModel(cmod, ctx, { materials: mat }); const rc2 = G.setMember(rc, colOf('MAT'), 'material', mr.id, true);
  const ph2 = G.rollup(c2, rc2, 'phase'); near(ph2.totals[colOf('MAT')], 20, 'suggested Materials centre ignores unit cost: the quantity (20 m3) is shown'); eq(ph2.columns.find(c => c.code === 'MAT').mode, 'ignored', 'column says unit cost ignored');
  const rc3 = G.updateCentre(rc2, colOf('MAT'), { ignoreUnitCost: false }).model; near(G.rollup(c2, rc3, 'phase').totals[colOf('MAT')], 2000, 'unit cost applied: 20 m3 x 100 = 2,000 in the Materials centre');
}

// ============================================================ F73 / F64 finance maths
{
  const flows = [-10000, 2500, 3000, 3500, 4000, 2000];
  near(FN.npv(flows, 8), 1966.5, 'NPV at 8 % end of period = 1,966.5', 0.6); near(Math.round(FN.npv(flows, 8)), 1967, 'NPV rounds to 1,967');
  const hand = -10000 + 2500 / 1.08 + 3000 / 1.08 ** 2 + 3500 / 1.08 ** 3 + 4000 / 1.08 ** 4 + 2000 / 1.08 ** 5; near(FN.npv(flows, 8), hand, 'equals the hand calculation', 1e-9);
  near(FN.npv(flows, 8, { at: 'start' }), hand * 1.08, 'at start of period = NPV(end) x (1 + r)', 1e-9);
  const sim = -10000 + 2500 / (1 + 0.08 * 1) + 3000 / (1 + 0.08 * 2) + 3500 / (1 + 0.08 * 3) + 4000 / (1 + 0.08 * 4) + 2000 / (1 + 0.08 * 5);
  near(FN.npv(flows, 8, { method: 'simple' }), sim, 'simple interest factor 1 / (1 + r t)', 1e-9);
  const irr = FN.irr(flows); near(FN.npv(flows, irr), 0, 'IRR is the rate where NPV is zero', 1e-6); near(irr, 15.1, 'IRR 15.10 %', 0.05);
  near(FN.mirr(flows, 8, 10), 12.83, 'MIRR 12.83 % (finance 8 %, reinvest 10 %)', 0.01);
  const fvPos = 2500 * 1.1 ** 4 + 3000 * 1.1 ** 3 + 3500 * 1.1 ** 2 + 4000 * 1.1 + 2000; near(FN.mirr(flows, 8, 10), ((fvPos / 10000) ** (1 / 5) - 1) * 100, 'MIRR by the textbook formula', 1e-9);
  near(FN.payback(flows), 3.25, 'payback 3.25 years (first)'); near(FN.payback(flows, { at: 'start' }), 3.25, 'payback counts elapsed periods: the start / end option does not move it');
  const two = [-100, 150, -120, 200];
  near(FN.payback(two, { which: 'first' }), 100 / 150, 'first crossing inside period 1', 1e-9); near(FN.payback(two, { which: 'last' }), 2 + 70 / 200, 'last crossing: +50, -70, then +130 (crosses in period 3)', 1e-9);
  ok(FN.payback([-100, 10, 10]) === null, 'never pays back: null'); ok(FN.irr([100, 50]) === null && FN.irr([-1, -2]) === null, 'no sign change: no IRR'); ok(FN.mirr([-5], 8, 10) === null, 'single flow: no MIRR');
  const an = FN.analyse({ components: [{ name: 'Investment', rate: 8, flows: [-10000, 0, 0, 0, 0, 0] }, { name: 'Receipts', rate: 8, capitalise: true, capRate: 10, flows: [0, 2500, 3000, 3500, 4000, 2000] }], period: 'year', method: 'complex', at: 'end', payback: 'first' });
  near(an.npv, 1966.5, 'analysis NPV', 0.6); near(an.irr, 15.1, 'analysis IRR', 0.05); near(an.mirr, 12.83, 'analysis MIRR picks finance 8 % and capitalisation 10 %', 0.01); near(an.payback, 3.25, 'analysis payback');
  eq(an.rows.length, 6, '6 rows'); near(an.rows[1].factor, 0.9259, 'factor 0.9259 for Y1', 0.0001); near(an.rows[2].pv, 3000 / 1.08 ** 2, 'PV'); near(an.rows[1].cum, -7500, 'cumulative flow'); near(an.rows[5].cum, 5000, 'Y5 cumulative +5,000'); near(an.rows[5].cumPv, an.npv, 'cumulative PV ends at the NPV', 1e-9);
  const tb = FN.analyse({ components: FN.textbookComponents(), period: 'year', method: 'complex', at: 'end', payback: 'first' }); near(tb.npv, 1966.5, 'textbook preset NPV', 0.6); near(tb.payback, 3.25, 'textbook preset payback');
  const hc = FN.handCalculation(tb); ok(hc && hc.matches && /^NPV = -10,000 \+ 2,500 \/ 1\.08 \+ 3,000 \/ 1\.08\^2/.test(hc.text), 'the hand calculation text matches: ' + (hc && hc.text)); ok(FN.handCalculation({ ...tb, options: { ...tb.options, method: 'simple' } }) === null, 'no hand text for the simple method');
  eq(an.financeRate, 8, 'finance rate'); eq(an.reinvestRate, 10, 'reinvest rate'); ok(/year · complex · end of period/.test(an.optionText), 'options stated: ' + an.optionText);
  const an2 = FN.analyse({ components: [{ name: 'Cost', rate: 12, flows: [-100, 0] }, { name: 'In', rate: 5, flows: [0, 120] }], period: 'month' }); near(an2.npv, -100 + 120 / 1.05, 'per-component discount rates apply to their own flows', 1e-9);
  eq(FN.periodFlows([{ date: '2024-07-15', amount: -5 }, { date: '2024-09-02', amount: 7 }], 'month').join(), '-5,0,7', 'monthly buckets');
  eq(FN.periodFlows([{ date: '2024-07-15', amount: -5 }, { date: '2025-02-02', amount: 7 }], 'quarter').join(), '-5,0,7', 'quarterly buckets'); eq(FN.periodFlows([{ date: '2024-07-15', amount: 1 }, { date: '2026-01-01', amount: 2 }], 'year').join(), '1,0,2', 'yearly buckets');
}
{
  const rows = FN.costOfMoney([10912, 31336, 44448, 46536], 10);
  eq(rows.map(r => r.instalment.toFixed(2)).join(), '1091.20,3242.72,4878.19,5574.81', 'instalments 1,091.20 / 3,242.72 / 4,878.19 / 5,574.81');
  eq(rows.map(r => r.cumFin.toFixed(2)).join(), '1091.20,4333.92,9212.11,14786.92', 'cumulative financial cost 1,091.20 / 4,333.92 / 9,212.11 / 14,786.92');
  eq(rows[3].cumFin.toFixed(2), '14786.92', 'asserted at 14,786.92');
  ok(FN.digitTransposition(14768.92, rows[3].cumFin).transposed, 'the book 14,768.92 is a digit transposition of 14,786.92'); ok(!FN.digitTransposition(14000, 14786.92).transposed, 'other differences are not called transpositions');
  eq(FN.costOfMoney([100], 0)[0].instalment, 0, 'zero rate'); eq(FN.monthlyCumulative(new Map([[0, 5], [20, 7], [60, 1]]), START).map(r => r.cum).join(), '5,12,13', 'monthly cumulative from a daily series (Jul, Aug, Sep)');
  const cur = [{ code: 'EUR', symbol: 'EUR', rates: [{ date: '2009-05-11', rate: 2.812 }, { date: '2009-06-22', rate: 2.7364 }] }, { code: 'GBP', rates: [{ date: '2024-07-15', rate: 4 }] }];
  const r1 = FN.convert(100, 'EUR', 'BRL', '2009-05-20', cur, 'BRL'); near(r1.amount, 281.2, 'EUR to base at the rate in force'); eq(r1.rateDate, '2009-05-11', 'says which rate date was used');
  const r2_ = FN.convert(100, 'EUR', 'BRL', '2009-07-01', cur, 'BRL'); near(r2_.amount, 273.64, 'the later rate applies after its date'); eq(r2_.rateDate, '2009-06-22', 'rate date of the later row');
  near(FN.convert(100, 'EUR', 'GBP', '2024-07-20', cur, 'BRL').amount, 100 * 2.7364 / 4, 'cross rate through the base'); ok(FN.convert(1, 'XXX', 'BRL', '2009-05-20', cur, 'BRL').error, 'unknown currency is an error');
  eq(FN.convert(5, 'BRL', 'BRL', '2009-05-20', cur, 'BRL').amount, 5, 'same currency');
  ok(FN.validateCurrency({ code: 'E', rates: [] }) != null && FN.validateCurrency({ code: 'EUR', rates: [{ date: 'x', rate: 1 }] }) != null && FN.validateCurrency({ code: 'EUR', rates: [{ date: '2009-01-01', rate: 0 }] }) != null && FN.validateCurrency({ code: 'EUR', rates: [{ date: '2009-01-01', rate: 2 }] }) == null, 'currency validation');
  const w = FN.exportMultiplierWarnings({ components: [{ id: 'C6', name: 'Funding EUR', currency: 'EUR', unitCost: -3.234 }, { id: 'C1', name: 'Plain', currency: '', unitCost: 1 }] }, 'BRL'); eq(w.length, 1, 'one export warning'); ok(/-3\.234/.test(w[0].text), 'warning names the multiplier');
  const ex = FN.houseAFunding(), rowsF = FN.fundingVsExpense(ex.funding, ex.expense, 'week');
  eq(rowsF.length, 7, 'seven weeks'); eq(rowsF.map(r => r.end).join(), '2009-05-17,2009-05-24,2009-05-31,2009-06-07,2009-06-14,2009-06-21,2009-06-28', 'weeks end on Sunday: 17/05 .. 28/06');
  near(rowsF[0].fundCum, 6776, '17/05 funding 6,776'); near(rowsF[0].expCum, 7370, '17/05 expense 7,370'); ok(rowsF[0].short, '17/05 expense above funding');
  near(rowsF[5].fundCum, 41151, '21/06 funding 41,151'); near(rowsF[5].expCum, 44370, '21/06 expense 44,370'); ok(rowsF[5].short, '21/06 short');
  eq(rowsF.filter(r => r.short).length, 6, 'expense above funding in six of the seven weeks'); ok(!rowsF[6].short, 'last week funded'); near(rowsF[6].flowCum, 251, 'cumulative cash flow +251');
  eq(rowsF.map(r => r.flowPeriod).join(), '-594,-310,-900,-950,-175,-290,3470', 'cash flow per period = funding - expense'); eq(rowsF.map(r => r.flowCum).join(), '-594,-904,-1804,-2754,-2929,-3219,251', 'cumulative');
  eq(FN.shortfallRuns(rowsF).map(r => r.from + '-' + r.to).join(), '0-5', 'one red run over weeks 1-6');
  eq(FN.fundingVsExpense([{ date: '2024-07-01', amount: 5 }], [{ date: '2024-07-03', amount: 4 }], 'month')[0].short, false, 'monthly buckets');
  const tr = FN.generateTranches({ startIso: '2024-07-15', count: 3, every: 'week', total: 100 }); eq(tr.map(t => t.date).join(), '2024-07-15,2024-07-22,2024-07-29', 'weekly tranches'); near(tr.reduce((s, t) => s + t.amount, 0), 100, 'tranches add to the total'); eq(FN.generateTranches({ startIso: '2024-01-31', count: 2, every: 'month', total: 10 }).length, 2, 'monthly');
}

{
  const ex = FN.houseAFunding(), rows = FN.fundingVsExpense(ex.funding, ex.expense, 'week'), d = FN.deferExpense(rows);
  eq(d.rows.map(r => r.spent).join(), '6776,6820,6900,6850,6925,6880,6649', 'delayed expense: each week spends what the cumulative funding allows');
  eq(d.rows.map(r => r.backlog).join(), '594,904,1804,2754,2929,3219,0', 'the carried backlog');
  ok(d.closed && d.gap === 0, 'the gap is closed in the last week (funding 48,051 covers the expense 47,800)'); eq(d.periodsDeferred, 6, 'six weeks have work carried over');
  near(d.rows.reduce((s, r) => s + r.spent, 0), 47800, 'nothing lost: total spent = total expense'); ok(d.rows.every(r => r.cumSpent <= r.fundCum + 1e-9), 'cumulative spend never above cumulative funding');
  const short = FN.deferExpense(FN.fundingVsExpense([{ date: '2024-07-01', amount: 100 }], [{ date: '2024-07-01', amount: 150 }, { date: '2024-07-08', amount: 10 }], 'week'));
  ok(!short.closed && short.gap === 60, 'funding 100 against expense 160: a gap of 60 that no delay can close');
}
{
  let m = FN.emptyFunding(); let r = FN.addTranche(m, { date: '2024-07-22', amount: 500 }); ok(r.ok, 'tranche added'); m = r.model; eq(m.tranches[0].name, 'Funding tranche 1', 'default name');
  ok(!FN.addTranche(m, { date: '22/07/2024', amount: 5 }).ok && !FN.addTranche(m, { date: '2024-07-22', amount: 0 }).ok && !FN.addTranche(m, { date: '2024-07-22', amount: -5 }).ok, 'bad tranches refused');
  r = FN.updateTranche(m, m.tranches[0].id, { amount: '750' }); eq(r.model.tranches[0].amount, 750, 'update coerces to a number'); ok(!FN.updateTranche(m, m.tranches[0].id, { date: 'x' }).ok, 'bad date refused');
  eq(FN.removeTranche(m, m.tranches[0].id).tranches.length, 0, 'remove');
  r = FN.addCurrency(m, { code: 'eur', rates: [{ date: '2009-05-11', rate: 2.8 }] }); ok(r.ok && r.model.currencies[0].code === 'EUR', 'currency code upper-cased'); m = r.model;
  ok(!FN.addCurrency(m, { code: 'EUR' }).ok, 'duplicate currency refused'); ok(!FN.addCurrency({ ...m, base: 'BRL' }, { code: 'BRL' }).ok, 'the base currency is not a row'); ok(!FN.addCurrency(m, { code: 'E' }).ok, 'bad code refused'); ok(!FN.addCurrency(m, { code: 'usd' }, 'USD').ok && FN.addCurrency(m, { code: 'usd' }, 'GBP').ok, 'the derived base currency (project currency, none stored) is not a row either');
  ok(!FN.updateCurrency(m, m.currencies[0].id, { rates: [{ date: '2009-05-11', rate: 0 }] }).ok, 'zero rate refused'); eq(FN.baseCodeOf(null, '£'), 'GBP', 'base code from the symbol'); eq(FN.baseCodeOf({ base: 'EUR' }, '£'), 'EUR', 'explicit base wins');
  eq(FN.normalizeFunding(null).rate, 10, 'defaults'); eq(FN.houseACurrencies().currencies[0].rates[1].rate, 2.7364, 'example EUR rate 22/06/2009');
}
{
  // funding as activities: milestones on NET dates carrying a negative cost, linked in one step
  const { p, ctx } = mk(); let fund = FN.emptyFunding(), cost = C.seedModel(p);
  fund = FN.addTranche(fund, { date: '2024-07-22', amount: 100000 }).model; fund = FN.addTranche(fund, { date: '2024-08-19', amount: 250000, name: 'Second tranche' }).model;
  const lk = FA.linkTranches(p, cost, fund, START);
  eq(lk.added.length, 2, 'two milestones created'); eq(lk.project.activities.length, p.activities.length + 2, 'added to the project'); ok(lk.project.activities.slice(-2).every(a => a.dur === 0 && a.cstr.type === 'SNET' && a.wbs === 'Funding'), 'zero-duration milestones with an SNET');
  eq(lk.project.activities.slice(-2).map(a => a.cstr.day).join(), '7,35', 'on the NET dates (22-Jul = day 7, 19-Aug = day 35)'); ok(lk.fund.tranches.every(t => t.act), 'tranches point at their activity');
  const comp = lk.cost.components.find(c => c.code === 'FND'); ok(comp && comp.funding && !comp.sched && !comp.risk, 'funding component FND: money in, off in scheduling and risk');
  const cpm = E.solveCPM(lk.project), cx = makeCtx(lk.project, cpm, START), calc = C.calcModel(lk.cost, cx);
  near(calc.components[comp.id].total, -350000, 'negative cost: -100,000 and -250,000'); eq(dayToIso(START, cpm.S[lk.added[0].act]), '2024-07-22', 'the milestone sits on its NET date');
  const fe = FA.fundingExpense(calc, lk.cost, lk.fund, dayToIso, START); eq(fe.funding.map(f => f.date + ':' + f.amount).join(), '2024-07-22:100000,2024-08-19:250000', 'funding from the money-in lines'); ok(fe.expense.length > 0 && fe.expense.every(e => e.amount > 0), 'expense = the other positive lines');
  near(fe.expense.reduce((s, e) => s + e.amount, 0), 1013370, 'expense total is the project cost (funding is not expense)');
  const again = FA.linkTranches(lk.project, lk.cost, lk.fund, START); eq(again.added.length, 0, 'linking twice adds nothing');
  const un = FA.unlinkTranche(lk.project, lk.cost, lk.fund, lk.fund.tranches[0].id); eq(un.project.activities.length, p.activities.length + 1, 'unlink removes the milestone'); eq(un.cost.entries.length, 1, 'and its cost entry'); eq(un.fund.tranches.length, 1, 'and the row');
  const loose = FA.fundingExpense(C.calcModel(cost, ctx), cost, fund, dayToIso, START); eq(loose.funding.length, 2, 'unlinked tranches count as funding as they are');
}
{
  const fs = FN.fundingSchedule({ tranches: [{ date: '2024-07-22', amount: 500 }], limit: { amount: 1000, period: 'month' } }, '2024-07-15', 100);
  eq(fs.map(f => f.day + ':' + f.amount).join(), '0:1000,7:500,31:1000,62:1000,92:1000', 'tranche on 22-Jul, then 1,000 on the 15th of every month');
  eq(FN.fundingSchedule({ limit: { amount: 5, period: 'week' } }, '2024-07-15', 20).map(f => f.day).join(), '0,7,14', 'weekly limit');
  eq(FN.fundingSchedule(null, '2024-07-15').length, 0, 'no funding data');
  eq(FN.fundingSchedule({ limit: { amount: 1, period: 'month' } }, '2024-01-31', 70).map(f => f.day).join(), '0,29,60', 'month end start day is clamped (31-Jan, 29-Feb, 31-Mar)');
}

// ============================================================ F73 payments
{
  const { p, ctx } = mk(), cal = p.calendars.wd5;
  eq(P.dueDate(START, cal, '2024-07-31', 10), '2024-08-14', 'Jul payment: 10 wd after 31-Jul = 14-Aug'); eq(P.dueDate(START, cal, '2024-08-31', 10), '2024-09-16', 'a period ending on a Saturday counts from Monday: 16-Sep');
  eq(P.dueDate(START, cal, '2024-09-30', 10), '2024-10-14', 'Sep payment 14-Oct'); eq(P.dueDate(START, cal, '2024-11-21', 10), '2024-12-05', 'Nov payment, period clipped at the project finish: 05-Dec');
  const plan = P.planPayments(ctx, { ...P.defaultOptions(3100000), delayHours: 80 });
  eq(plan.rows.length, 6, 'advance + 5 monthly payments'); eq(plan.rows[0].label, 'Advance 10 %', 'advance label'); near(plan.rows[0].amount, 310000, 'advance 10 % of 3.1m'); eq(plan.rows[0].due, '2024-07-15', 'advance at the project start');
  eq(plan.rows.slice(1).map(r => r.amount).join(), '558000,558000,558000,558000,558000', 'five payments of 558,000'); eq(plan.rows.slice(1).map(r => r.due).join(), '2024-08-14,2024-09-16,2024-10-14,2024-11-14,2024-12-05', 'due dates 14-Aug, 16-Sep, 14-Oct, 14-Nov, 05-Dec');
  near(plan.total, 3100000, 'total generated = contract'); ok(plan.balanced, 'balanced'); eq(plan.delayDays, 10, '80 h = 10 working days of 8 h');
  const adv2 = P.planPayments(ctx, { ...P.defaultOptions(3100000), advance: { type: 'amount', value: 100000 } }); near(adv2.rows[0].amount, 100000, 'advance as an amount'); near(adv2.total, 3100000, 'still balances');
  const none = P.planPayments(ctx, { ...P.defaultOptions(1000), advance: { type: 'pct', value: 0 } }); ok(none.rows[0].kind === 'period', 'no advance row'); near(none.total, 1000, 'rounding goes into the last payment');
  const fixed = P.planPayments(ctx, { ...P.defaultOptions(3100000), fixed: 500000 }); ok(!fixed.balanced && fixed.total !== 3100000, 'fixed amount each that does not reach the contract is reported as not balanced');
  const q = P.planPayments(ctx, { ...P.defaultOptions(3100000), period: 'quarter', advance: { type: 'pct', value: 0 } }); eq(q.rows.length, 2, 'quarterly: Q3 and Q4'); const y = P.planPayments(ctx, { ...P.defaultOptions(3100000), period: 'year' }); eq(y.rows.length, 2, 'yearly: the advance and 2024');
  const ph = P.planPayments(ctx, { ...P.defaultOptions(3100000), mode: 'phases' }, { 'Set-up & enabling': 1, 'Groundworks & foundations': 3 }); eq(ph.rows.length, 7, 'by phases: advance + 6 phases (one milestone per phase finish)'); near(ph.total, 3100000, 'phases balance');
  const phEq = P.planPayments(ctx, { ...P.defaultOptions(3100000), mode: 'phases' }); near(phEq.rows[1].amount, (3100000 - 310000) / 6, 'equal shares without costs', 0.01);
  const d4 = P.planPayments(ctx, { ...P.defaultOptions(3100000), delayHours: 36 }); eq(d4.delayDays, 5, '36 h of 8 h days = 5 working days (rounded up)');
  const made = P.addMilestones(p, ctx, plan, { ...P.defaultOptions(3100000) });
  eq(made.project.activities.length, p.activities.length + 6, 'six milestones added'); ok(made.project.activities.slice(-6).every(a => a.dur === 0 && a.wbs === 'Payment' && a.cstr.type === 'SNET'), 'ordinary zero-duration activities in phase Payment with an SNET on the due date');
  const cpm2 = E.solveCPM(made.project); ok(cpm2.ok, 'solves'); eq(dayToIso(START, cpm2.S[made.rows[1].id]), '2024-08-14', 'the milestone sits on its due date');
  let proj = made.project; const rows = made.rows.map(r => ({ ...r }));
  proj = { ...proj, activities: proj.activities.map(a => (a.id === rows[2].id ? { ...a, cstr: { type: 'SNET', day: a.cstr.day + 3 } } : a)) };
  rows.push({ id: 'PAYX', label: 'Client sign-off', amount: 0, due: '2024-12-09', kind: 'manual', source: 'manual' }); proj = { ...proj, activities: [...proj.activities, { id: 'PAYX', name: 'Client sign-off', dur: 0, preds: [], req: {}, cal: 'wd5', wbs: 'Payment', cstr: { type: 'SNET', day: 147 } }] };
  const cls = P.classify(proj, rows, START); eq(cls.map(c => c.state).join(), 'generated,generated,edited,generated,generated,generated,manual', 'classify: edited and manual are recognised');
  const rr = P.rerun(proj, makeCtx(proj, E.solveCPM(proj), START), rows, plan, { ...P.defaultOptions(3100000) });
  eq(rr.removed.length, 5, 'only the five untouched generated milestones are removed'); eq(rr.kept.join(), rows[2].id + ',PAYX', 'the edited and the manual one are kept'); ok(rr.rows.filter(r => r.source === 'generated').length === 6 && new Set(rr.rows.map(r => r.id)).size === rr.rows.length, 'six fresh generated milestones, ids unique (freed ids are reused)'); ok(rr.project.activities.some(a => a.id === 'PAYX') && rr.project.activities.some(a => a.id === rows[2].id), 'kept ones stay');
  eq(rr.project.activities.filter(a => a.wbs === 'Payment').length, 2 + 6, 'two kept + six new');
  eq(P.removeActivities({ ...p, activities: [...p.activities, { id: 'Z', name: 'z', dur: 0, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' }, { id: 'Y', name: 'y', dur: 0, preds: [{ id: 'Z', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' }] }, ['Z']).activities.find(a => a.id === 'Y').preds.length, 0, 'removing an activity removes its links');
  eq(P.receipts(plan.rows).length, 6, 'receipts for the investment analysis');
  // planning again on the project that already holds the milestones gives the same plan (the payment phase does not move the finish)
  const ctx3 = makeCtx(made.project, E.solveCPM(made.project), START), plan3 = P.planPayments(ctx3, { ...P.defaultOptions(3100000), delayHours: 80 });
  eq(JSON.stringify(plan3.rows.map(r => [r.label, r.due, r.amount])), JSON.stringify(plan.rows.map(r => [r.label, r.due, r.amount])), 'the plan is the same with the milestones in the project');
  eq(P.planPayments(ctx3, { ...P.defaultOptions(3100000), mode: 'phases' }).rows.length, 7, 'by phases the Payment phase is not counted as a phase');
  ok(E.solveCPM(made.project).makespan > E.solveCPM(p).makespan, 'a payment due after the finish does extend the schedule finish (any activity does): the generator says so');
  // edit and add
  const ed = P.editMilestone(made.project, START, made.rows[1].id, { label: 'Payment July (revised)', due: '2024-08-21' }); const ea = ed.activities.find(a => a.id === made.rows[1].id);
  eq(ea.name, 'Payment July (revised)', 'rename'); eq(dayToIso(START, ea.cstr.day), '2024-08-21', 'moved: the SNET follows the due date'); eq(P.classify(ed, made.rows, START)[1].state, 'edited', 'a moved milestone is classified edited');
  const am = P.addManualMilestone(made.project, START, { label: 'Retention release', due: '2025-01-15', amount: 155000 }); eq(am.project.activities.length, made.project.activities.length + 1, 'manual milestone added'); eq(am.row.source, 'manual', 'marked manual'); ok(!made.project.activities.some(a => a.id === am.row.id), 'with a fresh id');
}

// ============================================================ commands (SP-AB-06)
{
  const comps = [{ name: 'Investment', code: 'INV', rate: 8, flows: [-10000, 0, 0, 0, 0, 0] }, { name: 'Receipts', code: 'REC', rate: 8, capitalise: true, capRate: 10, flows: [0, 2500, 3000, 3500, 4000, 2000] }];
  const get = (s) => ({ components: K.applyRules(comps, s) });
  let r = K.runCommands('PROJSETCOST (PERIOD : Y, USEDISCOUNT : Y, SIMPLE : N, END : Y); PROJCALCIRR (); PROJCALCMIRR (); PROJCALCPAYBACK ();', K.defaultSettings(), get);
  eq(r.errors.length, 0, 'runs without errors: ' + r.errors.join('|')); ok(/IRR = 15\.1\d %/.test(r.output[1]), 'PROJCALCIRR ' + r.output[1]); ok(/MIRR = 12\.8\d %/.test(r.output[2]), 'PROJCALCMIRR ' + r.output[2]); ok(/Payback = 3\.25 periods/.test(r.output[3]), 'PROJCALCPAYBACK ' + r.output[3]);
  r = K.runCommands('PROJSETCOST (PERIOD : Q, SIMPLE : Y, END : N); PROJSETPAYBACK (*, COMMON, moment : N)', K.defaultSettings(), get); eq(r.settings.period, 'quarter', 'period Q'); eq(r.settings.method, 'simple', 'simple'); eq(r.settings.at, 'start', 'END N = start of period'); eq(r.settings.payback, 'last', 'moment N = last date');
  r = K.runCommands('PROJSETCOST (BOGUS : 1); PROJSETCOST (PERIOD : X); PROJSETNPV (REC, Z); PROJNOPE (); PROJSETCOST (END : maybe)', K.defaultSettings(), get); eq(r.errors.length, 5, 'five bad lines, five errors: ' + r.errors.join(' | '));
  r = K.runCommands('PROJSETCOST (PF : 1.1, CODEEVA : AC, TYPEEVA : 2, CALCEVA : Y, DEFPF : 1, CODEMIRR : REC, TYPEMIRR : COST)', K.defaultSettings(), get); eq(Object.keys(r.settings.extra).length, 7, 'the 11 keys are accepted (7 stored beyond the four options)');
  r = K.runCommands('PROJSETNPV (INV, COST); PROJSETNPV (X, COMMON)', K.defaultSettings(), get); eq(r.settings.npv.map(f => f.code + ':' + f.type).join(), 'INV:COST,X:COMMON', 'PROJSETNPV (code, type) keeps the Spider pair'); const ap = K.applyRules(comps, r.settings); eq(ap.map(c => c.code).join(), 'INV', 'COST selects the component');
  r = K.runCommands('PROJSETCOST (USEDISCOUNT : N); PROJCALCNPV ()', K.defaultSettings(), get); ok(/NPV = 5000\.00/.test(r.output[1]), 'no discounting: NPV is the plain sum ' + r.output[1]);
  const txt = K.commandsFor({ period: 'month', method: 'simple', at: 'start', payback: 'last', useDiscount: true }, ['INV']); ok(/PERIOD : M/.test(txt) && /SIMPLE : Y/.test(txt) && /END : N/.test(txt) && /moment : N/.test(txt) && /PROJCALCIRR/.test(txt), 'copy commands reproduce the options');
  const rt = K.runCommands(txt, K.defaultSettings(), get); eq(rt.settings.period, 'month', 'round trip period'); eq(rt.settings.at, 'start', 'round trip at'); eq(rt.errors.length, 0, 'round trip runs clean: ' + rt.errors.join('|'));
  const cc = K.commandsFor(K.defaultSettings(), [{ code: 'INV', capitalise: false }, { code: 'REC', capitalise: true }]); ok(/PROJSETNPV \(INV, COST\)/.test(cc) && /PROJSETNPV \(REC, COST\)/.test(cc), 'the default script selects every component');
  const same = K.runCommands(cc, K.defaultSettings(), get); eq(K.applyRules(comps, same.settings).map(c => c.code).join(), 'INV,REC', 'so running it changes nothing');
  eq(K.parseCommands('PROJCALCIRR(); // note\nPROJCALCMIRR ();').length, 2, 'comments and spacing');
}

// ============================================================ constrained scheduling (SP-07-15, SP-08-09, SP-06-32)
{
  const startOf = (cpm, id) => Math.floor(cpm.S[id]);
  const base = miniProject();
  let m = M.emptyMaterials(); let r = M.addMaterial(m, { code: 'CEM', name: 'Cement', unit: 't' }); m = r.model; const mat = r.id;
  m = M.addEntry(m, { mat, kind: 'activity', obj: 'A2', mode: 'fixed', qty: 10, timing: 'start' }).model; m = M.addEntry(m, { mat, kind: 'activity', obj: 'A3', mode: 'fixed', qty: 10, timing: 'start' }).model;
  m = M.addDelivery(m, { mat, date: '2024-07-15', qty: 10, ref: 'D1' }).model; m = M.addDelivery(m, { mat, date: dayToIso(START, 30), qty: 10, ref: 'D2' }).model;
  const cpm0 = E.solveCPM(base); eq(startOf(cpm0, 'A3'), 14, 'A3 normally starts on day 14 (the Monday after A2)');
  const out = X.delayToFit({ E, project: base, startIso: START, violation: X.materialViolation(m) });
  ok(out.ok && out.unresolved.length === 0, 'solved: ' + JSON.stringify(out.unresolved)); eq(out.delays.length, 1, 'one activity is delayed'); eq(out.delays[0].act, 'A3', 'A3 waits for the second delivery'); ok(out.delays[0].to >= 30, 'not before delivery D2 (day 30), got ' + out.delays[0].to);
  ok(startOf(out.cpm, 'A3') >= 30, 'the preview CPM starts A3 on or after day 30'); ok(out.cpm.makespan > cpm0.makespan, 'the project gets longer');
  const after = M.summarize(m, makeCtx(out.project, out.cpm, START))[0]; ok(after.min >= -1e-9, 'balance never negative after the delay'); ok(after.negFrom == null, 'no negative day left');
  eq(out.project.activities.find(a => a.id === 'A3').cstr.type, 'SNET', 'the delay is an ordinary SNET constraint'); eq(base.activities.find(a => a.id === 'A3').cstr, undefined, 'the input project is not changed');
  const cpmCheck = E.solveCPM(out.project); ok(cpmCheck.ok, 'plain CPM solves it'); eq(JSON.stringify(cpmCheck.S), JSON.stringify(out.cpm.S), 'solveCPM reproduces the preview');
  const m2 = M.addDelivery(m, { mat, date: '2024-07-15', qty: 10 }).model; const none = X.delayToFit({ E, project: base, startIso: START, violation: X.materialViolation(m2) }); eq(none.delays.length, 0, 'no violation: no delay'); eq(JSON.stringify(none.cpm.S), JSON.stringify(cpm0.S), 'results equal the unconstrained plan');
  const m3 = { ...m, deliveries: m.deliveries.filter(d => d.ref === 'D1') }; const nf = X.delayToFit({ E, project: base, startIso: START, violation: X.materialViolation(m3) }); eq(nf.unresolved.length, 1, 'a stock with no further supply is reported'); ok(/no further supply/.test(nf.unresolved[0].reason), nf.unresolved[0].reason); eq(nf.delays.length, 0, 'and nothing is delayed pointlessly');
  const started = { ...base, activities: base.activities.map(a => (a.id === 'A3' || a.id === 'A2' ? { ...a, status: 'Active', actStart: 10, remain: 3 } : a)) }; ok(X.delayToFit({ E, project: started, startIso: START, violation: X.materialViolation(m) }).unresolved.length >= 1, 'started activities are not delayed; the problem is reported');
  const back = X.undoDelays(out.project, X.appliedOf(out)); eq(back.activities.find(a => a.id === 'A3').cstr, undefined, 'switching off removes the SNET it added');
  const pre = { ...base, activities: base.activities.map(a => (a.id === 'A3' ? { ...a, cstr: { type: 'SNET', day: 12 } } : a)) }; const out2 = X.delayToFit({ E, project: pre, startIso: START, violation: X.materialViolation(m) });
  eq(X.undoDelays(out2.project, X.appliedOf(out2)).activities.find(a => a.id === 'A3').cstr.day, 12, 'an earlier SNET is restored, not lost');
  const touched = { ...out.project, activities: out.project.activities.map(a => (a.id === 'A3' ? { ...a, cstr: { type: 'SNET', day: 99 } } : a)) }; eq(X.undoDelays(touched, X.appliedOf(out)).activities.find(a => a.id === 'A3').cstr.day, 99, 'a constraint changed by hand since is left alone');
  let cm = C.seedModel(base); cm = C.updateComponent(cm, 'FX', { sched: true }).model; cm = C.addEntry(cm, { comp: 'FX', kind: 'activity', obj: 'A2', fix: 1000 }).model; cm = C.addEntry(cm, { comp: 'FX', kind: 'activity', obj: 'A3', fix: 1000 }).model;
  cm = C.updateComponent(cm, 'RES', { sched: false }).model;
  const fund = [{ day: 0, amount: 1500 }, { day: 25, amount: 1000 }];
  const cf = X.delayToFit({ E, project: base, startIso: START, violation: X.fundingViolation({ costModel: cm, funding: fund }) });
  ok(cf.ok && cf.unresolved.length === 0, 'cost-constrained solved: ' + JSON.stringify(cf.unresolved)); ok(cf.delays.length >= 1 && cf.delays.every(d => d.act === 'A3' || d.act === 'A2'), 'work is delayed to stay within funding');
  let cum = 0; const cc2 = C.calcModel(cm, makeCtx(cf.project, cf.cpm, START)); const dly = new Map(); for (const ln of cc2.lines) if (ln.comp === 'FX') for (const [t, v] of ln.daily) dly.set(t, (dly.get(t) || 0) + v);
  let okFund = true; for (const t of [...dly.keys()].sort((a, b) => a - b)) { cum += dly.get(t); const funded = fund.filter(f => f.day <= t).reduce((s, f) => s + f.amount, 0); if (cum > funded + 0.01) okFund = false; } ok(okFund, 'cumulative expense stays within cumulative funding on every day');
  const small = X.delayToFit({ E, project: base, startIso: START, violation: X.fundingViolation({ costModel: cm, funding: [{ day: 0, amount: 1500 }] }) }); ok(small.unresolved.length === 1 && small.unresolved[0].gap > 0, 'funding gap cannot be closed: reported with the shortfall');
  near(small.unresolved[0].gap, 500, 'shortfall 500 = expense 2,000 - funding 1,500');
  const cm2 = C.updateComponent(cm, 'FX', { sched: false }).model; const noSched = X.delayToFit({ E, project: base, startIso: START, violation: X.fundingViolation({ costModel: cm2, funding: [{ day: 0, amount: 1 }] }) }); eq(noSched.delays.length, 0, 'components not flagged use-in-scheduling never trigger a delay');
  ok(X.isMovable({ id: 'x' }) && !X.isMovable({ id: 'x', status: 'Complete' }) && !X.isMovable({ id: 'x', cstr: { type: 'MSO', day: 3 } }) && !X.isMovable({ id: 'x', kind: 'LOE' }), 'movable rules');
}

console.log('test-ws-c06-finance: ' + n + ' checks passed');
