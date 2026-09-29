// Pure uncertainty module (T-46-05): validation, ML fallback, percent-to-days templates.
import { checkRange, mostLikely, withFallback, expandTemplate, TEMPLATES, applyTemplate } from '../src/analysis/risk/uncertainty.js';
import { datasets } from '../src/engine/engine.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('range validation');
ok(checkRange('A1', { o: 3, ml: 4, p: 6 }) === '', 'O ≤ ML ≤ P passes');
ok(checkRange('A1', { o: 4, ml: 4, p: 4 }) === '', 'zero-width range passes');
ok(/A1: O \(5\) is greater than ML \(4\)/.test(checkRange('A1', { o: 5, ml: 4, p: 6 })), 'O > ML names the activity');
ok(/ML \(7\) is greater than P \(6\)/.test(checkRange('A1', { o: 3, ml: 7, p: 6 })), 'ML > P rejected');
ok(/negative/.test(checkRange('A1', { o: -1, ml: 4, p: 6 })), 'negative O rejected');
ok(/numbers/.test(checkRange('A1', { o: 'x', ml: 4, p: 6 })), 'non-number rejected');

console.log('most-likely fallback');
ok(mostLikely({ dur: 10 }) === 10, 'not started → planned duration');
ok(mostLikely({ dur: 10, status: 'Active', remain: 4 }) === 4, 'active → remaining duration');
const f = withFallback({ o: 8, p: 15 }, { dur: 10 });
ok(f.ml === 10 && f.o === 8 && f.p === 15 && f.dist === 'tri', 'blank ML falls back to planned duration');
const g = withFallback({ ml: '', o: '' }, { dur: 6 });
ok(g.o === 6 && g.ml === 6 && g.p === 6, 'blank O/P collapse to ML');
ok(checkRange('A', withFallback({}, { dur: 5 })) === '', 'fallback result always validates');

console.log('percent-to-days template');
const P = datasets.construction();
const before = JSON.stringify(P.activities.map(a => a.dur));
const t = expandTemplate(P, { lo: 0.9, hi: 1.4 });
const a = P.activities.find(x => t[x.id]);
ok(a && t[a.id].o === Math.round(a.dur * 9) / 10 && t[a.id].p === Math.round(a.dur * 14) / 10, `${a.id}: ${a.dur} d → ${t[a.id].o} / ${t[a.id].ml} / ${t[a.id].p}`);
ok(Object.entries(t).every(([id, r]) => checkRange(id, r) === ''), 'every expanded range validates');
ok(P.activities.every(x => (x.dur || 0) >= 3 || !t[x.id]), 'activities under minDur skipped');
ok(Object.keys(expandTemplate(P, { minDur: 1, filter: x => x.id === a.id })).join() === a.id, 'filter limits the expansion');
ok(JSON.stringify(P.activities.map(x => x.dur)) === before, 'planned durations unchanged');
ok(TEMPLATES.length >= 4 && TEMPLATES.every(x => x.lo <= 1 && x.hi >= 1 && Object.entries(expandTemplate(P, x)).every(([id, r]) => checkRange(id, r) === '')), 'every starter template (' + TEMPLATES.map(x => x.id).join(', ') + ') gives valid O ≤ ML ≤ P ranges');

console.log('apply template: keep, overwrite, undo');
{
  const ids = Object.keys(t), mine = { [ids[0]]: { o: 1, ml: 2, p: 3, dist: 'tri', basis: 'analyst' } }, snap = JSON.stringify(mine);
  const k = applyTemplate(mine, t, false);
  ok(JSON.stringify(k.next[ids[0]]) === JSON.stringify(mine[ids[0]]) && k.kept.join() === ids[0] && k.applied.length === ids.length - 1, 'without overwrite an existing range is kept and the rest applied');
  const w = applyTemplate(mine, t, true);
  ok(w.next[ids[0]].o === t[ids[0]].o && w.applied.length === ids.length && !w.kept.length, 'with overwrite every proposed range replaces the existing one');
  ok(JSON.stringify(mine) === snap, 'the previous inputs are untouched, so one Undo restores them exactly');
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
