// Parity chain "ff-res": skills in the Spider leveller (RES-003 / RCS-003 / W-27), F14 loading against the F57 period capacity (W-04 / RES-008),
// teams in the Optimization verifier (W-29 / ASG-003), the Spider RUN A09 overtime numbers (W-06 / W-12). Every number is hand-computed on synthetic data (2024-01-01 is a Monday, CAL works
// 08-12 + 13-17, 8 h a day). No client data.
// Spider statements this follows (PRD Spider Project): "Skill priority order: the resource's priority within the skill -> an additional field -> the cheaper
// resource/assignment" ; "Try alternates: other skill members by priority" ; skill assigned to an activity = Spider table assignrespool (JSON assignsResourcesSkills:
// OperCode, Code = the skill, Number, Load, ResMultCode empty unless the row is the result of a crew that contains the skill; probes RSC13 / RSC14 / RSC41 / RSC43).
// ASSUMED (no doc, no probe): the units of a skill assignment come from ONE member; the assigns rows of the members of a directly assigned skill are the pick Spider
// stored (they are no extra demand; one with a Number is the member tried first); a member without Prior ranks after those with one; "cheaper" = the sum of the hourly
// rates of the resource cost components (resourcesCosts.Hour).
// Usage: node scripts/test-res-skills.mjs
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as SP from '../src/io/spider.js';
import * as LD from '../src/workspace/logic/loading.js';
import * as H from '../src/workspace/logic/histogram.js';
import * as PR from '../src/workspace/logic/periods.js';
import * as RM from '../src/workspace/logic/resModel.js';
import { build, act, iso } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-9, m + (Math.abs(a - b) < 1e-9 ? '' : `  [got ${a}, want ${b}]`));
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, `${m}${x === y ? '' : `  [got ${x}, want ${y}]`}`); };

const R = (code, number = 1) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
function level(spj, o = {}) {
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), r = RSC.solveSpiderRsc(net, model, o);
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  const get = (c) => ({ S: iso(r.S[ix[c]]), F: iso(r.F[ix[c]]), res: (r.assigned[ix[c]] || []).map(a => a.res) });
  return { net, model, r, get };
}
const direct = (op, skill, number = 1, load = 100, x = {}) => ({ OperCode: op, Code: skill, Number: String(number), Load: String(load), DPH: 'Quantity', ...x });

// ================================================================= (1) a skill assigned straight to an activity
// S = R1 (Prior 2) + R2 (Prior 1). A, B, C (8 h, no links) each take one unit of S. Priority within the skill: R2 first.
//   A Mon -> R2, B Mon -> R1, C waits for the first release (Tue) -> R2 again.
const skillSet = (extra = {}) => ({
  resources: [R('R1'), R('R2')],
  resourcesSkills: [{ Code: 'S', Name: 'Skill S', ContentCodes: 'R R1 2 100 |R R2 1 100 ' }],
  assignsResourcesSkills: ['A', 'B', 'C'].map(c => direct(c, 'S')),
  ...extra,
});
t('(1) a directly assigned skill is a pool demand: member by Prior, the next member when busy, then wait', () => {
  const { get, model } = level(build({ acts: [act('A', 8), act('B', 8), act('C', 8)], over: skillSet() }));
  eq(model.demands.get('A').pools.map(p => [p.pool, p.units, p.allowed]), [['S', 1, ['R2', 'R1']]], 'one pool S of 1 unit, members in Prior order (R2 = Prior 1 first)');
  eq([get('A').S, get('B').S, get('C').S], ['2024-01-01 08:00', '2024-01-01 08:00', '2024-01-02 08:00'], 'A and B start Mon, C waits for a release (Tue)');
  eq([get('A').res, get('B').res, get('C').res], [['R2'], ['R1'], ['R2']], 'picks R2, R1, then R2 again');
});
t('(1) the assigns rows that carry the stored pick are not counted a second time', () => {
  const stored = [{ OperCode: 'A', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'A', ResCode: 'R1', Load: '100' }]; // Spider: the picked member has a Number, the others none
  const { get, model } = level(build({ acts: [act('A', 8), act('B', 8), act('C', 8)], over: skillSet({ assigns: stored }) }));
  eq(model.demands.get('A').fixed, [], 'no fixed demand from the pool members');
  eq([get('A').S, get('B').S, get('C').S], ['2024-01-01 08:00', '2024-01-01 08:00', '2024-01-02 08:00'], 'same plan as without the stored rows (counted twice A would take both members and B would wait)');
});
t('(1) a stored pick is tried first; a row that is the result of a crew (ResMultCode) is not read again', () => {
  const stored = [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }];
  const over = skillSet({ assigns: stored, assignsResourcesSkills: [direct('A', 'S'), direct('D', 'S', 1, 100, { ResMultCode: 'K' })], resourcesMults: [{ Code: 'K', Name: 'Crew K', ContentCodes: '1 S P 100' }], assignsResourcesMults: [{ OperCode: 'D', Code: 'K', Number: '1' }] });
  const { model, get } = level(build({ acts: [act('A', 8), act('D', 8)], over }));
  eq(model.demands.get('A').pools[0].allowed, ['R1', 'R2'], 'the stored member R1 comes first');
  eq(model.demands.get('D').pools.length, 1, 'D: the crew gives one pool, its crew-result row adds none');
  eq(get('A').res, ['R1'], 'A books R1');
});
t('(1) a skill row without ResMultCode under a crew that holds the skill is the crew result (the .sprj decoder leaves ResMultCode out)', () => {
  const over = skillSet({ assignsResourcesSkills: [direct('D', 'S')], resourcesMults: [{ Code: 'K', Name: 'Crew K', ContentCodes: '1 S P 100' }], assignsResourcesMults: [{ OperCode: 'D', Code: 'K', Number: '1' }] });
  const { model } = level(build({ acts: [act('D', 8)], over }));
  eq(model.demands.get('D').pools.length, 1, 'D: one pool demand (the crew), not two');
});
t('(1) Number x Load / 100 units, one member (RX capacity 2): Load 50 x 2 = 1 unit', () => {
  const over = { resources: [R('RX', 2)], resourcesSkills: [{ Code: 'S', Name: 'S', ContentCodes: 'R RX  100' }], assignsResourcesSkills: [direct('A', 'S', 2, 50), direct('B', 'S', 2, 100)] };
  const { get, model } = level(build({ acts: [act('A', 8), act('B', 8)], over }));
  eq(model.demands.get('A').pools[0].units, 1, 'A needs 2 x 50 / 100 = 1 unit');
  eq(get('A').S + ' ' + get('B').S, '2024-01-01 08:00 2024-01-02 08:00', 'A takes 1 of 2, B needs 2 and waits until A is done');
});
t('(1) the table survives the TSV / JSON round trip and the reduced source', () => {
  const spj = build({ acts: [act('A', 8)], over: skillSet() });
  const red = SP.reduceSpiderSource(spj);
  eq((red.assignsResourcesSkills || []).map(r => [r.OperCode, r.Code, r.Number, r.Load]), [['A', 'S', '1', '100'], ['B', 'S', '1', '100'], ['C', 'S', '1', '100']], 'reduced source keeps assignsResourcesSkills');
  eq(level(red).model.demands.get('A').pools.length, 1, 'the reduced source levels with the pool');
});

// ================================================================= (2) skill priority order
t('(2) ContentCodes "R code prior load": the third token is the Prior, not the load', () => {
  const items = RSC.parseContentCodes('R R1 2 80 |R R2  100 |R R3 100');
  eq(items.map(i => [i.code, i.prior ?? null, i.load]), [['R1', 2, 80], ['R2', null, 100], ['R3', null, 100]], 'prior 2 / load 80, blank prior, no prior column');
});
t('(2) crew pool: members in Prior order; equal Prior keeps the file order; a member without Prior ranks last', () => {
  const mk = (cc) => ({ resources: [R('R1'), R('R2'), R('R3')], resourcesSkills: [{ Code: 'S', Name: 'S', ContentCodes: cc }], resourcesMults: [{ Code: 'K', Name: 'K', ContentCodes: '1 S P 100' }], assignsResourcesMults: [{ OperCode: 'A', Code: 'K', Number: '1' }] });
  const order = (cc) => level(build({ acts: [act('A', 8)], over: mk(cc) })).model.demands.get('A').pools[0].allowed;
  eq(order('R R1 3 100 |R R2 1 100 |R R3 2 100 '), ['R2', 'R3', 'R1'], 'Prior 1, 2, 3');
  eq(order('R R1 1 100 |R R2 1 100 |R R3 1 100 '), ['R1', 'R2', 'R3'], 'equal Prior: file order');
  eq(order('R R1  100 |R R2 1 100 |R R3  100 '), ['R2', 'R1', 'R3'], 'blank Prior after Prior 1, file order among the blanks');
});
t('(2) equal Prior: the cheaper member (sum of the hourly cost components) goes first', () => {
  const over = { resources: [R('R1'), R('R2')], resourcesSkills: [{ Code: 'S', Name: 'S', ContentCodes: 'R R1 1 100 |R R2 1 100 ' }], assignsResourcesSkills: [direct('A', 'S'), direct('B', 'S')],
    resourcesCosts: [{ ResCode: 'R1', CostCode: 'c1', Hour: '40' }, { ResCode: 'R1', CostCode: 'c2', Hour: '20' }, { ResCode: 'R2', CostCode: 'c1', Hour: '50' }] };
  const { get, model } = level(build({ acts: [act('A', 8), act('B', 8)], over }));
  eq(model.demands.get('A').pools[0].allowed, ['R2', 'R1'], 'R2 costs 50 / h, R1 60 / h');
  eq([get('A').res, get('B').res], [['R2'], ['R1']], 'A takes the cheaper R2, B the other');
  const same = { ...over, resourcesCosts: [] };
  eq(level(build({ acts: [act('A', 8), act('B', 8)], over: same })).model.demands.get('A').pools[0].allowed, ['R1', 'R2'], 'no rates: file order (default neutral)');
});


// ================================================================= (3) F14 loading against the F57 period capacity (W-04 / RES-008)
// R1 has Number 5; an F57 availability period lowers it to 3 from 2024-01-08 (project day 7) on. Day 0 = Monday 2024-01-01.
//   plan A: 5 units booked on days 0-6, 3 on days 7-13: never above the capacity of the day -> no overload, deficit 0, capacity at the peak 5.
//   plan B: 5 units on days 0-13: days 7-13 are 2 above the capacity of 3 -> one window 7..13, 7 res-days, deficit 2, capacity at the peak 3.
const D0 = Date.UTC(2024, 0, 1);
const cap53 = () => {
  const p0 = SP.spiderToProject(build({ acts: [act('a', 8)], over: { resources: [{ Code: 'R1', Name: 'One', Calen: 'CAL', Number: '5' }] } })).project;
  return PR.setPeriods(p0, 'R1', [{ start: '2024-01-08', finish: '2024-12-31', qty: 3 }]).project;
};
const series = (f) => Array.from({ length: 14 }, (_, t) => f(t));
const loadOf = (p, u) => { const R = RM.readResources(p); return LD.loadingModel({ project: p, resources: R, usage: { R1: u }, S: {}, F: {}, makespan: 13, day0: D0, avail: PR.availabilityFn(p, D0) }); };
t('(3) loading: 5 -> 3 mid-project, demand within the capacity of every day = no deficit', () => {
  const p = cap53(), u = series(d => (d < 7 ? 5 : 3)), m = loadOf(p, u), r = m.res[0];
  eq([r.avail[0], r.avail[7]], [5, 3], 'available quantity 5 before, 3 from day 7');
  eq([r.overDays, r.windows.length, r.deficit, r.capAtPeak], [0, 0, 0, 5], 'no overload day, no window, deficit 0, capacity at the peak 5 (not the lowest, 3)');
  const pt = LD.peakTable(m, m)[0];
  eq([pt.cap, pt.peak, pt.deficit, pt.levDeficit, pt.resDays], [5, 5, 0, 0, 0], 'peak table: capacity 5, peak 5, deficit 0');
  const g = LD.sumGroup(m.res);
  eq([g.cap, g.overDays], [5, 0], 'a group of that resource reads the same');
});
t('(3) loading: demand above the lowered capacity = overload window, deficit against the capacity of that day', () => {
  const p = cap53(), m = loadOf(p, series(() => 5)), r = m.res[0];
  eq(m.windows.map(w => [w.from, w.to, w.wd, w.peak, w.cap, w.deficit]), [[7, 13, 7, 5, 3, 2]], 'one window days 7-13, capacity 3, deficit 2');
  eq([r.overDays, r.deficit, r.capAtPeak], [7, 2, 3], '7 res-days, deficit 2, capacity at the worst day 3');
  const pt = LD.peakTable(m, null)[0];
  eq([pt.cap, pt.deficit], [3, 2], 'peak table: capacity 3, deficit 2');
});
t('(3) histogram.js (inspector / bottom panel): the same period capacity', () => {
  const p = cap53(), u = series(d => (d < 7 ? 5 : 4)); // days 7-13 are 1 above the capacity 3
  const row = H.resourceLoad(p, { R1: u }, 14, D0).find(r => r.id === 'R1');
  eq([row.over, row.cap, row.peak, H.overloaded([row]).length], [7, 3, 5, 1], '7 days above the capacity of their day; capacity 3 where it is exceeded; flagged overloaded');
  const ok5 = H.resourceLoad(p, { R1: series(d => (d < 7 ? 5 : 3)) }, 14, D0)[0];
  eq([ok5.over, ok5.cap, H.overloaded([ok5]).length], [0, 5, 0], 'within the capacity of every day: not overloaded');
  const flat = H.resourceLoad(p, { R1: u }, 14)[0];
  eq([flat.over, flat.cap], [0, 5], 'no start date given: the base Number (unchanged behaviour)');
  const g = H.histogramGeometry(row.series, row.cap, 140, 50, 2, row.avail);
  eq([g.bars.filter(b => b.over).length, g.steps.length > 1], [7, true], 'geometry flags the 7 bars and draws the stepped line');
});

// ================================================================= (4) teams in the Optimization verifier (W-29 / ASG-003): the verifier reads the run like the leveller does
// Same synthetic file as test-teams-level: MWF = Mon, Wed, Fri as CAL. X is 16 h on CAL; its team T1 (RX, calendar MWF) works where CAL and MWF are both open:
// Mon 08:00 > Wed 17:00 (8 h Mon + 8 h Wed). With a lag of 480 min (8 h) T1 books RX only from the 9th working hour of the overlap calendar = Wed 08:00 > 17:00.
// Y (8 h, RX, no link) books RX Monday. RX has Number 1: X (team lag 8 h) and Y overlap on Monday without sharing RX, so both start Mon 08:00.
// The shared volume 60 over T1 (RX x 1, prod 10) and T2 (RY x 1, prod 20, lag 8 h): shares 20 / 40 (rate 10 : 20).
import { spiderOptimize, verifySpiderSchedule } from '../src/analysis/parity/spiderOptimize.js';
const hrs4 = (days) => Object.fromEntries(days.map(d => [d, '8']));
const rows4 = (week, nums) => nums.flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: week, DayNumber: String(n), Start: s, Fin: f })));
const teamFile = (acts, assigns) => {
  const b = build({ acts, over: { resources: [R('RX'), R('RY')], assigns } });
  return { ...b, weeks: [...b.weeks, { Code: 'WM', Name: 'Mon Wed Fri', MeanWorkDay: '8', ...hrs4(['Mon', 'Wed', 'Fri']) }], days: [...b.days, ...rows4('WM', [2, 4, 6])],
    calendars: [...b.calendars, { Code: 'MWF', Name: 'Mon Wed Fri', WeekCode: 'WM', MeanWorkDay: '8', ...hrs4(['Mon', 'Wed', 'Fri']) }] };
};
const runTeams = (spj, teams, it = 60) => {
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), r = RSC.solveSpiderRsc(net, model, { teams });
  return { net, model, r, opt: spiderOptimize(net, model, { iters: it, kernel: { teams } }), at: (c) => iso(r.S[net.tasks.findIndex(x => x.code === c)]) + ' > ' + iso(r.F[net.tasks.findIndex(x => x.code === c)]) };
};
t('(4) teams: a team calendar and a lag, the leveller output passes the verifier and the optimiser keeps it', () => {
  const teams = { X: { teams: [{ id: 'T1', lag: 0, calendar: 'MWF', members: [{ res: 'RX', units: 1 }] }] } };
  const a = runTeams(teamFile([act('X', 16)], []), teams);
  eq(a.at('X'), '2024-01-01 08:00 > 2024-01-03 17:00', 'X works where CAL and MWF are open: Mon + Wed');
  const v = verifySpiderSchedule(a.net, a.model, a.r);
  ok(v.ok, 'the verifier accepts it (team calendar overlap)' + (v.ok ? '' : ': ' + v.problems.join('; ')));
  ok(a.opt.ok, 'the optimiser returns a schedule' + (a.opt.ok ? '' : ': ' + a.opt.error));
  const lag = { X: { teams: [{ id: 'T1', lag: 480, members: [{ res: 'RX', units: 1 }] }] } };
  const b = runTeams(teamFile([act('X', 16), act('Y', 8)], [{ OperCode: 'Y', ResCode: 'RX', Number: '1', Load: '100' }]), lag);
  eq([b.at('X'), b.at('Y')], ['2024-01-01 08:00 > 2024-01-02 17:00', '2024-01-01 08:00 > 2024-01-01 17:00'], 'X books RX from the 9th hour only: it starts Monday beside Y, which holds RX on Monday');
  const vb = verifySpiderSchedule(b.net, b.model, b.r);
  ok(vb.ok, 'the verifier counts the team member from its lag, no false overload' + (vb.ok ? '' : ': ' + vb.problems.join('; ')));
  ok(b.opt.ok, 'the optimiser with that team passes its own verifier' + (b.opt.ok ? '' : ': ' + b.opt.error));
});
t('(4) teams: the verifier still refuses a real overload of a team member and a wrong volume share', () => {
  const lag = { X: { teams: [{ id: 'T1', lag: 0, members: [{ res: 'RX', units: 1 }] }] } };
  const b = runTeams(teamFile([act('X', 16), act('Y', 8)], [{ OperCode: 'Y', ResCode: 'RX', Number: '1', Load: '100' }]), lag);
  const iy = b.net.tasks.findIndex(x => x.code === 'Y'), ix = b.net.tasks.findIndex(x => x.code === 'X');
  eq([b.r.S[ix] !== b.r.S[iy], Math.min(b.r.S[ix], b.r.S[iy]) === Date.UTC(2024, 0, 1, 8)], [true, true], 'no lag: X and Y both need RX (Number 1) from the start, so one starts Monday and the other waits');
  const bad = { ...b.r, S: b.r.S.slice(), F: b.r.F.slice() }; bad.S[iy] = b.r.S[ix]; bad.F[iy] = b.r.S[ix] + (b.r.F[iy] - b.r.S[iy]); // Y on top of X
  ok(!verifySpiderSchedule(b.net, b.model, bad).ok, 'Y moved onto X: RX 2 of 1 is refused');
  const vol = { X: { volume: 60, teams: [{ id: 'T1', lag: 0, members: [{ res: 'RX', units: 1, prod: 10 }] }, { id: 'T2', lag: 480, members: [{ res: 'RY', units: 1, prod: 20 }] }] } };
  const c = runTeams(teamFile([act('X', 16)], []), vol);
  eq(c.r.teams[c.net.tasks.findIndex(x => x.code === 'X')].map(x => [x.id, x.share]), [['T1', 20], ['T2', 40]], 'shares 20 / 40');
  ok(verifySpiderSchedule(c.net, c.model, c.r).ok, 'the verifier accepts the shares');
  const tw = JSON.parse(JSON.stringify(c.r.teams)); tw[c.net.tasks.findIndex(x => x.code === 'X')][0].share = 30;
  ok(!verifySpiderSchedule(c.net, c.model, { ...c.r, teams: tw }).ok, 'a share of 30 instead of 20 is refused');
});

// ================================================================= (5) overtime: the Spider RUN A09 numbers (W-06 / W-12)
// Spider PRD 7.3: "John's overtime 16-22 h +20%, 22-24 h +50%, weekends +100% ... 40 h continuous including a weekend = R$5,600.00; 40 h weekdays only = R$4,000.00;
// 50 h on consecutive days to 18:00 = R$6,000.00 (computed; the book gives no value). John's rate of R$100/h was assumed, because it reproduces the book's R$5,600."
// Hand computation (rate 100, tiers do not add up: the largest pct of the tiers covering the hour):
//   weekdays only, 5 days x 08-16 (no tier hour):                       40 h x 100                                   = 4,000
//   5 consecutive days Thu-Mon, 08-16 (Thu Fri Mon = 3 weekdays, Sat Sun +100 %): 24 x 100 + 16 x 200                = 5,600
//   50 h to 18:00: Mon-Fri 08-16 (4,000) + Saturday 08-18 (10 h, all +100 % = 2,000)                                 = 6,000
// ASSUMED (the book gives no shifts): 08-16 days; the 50 h case reads as five weekdays and one 10 h weekend day ending 18:00 (the only reading of "50 h, to 18:00" that gives the book's computed 6,000
// with the same rate and tiers). Not confirmed against Spider.
import * as OT from '../src/workspace/logic/overtime.js';
const johnRule = { tiers: [{ comp: '*', from: '16:00', to: '22:00', days: [0, 1, 2, 3, 4, 5, 6], pct: 20 }, { comp: '*', from: '22:00', to: '24:00', days: [0, 1, 2, 3, 4, 5, 6], pct: 50 }, { comp: '*', from: '00:00', to: '24:00', days: [5, 6], pct: 100 }], weekly: { regular: 40, pct: 0 }, applies: 'cost' };
const dayOf = (d, from, to) => ({ day: d, from, to }); // 0 = Monday ... 5 = Saturday, 6 = Sunday
t('(5) RUN A09: John at R$ 100 / h, 16-22 +20 %, 22-24 +50 %, weekends +100 %', () => {
  const pay = (segs) => OT.payBreakdown(segs, 100, johnRule).total;
  eq(pay([0, 1, 2, 3, 4].map(d => dayOf(d, '08:00', '16:00'))), 4000, '40 h on weekdays only = 4,000');
  eq(pay([3, 4, 5, 6, 0].map(d => dayOf(d, '08:00', '16:00'))), 5600, '40 h on consecutive days including a weekend = 5,600');
  eq(pay([...[0, 1, 2, 3, 4].map(d => dayOf(d, '08:00', '16:00')), dayOf(5, '08:00', '18:00')]), 6000, '50 h to 18:00 = 6,000 (computed)');
  // the tiers of one hour do not add up: Sat 16-18 is +100 % (weekend), not +120 %; a weekday 16-18 is +20 %, 22-24 +50 %
  eq(pay([dayOf(5, '16:00', '18:00')]), 400, 'Saturday 16-18: the weekend tier wins over 16-22: 2 h x 200');
  eq(pay([dayOf(1, '16:00', '24:00')]), 6 * 120 + 2 * 150, 'a weekday 16-24: 6 h x 120 + 2 h x 150 = 1,020');
  const full = OT.payBreakdown([dayOf(1, '20:00', '24:00')], 100, johnRule);
  eq([full.base, full.surcharge, full.total, full.lines.map(l => [l.from, l.to, l.pct])], [400, 140, 540, [['20:00', '22:00', 20], ['22:00', '24:00', 50]]], 'a weekday 20-24 splits at 22:00: base 400, surcharge 2 x 20 + 2 x 50 = 140');
  // the calendar factor that scales an assignment cost: a 7-day week of 08-16: (5 x 8 x 1 + 2 x 8 x 2) / 56 h = 72 / 56; 56 h x 100 x 72 / 56 = 7,200 = 5 x 800 + 2 x 1,600
  const week7 = Array.from({ length: 7 }, () => [[480, 960]]);
  near(OT.calendarFactor(johnRule, week7), 72 / 56, 'calendarFactor of a 7-day 08-16 week = 72 / 56');
  near(OT.calendarFactor(johnRule, week7) * 56 * 100, 7200, 'which prices the 56 h week at 7,200');
  near(OT.calendarFactor(johnRule, [0, 1, 2, 3, 4].map(() => [[480, 960]]).concat([[], []])), 1, 'Mon-Fri 08-16 carries no tier hour: factor 1 (4,000 for 40 h)');
});
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
