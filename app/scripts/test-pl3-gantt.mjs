// PlanLab wave 3 (pl3-gantt): the Gantt grid rows. Node, no browser; the browser proof is scripts/test-pl3-gantt-ui.mjs.
// Usage: node scripts/test-pl3-gantt.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rowTops, rowWindowVar } from '../src/analysis/gantt/rowWindow.js';
import * as E from '../src/engine/engine.js';
import { stressProject } from '../src/analysis/risk/benchmark.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

console.log('GNT-017 row window of the main Gantt (rows of unequal height)');
{
  const rows = [{ h: 30 }, { h: 24 }, { h: 24 }, { h: 30 }, { h: 24 }, { h: 0 }, { h: 24 }], tops = rowTops(rows);
  eq([...tops], [0, 30, 54, 78, 108, 132, 132, 156], 'tops[i] is the top of row i, the last entry the total height');
  eq(rowWindowVar(tops, 0, 50, 0), { from: 0, to: 2, padTop: 0, padBottom: 102 }, 'rows cut by the viewport are drawn');
  eq(rowWindowVar(tops, 54, 24, 0), { from: 2, to: 3, padTop: 54, padBottom: 78 }, 'a viewport on a row boundary draws that row only');
  eq(rowWindowVar(tops, 60, 30, 1), { from: 1, to: 5, padTop: 30, padBottom: 24 }, 'overscan adds rows on both sides');
  eq(rowWindowVar(tops, -500, 100, 0), { from: 0, to: 1, padTop: 0, padBottom: 126 }, 'above the rows: clamped to the first row, the height kept');
  eq(rowWindowVar(tops, 9999, 100, 2), { from: 5, to: 7, padTop: 132, padBottom: 0 }, 'past the end: clamped');
  eq(rowWindowVar(rowTops([]), 0, 600), { from: 0, to: 0, padTop: 0, padBottom: 0 }, 'no rows');

  const N = 1e6, big = new Float64Array(N + 1); for (let i = 0; i < N; i++) big[i + 1] = big[i] + (i % 50 ? 24 : 30);
  let drawn = 0; const t0 = performance.now();
  for (let k = 0; k < 1000; k++) { const w = rowWindowVar(big, (big[N] / 1000) * k, 800); drawn = Math.max(drawn, w.to - w.from); ok(w.padTop + (big[w.to] - big[w.from]) + w.padBottom === big[N], 'height kept'); n--; }
  const ms = (performance.now() - t0) / 1000;
  ok(drawn <= 60 && ms < 1, '1,000 scroll positions over 1,000,000 rows: at most ' + drawn + ' rows per frame, ' + ms.toFixed(4) + ' ms each');

  const g = src('views/GanttTab.jsx');
  ok(/rowWindowVar\(/.test(g) && /VIRT_ROWS/.test(g), 'the Gantt tab draws its rows through the window');
}

console.log('NFR-001 the CPM on a large synthetic schedule');
{
  // Math.max(0, ...list) in solveCPM threw "Maximum call stack size exceeded" above about 120,000 activities
  const base = E.buildConstruction(), want = E.solveCPM(base).makespan, P = stressProject(base, 150000), t0 = performance.now();
  const r = E.solveCPM(P);
  ok(r.ok && r.makespan === want, 'solveCPM on ' + P.activities.length.toLocaleString('en-GB') + ' activities: makespan ' + r.makespan + ' d as the single copy, ' + Math.round(performance.now() - t0) + ' ms');
}

console.log('pl3-gantt: ' + n + ' checks passed');
