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

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
