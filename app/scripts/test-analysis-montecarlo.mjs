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

console.log('hour-resolution CPM per iteration (T-45-07)');
{ const { simulateSteps, runBlock } = await import('../src/analysis/risk/mc.js');
  const { analysisDates } = await import('../src/analysis/parity/api.js');
  const H = { hours: true, startDate: '2026-10-05' };
  const flat = Object.fromEntries(P.activities.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur, dist: 'tri' }]));
  const z = simulate(P, { inputs: flat }, { iterations: 100, seed: 5, ...H });
  const gantt = analysisDates({ project: P, startDate: '2026-10-05' }).finish; // the deterministic analysis CPM finish
  ok(z.hours && z.hours.finish.every(f => f === z.hours.det) && Math.floor(z.hours.det / 3600000) === Math.floor(gantt / 3600000), 'zero uncertainty: every iteration finishes on the deterministic CPM finish to the hour (' + new Date(z.hours.det).toISOString().slice(0, 16) + ')');
  const inputs = tri(P), a = simulate(P, { inputs }, { iterations: 300, seed: 42, ...H }), b = simulate(P, { inputs }, { iterations: 300, seed: 42, ...H }), c = simulate(P, { inputs }, { iterations: 300, seed: 43, ...H });
  ok(JSON.stringify(a.hours.finish) === JSON.stringify(b.hours.finish) && a.fingerprint === b.fingerprint && c.fingerprint !== a.fingerprint, 'hour finishes repeat with the seed and enter the fingerprint');
  ok(new Set(a.hours.finish.map(t => new Date(t).getUTCHours())).size > 2, 'sampled finishes land on different hours of the working day, not only on day ends');
  const g = simulateSteps(P, { inputs }, { iterations: 300, seed: 42, ...H });
  let r = g.next(), k = 0;
  while (!r.done) r = g.next(++k >= 120 ? 'stop' : undefined);
  const part = r.value;
  ok(part.cancelled && part.cancelled.at === 120 && part.cancelled.of === 300 && part.iterations === 120 && JSON.stringify(part.finish[0]) === JSON.stringify(a.finish[0].slice(0, 120)) && part.hours.finish.length === 120, 'cancel at 120 of 300 keeps the 120 iterations done, labelled cancelled');
  ok(runBlock(P) === null, 'a clean schedule may run');
  const open = runBlock({ ...P, activities: [...P.activities, { id: 'X9', name: 'dangling', dur: 2, preds: [{ id: P.activities[0].id, type: 'FS', lag: 0 }], req: {} }] });
  ok(open && open.code === 'open' && open.ids.includes('X9'), 'an open end blocks Run and names the activity');
  const loopP = { ...P, activities: P.activities.map((a, i) => (i === 0 ? { ...a, preds: [...a.preds, { id: P.activities[P.activities.length - 1].id, type: 'FS', lag: 0 }] } : a)) };
  ok((runBlock(loopP) || {}).code === 'loop', 'a logic loop blocks Run');
  ok((runBlock({ ...P, calendars: {} }) || {}).code === 'nocal', 'no calendar blocks Run'); }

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
