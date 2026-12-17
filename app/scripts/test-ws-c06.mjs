// Cluster c06 (cost, materials, finance): pure logic of F32 F58 F59 F64 F68 F73 against hand-computed numbers and the engine.
// Run: npm run test:ws-c06
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { makeCtx, dayToIso, isoToDay, fmtMoney, bucketOf } from '../src/workspace/logic/ctx.js';
import * as F from '../src/workspace/logic/costFormula.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const near = (a, b, m, tol = 0.005) => { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); n++; };
const START = '2024-07-15';
const mk = (p = E.buildConstruction()) => { const cpm = E.solveCPM(p); return { p, cpm, ctx: makeCtx(p, cpm, START) }; };

// ============================================================ ctx
{
  eq(dayToIso(START, 0), '2024-07-15', 'day 0');
  eq(dayToIso(START, 21), '2024-08-05', 'day 21');
  eq(isoToDay(START, '2024-08-05'), 21, 'iso -> day');
  eq(fmtMoney(1234.5), '1,234.50', 'money'); eq(fmtMoney(-55000), '-55,000.00', 'negative money'); eq(fmtMoney(1.005), '1.01', 'half up'); eq(fmtMoney(null), '–', 'null');
  eq(bucketOf(START, 0, 'weekly').key, '2024-07-15', 'Monday week'); eq(bucketOf(START, 6, 'weekly').key, '2024-07-15', 'Sunday belongs to the Monday week');
  eq(bucketOf(START, 20, 'quarterly').key, '2024-Q3', 'quarter'); eq(bucketOf(START, 200, 'yearly').key, '2025', 'year');
}

// ============================================================ F32 formulas (SP-08-03)
{
  const comps = [{ id: 'C1', code: 'C1', name: 'Custo Basico' }, { id: 'C5', code: 'C5', name: 'Taxa de reserva', formula: "'Cost:Custo Basico' * 'UserField:cod_cost01'" }];
  const chk = F.checkFormulas(comps, { cod_cost01: 0.1 });
  ok(Object.keys(chk.errors).length === 0 && chk.order.join() === 'C5', "'Cost:..' * 'UserField:..' is accepted");
  const v = F.evaluate(comps[1].formula, comps, (id) => (id === 'C1' ? 40100 : 0), { cod_cost01: 0.1 });
  ok(v.ok, 'evaluates'); near(v.value, 4010, 'reserve fee = 10% of Custo Basico = 4,010.00');
  // the double-quoted form of the acceptance criterion
  ok(F.parseFormula('"Cost:Cost" * "UserField:cod_cost01"').ok, 'double quotes accepted');
  const bad = F.parseFormula("'User_Field:cod_cost01' * 2");
  ok(!bad.ok && /unknown group 'User_Field'/.test(bad.error), "'User_Field:' is rejected: " + bad.error);
  ok(!F.parseFormula("'Cost:'").ok, 'empty name rejected'); ok(!F.parseFormula("'nocolon'").ok, 'missing group rejected');
  ok(!F.parseFormula('1 +').ok && !F.parseFormula('(1').ok && !F.parseFormula('').ok && !F.parseFormula('2 $ 3').ok, 'malformed formulas are refused');
  near(F.evaluate('10% * 200 + 3', [], () => 0, {}).value, 23, 'percent literal');
  near(F.evaluate('-(2 + 3) * 4', [], () => 0, {}).value, -20, 'unary minus and parentheses');
  ok(!F.evaluate('1 / 0', [], () => 0, {}).ok, 'division by zero is an error');
  // circular reference names the components
  const cyc = F.checkFormulas([{ id: 'A', code: 'A', name: 'Taxa de reserva', formula: "'Cost:B'" }, { id: 'B', code: 'B', name: 'Valor total', formula: "'Cost:A'" }], {});
  ok(/circular reference: .*Taxa de reserva.*Valor total/.test(cyc.errors.A) && cyc.errors.B, 'a circular reference is refused naming the components: ' + cyc.errors.A);
  ok(/no component 'Nope'/.test(F.checkFormulas([{ id: 'A', code: 'A', name: 'A', formula: "'Cost:Nope'" }], {}).errors.A), 'unknown component');
  ok(/no user field/.test(F.checkFormulas([{ id: 'A', code: 'A', name: 'A', formula: "'UserField:x'" }], {}).errors.A), 'unknown user field');
  // update refuses a circular edit
  let m = C.emptyModel(); let r = C.addComponent(m, { code: 'A', name: 'Alpha', basis: 'amount', quantity: 1 }); m = r.model;
  r = C.addComponent(m, { code: 'B', name: 'Beta', basis: 'formula', formula: "'Cost:Alpha'" }); m = r.model;
  r = C.updateComponent(m, m.components[0].id, { formula: "'Cost:Beta'", basis: 'formula' });
  ok(!r.ok && /circular/.test(r.error), 'updateComponent refuses a circular formula: ' + r.error);
}

// ============================================================ F32 calculation on Riverside
{
  const { p, cpm, ctx } = mk();
  const model = C.seedModel(p);
  eq(model.components.map(c => c.code).join(), 'TD,FX,RES,LD', 'default components migrated from today\'s costs');
  const calc = C.calcModel(model, ctx);
  near(calc.components.TD.total, 93 * 8500, 'TD = 93 wd x 8,500 = 790,500');
  near(calc.components.RES.total, 222870, 'RES rate card = 222,870 (the sum of units x rate x days)');
  near(calc.components.LD.total, 0, 'LD 0 (93 wd < deadline 105)');
  near(calc.total.total, 1013370, 'total 1,013,370 (F58 Project row)');
  near(calc.total.actual, 0, 'nothing is actual with the data date at day 0');
  const rec = C.reconcile(calc, ctx, E);
  ok(rec.ok, 'reconcile: ' + JSON.stringify(rec.checks.filter(c => !c.ok)));
  const td = rec.checks.find(c => c.id === 'td'); near(td.b, E.computeCosts(p, cpm).timeCost, 'TD check compares with computeCosts.timeCost');
  // the same number as Dashboard time cost to the cent
  near(calc.components.TD.total, E.computeCosts(p, cpm).timeCost, 'equals engine time cost');
  // late project: penalty
  const late = { ...p, deadlineWd: 80 }; const lc = C.calcModel(C.seedModel(late), makeCtx(late, E.solveCPM(late), START));
  near(lc.components.LD.total, (93 - 80) * 15000, 'LD = working days late x rate (13 x 15,000)');
  near(C.reconcile(lc, makeCtx(late, E.solveCPM(late), START), E).checks.find(c => c.id === 'ld').b, E.computeCosts(late, E.solveCPM(late)).penalty, 'LD equals engine penalty');
}

// entries: fixed / per hour / per volume, discount, periods (SP-08-02, SP-08-05)
{
  const { p, ctx } = mk();
  let m = C.seedModel(p);
  // A4: 30-Jul .. 08-Aug, 8 working days = 64 h. FX lump 2,000
  let r = C.addEntry(m, { comp: 'FX', kind: 'activity', obj: 'A4', fix: 2000 }); ok(r.ok, 'FX entry'); m = r.model;
  // HAUL: 1,200 m3 at 6.50, 7.00 from 05-Aug, +3% from 02-Sep, 5% discount. 4 days at 6.50 + 4 days at 7.00
  r = C.addComponent(m, { code: 'HAUL', name: 'Spoil haulage', basis: 'volume', unitCost: 6.5, discount: 5 }); m = r.model; const haul = r.id;
  m = C.setVolume(m, 'A4', 1200, 'm3');
  r = C.setPeriods(m, haul, [{ date: '2024-08-05', rate: 7 }, { date: '2024-09-02', pct: 3 }]); ok(r.ok, 'periods'); m = r.model;
  r = C.addEntry(m, { comp: haul, kind: 'activity', obj: 'A4' }); ok(r.ok, 'per-volume entry'); m = r.model;
  const calc = C.calcModel(m, ctx);
  near(calc.components.FX.total, 2000, 'fixed lump sum 2,000');
  const hl = calc.lines.find(l => l.comp === haul);
  near(hl.gross, 4 * 150 * 6.5 + 4 * 150 * 7, 'gross = 4 x 150 x 6.50 + 4 x 150 x 7.00 = 8,100');
  near(hl.plan, 7695, 'less 5% (405.00) = 7,695.00');
  near(calc.components[haul].discountAmt, 405, 'discount amount shown');
  ok(isFinite(C.rateAt(m, m.components.find(c => c.id === haul), 5, START)), 'rate');
  near(C.rateAt(m, m.components.find(c => c.id === haul), 0, START), 6.5, 'base rate before the first period');
  near(C.rateAt(m, m.components.find(c => c.id === haul), 21, START), 7, 'rate from 05-Aug');
  near(C.rateAt(m, m.components.find(c => c.id === haul), 50, START), 7.21, '+3 % from 02-Sep = 7.21');
  const rows = C.periodRows(m, m.components.find(c => c.id === haul), START, F_days(ctx, 'A4'));
  eq(rows.map(x => x.days).join(), '4,4,0', 'period table: A4 days priced at each rate');
  // per hour on an activity: 232.5 /h x 64 h = 14,880 (same as the rate card on A4)
  r = C.addComponent(m, { code: 'HR', name: 'Hire by hour', basis: 'hour', unitCost: 232.5 }); m = r.model; const hr = r.id;
  r = C.addEntry(m, { comp: hr, kind: 'activity', obj: 'A4' }); m = r.model;
  const c2 = C.calcModel(m, ctx);
  near(c2.lines.find(l => l.comp === hr).plan, 232.5 * 64, 'hour x working hours = 14,880.00');
  near(c2.components.RES.total, 222870, 'RES unchanged by entries elsewhere');
  // total = Fix + Hour x hours + PerVolume x volume - discount: all three on one entry with explicit rates
  r = C.addComponent(m, { code: 'MIX', name: 'Mixed', basis: 'fixed', unitCost: 1, discount: 10 }); m = r.model; const mix = r.id;
  r = C.addEntry(m, { comp: mix, kind: 'activity', obj: 'A4', fix: 100, hour: 2, vol: 0.5 }); ok(r.ok); m = r.model;
  const c3 = C.calcModel(m, ctx); near(c3.lines.find(l => l.comp === mix).plan, (100 + 2 * 64 + 0.5 * 1200) * 0.9, 'Fix + Hour x hours + PerVolume x volume, less 10 %');
  // entries on assignment, resource, phase, project
  r = C.addComponent(m, { code: 'OT', name: 'Overtime', basis: 'hour', unitCost: 10 }); m = r.model; const ot = r.id;
  r = C.addEntry(m, { comp: ot, kind: 'assignment', obj: 'A4|EXC' }); m = r.model;
  near(C.calcModel(m, ctx).lines.find(l => l.comp === ot).plan, 10 * 2 * 64, 'assignment: rate x resource-hours (2 excavators x 64 h)');
  r = C.addComponent(m, { code: 'RFEE', name: 'Resource fee', basis: 'fixed', unitCost: 1 }); m = r.model; const rfee = r.id;
  r = C.addEntry(m, { comp: rfee, kind: 'resource', obj: 'PIL', fix: 900 }); m = r.model;
  const c4 = C.calcModel(m, ctx); const rf = c4.lines.filter(l => l.comp === rfee); near(rf.reduce((s, l) => s + l.plan, 0), 900, 'resource fee spreads over the activities it works (A7, A8): total 900'); ok(rf.length === 2, 'one line per activity');
  r = C.addComponent(m, { code: 'PH', name: 'Phase fee', basis: 'fixed', unitCost: 1 }); m = r.model; const phf = r.id;
  r = C.addEntry(m, { comp: phf, kind: 'phase', obj: 'Superstructure', fix: 600 }); m = r.model;
  const c5 = C.calcModel(m, ctx); near(c5.byPhase['Superstructure'].total - C.calcModel({ ...m, entries: m.entries.filter(e => e.comp !== phf) }, ctx).byPhase['Superstructure'].total, 600, 'phase entry lands on the phase');
  r = C.addEntry(m, { comp: 'FX', kind: 'activity', obj: 'NOPE', fix: 5 }); m = r.model; ok(C.calcModel(m, ctx).issues.length === 1, 'an entry on a missing object is reported, not guessed');
  // refusals
  ok(!C.addEntry(m, { comp: 'TD', kind: 'activity', obj: 'A4' }).ok, 'default component takes no entries');
  ok(!C.addComponent(m, { code: 'fx' }).ok, 'duplicate code (case-insensitive) refused');
  ok(!C.updateComponent(m, 'FX', { discount: 120 }).ok, 'discount over 100 refused');
  ok(!C.removeComponent(m, 'TD').ok, 'default component cannot be deleted');
}
function F_days(ctx, id) { const a = ctx.byId.get(id); const out = []; for (let t = Math.floor(ctx.cpm.S[id]); t < ctx.cpm.F[id]; t++) if (ctx.project.calendars.wd5.isWork[t]) out.push(t); void a; return out; }

// planned / actual split at the data date, hand-entered fact, profile buckets (SP-08-06)
{
  const p0 = E.buildConstruction(), p = { ...p0, dataDate: 15 };
  const cpm = E.solveCPM(p), ctx = makeCtx(p, cpm, START);
  const calc = C.calcModel(C.seedModel(p), ctx);
  // not-started work cannot begin before the data date, so the plan runs 15 days later: 104 working days in all, 11 behind the data date
  near(calc.components.TD.actual, 11 * 8500, 'actual = the 11 working days before the data date');
  near(calc.components.TD.planned, 93 * 8500, 'planned = the 93 after it');
  near(calc.components.TD.total, 104 * 8500, 'actual + planned = total (the engine time cost of the shifted plan)');
  near(calc.components.TD.total, E.computeCosts(p, cpm).timeCost, 'equals the engine time cost with a data date');
  // profile: weekly, monthly, quarterly, yearly, daily all add up to the total
  for (const k of C.BUCKETS_FOR_TEST || ['daily', 'weekly', 'monthly', 'quarterly', 'yearly']) {
    const prof = C.profileOf(calc, ctx, k);
    near(prof.reduce((s, b) => s + b.total, 0), calc.total.total, k + ' profile adds up to the total', 0.01);
    near(prof[prof.length - 1].cum, calc.total.total, k + ' cumulative ends at the total', 0.01);
  }
  const wk = C.profileOf(calc, ctx, 'weekly');
  near(wk.reduce((s, b) => s + b.actual, 0), calc.total.actual, 'weekly actual sums to actual'); ok(wk[0].actual > 0 && wk[wk.length - 1].actual === 0, 'actual early, planned late');
  eq(C.profileOf(calc, ctx, 'yearly').length, 1, 'one yearly bucket (2024)'); eq(C.profileOf(calc, ctx, 'quarterly').map(b => b.key).join(), '2024-Q3,2024-Q4', 'quarters');
  eq(C.profileOf(calc, ctx, 'monthly').map(b => b.key).join(), '2024-07,2024-08,2024-09,2024-10,2024-11,2024-12', 'months (the plan runs to December once pushed to the data date)');
  ok(C.reconcile(calc, ctx, E).ok, 'reconciles with a data date');
  // a hand-entered fact replaces the part that fell before the data date
  let m = C.seedModel(p); let r = C.addEntry(m, { comp: 'FX', kind: 'activity', obj: 'A2', fix: 1000, fact: 400 }); m = r.model;
  const c2 = C.calcModel(m, ctx), l = c2.lines.find(x => x.comp === 'FX');
  near(l.actual, 400, 'fact 400 is the actual'); near(l.planned + l.actual, 400 + l.planned, 'total = fact + remaining plan');
  near(c2.daily.get(14).actual > 0 ? 1 : 0, 1, 'fact is phased over the days behind the data date');
  let before = 0; c2.daily.forEach((v) => { before += v.actual; }); near(before - calc.total.actual, 400, 'fact adds 400 to the profile actual (the plan before the data date is replaced)', 0.01);
}

// use in risk / scheduling, migration, House A estimate (SP-08-01, SP-08-04, SP-20-19)
{
  const { p, ctx } = mk();
  let m = C.seedModel(p);
  m = C.updateComponent(m, 'LD', { risk: false, sched: false }).model; m = C.updateComponent(m, 'FX', { sched: false }).model;
  const calc = C.calcModel(m, ctx);
  near(C.costByUse(calc, m, 'sched').total, 222870, 'use in scheduling counts only the flagged components (TD is off by default, FX and LD switched off here)');
  near(C.costByUse(calc, C.seedModel(p), 'sched').total, 222870, 'default: rate card counts, time-related cost does not');
  near(C.costByUse(calc, m, 'risk').total, 790500 + 222870, 'use in risk');
  const mig = C.migrateFixedFromSetup(C.seedModel(p), p, { activities: { A4: { fixed: 500 }, A5: { fixed: 250 }, ZZ: { fixed: 99 } } });
  eq(mig.added, 2, 'setup fixed amounts become FX entries (unknown ids skipped)');
  const lump = C.migrateFixedFromSetup(C.seedModel(p), p, { lumpSums: [{ act: 'A4', amount: 1000 }, { wbs: 'Superstructure', amount: 900 }] }); eq(lump.added, 1 + 4, 'a lump sum per activity and one split over the four Superstructure activities'); near(C.calcModel(lump.model, ctx).components.FX.total, 1900, 'lump sums add to 1,900 (the split keeps its total)'); near(C.calcModel(lump.model, ctx).byPhase['Superstructure'].total - C.calcModel(C.seedModel(p), ctx).byPhase['Superstructure'].total, 900, 'the WBS lump lands on its phase'); near(C.calcModel(mig.model, ctx).components.FX.total, 750, 'FX = the setup fixed total');
  // House A estimate
  const cf = C.houseAModel(), cc = C.calcModel(cf, ctx);
  const by = Object.fromEntries(Object.values(cc.components).map(r => [r.code, r]));
  near(by.C5.total, 4010, 'Reserve fee = 4,010.00'); near(by.C6.total, -55000, 'income -55,000.00 (unit cost -3.234)');
  near(by.C6.formulaTotal, 27368.58, 'formula total 27,368.58 shown beside it'); near(by.C6.qty, 55000 / 3.234, 'quantity before the unit cost');
  near(by.C1.total + by.C2.total, 43600, 'Investimento 43,600'); near(by.C3.total, 2880, 'Operacao'); near(by.C4.total, 1200, 'Despesas');
  near(by.C1.total + by.C2.total + by.C3.total + by.C4.total + by.C5.total, 51690, 'Custo Total 51,690.00');
  near(cc.total.total, 51690 - 55000, 'all six = -3,310.00 (Fluxo de Caixa)');
  near(cc.daily.size > 0 ? 1 : 0, 1, 'estimate lines are spread over the project');
  const st = C.calcModel(C.setOptions(cf, { distribution: 'start' }), ctx); eq([...st.daily.keys()].length, 1, 'distribution template: all at start');
}

// ============================================================ F59 materials (SP-07-13, SP-18-18, SP-20-18, SP-07-17)
function miniProject() {
  // 4 activities on a 5-day week, 8 h/day: A1 5d, A2 5d (40 h), A3 5d, HAM 27d (216 h); resource C (1 unit on A2)
  const cal = E.makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 200);
  const A = (id, dur, preds, req) => ({ id, name: id, dur, preds, req: req || {}, cal: 'wd5', wbs: 'W' });
  return { key: 'mini', name: 'mini', unit: 'wd', horizon: 200, defaultCal: 'wd5', calendars: { wd5: cal }, resources: [{ id: 'C', name: 'Resource C', cap: 5, rate: 10 }, { id: 'T', name: 'Truck', cap: 2, rate: 5 }],
    activities: [A('A1', 5, [], {}), A('A2', 5, [{ id: 'A1', type: 'FS', lag: 0 }], { C: 1 }), A('A3', 5, [{ id: 'A2', type: 'FS', lag: 0 }], {}), A('HAM', 27, [], { T: 1 })], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£' };
}
{
  const p = miniProject(), cpm = E.solveCPM(p), ctx = makeCtx(p, cpm, START);
  let m = M.emptyMaterials(), r;
  const mat = (patch) => { r = M.addMaterial(m, patch); assert.ok(r.ok, r.error); m = r.model; return r.id; };
  const water = mat({ code: 'W01', name: 'Water', unit: 'L' }), gas = mat({ code: 'G01', name: 'Gasoline', unit: 'L', type: 'supply', flag: 'inputs to confirm' }), sports = mat({ code: 'S01', name: 'Sports drink', unit: 'L' });
  const add = (e) => { r = M.addEntry(m, e); assert.ok(r.ok, r.error); m = r.model; };
  add({ mat: water, kind: 'activity', obj: 'A1', mode: 'fixed', qty: 1000 }); add({ mat: water, kind: 'activity', obj: 'A3', mode: 'fixed', qty: 1000 });
  add({ mat: water, kind: 'activity', obj: 'A2', mode: 'hour', rate: 10 });
  add({ mat: water, kind: 'assignment', obj: 'A2|C', mode: 'hour', rate: 0.4 });  // resource C drinks 0.4 L/h: 16 L on 40 h
  add({ mat: sports, kind: 'activity', obj: 'A2', mode: 'hour', rate: 0.5 });
  add({ mat: water, kind: 'activity', obj: 'HAM', mode: 'hour', rate: -30 }); add({ mat: gas, kind: 'activity', obj: 'HAM', mode: 'hour', rate: -20 });
  const ev = M.consumptionEvents(m, ctx), by = (mt, act) => ev.filter(e => e.mat === mt && (!act || e.act === act)).reduce((s, e) => s + e.qty, 0);
  near(by(water, 'A1') + by(water, 'A3'), 2000, 'water 1,000 L fixed on activities 1 and 3');
  near(by(water, 'A2'), 10 * 40 + 0.4 * 40, 'activity 2: 10 L/h x 40 h = 400 L, plus 16 L from resource C = 416 L');
  near(M.entryEvents(m, ctx, m.entries[2]).reduce((s, e) => s + e.qty, 0), 400, '10 L/h x 40 h = 400 L');
  near(by(sports), 0.5 * 40, 'sports drink 0.5 L/h x hours');
  near(by(water, 'HAM'), -6480, 'hammock supplies water: -30 L/h x 216 h = -6,480 L');
  near(by(gas), -4320, 'hammock gasoline: -20 L/h x 216 h = -4,320 L (the book prints -4,104: inputs to confirm)');
  const sum = M.summarize(m, ctx), row = (id) => sum.find(x => x.id === id);
  near(row(water).consumption, 2416, 'water consumption 1,000 + 1,000 + 416'); near(row(water).supply, 6480, 'water supply 6,480'); near(row(water).net, 2416 - 6480, 'net = consumption - supply = -4,064');
  near(row(gas).net, -4320, 'gasoline net'); near(row(gas).supply, 4320, 'gasoline supply'); eq(row(gas).mat.flag, 'inputs to confirm', 'flagged figure');
  // kit (set): entries on a set expand to members
  let s2 = M.sets.add(m, { code: 'KIT', name: 'Safety kit' }); m = s2.model;
  const h1 = M.addMaterial(m, { code: 'H01', name: 'Hard hat', unit: 'pcs', type: 'reusable' }); m = h1.model;
  const h2 = M.addMaterial(m, { code: 'H02', name: 'Hi-vis vest', unit: 'pcs', type: 'reusable' }); m = h2.model;
  m = M.setMember(m, 'sets', s2.id, h1.id, true); m = M.setMember(m, 'sets', s2.id, h2.id, true);
  add({ mat: s2.id, kind: 'activity', obj: 'A3', mode: 'fixed', qty: 24 });
  const e2 = M.consumptionEvents(m, ctx); near(e2.filter(e => e.mat === h1.id).reduce((s, e) => s + e.qty, 0), 24, 'a kit gives each member the quantity'); near(e2.filter(e => e.mat === h2.id).reduce((s, e) => s + e.qty, 0), 24, 'second member');
  // centres hold a material at most once
  const c1 = M.centres.add(m, { code: 'FLU', name: 'Fluids' }); m = c1.model; const c2 = M.centres.add(m, { code: 'STR', name: 'Structure' }); m = c2.model;
  m = M.setMember(m, 'centres', c1.id, water, true); m = M.setMember(m, 'centres', c2.id, water, true);
  ok(!m.centres.find(c => c.id === c1.id).members.includes(water) && m.centres.find(c => c.id === c2.id).members.includes(water), 'a material is in one centre');
  // profile: Material A 600 fixed with +250 at start and +250 at finish on activity 2
  const mA = M.addMaterial(m, { code: 'MA', name: 'Material A', unit: 'pcs' }); m = mA.model;
  add({ mat: mA.id, kind: 'activity', obj: 'A2', mode: 'fixed', qty: 600, timing: 'start' }); add({ mat: mA.id, kind: 'activity', obj: 'A2', mode: 'profile', atStart: 250, atFinish: 250 });
  const eA = M.consumptionEvents(m, ctx).filter(e => e.mat === mA.id), a2 = ctx.cpm.S.A2;
  near(eA.reduce((s, e) => s + e.qty, 0), 1100, 'profile adds +250 at start and +250 at finish to the fixed 600'); near(eA.filter(e => e.t === Math.floor(a2)).reduce((s, e) => s + e.qty, 0), 850, '850 on the first day of activity 2 (600 fixed + 250 at start)');
  // refusals
  ok(!M.addMaterial(m, { code: 'w01' }).ok, 'duplicate code'); ok(!M.addEntry(m, { mat: 'nope', kind: 'activity', obj: 'A1' }).ok, 'unknown material'); ok(!M.addEntry(m, { mat: water, kind: 'activity', obj: 'A1', qty: 'abc' }).ok, 'non numeric qty');
  ok(!M.addDelivery(m, { mat: water, date: '2024-13-40', qty: 5 }).ok && !M.addDelivery(m, { mat: water, date: '2024-08-01', qty: 0 }).ok, 'bad delivery refused');
  // removing a material removes its entries
  const rm = M.removeMaterial(m, water); ok(!rm.entries.some(e => e.mat === water) && !rm.materials.some(x => x.id === water), 'remove cascades');
}

// concrete C30: price periods, deliveries, deficit, balance, warnings (SP-07-14, SP-07-17)
{
  const { p, ctx } = mk();
  let m = M.emptyMaterials(), r = M.addMaterial(m, { code: 'C30', name: 'Concrete C30/37', unit: 'm3', price: 115 }); m = r.model; const conc = r.id;
  r = M.setPrices(m, conc, [{ date: '2024-09-02', price: 121 }]); m = r.model;
  // A12 and A13 each pour 20 m3 evenly over their days; 10 m3 arrive on 26-Aug and 20 m3 on 04-Sep
  const put = (e) => { r = M.addEntry(m, e); assert.ok(r.ok, r.error); m = r.model; };
  put({ mat: conc, kind: 'activity', obj: 'A12', mode: 'volume', rate: 1, volume: 20 }); put({ mat: conc, kind: 'activity', obj: 'A13', mode: 'volume', rate: 1, volume: 20 });
  for (const d of [{ date: '2024-08-26', qty: 10, ref: 'D1' }, { date: '2024-09-04', qty: 20, ref: 'D2' }]) { r = M.addDelivery(m, { mat: conc, ...d }); assert.ok(r.ok, r.error); m = r.model; }
  const sum = M.summarize(m, ctx)[0];
  near(sum.consumption, 40, 'concrete consumption 40.0 m3'); near(sum.supply, 30, 'supply 30.0'); near(sum.net, 10, 'net +10.0');
  // cost plan: A13 = days 44..52 (28-Aug..05-Sep) 7 working days, A12 days 49..57; price 115 before 02-Sep (day 49), 121 from it
  const evs = M.consumptionEvents(m, ctx).filter(e => e.qty > 0); let cost = 0;
  for (const e of evs) cost += e.qty * (e.t >= 49 ? 121 : 115);
  near(sum.cost, cost, 'cost plan prices each day at the price in force'); ok(sum.cost > 40 * 115 && sum.cost < 40 * 121, 'between the two prices');
  ok(sum.min < 0 && sum.negFrom != null, 'balance goes negative'); near(sum.deficit, 10, 'Quantity [Deficit] = 10.0 m3 short (A12 / A13)');
  eq(sum.cause === 'A12' || sum.cause === 'A13', true, 'caused by A12 or A13');
  const w = M.warnings(m, ctx); ok(w.some(x => x.kind === 'negative' && x.mat === conc && x.date === dayToIso(START, sum.negFrom)), 'warning: material, date negative, activity');
  // balance steps are cumulative supply minus consumption
  const last = sum.steps[sum.steps.length - 1]; near(last.bal, -10, 'ends at -10'); ok(sum.min < -10 && sum.minT != null, 'lowest balance is worse than the end balance (D2 arrives late)');
  const fl = M.flows(m, ctx, conc, 'weekly'); near(fl.reduce((s, x) => s + x.supply, 0), 30, 'flows: supply'); near(fl.reduce((s, x) => s + x.consumption, 0), 40, 'flows: consumption'); near(fl[fl.length - 1].balance, -10, 'flows: balance at the end of the last week');
  // budget warning: not an abort
  m = { ...m, budgets: { [conc]: 4000 } }; ok(M.warnings(m, ctx).some(x => x.kind === 'budget'), 'cost above budget is a warning');
  // deficit by activity
  const dba = M.deficitByActivity(m, ctx); near(dba.reduce((s, x) => s + x.deficit, 0) > 0 ? 1 : 0, 1, 'deficit by activity');
  // materials on activities + totals
  const on = M.materialsOnActivities(m, ctx); ok(on.map(x => x.act).join() === 'A13,A12', 'material rows by activity in schedule order');
  eq(M.materialTotals(m, ctx)[0].consumption, 40, 'totals beside resource totals');
  // a delivery covering everything: no warning
  r = M.addDelivery(m, { mat: conc, date: '2024-08-01', qty: 20 }); m = r.model; ok(!M.warnings(m, ctx).some(x => x.kind === 'negative'), 'enough supply: no negative warning');
  // cost entries on a material: component per volume rate x consumption (F32 kind material)
  let cm = C.seedModel(p); const hr = C.addComponent(cm, { code: 'HND', name: 'Handling', basis: 'volume', unitCost: 2 }); cm = hr.model;
  cm = C.addEntry(cm, { comp: hr.id, kind: 'material', obj: conc }).model;
  near(C.calcModel(cm, ctx, { materials: m }).components[hr.id].total, 80, 'handling 2 per m3 x 40 m3 on the material');
}

// actual material costs (SP-07-16)
{
  const { ctx } = mk();
  let m = M.emptyMaterials(); m = M.addMaterial(m, { code: 'C30', name: 'Concrete', unit: 'm3', price: 120 }).model; m = M.addMaterial(m, { code: 'R50', name: 'Rebar', unit: 't', price: 675 }).model;
  let r = M.addActual(m, { mat: 'M1', period: '2024-08', qty: 230 }); ok(r.ok, 'hand entry'); m = r.model; near(m.actuals[0].cost, 27600, '230 m3 x 120 = 27,600 (price of the material when no unit cost is given)');
  ok(!M.addActual(m, { mat: 'M1', period: '2024-8', qty: 1 }).ok && !M.addActual(m, { mat: 'M1', period: '2024-08', qty: -3 }).ok, 'bad rows refused');
  const imp = M.parseActualsCsv(m, 'code,period,qty,unit cost\nR50,2024-08,16,675\nXXX,2024-08,1\nC30;2024-09;5\n'); eq(imp.added, 2, 'import from the cost template'); eq(imp.errors.length, 1, 'unknown code listed');
  near(M.actualCost(imp.model), 27600 + 16 * 675 + 5 * 120, 'actual cost totals hand and imported rows'); ok(imp.model.actuals.some(a => a.source === 'cost template'), 'source recorded');
  ok(M.plannedRows(imp.model, ctx).every(x => x.source === 'planned'), 'planned rows are labelled planned');
}

// resource totals and the Riverside example
{
  const { p, ctx } = mk();
  const rt = M.resourceTotals(ctx), hrs = Object.fromEntries(rt.map(r => [r.id, r.hours]));
  let exc = 0, lab = 0; for (const a of p.activities) { if (a.req.EXC) exc += a.req.EXC * a.dur * 8; if (a.req.LAB) lab += a.req.LAB * a.dur * 8; }
  near(hrs.EXC, exc, 'excavator hours = units x 8 h x days'); near(hrs.LAB, lab, 'laborer hours'); near(hrs.EXC, 408, 'excavators 408 h (the F59 report totals)'); near(hrs.LAB, 3368, 'laborers 3,368 h');
  const ex = M.riversideExample(), s = M.summarize(ex, ctx), by = Object.fromEntries(s.map(r => [r.mat.code, r]));
  eq(s.length, 7, 'seven materials in the example'); eq(ex.sets.length, 1, 'one set'); eq(ex.centres.length, 3, 'three centres');
  near(by.C30.consumption, 40, 'concrete 20 + 20 m3'); near(by.C30.supply, 30, 'concrete supply 10 + 20'); near(by.C30.deficit, 10, 'concrete is 10.0 m3 short on A12 / A13'); ok(by.C30.negFrom != null, 'concrete goes negative');
  near(by.R50.consumption, 3.2, 'rebar 1.6 t x 2'); near(by.R50.deficit, 0, 'rebar covered'); near(by.F18.consumption, 320, 'formwork 160 x 2'); near(by.P30.consumption, 120, 'drain pipe');
  near(by.H01.consumption, 24, 'hard hats 24 from the kit'); near(by.H02.consumption, 24, 'vests'); near(by.H03.consumption, 24, 'glasses');
  ok(M.warnings(ex, ctx).some(w => w.kind === 'negative' && w.mat === 'M1'), 'concrete warning'); eq(M.warnings(ex, ctx).filter(w => w.kind === 'negative').length, 1, 'only concrete is negative');
  ok(M.warnings(ex, ctx).some(w => w.kind === 'budget'), 'concrete cost is above its 4,500 budget (40 m3 at 115-121)');
}

// the other cost screens: risk items, Time-Cost fixed reconcile, resource Quantity [Deficit]
{
  const { p, ctx } = mk(); let m = C.seedModel(p);
  m = C.updateComponent(m, 'LD', { risk: false }).model; m = C.addEntry(m, { comp: 'FX', kind: 'activity', obj: 'A4', fix: 500 }).model;
  const calc = C.calcModel(m, ctx), ri = C.riskItems(calc, m);
  near(ri.projectLevel, 790500, 'time-related cost is project level'); near(ri.items.A4.fixed, 500, 'fixed lump on A4'); near(ri.items.A4.timeDep, 14880, 'rate card on A4 follows the duration');
  near(ri.total, 790500 + 222870 + 500, 'risk total'); const off = C.riskItems(calc, C.updateComponent(m, 'RES', { risk: false }).model); near(off.total, 790500 + 500, 'a component not flagged use-in-risk is left out');
  const rc = C.reconcileTimeCost(calc, { per: { A4: { td: 0, fixed: 500 } } }); ok(rc && rc.ok, 'FX equals the Time-Cost fixed 500'); ok(!C.reconcileTimeCost(calc, { per: { A4: { td: 0, fixed: 400 } } }).ok, 'a different fixed amount is flagged'); ok(C.reconcileTimeCost(calc, { per: {} }) === null, 'no fixed amounts in the setup: nothing to compare');
  const rd = M.resourceDeficits(p, E.solveCPM(p).usage), by = Object.fromEntries(rd.map(r => [r.id, r]));
  ok(by.EXC.deficit > 0 && by.EXC.peak === 3 && by.EXC.days >= 1, 'CPM plan: excavators demand 5 against 2 on the worst day: deficit peak 3 (' + by.EXC.deficit + ' unit-days)');
  const lev = E.airl(p, E.makeOrder(p, 'LST')); near(M.resourceDeficits(p, lev.usage).reduce((s, r) => s + r.deficit, 0), 0, 'a levelled plan has no deficit');
}

// strings: English and Indonesian carry the same keys, and every key a c06 window uses exists (dynamic keys by prefix)
// ============================================================ canvas alignment c06: material series, CSV round trip, Gantt rows, EVA actual cost
import * as X from '../src/workspace/logic/eva.js';
{
  const p = miniProject(), cpm = E.solveCPM(p), ctx = makeCtx(p, cpm, START);
  let m = M.emptyMaterials(), r = M.addMaterial(m, { code: 'W01', name: 'Water', unit: 'L', price: 2 }); m = r.model; const w = r.id;
  r = M.addEntry(m, { mat: w, kind: 'activity', obj: 'A1', mode: 'fixed', qty: 1000 }); m = r.model;       // A1 = days 0..4, 200 L a day
  r = M.addDelivery(m, { mat: w, date: dayToIso(START, 2), qty: 500, ref: 'D1' }); m = r.model;
  // F14 material histogram (SP-11-13): per-day consumption, supply and balance
  const s = M.materialSeries(m, ctx, w, 8);
  eq(s.cons.length, 8, 'series spans the asked days'); near(s.cons[0], 200, 'day 0 consumes 200'); near(s.cons[5], 0, 'day 5 nothing'); near(s.sup[2], 500, 'delivery lands on day 2');
  near(s.bal[0], -200, 'balance after day 0'); near(s.bal[2], -100, 'day 2: -600 + 500'); near(s.bal[4], -500, 'day 4 ends at -500'); near(s.bal[7], -500, 'balance carries on');
  eq(M.materialSeries(m, ctx, 'nope', 8).cons.reduce((a, b) => a + b, 0), 0, 'unknown material: empty series');
  eq(M.materialSeries(m, ctx, null, 8).cons[0], 200, 'null = all materials together');
  // F59 CSV round trip (import next to export)
  const rows = M.materialsCsvRows(m, ctx);
  eq(rows[0].slice(0, 6).join(), 'code,name,unit,type,opening,price', 'header starts with the importable columns'); eq(rows[1][0], 'W01', 'row code'); ok(rows[0].includes('deficit'), 'derived columns follow');
  const csv = rows.map(x => x.join(',')).join('\n');
  const imp = M.parseMaterialsCsv(M.emptyMaterials(), csv);
  eq(imp.errors.length, 0, 'round trip has no errors'); eq(imp.added, 1, 'one material added'); eq(imp.model.materials[0].price, 2, 'price read back'); eq(imp.model.materials[0].unit, 'L', 'unit read back');
  const upd = M.parseMaterialsCsv(m, 'code;name;unit;type;opening;price\r\nW01;Water tank;L;reusable;40;2.5\r\nC9;Cement;t;consumable;0;90\r\nBAD;;;weird;x;y\r\n,x');
  eq(upd.updated, 1, 'existing code is updated'); eq(upd.added, 1, 'new code is added'); eq(upd.model.materials.find(x => x.code === 'W01').opening, 40, 'opening updated'); eq(upd.model.materials.find(x => x.code === 'W01').type, 'reusable', 'type updated');
  ok(upd.errors.length >= 1 && upd.errors.some(e => /BAD/.test(e)), 'bad row listed, not guessed'); eq(upd.model.entries.length, 1, 'entries are never touched by an import');
  eq(M.parseMaterialsCsv(m, '').added, 0, 'empty file adds nothing'); ok(M.parseMaterialsCsv(m, 'name,unit\nx,y').errors.length === 1, 'a file without a code column is refused once');
  eq(M.MATERIAL_COLUMNS.length, 12, 'twelve materials columns'); eq(M.visibleMaterialColumns(null).join(), M.MATERIAL_COLUMNS.join(), 'no choice = every column'); eq(M.visibleMaterialColumns(['net', 'zzz']).join(), 'code,name,net', 'code and name stay, unknown keys dropped, table order');
  // Material rows under the Gantt bars (Ctrl+M) and the Material Gantt mode (SP-11-23)
  const g = M.ganttMaterials(m, ctx);
  eq(g.byAct.get('A1').length, 1, 'A1 carries one material row'); near(g.byAct.get('A1')[0].qty, 1000, 'qty on the row'); eq(g.byAct.get('A1')[0].code, 'W01', 'code on the row'); eq(g.byAct.get('A2'), undefined, 'activities without material have no row');
  eq(g.summary.length, 1, 'one summary per material'); near(g.summary[0].min, -500, 'lowest balance'); ok(g.summary[0].negFrom != null && g.summary[0].negative, 'negative flagged'); eq(g.acts.join(), 'A1', 'Material Gantt lists only activities that use material');
}
// F68 actual material costs feed earned value AC (SP-07-16)
{
  const p = E.buildConstruction(), a0 = X.evaCompute({ project: p, startDate: START });
  ok(a0.ok, 'eva runs on the demo');
  let m = M.emptyMaterials(), r = M.addMaterial(m, { code: 'C30', name: 'Concrete', unit: 'm3', price: 120 }); m = r.model;
  r = M.addActual(m, { mat: m.materials[0].id, period: '2024-08', qty: 600, unitCost: 120 }); m = r.model;   // 72,000
  near(M.actualCost(m), 72000, 'AC +72,000');
  const p2 = { ...p, ext: { ...(p.ext || {}), F59: m } }, a1 = X.evaCompute({ project: p2, startDate: START });
  near((a1.project.acwp || 0) - (a0.project.acwp || 0), 72000, 'project ACWP rises by the actual material cost');
  ok(a1.notes.some(n => n.code === 'matActual' && Math.abs(n.amount - 72000) < 1e-6), 'a note says the material actuals were added');
  const ph = a1.phases[0]; near((ph.acwp || 0) - (a0.phases[0].acwp || 0), 0, 'phases and activities are not given an amount nobody attributed');
  const a2 = X.evaCompute({ project: p2, startDate: START, scope: a1.phases[0].name }); near((a2.project.acwp || 0), (X.evaCompute({ project: p, startDate: START, scope: a1.phases[0].name }).project.acwp || 0), 'a phase scope does not take the project-level amount');
  eq(X.materialActualCost({ ext: {} }), 0, 'no F59: zero');
}

// View menu groups (common finding) and the global Ctrl+M
{
  const V = await import('../src/workspace/logic/viewMenu.js');
  await import('../src/workspace/shell/viewSectionsRes.js');
  const { matchPanelKey } = await import('../src/workspace/shell/keys.js');
  const { normalizeSettings } = await import('../src/analysis/gantt/settings.js');
  const opened = []; let flag = false;
  const app = { state: { tab: 'dash', gantt: { showMaterials: false }, ws: { wins: {}, groups: [], panels: {} } }, wsOpen: (id) => opened.push(id), wsFeatureName: (id) => 'N:' + id, gtSet: (k, v) => { flag = [k, v]; } };
  const menu = V.buildViewMenu({ app, t: (k) => k }), res = menu.find(m => m.id === 'c05-resources'), cost = menu.find(m => m.id === 'c06-cost');
  ok(res && cost, 'both View groups are registered'); eq(res.title, 'Resources', 'English fallback before the strings load'); eq(res.items.map(i => i.key).join(), 'ws-open:F17,ws-open:F11,ws-open:F14,ws-open:F51,ws-open:F57', 'Resources group lists its five windows');
  eq(res.items.find(i => i.key === 'ws-open:F14').hint, 'Ctrl+F8', 'F14 carries its hotkey'); res.items[2].onClick(); eq(opened.join(), 'F14', 'an entry opens its window');
  eq(cost.items.filter(i => /ws-open/.test(i.key)).length, 6, 'Cost group lists its six windows'); const mi = cost.items.find(i => i.key === 'ws-materials-rows'); eq(mi.hint, 'Ctrl+M', 'Expand materials has Ctrl+M'); mi.onClick(); eq(flag.join(), 'showMaterials,true', 'the entry flips the Gantt switch');
  eq(matchPanelKey({ key: 'm', ctrlKey: true, altKey: false, shiftKey: false }).do, 'materials', 'Ctrl+M is a global key'); eq(matchPanelKey({ key: 'm', ctrlKey: false, altKey: false, shiftKey: false }), null, 'plain m is not'); eq(matchPanelKey({ key: 'm', ctrlKey: true, altKey: false, shiftKey: true }), null, 'Ctrl+Shift+M is not');
  eq(normalizeSettings({ view: 'mat' }).view, 'mat', 'the Gantt keeps the Materials view'); eq(normalizeSettings({ view: 'nope' }).view, 'act', 'unknown view falls back');
}

{
  const { default: c06 } = await import('../src/i18n/ws/c06.strings.json', { with: { type: 'json' } });
  const { readdirSync, readFileSync } = await import('node:fs');
  const ke = Object.keys(c06.en).sort().join('|'), ki = Object.keys(c06.id).sort().join('|'); ok(ke === ki, 'c06 en / id carry the same keys');
  ok(Object.keys(c06.en).every(k => /^ws\.[a-z0-9_]+\.[a-z0-9_]+$/.test(k)), 'key shape ws.<area>.<slug>');
  ok(Object.entries(c06.en).every(([k, v]) => typeof v === 'string' && v.trim() && c06.id[k] && c06.id[k].trim()), 'no empty string in either language');
  const ph = (x) => (x.match(/\{[a-z]+\}/g) || []).sort().join(); ok(Object.keys(c06.en).every(k => ph(c06.en[k]) === ph(c06.id[k])), 'the {placeholders} are the same in both languages');
  ok(!Object.values(c06.en).concat(Object.values(c06.id)).some(v => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(v.replace(/[×±≠→▲]/g, ''))), 'no emoji in the strings');
  const { default: shared } = await import('../src/i18n/ws/index.js');   // the other ws string files (ws.au.col_actions of the a11y audit)
  const dir = new URL('../src/workspace/windows/', import.meta.url);
  for (const f of readdirSync(dir).filter(x => /^(F32|F58|F59|F64|F68|F73)Window\.jsx$/.test(x))) {
    const src = readFileSync(new URL(f, dir), 'utf8'), lits = new Set([...src.matchAll(/['"](ws\.[a-z0-9_]+\.[a-z0-9_]+)['"]/g)].map(m => m[1]));
    const bad = [...lits].filter(k => !(k in c06.en) && !(k in shared.en) && !Object.keys(c06.en).some(x => x.startsWith(k)));
    ok(bad.length === 0, f + ': every string key exists' + (bad.length ? ' (missing ' + bad.join(', ') + ')' : ''));
    const emoji = /[\u{1F300}-\u{1FAFF}]/u.test(src); ok(!emoji, f + ': no emoji');
  }
}

console.log('test-ws-c06: ' + n + ' checks passed');
