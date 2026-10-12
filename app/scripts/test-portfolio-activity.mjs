// W-69: portfolio levelling at ACTIVITY level (opt-in prog.levelMode 'activity'), project priority = phase priority across projects.
// Hand-computed on synthetic members. Usage: node scripts/test-portfolio-activity.mjs
import * as E from '../src/engine/engine.js';
import * as PF from '../src/workspace/logic/portfolio.js';
import { activityLevel } from '../src/workspace/logic/portfolioActivity.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const H = 120, wk7 = [1, 1, 1, 1, 1, 1, 1];
const mk = (acts, start = '2024-01-01', cap = 4) => ({
  key: 'm', name: 'm', horizon: H, defaultCal: 'all7', startDate: start,
  calendars: { all7: E.makeCalendar('all7', '24/7', wk7, 0, H) },
  resources: [{ id: 'LAB', name: 'Laborers', cap, rate: 100 }],
  activities: acts.map(([id, dur, preds, lab]) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: lab ? { LAB: lab } : {}, cal: 'all7', crash: null })),
});
// X: 2 d labour, 3 d without, 2 d labour (usage 4,4,0,0,0,4,4). Y: two chained 2 d labour activities (4,4,4,4).
const X = mk([['X1', 2, [], 4], ['X2', 3, ['X1'], 0], ['X3', 2, ['X2'], 4]]);
const Y = mk([['Y1', 2, [], 4], ['Y2', 2, ['Y1'], 4]]);
const projects = { x: X, y: Y };
const facts = { x: PF.readFacts(E, X, { id: 'x' }), y: PF.readFacts(E, Y, { id: 'y' }) };
const prog = (px, py) => ({ ...PF.newProgramme('P'), members: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], priority: { x: px, y: py }, sharedLevelling: true });

// whole-project levelling: Y does not fit the gap, waits for all of X
eq(PF.sharedLevel(prog(1, 2), facts).dates.y.finish, '2024-01-11', 'baseline: whole-project Y starts day 7, finishes 11 Jan');

const a = activityLevel(prog(1, 2), projects);
eq(a.ok, true, 'activity levelling ok');
eq([a.dates.x.start, a.dates.x.finish], ['2024-01-01', '2024-01-07'], 'X (priority 1) keeps its own dates');
eq(a.S['y/Y1'], 2, 'Y1 takes the gap days 2-3 left by X2 (activity-level, not whole-project)');
eq(a.S['y/Y2'], 7, 'Y2 does not fit before X3 (days 5-6), so it waits to day 7');
eq(a.dates.y.finish, '2024-01-09', 'Y finishes 9 Jan: 2 days earlier than whole-project levelling');
eq(a.over, 0, 'no day over the pool capacity');

const b = activityLevel(prog(2, 1), projects);
eq([b.S['y/Y1'], b.S['y/Y2']], [0, 2], 'priority flipped: Y first');
eq([b.S['x/X1'], b.S['x/X3']], [4, 9], 'X1 waits for Y (days 4-5), X3 follows X2');

// a project starting later is not placed earlier; a link pushes its successor
const Yl = mk([['Y1', 2, [], 4], ['Y2', 2, ['Y1'], 4]], '2024-01-04');
const c = activityLevel(prog(1, 2), { x: X, y: Yl });
eq(c.S['y/Y1'] >= 3, true, 'a member never starts before its own start date');
const lk = { ...prog(1, 2), links: [{ id: 'L1', from: { member: 'x', activity: 'X3' }, to: { member: 'y', activity: 'Y1' }, type: 'FS', lag: 0, kind: 'scheduled' }] };
eq(activityLevel(lk, projects).S['y/Y1'], 7, 'cross-project FS link X3 -> Y1');

// members with their own calendar ids: each keeps its calendar (a 5-day week stays 5-day), no crash
const wk5 = [1, 1, 1, 1, 1, 0, 0];
const Z = { ...mk([['Z1', 6, [], 0]]), defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, H) } };
Z.activities[0].cal = 'wd5';
const d = activityLevel(prog(1, 2), { x: X, y: Z });
eq(d.ok && [d.S['y/Z1'], d.F['y/Z1']], [0, 8], 'a member with another calendar id levels on its own 5-day week (6 working days from Mon 1 Jan end on day 8)');
const Zbad = { ...Z, activities: [{ ...Z.activities[0], cal: 'nope' }] };
eq(activityLevel(prog(1, 2), { x: X, y: Zbad }).ok, false, 'an activity naming a calendar its project lacks is refused with an error, not an exception');
// a later member start moves the weekday: Z starting Sat 6 Jan on a Mon-Fri calendar (day0 5) works on Mon 8 Jan
const Zs = { ...Z, startDate: '2024-01-06', calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 5, H) } };
eq(activityLevel(prog(1, 2), { x: X, y: Zs }).S['y/Z1'], 7, 'a member starting on a Saturday begins on the Monday (day 7 of the programme)');

// guards
eq(activityLevel(prog(1, 2), { x: X }).ok, false, 'a member with no project is refused');
eq(activityLevel(prog(1, 2), { x: X, y: { ...Y, dataDate: 3 } }).ok, false, 'a member with a data date (progress) is refused, not silently shifted');

// planDates is unchanged unless levelMode is activity
const pd = PF.planDates({ ...prog(1, 2), levelMode: 'activity' }, Object.fromEntries(Object.entries(facts).map(([k, f]) => [k, { ...f }])));
eq(pd.ok === true && pd.dates.y.finish, '2024-01-11', 'without projects on the facts, planDates falls back to whole-project levelling');
const fp = { x: PF.readFacts(E, X, { id: 'x' }), y: PF.readFacts(E, Y, { id: 'y' }) };
eq(PF.planDates({ ...prog(1, 2), levelMode: 'activity' }, fp).dates.y.finish, '2024-01-09', 'levelMode activity: planDates uses the activity plan');
eq(JSON.stringify(PF.readFacts(E, X, { id: 'x' })).includes('"activities"'), false, 'the project stays out of the facts when they are serialised');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
