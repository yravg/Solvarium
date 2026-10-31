// Risk area (F24–F32, F45): seeded Monte Carlo core, read-outs, and every risk screen rendering
// with the demo context. Runs on the engine's construction dataset; no client files.
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { datasets, solveCPM, computeDragTable } from '../src/engine/engine.js';
import { simulate, prepare } from '../src/analysis/risk/mc.js';
import { checkOmlp, makeRng, inverse, pct } from '../src/analysis/risk/sample.js';
import { spearman } from '../src/analysis/risk/correlate.js';
import { fnv1a } from '../src/analysis/risk/fingerprint.js';
import { confidenceMd, confidenceResults, percentiles, probBy, ssiTornado, crucialityTornado, costTornado, pathTable, nearCritical, mergeBias, convergence, heuristic } from '../src/analysis/risk/sensitivity.js';
import { makeAnalysisContext } from '../src/analysis/context.js';
import { ldDays, ldSummary, contractTracked, contractActIssues, ldBasisOf, ldMoneyHistogram, ldDelayCurve, ldTradeoff, tradeoffExport, exposureMoney } from '../src/analysis/risk/exposure.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = datasets.construction();
const tri = (lo, hi) => Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * lo), ml: a.dur, p: Math.round(a.dur * hi), dist: 'tri' }]));
const inputs = tri(0.9, 1.4);

console.log('F24 sampling and determinism');
ok(/A1: O \(5\) is greater than ML \(4\)/.test(checkOmlp('A1', { o: 5, ml: 4, p: 6 }) || ''), 'O > ML error names the activity');
ok(!checkOmlp("A1", { o: 3, ml: 4, p: 6 }), 'valid O ≤ ML ≤ P passes');
const r1 = simulate(P, { inputs }, { iterations: 400, seed: 7 });
const r2 = simulate(P, { inputs }, { iterations: 400, seed: 7 });
const r3 = simulate(P, { inputs }, { iterations: 400, seed: 8 });
ok(r1.ok && JSON.stringify(percentiles(r1, 0)) === JSON.stringify(percentiles(r2, 0)), 'same seed and iterations → identical P-values');
ok(JSON.stringify(r1.finish[0]) !== JSON.stringify(r3.finish[0]), 'different seed → different draws');
const pv = percentiles(r1, 0);
const cplt = P.activities.find(a => a.status === 'Complete');
const bad = P.activities.find(a => a.dur >= 3 && a.status !== 'Complete');
const rs = simulate(P, { inputs: { ...inputs, ZZ9: { o: 1, ml: 2, p: 3 }, [bad.id]: { o: 9, ml: 2, p: 3 }, ...(cplt ? { [cplt.id]: { o: 1, ml: 2, p: 3 } } : {}) } }, { iterations: 50, seed: 7 });
ok(rs.ok && rs.skipped.some(s => s.id === 'ZZ9' && s.reason === 'unknown') && rs.skipped.some(s => s.id === bad.id && s.reason === 'range' && /greater than ML/.test(s.detail)), `skipped-input records: ${rs.skipped.map(s => s.id + ':' + s.reason).join(', ')}`);
ok(!rs.modelled.includes(bad.id) && rs.unmodelled.includes(bad.id) && r1.skipped.length === 0, 'a skipped input runs deterministic and is listed unmodelled; clean inputs skip none');
ok(/^[0-9a-f]{8}$/.test(r1.fingerprint) && r1.fingerprint === r2.fingerprint && r1.fingerprint !== r3.fingerprint, `same seed → same fingerprint (${r1.fingerprint}); another seed → another (${r3.fingerprint})`);
ok(fnv1a('') === '811c9dc5' && fnv1a('a') === 'e40c292c', 'FNV-1a reference values');
ok(pv[10] <= pv[50] && pv[50] <= pv[80] && pv[80] <= pv[90], 'P10 ≤ P50 ≤ P80 ≤ P90');
ok(pv[80] >= solveCPM(P).EF[r1.tracked[0]], 'P80 at or after the deterministic finish when every spread is ≥ ML');
const zero = simulate(P, {}, { iterations: 50, seed: 1 });
ok(new Set(zero.finish[0]).size === 1 && zero.finish[0][0] === solveCPM(P).EF[zero.tracked[0]], 'no inputs → deterministic finish every iteration');
ok(zero.unmodelled.length > 0 && r1.unmodelled.length < zero.unmodelled.length, 'unmodelled activities listed and counted');
const t0 = Date.now(); simulate(P, { inputs }, { iterations: 2000, seed: 3 }); const ms = Date.now() - t0;
ok(ms < 20000, `2,000 iterations in ${ms} ms`);
const conv = convergence(r1);
ok(conv.points.length >= 2 && typeof conv.converged === 'boolean', 'convergence trace carries P80 per checkpoint');
let u = makeRng(1)(); ok(inverse({ o: 1, ml: 2, p: 3, dist: 'tri' }, 0.5) === 2, 'triangular median of 1/2/3 is 2'); void u;

console.log('F26/F27 register and tornados');
const events = [{ id: 'R-1', acts: ['A24'], prob: 0.9, o: 2, ml: 5, p: 9, cost: 2, postProb: 0.2 }, { id: 'R-2', acts: ['A5'], prob: 0.1, o: 1, ml: 1, p: 2 }];
const re = simulate(P, { inputs, events }, { iterations: 500, seed: 5 });
const rp = simulate(P, { inputs, events, mode: 'post' }, { iterations: 500, seed: 5 });
ok(re.events.length === 2 && re.events[0].fired > 400, 'events fire at their probability');
ok(percentiles(rp, 0)[80] <= percentiles(re, 0)[80], 'post-mitigation P80 ≤ pre-mitigation P80');
const ct = crucialityTornado(re), st = ssiTornado(re);
ok(ct.every((x, i) => i === 0 || ct[i - 1].cruciality >= x.cruciality) && st.every((x, i) => i === 0 || st[i - 1].ssi >= x.ssi), 'tornados sorted by cruciality and SSI');
ok(!('correlation' in (ct[0] || {})) && !('correlation' in (st[0] || {})), 'tornado rows carry no correlation ranking');

console.log('F28 paths');
const pt = pathTable(re, 4);
ok(pt.rows.length > 0 && pt.rows[0].acts.length > 1 && Math.abs(re.paths.reduce((s, p) => s + p.index, 0) - 1) < 1e-9, 'driving paths cover every iteration');
ok(pt.rows.every(r => r.hidden === (r.tf > 0 && r.index >= 0.1)), 'hidden critical = positive float and index ≥ 10% (default)');
ok(pathTable(re, 4, 0).rows.every(r => r.hidden === r.tf > 0) && pathTable(re, 4, 1.01).rows.every(r => !r.hidden), 'hidden-critical threshold is adjustable');
ok(nearCritical(re, Infinity, 0.5).every(a => a.ci >= 0.5) && nearCritical(re, Infinity, 0.5).length <= nearCritical(re, Infinity, 0.1).length, 'near-critical threshold narrows the list');
ok(mergeBias(re, Infinity, 3).every(m => m.gap >= 3) && mergeBias(re, Infinity, 0).every(m => m.gap >= 1), 'merge-bias gap threshold, never below 1 wd');
ok(heuristic(P, solveCPM(P)).length > 0, 'pre-run criticality heuristic per WBS');
const rc = simulate(P, { inputs }, { iterations: 60, seed: 2, rc: true });
ok(rc.ok && rc.rc && percentiles(rc, 0)[50] >= percentiles(simulate(P, { inputs }, { iterations: 60, seed: 2 }), 0)[50], 'resource-constrained mode runs and is no earlier');

console.log('F29 weather');
const wx = { acts: ['A18', 'A28'], monthly: Array(12).fill(0.5), allowanceWd: 4, treatment: 'included', day0Month: 6 };
const rw = simulate(P, { inputs, weather: wx }, { iterations: 300, seed: 9 });
const rwc = simulate(P, { inputs, weather: { ...wx, treatment: 'claimable' } }, { iterations: 300, seed: 9 });
ok(rw.weather && rw.weather.down.some(x => x > 0), 'weather downtime sampled from monthly workability');
ok(percentiles(rwc, 0)[80] >= percentiles(rw, 0)[80], 'claimable treatment adds full downtime (≥ included beyond allowance)');
const rnw = simulate(P, { inputs, weather: { acts: ['A18'] } }, { iterations: 10, seed: 9 });
ok(rnw.weather === null, 'no hindcast dataset → weather not modelled');

console.log('F31 correlation and branches');
const g = ['A25', 'A26'].filter(id => inputs[id]);
const rcorr = simulate(P, { inputs, groups: [{ id: 'G1', acts: g, rho: 0.8 }] }, { iterations: 3000, seed: 11 });
const pr = prepare(P, { inputs, groups: [{ id: 'G1', acts: g, rho: 0.8 }] });
// sample durations directly to measure achieved Spearman
{
  const rng = makeRng(11); const { drawUniforms, groupIndex } = await import('../src/analysis/risk/correlate.js');
  const gi = groupIndex([{ id: 'G1', acts: g, rho: 0.8 }]); const a = [], b = [];
  for (let i = 0; i < 3000; i++) { const U = drawUniforms(rng, g, gi, 1); a.push(U[0]); b.push(U[1]); }
  const s = spearman(a, b);
  ok(Math.abs(s - 0.8) < 0.05, `achieved Spearman ${s.toFixed(3)} within 0.05 of 0.8`);
}
ok(pr.ok && rcorr.noCorr && rcorr.noCorr.finish0.length === 3000, 'P80 without correlation computed from the same seed');
{
  const gd = rcorr.groupDurs || {}, s = g.length === 2 && gd[g[0]] && gd[g[1]] ? spearman(gd[g[0]], gd[g[1]]) : NaN;
  ok(Math.abs(s - 0.8) <= 0.1, `scatter data: sampled durations of ${g.join(' × ')} measure ρs ${s.toFixed(2)} (set 0.80, within ±0.10)`);
  ok(Object.keys(simulate(P, { inputs }, { iterations: 10, seed: 4 }).groupDurs).length === 0, 'no groups → no scatter data kept');
}
const pa = pct([...rcorr.finish[0]].sort((x, y) => x - y), 0.8), pb = pct([...rcorr.noCorr.finish0].sort((x, y) => x - y), 0.8);
ok(pa >= pb - 1, `correlated P80 (${pa}) within a working day of ≥ uncorrelated (${pb}): two members move the P80 by less than the day it is rounded to`); // WP4: block-seeded streams; the effect here is noise at day resolution
const br0 = simulate(P, { inputs, branches: [{ id: 'B1', after: 'A20', prob: 0, o: 5, ml: 8, p: 12 }] }, { iterations: 200, seed: 4 });
const brN = simulate(P, { inputs }, { iterations: 200, seed: 4 });
ok(JSON.stringify(br0.finish) === JSON.stringify(brN.finish), 'branch at probability 0 gives the no-branch result');
const br1 = simulate(P, { inputs, branches: [{ id: 'B1', after: 'A20', prob: 1, o: 5, ml: 8, p: 12 }] }, { iterations: 200, seed: 4 });
ok(br1.branches[0].fired === 200, 'branch at probability 1 fires every iteration');

console.log('F45 cost');
const cost = { items: { A25: { timeDep: 10, fixed: 5 }, A18: { timeDep: 6, fixed: 4 } }, fixedLo: -0.05, fixedHi: 0.12 };
const rcst = simulate(P, { inputs, events, cost }, { iterations: 500, seed: 6 });
ok(rcst.hasCost && rcst.cost.length === 500 && rcst.cost.every(Number.isFinite), 'cost index sampled per iteration');
{ const ct = costTornado(rcst, 8), top = ct[0];
  ok(ct.length > 0 && ct.every((x, i) => i === 0 || Math.abs(ct[i - 1].r) >= Math.abs(x.r)) && ct.every(x => Math.abs(x.r) <= 1 + 1e-9), `cost tornado ranked by |r| (${top && top.id} r=${top && top.r.toFixed(2)})`);
  ok(ct.filter(x => x.kind === 'activity').every(x => x.id in cost.items ? x.r > 0 : true) && costTornado({ ...rcst, hasCost: false }).length === 0, 'cost tornado: time-dependent activities correlate positively; no cost, no bars'); }
{ const cp = rcst.costParts; ok(['risk', 'time', 'fixed'].every(k => cp[k].length === 500) && rcst.cost.every((c, i) => Math.abs(c - cp.risk[i] - cp.time[i] - cp.fixed[i]) < 1e-9) && cp.risk.some(x => x > 0) && cp.time.every(x => x > 0), 'per-iteration cost breakdown (risk + time + fixed) adds up to the cost'); }

{ const S = await import('../src/analysis/risk/sensitivity.js');
  const cr = S.confidenceResults(rcst, { targets: { 0: solveCPM(P).EF[rcst.tracked[0]] } }), r0 = cr.rows[0];
  ok(cr.schema === 'confidence.v1' && cr.iterations === 500 && cr.rows.length === rcst.tracked.length && r0.p[10] <= r0.p[50] && r0.p[80] <= r0.p[90] && r0.cost && r0.cost[50] <= r0.cost[90] && cr.rows.slice(1).every(x => x.cost === null), 'confidence record: P10–P90 dates per tracked row, cost on completion only');
  ok(r0.bins.reduce((a, b) => a + b.n, 0) === 500 && r0.probTarget === S.probBy(rcst, 0, r0.target) && cr.rows[1].probTarget === null, 'confidence record: histogram bins cover every iteration; probability only where a target is set');
  ok(cr.drivers.duration.length > 0 && cr.drivers.risk.length === 2 && cr.drivers.cost.length > 0 && JSON.stringify(S.confidenceResults(rcst)) === JSON.stringify(S.confidenceResults(rcst)), 'confidence record: duration, risk and cost drivers; same run → same record'); }
{ const S = await import('../src/analysis/risk/sensitivity.js'), { createStore } = await import('../src/projects/store.js'), E = await import('../src/engine/engine.js');
  const cr = S.criticalityResults(rcst, { mode: 'pre', dataDate: 0 });
  ok(cr.schema === 'criticality.v1' && cr.iterations === 500 && cr.dataDate === 0 && Object.keys(cr.index).length === Object.keys(rcst.crit).length && Math.abs(cr.paths.reduce((a, p) => a + p.share, 0) - 1) < 1e-9, 'criticality record: index per activity, paths ranked by share (shares sum to 1), mode, iterations, data date');
  ok(cr.paths.every(p => p.hidden === (p.tf > 0 && p.share >= 0.1)) && cr.hidden.every(id => cr.paths.some(p => p.hidden && p.acts.includes(id))) && cr.merges.every(m => m.gap > 0), 'criticality record: hidden-critical = float > 0 and share ≥ 10 %; merge-bias points carry their gap');
  ok(S.staleReason({ cid: 1, sched: 'a', cost: 'c' }, { cid: 2, sched: 'a', cost: 'c' }) === 'version' && S.staleReason({ cid: 1, sched: 'a', cost: 'c' }, { cid: 1, sched: 'b', cost: 'c' }) === 'schedule'
    && S.staleReason({ cid: 1, sched: 'a', cost: 'c' }, { cid: 1, sched: 'a', cost: 'd' }) === 'cost' && S.staleReason({ cid: 1, sched: 'a', cost: 'c' }, { cid: 1, sched: 'a', cost: 'c' }) === null, 'stale check names version, schedule or cost-input changes; an unchanged run is current');
  const m = {}, st = createStore({ E, storage: { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } } });
  const pj = await st.createProject({ project: E.datasets.construction(), name: 'Res', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id, rs = S.resultsStore(st, cid);
  ok(rs.read('pre') === null && rs.stale('pre', { sched: 'x' }) === null, 'results store: no run yet → read gives null');
  rs.save(rcst, { mode: 'pre', seed: 6, iterations: 500, sched: 'S1', cost: 'C1', at: '2024-07-02T10:00' }, { dataDate: 0 });
  const back = S.resultsStore(st, cid).read('pre');
  ok(back.stamp.cid === cid && back.confidence.schema === 'confidence.v1' && back.criticality.schema === 'criticality.v1' && JSON.stringify(back.criticality) === JSON.stringify(S.criticalityResults(rcst, { mode: 'pre', dataDate: 0 })), 'results store: run kept per version with confidence and criticality records and its stamp');
  ok(rs.stale('pre', { sched: 'S1', cost: 'C1' }) === null && rs.stale('pre', { sched: 'S2', cost: 'C1' }) === 'schedule' && rs.stale('pre', { sched: 'S1', cost: 'C2' }) === 'cost', 'results store: stale check against the current schedule and cost inputs');
  const v2 = await st.saveVersion(cid, { cutoff_date: '2024-08-01' });
  ok(S.resultsStore(st, v2.id).read('pre') === null && rs.read('pre'), 'a new version starts with no results; the older version keeps its run'); }

// Screens: every risk sub-tab renders server-side with the demo context (no window / Worker).
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-risk-'));
const entry = join(tmp, 'entry.jsx');
const norm = p => JSON.stringify(p.split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as RISK } from ${norm(join(here, '../src/views/analysis/risk/index.js'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';
export { saveScenario, loadScenarios, dayIndex, buildCfg, trackedFor, pricedCost, startRun } from ${norm(join(here, '../src/views/analysis/risk/common.jsx'))};
export { ldFigures, refusedText, loadSpread, exposureFile } from ${norm(join(here, '../src/views/analysis/risk/Exposure.jsx'))};
export { records } from ${norm(join(here, '../src/analysis/timecost/model.js'))};
export * as costs from ${norm(join(here, '../src/analysis/timecost/costs.js'))};
export { setupMoney, setupInputs } from ${norm(join(here, '../src/views/analysis/risk/common.jsx'))};
export { registerStore } from ${norm(join(here, '../src/analysis/risk/register.js'))};
export { isStale, projectChanged, cancelRun, saveInputs, savedInputs, riskState } from ${norm(join(here, '../src/views/analysis/risk/common.jsx'))};
export { default as DataTab } from ${norm(join(here, '../src/views/DataTab.jsx'))};
export { ImportReview } from ${norm(join(here, '../src/views/analysis/risk/Inputs.jsx'))};
export { SsiTornado, EventTornado, tornadoSvg } from ${norm(join(here, '../src/views/analysis/risk/Results.jsx'))};
export { critSource, critMarks, critBar, critColor, CritPanel } from ${norm(join(here, '../src/views/GanttCrit.jsx'))};
export { default as GanttTab, loadCrit } from ${norm(join(here, '../src/views/GanttTab.jsx'))};
export { playState, PlayBar } from ${norm(join(here, '../src/views/GanttPlay.jsx'))};
export { tick as playTick } from ${norm(join(here, '../src/analysis/timecost/playback.js'))};
export { uncertaintyToWorkbook, readUncertaintyWorkbook } from ${norm(join(here, '../src/io/xlsxGantt.js'))};`);
const out = join(tmp, 'bundle.mjs');
let M = null;
try {
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  M = await import(pathToFileURL(out).href);
} finally { rmSync(tmp, { recursive: true, force: true }); }

console.log('screens');
const mkCtx = (sub, an = {}, project = null, datasetKey = 'construction') => makeAnalysisContext({ tab: 'risk', subState: { risk: sub }, go: () => {}, v: {}, E: null, project, cpm: project ? solveCPM(project) : null, datasetKey, an, setAn: () => {}, toast: () => {} });
const html = {};
for (const [k, C] of Object.entries(M.RISK)) {
  try { html[k] = M.renderToString(M.createElement(C, { ctx: mkCtx(k) })); } catch (e) { html[k] = 'THROW ' + e.message; }
  ok(!html[k].startsWith('THROW'), `${k} renders with demo ctx${html[k].startsWith('THROW') ? ' · ' + html[k] : ''}`);
}
ok(/ranked by <!-- -->?cruciality|ranked by cruciality/.test(html.results) && /ranked by <!-- -->?SSI|ranked by SSI/.test(html.results), 'Results tornados labelled by cruciality and SSI');
ok(html.results.includes('hidden critical'), 'Results flags a hidden critical path');
// run result in ctx: Results renders the real read-outs
const real = simulate(P, { inputs, events }, { iterations: 300, seed: 42 });
real.stamp = { iterations: 300, seed: 42, mode: 'pre', parity: 'passed', rev: 'rev 07' };
const withRun = M.renderToString(M.createElement(M.RISK.results, { ctx: mkCtx('results', { risk: { result: real } }, P) }));
ok(withRun.includes('data-testid="risk-confidence-md"') && withRun.includes('⤓ PNG') && withRun.includes('⤓ SVG'), 'confidence panel offers a Markdown download; tornado charts offer SVG and PNG (T-48-09)');
{ const cr = confidenceResults(real, { targets: { 0: real.det.EF[real.tracked[0]] } }), md = confidenceMd(cr, { fmt: t => 'd' + t, title: 'T' }).split('\n');
  const row = md.find(l => l.startsWith('| ' + cr.rows[0].name + ' |'));
  ok(md[0] === '# T' && md[2].includes('seed 42') && md.filter(l => l.startsWith('| ') && !l.startsWith('| Finish')).length === cr.rows.length && row && row.includes('| d' + cr.rows[0].p[80] + ' |') && /\d+ %/.test(row), 'Markdown export has one row per finish with P10–P90 dates and P(meet target) as a percentage');
  ok(!md.includes('undefined') && md.join('').indexOf('NaN') < 0, 'Markdown export has no undefined or NaN cells'); }
ok(withRun.includes('data-testid="risk-stamp"') && /seed (<!-- -->)?42/.test(withRun), 'run result shows its seed and parity stamp');
const txt = h => h.replace(/<!-- -->/g, '');

const pathsRun = M.renderToString(M.createElement(M.RISK.paths, { ctx: mkCtx('paths', { risk: { result: real } }, P) }));
ok(pathsRun.includes('risk-ci-gantt') && pathsRun.includes('risk-near-critical') && pathsRun.includes('risk-merge-bias'), 'Paths: criticality Gantt, near-critical and merge bias after a run');
const pathsPre = txt(M.renderToString(M.createElement(M.RISK.paths, { ctx: mkCtx('paths', {}, P, 'custom') })));
ok(pathsPre.includes('min TF') && pathsPre.includes('heuristic, not an index') && !pathsPre.includes('criticality index ·'), 'Paths: heuristic labelled as such before a run');

const badIn = txt(M.renderToString(M.createElement(M.RISK.inputs, { ctx: mkCtx('inputs', { risk: { inputs: { ...inputs, A24: { o: 9, ml: 4, p: 12 } } } }, P) })));
ok(badIn.includes('A24: O (9) is greater than ML (4)') && /disabled=""[^>]*data-testid="risk-inputs-save"|data-testid="risk-inputs-save"[^>]*disabled/.test(badIn), 'Inputs: O > ML names the activity and Save is blocked');
ok(/\d+ unmodelled · deterministic/.test(badIn), 'Inputs: pre-run summary shows the unmodelled count');
ok(badIn.includes('data-testid="risk-crit-coverage"') && /Critical path coverage.*\d+ of \d+ critical activities ranged/.test(badIn), 'Inputs: critical-path coverage strip counts the ranged critical activities');
ok(badIn.includes('data-testid="risk-template-list"') && badIn.includes('Marine works 90/100/150') && badIn.includes('Custom'), 'Inputs: templates panel lists the starter templates with their O/ML/P percentages');
const corrIn = txt(M.renderToString(M.createElement(M.RISK.inputs, { ctx: mkCtx('inputs', { risk: { inputs, groups: [{ id: 'G1', acts: g, rho: 0.8 }], result: rcorr } }, P) })));
{ const bad = txt(M.renderToString(M.createElement(M.RISK.inputs, { ctx: mkCtx('inputs', { risk: { inputs, groups: [{ id: 'G1', acts: ['A25', 'A26'], rho: 0.9 }, { id: 'G2', acts: ['A26', 'A27'], rho: 0.9 }, { id: 'G3', acts: ['A25', 'A27'], rho: -0.9 }] } }, P) })));
  ok(bad.includes('Run blocked: the correlation strengths contradict each other') && /A25–A26 0\.90 → 0\.4\d/.test(bad), 'Inputs: contradicting groups show a run-blocked message with the nearest valid values');
  ok(bad.includes('data-testid="risk-corr-matrix"') && bad.includes('data-testid="risk-corr-inconsistent"') && bad.includes('data-testid="risk-corr-repair"') && /-0\.90 → -0\.\d\d/.test(bad), 'Inputs: matrix view shows the red banner, the A25/A26/A27 matrix with each change previewed in its cell, and the repair list'); }
ok(corrIn.includes('data-testid="risk-corr-consistent"') && !corrIn.includes('risk-corr-repair'), 'Inputs: one consistent group shows the green matrix banner and no repair preview');
ok(corrIn.includes('data-testid="risk-corr-scatter"') && corrIn.includes('data-testid="risk-corr-compare"') && /measured ρs 0\.[789]\d · set 0\.80/.test(corrIn), 'Inputs: scatter card with measured vs set ρs and the with/without compare chart after a run');
{ const fx = txt(M.renderToString(M.createElement(M.RISK.inputs, { ctx: mkCtx('inputs', { risk: { inputs, branches: [{ id: 'B1', name: 'Rework weld', prob: 0.3, after: 'A20', o: 3, ml: 5, p: 8, steps: [{ name: 'Re-inspect', o: 2, ml: 3, p: 5 }], rejoin: 'A18' }] } }, P) })));
  ok(fx.includes('Fragnet: A20 → Rework weld → Re-inspect → A18') && fx.includes('value="Re-inspect"') && fx.includes('Run blocked: branch B1 ties back into A18'), 'Inputs: branch editor shows the fragnet table and blocks a looping tie-back with a plain message'); }
ok(M.projectChanged({ cid: 1, sched: 'a' }, { cid: 2, sched: 'a' }) && M.projectChanged({ cid: 1, sched: 'a' }, { cid: 1, sched: 'b' }) && !M.projectChanged({ cid: 1, sched: 'a' }, { cid: 1, sched: 'a' }) && !M.projectChanged(null, { cid: 2 }), 'a running simulation is cancelled when another version opens or the schedule changes, and only then');
ok(corrIn.includes('P80 with correlation') && corrIn.includes('without'), 'Inputs: P80 with and without correlation shown after a run');

console.log('F26 register');
{
  const R = await import('../src/analysis/risk/register.js');
  const { DEMO_REGISTER, DEMO_HEAT } = await import('../src/analysis/risk/demo.js');
  const cells = {}; for (const r of DEMO_REGISTER) (cells[R.cellOf(r)] = cells[R.cellOf(r)] || []).push(r.id);
  ok(Object.entries(DEMO_HEAT).every(([k, ids]) => JSON.stringify((cells[k] || []).sort()) === JSON.stringify(ids.slice().sort())), 'demo register lands in the heatmap cells as drawn');
  ok(DEMO_REGISTER.every(r => R.score(r) === r.score && R.score(r, true) === r.postScore), 'pre and post scores match the board');
  const props = R.proposeRisks(P, solveCPM(P), null);
  ok(props.length > 0 && props.every(p => p.acts.length), `schedule findings propose ${props.length} risks mapped to activities`);
  { const drag = props.filter(p => p.kind === 'drag');
    ok(drag.length > 0 && drag.every(p => /\d+ wd of drag/.test(p.text) && computeDragTable(P).rows.slice(0, 3).some(r => r.id === p.acts[0])), 'drag proposals name the activities with the most drag on the finish, with their drag in wd (T-47-07)');
    const Q = JSON.parse(JSON.stringify(P)); Q.calendars = P.calendars;
    Q.activities.find(a => a.id === 'A20').preds = []; Q.activities.find(a => a.id === 'A21').preds = [];
    const dq = R.proposeRisks(Q, solveCPM(Q), null).filter(p => p.kind === 'DCMA');
    ok(dq.length > 0 && dq[0].text.startsWith('DCMA Missing logic') && dq[0].acts.some(id => id === 'A20' || id === 'A21'), 'a failing DCMA check proposes a risk mapped to the activities it names');
    const dp = R.proposeRisks(P, solveCPM(P), null).filter(p => p.kind === 'DCMA');
    ok(dp.length === 1 && dp[0].text.startsWith('DCMA Lags: 3 / 41'), 'Riverside Depot fails only the strict DCMA 14 lags check (3 / 41 links over 5 %), so one DCMA proposal');
    const L = JSON.parse(JSON.stringify(P)); L.calendars = P.calendars; for (const a of L.activities) for (const p of a.preds || []) p.lag = 0;
    ok(R.proposeRisks(L, solveCPM(L), null).filter(p => p.kind === 'DCMA').length === 0, 'a schedule that passes DCMA gets no DCMA proposals'); }
  const reg0 = [];
  ok(reg0.length === 0 && R.acceptProposal(reg0, props[0]).length === 1, 'a proposal enters the register only on accept');
  ok(txt(html.register).includes('Edit then accept') && txt(html.register).includes('Reject'), 'Proposed risks offer Accept, Edit then accept and Reject');
  const csv = R.registerToCsv(DEMO_REGISTER.slice(0, 3));
  const back = R.registerFromCsv(csv);
  ok(back.length === 3 && back[0].title === DEMO_REGISTER[0].title && back[2].weather === true && back[0].ml === 5, 'register CSV round trip keeps rows and weather risks');
  const xl = R.registerFromXlsx(R.registerToXlsx(DEMO_REGISTER));
  ok(xl.length === DEMO_REGISTER.length && xl.every((r, i) => r.id === DEMO_REGISTER[i].id && r.title === DEMO_REGISTER[i].title && r.prob === DEMO_REGISTER[i].prob && r.ml == DEMO_REGISTER[i].ml && (r.acts || []).join(' ') === (DEMO_REGISTER[i].acts || []).join(' ')) && xl.filter(r => r.weather).length === DEMO_REGISTER.filter(r => r.o == null && r.ml == null).length, 'register xlsx round trip keeps ids, titles, numbers, mapped activities and weather risks');
  ok(R.registerToXlsx(DEMO_REGISTER.slice(0, 2)).length > 0 && R.registerFromXlsx(R.registerToXlsx([{ id: 'R-9', title: 'A & B "quoted"', acts: ['A1', 'A2'], prob: 25, o: 1, ml: 2, p: 3, status: 'accepted' }]))[0].title === 'A & B "quoted"', 'register xlsx escapes text and reads mapped activities back as a list');
  { let msg = ''; try { R.registerFromXlsx(writeXlsx([{ name: 'Other', rows: [['a', 'b'], [1, 2]] }])); } catch (e) { msg = e.message; } ok(/id and a title/.test(msg), 'register xlsx without an id and title header is refused'); }
  ok(/unknown activity/.test(R.validateRisk({ id: 'R-1', title: 'x', prob: 20, acts: ['ZZ'], o: 1, ml: 2, p: 3 }, new Set(['A1']))), 'unknown mapped activity refused');
  const regHtml = txt(M.renderToString(M.createElement(M.RISK.register, { ctx: mkCtx('register', {}, P) })));
  ok(regHtml.includes('R-09') && regHtml.includes('Proposed from schedule analysis') && regHtml.includes('Mitigation cost') && regHtml.includes('P80 pre'), 'Register: table, proposals, heatmap and pre/post P80 with mitigation cost');
  { const { createStore } = await import('../src/projects/store.js'), E = await import('../src/engine/engine.js');
    const m = {}, st = createStore({ E, storage: { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } } });
    const pj = await st.createProject({ project: E.datasets.construction(), name: 'Rk', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id, rs = R.registerStore(st, cid);
    const r1 = { id: 'R-01', title: 'Late steel', acts: ['A18'], prob: 40, postProb: 20, o: 2, ml: 4, p: 9, cost: 1.5, owner: 'PM', due: '2024-09-01', mitigation: 'Early order', status: 'accepted' };
    ok(/probability/.test(rs.saveRisk({ ...r1, prob: 140 }).error) && rs.list().length === 0, 'risk store: an invalid risk is refused with a message, nothing saved');
    rs.saveRisk(r1); rs.saveRisk({ ...r1, id: 'R-02', title: 'Crane down', status: 'closed' }); rs.saveRisk({ ...r1, id: 'R-03', title: 'Permit' }); rs.deleteRisk('R-03');
    const again = R.registerStore(st, cid).list();
    ok(again.length === 2 && JSON.stringify(again.find(r => r.id === 'R-01')) === JSON.stringify({ ...r1 }), 'risk store: add, edit and delete per version; a fresh read returns every value unchanged');
    const v2 = await st.saveVersion(cid, { cutoff_date: '2024-08-01' }), r2 = R.registerStore(st, v2.id);
    ok(r2.list().map(r => r.id).join() === 'R-01' && rs.list().length === 2, 'new version carries open risks only; the closed risk stays on the version it was closed on');
    r2.saveRisk({ ...r1, prob: 10 });
    ok(rs.list().find(r => r.id === 'R-01').prob === 40, 'editing the carried risk leaves the older version unchanged'); }
  { const E = await import('../src/engine/engine.js'), st = M.records(), Q = E.datasets.construction(), LDREF = { exhibit: 'C', clause: '12.4', page: '41' };
    const pj = await st.createProject({ project: Q, name: 'Stored', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id;
    M.registerStore(st, cid).saveRisk({ id: 'R-07', title: 'Stored crane risk', acts: ['A18'], prob: 60, postProb: 30, o: 2, ml: 12, p: 20, status: 'accepted' });
    st.setSession(pj.id, cid);
    const h = txt(M.renderToString(M.createElement(M.RISK.register, { ctx: mkCtx('register', {}, Q, 'stored') })));
    const cellH = k => txt(M.renderToString(M.createElement(M.RISK.register, { ctx: mkCtx('register', { risk: { cell: k } }, Q, 'stored') })));
    const inCell = cellH('H:3'), outCell = cellH('VL:0');
    { const S = await import('../src/analysis/risk/sensitivity.js'), sig = (await import('../src/analysis/risk/fingerprint.js')).fnv1a;
      const c1 = { items: { A18: { timeDep: 1, fixed: 1 } } }, ctx1 = mkCtx('costrisk', { risk: { cost: c1 } }, Q, 'stored'), ctx2 = mkCtx('costrisk', { risk: { cost: { items: { A18: { timeDep: 2, fixed: 1 } } } } }, Q, 'stored');
      const stamp = { cid, cost: sig(JSON.stringify(c1)), rev: ctx1.meta.rev };
      ok(!M.isStale(ctx1, { stamp }) && M.isStale(ctx2, { stamp }) && M.isStale(ctx1, { stamp: { ...stamp, cid: cid + 999 } }), 'a run is stale once the cost inputs or the open project version change'); }
    st.setSession(null, null);
    ok(inCell.includes('Stored crane risk') && !outCell.includes('Stored crane risk'), 'heatmap cell filter works on the stored risks (H × 10–19 wd holds it, VL × <2 does not)');
    ok(h.includes('Stored crane risk') && !h.includes('R-09'), 'Register screen reads the stored risks of the open version after a reload (no session state)'); }
}

{ const E = await import('../src/engine/engine.js'), C = await import('../src/analysis/risk/correlate.js'), st = M.records(), Q = E.datasets.construction();
  const pj = await st.createProject({ project: Q, name: 'StoredModel', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id, rm = C.riskModelStore(st, cid);
  rm.saveGroup({ id: 'G7', name: 'Marine works', acts: ['A25', 'A26', 'ZZ9'], rho: 0.7 }); rm.saveBranch({ id: 'B4', name: 'Rework weld', prob: 0.3, after: 'A20', o: 1, ml: 2, p: 4 });
  st.setSession(pj.id, cid);
  const h = txt(M.renderToString(M.createElement(M.RISK.inputs, { ctx: mkCtx('inputs', {}, Q, 'stored') })));
  st.setSession(null, null);
  ok(h.includes('A25, A26, ZZ9') && h.includes('Rework weld') && h.includes('value="0.7"'), 'Inputs reads the stored groups and branches of the open version after a reload (no session state)');
  ok(h.includes('missing: ZZ9 · left out of the run'), 'a group member missing from the version is tagged missing, not dropped'); }

console.log('F29/F30 exposure');
{
  const X = await import('../src/analysis/risk/exposure.js');
  ok(X.ldSummary(X.ldDays(re, 0, null)).refused === 'no LD date in the Contract/EoT register', 'no LD date → exposure refused, never taken from the schedule');
  const det = solveCPM(P).EF[re.tracked[0]] - 1;
  const d0 = X.ldDays(re, 0, det), s0 = X.ldSummary(d0, 20);
  ok(d0.every((d, i) => d === Math.max(0, re.finish[0][i] - 1 - det)) && s0.p50 <= s0.p80 && s0.p80 <= s0.p90, 'LD-days per iteration from the entered LD date');
  ok(X.ldHistogram(d0).reduce((a, b) => a + b, 0) === re.iterations, 'LD histogram covers every iteration');
  { const W = await import('../src/analysis/risk/weather.js'), { createStore } = await import('../src/projects/store.js'), E = await import('../src/engine/engine.js');
    const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
    const st = createStore({ E, storage: mem() }), pj = await st.createProject({ project: E.datasets.construction(), name: 'Wx', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id;
    const ws = W.weatherStore(st, cid);
    ok(/alpha/.test(ws.saveLimit({ actId: 'A18', hs: 2, alpha: 1.2, hours: 6 }).error) && /Hs/.test(ws.saveLimit({ actId: 'A18', hs: 0, alpha: 0.8, hours: 6 }).error) && /Tp minimum/.test(ws.saveLimit({ actId: 'A18', hs: 2, alpha: 0.8, hours: 6, tpMin: 9, tpMax: 5 }).error), 'weather limits: alpha, Hs and Tp range validated with messages');
    ws.saveLimit({ actId: 'A18', hs: 2, alpha: 0.8, hours: 6 }); ws.saveLimit({ actId: 'A18', hs: 2.5, alpha: 0.7, hours: 6 }); ws.saveAllowance({ actId: 'A18', allowanceD: 3 });
    ws.saveHindcast({ name: 'buoy.csv', stepH: 3, spanDays: 730, monthly: { A18: Array(12).fill(0.5) } });
    ok(ws.limits().length === 1 && ws.limits()[0].hs === 2.5 && ws.allowances()[0].basis === 'p90' && ws.hindcast().stepH === 3, 'weather records: one limit per activity (upsert), allowance with basis, hindcast summary');
    const v2 = await st.saveVersion(cid, { cutoff_date: '2024-08-01' }), w2 = W.weatherStore(st, v2.id);
    w2.saveAllowance({ actId: 'A18', allowanceD: 5 });
    ok(w2.limits()[0].hs === 2.5 && w2.hindcast().name === 'buoy.csv' && w2.allowances()[0].allowanceD === 5 && ws.allowances()[0].allowanceD === 3, 'weather records carry into the next version; editing it leaves the older version'); }
  { const { createStore } = await import('../src/projects/store.js'), E = await import('../src/engine/engine.js'), LDREF = { exhibit: 'C', clause: '12.4', page: '41' };
    const m = {}, st = createStore({ E, storage: { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } } });
    const pj = await st.createProject({ project: E.datasets.construction(), name: 'Rt', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id, rt = X.ratesStore(st, cid);
    ok(/0 or more/.test(rt.saveRate({ type: 'ldRate', target: 'M1', value: -5, currency: 'USD' }).error) && /currency/.test(rt.saveRate({ type: 'ldRate', target: 'M1', value: 5 }).error) && /unknown/.test(rt.saveRate({ type: 'x', target: 'M1', value: 5, currency: 'USD' }).error), 'rates: negative value, missing currency and unknown type refused with messages');
    const o0 = rt.moneyOpts('M1');
    ok(o0.ldRate === null && o0.dayRate === null, 'rates: nothing set → null (No rate set), never zero');
    rt.saveRate({ type: 'ldRate', target: 'M1', value: 10000, currency: 'USD' , ref: LDREF }); rt.saveRate({ type: 'ldCap', target: 'M1', value: 500000, currency: 'USD' , ref: LDREF }); rt.saveRate({ type: 'dayRate', target: 'vessel', value: 20000, currency: 'USD' });
    ok(rt.rates().length === 3 && rt.rates().every(r => r.confirmed === null) && X.exposureMoney(re, { ldDay: det, ...rt.moneyOpts('M1') }).placeholder, 'rates: saved as placeholders; a total from them keeps the placeholder flag');
    ok(/name/.test(rt.confirm('ldRate:M1').error) && rt.confirm('ldRate:M1', 'QS', '2024-07-03').row.confirmed.by === 'QS', 'rates: confirm needs a name and keeps who and when');
    rt.confirm('ldCap:M1', 'QS', '2024-07-03'); rt.confirm('dayRate:vessel', 'QS', '2024-07-03');
    const oc = rt.moneyOpts('M1');
    ok(oc.ldRate === 10000 && oc.ldCap === 500000 && oc.confirmed.ldRate && oc.confirmed.dayRate && !X.exposureMoney(re, { ldDay: det, ...oc }).placeholder, 'rates: all confirmed → exposure total loses the placeholder flag');
    rt.saveRate({ type: 'ldRate', target: 'M1', value: 10000, currency: 'USD' , ref: LDREF });
    ok(rt.rates().find(r => r.id === 'ldRate:M1').confirmed, 'rates: saving the same value keeps the confirmation');
    const v2 = await st.saveVersion(cid, { cutoff_date: '2024-08-01' }), r2 = X.ratesStore(st, v2.id);
    ok(r2.rates().length === 3 && r2.rates().find(r => r.id === 'ldRate:M1').confirmed.at === '2024-07-03', 'rates carry into the next version with their confirmation');
    r2.saveRate({ type: 'ldRate', target: 'M1', value: 12000, currency: 'USD' , ref: LDREF });
    ok(r2.rates().find(r => r.id === 'ldRate:M1').confirmed === null && rt.rates().find(r => r.id === 'ldRate:M1').value === 10000, 'rates: a changed value is a placeholder again; the older version keeps its rate');
    // T-42 draft rule on the rates store: no exhibit, clause and page → left out of moneyOpts, named in drafts
    const dr = X.ratesStore(st, v2.id);
    dr.saveRate({ type: 'ldRate', target: 'M2', value: 3000, currency: 'USD' }); dr.saveRate({ type: 'ldRate', target: 'M3', value: 4000, currency: 'USD', ref: { exhibit: 'C', clause: '1' } });
    const od = dr.moneyOpts('M2'), o3 = dr.moneyOpts('M3');
    ok(od.ldRate === null && od.drafts.length === 1 && od.drafts[0].id === 'ldRate:M2' && od.drafts[0].missing.join() === 'exhibit,clause,page' && o3.drafts[0].missing.join() === 'page', 'rates draft: no reference → rate left out, drafts name what is missing');
    ok(X.rateRows(dr.rates(), ['M1', 'M2']).find(r => r.id === 'ldRate:M2').status === 'draft' && X.ratesTotalStatus(X.rateRows(dr.rates().filter(r => r.target === 'M2'), ['M2'])) === 'none', 'rates draft: row status draft, not counted in the total');
    dr.saveRate({ type: 'ldRate', target: 'M2', value: 3000, currency: 'USD', ref: { exhibit: 'C', clause: '2', page: '9' } });
    ok(dr.moneyOpts('M2').ldRate === 3000 && dr.moneyOpts('M2').drafts.length === 0, 'rates draft: filling exhibit, clause and page makes it count'); }
  { const W = await import('../src/analysis/risk/weather.js'), { applyEdits } = await import('../src/agent/agent.js');
    const a18 = P.activities.find(a => a.id === 'A18');
    const [d1, d2] = W.weatherDelays(P, [{ actId: 'A18', allowanceD: 3, downtimeD: { p50: 4, p90: 6.2 } }, { actId: 'A28', allowanceD: 5, downtimeD: { p50: 2, p90: 4 } }, { actId: 'NOPE', allowanceD: 0, downtimeD: { p90: 9 } }]);
    ok(d1.delay === 4 && d1.summary === `Add 4 d weather lag before #A18 ${a18.name} (P90)` && d1.edits.length === a18.preds.length && d1.edits.every(e => e.field === 'lag_before' && e.after - e.before === 4), 'weather delay = P90 downtime − allowance, rounded up, as lag_before edits on every incoming link');
    ok(d2.delay === 0 && d2.within && d2.edits.length === 0 && /0 d delay — within allowance/.test(d2.summary) && W.weatherDelays(P, [{ actId: 'A18', allowanceD: 3, downtimeD: { p50: 4, p90: 6.2 } }], 'p50')[0].delay === 1, 'within allowance → 0 d and no edits; P50 basis uses the P50 downtime');
    const before = JSON.stringify(P.activities), after = applyEdits(P, d1.edits);
    ok(JSON.stringify(P.activities) === before && solveCPM({ ...P, activities: after.activities || after }).EF['A18'] >= solveCPM(P).EF['A18'] + 1, 'the proposal leaves the schedule alone until applied; applied, A18 finishes later'); }
  { const W = await import('../src/analysis/risk/weather.js');
    // two years at 1 h: Jun–Aug calm (Hs 1.0), other months calm for 12 h then 2.4 m for 12 h, Jan always 3.0 m
    const rows = Array.from({ length: 2 * 365 * 24 }, (_, i) => { const t = Date.UTC(2020, 0, 1) + i * 3600e3, m = new Date(t).getUTCMonth(), h = i % 24;
      return { t, hs: m === 0 ? 3 : m >= 5 && m <= 7 ? 1 : h < 12 ? 1 : 2.4, tp: 8 }; });
    const op = { hs: 2, alpha: 1, hours: 6 }, mw = W.monthlyWorkability(rows, op);
    ok(mw[0] === 0 && mw[6] === 1 && Math.abs(mw[3] - 0.5) < 1e-9, `monthly workability from the series: Jan ${mw[0]}, Apr ${mw[3]}, Jul ${mw[6]}`);
    ok(W.monthlyWorkability(rows, { ...op, alpha: 0.4 })[6] === 0 && W.monthlyWorkability(rows, { ...op, tpMax: 6 })[6] === 0, 'alpha × Hs and the Tp range cut workability');
    const a = W.waitingTime(rows, 1, op, 3, { seed: 7 }), b = W.waitingTime(rows, 1, op, 3, { seed: 7 }), jul = W.waitingTime(rows, 1, op, 6, { seed: 7 });
    ok(JSON.stringify(a) === JSON.stringify(b) && a.p50 <= a.p90 && a.p90 <= 18 && jul.p90 === 0, `waiting time is seeded and repeatable: Apr P50 ${a.p50} h, P90 ${a.p90} h; Jul P90 0 h`);
    ok(W.waitingTime(rows, 1, { ...op, hours: 13 }, 3, { seed: 7 }).p50 > 24 * 30 && W.waitingTime(rows, 1, op, 0, { seed: 7 }).p50 > 24 * 7, 'a 13 h window in April waits for June; January waits past the month'); }
  { const ser = (hours, every = 3, drop = () => false, head = 'time,Hs (m),Tp (s)') => [head, ...Array.from({ length: Math.floor(hours / every) + 1 }, (_, i) => i).filter(i => !drop(i)).map(i => new Date(Date.UTC(2020, 0, 1) + i * every * 3600e3).toISOString().slice(0, 16) + ',' + (1 + (i % 5) * 0.3).toFixed(1) + ',8')].join('\n');
    const good = X.parseHindcastSeries(ser(366 * 24));
    ok(!good.error && good.stepH === 3 && good.gaps.length === 0 && good.warnings.length === 0 && good.rows[0].tp === 8, `hindcast series: ${good.rows && good.rows.length} rows at 3 h, no gaps`);
    ok(/missing column: Hs/.test(X.parseHindcastSeries(ser(400 * 24, 3, () => false, 'time,wind,Tp')).error) && /missing columns: time, Hs/.test(X.parseHindcastSeries('a,b\n1,2').error), 'hindcast series: missing columns named');
    ok(/too short: 200 days/.test(X.parseHindcastSeries(ser(200 * 24)).error), 'hindcast series: a record shorter than a year is refused');
    const gap = X.parseHindcastSeries(ser(366 * 24, 3, i => i >= 100 && i < 116));
    ok(!gap.error && gap.gaps.length === 1 && gap.gaps[0].hours === 51 && /1 gap in the record, longest 51 h/.test(gap.warnings[0]), 'hindcast series: a 51 h gap warns, not refuses');
    ok(/row 3 is unreadable/.test(X.parseHindcastSeries('time,hs\n2020-01-01T00:00,1\nxx,1').error) && /no Tp column/.test(X.parseHindcastSeries(ser(366 * 24, 3, () => false, 'date,hs')).warnings.join()), 'hindcast series: unreadable row named; no Tp column warns'); }
  { const m = X.exposureMoney(rw, { ldDay: det, capDays: 20, ldRate: 10000, ldCap: 150000, dayRate: 5000, confirmed: { ldRate: true, ldCap: true } });
    ok(m.ld.every(v => v <= 150000) && m.ld.every((v, i) => v === Math.min(Math.min(Math.max(0, rw.finish[0][i] - 1 - det), 20) * 10000, 150000)), 'LD money per iteration = LD days (capped at 20) × rate, never above the money cap');
    ok(m.standby.every((v, i) => v === rw.weather.down[i] * 5000) && m.total.every((v, i) => v === m.ld[i] + m.standby[i]) && m.totalP.p50 <= m.totalP.p80, 'standby = weather downtime × day rate; total = LD + standby');
    ok(m.placeholder && !X.exposureMoney(rw, { ldDay: det, ldRate: 10000, dayRate: 5000, confirmed: { ldRate: true, dayRate: true } }).placeholder, 'one unconfirmed rate keeps the total a placeholder; all confirmed clears it');
    const nr = X.exposureMoney(rw, { ldDay: det });
    ok(nr.noLdRate && nr.noDayRate && nr.ld === null && nr.standby === null && nr.totalP === null, 'missing LD and day rates → null ("No rate set"), never zero');
    const sec = X.exposureMoney(re, { ldDay: det - 10, k: 1, ldRate: 1000 }), whole = X.exposureMoney(re, { ldDay: det - 10, k: 0, ldRate: 1000 });
    ok(sec.ld.every((v, i) => v === Math.max(0, re.finish[1][i] - 1 - (det - 10)) * 1000) && whole.ld.every((v, i) => v === Math.max(0, re.finish[0][i] - 1 - (det - 10)) * 1000), 'sectional mode reads the milestone finish; whole-works reads the project finish'); }
  { const meta = { project: 'P', rev: 'rev 1', seed: re.seed, iterations: re.iterations, ldDate: 'D' };
    const ph = X.exposureExport(re, det, 20, {}, meta), ok2 = X.exposureExport(re, det, 20, { ldRate: 10000, ldCap: 150000 }, meta);
    ok(ph.placeholder && ph.md.startsWith('> **PLACEHOLDER RATES') && ph.csv.startsWith('# PLACEHOLDER RATES') && /\| P80 \| \d+ \| no rate set \|/.test(ph.md), 'exposure export: placeholder header on Markdown and CSV; no rate reads "no rate set", not zero');
    const rows = ok2.csv.split('\n').filter(l => /^\d/.test(l));
    ok(!ok2.placeholder && !ok2.md.includes('PLACEHOLDER') && rows.length === re.iterations && rows.every(l => { const [, , d, m] = l.split(','); return +m === Math.min(+d * 10000, 150000); }) && ok2.md.includes('never netted'), 'exposure export: confirmed rates drop the header; CSV exposure per iteration = LD days × rate, capped'); }
  { const meta = { project: 'P', rev: 'rev 1', seed: re.seed, iterations: re.iterations, ldDate: 'D' };
    const ref = X.exposureExport(re, det, 20, { ldRate: 10000 }, { ...meta, ldRef: 'Exhibit C (sample) · cl. 12.3 · p. 45' }), none = X.exposureExport(re, det, 20, { ldRate: 10000 }, meta);
    ok(ref.md.includes('LD rate basis: Exhibit C (sample) · cl. 12.3 · p. 45') && ref.csv.includes('# LD rate basis: Exhibit C (sample)') && none.md.includes('no contract reference set in Project setup'), 'exposure export states the LD contract reference, or that none is set'); }
  { const eh = txt(html.exposure);
    ok(eh.includes('Exhibit C (sample)') && html.exposure.includes('data-testid="risk-ld-refs"') && html.exposure.includes('data-testid="rate-ref-'), 'Exposure shows the contract reference beside the LD rates'); }
  ok(txt(html.exposure).includes('⤓ Markdown'), 'Exposure offers Markdown export beside CSV');
  { const meta = { project: 'P', rev: 'rev 1', seed: re.seed, iterations: re.iterations, ldDate: 'D' }, drafts = [{ id: 'M045', missing: ['page'] }, { id: 'main', missing: ['clause', 'page'] }];
    const dx = X.exposureExport(re, det, 20, { ldRate: 10000 }, { ...meta, ldDrafts: drafts }), nx = X.exposureExport(re, det, 20, { ldRate: 10000 }, meta);
    ok(dx.md.includes('LD rates left out as drafts: M045 (page missing); main (clause, page missing)') && dx.csv.includes('# LD rates left out as drafts: M045 (page missing)') && !nx.md.includes('left out as drafts'), 'exposure export names the draft LD rates left out; nothing when none');
    ok(X.ldBasis({ ...M.costs.emptyInputs(), money: { ...M.costs.emptyInputs().money, ldRate: 5 } }).length === 0, 'the LD basis lists referenced rows only'); }
  { const dctx = (name) => makeAnalysisContext({ tab: 'risk', subState: { risk: 'exposure' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', realMeta: { name, rev: 'U1' }, an: {}, setAn: () => {}, toast: () => {} });
    const raw = M.costs.setLd(M.costs.setLd(M.costs.emptyInputs(), 'main', { rate: 7000 }), 'M050', { rate: 900, cap: 4000, exhibit: 'Exh. A', clause: '2', page: '3' });
    M.costs.saveInputs('LdDraft', 'U1', raw, { when: '2030-01-01T08:00' });
    const c = dctx('LdDraft'), mo = M.setupMoney(c), si = M.setupInputs(c);
    ok(mo.ldRate == null && mo.sectional.M050 === 900 && mo.sectionalCap.M050 === 4000 && si.ldDrafts.map(x => x.id).join() === 'main', 'setupMoney and setupInputs return referenced rows only, the draft whole-works rate is left out');
    M.costs.saveInputs('LdOk', 'U1', M.costs.setLd(raw, 'main', { exhibit: 'Exh. A', clause: '1', page: '9' }), { when: '2030-01-01T08:00' });
    ok(M.setupMoney(dctx('LdOk')).ldRate === 7000 && !M.setupInputs(dctx('LdOk')).ldDrafts, 'a complete reference brings the rate back and clears the draft list'); }
  ok(X.parseHindcast('jan,40%\nfeb,0.5').error === 'hindcast is missing months: mar, apr, may, jun, jul, aug, sep, oct, nov, dec', 'partial hindcast refused naming the missing months');
  const expRun = { ...rw, stamp: { mode: 'pre' } };
  const exHtml = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', { risk: { result: expRun, weather: wx } }, P) })));
  { // T-42: the LD date the exposure counts from moves by the start-day offset of Project setup
    const cs = () => mkCtx('exposure', { risk: { result: expRun, weather: wx, contract: { contractDate: '', eotWd: 0, ldDate: '2030-01-04', sections: [], capDays: null } } }, P, 'custom'), x0 = cs(), nm = x0.meta.name || 'project';
    const put = st => M.costs.saveInputs(nm, x0.meta.rev || 'current', { ...M.costs.emptyInputs(), ldStart: st }, { when: '2030-01-01T08:00' });
    const past = () => (txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: cs() }))).match(/LD-days past (\S+)/) || [])[1];
    put({}); const d0 = past(); put({ main: 3 }); const d3 = past(); M.costs.clearInputs(nm);
    ok(d0 && d3 && d0 !== d3 && /09/.test(d3), `Exposure: LD-days count from LD date + start day (Fri 04/01 + 3 wd → ${d0} becomes ${d3})`); }
  { // the expected figure is read off the same seeded run (its P80 / P90 LD-days move whenever the sampling changes), never hard-coded
    const dctx = mkCtx('exposure', { risk: { result: expRun, weather: wx } }, P), ld0 = M.dayIndex(dctx.startDate, '2024-12-05');
    const Wd = ldSummary(ldDays(expRun, 0, ld0), 12), money = d => `${d} × 12 = ${Math.min(d * 12, 150)}`;
    ok(Wd.p80 > 0 && exHtml.includes(money(Wd.p80)) && exHtml.includes(money(Wd.p90)) && exHtml.includes('data-testid="rate-ldCap">150') && exHtml.includes('‹vessel day rate›'), `Exposure: demo LD money uses the demo Project setup rates (12 per day, cap 150): P80 ${money(Wd.p80)}, P90 ${money(Wd.p90)}`); }
  {
    const real = { risk: { result: expRun, weather: wx, contract: { contractDate: '', eotWd: 0, ldDate: '2030-01-01', sections: [], capDays: null } } };
    const rx = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', real, P, 'custom') })));
    const cr = txt(M.renderToString(M.createElement(M.RISK.costrisk, { ctx: mkCtx('costrisk', real, P, 'custom') })));
    ok(rx.includes('data-testid="set-in-setup"') && !/ × \d+ = /.test(rx) && rx.includes('placeholder rate'), 'Exposure on a real project with no setup rates links to Project setup, no money invented');
    ok(cr.includes('data-testid="set-in-setup"') && !cr.includes('rate-indirectRateWeek'), 'Cost risk on a real project with no indirect rate links to Project setup');
  }
  ok(exHtml.includes('allowance treatment · included in programme'), 'Exposure: results state the allowance treatment');
  const exReal = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', { risk: { result: expRun } }, P, 'custom') })));
  { const wr = n => makeAnalysisContext({ tab: 'risk', subState: { risk: 'exposure' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', realMeta: { name: n, rev: 'U1' }, an: { risk: { result: expRun, contract: { contractDate: '', eotWd: 0, ldDate: '2030-01-01', sections: [], capDays: null } } }, setAn: () => {}, toast: () => {} });
    const eh = M.renderToString(M.createElement(M.RISK.exposure, { ctx: wr('LdDraft') })), ok2 = M.renderToString(M.createElement(M.RISK.exposure, { ctx: wr('LdOk') }));
    ok(eh.includes('data-testid="risk-ld-drafts"') && !ok2.includes('risk-ld-drafts'), 'Exposure flags the draft LD rate left out, and stops when the reference is complete'); }
  ok(exReal.includes('LD exposure refused') && /Missing input: (<b>)?hindcast dataset/.test(exReal), 'Exposure on a real project without contract or hindcast refuses and names the input');
  { // T-51-02 Rates table
    const LDREF = { exhibit: 'C', clause: '12.4', page: '41' };
    const conf = { id: 'ldRate:M1', type: 'ldRate', target: 'M1', value: 10000, currency: 'USD', confirmed: { by: 'R. Owner', at: '2026-09-01' }, ref: LDREF };
    const cap = { id: 'ldCap:M1', type: 'ldCap', target: 'M1', value: 500000, currency: 'USD', confirmed: null, ref: LDREF };
    const rr = X.rateRows([conf, cap], ['M1', 'M2']);
    ok(rr.map(r => r.id + '=' + r.status).join(' ') === 'ldRate:M1=confirmed ldCap:M1=placeholder ldRate:M2=none dayRate:vessel=none', 'rates rows: LD rate per milestone, cap on the first, vessel day rate; each confirmed, placeholder or none');
    ok(X.ratesTotalStatus(rr) === 'placeholder' && X.ratesTotalStatus(X.rateRows([conf], ['M1'])) === 'confirmed' && X.ratesTotalStatus(X.rateRows([], ['M1'])) === 'none', 'a total from even one unconfirmed rate stays placeholder; all confirmed → confirmed');
    const dm = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', {}) })));
    ok(dm.includes('data-testid="risk-rates"') && dm.includes('Confirmed 2026-09-01 · Demo planner') && /data-status="placeholder"/.test(dm) && /data-testid="rate-total">[^<]*<span class="tag warn sm">/.test(dm), 'Rates table (demo): confirmed rate shows date and name, the rest amber Placeholder, and the total stays Placeholder');
    ok(((dm.match(/<button[^>]*rate-confirm-ldCap:M060[^>]*>/) || [''])[0]).includes('disabled'),'Confirm needs a name first (button disabled until "Confirming as" is filled)');
    const nr = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', { risk: { result: expRun, contract: { contractDate: '', eotWd: 0, ldDate: '2030-01-01', sections: [{ name: 'S1', act: 'A3', ldDate: '2030-01-01' }], capDays: null } } }, P, 'custom') })));
    const ac = X.accelCompare([{ name: 'A', saved: 3, price: 20 }, { name: 'B', saved: 6, price: 75 }, { name: 'C', saved: 2, price: 10 }, { name: 'D', saved: 4, price: null }], { ldRate: 12, p80Days: 5 });
    ok(ac.rows.map(r => `${r.name}:${r.avoided}/${r.net}/${r.verdict}`).join(' ') === 'A:36/16/cheaper B:60/-15/dearer C:24/14/cheaper D:48/null/null' && ac.best === 'A', 'acceleration vs LD: avoided = min(saved, P80 LD-days) × rate, net = avoided − cost, best = largest positive net');
    ok(X.accelCompare([{ name: 'A', saved: 3, price: 20 }], { p80Days: 5 }).rows[0].avoided === null && X.accelCompare([{ name: 'A', saved: 3, price: 40 }], { ldRate: 12, p80Days: 5 }).best === null, 'no LD rate → no avoided figure (not 0); nothing cheaper → no best option');
    ok(dm.includes('data-testid="risk-accel"') && dm.includes('Extra crew on A1240') && /3 × 12 = 36/.test(dm) && (dm.match(/data-verdict="dearer"/g) || []).length === 1 && dm.includes('Cheapest way out'), 'Acceleration vs LD panel (demo): per option LD avoided, net and verdict, cheapest option marked');
    { const nx = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', {}, P, 'custom') })));
      ok(nx.includes('Run a simulation to compare acceleration against LD') && !nx.includes('data-testid="risk-accel-verdict"'), 'Acceleration vs LD before any run: asks for a simulation, shows no numbers'); }
    ok(nr.includes('data-testid="risk-accel-note"') && nr.includes('No acceleration plan saved') && !nr.includes('data-testid="risk-accel-verdict"'), 'Acceleration vs LD (real project, no plan): a plain note, no numbers');
    { // T-51-10: a project opened from the Projects store reads its rate records into every exposure panel
      const E = await import('../src/engine/engine.js'), st = M.records(), Q = E.datasets.construction();
      const pj = await st.createProject({ project: Q, name: 'RatesWire', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id, rt = X.ratesStore(st, cid), t0 = expRun.tracked[0];
      st.setSession(pj.id, cid);
      rt.saveRate({ type: 'ldRate', target: t0, value: 10000, currency: 'USD' , ref: LDREF }); rt.saveRate({ type: 'ldCap', target: t0, value: 500000, currency: 'USD' , ref: LDREF }); rt.saveRate({ type: 'dayRate', target: 'vessel', value: 5000, currency: 'USD' });
      const an = { risk: { result: expRun, weather: wx, contract: { contractDate: '', eotWd: 0, ldDate: '2024-07-20', sections: [], capDays: null } } };
      const before = JSON.stringify(Q.activities), cx = () => mkCtx('exposure', an, Q, 'custom');
      const r0 = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: cx() })));
      ok(/ × 10,000 = /.test(r0) && r0.includes('placeholder rate') && M.RISK.exposure.tags(cx()) !== null, 'wired: LD money uses the version\'s rate records (× 10,000), still placeholder until confirmed');
      rt.saveRate({ type: 'ldRate', target: 'MX', value: 900, currency: 'USD' });
      ok(/data-testid="risk-ld-drafts"[^>]*>[^<]*ldRate:MX/.test(M.renderToString(M.createElement(M.RISK.exposure, { ctx: cx() }))) && M.renderToString(M.createElement(M.RISK.exposure, { ctx: cx() })).includes('data-testid="rate-ref-exhibit-ldRate:MX"'), 'wired: a rate record without a reference is named as a draft on Exposure and its reference is entered in the Rates table');
      rt.remove('ldRate:MX');
      rt.confirm('ldRate:' + t0, 'R. Owner', '2026-09-01');
      ok(M.RISK.exposure.tags(cx()) !== null, 'wired: LD rate confirmed but cap not → the total keeps the placeholder tag');
      rt.confirm('ldCap:' + t0, 'R. Owner', '2026-09-01'); rt.confirm('dayRate:vessel', 'R. Owner', '2026-09-01');
      const r1 = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: cx() })));
      ok(!r1.includes('placeholder rate') && M.RISK.exposure.tags(cx()) === null && r1.includes('Confirmed 2026-09-01 · R. Owner') && /× 5,000 = /.test(r1), 'wired: all rates confirmed → LD, standby and header lose the placeholder badge; standby uses the vessel day rate');
      ok(X.exposureExport(expRun, 10, 20, { ldRate: 10000, ldCap: 500000, confirmed: { ldRate: true, ldCap: false } }, { project: 'P', rev: 'r', seed: 1, iterations: 1, ldDate: 'D', fmt: String }).placeholder, 'export keeps the PLACEHOLDER header while the cap is unconfirmed');
      ok(JSON.stringify(Q.activities) === before, 'opening Exposure never changes the schedule');
      st.setSession(null, null);
    }
    ok(nr.includes('data-testid="rate-status-ldRate:A3"') && (nr.match(/data-status="none"/g) || []).length >= 3 && nr.includes('No rate set') && !nr.includes('data-status="confirmed"'), 'Rates table (real project, no rates): every milestone row reads "No rate set", not 0');
  }
}

console.log('F45 cost risk and JCL');
{
  const J = await import('../src/analysis/risk/jcl.js');
  const budget = J.detCost(cost);
  ok(budget === 25, 'deterministic cost = time-dependent + fixed at base');
  const S = J.costSummary(rcst, budget);
  ok(S.p50 <= S.p80 && S.p80 <= S.p90 && Math.abs(S.contingency - (S.p80 - budget)) < 1e-9, 'contingency at P80 = P80 cost − budget, cost risk only');
  { const h = J.costHistogram(rcst); ok(h.counts.reduce((a, x) => a + x, 0) === rcst.iterations && h.lo === Math.min(...rcst.cost) && h.hi === Math.max(...rcst.cost), 'cost histogram bins every iteration between min and max cost'); }
  const Pf = percentiles(rcst, 0);
  const j1 = J.jcl(rcst, 0, Pf[80] - 1, S.p80), j2 = J.jcl(rcst, 0, Pf[90] - 1, S.p80), j3 = J.jcl(rcst, 0, Pf[80] - 1, S.p90);
  ok(j1 <= 0.8 + 1e-9 && j2 >= j1 && j3 >= j1, `JCL moves with the date and the budget (${j1} → ${j2} / ${j3})`);
  const ldDay = solveCPM(P).EF[rcst.tracked[0]] - 1;
  const b = J.lateBuckets(rcst, 0, ldDay);
  ok(Math.abs(b.reduce((a, x) => a + x, 0) - 1) < 1e-9 && Math.abs(b[0] - probBy(rcst, 0, ldDay)) < 1e-9, 'late buckets cover every iteration; on time = P(meet LD date)');
  const rcst2 = simulate(P, { inputs, events, cost }, { iterations: 500, seed: 6 });
  ok(JSON.stringify(rcst2.cost) === JSON.stringify(rcst.cost) && JSON.stringify(rcst2.finish[0]) === JSON.stringify(rcst.finish[0]), 'cost and finish come from the same seeded run');
  rcst.stamp = { iterations: 500, seed: 6, mode: 'pre', parity: 'passed', rev: 'rev 07' };
  const crHtml = txt(M.renderToString(M.createElement(M.RISK.costrisk, { ctx: mkCtx('costrisk', { risk: { result: rcst, cost, contract: { contractDate: '2024-11-29', eotWd: 0, ldDate: '2024-12-05' } } }, P) })));
  ok(crHtml.includes('Joint confidence') && crHtml.includes('LD is never netted into contingency') && crHtml.includes('500 it · seed 6'), 'Cost risk renders JCL, LD apart and the run stamp from the real run');
  { const rsOf = t => txt(M.renderToString(M.createElement(M.RISK.results, { ctx: mkCtx('results', { risk: { result: rcst, cost, inputs, tornado: t } }, P) })));
    const rt = rsOf('time'), rc = rsOf('cost'), top = costTornado(rcst, 6)[0];
    ok(rt.includes('Duration uncertainty') && rt.includes('tornado-switch') && rc.includes('Cost drivers') && rc.includes('cost tornado') && rc.includes(top.id) && rc.includes(top.r.toFixed(2)), 'Results switch shows the duration (SSI) or cost tornado from the real run'); }
  ok(crHtml.includes('Cost distribution') && crHtml.includes('P80 ' + Math.round(S.p80)), 'Cost risk shows the cost histogram with P80 marked');
  { const rs = r => txt(M.renderToString(M.createElement(M.RISK.results, { ctx: mkCtx('results', { risk: { result: r, cost, inputs } }, P) })));
    const fresh = rs(rcst), old = rs({ ...rcst, stamp: { ...rcst.stamp, sched: 'changed0' } });
    ok(!fresh.includes('Results out of date') && old.includes('Results out of date, rerun') && old.includes('data-testid="tornado-cruciality"'), 'changed schedule: out-of-date banner, old results stay visible');
    ok(fresh.includes('Low iteration count (500)') && fresh.includes('10,000') && rs({ ...rcst, iterations: 1000 }).includes('Low iteration count (1,000)') && !rs({ ...rcst, iterations: 10000 }).includes('Low iteration count'), 'fewer than 10,000 iterations (LOW_ITERATIONS of the run bar): low-iteration banner'); }
  const crOf = r => txt(M.renderToString(M.createElement(M.RISK.costrisk, { ctx: mkCtx('costrisk', { risk: { result: r, cost, contract: { contractDate: '2024-11-29', eotWd: 0, ldDate: '2024-12-05' } } }, P) })));
  ok(!crHtml.includes('Results are stale'), 'fresh run: no stale banner');
  const staleHtml = crOf({ ...rcst, stamp: { ...rcst.stamp, sched: 'changed0' } });
  ok(staleHtml.includes('Results are stale — re-run') && staleHtml.includes('Joint confidence is hidden') && !staleHtml.includes('Finish by'), 'schedule changed since the run: stale banner shown, joint confidence hidden');
  const revHtml = crOf({ ...rcst, stamp: { ...rcst.stamp, rev: 'rev 01-old' } });
  ok(revHtml.includes('Results are stale'), 'another revision than the run stamp: stale banner');
  ok(html.costrisk.includes('71%') && html.costrisk.includes('demo value'), 'Cost risk demo shows the artboard JCL marked demo value');
  const crNo = txt(M.renderToString(M.createElement(M.RISK.costrisk, { ctx: mkCtx('costrisk', {}, P, 'custom') })));
  ok(crNo.includes('No cost model') && crNo.includes('No LD date'), 'Cost risk on a real project without cost or LD date names the missing inputs');
}

console.log('F32 scenarios');
{
  const store = {};
  globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  let an = { risk: { result: rcst, inputs, register: [], cost, iterations: 500, seed: 6 } };
  const toasts = [];
  const sctx = () => makeAnalysisContext({ tab: 'risk', subState: { risk: 'scenarios' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', an, setAn: (k, patch) => { an = { ...an, [k]: { ...an[k], ...patch } }; }, toast: t => toasts.push(t) });
  const scHtml0 = txt(M.renderToString(M.createElement(M.RISK.scenarios, { ctx: sctx() })));
  ok(scHtml0.includes('No saved scenarios'), 'Scenarios empty state');
  const saved = M.saveScenario(sctx(), 'Base', ' first cut ');
  ok(saved.project === P.name && saved.rev && saved.dataDate && saved.note === 'first cut' && saved.iterations === 500 && saved.curve.length === 21 && saved.at, 'scenario record keeps project code, revision, data date, iterations, curve and note');
  ok(saved && M.loadScenarios(sctx()).length === 1 && Object.keys(store)[0] === 'airl.scenarios.v1:risk:' + P.name && /Saved Base · .* · seed 6/.test(toasts[0]), 'save stores the scenario per project with rev and seed');
  const scHtml = txt(M.renderToString(M.createElement(M.RISK.scenarios, { ctx: sctx() })));
  ok(scHtml.includes('Cumulative finish') && scHtml.includes('Base') && scHtml.includes('Reopen'), 'Scenarios lists saved runs with curves and comparison');
  const s0 = M.loadScenarios(sctx())[0].state;
  const again = simulate(P, { inputs: s0.inputs, events, cost: s0.cost }, { iterations: s0.iterations, seed: s0.seed });
  const pv2 = percentiles(again, 0), srt = again.finish[0].slice().sort((a, b) => a - b), q = x => srt[Math.ceil(x * srt.length) - 1];
  ok(q(0.5) === saved.p[50] && q(0.8) === saved.p[80] && q(0.9) === saved.p[90] && pv2[80] >= pv2[50], 'reopened scenario (stored state and seed) reproduces its P-values');
  ok(scHtml.includes('aria-label="Rename Base"'), 'Scenarios rows carry a Rename button');
  ok(scHtml.includes('Select at least two scenarios to compare') && !scHtml.includes('the most this browser keeps'), 'one scenario: too-few message');
  for (let i = 0; i < 55; i++) M.saveScenario(sctx(), 'S' + i);
  const fullHtml = txt(M.renderToString(M.createElement(M.RISK.scenarios, { ctx: sctx() })));
  const kept = M.loadScenarios(sctx());
  ok(kept.length === 50 && kept[0].name === 'S5' && kept[49].name === 'S54' && fullHtml.includes('50 scenarios saved, the most this browser keeps') && !fullHtml.includes('Select at least two'), 'at the 50-run cap the oldest are evicted first; too-many message names the oldest');
  { const S = await import('../src/analysis/risk/scenarios.js'), two = kept.slice(-2), fmt = t => 'd' + t;
    const csv = S.scenariosCsv(two, fmt).split('\n'), md = S.scenariosMd(two, fmt, 'X');
    ok(csv.length === 3 && csv[0].startsWith('Scenario,Note,Rev,Seed,Iterations,Mode,P10,P50,P80,P90') && csv[2].includes('"S54"') && csv[2].includes('"d' + two[1].p[80] + '"'), 'run store CSV: header and one row per run with P-dates');
    ok(md.startsWith('# X') && md.split('\n').filter(l => l.startsWith('| S5')).length === 2 && fullHtml.includes('Markdown'), 'run store Markdown table and export buttons'); }
  { const S = await import('../src/analysis/risk/scenarios.js'), two = kept.slice(-2), a = { ...two[0], p: { 50: 10, 80: 20, 90: 30 } }, b = { ...two[1], p: { 50: 12, 80: 18, 90: 30 } };
    const rows = S.compareRows([a, b], b.id), tsv = S.compareTsv(rows, t => 'd' + t).split('\n');
    ok(rows[1].base && rows[0].d[50] === -2 && rows[0].d[80] === 2 && rows[0].d[90] === 0 && tsv[0].includes('ΔP80 (wd)') && tsv[1].endsWith('-2\t+2\t0') && tsv[2].includes('(baseline)'), 'comparison: working-day differences against the chosen baseline (later +, earlier −) and a tab-separated Copy table');
    ok(fullHtml.includes('Copy table') && fullHtml.includes('data-testid="risk-scenario-baseline"') && /color:#B23A20|color:#2F6B4F|Baseline/.test(fullHtml), 'Scenarios table has baseline selection, the baseline tag and Copy table');
    ok(S.revisionRemoved({ cid: 7 }, new Set([1, 2])) && !S.revisionRemoved({ cid: 1 }, new Set([1, 2])) && !S.revisionRemoved({ cid: null }, new Set([1])) && !S.revisionRemoved({ cid: 7 }, null), 'revision-removed: tagged only when its store version is gone (not for scenarios outside the store, not before the store is read)');
    ok(saved.cid === null, 'scenario record keeps the Projects-store version id it ran on (null outside the store)'); }
  const S = await import('../src/analysis/risk/scenarios.js');
  const mem = {}, st2 = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } };
  const key = S.scenarioStoreKey('P1');
  ok(S.addScenario(key, { id: 'a', name: 'One' }, st2) && S.addScenario(key, { id: 'b', name: 'Two' }, st2) && S.listScenarios(key, st2).map(x => x.name).join() === 'One,Two', 'scenario store: save and list in order');
  ok(S.renameScenario(key, 'a', '  Base case ', st2) && S.listScenarios(key, st2)[0].name === 'Base case' && !S.renameScenario(key, 'a', '  ', st2) && !S.renameScenario(key, 'zz', 'X', st2), 'scenario store: rename trims, refuses blank names and unknown ids');
  ok(S.deleteScenario(key, 'b', st2) && S.listScenarios(key, st2).map(x => x.id).join() === 'a', 'scenario store: delete removes only that scenario');
  ok(!S.writeScenarios(key, [], { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } }), 'scenario store: full storage reports false');
}

console.log('F28 cancel and engine self-tests (T-49-11)');
{ let an = { risk: { result: real, running: { done: 120, total: 300 } } }; const toasts = [];
  const cctx = makeAnalysisContext({ tab: 'risk', subState: { risk: 'results' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', an, setAn: (k, patch) => { an = { ...an, [k]: { ...an[k], ...patch } }; }, toast: t => toasts.push(t) });
  M.cancelRun(cctx, 'Run cancelled');
  ok(an.risk.running === null && an.risk.result === real && toasts[0] === 'Run cancelled', 'cancel stops the run, keeps the previous result and says why');
  M.cancelRun(cctx); ok(toasts.length === 1 && an.risk.running === null, 'a second cancel with nothing running is harmless and silent'); }
console.log('F27 results store after a reload (T-48-10)');
{ const S = await import('../src/analysis/risk/sensitivity.js'), st = M.records(), Q = datasets.construction();
  const run = simulate(Q, { inputs: tri(0.9, 1.4) }, { iterations: 300, seed: 9 });
  const pj = await st.createProject({ project: Q, name: 'Stored run', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id;
  st.setSession(pj.id, cid);
  const none = txt(M.renderToString(M.createElement(M.RISK.results, { ctx: mkCtx('results', {}, Q, 'stored') })));
  S.resultsStore(st, cid).save(run, { mode: 'pre', cid, iterations: 300, seed: 9, at: '2026-09-30T08:15:00Z' });
  const fresh = M.renderToString(M.createElement(M.RISK.results, { ctx: mkCtx('results', {}, Q, 'stored') }));
  const p80 = S.confidenceResults(run).rows[0].p[80];
  S.resultsStore(st, cid).save(run, { mode: 'pre', cid, sched: 'deadbeef', iterations: 300, seed: 9, at: '2026-09-30T08:15:00Z' });
  const old = M.renderToString(M.createElement(M.RISK.results, { ctx: mkCtx('results', {}, Q, 'stored') }));
  st.setSession(null, null);
  ok(!none.includes('risk-saved-run') && fresh.includes('data-testid="risk-saved-run"') && fresh.includes('data-testid="saved-' + run.tracked[0] + '"') && !fresh.includes('risk-out-of-date'),
    'after a reload the Results screen shows the stored run of the open version (no session result)');
  ok(/300/.test(txt(fresh)) && /2026-09-30 08:15/.test(txt(fresh)) && p80 > 0, 'stored run lists iterations, run time and P-values from the results store');
  ok(old.includes('data-testid="risk-out-of-date"') && old.includes('risk-saved-run'), 'a stored run whose schedule changed stays visible under the out-of-date banner'); }

console.log('F28 Gantt criticality colour mode (T-49-02/10)');
{ const calls = []; let an = { risk: { result: real } };
  const gctx = (a, key = 'custom') => makeAnalysisContext({ tab: 'gantt', subState: {}, go: (t, s2) => calls.push('go:' + t + '/' + s2), v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: key, realMeta: { name: 'Crit', rev: 'rev 07' }, an: a,
    setAn: (k, patch) => { an = { ...an, [k]: { ...an[k], ...patch } }; }, toast: () => {}, select: id => calls.push('select:' + id), showInGantt: ids => calls.push('gantt:' + ids.length) });
  const src = M.critSource(gctx(an)), id0 = Object.keys(real.crit).sort((a, b) => real.crit[b] - real.crit[a])[0];
  ok(src && src.iterations === 300 && src.crit.index[id0] === real.crit[id0] && !src.stale, 'colour source is the session run: index per activity and iteration count');
  ok(M.critColor(0) === 'rgb(47,158,91)' && M.critColor(1) === 'rgb(217,72,43)' && M.critColor(0.5) !== M.critColor(0.9), 'bars shade from green at 0 % to red at 100 %');
  const r0 = { aid: id0, isAct: true, tip: id0 + ' — x', barStyle: 'left:4px; width:20px; background:#3F76A6;', msStyle: 'display:none;' }, b = M.critBar(r0, src);
  ok(b.barStyle.startsWith(r0.barStyle) && b.barStyle.endsWith('background:' + M.critColor(real.crit[id0]) + ';') && b.tip.includes(Math.round(real.crit[id0] * 100) + '%') && b.tip.includes('300 iterations'), 'colour mode keeps the bar geometry, repaints it and the tooltip gives the percentage and iterations (' + b.tip + ')');
  const dim = M.critBar(r0, { ...src, stale: true });
  ok(dim.barStyle.includes('opacity:.45'), 'out-of-date run dims the colours');
  const v = { gtActMode: true, gtRows: [{ ...r0, key: id0, id: id0, name: 'x', h: 24, fs: 11 }], gtLegend: [{ key: 'a', label: 'activity', swatch: '' }], gtModeChips: [], gtZoomChips: [], gtHeadCols: [], gtMonths: [], gtT2: [], gtBands: [], gtVLines: [], gtSum: {}, gtLinks: [], gtResRows: [], gtLinksToggle: () => {} };
  await M.loadCrit(); // T-08-11: the criticality mode is a lazy chunk in the app
  const off = M.renderToString(M.createElement(M.GanttTab, { v, ctx: gctx({ risk: { result: real } }) }));
  const on = M.renderToString(M.createElement(M.GanttTab, { v, ctx: gctx({ risk: { result: real, ganttColor: 'crit' } }) }));
  ok(off.includes('gantt-crit-toggle') && !off.includes('gantt-crit-panel') && off.includes('#3F76A6') && !on.includes('background:#3F76A6') && on.includes('gantt-crit-panel') && txt(on).includes('Criticality index 0 % green → 100 % red'), 'toggle switches the Gantt to criticality colours with the panel and gradient legend; off restores the normal fill');
  const panel = txt(on);
  ok(panel.includes('Near-critical activities') && panel.includes('Driving paths') && panel.includes('Merge bias') && panel.includes('CPM · resources unconstrained'), 'panel lists near-critical activities, driving paths and merge-bias points');
  const fake = { iterations: 500, rc: true, stale: true, crit: { index: { [id0]: 0.4 }, merges: [], paths: [{ acts: [id0, 'A24'], share: 0.3, tf: 4 }, { acts: ['A25'], share: 0.05, tf: 2 }] } };
  const fk = M.renderToString(M.createElement(M.CritPanel, { ctx: gctx({ risk: {} }), src: fake }));
  ok(txt(fk).includes('Hidden critical · +4 wd') && (fk.match(/crit-hidden/g) || []).length === 1 && fk.includes('gantt-crit-stale') && txt(fk).includes('Resource-constrained · AIRL'), 'path over the 10 % threshold with float is Hidden critical with its float; RC header and out-of-date banner show');
  const none = M.renderToString(M.createElement(M.CritPanel, { ctx: gctx({ risk: {} }, 'nosim'), src: M.critSource(gctx({ risk: {} }, 'nosim')) }));
  ok(txt(none).includes('No simulation yet') && none.includes('gantt-crit-run'), 'no run for the open version: No simulation yet and Run simulation button');
  const noneOn = M.renderToString(M.createElement(M.GanttTab, { v, ctx: gctx({ risk: { ganttColor: 'crit' } }, 'nosim') }));
  ok(noneOn.includes('#3F76A6') && noneOn.includes('gantt-crit-run'), 'without a run the bars keep their normal fill (no criticality colours)');
  const mk = M.critMarks(gctx({ risk: { ganttPath: 0 } }), fake), fm = { ...fake, crit: { ...fake.crit, merges: [{ id: 'A24', gap: 3 }, { id: 'A25', gap: 0 }] } }, mk2 = M.critMarks(gctx({ risk: { ganttPath: 0 } }), fm);
  const onPath = M.critBar({ ...r0 }, fm, mk2), merge = M.critBar({ ...r0, aid: 'A24', tip: 'A24' }, fm, mk2), plain = M.critBar({ ...r0, aid: 'A25', tip: 'A25' }, fm, mk2);
  ok(mk.path.has(id0) && onPath.barStyle.includes('outline:2px solid var(--ink)') && !plain.barStyle.includes('outline:2px'), 'path picked in the panel is outlined on the Gantt; bars off the path are not');
  ok(merge.barStyle.includes('border-right:4px solid var(--ink)') && merge.tip.includes('merge bias +3 wd') && !plain.barStyle.includes('border-right') && !('A25' in mk2.merge), 'merge-bias points over the gap threshold get a marker and tooltip; points under it do not');
  let picked = null; const pc = gctx({ risk: {} }); pc.setAn = (k, patch) => { picked = patch.ganttPath; };
  const tree = M.CritPanel({ ctx: pc, src: fake }), find = (n, id) => !n || typeof n !== 'object' ? null : n.props && n.props['data-testid'] === id ? n : [].concat(n.props ? n.props.children : n).flat(9).reduce((a, c) => a || find(c, id), null);
  calls.length = 0; find(tree, 'crit-path-0').props.onClick();
  ok(picked === 0 && calls.join() === 'select:' + id0 + ',gantt:2', 'clicking a driving path marks it and selects its activities in the Gantt (' + calls.join() + ')'); }

console.log('F23 Gantt playback bar (T-44-01)');
{ let an = {}; const cpm = solveCPM(P);
  const pctx = () => makeAnalysisContext({ tab: 'gantt', subState: {}, go: () => {}, v: {}, E: null, project: P, cpm, datasetKey: 'custom', startDate: '2026-01-05', realMeta: { name: 'Play' }, an,
    setAn: (k, patch) => { an = { ...an, [k]: { ...an[k], ...patch } }; }, toast: () => {} });
  const idle = txt(M.renderToString(M.createElement(M.PlayBar, { ctx: pctx() })));
  ok(/Play/.test(idle) && /Reset/.test(idle) && idle.includes('1 day/s') && idle.includes('1 week/s') && idle.includes('1 month/s') && idle.includes('—'), 'playback bar has Play, step, Reset, the three speeds and an empty date readout when idle');
  const t0 = P.dataDate | 0, t1 = cpm.makespan;
  M.playState(pctx()).play();
  ok(an.timecost.playing === true && an.timecost.playT === t0 && an.timecost.playEnd === t1 && an.timecost.playDay0 === '2026-01-05', 'Play starts at the project start and runs to the finish on the Gantt day grid');
  ok(txt(M.renderToString(M.createElement(M.PlayBar, { ctx: pctx() }))).includes('Pause'), 'while playing the button reads Pause');
  M.playState(pctx()).speed(1); M.playState(pctx()).play();
  ok(an.timecost.playing === false && an.timecost.playStep === 1, 'Pause freezes playback; the speed selector sets one day per second');
  M.playState(pctx()).fwd(); M.playState(pctx()).fwd(); M.playState(pctx()).back();
  ok(an.timecost.playT === t0 + 1 && /^\d\d\/\d\d\/20\d\d$/.test(M.playState(pctx()).date), 'Step forward and back move by the chosen step and the readout shows the date (' + M.playState(pctx()).date + ')');
  ok(M.playTick(t1 - 3, t1, 30) === t1 && M.playTick(4, 100, 1) === 5 && M.playTick(4, 100) === 11, 'clock tick moves by the chosen step and stops at the finish');
  M.playState(pctx()).fwd(); an = { timecost: { ...an.timecost, playT: t1 } }; M.playState(pctx()).play();
  ok(an.timecost.playT === t0 && an.timecost.playing, 'Play at the finish restarts from the project start');
  M.playState(pctx()).reset();
  ok(an.timecost.playT === null && !an.timecost.playing && M.playState({ ...pctx(), project: { ...P, activities: [] } }) === null, 'Reset clears the line; an empty project shows no bar'); }

console.log('F27 tornado clicks (T-48-11)');
{ const calls = []; let an = { risk: { result: real } };
  const tctx = makeAnalysisContext({ tab: 'risk', subState: { risk: 'results' }, go: (t, s) => calls.push('go:' + t + '/' + s), v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', an,
    setAn: (k, patch) => { an = { ...an, [k]: { ...an[k], ...patch } }; }, toast: () => {}, select: id => calls.push('select:' + id), showInGantt: (ids, l) => calls.push('gantt:' + ids.join(',')) });
  const st0 = { ...tctx.an.risk, inputs, register: [], topN: 6 };
  const bar = M.SsiTornado({ ctx: tctx, st: st0, res: real }).props.rows[0];
  bar.onClick();
  const id0 = bar.label.split(' ')[0];
  ok(calls.join() === 'select:' + id0 + ',gantt:' + id0 && an.risk.focus === id0, 'duration tornado bar selects the activity and opens it in the Gantt (' + calls.join() + ')');
  calls.length = 0;
  const erows = M.EventTornado({ ctx: tctx, st: { ...st0, register: [{ id: 'R-1', title: 'Crane' }] }, res: re }).props.rows;
  if (erows[0]) erows[0].onClick();
  ok(erows.length > 0 && calls.join() === 'go:risk/register', 'risk-event tornado bar opens the risk register (' + calls.join() + ')'); }

console.log('F25 ranges on the Data tab (T-46-01/04/07)');
{ const mem = new Map(); globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  let an = {}; const toasts = [];
  const dctx = (name, key = 'custom') => makeAnalysisContext({ tab: 'data', subState: {}, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: key, realMeta: { name, rev: '—' }, an, setAn: (k, patch) => { an = { ...an, [k]: { ...an[k], ...patch } }; }, toast: t => toasts.push(t) });
  const durs = P.activities.map(a => a.dur).join(), fin = solveCPM(P).makespan;
  const a1 = P.activities.find(a => a.dur >= 3 && a.status !== 'Complete');
  ok(M.saveInputs(dctx('Alpha'), { [a1.id]: { o: 1, ml: a1.dur, p: a1.dur + 4, dist: 'tri' } }) && M.savedInputs(dctx('Alpha'))[a1.id].p === a1.dur + 4, 'ranges outside the store persist per project name (reload reads them back)');
  ok(Object.keys(M.riskState(dctx('Beta')).inputs).length === 0, 'another project does not see the first one\'s session ranges (dataset switch)');
  ok(M.riskState(dctx('Alpha')).inputs[a1.id].o === 1, 'switching back reopens the same range on the same activity');
  ok(P.activities.map(a => a.dur).join() === durs && solveCPM(P).makespan === fin, 'saving ranges changes no planned duration and not the CPM finish');
  const rv = { dProjFields: [], dRes: [], dErrors: [], dHeadGrid: '', dResHead: [], dEditable: false, dReadonly: true, dResSpan: 1,
    dActsRo: P.activities.slice(0, 40).map(a => ({ id: a.id, grid: '', name: a.name, dur: a.dur, sd: '', fd: '', cal: '', preds: '', req: '' })) };
  const h = M.renderToString(M.createElement(M.DataTab, { v: rv, ctx: dctx('Alpha') }));
  const live = P.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && a.dur > 0).length;
  ok(new RegExp('1<!-- --> of <!-- -->' + live + '<!-- --> activities ranged · <!-- -->' + (live - 1) + '<!-- --> deterministic|1 of ' + live + ' activities ranged · ' + (live - 1) + ' deterministic').test(h), 'counter reads "1 of M activities ranged · K deterministic"');
  ok(h.includes('data-testid="unc-o-' + a1.id + '"') && h.includes('value="' + (a1.dur + 4) + '"') && (h.match(/>Ranged</g) || []).length === 1 && />Deterministic</.test(h), 'O/ML/P cells with the stored values, one Ranged badge, the rest Deterministic');
  ok(/Show deterministic only/.test(h), 'deterministic-only filter is offered');
  const e = M.renderToString(M.createElement(M.DataTab, { v: { ...rv, dActsRo: [] }, ctx: makeAnalysisContext({ tab: 'data', subState: {}, go: () => {}, v: {}, E: null, project: { ...P, activities: [] }, cpm: null, datasetKey: 'custom', realMeta: { name: 'Empty' }, an: {}, setAn: () => {}, toast: () => {} }) }));
  ok(/No activities yet: add or import a schedule first/.test(e) && !/unc-counter/.test(e), 'an empty project shows the add-or-import message instead of the columns');
  // Excel import review (T-46-03/09): parsed rows and per-row skip reasons, applied through the same store as Save
  const live2 = P.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && a.dur > 0);
  const wb = M.uncertaintyToWorkbook(P, { [live2[1].id]: { o: 1, ml: live2[1].dur, p: live2[1].dur + 2, dist: 'tri' }, [live2[2].id]: { o: 9, ml: 1, p: 12 } });
  const rv2 = M.readUncertaintyWorkbook(wb, P);
  const rh = M.renderToString(M.createElement(M.ImportReview, { review: { name: 'ranges.xlsx', rows: rv2.rows, skipped: [...rv2.skipped, { row: 40, id: 'ZZ9', reason: 'unknown' }] }, onApply: () => {}, onCancel: () => {} }));
  ok(rv2.rows.length === 1 && /ranges.xlsx · <!-- -->?1<!-- -->? rows to apply · <!-- -->?2<!-- -->? skipped|ranges.xlsx · 1 rows to apply · 2 skipped/.test(rh) && (rh.match(/data-testid="risk-import-skip"/g) || []).length === 2
    && /O \(9\) is greater than ML \(1\)/.test(rh) && /Activity ID is not in this schedule/.test(rh) && /Apply <!-- -->?1<!-- -->? ranges|Apply 1 ranges/.test(rh), 'import review lists the rows to apply and each skipped row with its reason');
  ok(M.saveInputs(dctx('Alpha'), { ...M.savedInputs(dctx('Alpha')), ...Object.fromEntries(rv2.rows.map(r => [r.id, r])) }) && M.savedInputs(dctx('Alpha'))[live2[1].id].p === live2[1].dur + 2 && P.activities.map(a => a.dur).join() === durs, 'applied Excel ranges persist and leave planned durations alone');
  delete globalThis.localStorage; }
console.log('WP10 LD per contract milestone, LD money, standby, expected LD (US-LD01 / LD02)');
{ const cpmP = solveCPM(P), whole = 'A29', secA = 'A18', secB = 'A28';
  const contract = { contractDate: '', eotWd: 0, ldDate: '2024-12-05', act: whole, sections: [{ name: 'Section A', act: secA, ldDate: '2024-10-25' }, { name: 'Section B', act: secB, ldDate: '2024-11-20' }] };
  // 1 · the run tracks the contract milestones, whole works first
  ok(contractTracked(contract, P).join() === [whole, secA, secB].join() && contractTracked({ ...contract, act: 'ZZ9' }, P).join() === [secA, secB].join() && contractActIssues({ ...contract, act: 'ZZ9' }, P)[0].act === 'ZZ9' && contractTracked(null, P).length === 0, 'contractTracked: whole-works act first, then the section acts; an act not in the schedule is dropped and named');
  const st0 = { register: [], inputs, groups: [], branches: [], weather: null, cost: null, contract };
  const cfg0 = M.buildCfg(st0, 'pre', P, cpmP);
  ok(cfg0.tracked[0] === whole && cfg0.tracked.includes(secA) && cfg0.tracked.includes(secB) && new Set(cfg0.tracked).size === cfg0.tracked.length, `buildCfg tracks [whole-works act, section acts, ...] (${cfg0.tracked.join(', ')})`);
  ok(M.buildCfg({ ...st0, contract: { ...contract, act: null, sections: [] } }, 'pre', P, cpmP).tracked === undefined && M.trackedFor({ ...contract, act: 'ZZ9' }, P, cpmP)[0] !== 'ZZ9' && M.trackedFor({ ...contract, act: null }, P, cpmP)[0] === 'A29', 'no contract activity: the engine default; a missing whole-works act puts the project finish first');
  const run = simulate(P, { inputs, tracked: cfg0.tracked }, { iterations: 400, seed: 21 });
  const B = ldBasisOf(run, contract);
  ok(B.whole.k === 0 && B.whole.linked && B.sections[0].k === run.tracked.indexOf(secA) && B.sections[1].k === run.tracked.indexOf(secB) && B.sections.every(x => x.k > 0), 'ldBasisOf: each LD date reads the finish of its own milestone activity');
  const dayOf = iso => Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(2024, 6, 15)) / 864e5);
  const dSec = ldDays(run, B.sections[0].k, dayOf('2024-10-25')), dWrong = ldDays(run, 0, dayOf('2024-10-25'));
  ok(dSec.every((d, i) => d === Math.max(0, run.finish[B.sections[0].k][i] - 1 - dayOf('2024-10-25'))) && JSON.stringify(dSec) !== JSON.stringify(dWrong), 'sectional LD-days count on the section milestone finish, not on the project finish (index 0)');
  // 2 · a milestone that is not tracked is refused, never read as index 0
  const defRun = simulate(P, { inputs }, { iterations: 200, seed: 21 });
  const expRun = { ...rw, stamp: { mode: 'pre' } }, c5 = { ...contract, act: 'A5', sections: [{ name: 'Section A', act: 'A6', ldDate: '2024-10-25' }] };
  const Bd = ldBasisOf(defRun, c5), Bn = ldBasisOf(run, { ...contract, sections: [{ name: 'S', ldDate: '2024-10-25' }, { name: 'T', act: secA }] }), Bz = ldBasisOf(run, { ...contract, act: undefined });
  ok(!defRun.tracked.includes('A5') && !defRun.tracked.includes('A6') && Bd.whole.refused && Bd.whole.refused.code === 'act-not-tracked' && Bd.sections.every(x => x.refused && x.refused.code === 'act-not-tracked' && x.k == null), 'activities the run did not track: refused with a code, no index');
  ok(Bn.sections[0].refused.code === 'no-act' && Bn.sections[1].refused.code === 'no-date' && Bz.whole.linked === false && Bz.whole.k === 0, 'a section with no activity or no date is refused; a whole-works row with no act says it is on the project finish');
  ok(ldBasisOf(defRun, { ...contract, act: undefined, sections: [{ name: 'S', ldDate: '2024-10-25' }] }, { demo: true }).sections[0].k === 1, 'the demo contract may omit the section act (tracked[1])');
  // on screen: the refusal is visible and no LD figure follows
  { const ct = { contractDate: '', eotWd: 0, ldDate: '2024-12-05', act: 'A18', sections: [] };
    ok(!expRun.tracked.includes('A18'), 'setup: the demo run does not track A18');
    const h = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', { risk: { result: expRun, weather: wx, contract: ct } }, P) })));
    ok(h.includes('data-testid="risk-ld-refused-basis"') && /LD for Whole works refused: its milestone activity A18 is not among the finishes this run tracked/.test(h) && !/data-testid="risk-ld-hist-days"/.test(h) && h.includes('data-testid="risk-ld-chart-note"'), 'Exposure: a whole-works act the run did not track is refused on the LD panel and the chart, no histogram');
    const hc = txt(M.renderToString(M.createElement(M.RISK.costrisk, { ctx: mkCtx('costrisk', { risk: { result: expRun, contract: ct, cost: { items: { A10: { timeDep: 1, fixed: 1 } } } } }, P) })));
    ok(hc.includes('data-testid="cost-ld-refused-basis"'), 'Cost risk: the LD panel refuses the same way'); }
  // the LD of the whole works counts on the whole-works milestone when it is tracked first
  { const wr = simulate(P, { inputs, tracked: [secA, whole] }, { iterations: 100, seed: 3 }), W = ldBasisOf(wr, { ...contract, act: whole, sections: [] });
    ok(W.whole.k === 1 && wr.tracked[W.whole.k] === whole, 'whole-works LD uses the whole-works milestone even when it is not the first tracked finish'); }

  // 3 · LD cap as a share of the contract value
  { const C = M.costs, e = C.emptyInputs(), withRef = (m, extra = {}) => ({ ...e, money: { ...e.money, ldRate: 10, ...m }, ldRefs: { main: { exhibit: 'C', clause: '1', page: '2' } }, ...extra });
    ok(C.ldCapFrom({ contractValue: 2000000, ldCapPct: 10 }) === 200000 && C.ldCapFrom({ contractValue: 2000000 }) === null && C.ldCapFrom({ ldCapPct: 10 }) === null && C.ldCapFrom({ contractValue: 0, ldCapPct: 10 }) === null, 'ldCapFrom = contract value x cap % ÷ 100, null while either is blank');
    const r = C.ldReferenced(withRef({ contractValue: 1000000, ldCapPct: 10 }));
    ok(r.money.ldCap === 100000 && r.ldCapDerived === true && C.ldRows(withRef({ contractValue: 1000000, ldCapPct: 10 }))[0].cap === 100000, 'a referenced whole-works row takes the derived cap everywhere readers look (money.ldCap, the LD rows)');
    ok(C.ldReferenced(withRef({ contractValue: 1000000, ldCapPct: 10, ldCap: 50000 })).money.ldCap === 50000 && !C.ldReferenced(withRef({ contractValue: 1000000, ldCapPct: 10, ldCap: 50000 })).ldCapDerived, 'a cap entered directly wins over the derived one');
    ok(C.ldReferenced({ ...withRef({ contractValue: 1000000, ldCapPct: 10 }), ldRefs: {} }).money.ldCap === null, 'a draft row (no exhibit, clause and page) still leaves its cap out');
    const sheets = C.templateSheets(withRef({ contractValue: 3000000, ldCapPct: 7.5 }), P), proj = sheets.find(x => x.name === 'Project').rows;
    ok(proj.some(r => r[0] === 'contract_value' && r[1] === 3000000) && proj.some(r => r[0] === 'ld_cap_pct' && r[1] === 7.5), 'the template carries contract_value and ld_cap_pct');
    const back = C.applyTemplate(C.emptyInputs(), { Project: [{ field: 'contract_value', value: 3000000, _row: 2 }, { field: 'ld_cap_pct', value: 7.5, _row: 3 }] }, P);
    ok(back.inputs.money.contractValue === 3000000 && back.inputs.money.ldCapPct === 7.5 && C.ldCapFrom(back.inputs.money) === 225000, 'the template reads them back: cap 225000'); }

  // 4 · LD in money: histogram, P-values, cap
  { const rate = 1000, capM = 6000, cap = 10, kS = B.sections[0].k, med = Array.from(run.finish[kS]).sort((a, b) => a - b)[200], ldS = med - 8; // an LD date eight days before the median finish: most iterations owe LD, some reach the cap
    const mo = exposureMoney(run, { ldDay: ldS, k: kS, capDays: cap, ldRate: rate, ldCap: capM, confirmed: { ldRate: true, ldCap: true } });
    const days = ldDays(run, kS, ldS), H = ldMoneyHistogram(mo.ld, { cap: capM });
    ok(mo.ld.every((v, i) => v === Math.min(Math.min(days[i], cap) * rate, capM)) && mo.ldP.p80 <= capM && mo.ldP.p50 <= mo.ldP.p80 && mo.ldP.p80 <= mo.ldP.p90, 'exposureMoney LD money = days x rate capped in days and money; P50 ≤ P80 ≤ P90, never above the cap');
    ok(H && H.atCap > 0 && H.counts[0] > 0 && H.counts.reduce((a, b) => a + b, 0) === days.length && H.counts[0] === days.filter(d => d === 0).length && H.atCap === mo.ld.filter(v => v >= capM).length && H.counts[H.counts.length - 1] === H.atCap && H.edges[H.edges.length - 1] >= Math.min(capM, Math.max(...mo.ld)) - 1e-9, `LD money histogram covers every iteration: ${H && H.counts.join(' / ')} (none / money bins / at the cap ${H && H.atCap})`);
    ok(ldMoneyHistogram(null) === null && ldMoneyHistogram(Array(10).fill(0)).counts[0] === 10, 'no money → no histogram; no LD → one bar at none');
    const cur = ldDelayCurve(days, { ldRate: rate, capDays: cap, ldCap: capM });
    ok(cur.capKink && cur.capKink.x === 6 && cur.capKink.money === 6000 && cur.money[3] === 3000 && cur.money[cur.maxDays] === 6000 && Math.abs(cur.cum[cur.maxDays] - 1) < 1e-9 && Math.abs(cur.freq.reduce((a, b) => a + b, 0) - 1) < 1e-9 && ldDelayCurve(days, { capDays: cap }).money[3] === null, 'delay curve: the money line bends flat where the cap bites (day 6), cumulative reaches 1, no rate → no money line');
  }

  // 5 · standby and the LD + standby total through exposureMoney, on screen
  { const ld0 = dayOf('2024-12-05'), mo = exposureMoney(rw, { ldDay: ld0, k: 0, ldRate: 12, ldCap: 150, dayRate: 8, confirmed: { ldRate: true, ldCap: true, dayRate: false } });
    ok(mo.total.every((t, i) => Math.abs(t - mo.ld[i] - mo.standby[i]) < 1e-9) && mo.standbyP.p80 === mo.standby.slice().sort((a, b) => a - b)[Math.ceil(0.8 * mo.standby.length) - 1] && mo.placeholder, 'exposureMoney: total = LD + standby per iteration; an unconfirmed day rate keeps the total a placeholder');
    const sb = exposureMoney(rw, { ldDay: ld0, k: 0, ldRate: 12, ldCap: 150, dayRate: 8, standbyBasis: 'claim' });
    ok(sb.standby.every((v, i) => v === rw.weather.claim[i] * 8), 'the standby basis can be the days beyond the allowance');
    const h = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', { risk: { result: expRun, weather: wx } }, P) })));
    ok(h.includes('data-testid="risk-standby-total"') && ['P50', 'P80', 'P90'].every(l => h.includes('data-testid="risk-standby-money-' + l + '"') && h.includes('data-testid="risk-standby-total-' + l + '"')), 'Exposure shows standby money and the LD + standby total at P50 / P80 / P90');
    const em = exposureMoney(expRun, { ldDay: ld0, k: 0, capDays: 12, ldRate: 12, ldCap: 150, dayRate: 8 }), n0 = v => Math.round(v * 10) / 10;
        const g = id => ((h.match(new RegExp('data-testid="' + id + '"[^>]*>([^<]*)')) || [])[1] || '').trim();
    ok(g('risk-standby-money-P80') === `× 8 = ${n0(em.standbyP.p80)}` && g('risk-standby-total-P80') === String(n0(em.totalP.p80)), `standby P80 ${n0(em.standbyP.p80)} and LD + standby P80 ${n0(em.totalP.p80)} come from exposureMoney`);
    ok(h.includes('data-testid="risk-ld-chart-money"') && h.includes('data-testid="risk-ld-chart-kink"') && h.includes('data-testid="risk-ld-chart-mode"'), 'Exposure draws the dual-axis chart with the money line and the cap kink'); }

  // 6 · LD02: expected LD along a crash sequence
  { const crash = [{ step: 0, wd: 80, end: 100, total: 1000, direct: 800, indirect: 200, acts: [] }, { step: 1, wd: 78, end: 97, total: 1010, direct: 830, indirect: 180, acts: ['A10'] }, { step: 2, wd: 76, end: 94, total: 1090, direct: 950, indirect: 140, acts: ['A10', 'A11'] }, { step: 3, wd: 70, end: 85, total: 1700, direct: 1600, indirect: 100, acts: ['A12'] }];
    const mkRun = fin => ({ finish: [Int32Array.from(fin)] });
    const fin = Array.from({ length: 200 }, (_, i) => 100 + (i % 20)); // finishes 100..119, LD day 99 → LD-days 0..19+
    const T = ldTradeoff(crash, mkRun(fin), { k: 0, ldDay: 99, ldRate: 100, ldCap: null, capDays: null });
    ok(T.rows.length === 4 && T.rows[0].gain === 0 && T.rows[1].gain === 3 && T.rows[3].gain === 15 && T.rows[1].crashCost === 10 && T.rows[3].crashCost === 700, 'per step: days gained and crash cost against step 0');
    ok(T.rows.every((r, i) => i === 0 || r.eld <= T.rows[i - 1].eld) && T.rows[0].eld > T.rows[3].eld && T.rows[0].p80Days > T.rows[3].p80Days && Math.abs(T.rows[1].eld - 680) < 1e-6 && Math.abs(T.rows[1].eldSaved - 270) < 1e-6, 'expected LD and P80 LD-days fall as the finish moves earlier (LD-days 0..19 at 100 a day: E[LD] 950 → 680 for 3 days gained; days under 3 cannot go below 0)');
    const sums = T.rows.map(r => r.crashCost + r.eld), best = sums.indexOf(Math.min(...sums));
    ok(T.best === best && T.bestRow.total === sums[best] && best > 0, `the recommended step minimises crash cost + E[LD] (step ${T.best})`);
    ok(ldTradeoff(crash, mkRun(fin), { k: 0, ldDay: 99, ldRate: 100, ldCap: 500, capDays: null }).rows[0].eld <= 500 && ldTradeoff(crash, mkRun(fin), { k: 0, ldDay: 99, ldRate: null }).refused === 'no-rate' && ldTradeoff(crash, mkRun(fin), { k: 0, ldDay: null }).refused === 'no-ld-date' && ldTradeoff([crash[0]], mkRun(fin), { k: 0, ldDay: 99, ldRate: 1 }).rows.length === 1, 'the money cap bounds E[LD]; no rate → refused (never 0); no LD date → refused');
    const unpriced = ldTradeoff(crash.map(r => ({ ...r, total: null })), mkRun(fin), { k: 0, ldDay: 99, ldRate: 100 });
    ok(unpriced.best === null && unpriced.rows.every(r => r.crashCost === null && r.total === null), 'unpriced crash steps give no cost and no recommendation, not 0');
    const X0 = tradeoffExport(T, { project: 'P', rev: 'r1', seed: 7, iterations: 200, ldDate: '2024-12-05' }, { placeholder: true });
    ok(X0.md.startsWith('> **PLACEHOLDER RATES') && X0.md.includes('(recommended)') && X0.md.includes('Recommended: step ' + T.best) && X0.csv.split('\n').filter(l => l.endsWith(',Y')).length === 1 && X0.csv.split('\n').filter(l => /^\d+,/.test(l)).length === 4 && !tradeoffExport(T, {}, {}).md.includes('PLACEHOLDER'), 'export: Markdown and CSV, the recommended step marked, the placeholder header while a rate is unconfirmed');
    const h = txt(M.renderToString(M.createElement(M.RISK.exposure, { ctx: mkCtx('exposure', { risk: { result: expRun, weather: wx } }, P) })));
    ok(h.includes('data-testid="risk-expected-ld"') && h.includes('data-testid="risk-eld-compute"'), 'Exposure carries the expected-LD panel; the crash sequence is computed on request'); }
}

console.log('WP10 vessel-days by revision (WP7 spread record) and the LD export on the whole-works finish');
{ const mem = {}, ls = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
  globalThis.localStorage = ls;
  try {
    const { createStore } = await import('../src/projects/store.js'), E = await import('../src/engine/engine.js'), { spreadRecord, SPREAD_KIND } = await import('../src/analysis/forensics/spread.js');
    const st = createStore({ E, storage: ls }), pj = await st.createProject({ project: E.datasets.construction(), name: 'SpreadP', startDate: '2024-07-01' }), c1 = pj.cutoffs[0].id;
    const v2 = await st.saveVersion(c1, { cutoff_date: '2024-08-01' });
    st.saveRecord(c1, SPREAD_KIND, spreadRecord('rev 05', [{ rid: 'V1', vessel: 'Barge 1', activeDays: 62, counterDays: null, spans: 3, first: '2024-08-01', last: '2024-10-01' }]));
    st.saveRecord(v2.id, SPREAD_KIND, spreadRecord('rev 06', [{ rid: 'V1', vessel: 'Barge 1', activeDays: 69, counterDays: null, spans: 3, first: '2024-08-01', last: '2024-10-08' }, { rid: 'V2', vessel: 'Tug', activeDays: 12, counterDays: null, spans: 1, first: '2024-09-01', last: '2024-09-12' }]));
    st.setSession(pj.id, v2.id);
    const realCtx = makeAnalysisContext({ tab: 'risk', subState: { risk: 'exposure' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', realMeta: { name: 'SpreadP', rev: 'rev 06' }, store: { openId: pj.id, openCutoffId: v2.id }, an: { risk: {} }, setAn: () => {}, toast: () => {} });
    const sp = await M.loadSpread(realCtx);
    const tot = Object.fromEntries((sp ? sp.revisions : []).map(r => [r.cid, r.totalVesselDays])), tug = sp && sp.matrix.rows.find(r => r.vessel === 'Tug');
    ok(sp && sp.revisions.length === 2 && sp.revisions.every(r => r.has) && tot[c1] === 62 && tot[v2.id] === 81 && sp.matrix.vessels.join() === 'Barge 1,Tug' && tug.days[sp.revisions.findIndex(r => r.cid === c1)] === 0 && tug.days[sp.revisions.findIndex(r => r.cid === v2.id)] === 12, 'loadSpread reads spreadDaysByRevision for the open project: vessel-days per revision (62 → 81), a vessel absent in a revision counts 0');
    ok(await M.loadSpread(mkCtx('exposure', {}, P)) === null, 'the demo reads no stored spread (it keeps its labelled demo values)');
  } finally { delete globalThis.localStorage; }
  // the LD export counts on the whole-works milestone and refuses a milestone the run did not track
  const tr2 = simulate(P, { inputs, tracked: ['A18', 'A29'] }, { iterations: 100, seed: 3 }), tctx = (c) => mkCtx('exposure', { risk: { result: tr2, contract: c } }, P, 'custom');
  const c0 = { contractDate: '', eotWd: 0, ldDate: '2024-12-05', act: 'A29', sections: [], capDays: 20 };
  const f = M.exposureFile(tctx(c0), tr2, c0), kA29 = tr2.tracked.indexOf('A29');
  const Wk = ldSummary(ldDays(tr2, kA29, Math.round((Date.UTC(2024, 11, 5) - Date.UTC(2024, 6, 15)) / 864e5)), 20);
  ok(f && f.csv.split('\n').filter(l => /^\d+,/.test(l)).length === 100 && f.md.includes(`| P80 | ${Wk.p80} |`), `the LD export counts on the whole-works milestone A29 (P80 ${Wk.p80} LD-days)`);
  ok(M.exposureFile(tctx({ ...c0, act: 'A5' }), tr2, { ...c0, act: 'A5' }) === null, 'the LD export refuses a milestone the run did not track (no export on another finish)');
}

console.log('WP10 follow-ups: merge bias on the exact P80, the audit row of a finished run');
{ const res = simulate(P, { inputs }, { iterations: 600, seed: 4 }), m0 = res.merges.find(m => m.es.length);
  ok(m0 && Number.isFinite(m0.p80), 'merge nodes carry an exact P80');
  // a thinned result: es holds quantile points only, so its own P80 differs from the exact one
  const probe = { ...res, merges: res.merges.map(m => ({ ...m, es: m.es.map(() => 0), p80: m.p80 })) }, old = { ...res, merges: res.merges.map(m => { const { p80, ...rest } = m; return rest; }) };
  const exact = mergeBias(probe, Infinity, 0), fallback = mergeBias(old, Infinity, 0);
  ok(exact.every(x => x.p80 === res.merges.find(m => m.id === x.id).p80) && exact.length === mergeBias(res, Infinity, 0).length && fallback.length === mergeBias(res, Infinity, 0).length, 'mergeBias reads m.p80 when present (es thinned above 5,000 iterations) and falls back to the es quantile for an older result');
  // the audit row
  const mem = {}, ls = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
  globalThis.localStorage = ls;
  try {
    let bag = { iterations: 300, seed: 5 };
    const ctx = makeAnalysisContext({ tab: 'risk', subState: { risk: 'results' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', realMeta: { name: 'AuditProj', rev: 'U2' }, an: { risk: bag }, setAn: (k, p) => { const patch = typeof p === 'function' ? p(bag) : p; bag = { ...bag, ...patch }; ctx.an = { risk: bag }; }, toast: () => {} });
    ctx.an = { risk: bag };
    M.startRun(ctx, 'pre');
    for (let i = 0; i < 400 && !(bag.result && bag.result.ok); i++) await new Promise(r => setTimeout(r, 25));
    const rows = JSON.parse(mem['airl.audit.v1'] || '[]'), row = rows.find(r => r.action === 'montecarlo');
    ok(bag.result && bag.result.ok && row && row.project === 'AuditProj' && row.version === 'U2' && row.subject === 'Monte Carlo' && /^300 iterations · P80 \d\d\/\d\d\/\d{4}$/.test(row.message) && row.detail && row.detail.iterations === 300, `a finished run adds one audit row: ${row && row.message}`);
    ok(rows.filter(r => r.action === 'montecarlo').length === 1, 'exactly one audit row per run');
  } finally { delete globalThis.localStorage; }
}

console.log('WP5 risk register generators, rows, tornado and paths');
{
  const R = await import('../src/analysis/risk/register.js'), S = await import('../src/analysis/risk/sensitivity.js'), E = await import('../src/engine/engine.js');
  const { readFileSync } = await import('fs');
  // US-RR01: at least 10 meaningful items on the three sample projects, each with ID, title, category, source activities and P × I
  for (const k of ['construction', 'j30', 'j120']) {
    const Q = datasets[k](), props = R.proposeRisks(Q, solveCPM(Q), null), ids = new Set(Q.activities.map(a => a.id));
    ok(props.length >= 10, `${k}: ${props.length} risks proposed from schedule analysis (≥ 10)`);
    ok(props.every(p => /^P-\d\d$/.test(p.id) && p.title && p.text && p.category && p.kind && p.acts.length && p.acts.every(a => ids.has(a)) && p.prob > 0 && p.o <= p.ml && p.ml <= p.p), `${k}: every proposal has id, title, category, source activities that exist, default probability and O ≤ ML ≤ P`);
    ok(new Set(props.map(p => p.text)).size === props.length && new Set(props.map(p => p.kind)).size >= 5, `${k}: no duplicate text, at least 5 kinds of finding (${[...new Set(props.map(p => p.kind))].join(', ')})`);
  }
  // minimal schedule: a three-activity chain with one calendar and no resources yields only what is really in it
  { const Q = { name: 'min', key: 'min', horizon: 60, defaultCal: 'wd5', calendars: datasets.construction().calendars, resources: [],
      activities: [{ id: 'A', name: 'A', dur: 3, preds: [], req: {}, cal: 'wd5' }, { id: 'B', name: 'B', dur: 4, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' }, { id: 'C', name: 'C', dur: 2, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' }] };
    const pr = R.proposeRisks(Q, solveCPM(Q), null);
    ok(pr.length < 10 && pr.every(p => ['drag', 'critical density', 'DCMA'].includes(p.kind)), `a minimal chain gets only items its logic supports, no padding (${pr.map(p => p.kind).join(', ') || 'none'})`);
    ok(!pr.some(p => ['merge hub', 'fan-out', 'resource conflict', 'missing resources', 'large lag', 'calendar mismatch', 'high float', 'open end'].includes(p.kind)), 'findings that are not in the schedule are not invented');
    const L = JSON.parse(JSON.stringify(Q)); L.calendars = Q.calendars; L.activities[2].preds[0].lag = 12; L.activities[2].cal = 'all7';
    const lk = R.proposeRisks(L, solveCPM(L), null).map(p => p.kind);
    ok(lk.includes('large lag') && lk.includes('calendar mismatch'), 'a 12 wd lag and a link across calendars each propose their own risk'); }
  // rows: category, source and description travel through accept, CSV and Excel
  { const Q = datasets.j30(), pr = R.proposeRisks(Q, solveCPM(Q), null), mh = pr.find(p => p.kind === 'merge hub'), row = R.acceptProposal([], mh)[0];
    ok(row.category === 'Merge bias' && row.source === 'merge hub' && row.description === mh.text && row.title === mh.title && row.prob === mh.prob && row.ml === mh.ml, 'accepting a proposal keeps its category, source, description and default P × I');
    const reg = [row, { id: 'R-02', title: 'Manual, "quoted"', category: 'Commercial', source: 'manual', description: 'Free text\nwith a line break, and "quotes"', acts: [Q.activities[3].id], prob: 20, postProb: 10, o: 1, ml: 2, p: 3, status: 'accepted' }];
    for (const [nm, back] of [['CSV', R.registerFromCsv(R.registerToCsv(reg).replace(/\n(?=with a line)/, ' '))], ['Excel', R.registerFromXlsx(R.registerToXlsx(reg))]]) {
      ok(back.length === 2 && back[0].category === 'Merge bias' && back[0].source === 'merge hub' && back[0].description === mh.text && back[1].category === 'Commercial' && back[1].source === 'manual' && /^Free text.*line break, and "quotes"$/s.test(back[1].description) && back[1].title === 'Manual, "quoted"', `${nm} round trip keeps category, source and free-text description`);
    }
    ok(R.registerToCsv(reg).split('\n')[0].split(',').slice(0, 5).join() === 'id,title,category,source,description', 'the export header names the three new columns after the title'); }
  // US-RR02: score order, colour, due date and overdue
  { const rs = [{ id: 'R-01', prob: 5, ml: 1 }, { id: 'R-02', prob: 80, ml: 25 }, { id: 'R-03', prob: 35, ml: 6 }, { id: 'R-04', prob: 80, ml: 25 }];
    const sorted = R.sortRegister(rs, false).map(r => r.id);
    ok(sorted.join() === 'R-02,R-04,R-03,R-01' && R.score(rs[1]) === 25 && R.sortRegister(rs, true).length === 4, `rows sort by score high to low, ties by id (${sorted.join()})`);
    ok(R.scoreHeat(25) === '#E7A08C' && R.scoreHeat(1) === '#DCE8DF' && R.scoreHeat(9) !== R.scoreHeat(12), 'score colours run green to red');
    const dd = new Date(Date.UTC(2024, 9, 14));
    ok(R.parseDue('25/10', dd).toISOString().slice(0, 10) === '2024-10-25' && R.parseDue('2024-10-01').toISOString().slice(0, 10) === '2024-10-01' && R.parseDue('3/4/2025').toISOString().slice(0, 10) === '2025-04-03' && R.parseDue('—', dd) === null && R.parseDue('31/02/2024', dd) === null, 'due dates parse as dd/mm, dd/mm/yyyy and ISO; junk is null');
    ok(R.isOverdue({ due: '01/10', status: 'accepted' }, dd) && !R.isOverdue({ due: '25/10', status: 'accepted' }, dd) && !R.isOverdue({ due: '14/10', status: 'accepted' }, dd) && !R.isOverdue({ due: '01/10', status: 'closed' }, dd) && !R.isOverdue({ due: '', status: 'accepted' }, dd) && !R.isOverdue({ due: '01/10' }, null), 'overdue = open risk with a readable due date before the data date'); }
  { const reg = [{ id: 'R-01', title: 'Low', acts: ['A1'], prob: 5, postProb: 5, o: 1, ml: 1, p: 2, owner: 'Ann', due: '01/10/2024', status: 'accepted' }, { id: 'R-02', title: 'High', acts: ['A2'], prob: 80, postProb: 80, o: 20, ml: 25, p: 30, status: 'accepted' }, { id: 'R-03', title: 'Mid', acts: ['A3'], prob: 35, postProb: 35, o: 5, ml: 6, p: 9, status: 'accepted' }];
    const ctx = { ...mkCtx('register', { risk: { register: reg } }, P), meta: { name: 'x', rev: 'r', dataDate: '14/10/2024' } };
    const h = txt(M.renderToString(M.createElement(M.RISK.register, { ctx })));
    const order = [...h.matchAll(/data-testid="risk-row-(R-\d+)"/g)].map(m => m[1]);
    ok(order.join() === 'R-02,R-03,R-01', `register screen lists the highest score first (${order.join()})`);
    ok(h.includes('data-testid="risk-overdue"') && (h.match(/data-testid="risk-overdue"/g) || []).length === 1, 'a past due date is flagged overdue once');
    ok(['R-01', 'R-02', 'R-03'].every(id => h.includes('data-testid="risk-chip-' + id + '"')) && /<button[^>]*data-testid="risk-chip-R-02"/.test(h), 'each risk chip on the map is its own button');
    ok(h.includes('Category') && h.includes('data-testid="risk-description"') === false, 'the table has a Category column (the description field lives in the editor)'); }
  // US-TC01: top-N 10 / 15 / 20 and magnitude colours on both tornados
  { ok(S.topOf(undefined) === 10 && S.topOf(6) === 10 && S.topOf(15) === 15 && S.topOf(20) === 20 && S.TOP_CHOICES.join() === '10,15,20', 'tornado top-N: 10 by default, 15 and 20 selectable, anything else falls back to 10');
    const tctx = makeAnalysisContext({ tab: 'risk', subState: { risk: 'results' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', an: { risk: { result: real } }, setAn: () => {}, toast: () => {} });
    const base = { ...tctx.an.risk, inputs, register: [] };
    const el10 = M.SsiTornado({ ctx: tctx, st: base, res: real }), el20 = M.SsiTornado({ ctx: tctx, st: { ...base, topN: 20 }, res: real });
    ok(el10.props.top === 10 && el20.props.top === 20 && el10.props.rows.length <= 10 && el20.props.rows.length <= 20 && el20.props.rows.length >= el10.props.rows.length && el10.props.rows.length > 0, `duration tornado shows up to ${el10.props.top} / ${el20.props.top} drivers (${el10.props.rows.length} / ${el20.props.rows.length})`);
    const h = M.renderToString(el20);
    ok(/data-testid="tornado-top-SSI"/.test(h) && /<option value="10"/.test(h) && /<option value="15"/.test(h) && /<option value="20" selected/.test(h) && h.includes('⤓ SVG') && h.includes('⤓ PNG'), 'the top-N selector offers 10 / 15 / 20 and the SVG and PNG exports stay');
    ok(h.includes('background:rgb(217,72,43)') && h.includes('data-testid="tornado-scale"'), 'the largest bar takes the top of the green → red scale and a scale legend is shown');
    { const cctx = makeAnalysisContext({ tab: 'risk', subState: { risk: 'results' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', an: { risk: { result: rcst, tornado: 'cost' } }, setAn: () => {}, toast: () => {} });
      const ce = M.SsiTornado({ ctx: cctx, st: { ...cctx.an.risk, inputs, register: [], topN: 15 }, res: rcst });
      const ch = M.renderToString(ce);
      ok(ce.props.top === 15 && ce.props.rows.length > 0 && ce.props.rows.length <= 15 && /<option value="15" selected/.test(ch) && ch.includes('data-testid="tornado-scale"') && ch.includes('⤓ PNG'), 'the cost tornado has the same top-N selector, scale legend and exports');
      const cr = M.renderToString(ce).match(/background:rgb\(\d+,\d+,\d+\)/g) || [];
      ok(cr.includes('background:rgb(217,72,43)') && new Set(cr).size >= Math.min(3, ce.props.rows.length), 'cost bars are coloured by magnitude too (not one sign colour)') }
    const svg = M.tornadoSvg('Drivers', 'SSI', [{ label: 'A & B', idx: 0.5, color: 'rgb(1,2,3)' }, { label: 'C', idx: -0.4, color: 'rgb(4,5,6)' }], 100);
    ok(svg.startsWith('<svg') && svg.includes('A &amp; B') && !/width="-/.test(svg) && svg.includes('fill="rgb(4,5,6)"'), 'the SVG export escapes labels, keeps each bar colour and never draws a negative width');
    const cm = S.magnitudeColor(0.5, 1), c0 = S.magnitudeColor(0, 1), c1 = S.magnitudeColor(-1, 1);
    ok(c0 === S.ciColor(0) && c1 === S.ciColor(1) && cm === S.ciColor(0.5) && S.magnitudeColor(3, 0) === S.ciColor(0), 'magnitude colour is |value| ÷ the largest bar on the green → red scale'); }
  // US-PP01 / MC05
  { ok(S.ciColor(0) === 'rgb(47,158,91)' && S.ciColor(1) === 'rgb(217,72,43)' && S.ciColor(-3) === S.ciColor(0) && S.ciColor(7) === S.ciColor(1) && S.ciColor(NaN) === S.ciColor(0), 'one criticality scale: 0 % green, 100 % red, clamped');
    ok(S.NEAR_CRITICAL_TOP === 20, 'near-critical tables show the top 20');
    const Q = datasets.j120(), cpm = solveCPM(Q), index = {}; for (const a of Q.activities) if ((cpm.TF[a.id] || 0) > 0) index[a.id] = 0.1 + (a.id.length % 7) / 10;
    const src = { crit: { index, paths: [], merges: [] }, iterations: 100, rc: false, stale: false };
    const gctx = makeAnalysisContext({ tab: 'gantt', subState: {}, go: () => {}, v: {}, E: null, project: Q, cpm, datasetKey: 'custom', realMeta: { name: 'J', rev: '1' }, an: {}, setAn: () => {}, toast: () => {} });
    const ph = M.renderToString(M.createElement(M.CritPanel, { ctx: gctx, src }));
    ok(Object.keys(index).length > 20 && (ph.match(/data-testid="crit-nc-/g) || []).length === 20, `Gantt criticality panel lists 20 near-critical activities (${(ph.match(/data-testid="crit-nc-/g) || []).length} of ${Object.keys(index).length})`);
    const pths = txt(M.renderToString(M.createElement(M.RISK.paths, { ctx: { ...mkCtx('paths', { risk: { result: real } }, P) } })));
    ok(pths.includes('data-testid="risk-ci-legend"') && !pths.includes('10–30%') && !pths.includes('≥ 60%'), 'Paths mini-Gantt legend is the 0 % → 100 % gradient, not four buckets');
    const src2 = ['views/analysis/risk/Results.jsx', 'views/analysis/risk/Paths.jsx', 'views/GanttCrit.jsx', 'views/analysis/risk/Register.jsx'].map(f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')).join('\n');
    ok(!/ganttByIndex/.test(src2), 'the dead ganttByIndex flag is gone');
    const W = { name: 'w', key: 'w', horizon: 60, defaultCal: 'wd5', calendars: datasets.construction().calendars, resources: [], activities: [
      { id: 'S', name: 'S', dur: 0, preds: [], req: {}, cal: 'wd5', wbs: 'P / Alpha / Design' },
      { id: 'D1', name: 'D1', dur: 5, preds: [{ id: 'S', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'P / Alpha / Design' },
      { id: 'D2', name: 'D2', dur: 5, preds: [{ id: 'D1', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'P / Alpha / Build' },
      { id: 'X1', name: 'X1', dur: 2, preds: [{ id: 'S', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'P / Beta / Site' },
      { id: 'F', name: 'F', dur: 0, preds: [{ id: 'D2', type: 'FS', lag: 0 }, { id: 'X1', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'P' }] };
    const h2 = S.heuristic(W, solveCPM(W));
    const alpha = h2.find(g => g.wbs === 'P / Alpha'), beta = h2.find(g => g.wbs === 'P / Beta');
    ok(h2.map(g => g.wbs).sort().join('|') === 'P|P / Alpha|P / Beta' && alpha.acts.length === 3 && h2[0] === alpha, `heuristic groups by level-2 WBS (${h2.map(g => g.wbs + ' ' + g.score.toFixed(2)).join(', ')})`);
    ok(alpha.share > beta.share && Math.abs(h2.reduce((n, g) => n + g.share, 0) - 1) < 1e-9 && h2.every(g => g.score >= 0 && g.score <= 1 && !('ci' in g) && !('index' in g)), 'the score adds the share of the driving path; shares total 100 %; it is never named an index');
    ok(txt(M.renderToString(M.createElement(M.RISK.paths, { ctx: mkCtx('paths', {}, P) }))).includes('heuristic, not an index'), 'before a run the heuristic is labelled "heuristic, not an index"'); }
}

{ const E = await import('../src/engine/engine.js'), { readFileSync } = await import('fs');
  ok(E.solveCPM(E.buildJ30()).makespan === 38, 'engine self-test: j30 CPM 38');
  const opt = E.createOptimizer(E.buildJ30(), { objective: 'time', seed: 12, iters: 20000 });
  while (opt.iter < opt.total) opt.step();
  ok(opt.best.res.makespan === 43, 'engine self-test: j30 AIRL search still hits the optimum 43');
  const root = new URL('../public/', import.meta.url);
  const jp = E.buildFromSMText(readFileSync(new URL('uploads/j12051_2.sm', root), 'utf8'), 'j12051_2.sm'), bo = JSON.parse(readFileSync(new URL('best-order-227.json', root), 'utf8'));
  const res = E.airl(jp, bo.order); ok(res.ok && E.auditSchedule(jp, res).ok && res.makespan === 227, `engine self-test: j12051_2 stored order replays at ${res.makespan} d (227)`); }

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
