// DFS-002..008: Chart.jsx draws what description.format says. Server-renders the real Chart (esbuild, react-dom/server) at a fixed box on the
// construction demo and reads the markup: series colour / type / width / markers / labels, axes, second axis, legend, title parts, rules,
// sort and top N, the keyboard path and the tooltip. Node, no browser. Run: npm run test:dash-chart
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { evaluateWidget, DEFAULT_FILTERS } from '../src/dashboard/board.js';
import { normalizeDescription } from '../src/dashboard/describe.js';
import { TEMPLATES } from '../src/dashboard/templates.js';
import { dashEvalCtx } from '../src/agent/evalset.js';
import '../src/i18n/ws/register.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const cerr = console.error; console.error = (...a) => { if (!/useLayoutEffect does nothing/.test(String(a[0]))) cerr(...a); }; // the server render warns once per chart
const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-dashchart-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const css = { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } };
const entry = join(tmp, 'entry.jsx'), out = join(tmp, 'out.mjs');
writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import Chart from ${JSON.stringify(join(here, '../src/dashboard/Chart.jsx').replace(/\\/g, '/'))};
export default (p) => renderToStaticMarkup(React.createElement(Chart, p));`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', plugins: [css], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
const { default: render } = await import(pathToFileURL(out).href);

const P = E.buildConstruction(), cpm = E.solveCPM(P), env = { project: P, schedule: cpm, ctx: dashEvalCtx(P) }, D0 = Date.UTC(2024, 6, 15);
const fmtT = (t) => { const d = new Date(D0 + t * 86400000); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
const BAN = TEMPLATES[0].widgets.find(w => w.form === 'banana');
const draw = (w, format, extra = {}) => { const desc = normalizeDescription({ ...w, format }).value; return render({ desc, res: evaluateWidget(desc, DEFAULT_FILTERS, env), fmtT, fmtD: fmtT, dataDay: 0, day0: D0, box: { w: 600, h: 260 }, ...extra }); };
const count = (s, re) => (s.match(re) || []).length;
const texts = (s, cls) => [...s.matchAll(new RegExp('<text[^>]*class="' + cls + '"[^>]*>([^<]*)<', 'g'))].map(m => m[1]);
const LATE = 'Late (ALAP) cumulative', EARLY = 'Early (ASAP) cumulative';

console.log('series (DFS-002)');
const base = draw(BAN);
ok(count(base, /class="ln(?: dr)?"/g) === 2 && texts(base, 'lg').length === 2, 'the banana draws two curves and a two-item legend');
ok(/class="ln(?: dr)?"[^>]*style="stroke:#DC2626/.test(draw(BAN, { series: { [LATE]: { color: '#DC2626' } } })), 'the late curve in the picked colour');
const col = draw(BAN, { series: { [EARLY]: { type: 'column' } } });
ok(count(col, /class="ln(?: dr)?"/g) === 1 && count(col, /<rect class="col"/g) > 5, 'Early as columns, Late stays a line (combo)');
ok(/class="ln(?: dr)?"[^>]*stroke-width:4/.test(draw(BAN, { series: { [LATE]: { width: 4 } } })), 'line width');
ok(count(draw(BAN, { series: { [LATE]: { markers: true } } }), /class="mk"/g) >= 10, 'markers on the late curve');
ok(texts(draw(BAN, { series: { [LATE]: { labels: true } } }), 'vl').length === 1, 'data labels at the end: one label');
ok(texts(draw(BAN, { labels: { show: true, position: 'above' } }), 'vl').length > 4, 'data labels above every (shown) point');
ok(count(draw(BAN, { series: { [LATE]: { type: 'area' } } }), /class="ar"/g) === 1, 'area series');

console.log('axes (DFS-003)');
const ax = draw(BAN, { axes: { y: { min: 0, max: 500, step: 100, title: 'kGBP' } } });
ok(texts(ax, 'tk').join() === '0,100,200,300,400,500', 'fixed min / max / step ticks');
ok(texts(ax, 'at').includes('kGBP'), 'axis title');
ok(texts(draw(BAN, { axes: { y: { number: 'k' } } }), 'tk').slice(1).every(t => /k$/.test(t)), 'number format k');
ok(count(draw(BAN, { axes: { y: { grid: false } } }), /class="g"/g) === 0 && count(base, /class="g"/g) > 0, 'gridlines off');
ok(count(draw(BAN, { axes: { x: { grid: true } } }), /class="gx"/g) > 0, 'x gridlines on');
ok(texts(draw(BAN, { axes: { x: { date: 'mmm' } } }), 'tx').every(t => /^\d\d-[A-Z][a-z]{2}$/.test(t)), 'date format dd-Mmm');
ok(texts(draw(BAN, { axes: { x: { date: 'week' } } }), 'tx').every(t => /^Wk \d+$/.test(t)), 'date format Wk n');
const y2 = draw(BAN, { axes: { y2: { series: [LATE], title: 'late' } } });
ok(texts(y2, 'tk2').length >= 3 && texts(y2, 'at').includes('late'), 'second y axis with its own ticks and title');
ok(count(draw(BAN, { axes: { y2: { series: ['nope'] } } }), /class="tk2"/g) === 0, 'a second axis with no series is not drawn');
ok(count(draw(BAN, { axes: { y: { max: 1 } } }), /class="clip"/g) > 0, 'values above a fixed max clamp with a marker');

console.log('legend and title (DFS-004)');
ok(texts(draw(BAN, { legend: { position: 'hidden' } }), 'lg').length === 0, 'legend hidden');
const right = draw(BAN, { legend: { position: 'right' } }), lx = [...right.matchAll(/<text class="lg" x="([\d.]+)"/g)].map(m => +m[1]);
ok(lx.length === 2 && lx.every(x => x > 400) && lx[0] === lx[1], 'legend on the right, stacked');
const bot = draw(BAN, { legend: { position: 'bottom' } }), ly = [...bot.matchAll(/<text class="lg" x="[\d.]+" y="([\d.]+)"/g)].map(m => +m[1]);
ok(ly.length === 2 && ly.every(y => y > 240), 'legend at the bottom');
const tt = draw(BAN, { title: { subtitle: 'Early vs late', footnote: 'Source: cost loading' } });
ok(/class="dshb-sub"[^>]*>Early vs late</.test(tt) && /class="dshb-foot"[^>]*>Source: cost loading</.test(tt), 'subtitle and footnote');

console.log('conditional colours (DFS-005) and sort / top N (DFS-006)');
const FLT = { v: 1, id: 'fl', title: 'Float', form: 'histogram', query: { source: 'float', period: 'project' }, options: { followFilters: true } };
const fl = draw(FLT, { rules: [{ when: 'below', at: 10, color: '#DC2626' }] }); // buckets 15, 9, 6 activities
ok(count(fl, /<rect class="col"[^>]*style="fill:#DC2626"/g) === 2 && /below 10/.test(fl), 'bars under 10 are red and say which rule');
ok(/<rect class="col"[^>]*style="fill:#[0-9a-f]{6}"/.test(draw(FLT, { scale3: { low: '#DC2626', mid: '#D97706', high: '#15803D' } })), '3-colour scale');
const RK = { v: 1, id: 'rk', title: 'Status', form: 'ranked', query: { source: 'activities', measure: 'wbs', period: 'project' }, options: { followFilters: true } };
const top = draw(RK, { sort: { by: 'value' }, top: { n: 2 } });
ok(count(top, /<rect class="bar"/g) === 3 && /Other \(4\)/.test(top), 'top 2 + Other (4) of 6 WBS');
const kpi = draw(TEMPLATES[0].widgets.find(w => w.id === 'w4'), { rules: [{ when: 'above', at: 50, color: '#15803D' }] });
ok(/--kc:#15803D/.test(kpi) && /above 50/.test(kpi), 'a KPI cell coloured by a rule, the rule in words');

console.log('interaction (DFS-008) and accessibility');
ok(/<g[^>]*tabindex="0"[^>]*role="group"/.test(base), 'the time series has one keyboard stop (arrow keys move, Enter filters)');
ok(count(top, /<g[^>]*tabindex="0"[^>]*role="button"/g) === 3, 'each bar is a button');
ok(/class="[^"]* dim"/.test(draw(RK, undefined, { sel: 'Superstructure' })), 'a cross-filtered tile dims the other bars');
const pie = draw({ ...RK, form: 'pie' }, { series: { Superstructure: { color: '#7C3AED' } } });
ok(/style="fill:#7C3AED"/.test(pie) && count(pie, /role="button"/g) === 6, 'pie: a slice colour by its label, every slice a button');
ok(!/<ul/.test(draw({ ...RK, form: 'pie' }, { legend: { position: 'hidden' } })), 'pie legend hidden');


const signed = (format = {}) => draw(BAN, {}, {
  desc: { ...BAN, form: 'stacked', options: { decimals: 0 }, format },
  res: { ...evaluateWidget(normalizeDescription(BAN).value, DEFAULT_FILTERS, env), series: [5, -3, -4, 0].map((v, i) => ({ name: 'S' + i, pts: [{ t: 0, v }] })) },
});
const bars = [...signed().matchAll(/<rect class="col"[^>]* y="([^"]+)"[^>]* height="([^"]+)"/g)].map(([, y, h]) => [+y, +h]);
ok(bars.length === 3, 'zero contributes no column');
ok(bars.slice(1).every(([y], i) => Math.abs(y - bars[i][0] - bars[i][1]) < 1e-6), 'negative segments stack below zero without overlap');
ok(Math.abs(bars[2][1] / bars[1][1] - 4 / 3) < 1e-6, 'auto scale includes the entire negative stack');
ok(/class="clip"[^>]*>▼/.test(signed({ axes: { y: { min: -5, max: 6, step: 1 } } })), 'lower bound clips the cumulative negative stack downward');
console.log(`test:dash-chart ${n} passed`);
