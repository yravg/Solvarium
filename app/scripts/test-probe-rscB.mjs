// Regression suite of the probe-rscB group (RSC23..RSC44 probes of the Spider-Probes-Pack): tiny hand-built Spider-shaped cases, no pack needed.
//  * Prior propagation is the default (RSC30): a predecessor inherits the Prior of its successors; the own Prior is the next tie key.
//  * RSC drag re-levels with the options of the run on screen (priorityModel, minimizeParallel), not the field and direction alone.
//  * a sprj assignment without a Load tag is load 0 (Spider omits blank fields): it books nothing (RSC40 / RSC41).
// Calendar CAL: Mon-Fri 08:00-12:00 + 13:00-17:00, 2024-01-01 is a Monday.
//
// Usage: npm run test:probe-rscB
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import { runSpiderLevel, runSpiderRscDrag } from '../src/analysis/parity/spiderLevel.js';
import { dragOptionsOf } from '../src/analysis/parity/spiderDragPool.js';
import { rcsLevelExtras } from '../src/workspace/logic/calcOptions.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); } };

const p2 = (n) => String(n).padStart(2, '0');
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const BASE = () => ({
  weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  days: [2, 3, 4, 5, 6].flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: 'W5', DayNumber: String(n), Start: s, Fin: f }))),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  excepts: [], calendarsExcepts: [], resources: [], assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h), ...x });
const link = (pred, succ) => ({ PredCode: pred, SuccCode: succ, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes' });
const asg = (op, rc, load = 100, number = 1) => ({ OperCode: op, ResCode: rc, Number: String(number), ...(load == null ? {} : { Load: String(load) }) });
const build = ({ acts, links = [], assigns, cap = 1 }) => ({
  ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: '01/01/24  08:00:00' }],
  activities: acts, links, resources: [{ Code: 'RX', Name: 'RX', Number: String(cap), Calen: 'CAL' }], assigns,
});
const level = (spj, o = {}) => {
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), r = RSC.solveSpiderRsc(net, model, o);
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  return { r, at: (c) => iso(r.S[ix[c]]) + ' > ' + iso(r.F[ix[c]]), late: (c) => iso(r.LS[ix[c]]) + ' > ' + iso(r.LF[ix[c]]) + ' tf ' + r.TF[ix[c]] };
};

// ---- 1. RSC30: Prior reaches predecessors. A -> B (Prior 9); D (Prior 5) shares RX with A; A has Prior 1.
const PRI = () => build({ acts: [act('A', 8, { Prior: '1' }), act('B', 8, { Prior: '9' }), act('D', 8, { Prior: '5' })], links: [link('A', 'B')], assigns: [asg('A', 'RX'), asg('D', 'RX')] });
t('RSC30: a predecessor inherits the Prior of its successor by default', () => {
  const d = level(PRI());
  eq(d.at('A'), '2024-01-01 08:00 > 2024-01-01 17:00', 'A (inherits 9) levels before D (5)');
  eq(d.at('D'), '2024-01-02 08:00 > 2024-01-02 17:00', 'D waits');
  const off = level(PRI(), { priorityModel: { effective: false } });
  eq(off.at('D'), '2024-01-01 08:00 > 2024-01-01 17:00', 'effective:false = own Prior only, D (5) first');
});
t('RSC30: equal effective Prior breaks by the own Prior (A -> B 9 and C 9: the one with its own 9 first)', () => {
  const spj = build({ acts: [act('A', 8, { Prior: '1' }), act('B', 8, { Prior: '9' }), act('C', 8, { Prior: '9' })], links: [link('A', 'B')], assigns: [asg('A', 'RX'), asg('C', 'RX')] });
  const d = level(spj);
  eq(d.at('C'), '2024-01-01 08:00 > 2024-01-01 17:00', 'C (own 9) before A (effective 9, own 1)');
});

// PRIOROPER: ignorePrior beats first, and the drag re-levels with both (P (4 h) > D (8 h, Prior 9) and A (8 h) on RX: Start field puts A first, first puts D first)
t('RSC drag carries ignorePrior and first; ignorePrior beats first', () => {
  const mk = (o) => runSpiderLevel({ spiderSource: build({ acts: [act('A', 8), act('P', 4), act('D', 8, { Prior: '9' })], links: [link('P', 'D')], assigns: [asg('A', 'RX'), asg('D', 'RX')] }) }, { unit: 60000, field: 'start', ...o });
  const first = (r) => r.res.S[r.net.tasks.findIndex(x => x.code === 'D')] < r.res.S[r.net.tasks.findIndex(x => x.code === 'A')];
  const f = mk({ priorityModel: { first: true } }), both = mk({ priorityModel: { first: true }, ignorePrior: true });
  ok(first(f) && !first(both), 'first puts D before A; ignorePrior wins over first');
  const o = dragOptionsOf(both);
  eq(JSON.stringify([o.ignorePrior, o.priorityModel && o.priorityModel.first]), '[true,true]', 'dragOptionsOf carries ignorePrior and first');
  eq(runSpiderRscDrag(both).get('A').h, runSpiderRscDrag(mk({ ignorePrior: true })).get('A').h, 'the drag of first + ignorePrior equals the drag of ignorePrior alone');
});

// ---- 2. drag keeps the options of the run. P (4 h) -> D (8 h); A (8 h); RX shared by A and D. Default: A first; phase {D: 3}: D first.
const PH = () => ({ spiderSource: build({ acts: [act('A', 8), act('P', 4), act('D', 8)], links: [link('P', 'D')], assigns: [asg('A', 'RX'), asg('D', 'RX')] }) });
t('RSC drag re-levels with the priority model of the run', () => {
  const plain = runSpiderLevel(PH(), { unit: 60000 }), phase = runSpiderLevel(PH(), { unit: 60000, priorityModel: { phase: { D: 3 } } });
  ok(plain.ok && phase.ok, 'both runs levelled');
  ok(phase.res.S[phase.net.tasks.findIndex(x => x.code === 'D')] < phase.res.S[phase.net.tasks.findIndex(x => x.code === 'A')], 'phase {D: 3}: D is placed before A');
  eq(JSON.stringify(dragOptionsOf(phase).priorityModel), JSON.stringify({ phase: { D: 3 } }), 'dragOptionsOf carries the priority model');
  const dp = runSpiderRscDrag(plain).get('A').h, dh = runSpiderRscDrag(phase).get('A').h;
  eq(dp, 4, 'plain: removing A lets D start Mon 13:00 -> ends Tue 12:00 (4 worked hours before Tue 17:00)');
  eq(dh, 8, 'phase: A is last (Tue 13:00 -> Wed 12:00); removing it ends the project Tue 12:00 (8 h earlier)');
});

// ---- 3. RSC40 / RSC41: no Load tag = load 0 = no demand
t('an assignment with Load 0 books nothing; a missing Load in a sprj is Load 0', () => {
  const two = (load) => build({ acts: [act('A', 8), act('B', 8)], assigns: [asg('A', 'RX'), asg('B', 'RX', load)] });
  eq(level(two(100)).at('B'), '2024-01-02 08:00 > 2024-01-02 17:00', 'Load 100: B waits for A (capacity 1)');
  eq(level(two(0)).at('B'), '2024-01-01 08:00 > 2024-01-01 17:00', 'Load 0: B runs beside A');
});

// ---- 4. RSC35 / RSC36: the late dates also respect the resource order. ASSUMED reading (the exports show it, the pack gives no rule): an activity placed before one it
// cannot share a resource with (units together above the capacity) must finish before that one starts, even when no generated dependency says so.
t('RSC35: C (1 unit) beside B on R=2 must end before A (2 units) starts', () => {
  // R=2. A (16 h) needs 2, B (24 h) 1, C (8 h) 1; all three feed D (8 h). Field alapStart: B Mon-Wed, C Mon, A Thu-Fri (waits for B), D Mon 8 Jan.
  const spj = build({ cap: 2, acts: [act('A', 16), act('B', 24), act('C', 8), act('D', 8)], links: [link('A', 'D'), link('B', 'D'), link('C', 'D')], assigns: [asg('A', 'RX', 100, 2), asg('B', 'RX'), asg('C', 'RX')] });
  const d = level(spj, { field: 'alapStart' });
  eq(d.at('A'), '2024-01-04 08:00 > 2024-01-05 17:00', 'A Thu 4 - Fri 5');
  eq(d.late('C'), '2024-01-03 08:00 > 2024-01-03 17:00 tf 16', 'C late finish Wed 3 17:00 (A starts Thu 4 08:00): 16 h float, not 32');
  eq(d.late('B'), '2024-01-01 08:00 > 2024-01-03 17:00 tf 0', 'B (generated dependency B -> A) float 0');
  // the resource-feasible late dates (default, spiderRsc.js lateFeasible) give this on their own; the opt-in order links give the same
  eq(level(spj, { field: 'alapStart', resourceOrder: true }).late('C'), d.late('C'), 'resourceOrder: true: same late dates');
});
t('RSC36: B (1 h of R=1) placed before C must end before C starts', () => {
  // R=1. A (16 h) -> X (24 h, no R) -> C (16 h) -> D (8 h); B (8 h) -> D. A, C, B use R. B waits for A (Wed 3), C Mon 8 - Tue 9, D Wed 10.
  const spj = build({ acts: [act('A', 16), act('X', 24), act('C', 16), act('B', 8), act('D', 8)], links: [link('A', 'X'), link('X', 'C'), link('C', 'D'), link('B', 'D')], assigns: [asg('A', 'RX'), asg('C', 'RX'), asg('B', 'RX')] });
  const d = level(spj, { field: 'alapStart' });
  eq(d.at('B'), '2024-01-03 08:00 > 2024-01-03 17:00', 'B Wed 3 (delayed by A)');
  eq(d.late('B'), '2024-01-05 08:00 > 2024-01-05 17:00 tf 16', 'B late Fri 5 (C starts Mon 8): 16 h float, not 32');
  const o = level(spj, { field: 'alapStart', resourceOrder: true });
  eq(o.late('B'), d.late('B'), 'resourceOrder: true: same late dates');
  ok(o.r.orderLinks.some(l => l.from === 3 && l.to === 2), 'opt-in: order link B -> C is reported in result.orderLinks (not a generated dependency)');
  ok(!o.r.links.some(l => l.pred === 'B' && l.succ === 'C'), 'and it is not listed among the generated resource dependencies');
});

// ---- 5. RSC42: a partial Load packs into whole units (a unit is one person)
t('RSC42: three 60 % assignments on 2 units run two at a time (1.8 <= 2 would run all three)', () => {
  const spj = build({ cap: 2, acts: [act('A', 16), act('B', 16), act('C', 16)], assigns: ['A', 'B', 'C'].map(c => asg(c, 'RX', 60)) });
  const d = level(spj);
  eq(d.at('A') + ' | ' + d.at('B'), '2024-01-01 08:00 > 2024-01-02 17:00 | 2024-01-01 08:00 > 2024-01-02 17:00', 'A and B together Mon-Tue');
  eq(d.at('C'), '2024-01-03 08:00 > 2024-01-04 17:00', 'C waits for the first finisher');
});
t('RSC42: two 50 % assignments share one unit, two 60 % do not', () => {
  const two = (load) => level(build({ acts: [act('A', 8), act('B', 8)], assigns: [asg('A', 'RX', load), asg('B', 'RX', load)] }));
  eq(two(50).at('B'), '2024-01-01 08:00 > 2024-01-01 17:00', '50 + 50 = 100 %: B runs beside A');
  eq(two(60).at('B'), '2024-01-02 08:00 > 2024-01-02 17:00', '60 + 60 > 100 %: B waits');
});

// ---- 6. RSC32: the priority field DurPlan (planned duration): ascending = shortest first, descending = longest first
t('RSC32: priority field durPlan', () => {
  const spj = build({ acts: [act('A', 24), act('B', 16)], assigns: [asg('A', 'RX'), asg('B', 'RX')] });
  eq(level(spj, { field: 'durPlan' }).at('B'), '2024-01-01 08:00 > 2024-01-02 17:00', 'asc: B (2 d) first');
  eq(level(spj, { field: 'durPlan', direction: 'desc' }).at('A'), '2024-01-01 08:00 > 2024-01-03 17:00', 'desc: A (3 d) first');
});

// ---- 7. the F18 window keeps an off position: the engine default is Prior propagation ON, so an unchecked box must say effective:false
t('F18 effective priority box: unchecked = own Prior only (explicit effective:false), checked = propagate', () => {
  eq(JSON.stringify(rcsLevelExtras({ effectivePriority: false }).priorityModel), '{"effective":false}', 'unchecked');
  eq(JSON.stringify(rcsLevelExtras({ effectivePriority: true }).priorityModel), '{"effective":true}', 'checked');
  const spj = build({ acts: [act('A', 8, { Prior: '1' }), act('B', 8, { Prior: '9' }), act('D', 8, { Prior: '5' })], links: [link('A', 'B')], assigns: [asg('A', 'RX'), asg('D', 'RX')] });
  eq(level(spj, { priorityModel: rcsLevelExtras({ effectivePriority: false }).priorityModel }).at('D'), '2024-01-01 08:00 > 2024-01-01 17:00', 'off: D (5) beats A (1)');
  eq(level(spj, { priorityModel: rcsLevelExtras({ effectivePriority: true }).priorityModel }).at('A'), '2024-01-01 08:00 > 2024-01-01 17:00', 'on: A inherits 9 from B');
});

// ---- 8. late dates behind a resource order: the resource-feasible late slot decides, no generated link (1km_road.002 rsc_adv_alapstart); a 3-unit X still may not overlap Y1 / Y2
t('late dates behind a resource order: 1-unit chain and a 3-unit resource', () => {
  const chain = level(build({ acts: [act('A', 8), act('B', 8), act('C', 8)], assigns: ['A', 'B', 'C'].map(c => asg(c, 'RX')) }));
  eq(chain.late('A') + ' | ' + chain.late('C'), '2024-01-01 08:00 > 2024-01-01 17:00 tf 0 | 2024-01-03 08:00 > 2024-01-03 17:00 tf 0', 'A..C one per day, no float');
  const spj = build({ cap: 3, acts: [act('X', 8, { Prior: '9' }), act('Y1', 8), act('Y2', 8), act('Z', 16)], links: [link('Y2', 'Z')], assigns: [asg('X', 'RX', 100, 3), asg('Y1', 'RX'), asg('Y2', 'RX')] });
  const d = level(spj);
  eq(d.at('X') + ' | ' + d.at('Y1') + ' | ' + d.at('Y2'), '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-02 08:00 > 2024-01-02 17:00 | 2024-01-02 08:00 > 2024-01-02 17:00', 'X alone on Mon, Y1 and Y2 together Tue');
  eq(d.late('X') + ' | ' + d.late('Y2'), '2024-01-03 08:00 > 2024-01-03 17:00 tf 16 | 2024-01-02 08:00 > 2024-01-02 17:00 tf 0', 'Y2 is critical (Z behind it); X (3 units) needs no link to it: the resource-feasible late slot is Wed, beside nothing (ASSUMED, 1km_road.002 rsc_adv_alapstart: Spider has no resource link)');
});

// ---- 9. 1km_road.002 rsc_adv_alapstart (opts.parallel = the MINPARALL Y runs; ASSUMED, one sample each, the default list is untouched)
t('parallel: of several resources that block together the first in the demand order is the delay reason (rds: wrk, not bl1); the default names the scarcest', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8)], assigns: [asg('A', 'RY', 100, 5), asg('A', 'RX'), asg('B', 'RY', 100, 5), asg('B', 'RX')] });
  spj.resources.push({ Code: 'RY', Name: 'RY', Number: '8', Calen: 'CAL' });
  const named = (o) => level(spj, o).r.delay[1].resource;
  eq(named({ parallel: true }), 'RY', 'parallel: RY (8 units, first in the demand order)');
  eq(named({}), 'RX', 'default: RX (1 unit, the scarcest)');
});
t('parallel: an Active activity keeps the link its actual start breaks as the delay driver (pnd: drl SS); the default names none', () => {
  const spj = build({ acts: [act('P', 8, { FactStart: '01/01/24  08:00:00' }), act('Q', 8, { FactStart: '01/01/24  08:00:00' })], links: [{ ...link('P', 'Q'), TypeSF: 'Start-Start', Lag: '8' }], assigns: [] }); // Q started with P, its SS 8 h link says later
  const drv = (o) => { const d = level(spj, o).r.delay[1]; return d && d.driver ? d.driver.pred + ' ' + d.driver.type : 'none'; };
  eq(drv({ parallel: true }), 'P SS', 'parallel: P SS');
  eq(drv({}), 'none', 'default: none');
});

console.log(fails ? `\nFAIL ${fails} check(s)` : '\nprobe-rscB suite passed');
process.exit(fails ? 1 : 0);
