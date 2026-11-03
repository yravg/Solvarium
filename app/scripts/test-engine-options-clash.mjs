// Engine options (F18a priority model, F18b previous version, F57 per-day availability): the clash check.
//   1. OFF = BASELINE: with every option off (or absent, or present-but-unset) the levelled start / finish of every instance is byte-identical to
//      docs/references/airl-engine-baseline.json (PSPLIB j30 + j120 + the repo fixtures x 4 priority rules, captured before any option code).
//   2. Each option on a hand-computed micro project.
//   3. Neutral ON (option on, no data for it) = baseline; ON with data: effect table on the same instances.
// Usage: node scripts/test-engine-options-clash.mjs   (PSPLIB text: AIRL_PSPLIB_DIR, else app/.psplib-cache from Drive, else public/uploads; all hash-checked)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { corpus, RULES, resultHash, MANIFEST } from './engine-options-corpus.mjs';
import { levelWithOptions, withEngineOptions, engineOptionsOn, priorityTable, snapshotVersion, dayCapacity } from '../src/workspace/logic/engineOptions.js';
import { mainTree, MAIN } from '../src/workspace/logic/structures.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' - got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));

const base = JSON.parse(readFileSync(fileURLToPath(new URL('../../docs/references/airl-engine-baseline.json', import.meta.url)), 'utf8'));
// the baseline's own instances (its seeded sample came from the owner's PSPLIB folder; the same .sm files ship in public/uploads)
const items = corpus({ keys: Object.keys(base.items) });
eq(items.map(i => i.key), Object.keys(base.items), 'corpus = the ' + base.n + ' baseline instances, none missing');
// the PSPLIB standard (docs/references/psplib-manifest.json): same instances as the baseline, each with a hash and a Drive id; corpus() read
// every one through readSm, which throws on a text whose hash differs, so online and offline captures are held to the same bytes
eq(Object.keys(MANIFEST.items), Object.keys(base.items).filter(k => !k.startsWith('fixture:')), 'manifest = the baseline PSPLIB instances, same order');
ok(Object.values(MANIFEST.items).every(i => /^[0-9a-f]{64}$/.test(i.sha256) && i.drive), 'every manifest instance has a sha256 and a Drive id');

// ---------------------------------------------------------------- 1. off = baseline
const offVariants = {
  'absent': (p) => p,
  'all explicitly off': (p) => withEngineOptions(p, { priorityModel: { on: false, effective: true, relative: true, phase: true, urgency: true }, runMode: 'standard', previousVersion: { on: false, record: { seq: ['x'], S: {} } }, dayAvailability: { on: false } }),
  'off with data present': (p) => ({ ...withEngineOptions(p, { runMode: 'previous', priorityModel: { on: false }, dayAvailability: { on: false } }),
    activities: p.activities.map((a, i) => ({ ...a, priority: i % 5, relPriority: i % 2 })), domain: { urgency: Object.fromEntries(p.activities.map((a, i) => [a.id, 1 + i % 3])) },
    ext: { ...(p.ext || {}), F57: { v: 1, avail: Object.fromEntries(p.resources.map(r => [r.id, [{ id: 'z', start: '2026-01-01', finish: '2026-12-31', qty: 0, repeat: 'none' }]])) } } }),
};
let mism = 0, checked = 0;
for (const { key, project } of items) {
  const prepared = Object.entries(offVariants).map(([n, f]) => [n, f(project)]);
  for (const [n, p] of prepared) ok(!engineOptionsOn(p), key + ' reads as off (' + n + ')');
  for (const rule of RULES) {
    const want = base.items[key][rule], order = E.makeOrder(project, rule);
    for (const [n, p] of prepared) {
      const res = levelWithOptions(E, p, order); checked++;
      const got = res.ok ? [res.makespan, resultHash(project, res)] : null;
      if (JSON.stringify(got) !== JSON.stringify(want)) { mism++; if (mism < 6) console.log('CLASH', key, rule, n, JSON.stringify(got), JSON.stringify(want)); }
      if (res.engineOptions) { mism++; console.log('off result carries engineOptions', key); }
    }
  }
}
ok(mism === 0, 'OFF: ' + checked + ' levelled results identical to the frozen baseline (' + mism + ' differ)');
console.log('off vs baseline:', checked, 'results compared,', mism, 'differ');

// ---------------------------------------------------------------- 2. micro projects
const H = 60;
const mk = (acts, res = [{ id: 'R', name: 'R', cap: 1, rate: 0, color: '#000' }], extra = {}) => ({ key: 't', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: res,
  activities: acts.map(([id, dur, preds = [], req = { R: 1 }, more = {}]) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req, cal: 'all7', ...more })), dayCost: 0, ...extra });
const lvl = (p, order) => levelWithOptions(E, p, order || p.activities.map(a => a.id));
const on = (p, pm) => withEngineOptions(p, { priorityModel: { on: true, ...pm } });
const starts = (r, ...ids) => ids.map(i => r.S[i]);

{ // own priority breaks ties of the field; field outranks priority
  const p = mk([['A', 2], ['B', 2]]);
  eq(starts(lvl(on(p, {})), 'A', 'B'), [0, 2], 'F18a no priorities: id order');
  const q = mk([['A', 2], ['B', 2, [], { R: 1 }, { priority: 5 }]]);
  eq(starts(lvl(on(q, {})), 'A', 'B'), [2, 0], 'F18a own priority first (tie of the field)');
  const r = mk([['A', 4], ['B', 1, [], { R: 1 }, { priority: 9 }]]);
  eq(starts(lvl(on(r, {})), 'A', 'B'), [0, 4], 'F18a the field outranks priority (A has the earlier LST)');
}
{ // effective priority = max(own, successors)
  const p = mk([['A', 4], ['X', 2], ['Y', 2, ['X'], {}, { priority: 9 }]]);
  eq(starts(lvl(on(p, { effective: false })), 'A', 'X'), [0, 4], 'F18a effective off: A first');
  eq(starts(lvl(on(p, { effective: true })), 'A', 'X'), [2, 0], 'F18a effective on: X inherits 9 from Y, goes first');
  eq(priorityTable(p, { effective: true }).get('X').eff, 9, 'effective table X = 9');
}
{ // relative priority: never propagates, outranks the field
  const p = mk([['A', 4], ['B', 1, [], { R: 1 }, { relPriority: 1 }]]);
  eq(starts(lvl(on(p, { relative: false })), 'A', 'B'), [0, 4], 'F18a relative off: A first (earlier LST)');
  eq(starts(lvl(on(p, { relative: true })), 'A', 'B'), [1, 0], 'F18a relative on: B first');
  const q = mk([['B', 1, [], { R: 1 }, { relPriority: 1 }], ['Z', 1, ['B'], {}], ['A', 4], ['C', 1, [], { R: 1 }]]);
  ok(priorityTable(q, { relative: true, effective: true }).get('B').rel === 1 && priorityTable(q, { relative: true, effective: true }).get('Z').rel === 0, 'relative priority does not propagate');
}
{ // phase priority from the WBS (F21 attrs), only where the activity has none of its own
  const p = mk([['A', 2, [], { R: 1 }, { wbs: 'P1' }], ['B', 2, [], { R: 1 }, { wbs: 'P2' }]]);
  const code = mainTree(p).nodes.find(n => n.path === 'P2').code;
  const q = { ...p, ext: { F21: { attrs: { [MAIN]: { [code]: { priority: 4 } } } } } };
  eq(starts(lvl(on(q, { phase: false })), 'A', 'B'), [0, 2], 'F18a phase off: A first');
  eq(starts(lvl(on(q, { phase: true })), 'A', 'B'), [2, 0], 'F18a phase on: B inherits 4 from P2');
}
{ // ARCL urgency
  const p = mk([['A', 2], ['B', 2]], undefined, { domain: { urgency: { B: 3 } } });
  eq(starts(lvl(on(p, { urgency: false })), 'A', 'B'), [0, 2], 'F18a urgency off: A first');
  eq(starts(lvl(on(p, { urgency: true })), 'A', 'B'), [2, 0], 'F18a urgency on: B (3 = emergency) first');
}
{ // F18b previous version
  const p = mk([['A', 2], ['B', 2], ['C', 2, ['A']]]);
  const first = lvl(p, ['B', 'A', 'C']), rec = snapshotVersion(first, { code: 'V1', version: '1', storage: 'local' });
  const prev = (q, r = rec) => withEngineOptions(q, { runMode: 'previous', previousVersion: { on: true, record: r } });
  const re = lvl(prev(p), ['A', 'B', 'C']);
  eq([re.S, re.F], [first.S, first.F], 'F18b replay reproduces the previous version whatever order is passed');
  ok(re.engineOptions && re.engineOptions.applied.includes('previousVersion'), 'F18b result says it applied the previous version');
  const grown = mk([['A', 2], ['B', 2], ['C', 2, ['A']], ['D', 1]]);
  const g = lvl(prev(grown), ['A', 'B', 'C', 'D']);
  const seq = g.events.filter(e => e.orderIdx >= 0).map(e => e.id);
  ok(g.ok && seq.filter(i => i !== 'D').join() === 'B,A,C' && seq.includes('D'), 'F18b a new activity is inserted, the old ones keep their placement sequence (' + seq + ')');
  const none = lvl(withEngineOptions(p, { runMode: 'previous', previousVersion: { on: true, record: null } }));
  ok(!none.ok && none.error === 'prevVersionMissing', 'F18b previous version run with nothing to replay -> prevVersionMissing');
  const stand = lvl(withEngineOptions(p, { runMode: 'standard', previousVersion: { on: true, record: rec } }), ['A', 'B', 'C']);
  eq(stand.S, E.airl(p, ['A', 'B', 'C']).S, 'F18b run mode standard ignores the stored version');
}
{ // F57 per-day availability
  const av = (list) => ({ ext: { F57: { v: 1, avail: { R: list } } } });
  const two = [{ id: 'R', name: 'R', cap: 2, rate: 0, color: '#000' }];
  const p = { ...mk([['A', 3, [], { R: 2 }], ['B', 3, [], { R: 2 }]], two), ...av([{ id: 'z', start: '2026-01-01', finish: '2026-01-02', qty: 0, repeat: 'none' }]) };
  const dayOn = (q) => withEngineOptions(q, { dayAvailability: { on: true, day0: '2026-01-01' } });
  eq(starts(lvl(p), 'A', 'B'), [0, 3], 'F57 off: constant capacity, periods ignored');
  eq(starts(lvl(dayOn(p)), 'A', 'B'), [2, 5], 'F57 on: nobody starts on the two zero days');
  const q = { ...mk([['A', 3, [], { R: 2 }], ['B', 1, [], { R: 1 }]], two), ...av([{ id: 'z', start: '2026-01-03', finish: '2026-01-05', qty: 1, repeat: 'none' }]) };
  const r = lvl(dayOn(q), ['A', 'B']);
  eq(starts(r, 'A', 'B'), [5, 0], 'F57 on: a 2-unit job waits out three days of 1 unit (starts day 5); the 1-unit job fits day 0');
  ok(r.overloads.length === 0, 'F57 on: no overload against the per-day quantity');
  const w = { ...mk([['A', 3, [], { R: 1 }], ['B', 3, [], { R: 1 }]], two), ...av([{ id: 'w', start: '2026-01-02', finish: '2026-01-02', qty: 1, repeat: 'weekly' }]) };
  ok(lvl(dayOn(w)).ok, 'F57 repeating weekly period levels');
  const none = dayOn(mk([['A', 3, [], { R: 2 }]], two));
  eq(lvl(none).S, E.airl(none, ['A']).S, 'F57 on without periods = plain AIRL');
  ok(dayCapacity(none) === undefined, 'dayCapacity undefined without periods');
}
{ // Optimize ends on the best order levelled with the options on, like Level (the search itself levels on the plain capacity)
  const { scheduleActions } = await import('../src/state/schedule.js');
  const two = [{ id: 'R', name: 'R', cap: 2, rate: 0, color: '#000' }];
  const zero = { ext: { F57: { v: 1, avail: { R: [{ id: 'z', start: '2026-01-01', finish: '2026-01-02', qty: 0, repeat: 'none' }] } } } };
  const optimize = (p) => {
    const app = { E, project: p, order: p.activities.map(a => a.id), leveled: null, levelEvents: null, _opt: null, _undo: null, state: { anim: { phase: 'idle' }, objective: 'time' },
      setState() {}, startLoop() {}, stopLoop() {}, histSnap() {}, tw: () => ({ iters: 20 }), pushUpdate() {}, toastUndo() {}, span: () => 0, unit: () => 'd', curSchedule: () => ({}),
      bestKnown: () => null, persistBest() {} };
    for (const k of ['levelPlan', 'safeLevel', 'runOptimize', 'completeSearch', 'snapUndo']) app[k] = scheduleActions[k];
    app.runOptimize();
    while (app._opt.iter < app._optTarget) app._opt.step();
    app.completeSearch();
    return app;
  };
  const p = withEngineOptions({ ...mk([['A', 3, [], { R: 2 }], ['B', 3, [], { R: 2 }]], two), ...zero }, { dayAvailability: { on: true, day0: '2026-01-01' } });
  const a = optimize(p);
  eq(starts(a.leveled, 'A', 'B'), starts(lvl(p, a.order), 'A', 'B'), 'Optimize with F57 on: the plan on screen is the best order levelled on the per-day quantity');
  const cap = dayCapacity(p, '2026-01-01').R;
  ok(a.leveled.usage.R.every((u, t) => u <= cap[t]), 'Optimize with F57 on: no day above the per-day quantity');
  const q = on(mk([['A', 2], ['B', 2, [], { R: 1 }, { priority: 5 }]]), {}), b = optimize({ ...q, ...zero, ext: { ...zero.ext } });
  eq(b.leveled.order, b.order, 'Optimize with F18a on: the plan keeps the order the search found');
  const plain = mk([['A', 3], ['B', 2, ['A']]]), c = optimize(plain);
  ok(c.leveled === c._opt.best.res, 'Optimize with every option off: the search result itself (unchanged)');
  // the AIRL drag table measures the plan on screen: with F18a on, Level placed the priority list, not the rule order
  const pq = on(mk([['A', 4], ['B', 2, [], { R: 1 }, { priority: 9 }], ['C', 1, ['A']]]), { field: 'ES' }), lv = lvl(pq, ['A', 'B', 'C']);
  const d = { E, project: pq, order: ['A', 'B', 'C'], leveled: lv, _dragCache: {}, state: { editRev: 0 }, span: (r) => r.makespan, dragTable: scheduleActions.dragTable };
  eq(d.dragTable('airl').base.S, lv.S, 'AIRL drag with F18a on: the base plan is the levelled plan on screen');
  // the engine worker's search (from 2,000 activities) ends on the same plan as the page's
  const { runSearch } = await import('../src/workspace/logic/engineJob.js');
  let done = null;
  await runSearch({ project: p, opts: { objective: 'time', seed: 12, iters: 20 } }, (m) => { if (m.done) done = m.done; });
  eq(starts(done.res, 'A', 'B'), starts(lvl(p, done.order), 'A', 'B'), 'worker Optimize with F57 on: the best order levelled on the per-day quantity');
}

// ---------------------------------------------------------------- 3. neutral ON = baseline; ON with data: effect table
const allOn = { priorityModel: { on: true, effective: true, relative: true, phase: true, urgency: true, field: 'LST' }, dayAvailability: { on: true, day0: '2026-01-01' } };
let neutralMism = 0, neutralN = 0, feasBad = 0;
const rows = {};
const bump = (g, k, v) => { (rows[g] = rows[g] || { n: 0, off: 0, prio: 0, avail: 0, prioBetter: 0, prioWorse: 0, availLonger: 0 })[k] += v; };
for (const { key, group, project } of items) {
  const order = E.makeOrder(project, 'LST'), off = levelWithOptions(E, project, order);
  // neutral: options on, nothing to apply (field LST = the baseline LST rule; ties by ES, id like makeOrder)
  const neu = levelWithOptions(E, withEngineOptions(project, allOn), order); neutralN++;
  if (!neu.ok || neu.makespan !== off.makespan || resultHash(project, neu) !== resultHash(project, off)) { neutralMism++; if (neutralMism < 5) console.log('NEUTRAL CLASH', key, neu.makespan, off.makespan); }
  // priorities: a deterministic synthetic table, 1..3 by position
  const pa = { ...withEngineOptions(project, allOn), activities: project.activities.map((a, i) => ({ ...a, priority: 1 + (i * 7) % 3 })) };
  const pr = levelWithOptions(E, pa, order);
  // availability: each resource loses one unit on project days 5..9 (kept >= 1 so work can continue); cap-1 where cap > 1
  const pv = { ...withEngineOptions(project, allOn), ext: { ...(project.ext || {}), F57: { v: 1, avail: Object.fromEntries(project.resources.filter(r => r.cap > 1).map(r => [r.id, [{ id: 'd', start: '2026-01-06', finish: '2026-01-10', qty: r.cap - 1, repeat: 'none' }]])) } } };
  const av = levelWithOptions(E, pv, order), cd = dayCapacity(pv);
  if (cd) for (const r of project.resources) if (cd[r.id]) for (let t = 0; t <= av.makespan; t++) if (av.usage[r.id][t] > cd[r.id][t]) { feasBad++; break; }
  for (const g of [group, 'all']) {
    bump(g, 'n', 1); bump(g, 'off', off.makespan); bump(g, 'prio', pr.makespan); bump(g, 'avail', av.makespan);
    if (pr.makespan < off.makespan) bump(g, 'prioBetter', 1); if (pr.makespan > off.makespan) bump(g, 'prioWorse', 1); if (av.makespan > off.makespan) bump(g, 'availLonger', 1);
  }
}
ok(neutralMism === 0, 'NEUTRAL ON (options on, no priorities, no periods): ' + neutralN + ' results identical to OFF (' + neutralMism + ' differ)');
ok(feasBad === 0, 'F57 ON: every levelled plan stays within the per-day quantity (' + feasBad + ' breaches)');
console.log('\nEffect on the same instances (rule LST, mean makespan in days):');
console.log('group      n     OFF(base)   F18a on (prio 1..3)   better/worse    F57 on (cap-1, d5-9)   longer');
for (const g of ['j30', 'j60', 'j120', 'fixture', 'all']) { const r = rows[g]; if (!r) continue; const m = (v) => (v / r.n).toFixed(2).padStart(8);
  console.log(g.padEnd(9), String(r.n).padStart(4), m(r.off) + '      ' + m(r.prio) + '            ' + (r.prioBetter + '/' + r.prioWorse).padStart(9) + '       ' + m(r.avail) + '              ' + String(r.availLonger).padStart(4)); }

console.log('\n' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
