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

if (fail) { console.log(`\n${fail} FAILED`); process.exit(1); }
console.log('\nall fin-fin checks passed');
