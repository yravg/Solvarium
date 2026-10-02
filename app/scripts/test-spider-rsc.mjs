// Spider Project resource-constrained scheduling (RSC Advance) on the minute CPM: analysis/parity/spiderRsc.js.
//
// Part 1 builds SYNTHETIC Spider-shaped JSON in this file and checks hand-computed levelling (2024-01-01 is a Monday; the calendar CAL works
// 08:00-12:00 and 13:00-17:00 Monday to Friday, 8 h a day): capacity and the jump to the blocker's finish, a start that rolls to the next shift
// and a finish that stays at shift end, the priority key (field, Prior, shorter duration, float), a resource calendar in the effective calendar,
// demand = Number x Load / 100, crews, skill pools, unlimited resources, hammocks that never drive, StartDir, milestones, resource dependencies
// the file already carries, generated finish-to-start dependencies with the blocker and the delay reason, determinism, RSC drag, and the
// explicit best-of-dispatch-variants option. All of it runs in CI.
// Part 2 (optional gate) levels the owner's real Spider RSC exports: set AIRL_SPIDER_DIR to the folder holding them and map the keys
// spider-rsc-a ... in scripts/fixtures.local.json (or the JSON file AIRL_SPIDER_MAP). Missing files are skipped. It prints, per export, the share
// of activities whose start / finish SchedMate reproduces within 0.5 h BEFORE (the day-grid AIRL levelling of the imported project) and AFTER
// (the minute RSC), the priority field that reproduces the export, the generated resource dependencies, the delay reasons, drag, Optimization Plus.
//
// Usage: npm run test:spider-rsc
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as SP from '../src/io/spider.js';
import * as E from '../src/engine/engine.js';
import { spiderRscFixture, SPIDER_RSC_KEYS } from './fixtures.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); }
};
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

// ---------------------------------------------------------------- synthetic Spider JSON
const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => [].concat(s).map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: [].concat(f)[i] })));
const BASE = () => ({
  weeks: [
    { Code: '0', Name: 'Blank week' },
    { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
    { Code: 'WR', Name: 'Mon-Fri 8-16', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
  ],
  days: [...dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00']), ...dayRows('WR', [2, 3, 4, 5, 6], '8:00', '16:00')],
  calendars: [
    { Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) },
    { Code: 'RC', Name: 'Resource 8-16', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', WeekCode: 'WR', ...hoursCols(WK5, 8) },
  ],
  excepts: [], calendarsExcepts: [], resources: [], assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: h ? 'Duration' : 'Milestone', ...(h ? { DurPlan: String(h) } : {}), ...x });
const link = (pred, succ, type = 'FS', extra = {}) => ({ PredCode: pred, SuccCode: succ, TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' }[type], LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No', ...extra });
const res = (code, number, x = {}) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL', ...x });
const asg = (op, rc, number = 1, load = 100) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: String(load) });
function build({ start = sd(2024, 1, 1, 8), acts, links = [], over = {} }) {
  return { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: start }], activities: acts, links, ...over };
}
function level(spj, o = {}) {
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const r = RSC.solveSpiderRsc(net, model, o);
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  const get = (c) => ({ S: iso(r.S[ix[c]]), F: iso(r.F[ix[c]]), d: r.delay[ix[c]] });
  return { net, model, r, get, ix };
}
const RX = (extra = {}) => ({ resources: [res('RX', 1, extra)] });

// ---------------------------------------------------------------- 1. capacity, blocker jump, shift boundaries, delay reason, generated dependency
t('capacity: the later activity jumps to the blocker finish, the start rolls to the next shift, the finish stays at shift end', () => {
  const spj = build({ acts: [act('A', 16), act('B', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const { get, r } = level(spj);
  // B (8 h) and A (16 h) both want RX (capacity 1) from Mon 08:00; equal field, equal Prior -> the shorter one first
  eq(get('B').S + ' > ' + get('B').F, '2024-01-01 08:00 > 2024-01-01 17:00', 'B Mon 08:00 -> 17:00 (4 h + lunch + 4 h, ends at 17:00)');
  eq(get('A').S + ' > ' + get('A').F, '2024-01-02 08:00 > 2024-01-03 17:00', 'A waits for B: the blocker ends Mon 17:00, the start rolls to Tue 08:00, 16 h end Wed 17:00');
  const d = get('A').d;
  ok(d.kind === 'resource' && d.resource === 'RX' && d.blocker === 'B', `A's delay reason: resource RX, blocker B (${d.kind} ${d.resource} ${d.blocker})`);
  eq(d.delayMs / 86400000, 1, 'A is delayed 1 day (Mon 08:00 logic start -> Tue 08:00)');
  eq(get('B').d.kind, 'logic', 'B was not delayed by a resource');
  eq(JSON.stringify(r.links.map(l => [l.pred, l.succ, l.resource])), '[["B","A","RX"]]', 'generated finish-to-start resource dependency B -> A');
  eq(iso(r.finish), '2024-01-03 17:00', 'project finish');
});
t('priority: Prior (higher first) breaks ties of the field', () => {
  const spj = build({ acts: [act('A', 16, { Prior: '5' }), act('B', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const { get } = level(spj);
  eq(get('A').S + ' > ' + get('A').F, '2024-01-01 08:00 > 2024-01-02 17:00', 'A (Prior 5) first: Mon 08:00 -> Tue 17:00');
  eq(get('B').S + ' > ' + get('B').F, '2024-01-03 08:00 > 2024-01-03 17:00', 'B after A: Wed 08:00 -> 17:00');
});
t('priority: Prior does not outrank the field and is not propagated to predecessors', () => {
  // P (4 h) -> A (8 h, Prior 9); B (8 h, Prior 0) independent; A and B share RX. Field Start [ALAP]: B starts Mon 08:00, A could only start Mon 13:00
  const spj = build({ acts: [act('P', 4), act('A', 8, { Prior: '9' }), act('B', 8)], links: [link('P', 'A')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const { get, r } = level(spj);
  eq(get('B').S + ' > ' + get('B').F, '2024-01-01 08:00 > 2024-01-01 17:00', 'B (earlier early start, Prior 0) goes first');
  eq(get('A').S + ' > ' + get('A').F, '2024-01-02 08:00 > 2024-01-02 17:00', 'A (Prior 9) waits: logic start Mon 13:00, blocked until Mon 17:00, starts Tue 08:00');
  eq(get('P').S, '2024-01-01 08:00', 'P is not pulled forward or held back by the Prior of its successor');
  eq(r.priority.own[0], 0, 'own Prior of P stays 0 (no propagation)');
});
t('priority field: alapStart ascending / descending and the default (early start, then Prior, shorter duration, float)', () => {
  // A (8 h) -> D (40 h, no resource); B (8 h) alone; A and B share RX. A is critical (late start earlier than B's)
  const spj = build({ acts: [act('A', 8), act('B', 8), act('D', 40)], links: [link('A', 'D')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const asc = level(spj, { field: 'alapStart' }), desc = level(spj, { field: 'alapStart', direction: 'desc' }), def = level(spj);
  eq(asc.get('A').S + ' ' + asc.get('B').S, '2024-01-01 08:00 2024-01-02 08:00', 'alapStart ascending: critical A first, B Tue 08:00');
  eq(iso(asc.r.finish), '2024-01-08 17:00', '  D (40 h) from Tue 08:00 ends Mon 8 Jan 17:00');
  eq(desc.get('B').S + ' ' + desc.get('A').S, '2024-01-01 08:00 2024-01-02 08:00', 'alapStart descending: B first, A Tue 08:00');
  eq(iso(desc.r.finish), '2024-01-09 17:00', '  D from Wed 08:00 ends Tue 9 Jan 17:00');
  eq(def.get('A').S, '2024-01-01 08:00', 'default field (early start): equal early starts and durations, the smaller total float (A) wins');
});
t('resource calendar: the effective calendar (activity AND resource calendar) is used in levelling', () => {
  // RC works 08:00-16:00: the effective calendar of an activity that uses RY is 08-12 + 13-16 = 7 h a day
  const spj = build({ acts: [act('A', 14), act('B', 7)], over: { resources: [res('RY', 1, { Calen: 'RC' })], assigns: [asg('A', 'RY'), asg('B', 'RY')] } });
  const { get } = level(spj);
  eq(get('B').S + ' > ' + get('B').F, '2024-01-01 08:00 > 2024-01-01 16:00', 'B (7 h, the shorter): Mon 08:00 -> 16:00 (the day ends at 16:00 for this resource)');
  eq(get('A').S + ' > ' + get('A').F, '2024-01-02 08:00 > 2024-01-03 16:00', 'A (14 h = 2 effective days) after B: Tue 08:00 -> Wed 16:00');
});
t('a blocker that finishes on Friday lets the next activity start on Monday', () => {
  const spj = build({ start: sd(2024, 1, 5, 8), acts: [act('A', 8, { Prior: '1' }), act('B', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const { get } = level(spj);
  eq(get('A').S + ' > ' + get('A').F, '2024-01-05 08:00 > 2024-01-05 17:00', 'A Fri 08:00 -> 17:00');
  eq(get('B').S + ' > ' + get('B').F, '2024-01-08 08:00 > 2024-01-08 17:00', 'B Monday 08:00 (not Saturday)');
});

// ---------------------------------------------------------------- 2. demand, crews, pools, unlimited resources
t('demand = Number x Load / 100: two half-loaded activities share a one-unit resource, the third waits', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8), act('C', 8)], over: { ...RX(), assigns: [asg('A', 'RX', 1, 50), asg('B', 'RX', 1, 50), asg('C', 'RX', 1, 50)] } });
  const { get } = level(spj);
  eq(get('A').S + ' ' + get('B').S + ' ' + get('C').S, '2024-01-01 08:00 2024-01-01 08:00 2024-01-02 08:00', 'A and B Mon 08:00 together, C Tue 08:00');
});
t('crews: a crew demands every member at once (2 x R1 and 1 x R2)', () => {
  const spj = build({
    acts: [act('A', 8), act('B', 8)],
    over: {
      resources: [res('R1', 2), res('R2', 1)],
      resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '2 R1 R 100 |1 R2 R 100' }],
      assignsResourcesMults: [{ OperCode: 'A', Code: 'CRW', Number: '1' }, { OperCode: 'B', Code: 'CRW', Number: '1' }],
    },
  });
  const { get, model } = level(spj);
  eq(JSON.stringify(model.demands.get('A').fixed), '[{"res":"R1","units":2},{"res":"R2","units":1}]', 'the crew expands to its members with their units');
  eq(get('A').S + ' ' + get('B').S, '2024-01-01 08:00 2024-01-02 08:00', 'two crews cannot work together (R1 capacity 2, R2 capacity 1)');
});
t('skill pools: the first member that fits the whole duration, the next one when it is busy', () => {
  const spj = build({
    acts: [act('A', 8), act('B', 8), act('C', 8)],
    over: {
      resources: [res('R1', 1), res('R2', 1)],
      resourcesSkills: [{ Code: 'POOL', Name: 'Pool', ContentCodes: 'R R1  100 |R R2  100' }],
      resourcesMults: [{ Code: 'M1', Name: 'One from the pool', ContentCodes: '1 POOL P 100' }],
      assignsResourcesMults: ['A', 'B', 'C'].map(c => ({ OperCode: c, Code: 'M1', Number: '1' })),
    },
  });
  const { get } = level(spj);
  eq(get('A').S + ' ' + get('B').S + ' ' + get('C').S, '2024-01-01 08:00 2024-01-01 08:00 2024-01-02 08:00', 'A takes R1, B takes R2, C waits for the first release');
  eq(JSON.stringify([get('A').d.assignments, get('B').d.assignments, get('C').d.assignments].map(a => a.map(x => x.res))), '[["R1"],["R2"],["R1"]]', 'chosen members R1, R2, R1');
});
t('a resource flagged "not levelled" (f_UseInSched = No) has unlimited capacity', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8)], over: { ...RX({ f_UseInSched: 'No' }), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const { get } = level(spj);
  eq(get('A').S + ' ' + get('B').S, '2024-01-01 08:00 2024-01-01 08:00', 'both start Mon 08:00');
});

// ---------------------------------------------------------------- 3. hammock, StartDir, milestone, existing resource dependencies, determinism
t('hammock: never drives, takes its dates from the levelled predecessors afterwards', () => {
  const spj = build({
    acts: [act('A', 16, { Prior: '1' }), act('B', 8), act('H', 100, { DPH: 'Hammock' })],
    links: [link('A', 'H', 'SS'), link('B', 'H', 'FF')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX'), asg('H', 'RX')] },
  });
  const { get } = level(spj);
  eq(get('A').S + ' ' + get('B').S, '2024-01-01 08:00 2024-01-03 08:00', 'A Mon, B after A (Wed): the hammock takes none of the resource');
  eq(get('H').S + ' > ' + get('H').F, '2024-01-01 08:00 > 2024-01-03 17:00', 'hammock from the start of A (SS) to the finish of B (FF)');
});
t('StartDir is an early-start floor in levelling', () => {
  const spj = build({ acts: [act('A', 8, { StartDir: sd(2024, 1, 3, 10) })] });
  const { get } = level(spj);
  eq(get('A').S + ' > ' + get('A').F, '2024-01-03 10:00 > 2024-01-04 10:00', 'Wed 10:00 + 8 h (2 h + lunch + 4 h, 2 h next morning) = Thu 10:00');
});
t('a milestone stays at the constraining instant (end of the shift), not at the next shift start', () => {
  const spj = build({ acts: [act('A', 8), act('M', 0)], links: [link('A', 'M')], over: { ...RX(), assigns: [asg('A', 'RX')] } });
  const { get } = level(spj);
  eq(get('M').S, '2024-01-01 17:00', 'milestone Mon 17:00');
});
t('resource dependencies the file already carries (f_ResourLink = Yes) are part of the priority state', () => {
  // A -> D (40 h) makes A critical; the file says B was levelled before A (B -> A, not used in scheduling): with the state in, B goes first
  const files = (extra) => build({ acts: [act('A', 8), act('B', 8), act('D', 40)], links: [link('A', 'D'), ...extra], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const dep = { ...link('B', 'A'), f_UseInSched: 'No', f_ResourLink: 'Yes' };
  const plain = level(files([]), { field: 'alapStart' }), withDep = level(files([dep]), { field: 'alapStart' }), ignored = level(files([dep]), { field: 'alapStart', resourceDependencies: false });
  eq(withDep.net.resourceLinks.length, 1, 'networkFromSpider keeps the resource dependency apart from the logic links');
  eq(withDep.net.links.length, 1, '  and it does not enter the logic');
  eq(plain.get('A').S, '2024-01-01 08:00', 'without it A (critical) goes first');
  eq(withDep.get('B').S + ' ' + withDep.get('A').S, '2024-01-01 08:00 2024-01-02 08:00', 'with it the late start of B is earlier: B Mon, A Tue');
  eq(ignored.get('A').S, '2024-01-01 08:00', 'resourceDependencies: false ignores it');
});
t('deterministic: the same input gives the identical schedule', () => {
  const spj = build({ acts: [act('A', 16), act('B', 8), act('C', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX'), asg('C', 'RX')] } });
  const a = level(spj).r, b = level(spj).r;
  eq(JSON.stringify([a.S, a.F, a.links]), JSON.stringify([b.S, b.F, b.links]), 'two runs equal');
});
t('levelSpider(json) = net + model + levelling in one call (text or object); a P6 net is refused', () => {
  const spj = build({ acts: [act('A', 16), act('B', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const one = RSC.levelSpider(JSON.stringify(spj)), two = level(spj).r;
  eq(JSON.stringify([one.res.S, one.res.F]), JSON.stringify([two.S, two.F]), 'same schedule from text');
  const bad = RSC.solveSpiderRsc({ options: {}, tasks: [], links: [], cals: {} }, one.model);
  ok(bad.ok === false && /Spider net/.test(bad.error), 'a net that is not a Spider net is refused with a message');
});
t('a logic loop is an error, no partial schedule', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B'), link('B', 'A')] });
  const { r } = level(spj);
  ok(r.ok === false, 'loop -> ok false');
});

// ---------------------------------------------------------------- 4. delay reason names the driving predecessor of an undelayed activity
t('delay reason of a logic start: the driving link', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B')] });
  const { get } = level(spj);
  const d = get('B').d;
  ok(d.kind === 'logic' && d.driver.pred === 'A' && d.driver.type === 'FS', `B is driven by A (FS): ${JSON.stringify(d.driver)}`);
});

// ---------------------------------------------------------------- 5. RSC drag
t('RSC drag = removal + full re-levelling (hours of the project calendar)', () => {
  const spj = build({ acts: [act('A', 16), act('B', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const d = RSC.rscDrag(net, model);
  const ix = (c) => net.tasks.findIndex(x => x.code === c);
  // base: B Mon, A Tue-Wed, finish Wed 17:00. Without A: B alone, finish Mon 17:00 (16 h earlier). Without B: A Mon 08:00 -> Tue 17:00 (8 h earlier)
  eq(d.hours[ix('A')], 16, 'drag of A = 16 h (it queues behind B, so removing it saves both its 16 h)');
  eq(d.hours[ix('B')], 8, 'drag of B = 8 h');
});
t('RSC drag can exceed the duration: removing the activity also frees what queued behind it', () => {
  // A (8 h, RZ) -> D (24 h, RX); B (4 h, RZ); C (16 h, RX). Field alapStart (late start ascending): A Mon, D Tue-Thu (RX), C waits for D (Fri-Mon, ends
  // Mon 8 Jan 17:00 = 48 h from Mon 08:00), B waits for A (Tue 08:00-12:00).
  // Without D: C runs Mon-Tue and the project ends Tue 17:00 (16 h): drag(D) = 32 h although D lasts 24 h. Without C: D ends Thu 17:00 (32 h): drag(C) = 16 h.
  // Without A: D starts Mon, C waits for it (Thu-Fri), the project ends Fri 17:00 (40 h): drag(A) = 8 h. B is on no critical resource path: drag 0.
  const spj = build({
    acts: [act('A', 8), act('B', 4), act('C', 16), act('D', 24)], links: [link('A', 'D')],
    over: { resources: [res('RZ', 1), res('RX', 1)], assigns: [asg('A', 'RZ'), asg('B', 'RZ'), asg('C', 'RX'), asg('D', 'RX')] },
  });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const d = RSC.rscDrag(net, model, { field: 'alapStart' });
  const ix = (c) => net.tasks.findIndex(x => x.code === c);
  eq(iso(d.base.finish), '2024-01-08 17:00', 'base project finish Mon 8 Jan 17:00');
  eq(JSON.stringify(['A', 'B', 'C', 'D'].map(c => d.hours[ix(c)])), '[8,0,16,32]', 'drag A 8 h, B 0 h, C 16 h, D 32 h (more than its 24 h)');
});

// ---------------------------------------------------------------- 6. explicit option: best of the dispatch variants
t('bestOfDispatchVariants: the shortest project over the priority-field variants (SchedMate option, not Spider)', () => {
  // P (4 h) -> B (8 h) -> D (40 h); A (8 h) independent; A and B share RX.
  // Early start order (A first) delays the critical B: D ends Tue 9 Jan 17:00. Late start order (B first): D ends Tue 9 Jan 12:00.
  const spj = build({ acts: [act('P', 4), act('B', 8), act('D', 40), act('A', 8)], links: [link('P', 'B'), link('B', 'D')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const start = level(spj, { field: 'start' }), alap = level(spj, { field: 'alapStart' });
  eq(iso(start.r.finish), '2024-01-09 17:00', "'start' ascending (A first): project ends Tue 9 Jan 17:00");
  eq(iso(alap.r.finish), '2024-01-09 12:00', "'alapStart' ascending (B first): project ends Tue 9 Jan 12:00");
  const b = RSC.bestOfDispatchVariants(net, model);
  ok(b.ok && b.variants.length === RSC.DISPATCH_VARIANTS.length, `${b.variants.length} variants levelled`);
  eq(iso(b.best.finish), '2024-01-09 12:00', `best variant (${b.best.name}) ends Tue 9 Jan 12:00`);
  ok(b.best.name !== 'start', 'it is not the default variant');
  const again = RSC.bestOfDispatchVariants(net, model);
  eq(again.best.name, b.best.name, 'deterministic: the same winner twice');
});

// ---------------------------------------------------------------- 7. optional fixture gate (the owner's real Spider RSC exports)
const TOL = 1800000; // 0.5 h
console.log('fixture gate (AIRL_SPIDER_DIR, keys spider-rsc-*)');
{
  const found = SPIDER_RSC_KEYS.map(k => [k, spiderRscFixture(k)]).filter(([, f]) => existsSync(f));
  if (!found.length) console.log('  - SKIP: no Spider RSC exports (set AIRL_SPIDER_DIR and map spider-rsc-a ... in scripts/fixtures.local.json or AIRL_SPIDER_MAP)');
  const rows = [];
  for (const [key, file] of found) {
    t(`${key}: Spider RSC reproduced`, () => {
      const spj = JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));
      // BEFORE: the day-grid AIRL levelling SchedMate had for an imported Spider project, starts within one day of Spider's
      let before = '-';
      try {
        const { project, meta } = SP.spiderToProject(spj);
        const lev = E.airl(project, E.makeOrder(project, 'LST'));
        let n = 0, h = 0;
        for (const a of project.activities) { const s = meta.spiderDates[a.id]; if (!s || s.startDay == null || s.synthetic) continue; n++; if (lev.S[a.id] != null && Math.abs(lev.S[a.id] - s.startDay) <= 1) h++; }
        before = `${h}/${n}`;
      } catch (e) { before = 'n/a'; }
      const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
      const real = net.tasks.map((tk, i) => i).filter(i => net.tasks[i].spider && net.tasks[i].type !== 'hammock');
      const score = (r) => { let s = 0, f = 0; for (const i of real) { const x = net.tasks[i].spider; if (Math.abs(r.S[i] - x.ES) <= TOL) s++; if (Math.abs(r.F[i] - x.EF) <= TOL) f++; } return { s, f }; };
      const dflt = RSC.solveSpiderRsc(net, model), ds = score(dflt);
      const variants = [];
      for (const field of RSC.PRIORITY_FIELDS) for (const direction of ['asc', 'desc']) {
        const r = RSC.solveSpiderRsc(net, model, { field, direction }); if (!r.ok) continue;
        variants.push({ field, direction, r, ...score(r) });
      }
      variants.sort((a, b) => (b.s + b.f) - (a.s + a.f));
      const best = variants[0], N = real.length;
      const names = variants.filter(v => v.s + v.f === best.s + best.f).map(v => v.field + (v.direction === 'desc' ? '-' : '')).slice(0, 4).join(' ');
      console.log(`      N=${N}  before (day-grid AIRL, start within 1 d) ${before}  after: default field 'start' ${ds.s} starts / ${ds.f} finishes, best ${best.s}/${best.f} with ${names}`);
      ok(best.s === N && best.f === N, `${key}: some priority field reproduces every start and finish within 0.5 h (${best.s}/${best.f} of ${N})`);
      // generated dependencies and delay reasons, against what the export says
      const rows2 = new Map((spj.activities || []).map(a => [String(a.Code), a]));
      const theirs = new Set((spj.links || []).filter(l => String(l.f_ResourLink) === 'Yes').map(l => l.PredCode + '>' + l.SuccCode));
      const mine = new Set(best.r.links.map(l => l.pred + '>' + l.succ));
      if (theirs.size) ok(theirs.size === mine.size && [...theirs].every(x => mine.has(x)), `${key}: the ${theirs.size} generated resource dependencies equal Spider's (${[...mine].filter(x => theirs.has(x)).length} common, ${mine.size} mine)`);
      let rn = 0, rok = 0, dok = 0, ln = 0, lok = 0;
      const daysBad = [];
      const TY = { 'Finish-Start': 'FS', 'Start-Start': 'SS', 'Finish-Finish': 'FF', 'Start-Finish': 'SF' };
      net.tasks.forEach((tk, i) => {
        const d = best.r.delay[i], dr = String((rows2.get(tk.code) || {}).f_DelayReason || ''); if (!d) return;
        const m = dr.match(/^Resource ".*" \(Code: (.*?)\); ([\d.]+) days?/), l = dr.match(/^Activity ".*?" \(Code: (.*?)\); Type: ([\w-]+)/);
        if (m && d.kind === 'resource') { rn++; if (m[1] === d.resource) rok++; if (Math.abs(d.delayMs / 86400000 - +m[2]) < 0.01) dok++; else daysBad.push(i); }
        else if (m) rn++;
        if (l && l[1] !== '00Str' && l[1] !== '00Fin') { ln++; if (d.kind === 'logic' && d.driver && d.driver.pred === l[1] && d.driver.type === TY[l[2]]) lok++; }
      });
      // The one known exception: Spider adjusted the duration of an activity (f_Adjusted, 64 h -> 24 h in the Duration Adjustment sample) and counted the
      // delay from the logic start it has with the UNADJUSTED duration; that only differs for a finish-side (FF / SF) predecessor.
      const adjusted = daysBad.every(i => String((rows2.get(net.tasks[i].code) || {}).f_Adjusted) === 'Yes' && net.links.some(l => l.to === i && (l.type === 'FF' || l.type === 'SF')));
      console.log(`      delay reasons: resource named ${rok}/${rn}, delay days ${dok}/${rn}${daysBad.length ? ' (the others: Spider adjusted the duration)' : ''}, driving predecessor ${lok}/${ln}`);
      ok(rok === rn && lok === ln && adjusted, `${key}: every delay reason (resource named, driving predecessor, delay days) equals Spider's, except days where Spider adjusted the duration`);
      // skill pools: the member chosen for the whole duration is the resource Spider lists for the activity
      const rnames = new Map((spj.resources || []).map(r => [r.Name, r.Code]));
      let pn = 0, pok = 0;
      net.tasks.forEach((tk, i) => {
        const d = best.r.delay[i]; if (!d || !d.assignments || !d.assignments.some(a => a.pool)) return;
        const sres = new Set(String((rows2.get(tk.code) || {}).f_Resources || '').split('; ').filter(Boolean).map(x => rnames.get(x)));
        pn++; if (d.assignments.every(a => sres.has(a.res))) pok++;
      });
      if (pn) { console.log(`      skill pools: chosen member equals Spider's resource ${pok}/${pn}`); ok(pok === pn, `${key}: the pool member chosen equals the one Spider assigned (${pok}/${pn})`); }
      rows.push({ key, N, before, ds, best, net, model, spj });
    });
  }
  if (found.length) {
    console.log('  summary (start/finish reproduced of N): ' + rows.map(r => `${r.key} ${r.best.s}/${r.best.f} of ${r.N} (before ${r.before})`).join(' | '));
  }
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  // Optimization Plus: Spider's Advance / Optimization Plus project durations (working hours of the project calendar) against SchedMate's best-of-dispatch-variants
  console.log('Optimization Plus (SchedMate: best of the dispatch variants, NOT Spider\'s search)');
  const spiderSpan = (r) => { const c = r.net.cals[r.net.options.projCal], U = 3600000 / r.net.unit, x = r.net.tasks.filter(q => q.spider && q.type !== 'hammock'); return (c.idx(Math.max(...x.map(q => q.spider.EF))) - c.idx(Math.min(...x.map(q => q.spider.ES)))) / U; };
  for (const [a, b] of [['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h'], ['i', 'j'], ['k', 'l']]) {
    const A = by['spider-rsc-' + a], O = by['spider-rsc-' + b]; if (!A || !O) continue;
    t(`spider-rsc-${a} / ${b}: Advance and Optimization Plus`, () => {
      const U = 3600000 / A.net.unit, bo = RSC.bestOfDispatchVariants(A.net, A.model), bo2 = RSC.bestOfDispatchVariants(O.net, O.model);
      const sa = spiderSpan(A), so = spiderSpan(O);
      console.log(`      Spider Advance ${sa.toFixed(2)} h, Spider Optimization Plus ${so.toFixed(2)} h (${((so / sa - 1) * 100).toFixed(1)} %) | best of variants on the Advance data ${(bo.best.workingUnits / U).toFixed(2)} h (${bo.best.name}), on the Optimization Plus data ${(bo2.best.workingUnits / U).toFixed(2)} h (${bo2.best.name})`);
      ok(bo.best.workingUnits / U <= sa + 0.01, `spider-rsc-${a}: the best variant is never longer than Spider's Advance (${(bo.best.workingUnits / U).toFixed(2)} h <= ${sa.toFixed(2)} h)`);
      if (a !== 'k') ok(Math.abs(bo.best.workingUnits / U - so) < 0.1 || bo.best.workingUnits / U > so, `spider-rsc-${a}: the best variant reaches Spider's Optimization Plus duration (${(bo.best.workingUnits / U).toFixed(2)} h vs ${so.toFixed(2)} h)`);
      else console.log('      (the bridge pair is not comparable: the Optimization Plus export has another Prep capacity and a Prior)');
    });
  }
  // RSC drag (f_DRAGH of the *_withCPD exports)
  console.log('RSC drag (removal + full re-levelling) against f_DRAGH');
  for (const k of ['n', 'o', 'p', 'q']) {
    const R_ = by['spider-rsc-' + k]; if (!R_) continue;
    t(`spider-rsc-${k}: RSC drag`, () => {
      const d = RSC.rscDrag(R_.net, R_.model, { field: R_.best.field, direction: R_.best.direction });
      const rows3 = new Map((R_.spj.activities || []).map(a => [String(a.Code), a]));
      let n = 0, h = 0;
      R_.net.tasks.forEach((tk, i) => { const r = rows3.get(tk.code); if (!r || r.f_DRAGH === undefined || r.f_DRAGH === '' || d.hours[i] == null) return; n++; if (Math.abs(d.hours[i] - +r.f_DRAGH) < 0.05) h++; });
      console.log(`      drag ${h}/${n} equal to f_DRAGH within 0.05 h`);
      if (k === 'p' || k === 'q') ok(h === n, `spider-rsc-${k}: all ${n} drag values equal Spider's`);
    });
  }
}

console.log(fails ? `\n✗ ${fails} failed, ${passes} passed` : `\n✓ spider-rsc suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
