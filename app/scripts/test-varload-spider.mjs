// L-11 variable load on the Spider RSC path: opts.varLoad 'spider' | 'extend' (and 'minimum' = RCS-014 useLoadMin), opt-in, default unchanged.
//   spider  a crew row (Variable = Yes, LoadMin below Load) and a skill assigned straight to the activity (Variable, NumberMin, LoadMin) take a range like a plain assignment:
//           the floor is booked while placing, free capacity tops it up afterwards (analysis/parity/spiderRsc.js)
//   extend  the same, then an activity that worked less than its planned workload is lengthened (solveExtended in spiderLevel.js)
//   minimum the floor for the whole duration (useLoadMin; rcsLevelExtras maps it)
// Hand-computed on a Mon-Fri 08-12 / 13-17 calendar, 2024-01-01 a Monday. ASSUMED rules are listed in the header of spiderRsc.js and HANDOFF.md.
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as SP from '../src/io/spider.js';
import { solveSpiderLevel, runSpiderLevel, normalizeLevelOptions, stretchDurations, withDurations } from '../src/analysis/parity/spiderLevel.js';
import { rcsLevelExtras, normalizeRcsOptions } from '../src/workspace/logic/calcOptions.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); } };

const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const days = [2, 3, 4, 5, 6].flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: 'W5', DayNumber: String(n), Start: s, Fin: f })));
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h), ...x });
const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc, number) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: '100', Variable: 'No' });
function build({ acts, resources, over = {} }) {
  const start = sd(2024, 1, 1, 8), d = SP.parseSpiderDate(start);
  return {
    weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...Object.fromEntries(WK5.map(x => [x, '8'])) }], days,
    calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...Object.fromEntries(WK5.map(x => [x, '8'])) }],
    excepts: [], calendarsExcepts: [], project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Math.floor(d.getTime() / 1000)) }, obsCont: [{ Calen: 'CAL', AsapStart: start }],
    activities: acts, links: [], resources, assigns: [], ...over,
  };
}
const level = (spj, o = {}) => {
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), r = RSC.solveSpiderRsc(net, model, { field: 'start', direction: 'asc', ...o });
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  return { net, model, r, ix, sf: (c) => iso(r.S[ix[c]]) + ' > ' + iso(r.F[ix[c]]) };
};
const worked = (L, code) => L.r.assigned[L.ix[code]].filter(a => a.steps).reduce((s, a) => s + a.steps.reduce((q, x) => q + (x.f - x.s) * x.u, 0), 0) / 3600000;

// ---------------------------------------------------------------- crew row: R cap 2, crew CR = 2 x R, A (16 h) uses the crew with Variable = Yes, LoadMin 50 of Load 100; B (16 h) needs 1 x R
const crew = (variable) => build({
  acts: [act('A', 16), act('B', 16)], resources: [res('R', 2)],
  over: {
    resourcesMults: [{ Code: 'CR', Name: 'Crew', ContentCodes: '2 R R 100' }],
    assignsResourcesMults: [{ OperCode: 'A', Code: 'CR', Number: '1', Load: '100', ...(variable ? { Variable: 'Yes', LoadMin: '50' } : {}) }],
    assigns: [asg('B', 'R', 1)],
  },
});
t('crew row: off keeps today (the whole crew, B waits)', () => {
  const L = level(crew(true));
  eq(L.sf('A'), '2024-01-01 08:00 > 2024-01-02 17:00', 'A Mon-Tue');
  eq(L.sf('B'), '2024-01-03 08:00 > 2024-01-04 17:00', 'B waits for the crew: Wed-Thu');
  ok(!L.model.demands.get('A').fixed[0].min, 'no range on the demand');
  eq(L.model.demands.get('A').fixed[0].vmin, 1, 'the floor is read (vmin) and not used');
});
t('crew row: spider rule books the floor, B works beside it', () => {
  const L = level(crew(true), { varLoad: 'spider' });
  eq(L.sf('A'), '2024-01-01 08:00 > 2024-01-02 17:00', 'A Mon-Tue at its floor');
  eq(L.sf('B'), '2024-01-01 08:00 > 2024-01-02 17:00', 'B Mon-Tue beside A');
  eq(worked(L, 'A'), 16, 'A worked 16 unit-hours (1 unit for 16 h): no free capacity to top up');
  const e = level(crew(false), { varLoad: 'spider' });
  eq(e.sf('B'), '2024-01-03 08:00 > 2024-01-04 17:00', 'a crew row that is not Variable is not touched');
});
t('crew row: minimum = useLoadMin does not apply to a crew row (RCS-014 reads plain assignments)', () => {
  const L = level(crew(true), { useLoadMin: true });
  eq(L.sf('B'), '2024-01-03 08:00 > 2024-01-04 17:00', 'unchanged');
});
t('crew row: extend lengthens A to keep its workload (32 unit-hours), B still beside it', () => {
  const spj = crew(true), net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const out = solveSpiderLevel(net, model, { field: 'start', direction: 'asc', variant: 'advance', varLoad: 'extend' });
  ok(out.ok, 'solves');
  const ix = Object.fromEntries(net.tasks.map((tk, i) => [tk.code, i])), U = 3600000 / net.unit;
  eq(out.durs[ix.A] / U, 24, 'A is lengthened from 16 h to 24 h (16 h at 1 unit + 8 h at 2 units = 32)');
  ok(!(ix.B in out.durs), 'B keeps its duration');
  eq([iso(out.res.S[ix.A]), iso(out.res.F[ix.A])], ['2024-01-01 08:00', '2024-01-03 17:00'], 'A Mon - Wed');
  const st = out.res.assigned[ix.A].find(a => a.steps).steps;
  eq(st.reduce((s, x) => s + (x.f - x.s) * x.u, 0) / 3600000, 32, 'the workload is kept');
  const net2 = withDurations(net, out.durs);
  eq(net2.tasks[ix.A].dur / U, 24, 'withDurations: the run reads the lengthened net');
  eq(net.tasks[ix.A].dur / U, 16, 'the source net is not touched');
  eq(stretchDurations(net2, net, out.res), out.durs, 'the lengthening is a fixed point');
});
t('crew row: runSpiderLevel on a project reports the lengthened duration', () => {
  const { project } = SP.spiderToProject(crew(true));
  const run = runSpiderLevel(project, { field: 'start', direction: 'asc', variant: 'advance', varLoad: 'extend' });
  ok(run.ok, 'levels');
  eq(run.rows.get('A').dur, 24, 'the row shows 24 h');
  eq(run.rows.get('B').dur, 16, 'B 16 h');
  const off = runSpiderLevel(project, { field: 'start', direction: 'asc', variant: 'advance' });
  eq(off.rows.get('A').dur, 16, 'off: 16 h as before');
  eq(off.options.varLoad, undefined, 'off: no varLoad on the run');
});

// ---------------------------------------------------------------- plain assignment (the RSC23 twin): A 32 h, Number 2, NumberMin 1, LoadMin 50; B 16 h, 1 unit; R cap 2
t('plain assignment: extend works the planned 64 unit-hours (A lengthened 32 h -> 40 h), off and spider keep 32 h', () => {
  const spj = build({ acts: [act('A', 32), act('B', 16)], resources: [res('R', 2)], over: { assigns: [{ ...asg('A', 'R', 2), Variable: 'Yes', NumberMin: '1', LoadMin: '50' }, asg('B', 'R', 1)] } });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), U = 3600000 / net.unit, ix = { A: 0, B: 1 };
  const base = { field: 'start', direction: 'asc', variant: 'advance' };
  eq(solveSpiderLevel(net, model, base).durs, undefined, 'off: no lengthening');
  eq(solveSpiderLevel(net, model, { ...base, varLoad: 'spider' }).durs, undefined, 'spider: dates stay, no lengthening');
  const out = solveSpiderLevel(net, model, { ...base, varLoad: 'extend' });
  eq(out.durs[ix.A] / U, 40, 'A lengthened to 40 h');
  eq(out.res.assigned[ix.A][0].steps.reduce((s, x) => s + (x.f - x.s) * x.u, 0) / 3600000, 64, 'workload 64 unit-hours kept');
  eq(iso(out.res.F[ix.A]), '2024-01-05 17:00', 'A finishes Fri 5 Jan 17:00');
});

// ---------------------------------------------------------------- skill assigned straight to A: pool of R (cap 2), Number 2, NumberMin 1, LoadMin 50 -> floor 0.5
const pool = (variable) => build({
  acts: [act('A', 16), act('B', 16)], resources: [res('R', 2)],
  over: {
    resourcesSkills: [{ Code: 'SK', Name: 'Skill', ContentCodes: 'R R  100' }],
    assignsResourcesSkills: [{ OperCode: 'A', Code: 'SK', Number: '2', Load: '100', DPH: 'Duration', ResMultCode: '', ...(variable ? { Variable: 'Yes', NumberMin: '1', LoadMin: '50' } : {}) }],
    assigns: [asg('B', 'R', 1)],
  },
});
t('skill pool: off keeps today (2 units, B waits); spider books the floor 0.5 and tops it up to 1 beside B', () => {
  const o = level(pool(true));
  eq(o.sf('B'), '2024-01-03 08:00 > 2024-01-04 17:00', 'off: B waits');
  const L = level(pool(true), { varLoad: 'spider' });
  eq(L.sf('A') + ' / ' + L.sf('B'), '2024-01-01 08:00 > 2024-01-02 17:00 / 2024-01-01 08:00 > 2024-01-02 17:00', 'A and B together Mon-Tue');
  eq(worked(L, 'A'), 16, 'A: floor 0.5 + top-up 0.5 = 1 unit for 16 h');
  const a = L.r.assigned[L.ix.A][0];
  eq([a.pool, a.res, a.units, a.min], ['SK', 'R', 2, 0.5], 'the pool member picked, its maximum and its floor');
  const n = level(pool(false), { varLoad: 'spider' });
  eq(n.sf('B'), '2024-01-03 08:00 > 2024-01-04 17:00', 'a pool row that is not Variable is not touched');
});

// ---------------------------------------------------------------- options plumbing
t('options: normalizeLevelOptions keeps only spider | extend; rcsLevelExtras maps the F18 toggle', () => {
  eq(normalizeLevelOptions({ varLoad: 'extend' }).varLoad, 'extend', 'extend kept');
  eq(normalizeLevelOptions({ varLoad: 'spider' }).varLoad, 'spider', 'spider kept');
  eq('varLoad' in normalizeLevelOptions({ varLoad: 'minimum' }), false, 'minimum is useLoadMin, not varLoad');
  eq('varLoad' in normalizeLevelOptions({ varLoad: 'x' }), false, 'unknown dropped');
  const x = (v) => normalizeLevelOptions(rcsLevelExtras(normalizeRcsOptions({ varLoad: v })));
  eq([x('off').varLoad, x('off').useLoadMin], [undefined, undefined], 'off adds nothing');
  eq([x('spider').varLoad, x('spider').useLoadMin], ['spider', undefined], 'spider');
  eq([x('extend').varLoad, x('extend').useLoadMin], ['extend', undefined], 'extend');
  eq([x('minimum').varLoad, x('minimum').useLoadMin], [undefined, true], 'minimum = useLoadMin');
});

t('spiderVariableLoad(mode): the warning follows the switch (a crew row with a range is covered under spider / extend)', () => {
  const c = crew(true), flag = (m) => SP.spiderVariableLoad(c, m).items.filter(i => i.resource === 'CR').map(i => i.covered).join();
  eq([flag(), flag('off'), flag('minimum'), flag('spider'), flag('extend')], ['false', 'false', 'false', 'true', 'true'], 'covered only under spider / extend');
  eq(SP.spiderVariableLoad(crew(false), 'spider').n, 0, 'a crew row not flagged Variable is no warning');
});

console.log(`\nvarload-spider: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
