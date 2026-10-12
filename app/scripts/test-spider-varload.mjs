// Spider variable workload (RCS-014 / RCS-003): an assignment with Variable = Yes works between its minimum (NumberMin x LoadMin) and its maximum
// (Number x Load): analysis/parity/spiderRsc.js (readSpiderResourceModel reads the range, solveSpiderRsc books the minimum and tops it up afterwards).
//
// Evidence (Spider probe RSC23_minparall_off, Academy 23.08, ADVANCED, PRIOR AlapStart, MINPARALL = N): resource R Number 2; A 32 h, Variable = Yes,
// Number 2, NumberMin 1, Load 100, LoadMin 50; B 16 h, Number 1; both start Mon 19/01/2026 08:00, C follows both. Spider levels B parallel with A (A first by
// AlapStart, A's dates unchanged) and reports A WorkLoadSum 48 = 1 unit while B runs + 2 units after. The flat Number x Load levelling put B behind A.
// ASSUMED (no export separates them): the floor of a variable assignment is NumberMin x LoadMin / 100; a floor of 0 or a blank NumberMin is no range (flat, and a
// blank NumberMin stays a warning); MINPARALL = Y keeps the flat Number x Load (the one probe with MINPARALL = Y, RSC09, has B's Load blank, so nothing competes, and
// the option is stored in no file of the pack: the assumption is not confirmed). A variable load on a crew row, a skill pool, a split activity or a duration-from-work
// activity (Productivity) is NOT modelled: spiderVariableLoad flags it `covered: false` and the screens keep their warning.
// Spider books a blank Load as 0 (LoadPlan 0, no WorkLoadPlan; probes RSC09 B, RSC40 B and C, RSC41 X): such a row never competes for capacity.
// Part 1 = synthetic hand-computed networks (CI). Part 2 = the owner's probe pack (AIRL_SPRJ_DIR, same folder as test:sprj); SKIPs without it.
//
// Usage: npm run test:spider-varload
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import { verifySpiderSchedule } from '../src/analysis/parity/spiderOptimize.js';
import * as SP from '../src/io/spider.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import * as RM from '../src/workspace/logic/resModel.js';
import { levelResults } from '../src/workspace/logic/levelResults.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); } };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

// ---------------------------------------------------------------- synthetic Spider JSON (CAL: Mon-Fri 08-12, 13-17; 2024-01-01 is a Monday)
const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const days = [2, 3, 4, 5, 6].flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: 'W5', DayNumber: String(n), Start: s, Fin: f })));
const BASE = () => ({
  weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  days,
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  excepts: [], calendarsExcepts: [], resources: [], assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h), ...x });
const fs = (pred, succ) => ({ PredCode: pred, SuccCode: succ, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' });
const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc, number, extra = {}) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: '100', Variable: 'No', ...extra });
const VAR = (min = {}) => ({ Variable: 'Yes', NumberMin: '1', LoadMin: '50', ...min });
function build({ acts, links = [], assigns, cap = 2 }) {
  const start = sd(2024, 1, 1, 8), d = SP.parseSpiderDate(start);
  return { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Math.floor(d.getTime() / 1000)) }, obsCont: [{ Calen: 'CAL', AsapStart: start }], activities: acts, links, resources: [res('R', cap)], assigns };
}
function level(spj, o = {}) {
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), r = RSC.solveSpiderRsc(net, model, o);
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  return { net, model, r, ix, sf: (c) => iso(r.S[ix[c]]) + ' > ' + iso(r.F[ix[c]]) };
}
// unit-hours an activity books on a resource: the steps of a variable assignment, the flat demand otherwise, inside the working time of the activity
function workload(L, code, res_ = 'R') {
  const i = L.ix[code], c = L.net.cals[L.net.tasks[i].cal], segs = RSC.segmentsOf(c, L.r.S[i], L.net.tasks[i].dur);
  let sum = 0;
  for (const b of L.r.assigned[i].filter(x => x.res === res_)) for (const [a, e] of segs) {
    if (b.steps) for (const st of b.steps) sum += Math.max(0, Math.min(e, st.f) - Math.max(a, st.s)) * st.u;
    else sum += (e - a) * b.units;
  }
  return sum / 3600000;
}

// ---------------------------------------------------------------- 1. the RSC23 twin
// R cap 2. A 32 h (Variable, Number 2, NumberMin 1, LoadMin 50 -> floor 0.5, max 2), B 16 h (Number 1), C 8 h after both. PRIOR AlapStart: A is critical (late start Mon),
// B has float (late start Wed), so A is placed first.
//  Flat (today): A books 2 for Mon-Thu, B (1) needs 1 more: 3 > 2, B waits for A's finish Thu 17:00, B Fri 08:00 - Mon 8 Jan 17:00, C Tue 9 Jan.
//  Variable    : A books its floor 0.5, B fits (0.5 + 1 <= 2) and starts Mon 08:00, ends Tue 17:00. C after both: Fri 5 Jan 08:00 - 17:00. A's dates do not move.
//                Then A takes what is free: Mon-Tue 2 - 1 = 1 unit, Wed-Thu 2 units: 16 + 32 = 48 unit-hours (Spider's WorkLoadSum 48).
const RSC23 = (a = VAR()) => build({ acts: [act('A', 32), act('B', 16), act('C', 8)], links: [fs('A', 'C'), fs('B', 'C')], assigns: [asg('A', 'R', 2, a), asg('B', 'R', 1)] });
t('RSC23 twin: B runs parallel with the variable A, A takes the free capacity afterwards', () => {
  const L = level(RSC23(), { field: 'alapStart' });
  eq(L.sf('A'), '2024-01-01 08:00 > 2024-01-04 17:00', 'A Mon 08:00 - Thu 17:00 (unchanged)');
  eq(L.sf('B'), '2024-01-01 08:00 > 2024-01-02 17:00', 'B Mon 08:00 - Tue 17:00, parallel with A');
  eq(L.sf('C'), '2024-01-05 08:00 > 2024-01-05 17:00', 'C Fri 08:00 - 17:00');
  eq(workload(L, 'A'), 48, 'A books 48 unit-hours (1 while B runs, 2 after) = Spider WorkLoadSum');
  eq(workload(L, 'B'), 16, 'B books 16 unit-hours');
  const v = verifySpiderSchedule(L.net, L.model, L.r);
  ok(v.ok, 'the levelled schedule is feasible hour by hour (booked steps, never above 2)' + (v.ok ? '' : ' ' + v.problems.slice(0, 2).join(' | ')));
});
t('the same network with a fixed load levels as before (byte for byte)', () => {
  const fixed = level(RSC23({ Variable: 'No', NumberMin: '', LoadMin: '' }), { field: 'alapStart' });
  eq(fixed.sf('A'), '2024-01-01 08:00 > 2024-01-04 17:00', 'A Mon - Thu');
  eq(fixed.sf('B'), '2024-01-05 08:00 > 2024-01-08 17:00', 'B behind A (3 > 2): Fri 5 Jan - Mon 8 Jan');
  eq(fixed.sf('C'), '2024-01-09 08:00 > 2024-01-09 17:00', 'C Tue 9 Jan');
  const noRange = level(RSC23({ Variable: 'Yes', NumberMin: '2', LoadMin: '100' }), { field: 'alapStart' });
  eq(JSON.stringify([noRange.r.S, noRange.r.F]), JSON.stringify([fixed.r.S, fixed.r.F]), 'Variable = Yes with minimum = maximum is a fixed load');
  ok(!noRange.r.assigned[noRange.ix.A].some(b => b.steps), 'and books no steps');
});
t('MINPARALL = Y keeps Number x Load (assumed); a blank minimum is no range', () => {
  const flat = level(RSC23(), { field: 'alapStart', minimizeParallel: true });
  ok(flat.r.S[flat.ix.B] >= flat.r.F[flat.ix.A], 'B starts after A finishes');
  const blank = level(RSC23({ Variable: 'Yes', NumberMin: '', LoadMin: '' }), { field: 'alapStart' });
  ok(blank.r.S[blank.ix.B] >= blank.r.F[blank.ix.A], 'Variable = Yes without NumberMin / LoadMin has no range: flat');
});

// ---------------------------------------------------------------- 2. the floor binds, nothing competes
// A (Number 2, floor 0.5) with B Number 2 (cap 2): 0.5 + 2 > 2, B waits for A: A tops up to 2 alone (64 unit-hours).
t('B too big to fit beside the floor waits; an uncontested variable A books its maximum', () => {
  const L = level(build({ acts: [act('A', 32), act('B', 16)], assigns: [asg('A', 'R', 2, VAR()), asg('B', 'R', 2)] }), { field: 'alapStart' });
  eq(L.sf('A'), '2024-01-01 08:00 > 2024-01-04 17:00', 'A Mon - Thu');
  eq(L.sf('B'), '2024-01-05 08:00 > 2024-01-08 17:00', 'B Fri 5 Jan - Mon 8 Jan (floor 0.5 + 2 > 2)');
  eq(workload(L, 'A'), 64, 'A books 2 for the whole duration (64 unit-hours)');
});
// B Number 1.5: 0.5 + 1.5 = 2 fits exactly; A cannot go under its floor: Mon-Tue A = 0.5 (16 x 0.5 = 8) + Wed-Thu 2 (32) = 40.
t('the floor is kept while B runs: A = 0.5 beside B 1.5', () => {
  const L = level(build({ acts: [act('A', 32), act('B', 16)], assigns: [asg('A', 'R', 2, VAR()), asg('B', 'R', 1.5)] }), { field: 'alapStart' });
  eq(L.sf('B'), '2024-01-01 08:00 > 2024-01-02 17:00', 'B parallel');
  eq(workload(L, 'A'), 40, 'A books 40 unit-hours');
});

// A floor of 0 would let the activity run its whole duration at 0 units and finish with no work. cap 2: D fixed Number 2 (32 h, Mon-Thu), V variable Number 2 (32 h).
// With a real floor (NumberMin 1, LoadMin 50 -> 0.5) 0.5 + 2 > 2: V waits for D, Fri 5 Jan - Wed 10 Jan, 2 units throughout (64). A floor of 0 reads as no range: the same.
t('a floor of 0 (NumberMin 0 or LoadMin 0) is no range: the activity still waits and works at full load', () => {
  const net = (v) => build({ acts: [act('D', 32), act('V', 32)], assigns: [asg('D', 'R', 2), asg('V', 'R', 2, v)] });
  for (const [name, v] of [['NumberMin 1, LoadMin 50', VAR()], ['NumberMin 0', VAR({ NumberMin: '0' })], ['LoadMin 0', VAR({ NumberMin: '1', LoadMin: '0' })]]) {
    const L = level(net(v), { field: 'alapStart' });
    eq(L.sf('V'), '2024-01-05 08:00 > 2024-01-10 17:00', name + ': V Fri 5 Jan - Wed 10 Jan, behind D');
    eq(workload(L, 'V'), 64, name + ': V books 64 unit-hours (2 units throughout)');
  }
  eq(SP.spiderVarMin(asg('V', 'R', 2, VAR({ NumberMin: '0' })), act('V', 32)), null, 'spiderVarMin: floor 0 is no range');
});

// Spider books an assignment with a blank Load as 0 (RSC09 B, RSC40 B and C, RSC41 X). cap 1: A (Number 1, Load 100, 16 h) and B (Number 1, Load blank, 16 h): B asks for
// nothing and runs beside A, Mon-Tue both. With Load 100 it waits (Wed-Thu). The Resources view agrees: B has 0 hours.
t('a blank Load books nothing: the row never competes for capacity', () => {
  const net = (load) => build({ acts: [act('A', 16), act('B', 16)], assigns: [asg('A', 'R', 1), asg('B', 'R', 1, { Load: load, ...(load === '' ? { LoadPlan: '0' } : {}) })], cap: 1 }); // Spider's blank Load comes with LoadPlan 0 (probes RSC09, RSC40; the reduced source drops the blank)
  const blank = level(net(''), { field: 'alapStart' }), full = level(net('100'), { field: 'alapStart' });
  eq(blank.sf('B'), '2024-01-01 08:00 > 2024-01-02 17:00', 'blank Load: B Mon - Tue, beside A');
  eq(full.sf('B'), '2024-01-03 08:00 > 2024-01-04 17:00', 'Load 100: B Wed - Thu, behind A');
  const { project } = SP.spiderToProject(net(''));
  eq(RM.readAssignments(project).rows.find(r => r.act === 'B').hours, 0, 'the Resources view: B has 0 hours');
});

// ---------------------------------------------------------------- 3. the source: NumberMin kept, old sources load, the covered flag
// cap 4. A 32 h variable (Number 4, NumberMin 1, LoadMin 50 -> floor 0.5), B Number 3 (16 h): 0.5 + 3 <= 4, B runs beside A (Mon-Tue). Without NumberMin the range is unknown:
// A is levelled at 4 for its whole duration and 4 + 3 > 4, B waits for A (Fri 5 Jan - Mon 8 Jan).
t('the reduced source keeps NumberMin; a source without it (older version) is flat and still a warning', () => {
  const spj = build({ acts: [act('A', 32), act('B', 16)], assigns: [asg('A', 'R', 4, VAR()), asg('B', 'R', 3)], cap: 4 });
  const red = SP.reduceSpiderSource(spj);
  ok(red.assigns.some(a => a.OperCode === 'A' && a.NumberMin === '1' && a.LoadMin === '50' && a.Variable === 'Yes'), 'reduceSpiderSource keeps Variable, NumberMin and LoadMin');
  const L = level(red, { field: 'alapStart' });
  eq(L.sf('B'), '2024-01-01 08:00 > 2024-01-02 17:00', 'the reduced source levels B parallel');
  eq(SP.spiderVariableLoad(red).items.filter(i => !i.covered).length, 0, 'and nothing is flagged');
  const old = JSON.parse(JSON.stringify(red)); for (const a of old.assigns) delete a.NumberMin;
  const O = level(old, { field: 'alapStart' });
  eq(O.sf('B'), '2024-01-05 08:00 > 2024-01-08 17:00', 'a version saved before NumberMin levels A flat: B waits for A');
  eq(workload(O, 'A'), 128, 'A books Number x Load (128 unit-hours)');
  eq(SP.spiderVariableLoad(old).items.map(i => i.covered).join(), 'false', 'the row without NumberMin is flagged (the screens keep their warning)');
});
t('spiderVariableLoad: what the leveller covers and what it does not', () => {
  const crew = { OperCode: 'A', Code: 'GRP', Number: '1', Load: '100', Variable: 'Yes' };
  const spj = build({ acts: [act('A', 8), act('P', 8, { DPH: 'Productivity' }), act('S', 8, { Split: 'Yes' }), act('H', 0, { DPH: 'Hammock' })], assigns: [asg('A', 'R', 2, VAR()), asg('P', 'R', 2, VAR()), asg('S', 'R', 2, VAR()), asg('H', 'R', 2, VAR())] });
  spj.assignsResourcesMults = [crew];
  const vl = SP.spiderVariableLoad(spj), by = Object.fromEntries(vl.items.map(i => [i.activity + '/' + i.resource, i.covered]));
  eq(vl.n, 5, 'five flagged rows');
  eq(by['A/R'], true, 'a Duration assignment is covered');
  eq(by['H/R'], true, 'an assignment of a hammock books nothing: nothing to model');
  eq(by['P/R'], false, 'a duration-from-work (Productivity) activity is not covered');
  eq(by['S/R'], false, 'a split activity is not covered');
  eq(by['A/GRP'], false, 'a crew row is not covered');
  eq(vl.items.filter(i => !i.covered).length, 3, 'three stay a warning');
});

// ---------------------------------------------------------------- 3b. the product surfaces read the steps
// RSC23 twin with Spider's WorkLoadPlan 48 on A: the Resources view (readAssignments) and the F44 results (levelResults) must say 48 unit-hours, not 32 h x 2 = 64.
t('readAssignments and levelResults follow the steps of a variable row (hours 48, delta 0)', () => {
  const spj = RSC23(VAR({ WorkLoadPlan: '48' }));
  const { project } = SP.spiderToProject(spj), run = runSpiderLevel(project, { field: 'alapStart', direction: 'asc', variant: 'advance' });
  ok(run.ok, 'spiderToProject + runSpiderLevel levels the twin');
  const assigned = new Map(); run.net.tasks.forEach((tk, i) => { const a = run.res.assigned[i]; if (a && a.length) assigned.set(tk.code, a); });
  const rowOf = (m, a) => RM.readAssignments(project, m ? { assigned: m } : {}).rows.find(r => r.act === a && r.code === 'R');
  eq(rowOf(null, 'A').hours, 64, 'without a plan: duration x Number x Load = 64 h');
  eq(rowOf(assigned, 'A').hours, 48, 'with the levelled plan: the steps give 48 unit-hours');
  eq(rowOf(assigned, 'A').delta, 0, 'against the file WorkLoadPlan 48: no delta');
  eq(rowOf(assigned, 'B').hours, 16, 'a fixed row (B) keeps duration x Number x Load');
  const res = levelResults({ project, leveled: { S: {} }, spiderRunOf: () => run, E: null });
  eq(res.assign.find(x => x.id === 'A' && x.res === 'R').units, 1.5, 'F44 shows the average units of A (48 unit-hours over 32 working hours)');
  eq(res.assign.find(x => x.id === 'B' && x.res === 'R').units, 1, 'and the flat units of B');
});

// ---------------------------------------------------------------- 4. the owner's probe pack (SKIPs without it)
const DIR = (process.env.AIRL_SPRJ_DIR || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack').replace(/\\/g, '/').replace(/\/?$/, '/');
const f23 = DIR + 'sprj/academy23/RSC23_minparall_off.001.sprj', f09 = DIR + 'sprj/academy23/RSC09_var_load.001.sprj';
// Spider's own result of RSC23 (norm/activities.csv of the probe export): A 19/01 08:00 - 22/01 17:00, B 19/01 08:00 - 20/01 17:00, C 23/01 08:00 - 23/01 17:00, A WorkLoadSum 48.
if (!existsSync(f23)) console.log(`SKIP  no probe pack at ${DIR}`);
else {
  t('probe RSC23 (.sprj): levelled dates and A workload equal Spider\'s', () => {
    const spj = sprjToSpiderJSON(new Uint8Array(readFileSync(f23)));
    const a = spj.assigns.find(r => r.OperCode === 'A');
    ok(a.Variable === 'Yes' && a.NumberMin === '1' && a.LoadMin === '50', '.sprj decodes Variable, NumberMin, LoadMin of the variable assignment');
    const L = level(spj, { field: 'alapStart' });
    eq(L.sf('A'), '2026-01-19 08:00 > 2026-01-22 17:00', 'A = Spider 19/01 08:00 - 22/01 17:00');
    eq(L.sf('B'), '2026-01-19 08:00 > 2026-01-20 17:00', 'B = Spider 19/01 08:00 - 20/01 17:00');
    eq(L.sf('C'), '2026-01-23 08:00 > 2026-01-23 17:00', 'C = Spider 23/01 08:00 - 17:00');
    eq(workload(L, 'A'), 48, 'A workload = Spider WorkLoadSum 48');
    const flat = level(spj, { field: 'alapStart', minimizeParallel: true });
    ok(iso(flat.r.S[flat.ix.B]) !== '2026-01-19 08:00', 'the flat levelling (the old result) does not reproduce Spider');
  });
}
// The untouched probes, as exported. RSC09 / RSC40 / RSC41 carry assignments with a blank Load: Spider books them as 0 (LoadPlan 0, no WorkLoadPlan), so they never
// compete for capacity. Spider's own dates are from norm/activities.csv of each probe export (field alapStart, ADVANCED).
const probe = (name, want, wl) => {
  const f = DIR + 'sprj/academy23/' + name + '.001.sprj';
  if (!existsSync(f)) return console.log(`SKIP  no ${name}`);
  t(`probe ${name} (.sprj, as exported): levelled dates equal Spider's`, () => {
    const L = level(sprjToSpiderJSON(new Uint8Array(readFileSync(f))), { field: 'alapStart' });
    for (const [c, d] of Object.entries(want)) eq(L.sf(c), d, `${c} = Spider ${d}`);
    for (const [c, v] of Object.entries(wl || {})) eq(workload(L, c, 'R'), v, `${c} workload = Spider WorkLoadPlan ${v}`);
  });
};
probe('RSC09_var_load', { A: '2026-01-19 08:00 > 2026-01-22 17:00', B: '2026-01-19 08:00 > 2026-01-20 17:00', C: '2026-01-23 08:00 > 2026-01-23 17:00' }, { A: 64 });
probe('RSC40_multires', { A: '2026-01-19 08:00 > 2026-01-20 17:00', B: '2026-01-19 08:00 > 2026-01-19 17:00', C: '2026-01-19 08:00 > 2026-01-19 17:00', D: '2026-01-21 08:00 > 2026-01-21 17:00' });
probe('RSC41_skill_busy', { X: '2026-01-19 08:00 > 2026-01-21 17:00', A: '2026-01-19 08:00 > 2026-01-20 17:00', D: '2026-01-22 08:00 > 2026-01-22 17:00' });

console.log(fails ? `\n✗ ${fails} failed, ${passes} passed` : `\n✓ spider-varload suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
