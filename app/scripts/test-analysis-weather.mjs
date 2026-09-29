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
import { monthlyWorkability, waitingTime, weatherDelays } from '../src/analysis/risk/weather.js';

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

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
