// Independent hand computation for the macOS arm64 verifier (docs/qa/mac-arm64-engine.md). One 7-activity network with FS, SS and FF
// links with lags, two calendars (Mon-Fri and 7-day) and one resource, worked out on paper from the engine's documented rules, then
// compared with solveCPM and with the COM-003 sandbox (repro pack round trip, whole and driving scope). Not part of CI.
//
// Rules used on paper (engine.js): day 0 is a Monday; F / LF are exclusive end days; a lag counts working days of the PREDECESSOR's
// calendar after its finish (FS), or after its start (SS / FF-from-finish); a start snaps forward to a working day of the
// activity's own calendar; FF asks for the minimal start whose finish is not earlier than (pred finish + lag); TF is the number of
// working days of the activity's own calendar between early and late start.
//
// Calendars: W = Mon-Fri (days 0-4, 7-11, 14-18, ...), S = 7 days. Resource R holds 1.
//   A  W  dur 4                          B  S  dur 3  A FS+2        C  W  dur 5  A SS+1
//   D  S  dur 4  B FF+1                  E  W  dur 2  C FS, B FS    F  W  dur 3  D FF, E FS+1
//   G  S  dur 2  F FS
//   Demand 1 R on B and D (C never runs beside them).
//
//   node scripts/test-mac-handcalc.mjs
import { makeCalendar, solveCPM } from '../src/engine/engine.js';
import { buildReproPack, openInSandbox } from '../src/community/repro.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const H = 160;
const calendars = { W: makeCalendar('W', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, H), S: makeCalendar('S', '7 days', [1, 1, 1, 1, 1, 1, 1], 0, H) };
const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
const act = (id, cal, dur, preds = [], req = {}) => ({ id, name: id, cal, dur, preds, req, crash: null });
const project = {
  key: 'custom', name: 'hand', unit: 'd', horizon: H, defaultCal: 'W', calendars,
  resources: [{ id: 'R', name: 'R', cap: 1 }],
  activities: [
    act('A', 'W', 4), act('B', 'S', 3, [L('A', 'FS', 2)], { R: 1 }), act('C', 'W', 5, [L('A', 'SS', 1)]),
    act('D', 'S', 4, [L('B', 'FF', 1)], { R: 1 }), act('E', 'W', 2, [L('C'), L('B')]),
    act('F', 'W', 3, [L('D', 'FF', 0), L('E', 'FS', 1)]), act('G', 'S', 2, [L('F')]),
  ],
  dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
};

// hand values: [ES, EF, LS, LF, TF]
const HAND = {
  A: [0, 4, 0, 4, 0], B: [8, 11, 8, 11, 0], C: [1, 8, 4, 11, 3], D: [8, 12, 15, 19, 7],
  E: [11, 15, 11, 15, 0], F: [16, 19, 16, 19, 0], G: [19, 21, 19, 21, 0],
};
const HAND_FINISH = 21, HAND_CRIT = 'A,B,E,F,G', HAND_OVERLOAD = [8, 9, 10];
const KEYS = ['ES', 'EF', 'LS', 'LF', 'TF'];

console.log('solveCPM against the hand computation');
const r = solveCPM(project);
ok(r.ok !== false, 'network solves');
for (const id of Object.keys(HAND)) ok(KEYS.every((k, i) => r[k][id] === HAND[id][i]), id + ' hand ' + HAND[id].join('/') + ' engine ' + KEYS.map(k => r[k][id]).join('/'));
ok(r.makespan === HAND_FINISH, 'finish ' + HAND_FINISH + ' (engine ' + r.makespan + ')');
ok([...r.critical].sort().join(',') === HAND_CRIT, 'critical ' + HAND_CRIT + ' (engine ' + [...r.critical].sort().join(',') + ')');

console.log('one resource: unlevelled load from the engine dates, against the days found on paper');
{
  const load = new Map();
  for (const a of project.activities) for (let t = r.ES[a.id]; t < r.EF[a.id]; t++) if (calendars[a.cal].isWork[t]) load.set(t, (load.get(t) || 0) + (a.req.R || 0));
  const over = [...load].filter(([, u]) => u > 1).map(([t]) => t).sort((x, y) => x - y);
  ok(over.join() === HAND_OVERLOAD.join(), 'R (capacity 1) is overloaded on days ' + HAND_OVERLOAD + ' (engine dates give ' + over + ')');
}

console.log('COM-003 sandbox, whole project');
{
  const pack = buildReproPack(project), sb = openInSandbox(pack), id = (a) => 'A' + (project.activities.findIndex(x => x.id === a) + 1);
  ok(sb.same && pack.sameAsSource, 'sandbox result hash equals the poster\'s and the source numbers');
  ok(Object.keys(HAND).every(a => KEYS.every((k, i) => sb.cpm[k][id(a)] === HAND[a][i])), 'sandbox ES / EF / LS / LF / TF equal the hand values on all 7 activities');
  ok(pack.finish === HAND_FINISH && pack.counts.resources === 1 && pack.counts.calendars === 2, 'pack finish ' + pack.finish + ', 1 resource, 2 calendars');
}

console.log('COM-003 sandbox, driving scope to G (hand: the chain A, B, E, F, G; the links from C and D are cut)');
{
  const pack = buildReproPack(project, { scope: 'driving', target: 'G' }), sb = openInSandbox(pack);
  ok(pack.counts.activities === 5 && pack.counts.cutLinks === 2, 'driving pack has 5 activities and 2 cut links (got ' + pack.counts.activities + ' / ' + pack.counts.cutLinks + ')');
  const map = ['A', 'B', 'E', 'F', 'G'], ids = (i) => 'A' + (i + 1);
  ok(sb.cpm.makespan === HAND_FINISH, 'driving sandbox finish ' + sb.cpm.makespan + ' equals the full network finish ' + HAND_FINISH);
  ok(map.every((a, i) => sb.cpm.ES[ids(i)] === HAND[a][0] && sb.cpm.EF[ids(i)] === HAND[a][1]), 'driving sandbox ES / EF equal the hand values');
}

// ---- PLG-030..033: a priority.rule run in the worker host decides a resource-levelled plan. Second network, worked on paper.
// airl (engine.js) takes the first activity of the list whose predecessors are placed, finds its precedence start, and pushes it to
// the first start from which every working day of its own calendar has the resource free. R holds 1; X and Y both need 1.
//   P  W  dur 2                         X  W  dur 3  R1  P FS+1           Y  S  dur 6  R1  P FS+1
//   Z  W  dur 2  X FF+1, Y FS           T  S  dur 2  Z SS+1
// Order X before Y: P 0-2; X starts 3 on days 3,4,7 (F 8); Y needs 6 free days: 3,4 and 7 are taken, first fit is 8 (days 8-13, F 14);
//   Z: FF from X (finish >= 9, so start >= 7) and FS from Y (14), starts 14, days 14,15 (F 16); T: SS+1 working day of Z, starts 15 (F 17). Finish 17.
// Order Y before X: P 0-2; Y starts 3 (days 3-8, F 9); X needs 3 working days free: first fit starts 9 (days 9,10,11, F 12);
//   Z: FF from X (finish >= 15, so start >= 11) and FS from Y (9), starts 11, days 11,14 (F 15); T starts 12, F 14. Finish 15.
console.log('PLG-030..033 priority rule in the worker host against a hand-levelled plan');
{
  const { runRule, ruleHash } = await import('../src/plugins/engineHost.js');
  const { orderOf, scheduleInput } = await import('../src/plugins/rulePoints.js');
  const { airl } = await import('../src/engine/engine.js');
  const { nodeRuleWorker } = await import('./lib-rule-worker.mjs');
  const net = {
    key: 'custom', name: 'hand2', unit: 'd', horizon: H, defaultCal: 'W', calendars, resources: [{ id: 'R', name: 'R', cap: 1 }],
    activities: [
      act('P', 'W', 2), act('X', 'W', 3, [L('P', 'FS', 1)], { R: 1 }), act('Y', 'S', 6, [L('P', 'FS', 1)], { R: 1 }),
      act('Z', 'W', 2, [L('X', 'FF', 1), L('Y')]), act('T', 'S', 2, [L('Z', 'SS', 1)]),
    ],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
  };
  const input = scheduleInput(net, solveCPM(net));
  const RULE_X = 'return { keys: { P: 0, X: 1, Y: 2, Z: 3, T: 4 } };';
  const RULE_Y = 'const o = ["P", "Y", "X", "Z", "T"]; return { order: o };';
  const HAND2 = {
    x: { P: [0, 2], X: [3, 8], Y: [8, 14], Z: [14, 16], T: [15, 17], fin: 17 },
    y: { P: [0, 2], Y: [3, 9], X: [9, 12], Z: [11, 15], T: [12, 14], fin: 15 },
  };
  for (const [tag, code] of [['x', RULE_X], ['y', RULE_Y]]) {
    const run = await runRule({ code, point: 'priority.rule', input, seed: 1, budgetMs: 4000 }, { spawn: nodeRuleWorker });
    ok(run.ok, 'rule "' + tag + ' first" runs in the worker (' + run.status + ')');
    const order = orderOf(input, run.output), res = airl(net, order), h = HAND2[tag];
    ok(order.join() === (tag === 'x' ? 'P,X,Y,Z,T' : 'P,Y,X,Z,T'), 'order from the rule ' + order.join(''));
    for (const id of ['P', 'X', 'Y', 'Z', 'T']) ok(res.S[id] === h[id][0] && res.F[id] === h[id][1], tag + '-first ' + id + ' hand ' + h[id].join('-') + ' engine ' + res.S[id] + '-' + res.F[id]);
    ok(res.makespan === h.fin, tag + '-first finish ' + h.fin + ' (engine ' + res.makespan + ')');
    ok(res.overloads.length === 0, tag + '-first plan has no resource overload');
  }
  const again = await runRule({ code: RULE_X, point: 'priority.rule', input, seed: 1, budgetMs: 4000 }, { spawn: nodeRuleWorker });
  ok(JSON.stringify(again.output) === JSON.stringify({ keys: { P: 0, X: 1, Y: 2, Z: 3, T: 4 } }), 'the same rule and seed give the same output twice');
  console.log('  rule code hashes for the cross-OS table: x ' + ruleHash(RULE_X) + ' y ' + ruleHash(RULE_Y));
}

// ---- PLG-062 / COM-010: the Rust .wasm priority rule on network 2, then the challenge board ranking those plans. Worked on paper.
// The shipped rule's key is -(dur * units), units = the resource demand, low first, ties by latest start: P 0, X -(3*1) = -3, Y -(6*1) = -6,
// Z 0, T 0. Unlevelled CPM of network 2: P 0-2, X 3-8, Y 3-9, Z 9-11, T 10-12 (finish 12), so among the key-0 rows the latest starts are
// P 0, Z 9, T 10. Order Y, X, P, Z, T: airl places P first (the others wait for it), then Y 3-9, X needs 3 free days of R and starts 9
// (9-12), Z 11-15, T 12-14, finish 15: the "y first" plan of network 2. Board (COM-010): finish 15 ties the wasm order with the JS "y first"
// entry (rank 1 both, earlier time first), "x first" finishes 17 (rank 3), an order that omits an activity is refused.
console.log('PLG-062 wasm priority rule and COM-010 board against the hand plan');
{
  const { readFileSync } = await import('node:fs');
  const { runWasmRule, wasmHash } = await import('../src/plugins/wasmRule.js');
  const { orderOf, scheduleInput } = await import('../src/plugins/rulePoints.js');
  const { rankBoard, challengeInfo, replay } = await import('../src/community/challenge.js');
  const { airl } = await import('../src/engine/engine.js');
  const net = {
    key: 'custom', name: 'hand3', unit: 'd', horizon: H, defaultCal: 'W', calendars, resources: [{ id: 'R', name: 'R', cap: 1 }],
    activities: [
      act('P', 'W', 2), act('X', 'W', 3, [L('P', 'FS', 1)], { R: 1 }), act('Y', 'S', 6, [L('P', 'FS', 1)], { R: 1 }),
      act('Z', 'W', 2, [L('X', 'FF', 1), L('Y')]), act('T', 'S', 2, [L('Z', 'SS', 1)]),
    ],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
  };
  const cpm = solveCPM(net), input = scheduleInput(net, cpm);
  ok(cpm.makespan === 12 && cpm.ES.Z === 9 && cpm.LS.P === 0 && cpm.LS.Z === 9 && cpm.LS.T === 10, 'unlevelled CPM: finish 12, ES(Z) 9, LS P/Z/T 0/9/10 (engine ' + [cpm.makespan, cpm.ES.Z, cpm.LS.P, cpm.LS.Z, cpm.LS.T] + ')');
  const bytes = new Uint8Array(readFileSync(new URL('./plg-fixtures/rule-priority.wasm', import.meta.url)));
  const out = runWasmRule(bytes, input), HK = { P: 0, X: -3, Y: -6, Z: 0, T: 0 };
  ok(Object.keys(HK).every(id => out.keys[id] === HK[id]), 'wasm keys P 0, X -3, Y -6, Z 0, T 0 (engine ' + JSON.stringify(out.keys) + ')');
  const order = orderOf(input, out), res = airl(net, order), hy = { P: [0, 2], Y: [3, 9], X: [9, 12], Z: [11, 15], T: [12, 14] };
  ok(order.join() === 'Y,X,P,Z,T', 'order Y,X,P,Z,T (engine ' + order + ')');
  for (const id of Object.keys(hy)) ok(res.S[id] === hy[id][0] && res.F[id] === hy[id][1], 'wasm plan ' + id + ' hand ' + hy[id].join('-') + ' engine ' + res.S[id] + '-' + res.F[id]);
  ok(res.makespan === 15 && res.overloads.length === 0, 'wasm plan finish 15, no overload (engine ' + res.makespan + ')');
  const rep = (_id, o) => { const r = Array.isArray(o) && o.length === 5 ? airl(net, o) : null; return r && r.ok ? { ok: true, makespan: r.makespan } : { ok: false, error: 'bad order' }; };
  const board = rankBoard('hand', [
    { id: 'e1', label: 'x first', order: ['P', 'X', 'Y', 'Z', 'T'], at: '2026-01-01' },
    { id: 'e2', label: 'y first', order: ['P', 'Y', 'X', 'Z', 'T'], at: '2026-01-02' },
    { id: 'e3', label: 'wasm', order, at: '2026-01-01' },
    { id: 'e4', label: 'short', order: ['P', 'X'], at: '2026-01-01' },
  ], rep);
  ok(board.rows.map(r => r.id + ':' + r.rank + ':' + r.makespan).join() === 'e3:1:15,e2:1:15,e1:3:17', 'board e3 and e2 share rank 1 at 15 (earlier first), e1 rank 3 at 17 (engine ' + board.rows.map(r => r.id + ':' + r.rank + ':' + r.makespan) + ')');
  ok(board.refused.length === 1 && board.refused[0].id === 'e4', 'the short order is refused');
  const info = challengeInfo('j30');
  ok(info.activities === 32 && info.refCPM === 38 && info.refOptimal === 43, 'j30 board: 32 activities, CPM 38, optimum 43 (published PSPLIB j301_1 values; engine ' + [info.activities, info.refCPM, info.refOptimal] + ')');
  ok(!replay('j30', ['x']).ok && !replay('nope', []).ok, 'replay refuses a short order and an unknown board');
  console.log('  wasm module hash for the cross-OS table: ' + wasmHash(bytes));
}

console.log('\n' + (fails ? fails + ' FAILED of ' + n : 'all ' + n + ' passed'));
process.exit(fails ? 1 : 0);
