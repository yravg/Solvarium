// Pure uncertainty module (T-46-05): validation, ML fallback, percent-to-days templates.
import { checkRange, mostLikely, withFallback, expandTemplate, TEMPLATES, applyTemplate, coverage } from '../src/analysis/risk/uncertainty.js';
import { datasets, solveCPM } from '../src/engine/engine.js';
import { dcmaMarkdown, dcmaReportHtml } from '../src/analysis/quality/dcma14.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { DEFAULT_ITERATIONS, MIN_ITERATIONS, MAX_ITERATIONS, LOW_ITERATIONS, clampIterations, iterationAdvice } from '../src/analysis/risk/mcPool.js';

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
console.log('coverage (T-46-10)');
{
  const cpm = solveCPM(P), cv0 = coverage(P, {}, cpm.critical, cpm.ES), cv = coverage(P, t, cpm.critical, cpm.ES);
  ok(cv0.ranged === 0 && cv0.det === cv0.total && cv0.total > 0 && cv0.crit.length > 0 && cv0.crit.every(x => !x.ranged), `no ranges: 0 of ${cv0.total} ranged, ${cv0.crit.length} critical all deterministic`);
  ok(cv.ranged === Object.keys(t).filter(id => P.activities.some(a => a.id === id)).length && cv.ranged + cv.det === cv.total, `template: ${cv.ranged} of ${cv.total} ranged · ${cv.det} deterministic`);
  ok(cv.crit.every((x, i, a) => !i || (cpm.ES[a[i - 1].id] ?? 0) <= (cpm.ES[x.id] ?? 0)), 'critical strip runs in ES order');
  const res = { rows: [], counts: { pass: 0, warn: 0, fail: 0 } }, meta = { name: 'P', rev: 'R1', dataDate: '-' };
  const md = dcmaMarkdown({ ...meta, uncertainty: cv }, res), html = dcmaReportHtml({ ...meta, uncertainty: cv }, res);
  const line = `Uncertainty coverage: ${cv.ranged} of ${cv.total} activities ranged · ${cv.det} deterministic · critical path ${cv.crit.filter(x => x.ranged).length} of ${cv.crit.length} ranged`;
  ok(md.includes('- ' + line) && html.includes(line), 'DCMA Markdown and printable report carry: ' + line);
  ok(!dcmaMarkdown(meta, res).includes('Uncertainty coverage'), 'no coverage passed → no line (older callers unchanged)');
}
console.log('ranges drive the simulation: the four distributions at the default iteration count (US-MC01)');
{
  const act = P.activities.find(x => x.dur >= 3), O = 2, ML = 4, PP = 9, N = DEFAULT_ITERATIONS;
  // analytical means of the sampled duration: triangular (O+ML+P)/3, PERT (O+4ML+P)/6, uniform (O+P)/2, lognormal ML·exp(σ²/2) with P the 90th percentile
  const sg = Math.log(PP / ML) / 1.2815515655, want = { tri: (O + ML + PP) / 3, pert: (O + 4 * ML + PP) / 6, uni: (O + PP) / 2, logn: ML * Math.exp(sg * sg / 2) };
  const got = {};
  for (const dist of Object.keys(want)) { const r = simulate(P, { inputs: { [act.id]: { o: O, ml: ML, p: PP, dist } } }, { iterations: N, seed: 11 }); got[dist] = r.durStats.find(d => d.id === act.id).mean; ok(r.iterations === N, dist + ': ' + N.toLocaleString('en-GB') + ' iterations'); }
  ok(Object.keys(want).every(d => Math.abs(got[d] - want[d]) < 0.2), `mean sampled duration ${Object.entries(got).map(([d, m]) => d + ' ' + m.toFixed(2) + ' (expected ' + want[d].toFixed(2) + ')').join(' · ')}, within 0.2 wd`);
  ok(got.pert < got.tri && got.uni > got.tri, 'PERT leans on the most likely value (mean below the triangular), uniform on the range (mean above it)');
}
console.log('iteration counts (US-MC01)');
{
  ok(DEFAULT_ITERATIONS === 10000 && MIN_ITERATIONS === 100 && MAX_ITERATIONS === 100000 && LOW_ITERATIONS === 10000, 'default 10,000, range 100 to 100,000, low-count warning below 10,000');
  ok([[5, 100], ['abc', 100], ['', 100], [99.6, 100], [250000, 100000], [12345, 12345], ['2500.4', 2500], [100000, 100000]].every(([v, w]) => clampIterations(v) === w), 'the iteration box clamps to 100–100,000');
  ok(iterationAdvice(100, 9999, 4).low && !iterationAdvice(100, 10000, 4).low && iterationAdvice(100, 1000, 4).low, 'low-count warning below 10,000 (it used to be 1,000)');
  const a = iterationAdvice(5000, 100000, 4), b = iterationAdvice(5000, 5000, 1), c = iterationAdvice(100, 100000, 4);
  ok(a.slow && Math.round(a.secondsNow) > 30 && b.low && Math.round(b.seconds10k) > 20 && !c.slow, `a slow note when the schedule size makes the run slow: 5,000 activities x 100,000 on 4 workers ~${Math.round(a.secondsNow)} s; at 5,000 iterations on one core the warning adds that 10,000 would take ~${Math.round(b.seconds10k)} s; 100 activities never`);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
