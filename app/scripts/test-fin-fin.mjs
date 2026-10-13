// fin-fin finance toggles (F-01, F-03, F-04, T-03). Every option defaults off / today's behaviour; each section checks the default is byte-identical and the option changes only what it names.
import { build, act } from './spider-synth.mjs';
import { spiderToProject } from '../src/io/spider.js';
import { projectToTsv } from '../src/workspace/logic/spiderTsv.js';
import { exportOptsOf } from '../src/workspace/logic/finance.js';
import { multiplierPreview, multipliersCsv } from '../src/workspace/logic/currencyTable.js';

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

if (fail) { console.log(`\n${fail} FAILED`); process.exit(1); }
console.log('\nall fin-fin checks passed');
