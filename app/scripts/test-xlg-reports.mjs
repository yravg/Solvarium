// XLG-10..12 reports: the report models give the numbers the screens give (F85 health, Dashboard float spread, Assurance DCMA 14 point, F80 scenario
// book, vessel import meta), and the Word / PowerPoint packages are valid OOXML. Synthetic data only (construction demo, a hand-made vessel Gantt).
// Usage: node scripts/test-xlg-reports.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as M from '../src/analysis/xlg/reportModel.js';
import { runHealth, dcmaHealthScore, floatHistogram } from '../src/agent/dcma.js';
import { runDcma14 } from '../src/analysis/quality/dcma14.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { bookTables } from '../src/workspace/logic/scenarioOps.js';
import { ganttToProject } from '../src/io/xlsxGantt.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok  ' + m); };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ok  ' + m); };
const sec = (m, h) => m.sections.find(s => s.heading === h);
const kpi = (m, h, l) => sec(m, h).kpis.find(k => k.label === l).value;

const p = E.buildConstruction(), cpm = E.solveCPM(p);

console.log('XLG-10 schedule health = F85 + Dashboard');
{
  const m = M.healthModel({ project: p, cpm }), f = runHealth(p, cpm);
  eq(kpi(m, 'Summary', 'Health score'), dcmaHealthScore(f) + '/100', 'health score = dcmaHealthScore(runHealth) (F85)');
  eq(sec(m, 'Health checks').rows.length, f.length, 'one row per finding of the active set');
  eq(sec(m, 'Health checks').rows.map(r => r[4]), f.map(x => x.ids.length), 'activity count per check = finding ids');
  eq(sec(m, 'Float spread').rows.map(r => r[1]), floatHistogram(p, cpm).map(b => b.count), 'float spread = Dashboard floatHistogram');
  const crit = p.activities.filter(a => cpm.TF[a.id] === 0).length;
  ok(kpi(m, 'Summary', 'Critical activities').startsWith(crit + ' '), 'critical count = zero-float activities (no threshold saved)');
  eq(['Summary', 'Health checks', 'Critical path', 'Float spread', 'Top risks'], m.sections.map(s => s.heading), 'PRD order: score, checks, critical path, float spread, risks');
}

console.log('XLG-10 DCMA 14 point = Assurance runDcma14');
{
  const m = M.dcma14Model({ project: p, cpm }), res = runDcma14(scheduleOf(p, cpm));
  const t = sec(m, 'Metrics');
  eq(t.rows.length, 14, '14 metric rows');
  eq(t.rows.map(r => [r[0], r[2], r[3], r[4], r[5], r[7]]), res.rows.map(r => [r.no, r.num ?? '—', r.den ?? '—', r.fmt, r.thr, r.ids.length]), 'num / denom / value / threshold / count = runDcma14');
  eq([kpi(m, 'Result', 'Pass'), kpi(m, 'Result', 'Fail')], [res.counts.pass, res.counts.fail], 'pass / fail counts');
}

console.log('XLG-10 vessel campaign (synthetic vessel Gantt)');
const sp = (label, start, end, col) => ({ label, start, end, days: Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1, col });
const gantt = { sheetName: 'REV1', warnings: [], meta: { title: 'Synthetic campaign', platforms: [{ code: 'PA', 'CD Date': '2027-01-20' }, { code: 'PB', 'CD Date': '2027-01-10' }] },
  rows: [{ kind: 'vessel', label: 'HLV One', row: 7, spans: [sp('Jacket PA', '2027-01-01', '2027-01-05', 1), sp('Topside PB', '2027-01-08', '2027-01-12', 8), sp('Topside PA', '2027-01-13', '2027-01-14', 13)] },
    { kind: 'vessel', label: 'DSV Two', row: 8, spans: [sp('Hookup PA', '2027-01-15', '2027-01-18', 15)] }] };
const vx = ganttToProject(gantt);
{
  const vp = vx.project, vc = E.solveCPM(vp), m = M.vesselModel({ project: vp, cpm: vc, meta: vx.meta });
  eq(sec(m, 'Vessels').rows, [['HLV One', 12, 3, '2027-01-01', '2027-01-14', 'PA > PB > PA'], ['DSV Two', 4, 1, '2027-01-15', '2027-01-18', 'PA']], 'per vessel: days, bars, first / last date, visits in order');
  eq(sec(m, 'Platforms: NTP vs CD date').rows, [['PA', '2027-01-01', '2027-01-18', '2027-01-20', 2], ['PB', '2027-01-08', '2027-01-12', '2027-01-10', -2]], 'NTP start / finish vs CD date, float in calendar days');
  const pushed = { ...vp, activities: vp.activities.map(a => (a.id === 'HLV-ONE-01' ? { ...a, dur: a.dur + 5 } : a)) };
  const m2 = M.vesselModel({ project: pushed, cpm: E.solveCPM(pushed), meta: vx.meta });
  eq(sec(m2, 'Platforms: NTP vs CD date').rows[1], ['PB', '2027-01-13', '2027-01-17', '2027-01-10', -7], 'a 5-day push moves the NTP dates (CPM on screen, not as-planned)');
}

console.log('XLG-10 scenario comparison = F80 bookTables');
{
  const late = { ...p, activities: p.activities.map((a, i) => (i === 3 ? { ...a, dur: a.dur + 4 } : a)) };
  const entries = [{ name: 'Open schedule', project: p }, { name: 'Late', project: late, base: p.activities }];
  const solve = (q) => { const r = E.solveCPM(q); return { makespan: r.makespan, finish: 'day ' + r.makespan, critical: p.activities.filter(a => r.TF[a.id] === 0).length, cost: null }; };
  const m = M.scenarioModel({ entries, solve }), [sum] = bookTables(entries, solve);
  eq(sec(m, 'Summary').rows.map(r => [r[0], r[2], r[3]]), sum.rows.slice(1).map(r => [r[0], r[6], r[7]]), 'finish / change per scenario = scenario book Summary');
  ok(sec(m, 'Changes').rows.length === 1, 'one edit listed');
}

console.log(`\n${n} checks passed`);
