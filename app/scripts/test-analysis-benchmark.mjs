// Monte Carlo benchmark (F45): reference import, P50/P80/P90 + criticality + tornado deltas against a tolerance,
// blocking on a different model, and the cost per iteration on a 5,000-activity network. Every reference here is SYNTHETIC: it is made
// from a SchedMate run with fixed offsets and is not an export of Spider Project or Primavera Risk Analysis.
// Usage: npm run test:mc-benchmark   (BENCH_ITER=n sets the iterations of the per-iteration timing run; default 300)
import { readFileSync } from 'fs';
import { datasets } from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { parseReference, compare, compatibility, benchmarkMd, syntheticReference, referenceCsv, timeRun, stressProject, triInputs, refCdf, basisOf, TOLERANCE } from '../src/analysis/risk/benchmark.ts';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = datasets.construction(), START = '2024-07-15';
const res = simulate(P, { inputs: triInputs(P) }, { iterations: 1000, seed: 42 });
res.names = Object.fromEntries(P.activities.map(a => [a.id, a.name]));

console.log('reference import (synthetic files)');
const ref = syntheticReference(res, P, START, { tool: 'spider' });
const csv = referenceCsv(ref), back = parseReference(csv);
ok(back.ok && back.tool === 'spider' && back.meta.iterations === 1000 && back.rows.length === ref.rows.length && /synthetic reference/.test(csv), 'CSV round-trips, states that it is synthetic, names the tool and the iterations');
ok(back.rows.find(r => r.p90).p90 === ref.rows.find(r => r.p90).p90 && back.rows.some(r => r.ci != null && r.rank != null), 'P-dates, criticality and tornado rank read back');
const json = parseReference(JSON.stringify({ tool: 'Primavera Risk Analysis', iterations: 1000, rows: [{ 'Activity ID': 'A1', 'P50': '05/12/2024', 'Criticality Index': 0.84, 'Tornado Rank': 2 }, { 'Activity ID': 'A2', 'P50': 120, 'Criticality Index': 0.1 }] }));
ok(json.ok && json.tool === 'pra' && json.rows[0].p50 === '05/12/2024' && Math.abs(json.rows[0].ci - 84) < 1e-9 && json.rows[1].p50 === 120 && json.meta.iterations === 1000, 'JSON: header aliases, tool name, dd/mm/yyyy and index P-values, criticality as a share');
ok(!parseReference('').ok && !parseReference('{bad').ok && !parseReference('a,b\n1,2').ok && /id column/.test(parseReference('a,b\n1,2').error), 'empty, invalid and column-less files refused with a reason');

console.log('comparison');
const ok0 = compare(res, P, ref, { startDate: START });
ok(!ok0.blocked && ok0.checks.length > 10 && ok0.checks.some(c => c.kind === 'finish') && ok0.checks.some(c => c.kind === 'ci') && ok0.checks.some(c => c.kind === 'rank'), 'checks cover finish percentiles, criticality index and tornado rank');
const p90 = ok0.checks.find(c => c.measure === 'P90');
ok(p90 && p90.unit === 'wd' && Math.abs(p90.delta) <= 1 && ['pass', 'warn'].includes(p90.result) && ok0.checks.filter(c => c.measure !== 'P90' && c.kind === 'finish').every(c => c.delta === 0 && c.result === 'pass'), 'finish deltas in working days: P50 and P80 equal, P90 one day later stays inside ± ' + TOLERANCE.finishWd);
const ci = ok0.checks.filter(c => c.kind === 'ci');
ok(ci.every(c => Math.abs(c.delta) < 1 && c.result === 'pass') && ok0.checks.filter(c => c.kind === 'rank').every(c => c.delta === 0), 'criticality within a point and tornado ranks equal to the reference');
ok(ok0.ok && ok0.counts.fail === 0 && ok0.counts.pass + ok0.counts.warn + ok0.counts.fail === ok0.checks.length, 'a close reference passes overall');
const far = compare(res, P, syntheticReference(res, P, START, { bump: { [ref.rows.find(r => r.rank === 2).id]: 4.6 } }), { startDate: START });
ok(!far.ok && far.counts.fail === 1 && far.checks.find(c => c.result === 'fail').kind === 'ci', 'a criticality 4.6 pts off (band ± ' + TOLERANCE.ciPts + ') fails and fails the benchmark');
const near = compare(res, P, syntheticReference(res, P, START, { bump: { [ref.rows.find(r => r.rank === 2).id]: 3.2 } }), { startDate: START });
ok(near.ok && near.counts.warn >= 1, 'a gap inside the band but past 75% of it warns and does not fail');
const late = compare(res, P, syntheticReference(res, P, START, { p90Days: 6 }), { startDate: START });
ok(!late.ok && late.checks.find(c => c.measure === 'P90').result === 'fail' && late.checks.find(c => c.measure === 'P90').delta < -1, 'a P90 several working days later than ours fails, delta negative (ours earlier)');
const wide = compare(res, P, syntheticReference(res, P, START, { p90Days: 6 }), { startDate: START, tol: { finishWd: 10 } });
ok(wide.ok, 'the tolerance is an input');
const swapped = { ...ref, rows: ref.rows.map(r => (r.rank === 1 ? { ...r, rank: 4 } : r)) };
ok(compare(res, P, swapped, { startDate: START }).checks.some(c => c.kind === 'rank' && c.result === 'fail' && c.delta === -3), 'tornado rank off by 3 places fails');
ok(compare(res, P, { ...ref, rows: [...ref.rows, { id: 'ZZ99', p50: null, ci: 50, rank: 1 }] }, { startDate: START }).unmatched.join() === 'ZZ99', 'reference rows without a matching activity are listed, not scored');

console.log('probability of a date, S-curve, rank basis');
{
  const sorted = Array.from(res.finish[0]).sort((a, b) => a - b), q = (x) => sorted[Math.floor(x * (sorted.length - 1))];
  const iso = (t) => new Date(Date.parse(START) + (t - 1) * 86400000).toISOString().slice(0, 10);
  const dates = [{ key: 'contract', label: 'contract', iso: iso(q(0.15)) }, { key: 'ld', label: 'LD date', iso: iso(q(0.5)) }];
  const back2 = parseReference(csv);
  ok(back2.meta.rankBasis === 'ssi' && Object.keys(back2.curve).join() === res.tracked[0] && back2.curve[res.tracked[0]].length > 5 && back2.curve[res.tracked[0]].every(x => x.p >= 0 && x.p <= 1) && back2.rows.length === ref.rows.length, 'CSV carries the rank basis and the S-curve points; curve rows are not result rows');
  ok(/,date,probability/.test(csv) && JSON.stringify(parseReference(csv).curve) === JSON.stringify(parseReference(referenceCsv(back2)).curve), 'curve points survive a second CSV round trip');
  const pj = parseReference(JSON.stringify({ tool: 'Spider Project', rankBasis: 'criticality index', rows: [{ id: 'M', date: '2024-12-01', probability: 0.5 }, { id: 'M', date: '2024-12-05', probability: '80%' }] }));
  ok(pj.ok && pj.meta.rankBasis === 'criticality' && pj.rows.length === 0 && pj.curve.M.length === 2 && pj.curve.M[0].p === 0.5 && pj.curve.M[1].p === 0.8, 'JSON: rank basis names, fraction and percent probabilities');
  ok(basisOf('SSI') === 'ssi' && basisOf('Criticality index') === 'criticality' && basisOf('cruciality') === 'cruciality' && basisOf('Duration correlation') === 'correlation' && basisOf('') === null, 'rank basis names read');
  const pts = [{ t: 10, p: 0.1 }, { t: 14, p: 0.5 }, { t: 16, p: 0.9 }];
  ok(Math.abs(refCdf(pts, 12) - 0.3) < 1e-12 && refCdf(pts, 14) === 0.5 && refCdf(pts, 16) === 0.9 && refCdf(pts, 9) === null && refCdf(pts, 17) === null && refCdf([], 5) === null, 'reference S-curve: linear between its points, never extended past them');

  const c0 = compare(res, P, ref, { startDate: START, dates });
  const pr = c0.checks.filter(c => c.kind === 'prob'), cv = c0.checks.filter(c => c.kind === 'curve');
  ok(pr.length === 2 && pr.every(c => c.unit === 'pts' && c.tol === TOLERANCE.probPts && Math.abs(c.delta + 1) < 0.6 && c.result === 'pass') && pr[0].measure === 'P(≤ contract)' && pr[1].measure === 'P(≤ LD date)', 'probability of the contract and LD dates: reference one point above ours, delta about -1 pt inside ± ' + TOLERANCE.probPts);
  ok(cv.length === 1 && Math.abs(cv[0].delta - 1) < 0.6 && cv[0].result === 'pass' && c0.curves.length === 1 && c0.curves[0].gap === cv[0].delta && c0.curves[0].points.every(x => x.ours >= 0 && x.ref >= 0), 'S-curve max gap about 1 pt, inside ≤ ' + TOLERANCE.curvePts + '; the overlay points are returned');
  ok(compare(res, P, ref, { startDate: START }).checks.every(c => c.kind !== 'prob') && compare(res, P, ref, { startDate: START }).checks.some(c => c.kind === 'curve'), 'no contract or LD date: no probability rows, the S-curve is still compared');
  const off = compare(res, P, syntheticReference(res, P, START, { curveGap: 5 }), { startDate: START, dates });
  ok(!off.ok && off.checks.filter(c => c.kind === 'prob' && c.result === 'fail').length >= 1 && off.checks.find(c => c.kind === 'curve').result === 'fail', 'a reference curve 5 pts above ours fails the probability rows and the S-curve gap');
  ok(compare(res, P, ref, { startDate: START, dates: [{ key: 'x', label: 'far', iso: '2030-01-01' }] }).checks.every(c => c.kind !== 'prob'), 'a date outside the reference curve is not scored');
  ok(compare(res, P, ref, { startDate: START, dates, tol: { probPts: 0.1, curvePts: 0.1 } }).checks.filter(c => c.kind === 'prob' || c.kind === 'curve').every(c => c.result === 'fail'), 'both new tolerances are inputs');

  ok(c0.rank.state === 'same' && c0.rank.ref === 'ssi' && c0.checks.filter(c => c.kind === 'rank').every(c => c.basis === 'ssi'), 'rank basis stated as SSI: rank rows scored on SSI');
  const noBasis = compare(res, P, { ...ref, meta: { ...ref.meta, rankBasis: undefined } }, { startDate: START });
  ok(noBasis.rank.state === 'unstated' && noBasis.checks.every(c => c.kind !== 'rank') && noBasis.checks.some(c => c.kind === 'ci'), 'no rank basis stated: rank not compared (criticality still is)');
  const cor = compare(res, P, { ...ref, meta: { ...ref.meta, rankBasis: 'correlation' } }, { startDate: START });
  ok(cor.rank.state === 'unsupported' && cor.rank.ref === 'correlation' && cor.checks.every(c => c.kind !== 'rank'), 'a basis SchedMate does not rank on is named and not compared');
  const critRef = { ...ref, meta: { ...ref.meta, rankBasis: 'criticality' }, rows: ref.rows.map(r => (r.rank != null ? { ...r, rank: null } : r)) };
  const top = ref.rows.filter(r => r.rank != null).map(r => r.id).slice(0, 3);
  const critRows = critRef.rows.map(r => (top.includes(r.id) ? { ...r, rank: 1 } : r));
  const cr = compare(res, P, { ...critRef, rows: critRows }, { startDate: START });
  ok(cr.rank.state === 'same' && cr.checks.filter(c => c.kind === 'rank').length === 3 && cr.checks.filter(c => c.kind === 'rank').every(c => c.basis === 'criticality' && c.ours >= 1), 'criticality basis: our rank is by criticality index, not SSI');
  ok(/Tornado rank basis: ssi/.test(benchmarkMd(c0)) && /does not state one/.test(benchmarkMd(noBasis)) && /does not rank on/.test(benchmarkMd(cor)) && /S-curve \S+: max gap/.test(benchmarkMd(c0)) && /P\(≤ LD date\)/.test(benchmarkMd(c0)), 'report text names the rank basis, the probability rows and the S-curve gap');
}

console.log('preconditions');
ok(compatibility(res, P, ref.meta).rows.every(r => r.state === 'same' || r.state === 'n/a') && compatibility(res, P, ref.meta).blocked === false, 'same network, distributions and iterations');
const other = compare(res, P, { ...ref, meta: { ...ref.meta, iterations: 5000 } }, { startDate: START });
ok(other.blocked && other.checks.length === 0 && other.compat.rows.find(r => r.key === 'iterations').state === 'differs', 'different iterations stop the comparison before any check');
ok(compare(res, P, { ...ref, meta: { ...ref.meta, activities: 31 } }, { startDate: START }).blocked, 'a different network stops it');
const seedOnly = compare(res, P, { ...ref, meta: { ...ref.meta, seed: 7 } }, { startDate: START });
ok(!seedOnly.blocked && seedOnly.compat.rows.find(r => r.key === 'seed').state === 'warn', 'a different seed only warns');
ok(/pass · \d+ warn · \d+ fail/.test(benchmarkMd(ok0, { reference: 'x' })) && /SDPM Layout|Spider Project/.test(benchmarkMd(ok0)) && /did not compare/.test(benchmarkMd(other)), 'report text: counts, reference tool, blocked notice');

console.log('5,000 activities: cost per iteration');
{
  // The Monte Carlo is sized by its cost per iteration, not by a "budget" figure from a short run: 300 iterations say how
  // long ONE iteration takes, and 10,000 iterations (US-MC01) are timed for real by test:montecarlo on the worker pool.
  const iterations = +process.env.BENCH_ITER || 300;
  const appRun = (B, c, o) => simulate(B, c, { ...o, hours: true, startDate: START }); // the app always solves the hour grid too
  const t = timeRun(P, { n: 5000, iterations, budgetS: 60, run: appRun });
  ok(t.ok && t.activities === 5000 && t.links > 4000 && t.iterations === iterations, `stress network: ${t.activities} activities, ${t.links} links, ${t.iterations} iterations run`);
  const ms = t.seconds * 1000 / iterations;
  ok(t.seconds > 0 && t.perSecond > 0 && Math.abs(t.share - t.seconds / 60) < 1e-9 && t.pass === (t.seconds <= 60), `measured ${t.seconds.toFixed(2)} s for ${iterations} iterations: ${ms.toFixed(2)} ms per iteration · ${t.perSecond} iterations per second on one core (day grid and hour grid)`);
  console.log(`    10,000 iterations on ONE core: about ${(ms * 10).toFixed(0)} s (extrapolated from ${iterations} iterations, not measured here; the 10,000-iteration run is timed in test:montecarlo)`);
  ok(ms < 12, `at most 12 ms per iteration (the engine path it replaced took 40 to 60 ms): ${ms.toFixed(2)} ms`);
  const slow = timeRun(P, { n: 50, iterations: 5, budgetS: 1, run: (B, c, o) => simulate(B, c, o), now: (() => { let k = 0; return () => (k++ ? 2500 : 0); })() });
  ok(!slow.pass && slow.seconds === 2.5 && slow.share === 2.5, 'timeRun: over its budget reads as not passing');
  ok(stressProject(P, 100).activities.length === 100 && new Set(stressProject(P, 100).activities.map(a => a.id)).size === 100, 'stress network has unique ids');
}

console.log('screen');
{
  const { build } = await import('esbuild'), { mkdtempSync, rmSync, writeFileSync } = await import('node:fs'), { join, dirname } = await import('node:path'), { fileURLToPath, pathToFileURL } = await import('node:url');
  const { makeAnalysisContext, AREAS } = await import('../src/analysis/context.js'), { solveCPM } = await import('../src/engine/engine.js');
  const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.an-bm-'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Benchmark } from ${JSON.stringify(join(here, '../src/views/analysis/risk/Benchmark.jsx').split(String.fromCharCode(92)).join('/'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
  let M;
  try {
    await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'bundle.mjs'), jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
    M = await import(pathToFileURL(join(tmp, 'bundle.mjs')).href);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  const cpm = solveCPM(P);
  let an = { risk: {} };
  const mk = () => makeAnalysisContext({ tab: 'risk', subState: { risk: 'benchmark' }, go: () => {}, v: {}, E: null, project: P, cpm, startDate: START, datasetKey: 'construction', an,
    setAn: (k, patch) => { const prev = an[k] || {}; an = { ...an, [k]: { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) } }; }, toast: () => {} });
  const html = () => M.renderToString(M.createElement(M.Benchmark, { ctx: mk() })).replace(/<!-- -->/g, '');
  ok(AREAS.risk.subs.some(s => s.key === 'benchmark'), 'Risk has a Benchmark sub-tab');
  let h = html();
  ok(/data-testid="bench-empty"/.test(h) && /Run the simulation on the Results tab first/.test(h) && /data-testid="bench-synthetic"[^>]*disabled/.test(h) && !/bench-finish/.test(h), 'no stored run: message, synthetic button off, no tables');
  ok(/SDPM Layout|Spider Project/.test(h) && /Primavera Risk Analysis/.test(h) && /main/.test(h) && /additional/.test(h) && /data-testid="bench-tol-finishWd"/.test(h) && /Not measured yet/.test(h), 'both tools with main / additional, tolerance inputs, run-time card');
  an = { risk: { result: res } };
  h = html();
  ok(/data-testid="bench-empty"/.test(h) && /Import a reference file/.test(h) && !/bench-synthetic"[^>]*disabled/.test(h), 'stored run, no reference: asks for a file, synthetic button on');
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: { ...ref, name: 'synthetic reference' } } } } };
  h = html();
  ok(/data-testid="bench-synthetic-tag"/.test(h) && /Not an export of the tool/.test(h) && /data-testid="bench-finish"/.test(h) && /data-testid="bench-ci"/.test(h) && /P90/.test(h) && /\d+ pass/.test(h), 'synthetic reference stated as such; finish table, criticality table, counts shown');
  ok(!/bench-blocked/.test(h) && (h.match(/>same</g) || []).length >= 4, 'compatibility table: same model rows');
  ok(/data-testid="bench-curve"/.test(h) && /data-testid="bench-curve-maxgap"[^>]*>max gap [\d.]+ pt at \d\d\/\d\d/.test(h) && /data-testid="bench-curve-gap"/.test(h) && /S-curves · finish of/.test(h) && /data-testid="bench-curve-toggle"[^>]*>Table</.test(h), 'S-curve overlay: both curves, gap shading, max gap and its date, chart / table toggle');
  ok(/P\(≤ contract \d\d\/\d\d\)/.test(h) && /P\(≤ LD date \d\d\/\d\d\)/.test(h) && /S-curve max gap/.test(h) && /data-testid="bench-tol-probPts"/.test(h) && /data-testid="bench-tol-curvePts"/.test(h), 'probability-of-date rows for the contract and LD dates, S-curve gap row, both new tolerance inputs');
  ok(/data-testid="bench-rank-basis" data-state="same"[^>]*>Tornado rank compared on SSI/.test(h), 'rank basis stated on the screen');
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: { ...ref, meta: { ...ref.meta, rankBasis: undefined } } } } } };
  ok(/data-state="unstated"[^>]*>The reference does not state its tornado rank basis/.test(html()), 'no rank basis in the file: the screen says rank is not compared');
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: { ...ref, meta: { ...ref.meta, rankBasis: 'correlation' } } } } } };
  ok(/data-state="unsupported"[^>]*>The reference ranks on CORRELATION/.test(html()), 'a rank basis SchedMate lacks is named');
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: { ...ref, name: 'synthetic reference' } } } } };
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: { ...ref, meta: { ...ref.meta, iterations: 5000 } } } } } };
  h = html();
  ok(/data-testid="bench-blocked"/.test(h) && !/data-testid="bench-finish"/.test(h), 'different model: blocked notice, no comparison tables');
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: ref }, tol: { finishWd: 0, ciPts: 0.01 } } } };
  ok(/>fail</.test(html()), 'tolerance is read from the bag: a zero band fails small deltas');
  an = { risk: { result: res, bench: { tool: 'pra', timing: { seconds: 3.6, activities: 5000, links: 6829, iterations: 300, perSecond: 83, budgetS: 60, share: 0.06, pass: true } } } };
  h = html();
  ok(/data-testid="bench-seconds"[^>]*>3\.6 s/.test(h) && /6% of the 60 s budget/.test(h), 'run-time card shows measured seconds and share of the budget');
  an = { risk: { result: res, bench: { tool: 'pra', timing: { seconds: 21.4, activities: 5000, links: 6829, iterations: 10000, perSecond: 467, budgetS: 60, share: 0.36, pass: true, workers: 8 } } } };
  h = html();
  ok(/data-testid="bench-seconds"[^>]*>21\.4 s/.test(h) && /467 it\/s · 8 workers/.test(h.replace(/<!-- -->/g, '')) || /8 workers/.test(h), 'run-time card names the workers of the pool');
  // the timing run goes through startSimulation (the Risk screens' worker pool) at the 10,000-iteration floor, not one bare worker at 5,000
  const src = readFileSync(new URL('../src/views/analysis/risk/Benchmark.jsx', import.meta.url), 'utf8'), pool = await import('../src/analysis/risk/mcPool.js');
  ok(/startSimulation\(/.test(src) && !/new Worker\(/.test(src) && !/mc\.worker/.test(src) && /BENCH_ITERATIONS = LOW_ITERATIONS/.test(src) && pool.LOW_ITERATIONS === 10000 && /startTiming\(ctx, BENCH_ITERATIONS, 60\)/.test(src) && !/startTiming\(ctx, 5000/.test(src), 'the run-time card starts startSimulation with LOW_ITERATIONS (10,000), not a bare 5,000-iteration worker');
}

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ Monte Carlo benchmark suite passed');
process.exit(fails ? 1 : 0);
