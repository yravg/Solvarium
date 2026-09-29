// Monte Carlo suite (T-45-11): zero-variance equality, seed repeatability and a 5,000-activity
// timing run. Usage: npm run test:montecarlo
import { datasets, solveCPM } from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { percentiles } from '../src/analysis/risk/sensitivity.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tri = P => Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
const P = datasets.construction();

console.log('zero variance');
{ const flat = Object.fromEntries(P.activities.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur, dist: 'tri' }]));
  const det = solveCPM(P), r = simulate(P, { inputs: flat }, { iterations: 200, seed: 5 });
  ok(r.ok && r.tracked.every((id, k) => r.finish[k].every(f => f === det.EF[id])), `O = ML = P on every activity → every iteration finishes on the deterministic CPM finish (${det.EF[r.tracked[0]]})`); }

console.log('seed repeatability');
{ const inputs = tri(P), a = simulate(P, { inputs }, { iterations: 500, seed: 42 }), b = simulate(P, { inputs }, { iterations: 500, seed: 42 }), c = simulate(P, { inputs }, { iterations: 500, seed: 43 });
  ok(JSON.stringify(a.finish) === JSON.stringify(b.finish) && JSON.stringify(percentiles(a, 0)) === JSON.stringify(percentiles(b, 0)) && a.fingerprint === b.fingerprint, 'same seed → same histogram draws, P-values and fingerprint');
  ok(c.fingerprint !== a.fingerprint, 'another seed → another fingerprint'); }

console.log('5,000 activities');
{ // ponytail: the construction network copied in parallel until it holds 5,000 activities
  const acts = [];
  for (let c = 0; acts.length < 5000; c++) for (const a of P.activities) if (acts.length < 5000) acts.push({ ...a, id: c + '-' + a.id, preds: a.preds.map(p => ({ ...p, id: c + '-' + p.id })) });
  const B = { ...P, activities: acts }, t0 = Date.now();
  const r = simulate(B, { inputs: tri(B) }, { iterations: 1000, seed: 1 }), ms = Date.now() - t0;
  ok(r.ok && r.iterations === 1000 && r.finish[0].length === 1000, `5,000-activity schedule, 1,000 iterations completed`);
  ok(ms < 120000, `timing: ${ms} ms (limit 120,000 ms; the app runs this in a Web Worker so the page stays responsive)`); }

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ Monte Carlo suite passed');
process.exit(fails ? 1 : 0);
