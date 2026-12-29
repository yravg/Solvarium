// RPT-001 / RPT-002 / W-41 / W-50 / EVA-002: the Spider reports that were still `soon` or missing from the print path.
//   Resource availability report (not the overload report): per resource and period the available quantity, the units booked (peak) and the
//   free quantity (the smallest available - booked inside the period), with the F57 availability periods reflected.
//   Aggregate: the same three lines for the resources that carry the Aggregate flag, one block per resource centre and the total.
//   SP-trend report template (F62) and the SP-trend template kind of View > Templates; Print / Word / PDF outputs on the F47 tables.
// Hand-computed; plain node, no browser.   node scripts/test-rpt-parity.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(app, 'src', p), 'utf8');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  got ' + JSON.stringify(a) + '  want ' + JSON.stringify(b)));

const RG = await import('../src/workspace/logic/reportGrid.ts');
const RS = await import('../src/workspace/logic/reportStats.ts');
const RT = await import('../src/workspace/logic/reportTemplates.ts');
const TT = await import('../src/workspace/logic/trendTable.ts');
const RF = await import('../src/workspace/logic/reportFormats.ts');
const R = await import('../src/workspace/logic/reportsMenu.ts');

// ---- the plan: 14 days from Monday 2024-07-15 (project day 0), two Monday weeks
const day0 = RG.epochDay('2024-07-15');
const rise = (len, spans) => { const a = new Array(len).fill(0); for (const [f, t, v] of spans) for (let i = f; i <= t; i++) a[i] = v; return a; };
const project = {
  name: 'Fixture', defaultCal: 'c', calendars: { c: { hoursPerDay: 8 } }, activities: [],
  resources: [{ id: 'R1', name: 'Crane', cap: 2, rate: 0 }, { id: 'R2', name: 'Rigger', cap: 1, rate: 0 }, { id: 'R3', name: 'Welder', cap: 3, rate: 0 }, { id: 'R4', name: 'Driver', cap: 1, rate: 0 }],
  ext: {
    F17: { res: { R1: { pool: 'Lifting' }, R2: { pool: 'Lifting' }, R3: { aggregate: false } } },
    F57: { avail: { R1: [{ start: '2024-07-22', finish: '2024-07-28', qty: 1 }] } },
  },
};
const cpm = { S: {}, F: {}, makespan: 13, usage: {
  R1: rise(16, [[0, 4, 3], [7, 9, 1]]), R2: rise(16, [[2, 3, 1]]), R3: rise(16, [[0, 1, 2]]), R4: rise(16, [[6, 6, 1]]),
} };
const weeks = RG.periodGrid({ start: '2024-07-15', end: '2024-07-28', unit: 'week' }).periods;

console.log('Part 1: resource availability report');
ok(typeof RS.availabilityReport === 'function' && typeof RS.aggregateReport === 'function' && typeof RS.unitsRows === 'function', 'availabilityReport, aggregateReport and unitsRows exist');
const av = RS.availabilityReport(project, cpm, day0, weeks);
eq(av.labels, ['15-Jul-24', '22-Jul-24'], 'one column per period of the grid');
const cells = (rep, key, kind) => (rep.rows.find(r => r.key === key && r.kind === kind) || {}).cells;
eq(av.rows.map(r => r.key + ':' + r.kind).slice(0, 6), ['R1:avail', 'R1:used', 'R1:free', 'R2:avail', 'R2:used', 'R2:free'], 'three lines per resource, in the resource order');
eq([cells(av, 'R1', 'avail'), cells(av, 'R1', 'used'), cells(av, 'R1', 'free')], [[2, 1], [3, 1], [-1, 0]], 'Crane: 2 available then 1 (F57 period), peak 3 then 1, free -1 (overloaded) then 0');
eq([cells(av, 'R2', 'avail'), cells(av, 'R2', 'used'), cells(av, 'R2', 'free')], [[1, 1], [1, 0], [0, 1]], 'Rigger: capacity 1, used 1 on two days of week 1');
eq([cells(av, 'R3', 'avail'), cells(av, 'R3', 'used'), cells(av, 'R3', 'free')], [[3, 3], [2, 0], [1, 3]], 'Welder (not an Aggregate resource) is in the availability report: it lists every resource');
eq(av.rows.find(r => r.key === 'R1' && r.kind === 'free').name, 'Crane', 'a line carries the resource name');
const far = RS.availabilityReport(project, cpm, day0, RG.periodGrid({ start: '2024-07-15', end: '2024-08-18', unit: 'week' }).periods);
eq(cells(far, 'R1', 'used').slice(2), [0, null, null], 'week 3 holds days 14-15 (the model runs to makespan + 1): nothing booked; later weeks are outside the plan: null');
eq(cells(far, 'R1', 'avail').slice(2), [2, null, null], 'the F57 period ended on day 13: the base quantity is back in week 3');
const cus = RS.availabilityReport(project, cpm, day0, RG.periodGrid({ start: '2024-07-15', end: '2024-07-28', unit: 'custom', custom: ['2024-07-18'] }).periods);
eq([cus.labels, cells(cus, 'R1', 'used'), cells(cus, 'R1', 'free')], [['15-Jul-24', '18-Jul-24'], [3, 3], [-1, -1]], 'a custom grid (boundary 18-Jul): days 0-2 and 3-13, peak 3 in both');
const before = RS.availabilityReport(project, cpm, day0 + 40, weeks);
eq(cells(before, 'R1', 'used'), [null, null], 'a period outside the plan has no figures (null), not zero');

console.log('Part 2: Aggregate report');
const ag = RS.aggregateReport(project, cpm, day0, weeks);
eq(ag.rows.map(r => r.key + ':' + r.kind).filter(k => k.endsWith(':avail')), ['centre:Lifting:avail', 'centre::avail', 'total:avail'], 'one block per resource centre (the pool), then the total; a resource without a centre has its own block');
eq([cells(ag, 'centre:Lifting', 'avail'), cells(ag, 'centre:Lifting', 'used'), cells(ag, 'centre:Lifting', 'free')], [[3, 2], [4, 1], [-1, 1]], 'Lifting = Crane + Rigger: available 3 then 2, peak 4 then 1, free -1 then 1');
eq([cells(ag, 'centre:', 'avail'), cells(ag, 'centre:', 'used'), cells(ag, 'centre:', 'free')], [[1, 1], [1, 0], [0, 1]], 'Driver alone');
eq([cells(ag, 'total', 'avail'), cells(ag, 'total', 'used'), cells(ag, 'total', 'free')], [[4, 3], [4, 1], [0, 2]], 'total of Crane, Rigger, Driver: 4 then 3 available, peak 4 then 1');
ok(!ag.rows.some(r => /R3|Welder/.test(r.key + r.name)), 'the Welder (Aggregate flag off) is not in it');
const plain = RS.aggregateReport({ ...project, ext: {} }, cpm, day0, weeks);
eq([cells(plain, 'total', 'avail'), cells(plain, 'total', 'used'), cells(plain, 'total', 'free')], [[7, 7], [5, 1], [2, 6]], 'no flags, centres or periods: all four resources count (7 available, peak 5 then 1, free 2 then 6)');
eq(plain.rows.filter(r => r.kind === 'avail').map(r => r.key), ['centre:', 'total'], 'and they share the one unnamed centre');

console.log('Part 3: sheet rows for XLSX / CSV / print');
const rows = RS.unitsRows(av, { res: 'Resource', measure: 'Measure', kinds: { avail: 'Available', used: 'Used (peak)', free: 'Free (lowest)' } });
eq(rows[0], ['Resource', 'Measure', '15-Jul-24', '22-Jul-24'], 'header: the first column, the measure, the periods');
eq(rows[1], ['Crane', 'Available', 2, 1], 'a data row: resource, measure, one cell per period');
eq(rows.length, 1 + 3 * 4, 'header + three lines for each of the four resources');
const pdf = RF.build(RF.reportFromRows('Resources availability', rows), 'pdf', 'avail');
ok(pdf.html && pdf.html.includes('<th>Resource</th>') && pdf.html.includes('Crane'), 'the rows print through the shared report writer (HTML to the browser print dialog)');

console.log('Part 4: SP-trend report template (F62)');
const sp = TT.TEMPLATES.find(t => t.id === 'sp-trend');
ok(sp && /success probability/i.test(sp.name) && sp.outputs.includes('PDF') && sp.outputs.includes('DOCX'), 'sp-trend is a template with the same outputs as the others');
const stored = { table: [{ object: { code: 'FIN', title: 'Project finish' }, points: [
  { i: 0, version: 'V1', objCode: 'FIN', date: '2024-09-01', probTerm: '2024-09-20', method: 'MC P80 · 1,000 it' },
  { i: 1, version: 'V2', objCode: 'FIN', date: '2024-09-05', probTerm: null, method: 'CPM' }] }], variance: [] };
const run = TT.runReport('sp-trend', { revs: [{}, {}], stored, series: [], format: 'csv' });
eq(run.rows, [['Version', 'Object', 'Date', 'ProbTerm', 'Method'], ['V1', 'FIN', '2024-09-01', '2024-09-20', 'MC P80 · 1,000 it'], ['V2', 'FIN', '2024-09-05', '—', 'CPM']], 'rows: a version without a stored Monte Carlo run shows a dash for ProbTerm');
eq(TT.runReport('sp-trend', { revs: [{}, {}], stored, series: [], versions: '1..1' }).rows.length, 2, 'the version range cuts the rows (1..1: header + V1)');
ok(src('workspace/windows/F62Window.tsx').includes("props.tpl") , 'F62 takes the template from its props (the F47 template list opens it)');

console.log('Part 5: SP-trend template kind of View > Templates (F47)');
ok(RT.KINDS.join() === 'report,variance,eva,sptrend,print', 'five kinds: report, variance, EVA, SP-trend, print');
eq(RT.counts(RT.emptyStore()), { report: 10, variance: 2, eva: 2, sptrend: 2, print: 3 }, 'two SP-trend starters');
const spt = RT.STARTERS.filter(t => t.kind === 'sptrend');
eq(spt.map(t => t.id), ['starter:sptrend:monte_carlo', 'starter:sptrend:three_scenarios'], 'Monte Carlo and three scenarios');
eq(spt.map(t => [t.target.id, t.target.props.tab]), [['F62', 'reports'], ['F63', 'trends']], 'each one opens the window that computes it');
eq(spt[0].target.props.tpl, 'sp-trend', 'the Monte Carlo one preselects the sp-trend template');
eq([RT.availability(spt[0], {}).reason, RT.availability(spt[0], { hasRevision: true }).ok, RT.availability(spt[1], {}).ok], ['needs_revision', true, true], 'Monte Carlo trend needs a second version; the three-scenario one has its own fixed targets');
eq(RT.resolve(RT.emptyStore(), 'sptrend', '').template.kind, 'sptrend', 'a kind with no saved template resolves to its first starter');

console.log('Part 6: Reports menu');
const all = []; const walk = (l) => l.forEach(i => { all.push(i); if (i.children) walk(i.children); }); walk(R.REPORTS_MENU);
const byId = Object.fromEntries(all.map(i => [i.id, i]));
eq([byId.avail.status, R.actOf(byId.avail)], ['open', { do: 'open', id: 'F47', props: { tab: 'avail' } }], 'Resources availability report opens F47 on its own tab');
eq([byId.aggregate.status, R.actOf(byId.aggregate)], ['open', { do: 'open', id: 'F47', props: { tab: 'aggregate' } }], 'Aggregate opens F47 on its own tab');
eq(R.actOf(byId.overrep), { do: 'open', id: 'F14', props: { tab: 'report' } }, 'the overload report is still its own entry');
eq(R.actOf(byId.sm_report), { do: 'open', id: 'F62', props: { tab: 'reports', tpl: 'sp-trend' } }, 'SP trends by Monte Carlo: the report template');
eq(R.actOf(byId.s3_report), { do: 'open', id: 'F63', props: { tab: 'export' } }, 'SP trends by three scenarios: the export');
eq(all.filter(i => i.status === 'soon').map(i => i.id), ['d_dur', 'd_res'], 'still soon: duration and resource-peak distributions (per-iteration values are not kept); Transfer and the finish / cost distributions are open (test:imex)');

console.log('Part 7: F47 window wiring');
const w = src('workspace/windows/F47Window.tsx');
ok(/const TABS(?:: any)? = \[[^\]]*'avail'[^\]]*'aggregate'/.test(w), 'F47 has the avail and aggregate tabs');
ok(w.includes('RS.availabilityReport') && w.includes('RS.aggregateReport') && w.includes('RS.unitsRows'), 'the tabs are built on the pure functions');
for (const id of ['f47-print-report', 'f47-print-pivot', 'f47-print-vrun', 'f47-print-units']) ok(w.includes(id), 'a Print button: ' + id);
ok(w.includes("RF.build(RF.reportFromRows(") || w.includes('RF.build('), 'printing goes through the shared report writer (reportFormats.js)');
const c10 = await import('../src/i18n/ws/c10.json', { with: { type: 'json' } });
const rpt = await import('../src/i18n/ws/rpt.json', { with: { type: 'json' } });
const S = { en: { ...c10.default.en, ...rpt.default.en }, id: { ...c10.default.id, ...rpt.default.id } };
const keys = [...new Set([...w.matchAll(/'(ws\.f47\.[a-z0-9_]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('_')))];
eq(keys.filter(k => !(S.en[k] && S.id[k])), [], keys.length + ' literal F47 keys exist in EN and ID');
for (const k of ['tab_avail', 'tab_aggregate', 'ct_sptrend', 'sec_avail', 'sec_aggregate', 'btn_print']) ok(S.en['ws.f47.' + k] && S.id['ws.f47.' + k], 'string ws.f47.' + k);
ok(S.en['ws.rpt.l_sm_report'] && S.id['ws.rpt.l_sm_report'] && S.en['ws.rpt.l_s3_report'] && S.id['ws.rpt.l_s3_report'], 'menu labels of the two SP-trend report entries');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
