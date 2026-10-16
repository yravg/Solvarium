// Spider risk model (help wave C), checked against the Spider help topics: Trigger (probability + states that add up to 100, one state at a time),
// Common risks (Start, Probability, Off schedule, risk periods with Lag, risk exceptions with O / ML / P duration, assigned to trigger states),
// Areas of the scatter diagram (parameters with conditions, Invert), Probability distribution (Detail, target value -> probability), Risk Gantt,
// Risk impact analysis (sensitivity vs impact = sensitivity x trigger probability). Hand-computed on a chain on a 7-day calendar, day 0 = 2024-07-15:
// A 5 wd [0,5) -> B 5 wd [5,10) -> C 5 wd [10,15), finish 15.
import * as E from '../src/engine/engine.js';
import * as S from '../src/analysis/risk/spiderRisk.js';
import * as MS from '../src/workspace/logic/mcSetup.js';
import { simulate } from '../src/analysis/risk/mc.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + (Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b} +/- ${tol}]`));

const H = 80, L = id => ({ id, type: 'FS', lag: 0 });
const act = (id, dur, preds, wbs) => ({ id, name: 'Act ' + id, dur, wbs, preds: preds.map(L), req: {}, cal: 'c7' });
const base = { key: 't', name: 't', unit: 'wd', horizon: H, defaultCal: 'c7', calendars: { c7: E.makeCalendar('c7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [], dayCost: 0,
  activities: [act('A', 5, [], 'P1'), act('B', 5, ['A'], 'P1 / S'), act('C', 5, ['B'], 'P2')] };
const sp = (o) => S.spiderOf({ spider: o });
const withF66 = (spider, events = []) => ({ ...base, ext: { F66: { events, ...(spider ? { spider } : {}) } } });
const OPTS = { iterations: 1000, seed: 7 };
const runOf = (p) => { const pl = MS.payloadOf(p); return simulate(pl.project, pl.cfg, OPTS); };
const wdf = (r) => r.finish[0].map(t => r.wdIdx[Math.min(t, r.wdIdx.length - 1)]);
const bits = (r, id) => { const n = r.events.length, j = r.events.findIndex(e => e.id === id); return Array.from({ length: r.iterations }, (_, i) => r.firedBits[i * n + j]); };
const evs = (spider) => S.compileEvents(sp(spider), base);
const brief = (l) => l.map(e => e.id + ':' + e.acts.join('+') + ':' + (Math.round(e.prob * 1e4) / 1e4) + (e.xg ? ':' + e.xg : '') + (e.req ? ':req ' + e.req : ''));

console.log('input checks');
eq(S.problems(sp({})), [], 'an empty block has no problem');
const R1 = { id: 'R1', name: 'Flood', start: '2024-07-20', prob: 40, off: false, mc: true };
const X1 = { id: 'X1', risk: 'R1', typeValue: '', o: 1, ml: 3, p: 5, lag: 0 };
eq(S.problems(sp({ risks: [{ ...R1, start: 'zz', prob: 120 }, { ...R1 }], periods: [{ id: 'P1', risk: 'R9', from: '2024-07-20', to: '2024-07-15' }], exceptions: [{ ...X1, risk: 'R9' }, { ...X1, id: 'X2', o: 4, ml: 3 }] })).map(p => p.key),
  ['start', 'risk_prob', 'risk_code', 'period_risk', 'period', 'exc_risk', 'exc_dur'], 'bad Start, probability over 100, duplicate code, period of an unknown risk and ending before it starts, exception with O > ML');
const T1 = { id: 'T1', name: 'Ground', prob: 50, states: [{ id: 'S1', name: 'Rock', prob: 60, acts: ['B'], o: 10, ml: 10, p: 10 }, { id: 'S2', name: 'Clay', prob: 40, acts: ['C'], o: 2, ml: 2, p: 2 }] };
eq(S.problems(sp({ triggers: [T1] })), [], 'states adding up to exactly 100: no problem (help: "must be equal to 100")');
eq(S.problems(sp({ triggers: [{ ...T1, states: [T1.states[0]] }] })).map(p => p.key), ['trigger_sum'], 'states adding up to 60: refused');
eq(S.problems(sp({ triggers: [{ ...T1, prob: 101 }, T1] })).map(p => p.key), ['trig_prob', 'trigger_code'], 'trigger probability over 100, duplicate trigger code');
eq(S.problems(sp({ areas: [{ id: 'AR1', params: [{ field: 'finish', cond: '<=', value: '' }] }] })).map(p => p.key), ['area_value'], 'an area parameter needs its target value');

console.log('triggers: exclusive states, P(state) = trigger % x state %');
eq(brief(evs({ triggers: [T1] })), ['T:T1:S1:B:30:X:T1', 'T:T1:S2:C:28.5714:X:T1'], 'trigger 50 %: Rock 0.5 x 0.6 = 30 %; Clay conditional on no Rock = 0.2 / (1 - 0.3) = 28.5714 % (its own chance 20 %)');
eq(brief(evs({ triggers: [{ id: 'T', prob: 100, states: [{ id: 'A1', prob: 50, acts: ['A'] }, { id: 'A2', prob: 50, acts: ['B'] }] }] })), ['T:T:A1:A:50:X:T', 'T:T:A2:B:100:X:T'], 'trigger 100 %, two halves: 50 % then 100 % of what is left');
eq(evs({ triggers: [{ ...T1, prob: 0 }] }), [], 'a trigger that never occurs adds no event');
ok(S.compileEvents(S.spiderOf({}), base).length === 0, 'no Spider risk objects: no events');
eq(S.triggerTable([T1]).map(r => [r.trigger, r.state, r.stateName, r.prob]), [['T1', 'S1', 'Rock', 60], ['T1', 'S2', 'Clay', 40]], 'description table: one row per state (code, name, probability)');

console.log('common risks: Start + Lag window, calendar exceptions');
const det = E.solveCPM(base), d0 = Date.parse('2024-07-15'), dayOf = iso => Math.floor((Date.parse(iso) - d0) / 864e5);
const hits = (risk, x) => S.exceptionHits(sp({ risks: [risk], exceptions: [x] }), base, det, dayOf, sp({ exceptions: [x] }).exceptions[0]);
eq(hits(R1, X1), ['B'], 'Start day 5, 3 days: window [5,8) hits B only (A ends on day 5)');
eq(hits(R1, { ...X1, lag: 3 }), ['B', 'C'], 'Lag 3 days moves the window to [8,11): B and C');
eq(hits(R1, { ...X1, typeValue: 'c7' }), ['B'], 'Value = calendar type c7: the activities on that calendar');
eq(hits(R1, { ...X1, typeValue: 'zz' }), [], 'another calendar type: nothing');
eq(hits({ ...R1, start: '' }, X1), [], 'a risk without a Start date has no window');
eq(brief(evs({ risks: [R1], exceptions: [X1] })), ['R:R1:X1:B:40'], 'a risk with a probability that no state holds occurs by itself with that probability');
eq(evs({ risks: [{ ...R1, mc: false }], exceptions: [X1] }), [], 'Perform Monte Carlo analysis off: the risk is left out');
eq(evs({ risks: [{ ...R1, prob: 0 }], exceptions: [X1] }), [], 'no probability and no state: nothing to draw');
eq(brief(evs({ risks: [{ ...R1, prob: 0 }], exceptions: [X1], triggers: [{ ...T1, states: [{ ...T1.states[0], risks: ['R1'] }, T1.states[1]] }] })),
  ['T:T1:S1:B:30:X:T1', 'T:T1:S2:C:28.5714:X:T1', 'R:R1:X1@T1:S1:B:100:req T:T1:S1'], 'a risk assigned to a state happens when the state is drawn (requires it, no draw of its own)');

console.log('Risk Gantt');
const gr = S.riskGanttRows(sp({ risks: [R1], periods: [{ id: 'P1', risk: 'R1', kind: 'cost', from: '2024-07-22', to: '2024-07-25', lag: 2 }], exceptions: [{ ...X1, lag: 1 }] }))[0];
eq([gr.from, gr.to, gr.bars.map(b => b.kind + ' ' + b.from + '..' + b.to)], ['2024-07-21', '2024-07-27', ['cost 2024-07-24..2024-07-27', 'exception 2024-07-21..2024-07-23']], 'row: period shifted by its Lag, exception from Start + Lag for its most likely days');
const rm = S.removeRisk(sp({ risks: [R1], periods: [{ id: 'P1', risk: 'R1' }], exceptions: [X1], triggers: [{ ...T1, states: [{ ...T1.states[0], risks: ['R1'] }] }] }), 'R1');
eq([rm.risks.length, rm.periods.length, rm.exceptions.length, rm.triggers[0].states[0].risks.length], [0, 0, 0, 0], 'deleting a risk deletes its periods and exceptions and takes it out of the states');

console.log('trigger diagram');
const dg = S.triggerDiagram(sp({ triggers: [{ id: 'A', prob: 50, states: [] }, { id: 'C', prob: 50, states: [] }, { id: 'Z', prob: 10, states: [] }] }), base);
eq([dg.nodes.map(n => n.id + n.col), dg.edges], [['A0', 'C1', 'Z0'], [{ from: 'A', to: 'C' }]], 'triggers on project activities A and C: one link A -> C through B; a trigger that is no activity has none');

console.log('risk impact: sensitivity vs impact');
const T2 = { id: 'T2', prob: 100, states: [{ id: 'S', prob: 100, acts: ['A'], o: 4, ml: 4, p: 4 }] };
const bySens = S.triggerImpact(sp({ triggers: [T1, T2] }), base);
eq(bySens.map(r => r.trigger + (r.state ? '/' + r.state : '')), ['T1', 'T1/S1', 'T1/S2', 'T2', 'T2/S'], 'ranked by sensitivity, each trigger followed by its states');
near(bySens[1].sens, 10, 1e-9, 'Rock: finish 25 against 15 = 10'); near(bySens[2].sens, 2, 1e-9, 'Clay: 17 against 15 = 2');
near(bySens[0].sens, 6.8, 1e-9, 'trigger bar: 0.6 x 10 + 0.4 x 2 = 6.8'); near(bySens[0].impact, 3.4, 1e-9, 'impact = sensitivity x trigger probability 50 % = 3.4');
near(bySens[1].impact, 5, 1e-9, 'Rock impact 10 x 0.5 = 5'); near(bySens[3].sens, 4, 1e-9, 'T2: A + 4 = 4'); near(bySens[3].impact, 4, 1e-9, 'T2 occurs always: impact 4');
eq(S.triggerImpact(sp({ triggers: [T1, T2] }), base, { measure: 'impact' }).filter(r => !r.state).map(r => r.trigger), ['T2', 'T1'], 'by impact T2 (4) comes before T1 (3.4)');
const rk = S.triggerImpact(sp({ risks: [{ ...R1, prob: 0 }], exceptions: [{ ...X1, ml: 3 }], triggers: [{ ...T1, states: [{ ...T1.states[0], risks: ['R1'] }, T1.states[1]] }] }), base).find(r => r.state === 'S1');
near(rk.sens, 13, 1e-9, 'Rock holding the flood risk: B + 10 + 3 = 13');
near(S.triggerImpact(sp({ triggers: [T1] }), base, { basis: 'p' }).find(r => r.state === 'S2').sens, 2, 1e-9, 'basis pessimistic reads P (2 here)');

console.log('areas of the scatter diagram');
const fake = { iterations: 4, wdIdx: Array.from({ length: 30 }, (_, i) => i), finish: [[3, 5, 7, 9]], cost: [10, 20, 30, 40] };
const a1 = S.areaResult(fake, { params: [{ field: 'finish', cond: '<=', value: 5 }] });
eq([a1.n, a1.prob, a1.points.length], [2, 0.5, 0], 'finish <= 5: iterations 3 and 5 = 0.5; one parameter: no scatter points');
const a2 = S.areaResult(fake, { params: [{ field: 'finish', cond: '<=', value: 5 }, { field: 'cost', cond: '>=', value: 20 }] });
eq([a2.n, a2.prob, a2.points.map(p => p.in ? 1 : 0)], [1, 0.25, [0, 1, 0, 0]], 'finish <= 5 and cost >= 20: only iteration 2; first parameter is X, second Y');
eq([a2.points[1].x, a2.points[1].y], [5, 20], 'point of iteration 2 = (5, 20)');
eq(S.areaResult(fake, { invert: true, params: [{ field: 'finish', cond: '<=', value: 5 }, { field: 'cost', cond: '>=', value: 20 }] }).prob, 0.75, 'Invert Area: the other three iterations');
eq(S.areaResult(fake, { params: [{ field: 'cost', cond: '>', value: 30 }] }).n, 1, 'strict condition: cost > 30 is only 40');

console.log('probability distribution window: target value');
const DI = await import('../src/workspace/logic/distribution.js');
eq(DI.meetProb([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5), 0.5, 'probability of meeting 5 (value <= 5) = 5 / 10');
eq(DI.meetProb([1, 2], ''), null, 'no target value: no probability');
eq(DI.meetProb([], 3), null, 'no samples: no probability');

console.log('engine wiring');
const ev0 = [{ id: 'E', acts: ['B'], prob: 50, o: 10, ml: 10, p: 10 }];
ok(JSON.stringify(MS.buildCfg(withF66(null, ev0))) === JSON.stringify(MS.buildCfg(withF66(S.EMPTY(), ev0))), 'an empty Spider risk block leaves the MC configuration byte-identical');
ok(runOf(withF66(null, ev0)).fingerprint === runOf(withF66(S.EMPTY(), ev0)).fingerprint, 'same run with and without an empty Spider block (fingerprint)');
const ex = { triggers: [{ id: 'T', prob: 100, states: [{ id: 'S1', prob: 50, acts: ['B'], o: 10, ml: 10, p: 10, risks: ['R1'] }, { id: 'S2', prob: 50, acts: ['C'], o: 2, ml: 2, p: 2 }] }],
  risks: [{ ...R1, prob: 0 }, { id: 'R2', name: 'Gale', start: '2024-07-25', prob: 100, mc: true }], exceptions: [{ ...X1, o: 3, ml: 3, p: 3 }, { id: 'X2', risk: 'R2', typeValue: '', o: 4, ml: 4, p: 4, lag: 0 }] };
const r = runOf(withF66(ex));
eq(r.events.map(e => e.id), ['T:T:S1', 'T:T:S2', 'R:R1:X1@T:S1', 'R:R2:X2'], 'events in order: states, then the risks');
const b1 = bits(r, 'T:T:S1'), b2 = bits(r, 'T:T:S2'), bR = bits(r, 'R:R1:X1@T:S1');
ok(b1.every((v, i) => !(v && b2[i])), 'the two states of one trigger never occur together');
ok(b1.every((v, i) => v + b2[i] === 1), 'trigger at 100 %, states adding to 100: exactly one state in every iteration');
near(b1.reduce((s, v) => s + v, 0) / 1000, 0.5, 0.06, 'Rock occurs in about half of 1000 iterations');
ok(bR.every((v, i) => v === b1[i]), 'the risk held by Rock occurs in exactly the iterations where Rock does');
eq([...new Set(wdf(r))].sort((a, b) => a - b), [21, 32], 'finish: Rock = 15 + 10 (B) + 3 (flood on B) + 4 (gale on C, always) = 32; Clay = 15 + 2 + 4 = 21');
const none = runOf(withF66({ triggers: [{ id: 'T', prob: 0, states: [{ id: 'S1', prob: 100, acts: ['B'], o: 10, ml: 10, p: 10 }] }] }, [{ id: 'E', acts: ['A'], prob: 50, o: 0, ml: 0, p: 0 }]));
eq([...new Set(wdf(none))], [15], 'trigger probability 0: the plan stays at 15');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
