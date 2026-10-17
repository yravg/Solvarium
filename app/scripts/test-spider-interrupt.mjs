// SCH-011 / W-30 interruptions inside the Spider (minute) leveller: the project-wide minimum continuous performance (WORKMIN), the planned work
// interruption stages (resources are free during the lags), the day-grid shape of a levelled plan (resource usage on the working pieces, the pieces for
// the Gantt). Synthetic Spider JSON (scripts/spider-synth.mjs, Monday 2024-01-01, CAL = Mon-Fri 08-12 + 13-17, 8 h a day), every moment hand-computed.
// Spider's statements (PRD 6.7): an interruptible activity may pause for higher-priority work; "continuous performance not less than" is a RCS option AND
// a per-activity field; "disable interruptions" makes everything continuous; the work interruption table holds planned stages (volume + lag), the
// duration includes the lags. Spider's own arithmetic is not published: the rules marked ASSUMED below are ours. No client data, no fixtures.
//
// Usage: node scripts/test-spider-interrupt.mjs
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as SP from '../src/io/spider.js';
import { levelledForApp, runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import * as IN from '../src/workspace/logic/interruptions.js';
import { build, act, sd, iso } from './spider-synth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const span = (r, i) => iso(r.S[i]) + ' > ' + iso(r.F[i]);
const segs = (a) => (a || []).map(([x, y]) => iso(x).slice(5) + '-' + iso(y).slice(11));

// R1 capacity 1. X (16 h) on R1, Y fixed on R1; Y is levelled first (priority values), so X works around it.
const R1 = [{ Code: 'R1', Name: 'Crane', Number: '1', Calen: 'CAL' }];
const asg = (...codes) => codes.map(c => ({ OperCode: c, ResCode: 'R1', Number: '1', Load: '100' }));
const file = ({ x = {}, y = { StartDir: sd(2024, 1, 2, 8) }, yh = 8, sched = null, stages = null }) => build({
  acts: [act('X', 16, x), act('Y', yh, y)],
  over: { resources: R1, assigns: asg('X', 'Y'), ...(sched ? { schedmate: { interruptions: sched } } : {}), ...(stages ? { workInterruptions: stages } : {}) },
});
const level = (spj) => {
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), yi = net.tasks.findIndex(q => q.code === 'Y');
  return { net, model, xi: net.tasks.findIndex(q => q.code === 'X'), yi, r: RSC.solveSpiderRsc(net, model, { priorityValues: net.tasks.map((_, i) => (i === yi ? 0 : 1)) }) };
};
const stageRows = (op, list) => list.map(([pct, lag], k) => ({ OperCode: op, Stage: String(k + 1), Volume: String(pct), VolUnit: '%', Lag: String(lag), LagUnit: 'Day' }));

// ---------------------------------------------------------------- 1. project-wide continuous performance (WORKMIN)
// X 16 h Split, Y 8 h on Tuesday (levelled first). Monday is a free 8 h window for X, Tuesday is Y, X could resume Wednesday.
// Allowed, no minimum: Mon 8 h + Wed 8 h -> Wed 17:00. A minimum above the 8 h window skips Monday: X runs Wed + Thu -> Thu 17:00.
// ASSUMED (no Spider arithmetic): the project minimum and the activity's own f_InterruptNotLong both apply, the larger wins; WORKMINDAY = a day of the
// activity's calendar (8 h here); the project minimum reaches only Split = Yes activities.
t('project-wide minimum continuous performance (WORKMIN) next to the activity field', () => {
  const split = { Split: 'Yes' }, run = (x, sched) => { const l = level(file({ x, sched })); return iso(l.r.F[l.xi]); };
  eq(run(split, { mode: 'allow' }), '2024-01-03 17:00', 'no minimum: Mon + Wed');
  eq(run(split, { mode: 'allow', minChunk: 10, minChunkUnit: 'Hour' }), '2024-01-04 17:00', 'project minimum 10 h: the 8 h Monday window is skipped');
  eq(run(split, { mode: 'allow', minChunk: 8, minChunkUnit: 'Hour' }), '2024-01-03 17:00', 'project minimum 8 h: the 8 h window is exactly enough');
  eq(run(split, { mode: 'allow', minChunk: 2, minChunkUnit: 'Day' }), '2024-01-04 17:00', 'project minimum 2 days = 16 h: skipped');
  eq(run(split, { mode: 'allow', minChunk: 1, minChunkUnit: 'Day' }), '2024-01-03 17:00', 'project minimum 1 day = 8 h: fits');
  eq(run({ ...split, f_InterruptNotLong: '12', f_InterruptNotLongUnit: 'Hour' }, { mode: 'allow', minChunk: 4, minChunkUnit: 'Hour' }), '2024-01-04 17:00', 'the larger wins: activity 12 h over project 4 h');
  eq(run({ ...split, f_InterruptNotLong: '4', f_InterruptNotLongUnit: 'Hour' }, { mode: 'allow', minChunk: 10, minChunkUnit: 'Hour' }), '2024-01-04 17:00', 'the larger wins: project 10 h over activity 4 h');
  // Spider writes the activity minimum as f_InterruptNotLong = Yes (the switch) + f_InterruptNotLongDur (help idh_taboper); a bare number = an older SchedMate source
  eq(run({ ...split, f_InterruptNotLong: 'Yes', f_InterruptNotLongDur: '10', f_InterruptNotLongUnit: 'Hour' }, { mode: 'allow' }), '2024-01-04 17:00', 'Spider form: Yes + Dur 10 h skips the 8 h Monday window');
  eq(run({ ...split, f_InterruptNotLong: 'No', f_InterruptNotLongDur: '10', f_InterruptNotLongUnit: 'Hour' }, { mode: 'allow' }), '2024-01-03 17:00', 'switch No: the duration is not applied');
  eq(run({ Split: 'No' }, { mode: 'allow', minChunk: 1, minChunkUnit: 'Hour' }), '2024-01-04 17:00', 'not a Split activity: continuous either way');
  eq(run(split, { mode: 'off', minChunk: 1, minChunkUnit: 'Hour' }), '2024-01-04 17:00', 'interruptions disabled: the minimum changes nothing');
  eq(run(split, { mode: 'restrict', restrictH: 8, minChunk: 4, minChunkUnit: 'Hour' }), '2024-01-03 17:00', 'restrict to 8 h with a 4 h minimum: the Monday window and the 8 h pause both pass');
  // the F69 option keeps the project minimum
  const p = SP.spiderToProject(file({ x: { Split: 'Yes' } })).project, o = IN.setOptions(p, { mode: 'allow', restrictH: 0, minChunk: 2, minChunkUnit: 'Day' }).project;
  eq(o.spiderSource.schedmate.interruptions, { mode: 'allow', restrictH: 0, minChunk: 2, minChunkUnit: 'Day' }, 'setOptions carries minChunk / minChunkUnit into the source');
  eq(IN.setOptions(p, { mode: 'allow', minChunk: 0, minChunkUnit: 'Week' }).project.spiderSource.schedmate.interruptions, { mode: 'allow', restrictH: 0 }, 'a zero minimum is not stored');
});

// ---------------------------------------------------------------- 2. work interruption stages in the leveller
// X = 4 h + 1 day lag + 4 h: the duration includes the lag (4 + 8 + 4 = 16 h). On CAL from Mon 08:00 the stages work Mon 08-12 and Tue 13-17 (the lag
// is 8 working hours: Mon 13-17 + Tue 08-12). ASSUMED: nothing works during a lag, so the resource is free for another activity.
t('stages: the resource is free during the lags; a conflicting piece moves the pattern to the earliest feasible start', () => {
  const st = stageRows('X', [[50, 1], [50, 0]]);
  const net = NW.networkFromSpider(file({ stages: st }));
  eq(net.tasks.find(q => q.code === 'X').stages.map(s => [s.pct, s.lag / (3600000 / net.unit) ]), [[50, 8], [50, 0]], 'the net carries the stages, the lag in units (1 day = 8 h)');
  // alone
  const alone = level(file({ stages: st, yh: 4, y: { StartDir: sd(2024, 1, 8, 8) } }));
  eq(span(alone.r, alone.xi), '2024-01-01 08:00 > 2024-01-02 17:00', 'alone: Mon 08:00 to Tue 17:00 (the lags are inside the duration)');
  eq(segs(alone.r.pieces[alone.xi]), ['01-01 08:00-12:00', '01-02 13:00-17:00'], 'two working pieces: Mon 08-12 and Tue 13-17');
  eq(alone.r.interruptions[alone.xi].map(g => [iso(g.from), iso(g.to), g.by, g.planned === true]), [['2024-01-01 12:00', '2024-01-02 13:00', [], true]], 'one planned interruption Mon 12:00 to Tue 13:00, no interrupter');
  // Y holds R1 on Monday afternoon: inside X's lag, so X is not delayed
  const inLag = level(file({ stages: st, yh: 4, y: { StartDir: sd(2024, 1, 1, 13) } }));
  eq(span(inLag.r, inLag.xi), '2024-01-01 08:00 > 2024-01-02 17:00', 'Y inside the lag (Mon 13-17): X keeps Mon 08:00, no delay');
  eq(inLag.r.delay[inLag.xi].kind, 'logic', 'no resource delay reason');
  // Y on Tuesday afternoon hits the second stage: earliest feasible start is Mon 13:00 (stage 1 Mon 13-17, lag Tue, stage 2 Wed 08-12)
  const hit = level(file({ stages: st, yh: 4, y: { StartDir: sd(2024, 1, 2, 13) } }));
  eq(span(hit.r, hit.xi), '2024-01-01 13:00 > 2024-01-03 12:00', 'Y on the second stage: X starts Mon 13:00 and finishes Wed 12:00');
  eq(segs(hit.r.pieces[hit.xi]), ['01-01 13:00-17:00', '01-03 08:00-12:00'], 'pieces Mon 13-17 and Wed 08-12');
  eq(hit.r.delay[hit.xi].kind + ' ' + hit.r.delay[hit.xi].blocker, 'resource Y', 'delay reason: R1 held by Y');
  // a booked span would have blocked it: the same X without stages is delayed past Y
  const plain = level(file({ yh: 4, y: { StartDir: sd(2024, 1, 1, 13) } }));
  eq(span(plain.r, plain.xi), '2024-01-02 08:00 > 2024-01-03 17:00', 'control: without stages X waits for Y');
  // option off: the stages are planned data, not levelling interruptions (ASSUMED); a Split flag does not make them movable
  const off = level(file({ x: { Split: 'Yes' }, stages: st, yh: 4, y: { StartDir: sd(2024, 1, 1, 13) }, sched: { mode: 'off' } }));
  eq(span(off.r, off.xi), '2024-01-01 08:00 > 2024-01-02 17:00', 'interruptions disabled: the planned stages still free the lag');
  // stages that cannot fit the duration are ignored
  const bad = NW.networkFromSpider(file({ stages: stageRows('X', [[50, 3], [50, 0]]) }));
  ok(!bad.tasks.find(q => q.code === 'X').stages, 'lags longer than the duration: no stage pattern');
  eq(NW.networkFromSpider(file({ stages: stageRows('X', [[100, 0]]) })).tasks.find(q => q.code === 'X').stages, undefined, 'one stage: nothing to interrupt');
});

// a stage whose share rounds to zero units works nothing: the pattern starts at the next stage, no crash
t('stages: a non-final stage that rounds to 0 units is skipped', () => {
  const l = level(file({ stages: stageRows('X', [[0.05, 1], [99.95, 0]]), yh: 4, y: { StartDir: sd(2024, 1, 8, 8) } }));
  ok(l.r.ok !== false, 'solves without a crash');
  eq(segs(l.r.pieces[l.xi]), ['01-02 08:00-12:00', '01-02 13:00-17:00'], 'the 8 h of work follow the 8 h lag: Tue');
});

// The stage Lag unit is read the same way by the minute net and the day-grid import: Hour (also when LagUnit is missing) | Day. X is 16 h = 2 days; a lag of 8 h or 1 day is one day.
t('stages: LagUnit Hour (default) and Day give the same lag in the minute net and on the day grid', () => {
  const one = (over) => stageRows('X', [[50, 1], [50, 0]]).map((r, k) => (k === 0 ? { ...r, ...over } : r));
  const cases = [['Day', one({})], ['Hour', one({ Lag: '8', LagUnit: 'Hour' })], ['missing', one({ Lag: '8', LagUnit: undefined })]];
  for (const [name, st] of cases) {
    const spj = file({ stages: st }), net = NW.networkFromSpider(spj), a = SP.spiderToProject(spj).project.activities.find(q => q.id === 'X');
    eq([net.tasks.find(q => q.code === 'X').stages[0].lag / (3600000 / net.unit), a.intr.stages[0].lag], [8, 1], 'LagUnit ' + name + ': 8 h in the net, 1 day on the day grid');
  }
});

// ---------------------------------------------------------------- 3. the day-grid shape of a levelled plan
// X 16 h Split around Y (Tue): Mon 8 h, pause Tue, Wed 8 h. The resource is used on Mon, Tue (by Y) and Wed: one unit a day, no overload.
t('levelled plan: usage books the working pieces, pieces feed the Gantt', () => {
  const spj = file({ x: { Split: 'Yes' }, sched: { mode: 'allow' } }), l = level(spj);
  const project = SP.spiderToProject(spj).project, day0 = Date.UTC(2024, 0, 1);
  const run = runSpiderLevel(project, { solved: { ok: true, res: l.r, variants: null, picked: null, optimised: null, augTF: null } });
  ok(run.ok, 'the run is accepted');
  const plan = levelledForApp(project, run, { day0 });
  eq(Array.from(plan.usage.R1.slice(0, 5)), [1, 1, 1, 0, 0], 'R1 usage Mon..Fri: X, Y, X');
  eq(plan.overloads, [], 'no false overload on the pause day');
  eq(plan.pieces && plan.pieces.X, [[0, 1], [2, 3]], 'X pieces in day indices (end exclusive): Mon and Wed');
  eq(plan.pieces && plan.pieces.Y, undefined, 'a continuous activity has no pieces entry');
  eq(IN.pieceGapsDays(plan, 'X'), [{ x0: 1, x1: 2 }], 'the Gantt cuts out Tuesday');
  eq(IN.pieceGapsDays(plan, 'Y'), [], 'nothing to cut for Y');
  // a plan without any interruption has no pieces key at all
  const flat = levelledForApp(project, runSpiderLevel(project, {}), { day0 });
  ok(!('pieces' in flat), 'no interruption, no pieces key (the plan keeps its shape)');
});

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
