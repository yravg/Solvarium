// Spider risk model (help wave C): common risks (Start, risk periods, risk exceptions, Off schedule), triggers with states (diagram, description
// table, compiled into MC events), user-defined areas with conditions, distribution table, trigger-state impact, Risk Gantt snapshot.
// Hand-computed on a 3-activity chain on a 7-day calendar, day 0 = 2024-07-15: A 5 wd [0,5) -> B 5 wd [5,10) -> C 5 wd [10,15), finish 15.
import * as E from '../src/engine/engine.js';
import * as S from '../src/analysis/risk/spiderRisk.js';
import * as MS from '../src/workspace/logic/mcSetup.js';
import { simulate } from '../src/analysis/risk/mc.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + (Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b} +/- ${tol}]`));

const H = 80, L = id => ({ id, type: 'FS', lag: 0 });
const act = (id, dur, preds, wbs, req) => ({ id, name: 'Act ' + id, dur, wbs, preds: preds.map(L), req: req || {}, cal: 'c7' });
const base = { key: 't', name: 't', unit: 'wd', horizon: H, defaultCal: 'c7', calendars: { c7: E.makeCalendar('c7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [{ id: 'CR', name: 'Crew', cap: 5, rate: 1 }], dayCost: 0,
  activities: [act('A', 5, [], 'P1'), act('B', 5, ['A'], 'P1 / S', { CR: 1 }), act('C', 5, ['B'], 'P2')] };
const det = E.solveCPM(base), D0 = '2024-07-15';
const ctx = { det, dayOf: iso => Math.floor((Date.parse(iso) - Date.parse(D0)) / 864e5) };
const ev = (id, acts, extra) => ({ id, acts, prob: 50, o: 1, ml: 2, p: 3, cost: 0, ...extra });
const E1 = ev('E1', ['A']), E2 = ev('E2', ['B', 'C']), E3 = ev('E3', ['C'], { cost: 100 });
const sp = (o) => S.spiderOf({ spider: o });
const ids = (l) => l.map(e => e.id + ':' + e.acts.join('+'));
const withF66 = (spider, events = []) => ({ ...base, ext: { F66: { events, ...(spider ? { spider } : {}) } } });
const OPTS = { iterations: 1000, seed: 7 };
const runOf = (p) => { const pl = MS.payloadOf(p); return simulate(pl.project, pl.cfg, OPTS); };

console.log('common risks');
const none = [E1, E2, E3];
ok(S.applyCommon(none, sp({}).common, ctx) === none, 'no common risk set: the very same event array (a run is byte for byte the run it was)');
eq(ids(S.applyCommon(none, sp({ common: { start: '2024-07-20' } }).common, ctx)), ['E2:B+C', 'E3:C'], 'Start day 5: A ends on day 5, so E1 (A only) is dropped, B and C stay');
eq(ids(S.applyCommon(none, sp({ common: { start: '2024-07-25' } }).common, ctx)), ['E2:C', 'E3:C'], 'Start day 10: B ends on day 10 and is dropped from E2');
eq(ids(S.applyCommon(none, sp({ common: { periods: [{ id: 'P', from: '2024-07-25', to: '2024-07-29', events: ['E2'] }] } }).common, ctx)), ['E1:A', 'E2:C', 'E3:C'], 'risk period days 10..14 for E2 only: E2 keeps C, the others are not limited');
eq(ids(S.applyCommon(none, sp({ common: { periods: [{ id: 'P', from: '2024-07-15', to: '2024-07-19' }] } }).common, ctx)), ['E1:A'], 'a period with no events named limits every event: only A lies in days 0..4');
eq(ids(S.applyCommon(none, sp({ common: { exceptions: [{ id: 'X', from: '2024-07-15', to: '2024-07-19' }] } }).common, ctx)), ['E2:B+C', 'E3:C'], 'risk exception days 0..4: A lies wholly inside, E1 loses its only activity');
eq(ids(S.applyCommon(none, sp({ common: { exceptions: [{ id: 'X', from: '2024-07-20', to: '2024-07-24', events: ['E2'] }] } }).common, ctx)), ['E1:A', 'E2:C', 'E3:C'], 'exception for E2 on days 5..9 removes B from E2 only');
const off = S.applyCommon(none, sp({ common: { offSchedule: ['E3'] } }).common, ctx).find(e => e.id === 'E3');
eq([off.o, off.ml, off.p, off.cost, off.prob], [0, 0, 0, 100, 50], 'Off schedule: no duration, the cost and the probability stay');

console.log('input checks');
eq(S.problems(sp({ common: { start: 'zz', periods: [{ id: 'P', from: '2024-07-20', to: '2024-07-15' }] } })).map(p => p.key), ['start', 'period'], 'bad Start, period ending before it starts');
const T1 = { id: 'T1', name: 'Ground', states: [{ id: 'S1', name: 'Rock', prob: 50, acts: ['B'], o: 10, ml: 10, p: 10, cost: 7 }, { id: 'S2', name: 'Clay', prob: 30, acts: ['C'], o: 2, ml: 2, p: 2 }] };
eq(S.problems(sp({ triggers: [T1] })), [], 'a good trigger has no problem');
eq(S.problems(sp({ triggers: [{ ...T1, states: [...T1.states, { id: 'S3', prob: 40, acts: [] }] }, T1] })).map(p => p.key), ['trigger_sum', 'state_acts', 'trigger_code'], 'states add up to 120 %, a state without activities, a duplicate code');

console.log('triggers');
eq(S.triggerEvents([T1]).map(e => [e.id, e.prob, e.acts.join(), e.ml]), [['T:T1:S1', 50, 'B', 10], ['T:T1:S2', 30, 'C', 2]], 'each state becomes one risk event (percent, its activities and values)');
eq(S.triggerTable([T1]).map(r => [r.trigger, r.state, r.stateName, r.prob]), [['T1', 'S1', 'Rock', 50], ['T1', 'S2', 'Clay', 30]], 'description table: one row per state');
const dg = S.triggerDiagram([T1]);
eq([dg.nodes.length, dg.edges.length, dg.nodes.filter(n => n.kind === 'state').map(n => n.label)], [3, 4, ['Rock 50%', 'Clay 30%']], 'diagram: 1 trigger + 2 states, edges trigger->state (2) and state->activity (2)');

console.log('engine wiring');
const ev0 = [{ id: 'E', acts: ['B'], prob: 50, o: 10, ml: 10, p: 10 }];
ok(JSON.stringify(MS.buildCfg(withF66(null, ev0))) === JSON.stringify(MS.buildCfg(withF66(S.EMPTY(), ev0))), 'an empty Spider risk block leaves the MC configuration byte-identical');
ok(runOf(withF66(null, ev0)).fingerprint === runOf(withF66(S.EMPTY(), ev0)).fingerprint, 'same run with and without an empty Spider block (fingerprint)');
const pl = MS.payloadOf(withF66({ triggers: [T1] }));
ok(pl.ok && pl.cfg.events.length === 2 && pl.cfg.events[0].prob === 0.5, 'a trigger state reaches the run as an event (probability as a fraction)');
const r = simulate(pl.project, pl.cfg, OPTS);
const imp = S.triggerImpact(r, [T1]);
eq(imp.map(x => x.id), ['T:T1:S1', 'T:T1:S2'], 'impact ranked: Rock (10 wd) before Clay (2 wd)');
near(imp[0].delta, 10, 0.5, 'Rock fired adds about 10 wd (the independent Clay draw blurs it a little)');
near(imp[1].delta, 2, 0.8, 'Clay fired adds about 2 wd');
near(imp[0].share, 0.5, 0.06, 'Rock fires in about half of 1000 iterations');
const T2 = { id: 'T2', states: [T1.states[0]] }, one = S.triggerImpact(runOf(withF66({ triggers: [T2] })), [T2])[0];
near(one.delta, 10, 1e-9, 'Rock alone: exactly 10 wd (mean with 25, without 15)');
near(one.withoutMean, 15, 1e-9, 'without Rock the finish is the deterministic 15 wd'); near(one.p80Delta, 10, 1e-9, 'P80 shifts by exactly 10 wd');
const started = MS.payloadOf(withF66({ common: { start: '2024-07-25' }, triggers: [T1] }));
eq(started.cfg.events.map(e => e.id + ':' + e.acts.join()), ['T:T1:S2:C'], 'Start day 10 through buildCfg: the Rock state (B, ends day 10) is gone, Clay stays');

console.log('areas, distributions, Risk Gantt');
const areas = [{ id: 'A1', name: 'Phase 1', wbs: 'P1' }, { id: 'A2', name: 'Name C', text: 'act c' }, { id: 'A3', name: 'Crew', resource: 'CR' }, { id: 'A4', name: 'Long and P2', wbs: 'P2', minDur: 6 }];
eq(areas.map(a => S.areaMembers(base, a).map(x => x.id).join('')), ['AB', 'C', 'B', ''], 'conditions: WBS prefix (P1 includes P1 / S), name text, resource, WBS with a minimum duration');
const rows = S.areaRows(r, base, areas);
eq(rows.map(x => [x.id, x.n]), [['A1', 2], ['A2', 1], ['A3', 1], ['A4', 0]], 'area table member counts');
eq(rows[0].events, ['T:T1:S1'], 'area P1 is touched by the Rock event only (B is in P1)');
const dr = S.distRows({ X: { o: 2, ml: 4, p: 6, dist: 'tri' } })[0];
near(dr.mean, 4, 0.05, 'symmetric triangle 2/4/6: mean 4'); near(dr.p50, 4, 0.05, 'median 4'); ok(dr.p10 < 4 && dr.p90 > 4 && dr.p10 > 2 && dr.p90 < 6, 'P10 and P90 inside the range');
const g = S.createRiskGantt([{ id: 'A', crit: 1 }], '2026-10-15');
eq([g.rows.length, g.at], [1, '2026-10-15'], 'Risk Gantt create keeps a stamped copy of the rows');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
