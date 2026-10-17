// fin-fin finance toggles (F-01, F-03, F-04, T-03). Every option defaults off / today's behaviour; each section checks the default is byte-identical and the option changes only what it names.
import { build, act } from './spider-synth.mjs';
import { spiderToProject } from '../src/io/spider.js';
import { projectToTsv } from '../src/workspace/logic/spiderTsv.js';
import { exportOptsOf } from '../src/workspace/logic/finance.js';
import { multiplierPreview, multipliersCsv } from '../src/workspace/logic/currencyTable.js';
import * as E from '../src/engine/engine.js';
import * as PX from '../src/workspace/logic/portfolioExpenses.js';
import * as PF from '../src/workspace/logic/portfolio.js';
import { demoLoader, demoProgramme } from '../src/workspace/logic/portfolioDemo.js';
import { dayToIso } from '../src/workspace/logic/ctx.js';
import * as K from '../src/workspace/logic/financeCommands.js';
import * as NF from '../src/workspace/logic/npvFields.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';
import * as TE from '../src/workspace/logic/tableEngine.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const row = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
const cells = (out, t) => { const x = out.tables[t]; return x ? x.rows.map((r) => Object.fromEntries(x.fields.map((f, i) => [f, r[i]]))) : []; };

console.log('— F-01: Spider TSV cost table applies the multipliers behind a toggle —');
const sp = { ...build({ acts: [act('A', 16)] }), costs: [row({ Code: 'eur', Name: 'Euro funding', Cost: -1 }), row({ Code: 'gbp', Name: 'Pound', Cost: 1 }), row({ Code: 'usd', Name: 'Dollar', Cost: 1 })],
  activitiesCosts: [row({ OperCode: 'A', CostCode: 'eur', Fix: 100 })] };
const mk = (fund) => { const p = spiderToProject(sp).project; for (const c of p.ext.F32.components) c.currency = { eur: 'EUR', gbp: 'GBP', usd: 'USD' }[c.code] || c.currency; p.ext.F64 = { base: 'USD', reportDate: '2026-01-10', currencies: [{ id: 'U1', code: 'EUR', rates: [{ date: '2026-01-01', rate: 3.234 }] }, { id: 'U2', code: 'GBP', rates: [] }], ...fund }; return p; };
const costOf = (out) => Object.fromEntries(cells(out, 'cost').map((r) => [r.Code, r.Cost]));
const base = projectToTsv(mk({}), {}), off = projectToTsv(mk({ exportOpts: { apply: false } }), {});
check(JSON.stringify(base.tables) === JSON.stringify(off.tables) && base.report.warnings.join() === off.report.warnings.join(), 'default: tables and warnings byte-identical to no option');
check(JSON.stringify(exportOptsOf({})) === '{"apply":false,"onError":"block"}' && exportOptsOf({ exportOpts: { apply: true, onError: 'x' } }).onError === 'block', 'exportOptsOf: default off / block, junk falls back');
check(costOf(base).eur === '-1', 'default: unit cost written as stored (-1)');
const bad = mk({ exportOpts: { apply: true, onError: 'block' } });
let thrown = null; try { projectToTsv(bad, {}); } catch (e) { thrown = e; }
check(thrown && /GBP/.test(thrown.message), 'apply + block: a currency without a rate stops the write with a message naming it');
const ok = mk({ exportOpts: { apply: true }, currencies: [{ id: 'U1', code: 'EUR', rates: [{ date: '2026-01-01', rate: 3.234 }] }, { id: 'U2', code: 'GBP', rates: [{ date: '2026-01-01', rate: 1.25 }] }] });
const on = projectToTsv(ok, {});
check(Math.abs(+costOf(on).eur - -3.234) < 1e-9 && costOf(on).usd === '1', 'apply: EUR -1 becomes -3.234 at the report date, base currency stays 1');
check(on.report.warnings.some((w) => /multiplier/i.test(w)), 'apply: a warning says the multipliers were applied');
const lst = projectToTsv(mk({ exportOpts: { apply: true, onError: 'list' } }), {});
check(costOf(lst).gbp === '1' && lst.report.warnings.some((w) => /GBP/.test(w)), 'apply + list: error row keeps the stored cost and is listed as a warning');
const dated = mk({ exportOpts: { apply: true }, reportDate: '', currencies: [{ id: 'U1', code: 'EUR', rates: [{ date: '2026-01-01', rate: 2 }, { date: '2026-06-01', rate: 4 }] }, { id: 'U2', code: 'GBP', rates: [{ date: '2026-01-01', rate: 1 }] }] });
dated.startDate = '2026-07-01';
check(Math.abs(+costOf(projectToTsv(dated, {})).eur - -4) < 1e-9, 'apply: blank report date falls back to the project start date');
console.log('— F-01: CSV on error —');
const m = mk({}), pv = (o) => multiplierPreview(m.ext.F32, 'USD', m.ext.F64.currencies, '2026-01-10', o);
check(pv().blocked === true && multipliersCsv(pv(), '2026-01-10') === null, 'default: errors block the CSV');
const pl = pv({ onError: 'list' }), csv = multipliersCsv(pl, '2026-01-10');
check(pl.blocked === false && pl.counts.errors === 1 && typeof csv === 'string', 'list: preview not blocked, errors still counted, CSV written');
check(csv.split('\n').some((l) => /GBP/.test(l) && /error/.test(l) && /,,/.test(l)), 'list: the error row is in the CSV with a blank multiplier');
check(multipliersCsv(pv({ onError: 'block' }), '2026-01-10') === null, 'block (explicit) equals default');

console.log('— F-03: F78 levelled plan and member currencies behind toggles —');
const dl = demoLoader(E), CUR = { road: '€' };
const loader = (spec) => { const p = dl(spec); return { ...p, currency: CUR[spec.id] || '£', activities: spec.id === 'depot' ? p.activities : p.activities.map((a) => ({ ...a, req: { LAB: 8 } })) }; };
const prog = demoProgramme(), reads = prog.members.map((m) => PX.readMemberCost(E, m, loader));
const tot = (v, id) => v.rows.find((r) => r.code === 'TOT').cells[id];
check(JSON.stringify(PX.expOptsOf()) === '{"levelled":false,"convert":false}' && PX.expOptsOf({ convert: 'yes', levelled: true }).convert === false, 'expOptsOf: default off, only true switches on');
const v0 = PX.expenses(reads, { basis: 'total', period: 'month' });
check(JSON.stringify(v0) === JSON.stringify(PX.expenses(reads, { basis: 'total', period: 'month', convert: null, shifts: null })), 'default: the view is byte-identical with the options absent');
const fx = { base: 'GBP', currencies: [{ id: 'U1', code: 'EUR', rates: [{ date: '2024-01-01', rate: 0.8 }, { date: '2024-09-09', rate: 1.25 }] }] };
const cv = { currencies: fx.currencies, base: 'GBP', target: 'GBP' }, vc = PX.expenses(reads, { basis: 'total', period: 'month', convert: cv });
const road = reads.find((r) => r.id === 'road'), want = road.calc.lines.reduce((s, l) => s + l.daily.reduce((a, [t, x]) => a + x * (dayToIso(road.startIso, t) < '2024-09-09' ? 0.8 : 1.25), 0), 0);
check(Math.abs(tot(vc, 'road') - want) < 0.01 && want !== tot(v0, 'road'), 'convert: the road works (EUR) are converted day by day with the dated rate, ' + want.toFixed(2) + ' vs ' + tot(v0, 'road').toFixed(2));
check(tot(vc, 'depot') === tot(v0, 'depot') && vc.members.find((m) => m.id === 'road').conv === 'converted' && vc.members.find((m) => m.id === 'depot').conv === 'same', 'convert: a member already in the base currency is untouched and marked');
const none = PX.expenses(reads, { convert: { ...cv, currencies: [{ id: 'U2', code: 'EUR', rates: [] }] } });
check(tot(none, 'road') === tot(v0, 'road') && none.members.find((m) => m.id === 'road').conv === 'norate', 'convert: a currency without a rate is shown unconverted and marked, never guessed');
const wp = { ...prog, sharedLevelling: true }, facts = Object.fromEntries(wp.members.map((m) => [m.id, PF.readMember(E, m, loader)]));
const L = PX.levelShifts(wp, facts, reads), moved = L.shifts.land('A');
check(L.ok && moved > 0, 'levelled: shared levelling moves the landscape member by ' + moved + ' days (road works hold the 8 laborers)');
const vl = PX.expenses(reads, { basis: 'total', period: 'month', shifts: L.shifts });
const sumOf = (v) => v.series.values.reduce((a, b) => a + b, 0);
check(Math.abs(sumOf(vl) - sumOf(v0)) < 0.01 && vl.rows.every((r, i) => r.total === v0.rows[i].total) && JSON.stringify(vl.series.cols) !== JSON.stringify(v0.series.cols), 'levelled: matrix and cash-flow total unchanged, the periods move');
const wa = { ...wp, members: wp.members.filter((m) => m.id !== 'util'), levelMode: 'activity', sharedMaterials: true, sharedFinancing: true }, LA = PX.levelShifts(wa, facts, reads);
check(LA.ok && !LA.activityError && typeof LA.shifts.land === 'function' && LA.shifts.land('A') >= 0, 'levelled: activity mode (shared materials and financing on) gives per-activity shifts');
check(Math.abs(sumOf(PX.expenses(reads, { shifts: LA.shifts })) - sumOf(v0)) < 0.01, 'levelled: activity mode moves the money, never changes the amount');

console.log('— F-04: NPV field types behind "Apply all field types" —');
const mkP = () => {
  const P = E.buildConstruction(), m = C.seedModel(P), a0 = P.activities[0].id, a1 = P.activities[2].id;
  m.components = [{ id: 'X1', code: 'X1', name: 'Plant', basis: 'fixed', unitCost: 1, npvRate: 1, capital: false, sched: true, risk: true, system: null }, { id: 'X2', code: 'X2', name: 'Labour', basis: 'fixed', unitCost: 1, npvRate: 0, capital: false, sched: true, risk: true, system: null }];
  m.seq = 2; m.entries = [{ id: 'E1', comp: 'X1', kind: 'activity', obj: a0, fix: 5000, hour: null, vol: null, volume: null, fact: null }, { id: 'E2', comp: 'X2', kind: 'activity', obj: a1, fix: 3000, hour: null, vol: null, volume: null, fact: null }];
  let mm = M.emptyMaterials(); mm = M.addMaterial(mm, { code: 'CEM', name: 'Cement', price: 10 }).model; mm = M.addMaterial(mm, { code: 'SND', name: 'Sand', price: 4 }).model;
  mm = M.addEntry(mm, { mat: 'M1', kind: 'activity', obj: a0, mode: 'fixed', qty: 100 }).model; mm = M.addEntry(mm, { mat: 'M2', kind: 'activity', obj: a1, mode: 'fixed', qty: 50 }).model;
  const ks = M.sets.add(mm, { code: 'KIT', name: 'Kit' }); mm = M.setMember(ks.model, 'sets', ks.id, 'M1', true);
  const kc = M.centres.add(mm, { code: 'CTR', name: 'Centre' }); mm = M.setMember(kc.model, 'centres', kc.id, 'M2', true);
  P.ext = { F32: m, F58: { v: 1, seq: 2, centres: [{ id: 'G1', code: 'PLT', name: 'Plant centre', members: [{ type: 'component', id: 'X1' }] }, { id: 'G2', code: 'LAB', name: 'Labour centre', members: [{ type: 'component', id: 'X2' }] }, { id: 'G3', code: 'ALL', name: 'Both', derived: [{ centre: 'G1', sign: 1 }, { centre: 'G2', sign: 1 }] }] }, F59: mm };
  return P;
};
const P4 = mkP(), cpm4 = E.solveCPM(P4), st4 = { ...K.defaultSettings(), period: 'month', useDiscount: false };
const an4 = (npv, extra = {}) => K.analyseProject(P4, cpm4, '2024-07-15', { ...st4, npv, ...extra }).result.npv;
const all4 = an4([]);
check(an4([{ code: 'PLT', type: 'COSTCENT' }]) === all4 && an4([{ code: 'CEM', type: 'MAT' }, { code: 'X', type: 'COMMON' }]) === all4, 'default: the other types are kept and not applied, the result is the all-components one');
check(Math.abs(an4([{ code: 'X1', type: 'COST' }]) - -5000) < 0.01, 'COST X1 alone is -5000 (hand check, no discounting)');
const ON = { applyTypes: true };
check(Math.abs(an4([{ code: 'PLT', type: 'COSTCENT' }], ON) - -5000) < 0.01, 'COSTCENT PLT = the cost lines of its component: -5000');
check(Math.abs(an4([{ code: 'ALL', type: 'COSTCENT' }], ON) - -8000) < 0.01, 'a derived centre sums its parts with their signs: -8000');
check(Math.abs(an4([{ code: 'CEM', type: 'MAT' }], ON) - -1000) < 0.01, 'MAT CEM = 100 x 10: -1000');
check(Math.abs(an4([{ code: 'KIT', type: 'MATSET' }], ON) - -1000) < 0.01 && Math.abs(an4([{ code: 'CTR', type: 'MATCENT' }], ON) - -200) < 0.01, 'MATSET KIT (cement) -1000 and MATCENT CTR (sand 50 x 4) -200');
check(Math.abs(an4([{ code: 'PLT', type: 'COSTCENT' }, { code: 'CEM', type: 'MAT' }], ON) - -6000) < 0.01, 'fields of different types add up: -6000');
check(an4([{ code: '*', type: 'COMMON' }], ON) === all4 && Math.abs(an4([{ code: 'X2', type: 'COMMON' }], ON) - -3000) < 0.01, 'COMMON * is every component, COMMON X2 that component');
let err4 = null; try { an4([{ code: 'NOPE', type: 'MAT' }], ON); } catch (e) { err4 = e.message; }
check(err4 === 'PROJSETNPV NOPE, MAT: no MAT field with code NOPE.', 'a stale code of a new type is named: ' + err4);
const comps4 = K.investmentComponents(K.normalizeInvestment({ src: 'project' }, P4), st4, { project: P4, expense: [{ date: '2024-07-15', amount: 10 }], rows: [], plan: null, fields: [{ type: 'MAT', code: 'CEM', name: 'Cement', items: [{ date: '2024-07-15', amount: -1 }] }] });
check(NF.candidates(comps4, 'MAT').map((c) => c.code).join() === 'CEM' && NF.candidates(comps4, 'COST').every((c) => !c.fieldType) && NF.candidates(comps4, 'COMMON')[0].code === '*', 'candidates: COST the components, COMMON adds *, MAT the field');
check(NF.fieldTypes(true).every((x) => x.applied) && NF.FIELD_TYPES.filter((x) => x.applied).map((x) => x.type).join() === 'COST', 'fieldTypes: all applied on, only COST off');
const wf = NF.withFields({ ...st4, npv: [{ code: 'M', type: 'MAT' }] }, [{ code: 'X1', type: 'COST' }], false);
check(JSON.stringify(wf.npv) === '[{"code":"M","type":"MAT"},{"code":"X1","type":"COST"}]' && wf.applyTypes === undefined && NF.withFields(st4, [{ code: 'M', type: 'MAT' }], true).applyTypes === true, 'withFields: off keeps the old Apply, on writes the list and the switch');

console.log('— T-03: per-activity NPV, IRR, MIRR columns behind "Per-activity investment columns" —');
{
  const P = mkP(), cpm = E.solveCPM(P), a0 = P.activities[0].id, a1 = P.activities[2].id;
  P.ext.F73 = { src: 'project', settings: { ...K.defaultSettings(), period: 'month', useDiscount: false }, generated: [{ id: a1, label: 'Final payment', amount: 9000, due: '2026-12-15', kind: 'final', source: 'manual' }] };
  const keys = (ctx) => TE.catalog('activities', P, { cpm, day0: 0, ...ctx }).map(f => f.key);
  const off = keys({}), on = keys({ invest: true });
  check(!off.some(k => /^act(Npv|Irr|Mirr)$/.test(k)) && on.filter(k => !off.includes(k)).join() === 'actNpv,actIrr,actMirr,actNpvPlan,actIrrPlan,actPayback' && off.every((k, i) => on[i] === k || on.includes(k)), 'default: the catalogue has no per-activity columns; on adds actNpv, actIrr, actMirr, the [Remaining] NPV / IRR and the payback period and nothing else');
  const map = K.analyseActivities(P, cpm, '2024-07-15');
  check(map.size === 2 && Math.abs(map.get(a0).npv - -5000) < 0.01 && map.get(a0).irr == null && map.get(a0).mirr == null, 'a cost-only activity: NPV = -5000 (hand check), no IRR, no MIRR');
  const r1 = map.get(a1);
  check(Math.abs(r1.npv - 6000) < 0.01 && r1.irr != null && r1.irr > 0 && r1.mirr != null && r1.mirr > 0, 'cost -3000 and a payment +9000: NPV 6000, IRR ' + (r1.irr && r1.irr.toFixed(2)) + ' %, MIRR ' + (r1.mirr && r1.mirr.toFixed(2)) + ' %');
  const f = (k) => TE.catalog('activities', P, { cpm, day0: 0, invest: true }).find(x => x.key === k);
  check(f('actNpv').get(P.activities.find(a => a.id === a0)) === map.get(a0).npv && f('actIrr').get(P.activities.find(a => a.id === a0)) === null && f('actNpv').get(P.activities[1]) == null, 'the columns read the analysis; an activity without amounts is blank');
  const disc = K.analyseActivities(P, cpm, '2024-07-15', { ...K.defaultSettings(), period: 'month', useDiscount: true }).get(a1);
  check(disc.npv < r1.npv, 'with discounting on (8 % per month) the payment 2 years out is worth far less: ' + disc.npv.toFixed(2));
  // RS-FLD.2 [Remaining] and payback, by hand (no discounting): a1's cost -3000 falls on its days 5..14, the payment +9000 on 2026-12-15.
  // Data date 0: everything remains, NPV [Remaining] = NPV = 6000. Data date 20 (2024-08-04): only the payment remains, NPV 9000, no sign change so no IRR;
  // a0's 5000 is all spent: nothing remains, NPV 0. Payback: the cumulative flow -3000 + 9000 turns non-negative on the payment day, 2026-12-15; a0 never pays back.
  check(r1.npvPlan === r1.npv && r1.irrPlan === r1.irr && r1.payback === '2026-12-15' && map.get(a0).payback == null, 'data date 0: [Remaining] = cumulative; payback on the payment day, none for a cost-only activity');
  P.dataDate = 20; const m20 = K.analyseActivities(P, cpm, '2024-07-15');
  check(Math.abs(m20.get(a1).npvPlan - 9000) < 0.01 && m20.get(a1).irrPlan == null && m20.get(a0).npvPlan === 0 && m20.get(a1).npv === r1.npv, 'data date 20: NPV [Remaining] 9000, IRR [Remaining] none, a0 0; the cumulative NPV unchanged');
  check(f('actNpvPlan').get(P.activities.find(a => a.id === a1)) === m20.get(a1).npvPlan && f('actPayback').get(P.activities.find(a => a.id === a1)) === '2026-12-15', 'NPV_Plan / PayBackMoment columns read the analysis');
  // a 3000 payment on 2024-12-01 already covers the 3000 spent: first crossing that day (cumulative 0), last crossing too (it never drops below zero again)
  P.ext.F73.generated.push({ id: a1, label: 'Advance', amount: 3000, due: '2024-12-01', kind: 'advance', source: 'manual' });
  for (const pb of ['first', 'last']) check(K.analyseActivities(P, cpm, '2024-07-15', { ...P.ext.F73.settings, payback: pb }).get(a1).payback === '2024-12-01', 'payback ' + pb + ': 2024-12-01, the day the cumulative flow reaches zero');
  P.dataDate = 0;
}

if (fail) { console.log(`\n${fail} FAILED`); process.exit(1); }
console.log('\nall fin-fin checks passed');
