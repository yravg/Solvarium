// Contract tab pure core (CT-03): model, view, exposure, notices. Synthetic data, hand-computed numbers.
import { validate, blankCT01 } from '../src/analysis/contract/model.js';
import { milestoneView } from '../src/analysis/contract/view.js';
import { exposureFor, exposureByPeriod, exposureByScenario } from '../src/analysis/contract/exposure.js';
import { noticeRows } from '../src/analysis/contract/notices.js';
import { emptyInputs, setLd } from '../src/analysis/timecost/costs.js';

let fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const row = (r, id) => r.rows.find((x) => x.id === id);

// ---- exposure, working-day grid: due wd 100
const M = (o) => ({ id: 'M1', name: 'Mech', dueWd: 100, rate: 1000, unit: 'day', cap: 8000, start: 0, status: 'referenced', ...o });
eq('on time = 0', row(exposureFor({ milestones: [M()], forecast: { M1: 100 } }), 'M1').exposure, 0);
eq('3 late = 3000', row(exposureFor({ milestones: [M()], forecast: { M1: 103 } }), 'M1').exposure, 3000);
let r = row(exposureFor({ milestones: [M()], forecast: { M1: 110 } }), 'M1');
eq('10 late capped 8000', [r.daysLate, r.exposure, r.pctCap, r.status], [10, 8000, 100, 'capped']);
r = row(exposureFor({ milestones: [M({ start: 2 })], forecast: { M1: 103 } }), 'M1');
eq('grace 2 -> 1 day', [r.daysLate, r.exposure], [1, 1000]);
r = row(exposureFor({ milestones: [M({ cap: null })], forecast: { M1: 120 } }), 'M1');
eq('no cap uncapped', [r.exposure, r.pctCap], [20000, null]);
const d = exposureFor({ milestones: [M(), M({ id: 'M2', status: 'draft', rate: 500 })], forecast: { M1: 102, M2: 150 } });
eq('draft out of totals, listed', [d.total, d.drafts.map((x) => x.id), d.rows.length], [2000, ['M2'], 1]);
r = row(exposureFor({ milestones: [M({ unit: 'week', rate: 5000, cap: null })], forecast: { M1: 103 } }), 'M1');
eq('week rate /5 per wd', r.exposure, 3000);
r = row(exposureFor({ milestones: [M()], forecast: {} }), 'M1');
eq('no forecast', [r.daysLate, r.exposure, r.status], [null, null, 'no forecast']);
eq('early = 0 late', row(exposureFor({ milestones: [M()], forecast: { M1: 90 } }), 'M1').daysLate, 0);

// ---- exposure on ISO dates with the contract calendar (Mon-Fri). 2024-07-15 is a Monday.
const iso = { id: 'W', name: 'Whole', due: '2024-07-15', rate: 100, unit: 'day', cap: null, start: 0, status: 'referenced' };
eq('iso: Mon -> next Mon = 5 wd', row(exposureFor({ milestones: [iso], forecast: { W: '2024-07-22' } }), 'W').daysLate, 5);
eq('iso: same day = 0', row(exposureFor({ milestones: [iso], forecast: { W: '2024-07-15' } }), 'W').daysLate, 0);

// ---- period + scenario
const cyc = () => [{ label: 'P1', finish: { current: '2024-07-17' } }, { label: 'P2', finish: { current: '2024-07-22' } }];
const per = exposureByPeriod([], { ...iso, whole: true }, undefined, cyc);
eq('by period', per.map((p) => [p.label, p.rows[0].daysLate, p.rows[0].exposure]), [['P1', 2, 200], ['P2', 5, 500]]);
const sc = exposureByScenario([{ name: 'Base', forecast: { M1: 100 } }, { name: 'Slip', forecast: { M1: 104 } }], [M()]);
eq('by scenario', sc.map((s) => [s.name, s.total]), [['Base', 0], ['Slip', 4000]]);

// ---- notices: 28 calendar days from event d, claim 42; today picks status
const P = { delayDays: 28, claimDays: 42, unit: 'calendar', timeBar: true };
const ev = [{ id: 'E1', label: 'Late free issue', date: '2024-08-01' }];
const n = noticeRows(ev, P, undefined, '2024-08-10')[0];
eq('notice due d+28', [n.noticeDue, n.claimDue, n.status], ['2024-08-29', '2024-09-12', 'ok']);
eq('due soon within 7d', noticeRows(ev, P, undefined, '2024-08-25')[0].status, 'due soon');
eq('barred after due', noticeRows(ev, P, undefined, '2024-08-30')[0].status, 'barred');
eq('on due day still due soon', noticeRows(ev, P, undefined, '2024-08-29')[0].status, 'due soon');
eq('served in time', noticeRows([{ ...ev[0], noticed: '2024-08-20' }], P, undefined, '2024-10-01')[0].status, 'ok');
eq('served late = barred', noticeRows([{ ...ev[0], noticed: '2024-09-02' }], P, undefined, '2024-09-03')[0].status, 'barred');
eq('no time bar: overdue is due soon', noticeRows(ev, { ...P, timeBar: false }, undefined, '2024-09-30')[0].status, 'due soon');
// working days: event Mon 2024-07-15 + 5 wd = Mon 2024-07-22
eq('working unit', noticeRows([{ id: 'E', date: '2024-07-15' }], { delayDays: 5, claimDays: 10, unit: 'working', timeBar: true }, undefined, '2024-07-16')[0].noticeDue, '2024-07-22');
eq('no periods = unknown', noticeRows(ev, null, undefined, '2024-08-10')[0].status, 'unknown');

// ---- model
eq('blank is valid except form', validate(blankCT01()).map((e) => e.path), ['agreement.form']);
const ok = { ...blankCT01(), agreement: { form: 'fidic-2017-red' }, ld: { rateUnit: 'week' }, milestones: [{ id: 'A', type: 'completion', contractDate: '2024-07-15' }] };
eq('valid record', validate(ok), []);
eq('bad unit, date, dup id, role', validate({ ...ok, ld: { rateUnit: 'hour' }, milestones: [{ id: 'A', contractDate: '2024-13-40' }, { id: 'A' }], exhibits: [{ letter: 'A', role: 'x' }] }).map((e) => e.path),
  ['exhibits[0].role', 'milestones[0].contractDate', 'milestones[1].id', 'ld.rateUnit']);
eq('negative notice days', validate({ ...ok, noticePeriods: { delayNoticeDays: -1 } }).map((e) => e.path), ['noticePeriods.delayNoticeDays']);

// ---- view: setup LD row + EoT register + ct01 joined by id
let inp = emptyInputs();
inp.contract = [{ id: 'main', name: 'Whole', main: true, ldDate: '2024-09-02' }, { id: 'M1', name: 'Mech', ldDate: '2024-08-05' }];
inp = setLd(inp, 'M1', { rate: 1000, cap: 8000, exhibit: 'C', clause: '12', page: '3' });
inp = setLd(inp, 'main', { rate: 500 }); // no ref -> draft
const reg = { milestones: [{ id: 'M1', name: 'Mech', act: 'A10', contract: '2024-07-29', claims: [{ ev: 'E1', claimed: 5, awarded: 5, notice: '2024-07-01', noticeDays: 3, limitDays: 28 }] }] };
const v = milestoneView({ contract: { keyDates: [] } }, inp, reg, { ...blankCT01(), milestones: [{ id: 'M1', type: 'mechanical', activityId: 'A10' }] });
const m1 = v.find((x) => x.id === 'M1');
eq('view joins M1', [m1.rate, m1.cap, m1.ldStatus, m1.ref, m1.contractDate, m1.awardedWd, m1.type, m1.sources], [1000, 8000, 'referenced', 'C · cl. 12 · p. 3', '2024-07-29', 5, 'mechanical', ['ct01', 'setup', 'register']]);
eq('view LD date = contract + 5 wd', m1.ldDate, '2024-08-05');
eq('view keeps draft whole row', v.find((x) => x.id === 'main').ldStatus, 'draft');
eq('view rows unique', new Set(v.map((x) => x.id)).size, v.length);

console.log(fail ? `${fail} FAILED` : 'contract core: all pass');
process.exit(fail ? 1 : 0);
