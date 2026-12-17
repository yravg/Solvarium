// Contract tab CT-07 (Exposure + Notices): the pure parts the screens stand on. Synthetic data, hand-computed numbers.
import fs from 'fs';
import { spiderToProject } from '../src/io/spider.js';
import { prep, finishActivity } from '../src/analysis/forensics/rev.js';
import { forecastOf, exposureFor, exposureByPeriod, exposureSummary, toExposureMilestones } from '../src/analysis/contract/exposure.js';
import { noticeRows, periodsFor } from '../src/analysis/contract/notices.js';
import { milestoneView } from '../src/analysis/contract/view.js';

let fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };

// ---- per-period exposure per milestone. 2024-07-15 is a Monday; Mon-Fri calendar.
const M1 = { id: 'M1', name: 'Mech', due: '2024-07-15', rate: 100, unit: 'day', cap: null, start: 0, status: 'referenced', activityId: 'A10' };
const W = { id: 'W', name: 'Whole', due: '2024-07-15', rate: 10, unit: 'day', cap: null, start: 0, status: 'referenced', whole: true };
const X = { id: 'X', name: 'No link', due: '2024-07-15', rate: 10, unit: 'day', cap: null, start: 0, status: 'referenced' };
const versions = [{ label: 'Base' }, { label: 'P1', acts: { A10: '2024-07-17' } }, { label: 'P2', acts: { A10: '2024-07-22' } }];
const cycle = () => [{ label: 'P1', finish: { current: '2024-07-17' } }, { label: 'P2', finish: { current: '2024-07-22' } }];
const per = exposureByPeriod(versions, [M1, W, X], undefined, cycle, (v, id) => (v.acts || {})[id] ?? null);
eq('period: linked milestone from its activity, whole from project finish', per.map((p) => [p.label, p.total]), [['P1', 220], ['P2', 550]]);
eq('period: unlinked, non-whole milestone is not priced', per[0].rows.find((r) => r.id === 'X').status, 'no forecast');
eq('period: activity missing in a version = no forecast, not zero', exposureByPeriod([{ label: 'B' }, { label: 'P1', acts: {} }], [M1], undefined,
  () => [{ label: 'P1', finish: { current: '2024-07-17' } }], (v, id) => (v.acts || {})[id] ?? null)[0].rows[0].exposure, null);

// ---- real engine path (default finishOf + forecastOf) on the public 1 km road demo, 5 versions: the last-finishing activity priced as an activity
// equals the whole-works milestone in every period, and the live forecast of both is the same date.
const vs = [1, 2, 3, 4, 5].map((v) => { const { project } = spiderToProject(fs.readFileSync(new URL(`../public/uploads/solvarium-demo/corridor_${v}.json`, import.meta.url), 'utf8')); return { label: 'v' + v, project, startDate: project.startDate }; });
const lastId = finishActivity(prep(vs[4])), due = '2020-01-01';
const mk = (o) => ({ id: o.id, name: o.id, due, rate: 100, unit: 'day', cap: null, start: 0, status: 'referenced', ...o });
const real = exposureByPeriod(vs, [mk({ id: 'WH', whole: true }), mk({ id: 'ACT', activityId: lastId })]);
eq('real: 4 periods', real.length, 4);
eq('real: activity-priced = whole-priced each period', real.every((p) => p.rows[0].exposure === p.rows[1].exposure && p.rows[0].exposure > 0), true);
const fc = forecastOf(prep(vs[4]), [mk({ id: 'WH', whole: true }), mk({ id: 'ACT', activityId: lastId }), mk({ id: 'NONE' }), mk({ id: 'GHOST', activityId: 'nope' })]);
eq('forecastOf: whole = activity, others absent', [fc.WH === fc.ACT, 'NONE' in fc, 'GHOST' in fc, /^\d{4}-\d{2}-\d{2}$/.test(fc.WH)], [true, false, false, true]);

// ---- no due date: no forecast, no crash
eq('no due date', exposureFor({ milestones: [{ ...M1, due: null }], forecast: { M1: '2024-07-17' } }).rows[0].status, 'no forecast');

// ---- summary: day grid, due wd 100 / 50
const D = (o) => ({ id: 'M1', name: 'Mech', dueWd: 100, rate: 1000, unit: 'day', cap: 8000, start: 0, status: 'referenced', ...o });
const res = exposureFor({ milestones: [D(), D({ id: 'M2', dueWd: 50, rate: 100, cap: 1000 }), D({ id: 'M3', status: 'draft' })], forecast: { M1: 103, M2: 50, M3: 120 } });
eq('summary', exposureSummary(res), { total: 3000, capTotal: 9000, pctCapUsed: 33.3, late: 1, capped: 0, drafts: 1 });
eq('summary: nothing capped = null pct', exposureSummary(exposureFor({ milestones: [D({ cap: null })], forecast: { M1: 101 } })).pctCapUsed, null);

// ---- adapter: milestone view rows -> exposure milestones
const vrow = { id: 'M1', name: 'Mech', ldDate: '2024-08-05', rate: 1000, rateUnit: 'week', cap: 8000, start: 2, ldStatus: 'referenced', activityId: 'A10' };
eq('adapter', toExposureMilestones([vrow, { ...vrow, id: 'main', activityId: null }], 'main'),
  [{ id: 'M1', name: 'Mech', due: '2024-08-05', rate: 1000, unit: 'week', cap: 8000, start: 2, status: 'referenced', activityId: 'A10', whole: false },
   { id: 'main', name: 'Mech', due: '2024-08-05', rate: 1000, unit: 'week', cap: 8000, start: 2, status: 'referenced', activityId: null, whole: true }]);

// ---- notices: a NEC-style form states weeks: 8 weeks = 56 calendar days
const ev = [{ id: 'E', date: '2024-08-01' }];
eq('week unit = 7 days each', noticeRows(ev, { delayDays: 8, claimDays: 3, unit: 'week', timeBar: true }, undefined, '2024-08-02')[0].noticeDue, '2024-09-26');
eq('week unit claim due', noticeRows(ev, { delayDays: 8, claimDays: 3, unit: 'week', timeBar: true }, undefined, '2024-08-02')[0].claimDue, '2024-08-22');

// ---- periodsFor: form row + CT01 override
const fnote = { delayDays: 28, claimDays: 84, unit: 'calendar', timeBar: true };
eq('periods: form only', periodsFor(fnote, {}), { delayDays: 28, claimDays: 84, unit: 'calendar', timeBar: true, overridden: false });
eq('periods: override wins, 0 allowed', periodsFor(fnote, { delayNoticeDays: 0, timeBar: false }), { delayDays: 0, claimDays: 84, unit: 'calendar', timeBar: false, overridden: true });
eq('periods: nothing known = null', periodsFor({ delayDays: null, claimDays: null }, {}), null);
eq('periods: override alone, no form', periodsFor(null, { delayNoticeDays: 14 }).delayDays, 14);

// ---- view: a malformed XLG contract is reported, not swallowed
const bad = milestoneView({ contract: { keyDates: 'oops' } }, null, null, null);
eq('malformed contract -> warning', bad.warnings.length, 1);
eq('good contract -> no warning', milestoneView({}, null, null, null).warnings, []);

console.log(fail ? `${fail} FAILED` : 'contract exposure: all pass');
process.exit(fail ? 1 : 0);
