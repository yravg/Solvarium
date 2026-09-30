// Monte Carlo benchmark (F45): reference import, P50/P80/P90 + criticality + tornado deltas against a tolerance,
// blocking on a different model, and the 5,000-activity run time. Every reference here is SYNTHETIC: it is made
// from a SchedMate run with fixed offsets and is not an export of Spider Project or Primavera Risk Analysis.
// Usage: npm run test:mc-benchmark   (BENCH_ITER=5000 for the full-size timing run; default 300)
import { datasets } from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { parseReference, compare, compatibility, benchmarkMd, syntheticReference, referenceCsv, timeRun, stressProject, triInputs, TOLERANCE } from '../src/analysis/risk/benchmark.js';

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

console.log('preconditions');
ok(compatibility(res, P, ref.meta).rows.every(r => r.state === 'same' || r.state === 'n/a') && compatibility(res, P, ref.meta).blocked === false, 'same network, distributions and iterations');
const other = compare(res, P, { ...ref, meta: { ...ref.meta, iterations: 5000 } }, { startDate: START });
ok(other.blocked && other.checks.length === 0 && other.compat.rows.find(r => r.key === 'iterations').state === 'differs', 'different iterations stop the comparison before any check');
ok(compare(res, P, { ...ref, meta: { ...ref.meta, activities: 31 } }, { startDate: START }).blocked, 'a different network stops it');
const seedOnly = compare(res, P, { ...ref, meta: { ...ref.meta, seed: 7 } }, { startDate: START });
ok(!seedOnly.blocked && seedOnly.compat.rows.find(r => r.key === 'seed').state === 'warn', 'a different seed only warns');
ok(/pass · \d+ warn · \d+ fail/.test(benchmarkMd(ok0, { reference: 'x' })) && /Spider Project/.test(benchmarkMd(ok0)) && /did not compare/.test(benchmarkMd(other)), 'report text: counts, reference tool, blocked notice');

console.log('5,000 activities');
{
  const iterations = +process.env.BENCH_ITER || 300;
  const t = timeRun(P, { n: 5000, iterations, budgetS: 60 });
  ok(t.ok && t.activities === 5000 && t.links > 4000 && t.iterations === iterations, `stress network: ${t.activities} activities, ${t.links} links, ${t.iterations} iterations run`);
  ok(t.seconds > 0 && t.perSecond > 0 && t.pass === (t.seconds <= 60) && Math.abs(t.share - t.seconds / 60) < 1e-9, `measured ${t.seconds.toFixed(1)} s · ${t.perSecond} iterations/s · ${Math.round(t.share * 100)}% of the 60 s budget`);
  const slow = timeRun(P, { n: 50, iterations: 5, budgetS: 1, run: (B, c, o) => simulate(B, c, o), now: (() => { let k = 0; return () => (k++ ? 2500 : 0); })() });
  ok(!slow.pass && slow.seconds === 2.5 && slow.share === 2.5, 'over budget reads as not passing');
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
  ok(/Spider Project/.test(h) && /Primavera Risk Analysis/.test(h) && /main/.test(h) && /additional/.test(h) && /data-testid="bench-tol-finishWd"/.test(h) && /Not measured yet/.test(h), 'both tools with main / additional, tolerance inputs, run-time card');
  an = { risk: { result: res } };
  h = html();
  ok(/data-testid="bench-empty"/.test(h) && /Import a reference file/.test(h) && !/bench-synthetic"[^>]*disabled/.test(h), 'stored run, no reference: asks for a file, synthetic button on');
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: { ...ref, name: 'synthetic reference' } } } } };
  h = html();
  ok(/data-testid="bench-synthetic-tag"/.test(h) && /Not an export of the tool/.test(h) && /data-testid="bench-finish"/.test(h) && /data-testid="bench-ci"/.test(h) && /P90/.test(h) && /\d+ pass/.test(h), 'synthetic reference stated as such; finish table, criticality table, counts shown');
  ok(!/bench-blocked/.test(h) && (h.match(/>same</g) || []).length >= 4, 'compatibility table: same model rows');
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: { ...ref, meta: { ...ref.meta, iterations: 5000 } } } } } };
  h = html();
  ok(/data-testid="bench-blocked"/.test(h) && !/data-testid="bench-finish"/.test(h), 'different model: blocked notice, no comparison tables');
  an = { risk: { result: res, bench: { tool: 'spider', refs: { spider: ref }, tol: { finishWd: 0, ciPts: 0.01 } } } };
  ok(/>fail</.test(html()), 'tolerance is read from the bag: a zero band fails small deltas');
  an = { risk: { result: res, bench: { tool: 'pra', timing: { seconds: 3.6, activities: 5000, links: 6829, iterations: 300, perSecond: 83, budgetS: 60, share: 0.06, pass: true } } } };
  h = html();
  ok(/data-testid="bench-seconds"[^>]*>3\.6 s/.test(h) && /6% of the 60 s budget/.test(h), 'run-time card shows measured seconds and share of the budget');
}

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ Monte Carlo benchmark suite passed');
process.exit(fails ? 1 : 0);
