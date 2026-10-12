// F72 line of balance engine (LOB-001..003): production rate, quantity per location, start / finish location-time lines, buffers between
// successive trades, rate matching and the balance quantities at a scrub date. Pure logic, hand-computed.
//
// The case: 3 trades x 5 locations (control points 100..500 from X 0, so each location is 100 wide).
//   A  five segments of 5 days, one per location: start 0 5 10 15 20, finish 5 10 15 20 25        rate 500 / 25 = 20 per day
//   B  one continuous segment X 0 -> 500, day 7 -> 32:  enters location j on 7 + 5 (j-1), leaves on 7 + 5 j   rate 20 per day
//   C  five segments of 2 days, start 14 16 18 20 22, finish 16 18 20 22 24                       rate 500 / 10 = 50 per day
// Buffer = start of the successor in a location - finish of the leader in it.
//   A -> B  2 2 2 2 2        (equal rates: parallel lines, the buffer never moves)
//   B -> C  2 -1 -4 -7 -10   (C is faster and catches B up: the minimum is in the last location)
// Real Spider exports do not carry the chart set-up (the LOB diagram options are GUI-only, Spider PRD 11.2), so there is no gate on them.
//
// Usage: npm run test:lob-balance
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { setupOf, lobModel } from '../src/workspace/logic/lob.js';
import { locationsOf, tradesOf, locationTable, bufferRows, balanceAt, lobBalance } from '../src/workspace/logic/lobBalance.js';
import { lobScene } from '../src/workspace/logic/lob.js';
import { tick } from '../src/analysis/timecost/playback.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };

const seg = (id, series, x1, x2, t1, t2, extra = {}) => ({ id, name: id, series, x1, x2, t1, t2, dur: t2 - t1, color: '#000', line: 'solid', ...extra }); // dur = working days (7-day week: the elapsed days)
const A = [0, 1, 2, 3, 4].map(j => seg('A' + (j + 1), 'A', 100 * j, 100 * (j + 1), 5 * j, 5 * (j + 1)));
const B = [seg('B', 'B', 0, 500, 7, 32)];
const C = [0, 1, 2, 3, 4].map(j => seg('C' + (j + 1), 'C', 100 * j, 100 * (j + 1), 14 + 2 * j, 16 + 2 * j));
const model = { segments: [...C, ...B, ...A], points: [100, 200, 300, 400, 500].map(x => ({ x, caption: '' })), axis: { xmin: 0, xmax: 500 } };

// ---- locations (stages along the location axis)
const locs = locationsOf(model);
eq(locs.map(l => [l.lo, l.hi]), [[0, 100], [100, 200], [200, 300], [300, 400], [400, 500]], 'LOB: five locations between the control points, from the axis minimum');
eq(locationsOf({ segments: [], points: [], axis: { xmin: 10, xmax: 90 } }).map(l => [l.lo, l.hi]), [[10, 90]], 'LOB: no control points = one location over the whole axis');

// ---- trades: order, quantity, busy time, production rate
const trades = tradesOf(model);
eq(trades.map(t => [t.series, t.qty, t.time, t.rate, t.first, t.last]), [['A', 500, 25, 20, 0, 25], ['B', 500, 25, 20, 7, 32], ['C', 500, 10, 50, 14, 24]], 'LOB: trades in order of first work; rate = quantity / busy time');
eq(tradesOf({ ...model, segments: [seg('p', 'P', 0, 100, 0, 10), seg('q', 'P', 100, 200, 5, 15)] })[0].time, 15, 'LOB: busy time is the union of the segments (two crews overlapping 5 days = 15, not 20)');
eq(tradesOf({ ...model, segments: [seg('f', 'F', 0, 100, 0, 10, { free: true })] }), [], 'LOB: decoupled free blocks are not trades');

// ---- quantity and start / finish per location
const tab = locationTable(model, locs);
eq(tab.A.map(c => [c.qty, c.start, c.finish]), [[100, 0, 5], [100, 5, 10], [100, 10, 15], [100, 15, 20], [100, 20, 25]], 'LOB: A start and finish line per location');
eq(tab.B.map(c => [c.qty, c.start, c.finish]), [[100, 7, 12], [100, 12, 17], [100, 17, 22], [100, 22, 27], [100, 27, 32]], 'LOB: one continuous segment is cut at the location edges (linear in time)');
eq(tab.C.map(c => [c.qty, c.start, c.finish]), [[100, 14, 16], [100, 16, 18], [100, 18, 20], [100, 20, 22], [100, 22, 24]], 'LOB: C start and finish line per location');
eq(tab.B.map(c => [c.xStart, c.xFinish]), [[0, 100], [100, 200], [200, 300], [300, 400], [400, 500]], 'LOB: the lines run from the entry edge to the exit edge of each location');

// ---- buffers and rate matching
const bf = bufferRows(trades, tab, { buffer: 0 });
eq(bf.map(p => [p.from, p.to]), [['A', 'B'], ['B', 'C']], 'LOB: buffers are between successive trades');
eq(bf[0].gaps, [2, 2, 2, 2, 2], 'LOB: A -> B buffer in every location');
eq([bf[0].min, bf[0].minAt, bf[0].relation, bf[0].shift], [2, 0, 'parallel', -2], 'LOB: equal rates stay parallel; to a zero buffer B could start 2 days earlier');
eq(bf[1].gaps, [2, -1, -4, -7, -10], 'LOB: B -> C buffer shrinks to a clash');
eq([bf[1].min, bf[1].minAt, bf[1].max, bf[1].relation, bf[1].shift], [-10, 4, 2, 'converging', 10], 'LOB: C catches B in the last location; C must start 10 days later for a zero buffer');
eq(bufferRows(trades, tab, { buffer: 2 })[1].shift, 12, 'LOB: a 2-day target buffer needs 12 days');
eq([bf[1].matchRate, bf[1].matchDays], [20, 25], 'LOB: rate matching: C at the rate of B (20 a day) takes 500 / 20 = 25 days, after which the buffer is constant');
eq(bufferRows(trades, tab, { buffer: 0 })[1].ratio, 2.5, 'LOB: C is 2.5 times as fast as B');
eq(bufferRows([trades[0], { ...trades[2], series: 'Z' }], { A: tab.A, Z: tab.C }, {})[0].relation, 'converging', 'LOB: trades are matched by name, not by array index');

// ---- balance quantities at a scrub date
const b18 = balanceAt(model, locs, 18);
eq(b18.trades.map(t => [t.series, t.done, t.remaining, t.pct]), [['A', 360, 140, 72], ['B', 220, 280, 44], ['C', 200, 300, 40]], 'LOB: quantities done / remaining at day 18');
eq(b18.trades.map(t => t.byLoc), [[100, 100, 100, 60, 0], [100, 100, 20, 0, 0], [100, 100, 0, 0, 0]], 'LOB: ... and per location');
eq(b18.leads, [{ from: 'A', to: 'B', qty: 140 }, { from: 'B', to: 'C', qty: 20 }], 'LOB: quantity buffer = leader done - follower done');
eq(balanceAt(model, locs, 0).trades.map(t => t.done), [0, 0, 0], 'LOB: nothing done at day 0');
eq(balanceAt(model, locs, 99).trades.map(t => [t.done, t.pct]), [[500, 100], [500, 100], [500, 100]], 'LOB: everything done after the last finish');

// ---- directions, points, edges
const rev = { segments: [seg('R', 'R', 500, 0, 0, 10), seg('P', 'P', 250, 250, 3, 6)], points: model.points, axis: model.axis };
const rl = locationTable(rev, locs);
eq(rl.R.map(c => [c.qty, c.start, c.finish]), [[100, 8, 10], [100, 6, 8], [100, 4, 6], [100, 2, 4], [100, 0, 2]], 'LOB: a segment against the axis enters the high end first');
eq([rl.R[4].xStart, rl.R[4].xFinish], [500, 400], 'LOB: its line goes from the high edge to the low edge of the location');
eq(balanceAt(rev, locs, 5).trades.find(t => t.series === 'R').byLoc, [0, 0, 50, 100, 100], 'LOB: at day 5 the front of the reverse trade stands at x 250');
eq(rl.P.map(c => c && [c.qty, c.start, c.finish]), [null, null, [0, 3, 6], null, null], 'LOB: a zero-length block sits in the location holding its X');
eq(locationTable({ ...model, segments: [seg('E', 'E', 0, 100, 0, 5)] }, locs).E.map(c => c && c.qty), [100, null, null, null, null], 'LOB: touching a boundary is not work in the next location');

// ---- locations reach the axis maximum: work after the last control point is a location of its own (the points are captions on the axis)
{
  const tail = { segments: [seg('a1', 'A', 0, 1000, 0, 10), seg('a2', 'A', 1000, 2000, 10, 20), seg('a3', 'A', 2000, 3000, 20, 30)], points: [{ x: 1000, caption: '' }, { x: 2000, caption: '' }], axis: { xmin: 0, xmax: 3000 } };
  const tl = locationsOf(tail), tt = locationTable(tail, tl), tb = balanceAt(tail, tl, 99).trades[0];
  eq(tl.map(l => [l.lo, l.hi, l.name]), [[0, 1000, 'L1'], [1000, 2000, 'L2'], [2000, 3000, 'L3']], 'LOB: a control point below the axis maximum leaves a last location up to the maximum');
  eq(tt.A.map(c => c && [c.qty, c.start, c.finish]), [[1000, 0, 10], [1000, 10, 20], [1000, 20, 30]], 'LOB: ... with its own start and finish line');
  eq([tb.byLoc, tb.done, tb.byLoc.reduce((a, b) => a + b, 0)], [[1000, 1000, 1000], 3000, 3000], 'LOB: the quantity per location adds up to the quantity done');
  const mid = { segments: [seg('x', 'A', 0, 300, 0, 9), seg('y', 'B', 0, 300, 3, 12)], points: [{ x: 100, caption: '' }, { x: 200, caption: '' }], axis: { xmin: 0, xmax: 300 } };
  const ml = locationsOf(mid), mb = balanceAt(mid, ml, 99).trades;
  eq([ml.length, mb.map(t => t.byLoc.reduce((a, b) => a + b, 0)), tradesOf(mid).map(t => t.qty), bufferRows(tradesOf(mid), locationTable(mid, ml)).map(p => p.gaps)], [3, [300, 300], [300, 300], [[0, 0, 0]]], 'LOB: the buffers cover the whole axis too');
}

// ---- production rate = quantity per WORKING day (the slope of lob.js seg.rate), on a 5-day week the weekend is not busy time
{
  const wk = { segments: [seg('w1', 'P', 0, 1000, 0, 12, { dur: 10 }), seg('w2', 'P', 1000, 2000, 14, 26, { dur: 10 })], points: [], axis: { xmin: 0, xmax: 2000 } };
  eq(tradesOf(wk).map(t => [t.qty, t.time, t.rate]), [[2000, 20, 100]], 'LOB: two 10-working-day blocks of 1000 over 12 elapsed days each = 100 per working day, not 83.3');
  const H = 60, wk5 = [1, 1, 1, 1, 1, 0, 0], a = (id, preds) => ({ id, name: id, dur: 10, preds, req: {}, cal: 'c', team: 'P' });
  const project = { key: 'x', name: 'LOB', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk5, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: [a('P1', []), a('P2', [{ id: 'P1', type: 'FS', lag: 0 }])] };
  const ext = { F72: { fields: { xs: { values: { P1: 0, P2: 1000 } }, xf: { values: { P1: 1000, P2: 2000 } }, team: { text: true, values: { P1: 'P', P2: 'P' } } }, series: 'team', xMin: 0, xMax: 2000, points: [] } };
  const m = lobModel(project, E.solveCPM(project), setupOf(ext), ext, {});
  eq([tradesOf(m)[0].rate, m.segments[0].rate], [100, 100], 'LOB: on a real 5-day plan the trade rate equals the slope of its blocks');
}

// ---- deterministic: input order does not matter, same input same bytes
const shuffled = { ...model, segments: [...A, ...C, ...B].reverse() };
eq(JSON.stringify(lobBalance(shuffled, { day: 18, buffer: 2 })), JSON.stringify(lobBalance(model, { day: 18, buffer: 2 })), 'LOB: deterministic, independent of segment order');
eq(lobBalance({ segments: [], points: [], axis: { xmin: 0, xmax: 1 } }, { day: 3 }).trades, [], 'LOB: an empty chart gives empty rows');

// ---- from a real plan: project -> CPM -> lobModel -> balance (the way the window calls it)
{
  const H = 300, wk7 = [1, 1, 1, 1, 1, 1, 1];
  const act = (id, dur, preds = []) => ({ id, name: 'Act ' + id, dur, preds, req: {}, cal: 'c' });
  const P = (id, type = 'FS', lag = 0) => ({ id, type, lag });
  const acts = [
    ...[1, 2, 3, 4, 5].map(j => act('A' + j, 5, j > 1 ? [P('A' + (j - 1))] : [])),
    act('B', 25, [P('A1', 'FS', 2)]),
    ...[1, 2, 3, 4, 5].map(j => act('C' + j, 2, j > 1 ? [P('C' + (j - 1))] : [P('A1', 'FS', 9)])),
  ];
  const project = { key: 'x', name: 'LOB', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts };
  const xs = {}, xf = {}, team = {};
  [1, 2, 3, 4, 5].forEach(j => { xs['A' + j] = xs['C' + j] = 100 * (j - 1); xf['A' + j] = xf['C' + j] = 100 * j; team['A' + j] = 'A'; team['C' + j] = 'C'; });
  xs.B = 0; xf.B = 500; team.B = 'B';
  const ext = { F72: { fields: { xs: { values: xs }, xf: { values: xf }, team: { text: true, values: team } }, series: 'team', xMin: 0, xMax: 500, points: [100, 200, 300, 400, 500].map(x => ({ x, caption: 'L' + x / 100 })) } };
  const plan = E.solveCPM(project), setup = setupOf(ext);
  const m = lobModel(project, plan, setup, ext, {});
  const r = lobBalance(m, { day: 18, buffer: 0 });
  eq(r.locations.map(l => l.name), ['L1', 'L2', 'L3', 'L4', 'L5'], 'LOB: location names come from the control point captions');
  eq(r.trades.map(t => [t.series, t.rate, t.done]), [['A', 20, 360], ['B', 20, 220], ['C', 50, 200]], 'LOB: the plan the Gantt shows gives the same lines and quantities');
  eq(r.pairs.map(p => [p.min, p.shift]), [[2, -2], [-10, 10]], 'LOB: ... and the same buffers');
  // the scene draws the balance lines only when asked: start and finish line per trade
  const plain = lobScene(m, { width: 900, height: 560 }), withB = lobScene(m, { width: 900, height: 560, balance: r });
  eq([plain.lines.filter(l => l.kind === 'balance').length, withB.lines.filter(l => l.kind === 'balance').length], [0, 3 * 2 * 4], 'LOB: the balance lines are opt-in; 3 trades x (start + finish) x 4 joins of 5 locations');
  eq(plain.lines.length + 24, withB.lines.length, 'LOB: nothing else in the scene changes');
  ok(setupOf({ F72: { balance: true, buffer: '3' } }).balance === true && setupOf({ F72: { balance: true, buffer: '3' } }).buffer === 3, 'LOB: setup carries the balance switch and the target buffer');
  eq([setupOf(null).balance, setupOf(null).buffer, setupOf({ F72: { buffer: -4 } }).buffer, setupOf({ F72: { balance: 'yes' } }).balance], [false, 0, 0, false], 'LOB: off and 0 by default; a bad value is dropped');
}

// ---- LOB-002: the "time per second" rate. The shared clock adds the chosen days each second and stops at the end (the window's select: 1, 7, 14, 30).
eq([tick(0, 100, 14), tick(14, 100, 14), tick(90, 100, 14), tick(0, 100, 1), tick(0, 100, 30)], [14, 28, 100, 1, 30], 'LOB-002: time per second = days added per tick, clamped to the last day');

console.log('test-lob-balance: ' + n + ' checks passed');
