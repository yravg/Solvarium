// ASG-003 teams in the Spider leveller: the team calendar (overlap rule), the shared-volume split and what F51 shows of it.
// Synthetic Spider JSON (scripts/spider-synth.mjs, Monday 2024-01-01, CAL = Mon-Fri 8-12 + 13-17), hand-computed. No client data, no fixtures.
// Spider's own statement (PRD CAL-002): an activity with a team uses the overlap of the activity and resource calendars, an incompatible team calendar
// aborts scheduling with a message. The F51 team calendar joins that overlap in the leveller; the shared volume follows the F51 share rule.
//
// Usage: node scripts/test-teams-level.mjs
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as SP from '../src/io/spider.js';
import { runSpiderLevel, levelledForApp } from '../src/analysis/parity/spiderLevel.js';
import { setTeam, setTeamRule, teamsForEngine, levelledTeams, teamModel } from '../src/workspace/logic/crews.js';
import { setAssignment } from '../src/workspace/logic/resModel.js';
import { build, act, iso } from './spider-synth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc, x = {}) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100', ...x });

// two more calendars: MWF = Mon, Wed, Fri as CAL (8-12 + 13-17), WE = Saturday and Sunday only (never works with CAL). Day numbers: Sun 1, Mon 2 ... Sat 7.
const hrs = (days) => Object.fromEntries(days.map(d => [d, '8']));
const rows = (week, nums) => nums.flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: week, DayNumber: String(n), Start: s, Fin: f })));
const file = (acts, resources, assigns, extra = {}) => {
  const b = build({ acts, over: { resources, assigns, ...extra } });
  return {
    ...b,
    weeks: [...b.weeks, { Code: 'WM', Name: 'Mon Wed Fri', MeanWorkDay: '8', ...hrs(['Mon', 'Wed', 'Fri']) }, { Code: 'WWE', Name: 'Weekend', MeanWorkDay: '8', ...hrs(['Sat', 'Sun']) }],
    days: [...b.days, ...rows('WM', [2, 4, 6]), ...rows('WWE', [1, 7])],
    calendars: [...b.calendars, { Code: 'MWF', Name: 'Mon Wed Fri', WeekCode: 'WM', MeanWorkDay: '8', ...hrs(['Mon', 'Wed', 'Fri']) }, { Code: 'WE', Name: 'Weekend', WeekCode: 'WWE', MeanWorkDay: '8', ...hrs(['Sat', 'Sun']) }],
  };
};
const solve = (spj, teams) => { const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), r = RSC.solveSpiderRsc(net, model, { teams }); return { net, r, i: net.tasks.findIndex(x => x.code === 'X') }; };
const sf = (s) => iso(s.r.S[s.i]) + ' > ' + iso(s.r.F[s.i]);
const X16 = () => file([act('X', 16)], [res('RX', 1), res('RY', 1)], []);
const one = (extra = {}, more = []) => ({ X: { teams: [{ id: 'T1', lag: 0, members: [{ res: 'RX', units: 1 }], ...extra }, ...more] } });

// ---------------------------------------------------------------- 1. team calendar = overlap with the activity calendar
// X is 16 h on CAL. Without a team calendar it works Mon + Tue (Mon 08:00 > Tue 17:00). With T1 on MWF the activity works where CAL AND MWF are open: Mon and Wed,
// 8 h each, so Mon 08:00 > Wed 17:00. A dropped team (maxTeams) does not count; the calendar of a team that is used does.
t('team calendar: the activity works where its calendar and the calendar of every used team are open', () => {
  eq(sf(solve(X16(), one())), '2024-01-01 08:00 > 2024-01-02 17:00', 'no team calendar: Mon + Tue');
  eq(sf(solve(X16(), one({ calendar: 'MWF' }))), '2024-01-01 08:00 > 2024-01-03 17:00', 'T1 on MWF: Mon + Wed');
  eq(sf(solve(X16(), one({ calendar: 'CAL' }))), '2024-01-01 08:00 > 2024-01-02 17:00', 'T1 on the activity calendar itself: unchanged');
  const two = (p1, p2, max) => ({ X: { ...(max ? { maxTeams: max } : {}), teams: [{ id: 'T1', lag: 0, priority: p1, members: [{ res: 'RX', units: 1 }] }, { id: 'T2', lag: 0, priority: p2, calendar: 'MWF', members: [{ res: 'RY', units: 1 }] }] } });
  eq(sf(solve(X16(), two(1, 1))), '2024-01-01 08:00 > 2024-01-03 17:00', 'both teams used: T2 brings MWF');
  eq(sf(solve(X16(), two(5, 1, 1))), '2024-01-01 08:00 > 2024-01-02 17:00', 'maxTeams 1, T1 outranks T2: T2 is dropped, its calendar does not count');
  eq(sf(solve(X16(), two(1, 5, 1))), '2024-01-01 08:00 > 2024-01-03 17:00', 'maxTeams 1, T2 outranks T1: T2 is kept');
});
// the F03 overlap option (CAL-002) governs the team calendar like a resource calendar: 'activity' = the activity calendar alone, 'code' = only the listed codes join
t('team calendar: the F03 overlap option applies (activity / code)', () => {
  const ov = (schedmate) => ({ ...X16(), schedmate });
  const T = { calendar: 'MWF' };
  eq(sf(solve(ov({ overlap: 'activity' }), one(T))), '2024-01-01 08:00 > 2024-01-02 17:00', 'activity: the MWF of the team does not join');
  eq(sf(solve(ov({ overlap: 'code', overlapCodes: ['CAL'] }), one(T))), '2024-01-01 08:00 > 2024-01-02 17:00', 'code, MWF not listed: not joined');
  eq(sf(solve(ov({ overlap: 'code', overlapCodes: ['MWF'] }), one(T))), '2024-01-01 08:00 > 2024-01-03 17:00', 'code, MWF listed: joined');
  eq(sf(solve(ov({ overlap: 'default' }), one(T))), '2024-01-01 08:00 > 2024-01-03 17:00', 'default: joined');
});
// a resource busy on Monday: Y (Prior 9, 8 h, RY) books RY Mon 08:00-17:00. X with T1 = RY on MWF: Monday is taken, Tuesday is closed for the team, so X starts Wed 08:00
// and its 16 h are Wed + Fri: Wed 08:00 > Fri 17:00.
t('team calendar: the start rolls to the next time both calendars and the resource are free', () => {
  const f = file([act('Y', 8, { Prior: '9' }), act('X', 16)], [res('RX', 1), res('RY', 1)], [asg('Y', 'RY')]);
  eq(sf(solve(f, { X: { teams: [{ id: 'T1', lag: 0, calendar: 'MWF', members: [{ res: 'RY', units: 1 }] }] } })), '2024-01-03 08:00 > 2024-01-05 17:00', 'Wed + Fri');
});
t('team calendar: no common working time aborts the levelling with the team and the calendar named; an unknown calendar too', () => {
  const r = solve(X16(), one({ calendar: 'WE' })).r;
  ok(r.ok === false && /X/.test(r.error) && /T1/.test(r.error) && /WE/.test(r.error), 'WE never works with CAL: ' + r.error);
  const u = solve(X16(), one({ calendar: 'NOPE' })).r;
  ok(u.ok === false && /NOPE/.test(u.error), 'a calendar that is not in the file: ' + u.error);
});
t('team calendar: no team calendar = the old call, byte for byte', () => {
  const f = X16(), a = solve(f, one()), b = RSC.solveSpiderRsc(NW.networkFromSpider(f), RSC.readSpiderResourceModel(f), {});
  eq(sf(a), iso(b.S[0]) + ' > ' + iso(b.F[0]), 'teams without a calendar: same dates as the flat run (one team, one member)');
});

// ---------------------------------------------------------------- 2. shared volume
// X 16 h, volume 60. T1 = RX (productivity 10 / h, lag 0) works the 16 h window, T2 = RY (productivity 20 / h, lag 8 h) works the last 8 h.
// The share rule is the one of F51 teamModel (crews.js), whatever the lags: rate / total rate, rate = member units x productivity: 10 and 20 give 20 and 40; without productivity the units (1 each) give 30 and 30.
// A team whose lag reaches the finish takes no volume (ASSUMED, the duration is fixed here).
t('shared volume: productivity (F51 rule), member units without productivity, manual percentages, sum = volume', () => {
  const T = (a, b) => ({ X: { volume: 60, teams: [{ id: 'T1', lag: 0, members: [{ res: 'RX', units: 1, ...a }] }, { id: 'T2', lag: 480, members: [{ res: 'RY', units: 1, ...b }] }] } });
  const sh = (s) => s.r.teams[s.i].map(x => x.id + ' ' + x.share);
  eq(sh(solve(X16(), T({}, {}))), ['T1 30', 'T2 30'], 'units 1 / 1');
  eq(sh(solve(X16(), T({ prod: 10 }, { prod: 20 }))), ['T1 20', 'T2 40'], 'productivity 10 / 20, the lag of T2 does not change the split');
  const man = T({}, {}); man.X.teams[0].share = 70; man.X.teams[1].share = 30;
  eq(sh(solve(X16(), man)), ['T1 42', 'T2 18'], 'manual 70 / 30 of 60');
  const part = T({}, {}); part.X.teams[0].share = 70;
  eq(sh(solve(X16(), part)), ['T1 30', 'T2 30'], 'a share on one team only is not a split: the productivity / units rule stays');
  const late = T({}, {}); late.X.teams[1].lag = 960; late.X.teams[0].share = 70; late.X.teams[1].share = 30;
  eq(sh(solve(X16(), late)), ['T1 60', 'T2 0'], 'a team whose lag reaches the finish works no hours and takes no volume, even by manual share');
});

// ---------------------------------------------------------------- 3. the app: F51 / F11 teams -> opts.teams, the levelled usage, what F51 shows
const proj = () => {
  const spj = file([act('X', 16, { VolPlan: '60' })], [res('RX', 1), res('RY', 1)], [asg('X', 'RX', { TeamCode: 'T1' }), asg('X', 'RY', { TeamCode: 'T2' })], { teams: [{ OperCode: 'X', Code: 'T1', Name: 'T1' }, { OperCode: 'X', Code: 'T2', Name: 'T2' }] });
  let p = SP.spiderToProject(spj).project;
  p = setAssignment(p, 'X|r|RX', { prod: 10 }).project;
  return setAssignment(p, 'X|r|RY', { prod: 20 }).project;
};
t('F51 -> engine: the team calendar, the productivity and a manual share travel; nothing extra when unset', () => {
  eq(teamsForEngine(proj()).X.teams.map(x => Object.keys(x).sort().join()), ['id,lag,members,priority', 'id,lag,members,priority'], 'no calendar, no share: the old shape');
  eq(teamsForEngine(proj()).X.teams.map(x => x.members[0].prod), [10, 20], 'the productivity of the assignment rides on the member');
  const p = setTeam(proj(), 'X', 'T2', { calendar: 'MWF' }).project;
  eq(teamsForEngine(p).X.teams.map(x => x.calendar), [undefined, 'MWF'], 'the F51 team calendar');
  const m = setTeam(setTeam(setTeamRule(proj(), 'X', { share: 'manual' }).project, 'X', 'T1', { share: 70 }).project, 'X', 'T2', { share: 30 }).project;
  eq(teamsForEngine(m).X.teams.map(x => x.share), [70, 30], 'manual share rule: the percentages');
  eq(teamsForEngine(proj()).X.teams.map(x => x.share), [undefined, undefined], 'productivity rule: no percentages');
});
t('levelled plan: the team calendar moves the dates, the usage books the overlap only, F51 reads the split from the run', () => {
  const p = setTeam(proj(), 'X', 'T2', { calendar: 'MWF' }).project, teams = teamsForEngine(p);
  const run = runSpiderLevel(p, { teams });
  ok(run.ok, 'levels: ' + (run.error || ''));
  eq(iso(run.rows.get('X').S) + ' > ' + iso(run.rows.get('X').F), '2024-01-01 08:00 > 2024-01-03 17:00', 'Mon + Wed on CAL AND MWF');
  const lv = levelledForApp(p, run, { day0: Date.UTC(2024, 0, 1) });
  eq([0, 1, 2].map(d => lv.usage.RY[d]), [1, 0, 1], 'RY works Mon and Wed, not Tuesday (the team is closed that day)');
  eq([0, 1, 2].map(d => lv.usage.RX[d]), [1, 0, 1], 'RX of T1 follows the same activity calendar');
  const rows = levelledTeams(run, 'X');
  eq(rows.map(r => [r.id, r.lag, r.share, Math.round(r.pct)]), [['T1', 0, 20, 33], ['T2', 0, 40, 67]], 'F51 rows: team, lag in hours, volume share and percent (productivity 10 and 20: 20 and 40 of 60)');
  const tm = teamModel(p, 'X');
  eq(tm.teams.map(x => [x.id, x.vol]), rows.map(r => [r.id, r.share]), 'one share model: F51 teamModel gives the volumes the leveller shows');
  eq(levelledTeams(runSpiderLevel(p, {}), 'X'), null, 'a levelling without the teams option: nothing to show');
  eq(levelledTeams(run, 'NOPE'), null, 'an activity without teams: nothing to show');
});
t('levelled plan: an incompatible team calendar is a visible error, not a silent flat run', () => {
  const p = setTeam(proj(), 'X', 'T2', { calendar: 'WE' }).project;
  const run = runSpiderLevel(p, { teams: teamsForEngine(p) });
  ok(run.ok === false && /T2/.test(run.error) && /WE/.test(run.error), 'aborted with the reason: ' + run.error);
});

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
