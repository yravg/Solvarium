// test:crash — the time-cost crash engine against hand-worked textbook examples,
// a parallel-path case, the open schedule left untouched, and src/engine/engine.js unchanged.
import { execFileSync } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { makeCalendar } from '../src/engine/engine.js';
import { crashModel } from '../src/analysis/timecost/crash.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-6) => a != null && b != null && Math.abs(a - b) < e;
const H = 200;
function mk(acts) {
  const cal = makeCalendar('D7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H);
  return { key: 't', name: 't', horizon: H, defaultCal: 'D7', calendars: { D7: cal }, dataDate: 0, resources: [{ id: 'R', cap: 99 }],
    activities: acts.map(([id, dur, preds]) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), cal: 'D7', req: dur ? { R: 1 } : {} })) };
}
const opt = (act, daysSaved, perDay) => ({ optionId: act, act, mode: 'LINEAR', daysSaved, totalCost: daysSaved * perDay });
// indirect 7 per week = 1 per calendar day, so total = direct + finish day
const inputs = (options) => ({ money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', crashLimitPct: 40, activities: {}, crashOptions: options });

console.log('textbook example 1 · one path, cheapest activity first');
{
  // S → A(4) → C(5) → E. Normal: 9 days, direct 100, total 109.
  // A: 2 days at 2/day. C: 1 day at 0.5/day.
  // Hand-worked: step 1 cuts C (0.5) → 8 d, 100.5 + 8 = 108.5;
  //              step 2 cuts A (2)   → 7 d, 102.5 + 7 = 109.5;
  //              step 3 cuts A (2)   → 6 d, 104.5 + 6 = 110.5; then fully crashed.
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['E', 0, ['C']]]);
  const m = crashModel(p, inputs([opt('A', 2, 2), opt('C', 1, 0.5)]), { normalDirect: 100, coverage: 'full' });
  const st = m.run(m.start()), L = st.log;
  ok(L[0].end === 9 && near(L[0].total, 109), 'normal point: 9 days, total 109');
  ok(L.length === 4, 'three crash steps, then stop (got ' + (L.length - 1) + ')');
  ok(L[1].acts.join() === 'C' && near(L[1].cost, 0.5) && L[1].end === 8 && near(L[1].total, 108.5), 'step 1 cuts C for 0.5 → 8 d, total 108.5');
  ok(L[2].acts.join() === 'A' && near(L[2].cost, 2) && L[2].end === 7 && near(L[2].total, 109.5), 'step 2 cuts A for 2 → 7 d, total 109.5');
  ok(L[3].acts.join() === 'A' && L[3].end === 6 && near(L[3].total, 110.5), 'step 3 cuts A again → 6 d, total 110.5');
  ok(/fully crashed/.test(st.stop), 'curve stops when nothing on the critical path can be shortened');
  const lc = m.leastCost(L);
  ok(lc && lc.end === 8 && near(lc.total, 108.5), 'least cost is step 1 (8 d, 108.5); least duration is the last row (6 d)');
}

console.log('textbook example 2 · two parallel paths, the pair is cut together');
{
  // Path 1: A(4) → C(5) = 9 d. Path 2: B(7) = 7 d. Normal total 100 + 9 = 109.
  // A: 2 days at 2/day. B: 3 days at 3/day. C: 2 days at 0.5/day.
  // Hand-worked: steps 1–2 cut C (0.5 each) → 7 d, totals 108.5, 108 (both paths now critical);
  //              step 3 cuts the pair A+B (5) → 6 d, total 112; step 4 A+B again → 5 d, total 116; A is spent, stop.
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['B', 7, ['S']], ['E', 0, ['C', 'B']]]);
  const before = JSON.stringify(p);
  const m = crashModel(p, inputs([opt('A', 2, 2), opt('B', 3, 3), opt('C', 2, 0.5)]), { normalDirect: 100, coverage: 'full' });
  const st = m.run(m.start()), L = st.log;
  ok(L.length === 5, 'four crash steps (got ' + (L.length - 1) + ')');
  ok(L[1].acts.join() === 'C' && L[2].acts.join() === 'C' && L[2].end === 7 && near(L[2].total, 108), 'steps 1–2 cut C → 7 d, total 108');
  ok(L[3].acts.slice().sort().join() === 'A,B' && near(L[3].cost, 5) && L[3].end === 6 && near(L[3].total, 112), 'step 3 cuts the pair A+B for 5 → 6 d, total 112');
  ok(L[4].acts.slice().sort().join() === 'A,B' && L[4].end === 5 && near(L[4].total, 116), 'step 4 cuts A+B again → 5 d, total 116');
  ok(L.slice(1).every((r, i) => r.end < L[i].end), 'the finish never gets later from one row to the next');
  const lc = m.leastCost(L);
  ok(lc && lc.end === 7 && near(lc.total, 108) && L.every(r => r.total >= lc.total - 1e-9), 'least cost is 7 d at 108, the lowest total of all rows');
  ok(JSON.stringify(p) === before, 'crashing leaves the open schedule unchanged');
}

console.log('no cost data');
{
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['E', 0, ['A']]]);
  const m = crashModel(p, inputs([]), { normalDirect: null, coverage: 'none' });
  const st = m.run(m.start());
  ok(st.log.length === 1 && !!st.stop, 'nothing can be shortened → no steps, and a stop reason (' + st.stop + ')');
}

console.log('AIRL engine untouched');
{
  const app = join(dirname(fileURLToPath(import.meta.url)), '..');
  let diff = null;
  try { diff = execFileSync('git', ['diff', 'HEAD', '--', 'src/engine/engine.js'], { cwd: app, encoding: 'utf8' }); } catch (e) { diff = null; }
  ok(diff === '', 'git diff on src/engine/engine.js is empty');
}

console.log('T-42-04 acceleration records');
{
  const E = await import('../src/engine/engine.js');
  const AC = await import('../src/analysis/timecost/accel.js');
  const { createStore, serializeProject } = await import('../src/projects/store.js');
  const m = new Map(), storage = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  const S = createStore({ E, storage, fetchText: async () => '' });
  const cal = E.makeCalendar('C', 'C', [1, 1, 1, 1, 1, 0, 0], 0, 200);
  const proj = { key: 'a', name: 'a', unit: 'd', horizon: 200, defaultCal: 'C', calendars: { C: cal }, dataDate: 3, resources: [],
    activities: [{ id: 'A', name: 'A', dur: 5, cal: 'C', status: 'Complete', actStart: 0, actFinish: 5, preds: [], req: {} },
      { id: 'B', name: 'B', dur: 10, remain: 8, cal: 'C', status: 'Active', actStart: 1, preds: [{ id: 'A', type: 'SS', lag: 1 }], req: {} },
      { id: 'C', name: 'C', dur: 15, cal: 'C', preds: [{ id: 'B', type: 'FS', lag: 2 }], cstr: { type: 'SNET', day: 20 }, req: {} },
      { id: 'D', name: 'D', dur: 0, cal: 'C', preds: [{ id: 'C', type: 'FS', lag: 0 }], req: {} }] };
  const p = await S.createProject({ code: 'ACC', name: 'Accel', project: proj, cutoff_date: '2024-07-15', startDate: '2024-07-15' }), v1 = p.cutoffs[0].id;
  const rows = AC.accelPlan(proj, { A: 2, B: 1, C: 5 });
  const summary = { saved: 4, variance: 6, net: -2, state: 'amber', price: 12000, ldAvoided: 20000 };
  const rec = AC.accelPlanRecord({ name: 'Recover roof', rows, summary, placeholder: true, at: '2026-09-29T12:00:00Z' });
  ok(rec.cuts.B === 1 && rec.cuts.C === 3 && !('A' in rec.cuts) && rec.placeholder.price && rec.placeholder.ld && rec.price === 12000, 'plan record: capped cuts, no complete work, money figures flagged placeholder');
  ok(AC.accelPlanRecord({ name: 'x', rows, summary, placeholder: false }).placeholder.price === false, 'saved setup rates clear the placeholder flags');
  let err = ''; try { AC.accelPlanRecord({ name: ' ', rows, summary }); } catch (e) { err = e.message; } ok(err === 'Plan name is required', 'a plan needs a name');
  const saved = AC.saveAccelPlan(S, v1, rec);
  ok(AC.loadAccelPlans(S, v1).length === 1 && AC.loadAccelPlans(S, v1)[0].id === saved.id && JSON.stringify(AC.loadAccelPlans(S, v1)[0].cuts) === JSON.stringify(rec.cuts), 'plan saved and read back on its version');
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
