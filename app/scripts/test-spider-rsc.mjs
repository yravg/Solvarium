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
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import { spiderOptimize, verifySpiderSchedule } from '../src/analysis/parity/spiderOptimize.js';
import * as SP from '../src/io/spider.js';
import * as PER from '../src/workspace/logic/periods.js';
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
  const d = SP.parseSpiderDate(start);
  return { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: d ? String(Math.floor(d.getTime() / 1000)) : '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: start }], activities: acts, links, ...over };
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
t('resource-constrained late dates: one activity at zero float, one at 8 h', () => {
  // Hand calculation, written before the backward pass. CAL is Mon-Fri 08:00-12:00 and 13:00-17:00 (8 h a day). 2024-01-01 is Monday.
  // A, B and C are each 8 h. RX has capacity 1. A and B each take one RX; C takes none. There are no logic links.
  // The priority keys tie (same early start, Prior 0, duration, unlevelled total float) and break by activity order, so the serial scheme places A, then B, then C.
  // Early dates: A takes RX Mon 08:00-17:00. B is blocked until A finishes Mon 17:00 and the start rolls to Tue 08:00-17:00. C needs no resource and runs Mon 08:00-17:00.
  // Project finish is the max early finish, Tue 17:00. Placement emits one generated FS resource link, A -> B.
  // B and C have no FS successor (logic or resource), so each late finish is Tue 17:00 and each late start is 8 working hours earlier, Tue 08:00.
  // B already starts Tue 08:00, so its total float is 0 h. C starts Mon 08:00, so its total float is Monday, 8 h.
  // A's only FS successor is B. B's late start Tue 08:00 is the same working instant as Mon 17:00 (the night is not worked), and a finish stays at the shift end, so A's late finish is Mon 17:00 and its late start is Mon 08:00. Float 0 h.
  const spj = build({ acts: [act('A', 8), act('B', 8), act('C', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const { get, r, ix } = level(spj);
  eq(get('A').S + ' > ' + get('A').F, '2024-01-01 08:00 > 2024-01-01 17:00', 'A early Mon 08:00-17:00');
  eq(get('B').S + ' > ' + get('B').F, '2024-01-02 08:00 > 2024-01-02 17:00', 'B early Tue 08:00-17:00, after A');
  eq(get('C').S + ' > ' + get('C').F, '2024-01-01 08:00 > 2024-01-01 17:00', 'C early Mon 08:00-17:00, no resource');
  eq(JSON.stringify(r.links.map(l => [l.pred, l.succ])), '[["A","B"]]', 'generated FS resource link A -> B');
  const late = (c) => iso(r.LS[ix[c]]) + ' > ' + iso(r.LF[ix[c]]) + ' tf ' + r.TF[ix[c]];
  eq(late('A'), '2024-01-01 08:00 > 2024-01-01 17:00 tf 0', 'A late equals early, float 0 h');
  eq(late('B'), '2024-01-02 08:00 > 2024-01-02 17:00 tf 0', 'B late equals early, float 0 h');
  eq(late('C'), '2024-01-02 08:00 > 2024-01-02 17:00 tf 8', 'C late Tue 08:00-17:00, float 8 h');
});
t('priority: Prior (higher first) breaks ties of the field', () => {
  const spj = build({ acts: [act('A', 16, { Prior: '5' }), act('B', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const { get } = level(spj);
  eq(get('A').S + ' > ' + get('A').F, '2024-01-01 08:00 > 2024-01-02 17:00', 'A (Prior 5) first: Mon 08:00 -> Tue 17:00');
  eq(get('B').S + ' > ' + get('B').F, '2024-01-03 08:00 > 2024-01-03 17:00', 'B after A: Wed 08:00 -> 17:00');
});
t('priority: Prior does not outrank the field', () => {
  // P (4 h) -> A (8 h, Prior 9); B (8 h, Prior 0) independent; A and B share RX. Field Start [ALAP]: B starts Mon 08:00, A could only start Mon 13:00
  const spj = build({ acts: [act('P', 4), act('A', 8, { Prior: '9' }), act('B', 8)], links: [link('P', 'A')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const { get, r } = level(spj);
  eq(get('B').S + ' > ' + get('B').F, '2024-01-01 08:00 > 2024-01-01 17:00', 'B (earlier early start, Prior 0) goes first');
  eq(get('A').S + ' > ' + get('A').F, '2024-01-02 08:00 > 2024-01-02 17:00', 'A (Prior 9) waits: logic start Mon 13:00, blocked until Mon 17:00, starts Tue 08:00');
  eq(get('P').S, '2024-01-01 08:00', 'P is not pulled forward or held back by the Prior of its successor');
  eq(r.priority.own[0], 0, 'own Prior of P stays 0 as read (the effective value is separate)');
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

// ---------------------------------------------------------------- 6b. the optimiser pass (spiderOptimize) and the feasibility checker
t('spiderOptimize: the ordering search on the Spider dispatch finds an order the ten variants miss, verified feasible, deterministic', () => {
  // 8 activities on two 2-unit resources (R1 = T0 1, T3 1, T7 2; R2 = T1 2, T2 1, T4 1, T5 1, T6 2); logic T0 -> T1 -> T5 -> T6, T3 -> T4, T3 -> T5.
  // Every priority-field variant (field x direction) ends at 128 h; the search finds a 120 h order (found by a seeded random sweep, replayed here).
  const spj = build({
    acts: [act('T0', 24), act('T1', 32), act('T2', 8), act('T3', 16), act('T4', 32), act('T5', 8), act('T6', 32), act('T7', 8)],
    links: [link('T0', 'T1'), link('T1', 'T5'), link('T3', 'T4'), link('T3', 'T5'), link('T5', 'T6')],
    over: { resources: [res('R1', 2), res('R2', 2)], assigns: [asg('T0', 'R1'), asg('T1', 'R2', 2), asg('T2', 'R2'), asg('T3', 'R1'), asg('T4', 'R2'), asg('T5', 'R2'), asg('T6', 'R2', 2), asg('T7', 'R1', 2)] },
  });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const bo = RSC.bestOfDispatchVariants(net, model), op = spiderOptimize(net, model, { iters: 300 });
  ok(op.ok, 'the pass returns a schedule');
  eq(bo.best.workingUnits / 60, 128, 'the best of the ten dispatch variants is 128 h');
  eq(op.workingH, 120, 'the optimiser pass reaches 120 h');
  ok(op.improved && op.workingUnits < bo.best.workingUnits, 'shorter than every variant (improved: true)');
  ok(op.verify.ok, 'the schedule passes verifySpiderSchedule');
  ok(op.evaluated === 300 + op.seeds.length, `evaluation count is fixed: ${op.evaluated} = 300 + ${op.seeds.length} seeds`);
  const again = spiderOptimize(net, model, { iters: 300 });
  eq(JSON.stringify(again.order), JSON.stringify(op.order), 'deterministic for the seed');
  const replay = RSC.solveSpiderRsc(net, model, { priorityValues: op.priorityValues });
  eq(JSON.stringify([replay.S, replay.F]), JSON.stringify([op.res.S, op.res.F]), 'the priority values replay the schedule through plain solveSpiderRsc');
  // the default run (RSC Advance) is byte-identical with the pass in the file: the kernel is not touched
  const adv = RSC.solveSpiderRsc(net, model), adv2 = RSC.solveSpiderRsc(net, model);
  eq(JSON.stringify([adv.S, adv.F, adv.links]), JSON.stringify([adv2.S, adv2.F, adv2.links]), 'RSC Advance unchanged beside it');
});
t('verifySpiderSchedule: a feasible dispatch passes, a tampered schedule is named', () => {
  const spj = build({ acts: [act('A', 16), act('B', 8)], links: [link('A', 'B')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const r = RSC.solveSpiderRsc(net, model);
  ok(verifySpiderSchedule(net, model, r).ok, 'the RSC Advance schedule is feasible');
  const ix = net.tasks.findIndex(x => x.code === 'B');
  const early = { ...r, S: r.S.slice(), F: r.F.slice() }; early.S[ix] = r.S[0]; early.F[ix] = r.F[0];
  const v1 = verifySpiderSchedule(net, model, early);
  ok(!v1.ok && v1.problems.some(p => /FS link from A/.test(p)), 'B moved onto A: the FS link is reported (' + (v1.problems[0] || '') + ')');
  const cap = { ...r, S: r.S.slice(), F: r.F.slice() }; const a = net.tasks.findIndex(x => x.code === 'A'); cap.S[ix] = r.S[a]; cap.F[ix] = net.cals[net.tasks[ix].cal].add(r.S[a], 8 * 60, false);
  const net2 = NW.networkFromSpider({ ...spj, links: [] }), v2 = verifySpiderSchedule(net2, model, cap);
  ok(!v2.ok && v2.problems.some(p => /resource RX: 2 of 1/.test(p)), 'without the link, two on a one-unit resource is reported (' + (v2.problems[0] || '') + ')');
  const odd = { ...r, S: r.S.slice(), F: r.F.slice() }; odd.S[ix] = r.S[ix] + 30 * 60000;
  const v3 = verifySpiderSchedule(net, model, odd);
  ok(!v3.ok && v3.problems.some(p => /finish .* is not the end/.test(p) || /working units booked/.test(p)), 'a start that drifts off its finish is reported (' + (v3.problems[0] || '') + ')');
});

// ---------------------------------------------------------------- 6b. progress in levelling (data date Wed 2024-01-03 08:00; rules of test-spider-minute-cpm.mjs section 11)
t('progress: Complete work keeps its actuals, Active work restarts at the data date ignoring its FS predecessors, project dates leave Complete work out', () => {
  // D Complete Mon 08:00 -> Tue 17:00. H 8 h, no resource, FS -> E. E started Tue 13:00, 8 h remaining, needs RX: it ignores the FS link from H, so Wed 08:00 -> 17:00.
  // F (8 h, RX) follows E (FS): Thu 08:00 -> 17:00. Nothing of D is booked (it is behind the data date).
  const spj = build({
    start: sd(2024, 1, 3, 8),
    acts: [act('D', 0, { DPH: 'Duration', DurPlan: '0', FactStart: sd(2024, 1, 1, 8), FactFin: sd(2024, 1, 2, 17) }), act('H', 8), act('E', 8, { FactStart: sd(2024, 1, 2, 13) }), act('F', 8)],
    links: [link('D', 'E'), link('H', 'E'), link('E', 'F')], over: { ...RX(), assigns: [asg('D', 'RX'), asg('E', 'RX'), asg('F', 'RX')] },
  });
  const { get, r, ix } = level(spj);
  eq(get('D').S + ' > ' + get('D').F, '2024-01-01 08:00 > 2024-01-02 17:00', 'D keeps its actual dates'); eq(get('D').d, null, 'D has no delay reason'); eq(r.LS[ix.D], null, 'D has no late dates');
  eq(get('H').S + ' > ' + get('H').F, '2024-01-03 08:00 > 2024-01-03 17:00', 'H (not started) Wed 08:00 -> 17:00');
  eq(get('E').S + ' > ' + get('E').F, '2024-01-03 08:00 > 2024-01-03 17:00', 'E: remaining 8 h from the data date, not after H');
  eq(get('F').S + ' > ' + get('F').F, '2024-01-04 08:00 > 2024-01-04 17:00', 'F after E: Thu 08:00 -> 17:00');
  eq(iso(r.start) + ' > ' + iso(r.finish), '2024-01-03 08:00 > 2024-01-04 17:00', 'project start / finish = remaining work (a completed D would say Mon 08:00)');
  // review F102: the Spider-menu "Optimization (Solvarium)" refused every project with a completed activity (the data-date floor and the
  // milestone check were applied to D's actual dates)
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  const v = verifySpiderSchedule(net, model, RSC.solveSpiderRsc(net, model));
  ok(v.ok, 'the levelled schedule with a Complete row passes verifySpiderSchedule' + (v.ok ? '' : ' (' + v.problems.slice(0, 2).join(' | ') + ')'));
  const op = spiderOptimize(net, model, { iters: 50 });
  ok(op.ok && iso(op.res.finish) === '2024-01-04 17:00', 'spiderOptimize returns a schedule on it' + (op.ok ? '' : ' (' + op.error + ')'));
  const moved = { ...r, S: r.S.slice(), F: r.F.slice() }; moved.S[ix.D] += 60 * 60000;
  ok(verifySpiderSchedule(net, model, moved).problems.some(p => /D: .*actual/.test(p)), 'a Complete row moved off its actual dates is still reported');
});

t('review F112: a skill with Number 2 books two different members, never one person twice', () => {
  // SK = {B1, B2}, one person each. X (8 h) needs SK x 2: B1 and B2 together. Y (8 h) needs SK x 1 and must wait for X.
  const spj = build({
    acts: [act('X', 8), act('Y', 8)],
    over: { resources: [res('B1', 1), res('B2', 1)], resourcesSkills: [{ Code: 'SK', Name: 'Skill', ContentCodes: 'R B1 100 |R B2 100' }],
      assignsResourcesSkills: [{ OperCode: 'X', Code: 'SK', Number: '2', Load: '100' }, { OperCode: 'Y', Code: 'SK', Number: '1', Load: '100' }] },
  });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), r = RSC.solveSpiderRsc(net, model);
  const ix = Object.fromEntries(net.tasks.map((x, i) => [x.code, i]));
  const xs = (r.assigned[ix.X] || []).map(b => b.res + 'x' + b.units).sort().join(' ');
  eq(xs, 'B1x1 B2x1', 'X books B1 and B2, one unit each');
  ok(r.S[ix.Y] >= r.F[ix.X], 'Y waits for X: both members are busy (' + iso(r.S[ix.Y]) + ' vs ' + iso(r.F[ix.X]) + ')');
  ok(verifySpiderSchedule(net, model, r).ok, 'the schedule passes verifySpiderSchedule');
  const one = RSC.solveSpiderRsc(net, model), bad = { ...one, assigned: one.assigned.map((a, i) => (i === ix.X ? [{ res: 'B1', units: 2, pool: 'SK' }] : a)) };
  ok(!verifySpiderSchedule(net, model, bad).ok, 'one 1-unit member booked twice is reported by the check');
});

// ---------------------------------------------------------------- 6c. availability periods (F57, gap W-04)
// ASSUMPTION (the PRD text does not give the rule, so it is stated here and in HANDOFF.md): an availability period replaces the resource's
// Number inside its dates (the latest-starting covering period wins, periods.js availableOn); an activity starts only where Number x Load fits the
// period quantity over EVERY working segment of its duration (no splitting); when the shortage comes from the period itself the start jumps to the
// next capacity change (the period end), the delay reason names the resource and no blocking activity. Days are whole calendar days, 00:00 to 00:00.
// Hand calculation (RX Number 2; CAL 08:00-12:00 + 13:00-17:00, 8 h a day; Monday 2024-01-01):
const avail = (model, code, list) => { model.resources.get(code).avail = list; };
const D = (y, m, d) => Date.UTC(y, m - 1, d);
t('availability: capacity 2 then 0 for Mon-Tue then 2: a 1-unit activity waits for the window to end', () => {
  const spj = build({ acts: [act('A', 8)], over: { ...RX(), assigns: [asg('A', 'RX')] } });
  spj.resources[0].Number = '2';
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  avail(model, 'RX', [{ s: D(2024, 1, 1), f: D(2024, 1, 3), cap: 0 }]);
  const r = RSC.solveSpiderRsc(net, model, {});
  eq(iso(r.S[0]) + ' > ' + iso(r.F[0]), '2024-01-03 08:00 > 2024-01-03 17:00', 'A cannot start Mon or Tue (0 available), the jump lands on Wed 00:00, start rolls to Wed 08:00');
  ok(r.delay[0].kind === 'resource' && r.delay[0].resource === 'RX' && r.delay[0].blocker == null, 'delay reason: resource RX, no blocking activity');
  eq(r.links.length, 0, 'no generated dependency (nothing blocks it but the period)');
});
t('availability: an activity must fit the period over its whole duration (16 h Mon 08:00 would run into the Tuesday window)', () => {
  const spj = build({ acts: [act('A', 16)], over: { ...RX(), assigns: [asg('A', 'RX')] } });
  spj.resources[0].Number = '2';
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  avail(model, 'RX', [{ s: D(2024, 1, 2), f: D(2024, 1, 3), cap: 0 }]);
  const r = RSC.solveSpiderRsc(net, model, {});
  eq(iso(r.S[0]) + ' > ' + iso(r.F[0]), '2024-01-03 08:00 > 2024-01-04 17:00', 'Mon start + 16 h ends Tue 17:00 inside the window; next fit is Wed 08:00 -> Thu 17:00');
});
t('availability: a reduced quantity (1 of 2) blocks a 2-unit activity but not a 1-unit one', () => {
  const spj = build({ acts: [act('B', 8), act('C', 8)], over: { ...RX(), assigns: [asg('B', 'RX', 2), asg('C', 'RX', 1)] } });
  spj.resources[0].Number = '2';
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  avail(model, 'RX', [{ s: D(2024, 1, 1), f: D(2024, 1, 3), cap: 1 }]);
  const r = RSC.solveSpiderRsc(net, model, {});
  eq(iso(r.S[0]) + ' > ' + iso(r.F[0]), '2024-01-03 08:00 > 2024-01-03 17:00', 'B (2 units) waits until Wed');
  eq(iso(r.S[1]) + ' > ' + iso(r.F[1]), '2024-01-01 08:00 > 2024-01-01 17:00', 'C (1 unit) fits the reduced quantity and runs Mon');
});
t('availability: an empty or absent list changes nothing', () => {
  const spj = build({ acts: [act('A', 16), act('B', 8)], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const base = level(spj).r, net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj);
  avail(model, 'RX', []);
  const r = RSC.solveSpiderRsc(net, model, {});
  eq(JSON.stringify([r.S, r.F]), JSON.stringify([base.S, base.F]), 'identical dates');
});
t('availability: F57 periods become instants (rscAvailability), repeats expanded, latest start wins', () => {
  const proj = { ext: { F57: { v: 1, avail: { RX: [
    { id: 'a', start: '2024-01-01', finish: '2024-01-14', qty: 1, repeat: 'none' },
    { id: 'b', start: '2024-01-03', finish: '2024-01-03', qty: 0, repeat: 'none' },
  ] } } } };
  const list = PER.rscAvailability(proj, D(2024, 1, 1), D(2024, 2, 1)).RX;
  eq(JSON.stringify(list), JSON.stringify([{ s: D(2024, 1, 1), f: D(2024, 1, 3), cap: 1 }, { s: D(2024, 1, 3), f: D(2024, 1, 4), cap: 0 }, { s: D(2024, 1, 4), f: D(2024, 1, 15), cap: 1 }]), 'Mon-Tue 1, Wed 0, Thu-Sun... 1');
  eq(Object.keys(PER.rscAvailability({ ext: {} }, 0, 1)).length, 0, 'no F57 data: nothing');
});

t('availability: F57 -> applyAvailability -> source.schedmate -> the levelling (end to end, and removing the periods restores the plain run)', () => {
  const spj = build({ acts: [act('A', 8)], over: { ...RX(), assigns: [asg('A', 'RX')] } });
  spj.resources[0].Number = '2';
  const proj = { spiderSource: spj, resources: [{ id: 'RX' }], ext: { F57: { v: 1, avail: { RX: [{ id: 'p1', start: '2024-01-01', finish: '2024-01-02', qty: 0, repeat: 'none' }] } } } };
  const r1 = PER.applyAvailability(proj).project;
  const a = level(r1.spiderSource).r;
  eq(iso(a.S[0]), '2024-01-03 08:00', 'A starts Wed through the carried table');
  const plain = level(PER.applyAvailability({ ...r1, ext: { F57: { v: 1, avail: {} } } }).project.spiderSource).r;
  eq(iso(plain.S[0]), '2024-01-01 08:00', 'no periods: the key is gone, A starts Mon');
  eq(PER.applyAvailability({ resources: [] }).error, 'no-source', 'no Spider source is reported');
});

// ---------------------------------------------------------------- 6d. priority model (RCS-002): opts.priorityModel = { effective, relative: {code: n}, phase: {code: n} }
// ASSUMPTIONS (PRD 6.9 gives the words, not a key layout; the day-grid AIRL model in workspace/logic/engineOptions.js priorityOrder is the precedent):
//  * effective: the Prior breaking ties of the field becomes max(own, effective Prior of every logic successor); hammocks are skipped. Default (option absent) is
//    effective on (RSC30 export); effective:false = the own Prior, the old key.
//  * relative: a per-activity value (the caller passes {code: n}); it does NOT propagate and outranks the priority field (always observed). Higher first.
//  * phase: a per-activity value resolved by the caller from the chosen WBS ({code: n}); superior to everything else (before relative, before the field). Higher first.
//    The part of the PRD sentence "can interrupt interruptible activities" is not modelled (the leveller places an interruptible activity at its own turn).
// Hand calculation (CAL Mon-Fri 08:00-12:00 + 13:00-17:00; 2024-01-01 Monday; RX capacity 1 shared by A and D, 8 h each, both early start Mon 08:00):
//  effective (default): A -> B (Prior 9) -> C: A inherits 9 > D 5 -> A Mon, D Tue.
//  effective:false: field ties (Mon 08:00), own Prior D 5 > A 1 -> D Mon 08:00-17:00, A waits -> Tue 08:00-17:00.
const PRI = () => build({ acts: [act('A', 8, { Prior: '1' }), act('B', 8, { Prior: '9' }), act('C', 8), act('D', 8, { Prior: '5' })], links: [link('A', 'B'), link('B', 'C')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('D', 'RX')] } });
const sf = (L, c) => L.get(c).S + ' > ' + L.get(c).F;
t('priority model: effective Prior propagates to predecessors by default (A inherits 9 from B and levels before D with 5); effective:false = own Prior only', () => {
  const A_FIRST = '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-02 08:00 > 2024-01-02 17:00';
  const dflt = level(PRI());
  eq(sf(dflt, 'A') + ' | ' + sf(dflt, 'D'), A_FIRST, 'default (RSC30 export: the Prior of a successor reaches its predecessors): A (9) before D (5)');
  const eff = level(PRI(), { priorityModel: { effective: true } });
  eq(JSON.stringify([dflt.r.S, dflt.r.F, dflt.r.order]), JSON.stringify([eff.r.S, eff.r.F, eff.r.order]), 'effective:true = option absent, identical');
  eq(JSON.stringify(eff.r.priority.own), JSON.stringify([1, 9, 0, 5]), 'the own Prior is still reported as read from the file');
  eq(JSON.stringify(eff.r.priority.eff), JSON.stringify([9, 9, 0, 5]), 'effective Prior A 9, B 9, C 0, D 5');
  const off = level(PRI(), { priorityModel: { effective: false } });
  eq(sf(off, 'D') + ' | ' + sf(off, 'A'), A_FIRST, 'effective:false: own Prior only, D (5) before A (1)');
});
// relative / phase: A has no predecessor; D follows P (4 h) so its logic start is Mon 13:00. Field (early start): A Mon 08:00 < D Mon 13:00 -> A first.
//  Default: A Mon 08:00-17:00; D logic start Mon 13:00, RX busy until Mon 17:00 -> D Tue 08:00-17:00.
//  relative {D: 1}: D outranks the field -> D first: it needs 8 h from Mon 13:00 (4 h Mon, 4 h Tue 08:00-12:00) -> Mon 13:00 to Tue 12:00.
//   A then needs 8 h: Mon 08:00 would run into D at 13:00, the start jumps to D's finish Tue 12:00, rolls to Tue 13:00, 4 h Tue + 4 h Wed -> Tue 13:00 to Wed 12:00.
//  phase {A: 2} with relative {D: 5}: phase is superior -> A first again (default dates).
const PRI2 = () => build({ acts: [act('A', 8), act('P', 4), act('D', 8)], links: [link('P', 'D')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('D', 'RX')] } });
t('priority model: relative Prior outranks the field and does not propagate; phase priority outranks relative', () => {
  const dflt = level(PRI2());
  eq(sf(dflt, 'A') + ' | ' + sf(dflt, 'D'), '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-02 08:00 > 2024-01-02 17:00', 'default: A first (earlier start), D Tue');
  const rel = level(PRI2(), { priorityModel: { relative: { D: 1 } } });
  eq(sf(rel, 'D') + ' | ' + sf(rel, 'A'), '2024-01-01 13:00 > 2024-01-02 12:00 | 2024-01-02 13:00 > 2024-01-03 12:00', 'relative: D first (Mon 13:00 -> Tue 12:00), A after it (Tue 13:00 -> Wed 12:00)');
  eq(sf(rel, 'P'), '2024-01-01 08:00 > 2024-01-01 12:00', 'P (D predecessor) is not pulled by the relative value of D');
  const ph = level(PRI2(), { priorityModel: { relative: { D: 5 }, phase: { A: 2 } } });
  eq(sf(ph, 'A') + ' | ' + sf(ph, 'D'), sf(dflt, 'A') + ' | ' + sf(dflt, 'D'), 'phase {A: 2} beats relative {D: 5}: the default dates');
  const ph2 = level(PRI2(), { priorityModel: { phase: { D: 3 } } });
  eq(sf(ph2, 'D') + ' | ' + sf(ph2, 'A'), sf(rel, 'D') + ' | ' + sf(rel, 'A'), 'phase {D: 3} alone puts D first, as the relative value did');
});

// first: the propagated Prior OUTRANKS the field (Bridge probe, Spider v26, PRIOROPER Y: 1.1.1 waits behind the 4.x chain that leads to 8.1.2 with Prior 10, all 5 priority fields).
// P (4 h) -> A (8 h, Prior 9); B (8 h, no Prior) independent; A and B share RX. Field: B first (Mon 08:00 vs A logic start Mon 13:00). first: A (inherited 9) goes first.
const PRI3 = () => build({ acts: [act('P', 4), act('A', 8, { Prior: '9' }), act('B', 8)], links: [link('P', 'A')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
t('priority model: first = the effective (propagated) Prior outranks the field; default and effective keep the field first', () => {
  const dflt = level(PRI3()), eff = level(PRI3(), { priorityModel: { effective: true } }), first = level(PRI3(), { priorityModel: { first: true } });
  eq(sf(dflt, 'B') + ' | ' + sf(dflt, 'A'), '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-02 08:00 > 2024-01-02 17:00', 'default: B first (field), A Tue');
  eq(sf(eff, 'B'), sf(dflt, 'B'), 'effective alone only breaks ties of the field: B still first');
  eq(sf(first, 'A') + ' | ' + sf(first, 'B'), '2024-01-01 13:00 > 2024-01-02 12:00 | 2024-01-02 13:00 > 2024-01-03 12:00', 'first: A (inherited 9) Mon 13:00 -> Tue 12:00, B after it');
  eq(sf(first, 'P'), '2024-01-01 08:00 > 2024-01-01 12:00', 'P (A predecessor, no shared resource) is not moved');
  eq(JSON.stringify(first.r.priority.eff), JSON.stringify([9, 9, 0]), 'effective Prior is reported: P 9, A 9, B 0');
});

// Late dates are resource-feasible (Bridge probe, 36/36 late starts and finishes): the backward pass places the activities latest-finish first, each as late as the
// resources allow, so an activity that did NOT wait for a resource is still bound by a later activity it cannot share with.
// X (8 h, RX) and Y (8 h, RX) after P (24 h, no resource): X Mon 08:00-17:00 (no delay), Y Thu 08:00-17:00 (logic start after P), no generated link. Project finish Thu 17:00.
// Y's late dates are its own. X's late finish would be the project finish, but X and Y cannot share RX: X must end before Y's late start, so Wed 08:00-17:00, float 16 h.
t('late dates: an activity that cannot share a resource with a later one is bound by its late start', () => {
  const spj = build({ acts: [act('X', 8), act('P', 24), act('Y', 8)], links: [link('P', 'Y')], over: { ...RX(), assigns: [asg('X', 'RX'), asg('Y', 'RX')] } });
  const { r, ix } = level(spj);
  const late = (c) => iso(r.LS[ix[c]]) + ' > ' + iso(r.LF[ix[c]]) + ' tf ' + r.TF[ix[c]];
  eq(JSON.stringify(r.links), '[]', 'no generated dependency: Y never waited for X');
  eq(late('Y'), '2024-01-04 08:00 > 2024-01-04 17:00 tf 0', 'Y late Thu 08:00-17:00, float 0 h');
  eq(late('X'), '2024-01-03 08:00 > 2024-01-03 17:00 tf 16', 'X late Wed 08:00-17:00, float 16 h (not Thu: it cannot overlap Y)');
  const free = level(build({ acts: [act('X', 8), act('P', 24), act('Y', 8)], links: [link('P', 'Y')], over: { resources: [res('RX', 2)], assigns: [asg('X', 'RX'), asg('Y', 'RX')] } }));
  eq(iso(free.r.LS[free.ix.X]) + ' tf ' + free.r.TF[free.ix.X], '2024-01-04 08:00 tf 24', 'capacity 2: X and Y can share, X late stays Thu 08:00, float 24 h');
});

// parallel: true = the Bridge probe scheme (Spider v26, 12 runs): among the ready activities the one that can START earliest (calendar day) goes first, the key breaks the tie.
// ASSUMED which Spider runs use it: the older owner exports (spider-rsc-d, -i, -j, -l) need the plain priority list, so it is opt-in (the probe harness sets it).
// A (8 h) -> X (16 h, RX) -> Z (24 h): X has the smaller late start. Y (16 h, RX) has no successor and is ready Mon; X is ready Tue. RX capacity 1, field alapStart.
//  list (default): X first, Tue 08:00 -> Wed 17:00, Y waits behind it, Thu. parallel: Y (can start Mon) first, Mon -> Tue, X waits, Wed.
t('parallel scheme: the activity that can start earliest goes first, the priority list only breaks the tie (opt-in)', () => {
  const mk = () => build({ acts: [act('A', 8), act('X', 16), act('Z', 24), act('Y', 16)], links: [link('A', 'X'), link('X', 'Z')], over: { ...RX(), assigns: [asg('X', 'RX'), asg('Y', 'RX')] } });
  const list = level(mk(), { field: 'alapStart' }), par = level(mk(), { field: 'alapStart', parallel: true });
  eq(iso(list.r.S[list.ix.X]) + ' | ' + iso(list.r.S[list.ix.Y]), '2024-01-02 08:00 | 2024-01-04 08:00', 'list: X (smaller late start) first, Y behind it');
  eq(iso(par.r.S[par.ix.Y]) + ' | ' + iso(par.r.S[par.ix.X]), '2024-01-01 08:00 | 2024-01-03 08:00', 'parallel: Y (can start Mon) first, X waits to Wed');
});

// ---------------------------------------------------------------- 6e. minimize parallel activities (RCS-013): opts.minimizeParallel
// Spider documents the option only by name and by scope: "Minimize parallel activities (variable assignments)" (Scheduling options), MINPARALL "packs variable load onto
// higher priority" (RULES R28, medium confidence), PRD 6.9 "(variable workload)". No rule text exists. Every probe of the Spider probes pack ran with MINPARALL = Y, and on
// the 50 RSC runs without a variable assignment the leveller without the option reproduces Spider's dates (measured 2026-10-12), so the option must do nothing there.
// ASSUMED: it acts on the activities that carry a variable assignment (Variable = Yes). Such an activity is placed as part of a sequence: it does not start before the
// start of the activity placed just before it, so it never fills a hole ahead of work that is already placed (where it would run next to it at a reduced load) and fewer
// activities run side by side. Every other activity, and OFF (default), keep the earliest-feasible-start scheme, byte for byte.
// Hand calculation (CAL Mon-Fri 08:00-12:00 + 13:00-17:00, 8 h a day; Monday 2024-01-01; RX capacity 1; field asapStart DESCENDING so the later early start goes first):
//  P 24 h (Prior 9, no resource) -> A 16 h (RX); B 16 h (RX) and C 8 h (RX) have no predecessor. Placement order: P (Prior 9 breaks the Mon tie), then A (early start Thu
//  beats Mon in descending order), then C (shorter than B), then B.
//  OFF: P Mon 08:00 - Wed 17:00. A Thu 08:00 - Fri 17:00. C Mon 08:00 - 17:00 (RX is free Mon, A is on Thu). B: Mon taken by C, jump to Mon 17:00, rolls to Tue 08:00 - Wed 17:00,
//       the hole before A holds it. Project finish Fri 17:00.
//  ON, B and C variable: P Mon 08:00. A Thu 08:00 - Fri 17:00. C may not start before A's start (Thu 08:00): RX is held until Fri 17:00, so Mon 8 Jan 08:00 - 17:00. B may not
//       start before C's start (Mon 8 Jan): RX is held Mon 8, so Tue 9 Jan 08:00 - Wed 10 Jan 17:00. Project finish Wed 10 Jan 17:00.
//  ON, only C variable: C as above (Mon 8 Jan). B has no variable assignment, so it still fills the hole: RX is free Mon 1 (C moved away), B Mon 1 08:00 - Tue 2 17:00.
//  ON, nobody variable: = OFF.
const MP = (vars = ['B', 'C']) => build({ acts: [act('P', 24, { Prior: '9' }), act('A', 16), act('B', 16), act('C', 8)], links: [link('P', 'A')], over: { ...RX(), assigns: ['A', 'B', 'C'].map(c => ({ ...asg(c, 'RX'), ...(vars.includes(c) ? { Variable: 'Yes' } : {}) })) } });
t('minimize parallel: ON sequences the activities with a variable assignment (no back-filling of a hole ahead of a placed one); everything else and OFF unchanged', () => {
  const O = { field: 'asapStart', direction: 'desc' };
  const rows = (r) => JSON.stringify(['P', 'A', 'C', 'B'].map(c => sf(r, c)));
  const OFF = JSON.stringify(['2024-01-01 08:00 > 2024-01-03 17:00', '2024-01-04 08:00 > 2024-01-05 17:00', '2024-01-01 08:00 > 2024-01-01 17:00', '2024-01-02 08:00 > 2024-01-03 17:00']);
  const off = level(MP(), O);
  eq(rows(off), OFF, 'OFF: P Mon-Wed, A Thu-Fri, C Mon, B Tue-Wed (the hole before A)');
  eq(JSON.stringify(off.r.order.map(i => off.net.tasks[i].code)), '["P","A","C","B"]', 'placement order P, A, C, B');
  const same = level(MP(), { ...O, minimizeParallel: false });
  eq(JSON.stringify([off.r.S, off.r.F]), JSON.stringify([same.r.S, same.r.F]), 'option false = option absent');
  const on = level(MP(), { ...O, minimizeParallel: true });
  eq(rows(on), JSON.stringify(['2024-01-01 08:00 > 2024-01-03 17:00', '2024-01-04 08:00 > 2024-01-05 17:00', '2024-01-08 08:00 > 2024-01-08 17:00', '2024-01-09 08:00 > 2024-01-10 17:00']), 'ON, B and C variable: they wait behind A, in placement order');
  eq(iso(on.r.finish), '2024-01-10 17:00', 'ON finish Wed 10 Jan 17:00');
  eq(rows(level(MP([]), { ...O, minimizeParallel: true })), OFF, 'ON without a variable assignment = OFF (Spider ran every probe with MINPARALL = Y and matched the plain leveller)');
  eq(rows(level(MP(['C']), { ...O, minimizeParallel: true })), JSON.stringify(['2024-01-01 08:00 > 2024-01-03 17:00', '2024-01-04 08:00 > 2024-01-05 17:00', '2024-01-08 08:00 > 2024-01-08 17:00', '2024-01-01 08:00 > 2024-01-02 17:00']), 'ON, only C variable: C waits behind A, B (fixed load) still fills the hole on Mon-Tue');
});

// ---------------------------------------------------------------- 6f. variable load (RCS-014 / RCS-003): opts.loadProfile
// ASSUMPTION (the exports flag Variable = Yes but carry no time profile we can read; the app counts and warns): the caller gives the profile as
// loadProfile = { activityCode: [{ dur, pct }, ...] } in working units of the activity calendar (minutes on a Spider net: 960 = 16 h), pct = the share of the assigned demand (Number x Load) booked in that
// stretch; the last step runs on if the steps are shorter than the activity. Fixed demands only (a skill pool and an interruptible activity keep the flat load).
// An occupant books each step on its own span, so a later activity that cannot fit jumps to the end of the step that blocks it. Absent profile = original, byte for byte.
// Hand calculation (CAL Mon-Fri 8 h a day; Monday 2024-01-01; RX capacity 1.5):
//  A 32 h (Prior 9, RX 1): 16 h at 100 % (Mon-Tue) then 16 h at 50 % (Wed-Thu). B 16 h (RX 1).
//  OFF (flat 100 %): Mon-Thu A holds 1, B needs 1: 2 > 1.5, jumps to A's finish Thu 17:00, B Fri 5 Jan 08:00 - Mon 8 Jan 17:00.
//  ON : Mon-Tue 1 + 1 > 1.5, B jumps to the end of step 1 (Tue 17:00) and starts Wed 3 Jan 08:00, the day the load drops: Wed-Thu 0.5 + 1 = 1.5 fits. B Wed 08:00 - Thu 4 Jan 17:00.
const VL = () => build({ acts: [act('A', 32, { Prior: '9' }), act('B', 16)], links: [], over: { resources: [res('RX', 1.5)], assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
t('variable load: B starts the day the load of A drops; no profile = flat load', () => {
  const off = level(VL(), {});
  eq(sf(off, 'B'), '2024-01-05 08:00 > 2024-01-08 17:00', 'OFF: B behind the whole of A');
  const prof = { A: [{ dur: 960, pct: 100 }, { dur: 960, pct: 50 }] };
  const on = level(VL(), { loadProfile: prof });
  eq(sf(on, 'A'), '2024-01-01 08:00 > 2024-01-04 17:00', 'A unchanged');
  eq(sf(on, 'B'), '2024-01-03 08:00 > 2024-01-04 17:00', 'ON: B starts Wed 3 Jan, the day the load drops');
  const none = level(VL(), { loadProfile: {} });
  eq(JSON.stringify([off.r.S, off.r.F]), JSON.stringify([none.r.S, none.r.F]), 'empty profile = option absent');
});

// Late dates of a ranged variable load (RSC23): the backward pass books the FLOOR of the range, like the forward pass, so B (1 unit) shares R (capacity 2) with A (2, min 1).
// A 32 h (R 2, min 1) -> C 8 h; B 16 h (R 1), B -> C. Mon 1 Jan: A Mon-Thu (1 unit beside B, 2 alone), B Mon-Tue, C Fri. B late: Wed 3 - Thu 4 Jan, float 16 h (not before A).
t('variable load: the late dates of a ranged load book its floor (B late beside A, not before it)', () => {
  const spj = build({ acts: [act('A', 32), act('B', 16), act('C', 8)], links: [link('A', 'C'), link('B', 'C')], over: { resources: [res('R', 2)], assigns: [{ ...asg('A', 'R', 2), Variable: 'Yes', NumberMin: '1', LoadMin: '50' }, asg('B', 'R')] } });
  const { r, ix } = level(spj);
  eq(iso(r.LS[ix.B]) + ' tf ' + r.TF[ix.B], '2024-01-03 08:00 tf 16', 'B late Wed 3 Jan 08:00, float 16 h');
});

// ---------------------------------------------------------------- 6f2. LoadMin (RCS-014): opts.useLoadMin
// ASSUMPTION (no Spider evidence): an assignment with Variable = Yes and LoadMin < Load books Number x LoadMin for the whole duration instead of Number x Load; the
// option is off by default, and an assignment that is not Variable keeps its Load. Hand calculation (CAL Mon-Fri 8 h a day; Monday 2024-01-01; RX capacity 1.5):
//  A 32 h (Prior 9, RX 1, Load 100, LoadMin 50, Variable Yes), B 16 h (RX 1).
//  OFF: A holds 1, B needs 1: 2 > 1.5, B jumps to A's finish Thu 17:00 and runs Fri 5 Jan 08:00 - Mon 8 Jan 17:00.
//  ON : A holds 0.5, 0.5 + 1 = 1.5 fits, B runs Mon 1 Jan 08:00 - Tue 2 Jan 17:00. A is not moved. Variable = No keeps 100 %: B behind A as OFF.
const LM = (variable) => build({ acts: [act('A', 32, { Prior: '9' }), act('B', 16)], links: [], over: { resources: [res('RX', 1.5)], assigns: [{ ...asg('A', 'RX'), LoadMin: '50', Variable: variable }, asg('B', 'RX')] } });
t('LoadMin: a Variable = Yes assignment books LoadMin when useLoadMin is on; off by default', () => {
  const off = level(LM('Yes'), {});
  eq(sf(off, 'B'), '2024-01-05 08:00 > 2024-01-08 17:00', 'OFF: B behind the whole of A');
  eq(JSON.stringify([off.r.S, off.r.F]), JSON.stringify([level(LM('Yes'), { useLoadMin: false }).r.S, level(LM('Yes'), { useLoadMin: false }).r.F]), 'false = absent');
  const on = level(LM('Yes'), { useLoadMin: true });
  eq(sf(on, 'A'), '2024-01-01 08:00 > 2024-01-04 17:00', 'A unchanged');
  eq(sf(on, 'B'), '2024-01-01 08:00 > 2024-01-02 17:00', 'ON: B runs beside A');
  eq(sf(level(LM('No'), { useLoadMin: true }), 'B'), '2024-01-05 08:00 > 2024-01-08 17:00', 'Variable = No keeps the Load');
});

// useLoadMin x the ranged variable load (L-11): a NumberMin makes the assignment a range [0.5, 1] that tops up to the free capacity; with useLoadMin on the constant LoadMin share (0.5) replaces
// the range, so the plan is the one of the same assignment without NumberMin. Hand check: ON: A holds 0.5, B (1) fits beside it in 1.5, B Mon 1 Jan - Tue 2 Jan, as in the test above.
t('LoadMin: with a NumberMin range, useLoadMin books the constant LoadMin share (same plan as without the range)', () => {
  const rng = () => build({ acts: [act('A', 32, { Prior: '9' }), act('B', 16)], links: [], over: { resources: [res('RX', 1.5)], assigns: [{ ...asg('A', 'RX'), LoadMin: '50', Variable: 'Yes', NumberMin: '1' }, asg('B', 'RX')] } });
  const on = level(rng(), { useLoadMin: true });
  eq(sf(on, 'A'), '2024-01-01 08:00 > 2024-01-04 17:00', 'A unchanged');
  eq(sf(on, 'B'), '2024-01-01 08:00 > 2024-01-02 17:00', 'ON: B beside A');
  eq(JSON.stringify([on.r.S, on.r.F]), JSON.stringify([level(LM('Yes'), { useLoadMin: true }).r.S, level(LM('Yes'), { useLoadMin: true }).r.F]), 'the range does not change the useLoadMin plan');
});

// ---------------------------------------------------------------- 6g. teams (ASG-003): opts.teams
// ASSUMPTIONS (PRD 6.9: "the fixed duration or volume share is distributed first; start lags from the first team; team priority applies when the Quantity column caps the
// number of teams"; no numbers given, no export uses teams): opts.teams = { activityCode: { volume?, maxTeams?, teams: [{ id, lag, priority, members: [{ res, units }] }] } }.
// The duration of the activity is fixed and shared; a team books its members from (activity start + its lag, in working units of the activity calendar) to the activity
// finish, so a team whose lag reaches the finish books nothing. The members of the teams replace the demands of the activity. maxTeams keeps the teams with the highest
// priority (ties: the order given). The volume is shared like F51 teamModel does (crews.js): in proportion to the member units x productivity of each team, whatever the lags; a team that books nothing takes none (result.teams[i]).
// Hand calculation (CAL Mon-Fri 8 h a day; Monday 2024-01-01; RX, RW, RY capacity 1):
//  Y 8 h (Prior 9, RY) is placed first: Mon 08:00 - 17:00. X 16 h (Prior 1): team T1 = RX + RW (2 members, lag 0), team T2 = RY (lag 8 h = 1 day), shared volume 40 h.
//  Teams: T1 books Mon-Tue, T2 books Tue only, RY is free on Tue, so X runs Mon 08:00 - Tue 17:00. Shares: T1 2 units, T2 1 unit, so 40 x 2/3 and 40 x 1/3.
//  Flat (no teams, RX + RW + RY for the whole 16 h): RY is busy Mon, X waits to Tue 08:00 and runs Tue - Wed 17:00.
const TM = (asgs) => build({ acts: [act('Y', 8, { Prior: '9' }), act('X', 16, { Prior: '1' })], links: [], over: { resources: [res('RX', 1), res('RW', 1), res('RY', 1)], assigns: [asg('Y', 'RY'), ...asgs] } });
const TEAMS = { X: { volume: 40, teams: [{ id: 'T1', lag: 0, members: [{ res: 'RX', units: 1 }, { res: 'RW', units: 1 }] }, { id: 'T2', lag: 480, members: [{ res: 'RY', units: 1 }] }] } };
t('teams: start lag of the second team, shared volume, team priority under a cap', () => {
  const flat = level(TM([asg('X', 'RX'), asg('X', 'RW'), asg('X', 'RY')]), {});
  eq(sf(flat, 'X'), '2024-01-02 08:00 > 2024-01-03 17:00', 'flat: X waits for RY on Monday');
  const on = level(TM([]), { teams: TEAMS });
  eq(sf(on, 'X'), '2024-01-01 08:00 > 2024-01-02 17:00', 'teams: T2 starts Tuesday, RY is free');
  eq(sf(on, 'Y'), '2024-01-01 08:00 > 2024-01-01 17:00', 'Y unchanged');
  const ix = on.net.tasks.findIndex(x => x.code === 'X');
  eq(JSON.stringify(on.r.assigned[ix].map(x => x.res)) + ' ' + on.r.delay[ix].kind, '["RX","RW","RY"] logic', 'the members of both teams are booked and nothing delays X (T2 starts after Y)');
  eq(JSON.stringify(on.r.teams[ix].map(x => [x.id, x.share])), '[["T1",26.666666666666668],["T2",13.333333333333334]]', 'volume 40 shared 2 : 1 by member units (the F51 rule)');
  const none = level(TM([asg('X', 'RX')]), { teams: {} });
  eq(JSON.stringify([none.r.S, none.r.F]), JSON.stringify([level(TM([asg('X', 'RX')]), {}).r.S, level(TM([asg('X', 'RX')]), {}).r.F]), 'empty teams = option absent');
  const cap = level(TM([]), { teams: { X: { ...TEAMS.X, maxTeams: 1, teams: [{ ...TEAMS.X.teams[0], priority: 1 }, { ...TEAMS.X.teams[1], priority: 5 }] } } });
  eq(JSON.stringify(cap.r.assigned[ix].map(a => a.res)), '["RY"]', 'maxTeams 1 keeps the higher priority team (T2)');
  const late = level(TM([]), { teams: { X: { teams: [{ id: 'L', lag: 960, members: [{ res: 'RY', units: 1 }] }, { id: 'T1', lag: 0, members: [{ res: 'RX', units: 1 }] }] } } });
  eq(sf(late, 'X'), '2024-01-01 08:00 > 2024-01-02 17:00', 'a team whose lag reaches the finish books nothing');
});

// ---------------------------------------------------------------- 6h. interruptions against a resource outage (SCH-011, F57 + F69)
// The splitting itself is F69 (placeSplit, tested against a blocking activity in test-ws-c02); here the shortage is an availability period (F57), not another activity.
// Hand calculation (CAL 8 h a day, Mon-Fri; Monday 2024-01-01; RX Number 1 with an outage Wed 3 Jan 00:00 - Thu 4 Jan 00:00; X = 32 h = 4 days on RX):
//  Interruptible (Split = Yes, interruptions allowed): Mon + Tue (2 days), pause Wednesday, Thu + Fri (2 days): 2 + 2, finish Fri 5 Jan 17:00; the pause names no activity.
//  Not interruptible (Split = No): needs 4 working days in one run: Mon-Tue would run into Wednesday, so it jumps to the end of the outage: Thu, Fri, Mon 8, Tue 9, finish Tue 9 Jan 17:00.
const OUT = (split) => { const spj = build({ acts: [act('X', 32, split ? { Split: 'Yes' } : {})], over: { ...RX(), assigns: [asg('X', 'RX')] } }); const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj); avail(model, 'RX', [{ s: D(2024, 1, 3), f: D(2024, 1, 4), cap: 0 }]); return { net, model }; };
t('interruptions: a 4-day interruptible task splits 2 + 2 around a 1-day resource outage, a non-interruptible one jumps', () => {
  const a = OUT(true), on = RSC.solveSpiderRsc(a.net, a.model, { interruptions: { mode: 'allow' } });
  eq(iso(on.S[0]) + ' > ' + iso(on.F[0]), '2024-01-01 08:00 > 2024-01-05 17:00', 'interruptible: Mon 08:00 - Fri 17:00');
  eq(on.pieces[0].map(([x, y]) => iso(x).slice(5, 10) + '-' + iso(y).slice(5, 10)).filter((v, k, arr) => arr.indexOf(v) === k).join(' '), '01-01-01-01 01-02-01-02 01-04-01-04 01-05-01-05', 'worked on Mon, Tue, Thu, Fri (2 + 2)');
  eq(JSON.stringify(on.interruptions[0].map(p => [iso(p.from), iso(p.to), p.by])), '[["2024-01-02 17:00","2024-01-04 08:00",[]]]', 'one pause Tue 17:00 - Thu 08:00, no activity named');
  const b = OUT(false), off = RSC.solveSpiderRsc(b.net, b.model, { interruptions: { mode: 'allow' } });
  eq(iso(off.S[0]) + ' > ' + iso(off.F[0]), '2024-01-04 08:00 > 2024-01-09 17:00', 'not interruptible: jumps past the outage, Thu - Tue');
  const c = OUT(true), disabled = RSC.solveSpiderRsc(c.net, c.model, {});
  eq(iso(disabled.S[0]) + ' > ' + iso(disabled.F[0]), '2024-01-04 08:00 > 2024-01-09 17:00', 'interruptions off (default): the Split activity also jumps');
});

// ---------------------------------------------------------------- 6i. funding / material limits inside the leveller (RCS-015): opts.limits
// ASSUMPTIONS (no Spider specification exists for this; PRD gap RCS-015 only says money is a constraint trading activities against each other; the outer SNET loop of
// workspace/logic/constrain.js stays the default and is not touched):
//  - opts.limits = [{ id, use: { activityCode: amount }, cumulative?, periods: [{ from, to, cap }] }] ([from, to) in instants of the net). One primitive for money and stock.
//  - an activity's whole amount is drawn at its START (not spread over its duration); zero-duration, interruptible (Split) and Complete activities draw nothing.
//  - cumulative false (funding per period): the amounts of the activities STARTING in a period plus the new one may not pass its cap.
//    cumulative true (stock / released funds): the amounts of all activities starting before period.to plus the new one may not pass the cap of that period (stock
//    delivered up to period.to), for every period that ends after the candidate start.
//  - a start that breaks a limit jumps to the end of the (first) violated period, like firstConflict jumps to the blocker's finish; outside every period the limit is
//    inactive (money after the last period is unrestricted: the caller bounds the horizon). The delay reason has kind 'limit' and names the limit id; no generated
//    resource dependency. The option is serial like the rest: activities are placed in priority order, so a later one may fill a period an earlier one left room in.
//  - absent option = the original leveller, byte for byte.
// Hand calculation (CAL 8 h a day Mon-Fri; Mon 2024-01-01 = M1, Mon 2024-01-08 = M2, M3 = 2024-01-15; A, B, C 8 h each, no resource, no logic, equal keys -> order A, B, C):
//  costs A 60, B 50, C 30. Funding per week, cap 100 in each of [M1, M2) and [M2, M3).
//  OFF: A, B, C all Mon 1 Jan 08:00 - 17:00.
//  ON : A Mon 1 Jan (60). B: 60 + 50 = 110 > 100, jumps to M2: Mon 8 Jan 08:00 - 17:00 (50 in week 2). C: 60 + 30 = 90 <= 100, takes the room left in week 1: Mon 1 Jan.
//  Cumulative stock deliveries (cap 100 by M2, 150 by M3): A Mon 1 Jan (60 <= 100, 60 <= 150); B: 110 > 100, jumps to M2: 110 <= 150 -> Mon 8 Jan; C: week 1 total 90 <= 100 and
//  total through week 2 60 + 50 + 30 = 140 <= 150 -> Mon 1 Jan. A fourth activity D (50, order D last) would break the 150 of week 2 (190) and week 1: its start jumps to M3 (past the
//  last period: unrestricted) -> Mon 15 Jan.
const FD = (extra = []) => build({ acts: [act('A', 8), act('B', 8), act('C', 8), ...extra], links: [] });
const M1 = Date.UTC(2024, 0, 1), M2 = Date.UTC(2024, 0, 8), M3 = Date.UTC(2024, 0, 15);
const FUND = { id: 'funding', use: { A: 60, B: 50, C: 30 }, periods: [{ from: M1, to: M2, cap: 100 }, { from: M2, to: M3, cap: 100 }] };
t('funding limit: an activity that breaks the period cap moves to the next period; a smaller one fills the room left (OFF unchanged)', () => {
  const off = level(FD(), {});
  eq(JSON.stringify(['A', 'B', 'C'].map(c => sf(off, c))), JSON.stringify(Array(3).fill('2024-01-01 08:00 > 2024-01-01 17:00')), 'OFF: all three Monday');
  const none = level(FD(), { limits: [] });
  eq(JSON.stringify([off.r.S, off.r.F, off.r.delay]), JSON.stringify([none.r.S, none.r.F, none.r.delay]), 'empty limits = option absent');
  const on = level(FD(), { limits: [FUND] });
  eq(JSON.stringify(['A', 'B', 'C'].map(c => sf(on, c))), JSON.stringify(['2024-01-01 08:00 > 2024-01-01 17:00', '2024-01-08 08:00 > 2024-01-08 17:00', '2024-01-01 08:00 > 2024-01-01 17:00']), 'ON: A Mon 1, B Mon 8, C Mon 1');
  const d = on.get('B').d;
  eq(d.kind + '|' + d.resource, 'limit|funding', 'B delay reason names the funding limit');
  eq(on.r.links.length, 0, 'no generated resource dependency');
  const again = level(FD(), { limits: [FUND] });
  eq(JSON.stringify([on.r.S, on.r.F]), JSON.stringify([again.r.S, again.r.F]), 'deterministic');
  const big = level(FD(), { limits: [{ ...FUND, periods: [{ from: M1, to: M2, cap: 1000 }] }] });
  eq(JSON.stringify([off.r.S, off.r.F]), JSON.stringify([big.r.S, big.r.F]), 'a cap nobody reaches changes nothing');
});
t('material stock: cumulative deliveries delay the activity whose draw exceeds the stock delivered so far', () => {
  const STOCK = { id: 'cement', cumulative: true, use: { A: 60, B: 50, C: 30, D: 50 }, periods: [{ from: M1, to: M2, cap: 100 }, { from: M2, to: M3, cap: 150 }] };
  const on = level(FD(), { limits: [STOCK] });
  eq(JSON.stringify(['A', 'B', 'C'].map(c => sf(on, c))), JSON.stringify(['2024-01-01 08:00 > 2024-01-01 17:00', '2024-01-08 08:00 > 2024-01-08 17:00', '2024-01-01 08:00 > 2024-01-01 17:00']), 'A Mon 1, B Mon 8, C Mon 1');
  const withD = level(FD([act('D', 8)]), { limits: [STOCK] });
  eq(sf(withD, 'D'), '2024-01-15 08:00 > 2024-01-15 17:00', 'D (190 > 150) jumps past the last delivery period');
  eq(withD.get('D').d.resource, 'cement', 'D delay names the stock');
});
t('two limits at once: the later of the two jumps wins', () => {
  const MAT = { id: 'cement', use: { C: 30 }, periods: [{ from: M1, to: M2, cap: 10 }, { from: M2, to: M3, cap: 100 }] };
  const on = level(FD(), { limits: [FUND, MAT] });
  eq(sf(on, 'C'), '2024-01-08 08:00 > 2024-01-08 17:00', 'C fits the funding of week 1 but the stock of week 1 is only 10: week 2 (50 + 30 <= 100)');
});

// ---------------------------------------------------------------- 6b. backward levelling (Spider DIRFORW N, probe RSC33 rsc_adv_bwd)
t('backward levelling: the late dates anchored at the target, the first in the list takes the latest slot, the other goes before it', () => {
  // Mirror of probe RSC33 (A 3 d, B 2 d, D 1 d; A and B share RX; A -> D, B -> D; data date Mon 2024-01-01, target finish Fri 2024-01-12 17:00; AlapStart ascending).
  // Hand calculation: D 12 Jan. A (late start Tue 9 Jan, first in the list) takes the latest slot Tue 9 - Thu 11. B shares RX: it goes before A, Fri 5 - Mon 8 Jan.
  // The resource link is B -> A, the delay reason sits on A (resource RX, 4 days = A.start - B.start), D waits for A (logic). EarlyStart = the backward CPM (A and B Tue 9 Jan).
  // Every start is its resource-feasible late start: float 0. DRAG = working days from the data date to the project start without the activity: A 7 d (start Wed 10 Jan), B 6 d, D 5 d.
  const spj = build({ acts: [act('A', 24), act('B', 16), act('D', 8)], links: [link('A', 'D'), link('B', 'D')], over: { ...RX(), assigns: [asg('A', 'RX'), asg('B', 'RX')] } });
  const o = { backward: true, targetFinish: Date.UTC(2024, 0, 12, 17), field: 'alapStart' };
  const { get, r, ix, net, model } = level(spj, o);
  eq(get('A').S + ' > ' + get('A').F, '2024-01-09 08:00 > 2024-01-11 17:00', 'A Tue 9 - Thu 11 Jan');
  eq(get('B').S + ' > ' + get('B').F, '2024-01-05 08:00 > 2024-01-08 17:00', 'B Fri 5 - Mon 8 Jan, before A');
  eq(get('D').S + ' > ' + get('D').F, '2024-01-12 08:00 > 2024-01-12 17:00', 'D Fri 12 Jan, ends at the target');
  eq(JSON.stringify(r.links.map(l => [l.pred, l.succ, l.resource])), '[["B","A","RX"]]', 'generated resource dependency B -> A');
  ok(get('A').d.kind === 'resource' && get('A').d.resource === 'RX' && get('A').d.delayMs / 86400000 === 4, 'A: resource RX, 4 days');
  ok(get('B').d.kind !== 'resource', 'B has no resource reason');
  ok(get('D').d.kind === 'logic' && get('D').d.driver.pred === 'A', 'D: logic, driver A');
  eq(['A', 'B', 'D'].map(c => iso(r.LS[ix[c]]) === get(c).S && r.TF[ix[c]] === 0).join(), 'true,true,true', 'late start = start, float 0');
  eq(iso(r.cpm.ES[ix.A]) + ' ' + iso(r.cpm.ES[ix.B]), '2024-01-09 08:00 2024-01-09 08:00', 'EarlyStart from the backward CPM');
  const d = RSC.rscDrag(net, model, o);
  eq(d.hours[ix.A] + ' ' + d.hours[ix.B] + ' ' + d.hours[ix.D], '56 48 40', 'RSC drag: working hours from the data date to the project start without the activity');
  eq(level(spj, { field: 'alapStart' }).get('A').S, '2024-01-01 08:00', 'no backward option: forward levelling as before');
  ok(RSC.solveSpiderRsc(net, model, { backward: true }).ok === false, 'backward without a target finish is refused');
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
      // The '-N' exports (Thesis_BRIDGE_RSC_advance-6, 1km-road_RSC_advance-2) are TRIMMED files (7 tables: no calendars, no assigns, no delay reasons, no
      // obsCont.DurPlan), so on their own they level on an assumed Mon-Fri 08-16 calendar and the dates cannot match. Measured 2026-10-05: their Start / Fin
      // strings are IDENTICAL to the RSC Advance export of the same project (17/17, 36/36), i.e. the same schedule state printed without the calendar tables; the
      // '224 h' / '1429 h' spans are those same dates counted on the assumed calendar. The owner's question to Spider (what state the files are) stays open; the
      // check therefore compares the file's dates with the full export's dates and its makespan on the real project calendar, not the kernel on an assumed one.
      const trimmed = !spj.calendars || !spj.assigns;
      if (!trimmed) ok(best.s === N && best.f === N, `${key}: some priority field reproduces every start and finish within 0.5 h (${best.s}/${best.f} of ${N})`);
      else {
        const code = String((spj.project || {}).Code || ''), full = rows.find(r => !(!r.spj.calendars || !r.spj.assigns) && String((r.spj.project || {}).Code || '') === code);
        const pc = net.cals[net.options.projCal], U = 3600000 / net.unit, xs = real.map(i => net.tasks[i].spider);
        const fileH = (pc.idx(Math.max(...xs.map(q => q.EF))) - pc.idx(Math.min(...xs.map(q => q.ES)))) / U;
        if (full) {
          const fa = new Map((full.spj.activities || []).map(a => [String(a.Code), a]));
          let same = 0, n2 = 0; for (const a of spj.activities || []) { const b = fa.get(String(a.Code)); if (!b) continue; n2++; if (a.Start === b.Start && a.Fin === b.Fin) same++; }
          const fpc = full.net.cals[full.net.options.projCal], fU = 3600000 / full.net.unit, fx = full.net.tasks.filter(q => q.spider && q.type !== 'hammock');
          const realH = (fpc.idx(Math.max(...fx.map(q => q.spider.EF))) - fpc.idx(Math.min(...fx.map(q => q.spider.ES)))) / fU;
          console.log(`      TRIMMED export (no calendars / assigns / delay reasons; state unconfirmed by Spider): Start / Fin identical to ${full.key} on ${same}/${n2} activities; span ${fileH.toFixed(2)} h on the assumed calendar = ${realH.toFixed(2)} h on the project calendar; kernel on the assumed calendar ${best.s}/${best.f} of ${N} (informative)`);
          ok(same === n2, `${key}: trimmed export carries the same Start / Fin as the RSC Advance export ${full.key} (${same}/${n2}); its span is ${realH.toFixed(2)} h on the real calendar, not ${fileH.toFixed(2)} h`);
        } else ok(Number.isFinite(fileH), `${key}: trimmed export of unconfirmed state, no full export of project '${code}' in the map to compare with; span ${fileH.toFixed(2)} h on the assumed calendar (start / finish ${best.s}/${best.f} of ${N} is informative, not a gate)`);
      }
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
  // Optimization Plus: Spider's Advance / Optimization Plus project durations (working hours of the project calendar) against Solvarium's optimiser pass
  // (spiderOptimize: the AIRL ordering search on top of the exact Spider dispatch, fixed seed and evaluation count, feasibility verified; NOT Spider's search).
  // Pairs (Advance export / Optimization Plus export of the same data): a / i = 1 km road (332.92 -> 317.14 h), g / j = road with resource dependencies,
  // c / m = Project 1 easy (200 -> 200), d / l = FinMat (1910 -> 1910), e / k = Thesis bridge: NOT the same data (the Optimization Plus export has Prep
  // capacity 8, not 4, and a Prior), reported only. The trimmed '-2' / '-6' files (h, f) carry the Advance dates (see the fixture gate above) and are not pairs.
  console.log('Optimization Plus (Solvarium optimiser pass on the Spider dispatch, NOT Spider search)');
  const spiderSpan = (r) => { const c = r.net.cals[r.net.options.projCal], U = 3600000 / r.net.unit, x = r.net.tasks.filter(q => q.spider && q.type !== 'hammock'); return (c.idx(Math.max(...x.map(q => q.spider.EF))) - c.idx(Math.min(...x.map(q => q.spider.ES)))) / U; };
  const optRows = [];
  for (const [a, b] of [['a', 'i'], ['g', 'j'], ['c', 'm'], ['d', 'l'], ['e', 'k']]) {
    const A = by['spider-rsc-' + a], O = b ? by['spider-rsc-' + b] : null; if (!A) continue;
    t(`spider-rsc-${a}${b ? ' / ' + b : ''}: Advance, the optimiser pass${b ? ' and the Optimization Plus file' : ''}`, () => {
      const U = 3600000 / A.net.unit, bo = RSC.bestOfDispatchVariants(A.net, A.model), op = spiderOptimize(A.net, A.model, {});
      const sa = spiderSpan(A), so = O ? spiderSpan(O) : null, oTrim = O ? (!O.spj.calendars || !O.spj.assigns) : false, notComparable = a === 'e';
      ok(op.ok, `spider-rsc-${a}: the optimiser pass returns a schedule (${op.ok ? op.evaluated + ' evaluations' : op.error})`);
      if (!op.ok) return;
      const vf = verifySpiderSchedule(A.net, A.model, op.res);
      ok(vf.ok, `spider-rsc-${a}: the optimised schedule passes the feasibility check (calendars, precedence with lags, floors, capacity per shift, pool members)${vf.ok ? '' : ': ' + vf.problems.slice(0, 2).join(' | ')}`);
      ok(op.workingH <= bo.best.workingUnits / U + 0.01, `spider-rsc-${a}: the pass is never longer than the best dispatch variant (${op.workingH.toFixed(2)} h <= ${(bo.best.workingUnits / U).toFixed(2)} h ${bo.best.name})`);
      ok(op.workingH <= sa + 0.01, `spider-rsc-${a}: the pass is never longer than Spider Advance (${op.workingH.toFixed(2)} h <= ${sa.toFixed(2)} h)`);
      const again = spiderOptimize(A.net, A.model, {});
      ok(again.workingH === op.workingH && JSON.stringify(again.order) === JSON.stringify(op.order), `spider-rsc-${a}: deterministic (seed ${op.seed}, ${op.iters} evaluations)`);
      console.log(`      Spider Advance ${sa.toFixed(2)} h | best dispatch variant ${(bo.best.workingUnits / U).toFixed(2)} h (${bo.best.name}) | optimiser pass ${op.workingH.toFixed(2)} h (seeded from ${op.base}, improved ${op.improved})${O ? ` | Spider Optimization Plus ${so.toFixed(2)} h${oTrim ? ' (trimmed export, state unconfirmed, own assumed calendar)' : ''}${notComparable ? ' (other capacity and Prior: not comparable)' : ''}` : ''}`);
      if (O) {
        const reached = op.workingH <= so + 0.1;
        if (!oTrim) { const op2 = spiderOptimize(O.net, O.model, {}); ok(op2.ok && op2.workingH <= so + 0.1, `spider-rsc-${b}: on the Optimization Plus data itself the pass reaches the file (${op2.ok ? op2.workingH.toFixed(2) : op2.error} h vs ${so.toFixed(2)} h)`); }
        if (oTrim || notComparable) console.log(`      ${reached ? 'reaches' : 'does NOT reach'} ${so.toFixed(2)} h: ${op.workingH.toFixed(2)} h; reported, not a gate (${oTrim ? 'trimmed file of unconfirmed state' : 'different capacity and Prior in the Optimization Plus export'}; no constraint is relaxed to close a gap)`);
        else ok(reached, `spider-rsc-${a}: the pass reaches Spider Optimization Plus duration (${op.workingH.toFixed(2)} h vs ${so.toFixed(2)} h)`);
      }
      optRows.push({ key: a, name: 'run ' + a, n: A.N, advanceH: +sa.toFixed(2), bestVariantH: +(bo.best.workingUnits / U).toFixed(2), bestVariant: bo.best.name, optimiserH: +op.workingH.toFixed(2), evaluated: op.evaluated, seed: op.seed, feasible: vf.ok, optPlusFileH: so == null ? null : +so.toFixed(2), optPlusFile: O ? O.key : null, optPlusTrimmed: oTrim, comparable: !oTrim && !notComparable, reached: so == null ? null : op.workingH <= so + 0.1 });
    });
  }
  // the parity record the benchmark page renders (app/bench/spider-parity.json): written only when the real exports ran (the run key as its name: an export's project name is client data)
  if (rows.length) {
    const file = new URL('../bench/spider-parity.json', import.meta.url);
    let prev = {}; try { if (existsSync(file)) prev = JSON.parse(readFileSync(file, 'utf8')); } catch { prev = {}; }
    const parity = {
      ...(prev.cpm ? { cpm: prev.cpm } : {}),
      date: new Date().toISOString().slice(0, 10), tolH: 0.5,
      rsc: rows.map(r => ({ key: r.key, n: r.N, starts: r.best.s, finishes: r.best.f, field: r.best.field + (r.best.direction === 'desc' ? '-' : ''), trimmed: !r.spj.calendars || !r.spj.assigns, before: r.before })),
      optimiser: optRows,
    };
    try { writeFileSync(file, JSON.stringify(parity, null, 1) + '\n'); console.log('  wrote bench/spider-parity.json'); } catch (e) { console.log('  (bench/spider-parity.json not written: ' + e.message + ')'); }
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
