// Risk · Weather windows screen (F50, T-50-01..04, T-50-10): empty state, hindcast summary with gap warnings,
// limits editor with working limit and monthly strip, allowance and delay table with the P50/P90 toggle.
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'fs';
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { datasets, solveCPM } from '../src/engine/engine.js';
import { makeAnalysisContext, AREAS } from '../src/analysis/context.js';
import { parseHindcastSeries } from '../src/analysis/risk/exposure.js';
import { monthlyWorkability, waitingTime, weatherDelays, wxPerAct, weatherCfg, hindcastSource, checkHindcastSource } from '../src/analysis/risk/weather.js';
import { simulate } from '../src/analysis/risk/mc.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// Synthetic 3-hourly hindcast, two years: calm summers, rough winters, a deterministic ripple; one 2-day gap.
const lines = ['time,hs,tp'];
for (let t = Date.UTC(2020, 0, 1), i = 0; t < Date.UTC(2022, 0, 1); t += 3 * 3600e3, i++) {
  if (t >= Date.UTC(2020, 5, 10) && t < Date.UTC(2020, 5, 12)) continue;
  const m = new Date(t).getUTCMonth(), rough = Math.cos((m / 12) * 2 * Math.PI);
  lines.push(`${new Date(t).toISOString()},${(1.5 + 0.8 * rough + 0.6 * Math.sin(i / 5)).toFixed(2)},${(7 + 2 * Math.sin(i / 7)).toFixed(1)}`);
}
const csv = lines.join('\n');

console.log('hindcast import');
const ser = parseHindcastSeries(csv);
ok(!ser.error && ser.rows.length > 5000 && ser.stepH === 3, `parsed ${ser.rows && ser.rows.length} rows at ${ser.stepH} h`);
ok(ser.gaps.length === 1 && /1 gap/.test(ser.warnings[0]), 'the 2-day hole is reported as a gap warning, not a refusal');
ok(/missing column/.test(parseHindcastSeries('when,hs\n2020-01-01,1').error || ''), 'a file without a time column is refused');
ok(/too short/.test(parseHindcastSeries(lines.slice(0, 200).join('\n')).error || ''), 'a record shorter than a year is refused');

console.log('screen');
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-wx-'));
const norm = p => JSON.stringify(p.split(String.fromCharCode(92)).join('/'));
writeFileSync(join(tmp, 'entry.jsx'), `export { default as Weather, wxStore, wxOps, downtimeOf, delayProposal } from ${norm(join(here, '../src/views/analysis/risk/Weather.jsx'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
let M;
try {
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  M = await import(pathToFileURL(out).href);
} finally { rmSync(tmp, { recursive: true, force: true }); }

const P = datasets.construction(), cpm = solveCPM(P);
let an = { risk: { weather: null } };
const mk = () => makeAnalysisContext({ tab: 'risk', subState: { risk: 'weather' }, go: () => {}, v: {}, E: null, project: P, cpm, startDate: '2024-07-15', datasetKey: 'construction', an, setAn: (k, patch) => { an = { ...an, [k]: { ...(an[k] || {}), ...patch } }; }, toast: () => {} });
const html = () => M.renderToString(M.createElement(M.Weather, { ctx: mk() })).replace(/<!-- -->/g, '');

ok(AREAS.risk.subs.some(s => s.key === 'weather'), 'Risk has a Weather windows sub-tab');
let h = html();
ok(h.includes('Import hindcast data (CSV) to simulate weather windows') && !h.includes('wx-delays') && !/Down P/.test(h), 'no hindcast → empty state with Import, no downtime figures');
ok(h.includes('No marine operations yet'), 'no operations → prompt to add one');

// Add two operations and a hindcast through the same store the screen uses.
let W = M.wxStore(mk());
ok(/alpha/.test(W.ws.saveLimit({ actId: 'A18', hs: 2, alpha: 1.3, hours: 12 }).error || ''), 'alpha above 1 refused with a message');
W.ws.saveLimit({ actId: 'A18', hs: 1.2, alpha: 0.8, hours: 24, tpMin: 5, tpMax: 9 });
W.ws.saveLimit({ actId: 'A28', hs: 3, alpha: 1, hours: 6 });
W.ws.saveAllowance({ actId: 'A18', allowanceD: 0, basis: 'p90' });
W.ws.saveAllowance({ actId: 'A28', allowanceD: 30, basis: 'p90' });
const ops = W.ws.limits(), monthly = {}, wait = {};
for (const o of ops) { monthly[o.actId] = monthlyWorkability(ser.rows, o); wait[o.actId] = Array.from({ length: 12 }, (_, k) => waitingTime(ser.rows, ser.stepH, o, k, { samples: 300, seed: 1 })); }
W.ws.saveHindcast({ name: 'buoy.csv', stepH: 3, spanDays: Math.round(ser.spanDays), from: '2020-01-01', to: '2021-12-31', gaps: ser.gaps.length, warnings: ser.warnings, monthly, wait });
W.commit();

h = html();
const opsNow = M.wxOps(mk(), M.wxStore(mk()).ws);
ok(opsNow.map(o => o.act.id).join() === 'A18,A28', 'operations listed from the stored limits');
ok(h.includes('buoy.csv') && h.includes('1 gaps in the record'), 'hindcast summary card shows the file and its gap warning');
ok(h.includes('0.96 m') && h.includes('3.00 m'), 'working limit = alpha × Hs (0.8 × 1.2 = 0.96 m; 1 × 3 = 3.00 m)');
ok((h.match(/data-testid="wx-strip"/g) || []).length === 2 && h.includes(String(Math.round(monthly.A18[6] * 100))), 'monthly workability strip per operation');
const m18 = new Date(Date.UTC(2024, 6, 15 + cpm.ES.A18)).getUTCMonth(), d18 = M.downtimeOf(W.ws.hindcast(), 'A18', m18);
ok(d18 && d18.p90 >= d18.p50, `A18 downtime for its start month: P50 ${d18 && d18.p50} d, P90 ${d18 && d18.p90} d`);
const exp = weatherDelays(P, [{ actId: 'A18', allowanceD: 0, downtimeD: d18 }], 'p90')[0];
ok(exp.delay > 0 ? h.includes(`>${exp.delay} d</b>`) : h.includes('within allowance'), `P90 delay on screen = downtime − allowance (${exp.delay} d)`);
ok(h.includes('0 d delay — within allowance'), 'A28 fits its 30 d allowance → "0 d delay — within allowance"');
ok(/data-testid="wx-propose"[^>]*disabled/.test(h) && !/data-testid="wx-propose"(?![^>]*disabled)/.test(h), 'Propose delay is disabled without an agent hook');
ok(h.includes('Delay (P90)') && /class="on"[^>]*>P90</.test(h), 'P90 basis by default');
an.risk.wxBasis = 'p50';
const h50 = html(), exp50 = weatherDelays(P, [{ actId: 'A18', allowanceD: 0, downtimeD: d18 }], 'p50')[0];
ok(h50.includes('Delay (P50)') && (exp50.delay > 0 ? h50.includes(`>${exp50.delay} d</b>`) : true), `P50 toggle recomputes the delay (${exp50.delay} d)`);

const hooked = makeAnalysisContext({ tab: 'risk', subState: { risk: 'weather' }, go: () => {}, v: {}, E: null, project: P, cpm, startDate: '2024-07-15', datasetKey: 'construction', an: { ...an, risk: { ...an.risk, wxBasis: 'p90' } }, setAn: () => {}, toast: () => {}, proposeEdits: () => true });
const hh = M.renderToString(M.createElement(M.Weather, { ctx: hooked }));
ok(hooked.proposeEdits && (hh.match(/data-testid="wx-propose"[^>]*>/g) || []).filter(b => !/disabled/.test(b)).length === 1, 'with the agent hook, Propose delay is enabled only on the row with a delay');
const prop = M.delayProposal(exp);
ok(prop.kind === 'weather_lag' && prop.summary === exp.summary && prop.edits.length > 0 && prop.edits.every(e => e.field === 'lag_before' && e.after - e.before === exp.delay), `proposal card: "${prop.summary}" as lag_before edits`);

console.log('hindcast source and per-operation weather for the Monte Carlo (US-WW01) · synthetic series, labelled as such');
{ const ws = M.wxStore(mk()).ws;
  ok(ws.saveSource({ dataset: 'x', location: 'y' }).error !== 'no-hindcast' && !ws.saveSource({ dataset: '', location: 'y' }).row && ws.saveSource({ dataset: '', location: 'y' }).error === 'dataset' && ws.saveSource({ dataset: 'a', location: '' }).error === 'location' && ws.saveSource({ dataset: 'a', location: 'b', years: -1 }).error === 'years', 'source: dataset and location are required, years must be above 0');
  const h0 = hindcastSource(ws.hindcast());
  ok(h0.dataset === 'x' && h0.location === 'y' && h0.years === 2 && h0.resolution === '3-hourly' && h0.complete, `source fields kept on the hindcast record; years and resolution default to the file (${h0.years} yr, ${h0.resolution})`);
  ws.saveSource({ dataset: 'SYNTHETIC test series', location: 'grid 0,0', years: 2, resolution: '3-hourly', synthetic: true });
  ok(hindcastSource(ws.hindcast()).synthetic === true && !hindcastSource({ spanDays: 800 }).complete && hindcastSource({ spanDays: 800 }).missing.join() === 'dataset,location' && !checkHindcastSource({ dataset: 'a', location: 'b' }), 'a synthetic series is flagged; no source = incomplete, naming what is missing');
  const per = wxPerAct(ws);
  ok(Object.keys(per.perAct).sort().join() === 'A18,A28' && per.perAct.A18.length === 12 && per.allowanceAct.A28 === 30 && per.skipped.length === 0 && per.source.synthetic, 'wxPerAct: each operation with a stored limit and a full hindcast row gives its own 12 workable shares and allowance');
  ws.saveLimit({ actId: 'A5', hs: 1, alpha: 1, hours: 6 });
  const per2 = wxPerAct(ws);
  ok(per2.skipped.length === 1 && per2.skipped[0].id === 'A5' && per2.skipped[0].reason === 'no-hindcast' && !('A5' in per2.perAct), 'an operation with a limit but no hindcast row is named as skipped, never treated as always workable');
  ws.remove('limit', ws.limits().find(l => l.actId === 'A5').id);
  const cfg = weatherCfg(null, per);
  ok(cfg.acts.join() === 'A18,A28' && cfg.perAct === per.perAct && cfg.treatment === 'included' && weatherCfg({ monthly: Array(12).fill(0.5), acts: ['A5'], treatment: 'claimable' }, per).acts.join() === 'A5,A18,A28' && weatherCfg(null, { perAct: {} }) === null, 'weatherCfg lays the per-operation shares over the shared block');

  // the Monte Carlo on them
  const inp = Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
  const wx = { ...cfg, day0Month: 6 };
  const a = simulate(P, { inputs: inp, weather: wx }, { iterations: 500, seed: 3 }), b = simulate(P, { inputs: inp, weather: wx }, { iterations: 500, seed: 3 });
  ok(a.ok && a.weather && a.weather.perAct.join() === 'A18,A28' && a.weather.startMonth === 'sampled' && a.weather.down.some(x => x > 0) && a.fingerprint === b.fingerprint, 'per-operation weather runs, names its operations, reads the month at the iteration start, repeats with the seed');
  // the same run on the reference engine path (typed kernel off) gives the same arrays: the weather draws sit outside the solver
  const c = simulate(P, { inputs: inp, weather: wx }, { iterations: 500, seed: 3, engine: 'solveCPM' });
  ok(a.engine === 'kernel' && c.engine === 'solveCPM' && JSON.stringify(a.finish) === JSON.stringify(c.finish) && JSON.stringify(a.weather.down) === JSON.stringify(c.weather.down), 'kernel and solveCPM give identical finishes and downtime with per-operation weather');
  // limits differ per operation: A18 always workable → only A28 can lose days
  const only28 = simulate(P, { inputs: inp, weather: { ...wx, perAct: { A18: Array(12).fill(1), A28: Array(12).fill(0.4) }, allowanceAct: { A18: 0, A28: 0 } } }, { iterations: 300, seed: 3 });
  const none = simulate(P, { inputs: inp, weather: { ...wx, perAct: { A18: Array(12).fill(1), A28: Array(12).fill(1) } } }, { iterations: 300, seed: 3 });
  ok(none.weather.down.every(x => x === 0) && only28.weather.down.some(x => x > 0), 'each operation uses its own share: all-workable operations lose nothing');
  // month of the sampled start: constant shares make the month irrelevant, so sampled and planned are identical; shares that vary by month differ
  const flat = { ...wx, perAct: { A18: Array(12).fill(0.6), A28: Array(12).fill(0.6) } }, season = { ...wx, perAct: { A18: Array.from({ length: 12 }, (_, i) => 0.2 + 0.06 * i), A28: Array.from({ length: 12 }, (_, i) => 0.2 + 0.06 * i) } };
  const run = (w, startMonth) => simulate(P, { inputs: inp, weather: { ...w, startMonth } }, { iterations: 600, seed: 5 });
  ok(JSON.stringify(run(flat, 'sampled').finish) === JSON.stringify(run(flat, 'planned').finish) && JSON.stringify(run(season, 'sampled').finish) !== JSON.stringify(run(season, 'planned').finish), 'the month follows the iteration\'s own start: flat shares give identical runs in both modes, seasonal shares do not');
  // an operation with no share at all is listed, not simulated as always workable
  const sk = simulate(P, { inputs: inp, weather: { acts: ['A28'], perAct: { A18: Array(12).fill(0.5) }, treatment: 'included', day0Month: 6 } }, { iterations: 100, seed: 3 });
  ok(sk.weather.skipped.join() === 'A28' && sk.weather.acts.join() === 'A18', 'an operation with no workable-share row is listed as skipped in the result');
  // the shared (single 12-month array) form still works as before
  const shared = simulate(P, { inputs: inp, weather: { acts: ['A18', 'A28'], monthly: Array(12).fill(0.5), allowanceWd: 4, treatment: 'included', day0Month: 6 } }, { iterations: 200, seed: 3 });
  ok(shared.weather && shared.weather.perAct.length === 0 && shared.weather.down.some(x => x > 0), 'the shared monthly form still runs');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
