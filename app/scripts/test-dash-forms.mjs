// DFS-030 / 031 / 032: every dashboard form has its own drawing (forms/*.jsx), drawn from its catalogue fixture (forms/sample.js) in all 13
// styles (Classic + 12) x light / dark, server-rendered (react-dom/server): none falls back to the generic Series, every mark stays in its
// tile, every text sits on a class with the 11 px floor, every svg has role img and a values summary. The Format block is honoured
// (series colour, legend hidden, sort / top N, rules, axis max). The 5 dense forms are catalogue rows C44-C48 whose queries are checked
// against values computed here on the construction demo. Overflow and real font sizes in a browser: scripts/test-dash-forms-ui.mjs.
// Usage: node scripts/test-dash-forms.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { FORM_KEYS, normalizeDescription } from '../src/dashboard/describe.js';
import { CATALOGUE, FORMS } from '../src/dashboard/catalogue.js';
import { STYLE_IDS, tokensOf, densityOf } from '../src/dashboard/styles.js';
import { evaluateQuery } from '../src/dashboard/query.js';
import { sampleResult } from '../src/dashboard/forms/sample.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import { progressPct } from '../src/analysis/gantt/progress.js';
import '../src/i18n/ws/register.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = dirname(fileURLToPath(import.meta.url)), src = (p) => readFileSync(join(here, p), 'utf8');
const tmp = mkdtempSync(join(here, '../node_modules/.dfs-forms-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const css = { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } };
const entry = join(tmp, 'entry.jsx'), out = join(tmp, 'out.mjs'), P_ = (f) => JSON.stringify(join(here, f).replace(/\\/g, '/'));
writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { FORM_DRAW } from ${P_('../src/dashboard/forms/index.js')};
export const forms = Object.keys(FORM_DRAW);
export default (form, p) => renderToStaticMarkup(React.createElement(FORM_DRAW[form], { onMark() {}, fmtT: (t) => 'd' + t, fmtD: (t) => 'd' + t, ...p }));`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', plugins: [css], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
const { default: draw, forms: DRAWN } = await import(pathToFileURL(out).href);

// Chart.jsx keeps these on purpose: the generic Series draws line / histogram / stacked / banana (their own form is the column / line / band
// look), and pie, ranked bars, KPI strip, stepper, values table, notes and picture have their own renderer there.
const NATIVE = ['histogram', 'stacked', 'line', 'banana', 'pie', 'kpi', 'ranked', 'stepper', 'table', 'notes', 'picture'];
const LOOKS = STYLE_IDS.flatMap(name => ['light', 'dark'].map(mode => ({ name, skin: 'sol', mode })));
const px = (v) => parseFloat(v) || 0;
/** the chart box of a 6-column x 4-row tile in this look (Board: tile height minus header, body padding and the border) */
const boxOf = (look) => { const t = tokensOf(look), { row, gap } = densityOf(look), pad = String(t['--pad']).split(/\s+/).map(px), pv = pad[0] + (pad[2] ?? pad[0]), ph = (pad[1] ?? pad[0]) * 2;
  return { w: Math.round(470 - ph), h: Math.round(4 * row + 3 * gap - px(t['--hd-h']) - pv - 2), fs: { tick: px(t['--tick']), tx: px(t['--tick-x']), lg: px(t['--lg']), bar: px(t['--bar-fs']) } }; };
const descOf = (form, extra = {}) => normalizeDescription({ v: 1, id: 'w', title: form, form, query: { source: 'cost' }, options: {}, ...extra }).value;
const FLOORED = new Set(['tk', 'tx', 'ddt', 'lg', 'lb', 'vl', 'dl', 'cv']);

console.log('every form key has its own drawing; Chart.jsx dispatches to it');
{
  eq(FORM_KEYS.filter(f => !NATIVE.includes(f)).sort(), [...DRAWN].sort(), 'forms/index.js draws exactly the forms Chart.jsx does not draw itself');
  ok(DRAWN.length === 22 && FORM_KEYS.length === 33, '22 drawings in forms/, 33 form keys (25 + 5 dense + 3 AUTO-DASH)');
  const chart = src('../src/dashboard/Chart.jsx');
  ok(/else if \(FORM_DRAW\[desc\.form\]\)/.test(chart) && chart.indexOf('FORM_DRAW[desc.form]') < chart.indexOf("desc.form === 'pie'"), 'Chart.jsx draws a forms/ form before any of its own renderers');
  ok(/else if \(desc\.form === 'ranked'\) body = <HBars/.test(chart) && !/'tornado'|'progress'|'chips'/.test(chart.split('function Chart(')[1] || chart.slice(chart.indexOf('export default function Chart'))), 'HBars only draws ranked (tornado, progress, chips have their own)');
  for (const f of FORM_KEYS.filter(k => k !== 'picture')) ok(sampleResult(f), f + ' has a catalogue fixture (forms/sample.js)');
}

console.log('each drawing in 13 styles x light / dark: own drawing, inside the tile, text classes floored, svg role img + values summary');
{
  const bad = [];
  for (const form of DRAWN) for (const look of LOOKS) {
    const size = boxOf(look), html = draw(form, { desc: descOf(form), res: sampleResult(form), size, dataDay: 35 }), at = form + ' ' + look.name + '/' + look.mode;
    if (!html.includes('data-form="' + form + '"')) bad.push(at + ': no data-form (fallback?)');
    if (/NaN|undefined|Infinity/.test(html)) bad.push(at + ': NaN / undefined in the markup ' + (html.match(/.{30}(NaN|undefined|Infinity).{20}/) || [''])[0]);
    for (const m of html.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)) {
      const a = m[1], w = px((a.match(/width="([\d.]+)"/) || [])[1]), h = px((a.match(/height="([\d.]+)"/) || [])[1]);
      const interactive = /data-form="(scurve|flow|availability|probtrend|trigger)"/.test(a);
      if (!(interactive ? /role="group"/.test(a) && /tabindex="0"/.test(m[2]) : /role="img"/.test(a)) || !/aria-label="[^"]{6,}"/.test(a)) bad.push(at + ': svg without expected role, navigation or values summary');
      if (w > size.w + 0.5 || h > size.h + 0.5) bad.push(at + ': svg ' + w + 'x' + h + ' larger than its box ' + size.w + 'x' + size.h);
      for (const k of m[2].matchAll(/\b(x|x1|x2|cx|y|y1|y2|cy)="(-?[\d.]+)"/g)) { const v = +k[2], lim = k[1].includes('x') ? w : h; if (v < -1 || v > lim + 1) { bad.push(at + ': ' + k[1] + '=' + v + ' outside 0..' + lim); break; } }
      for (const t of m[2].matchAll(/<text\b([^>]*)>/g)) { const c = ((t[1].match(/class="([^"]*)"/) || [])[1] || '').split(' '); if (!c.some(x => FLOORED.has(x))) { bad.push(at + ': text without a floored class ' + t[1]); break; } }
    }
  }
  eq(bad.slice(0, 12), [], 'no fallback, overflow, unnamed svg or unfloored text (' + DRAWN.length * LOOKS.length + ' drawings)');
  const fcss = src('../src/dashboard/forms/forms.css');
  for (const k of FLOORED) ok(new RegExp('\\.' + k + '\\b[^{]*\\{[^}]*font-size: max\\(11px,').test(fcss), 'forms.css floors .' + k + ' at 11 px');
}

console.log('the Format block (DFS-032): series colour, legend, sort / top N, rules, axis max');
{
  const H = (form, format, res = sampleResult(form)) => draw(form, { desc: descOf(form, { format }), res, size: boxOf({ name: 'A1' }), dataDay: 35 });
  for (const form of ['scurve', 'flow', 'probtrend', 'trigger', 'timeloc', 'sparktable', 'kpispark', 'smallmultiples', 'progress', 'bullet', 'distribution', 'scatter']) {
    const name = sampleResult(form).series.find(s => !s.dash && !/target|capacity/i.test(s.name)).name;
    ok(H(form, { series: { [name]: { color: '#123456' } } }).includes('#123456'), form + ': a Format series colour draws');
  }
  for (const form of ['scurve', 'flow', 'availability', 'probtrend', 'distribution', 'scatter', 'timeloc', 'network', 'ganttstrip'])
    ok(H(form, {}).includes('class="lg"') && !H(form, { legend: { position: 'hidden' } }).includes('class="lg"'), form + ': legend shown, hidden by Format');
  const bars = (html) => (html.match(/class="bar"/g) || []).length;
  eq(bars(H('tornado', { top: { n: 3, from: 'top', other: true } })), 4, 'tornado: top 3 plus Other');
  ok(/Other/.test(H('tornado', { top: { n: 3, from: 'top', other: true } })), 'tornado: the Other row is named');
  const torn = H('tornado', {}), firstLabel = (h) => (h.match(/class="lb"[^>]*>([^<]+)</) || [])[1];
  eq(firstLabel(torn), 'Piling rate', 'tornado: the largest swing on top by default');
  eq(firstLabel(H('tornado', { sort: { by: 'name', dir: 'asc' } })), 'Crane availability', 'tornado: Format sort by name');
  eq(firstLabel(H('progress', { sort: { by: 'value', dir: 'asc' } })), 'Envelope', 'progress: Format sort ascending');
  ok(H('heatmap', { rules: [{ when: 'below', at: 0, color: '#AA0000' }] }).includes('#AA0000'), 'heatmap: a Format rule colours the cells');
  ok(H('heatmap', { scale3: { low: '#FF0000', mid: '#FFFFFF', high: '#0000FF' } }).includes('#ff0000'), 'heatmap: the Format 3-colour scale');
  ok(H('waterfall', { rules: [{ when: 'below', at: 0, color: '#00AA00' }] }).includes('#00AA00'), 'waterfall: rules colour the steps');
  ok(H('bullet', { rules: [{ when: 'above', at: 99, color: '#0000AA' }] }).includes('#0000AA'), 'bullet: rules colour a row');
  ok(/>500</.test(H('availability', { axes: { y: { max: 500, step: 100 } } })), 'availability: Format axis max 500');
  ok(/>1k</.test(H('scurve', { axes: { y: { number: 'k', max: 1000, step: 500 } } })), 'S-curve: Format number k on the axis');
  ok(!H('scurve', { axes: { y: { grid: false } } }).includes('class="g"'), 'S-curve: Format axis grid off');
  ok(H('trigger', { rules: [{ when: 'above', at: 60, color: '#123456' }] }).includes('trigger 60'), 'trigger: the trigger level from a rule');
  ok(H('probtrend', {}, sampleResult('probtrend')).includes('>100%<') || H('probtrend', {}).includes('100%'), 'probability trend: fixed 0-100 % axis');
  const two = (html) => (html.match(/class="mk crit"/g) || []).length;
  eq(two(H('trigger', {})), 1, 'trigger: the first crossing marked once');
  ok(/data-form="kpispark"/.test(H('kpispark', {})) && /▼ −/.test(H('kpispark', {})), 'KPI with trend: the change on the previous period with its glyph');
  ok(/class="node crit"/.test(H('network', {})) && /Critical path/.test(H('network', {})), 'network: critical nodes and the legend in words');
  ok(/class="bar late"/.test(H('ganttstrip', {})) && />\+\d+</.test(H('ganttstrip', {})), 'Gantt strip: a late bar says +n');
  ok(/class="clash"/.test(H('timeloc', {}, { series: [{ name: 'A', pts: [{ t: 0, v: 0, label: 'Z1' }, { t: 7, v: 1, label: 'Z2' }] }, { name: 'B', pts: [{ t: 7, v: 1, label: 'Z2' }, { t: 14, v: 2, label: 'Z3' }] }] })), 'time x location: the same zone at the same time is a clash');
  ok(/class="cell none"/.test(H('heatmap', {})), 'heatmap: a period without a value is a blank cell, not zero');
}

console.log('DFS-031: the dense forms are catalogue rows C44-C48 with a query each, values checked on the construction demo');
{
  eq(CATALOGUE.slice(43, 48).map(c => [c.id, c.description.form]), [['C44', 'heatmap'], ['C45', 'smallmultiples'], ['C46', 'sparktable'], ['C47', 'bullet'], ['C48', 'kpispark']], 'C44-C48');
  eq(FORMS.slice(26, 31).map(f => f.form), ['heatmap', 'smallmultiples', 'sparktable', 'bullet', 'kpispark'], 'forms F27-F31');
  const B0 = E.buildConstruction(), s = E.solveCPM(B0), P = { ...B0, dataDate: 30 }, // the plan solved from day 0, read at a data date of day 30
    row = (id) => CATALOGUE.find(c => c.id === id).description.query;
  const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
  const priced = priceProject(P, s, { ...emptyInputs(), lumpSums: P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((t, [k, u]) => t + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0) }, null).per;
  const ctx = { priced, startIso: '2024-07-15', day0: Date.UTC(2024, 6, 15) }, WBS = [...new Set(P.activities.map(a => a.wbs))];
  const at = (a, t) => a.dur > 0 && s.S[a.id] <= t && t < s.F[a.id];
  // C44: lowest total float of the WBS's activities at work in the week; a week without one is empty
  const heat = evaluateQuery(P, s, row('C44'), ctx);
  ok(heat.series.length >= 2 && heat.series.every(x => WBS.includes(x.name)), 'C44 one row per WBS');
  for (const x of heat.series) for (const p of x.pts) { const tf = P.activities.filter(a => a.wbs === x.name && [...Array(7)].some((_, k) => at(a, p.t + k) && p.t + k < Math.ceil(s.makespan))).map(a => s.TF[a.id]);
    if (tf.length ? Math.abs(p.v - Math.min(...tf)) > 1e-9 : p.v != null) { ok(false, 'C44 ' + x.name + ' day ' + p.t + ': ' + p.v + ' vs ' + (tf.length ? Math.min(...tf) : 'empty')); } }
  ok(heat.series.some(x => x.pts.some(p => p.v == null)), 'C44 a week with no activity of the WBS at work is empty, not zero'); n++;
  // C45: one panel per resource with its own capacity
  const sm = evaluateQuery(P, s, row('C45'), ctx), crews = sm.series.filter(x => !x.dash);
  eq(crews.map(x => [x.name, x.cap]), P.resources.map(r => [r.name, r.cap]), 'C45 one series per crew carrying its own capacity');
  // C46: activities at work per WBS and week (activity-days)
  const spt = evaluateQuery(P, s, row('C46'), ctx);
  for (const x of spt.series) { const want = P.activities.filter(a => a.wbs === x.name && a.dur > 0).reduce((t, a) => t + (Math.ceil(s.F[a.id]) - Math.floor(s.S[a.id])), 0); ok(Math.abs(x.pts.reduce((t, p) => t + p.v, 0) - want) < 1e-9, 'C46 ' + x.name + ' adds up to its activity-days (' + want + ')'); }
  // C47 (and C41): duration-weighted physical % and the % planned by the data date
  const bl = evaluateQuery(P, s, row('C47'), ctx), wi = WBS.findIndex(w => P.activities.some(a => a.wbs === w && a.dur > 0 && s.S[a.id] < 30)), w0 = WBS[wi], acts = P.activities.filter(a => a.wbs === w0 && a.dur > 0), D = acts.reduce((t, a) => t + a.dur, 0);
  const plan = acts.reduce((t, a) => t + a.dur * 100 * Math.max(0, Math.min(1, (30 - s.S[a.id]) / a.dur)), 0) / D, act = acts.reduce((t, a) => t + a.dur * (progressPct(a) ?? 0), 0) / D;
  eq(bl.series.map(x => x.name), ['Actual %', 'Planned %'], 'C47 actual and planned');
  ok(Math.abs(bl.series[1].pts[wi].v - plan) < 1e-9 && Math.abs(bl.series[0].pts[wi].v - act) < 1e-9 && plan > 0, 'C47 ' + w0 + ': planned ' + plan.toFixed(1) + ' %, actual ' + act.toFixed(1) + ' %');
  ok(evaluateQuery(P, s, row('C41'), ctx).series.length === 2, 'C41 progress by WBS draws from the same builder (no longer "not built yet")');
  // C48: the cumulative cost, weekly; the last value is the budget at completion
  const k = evaluateQuery(P, s, row('C48'), ctx), BAC = Object.values(priced).reduce((t, x) => t + (x.td || 0) + (x.fixed || 0), 0);
  ok(Math.abs(k.series[0].pts.at(-1).v - BAC) < 1e-6, 'C48 cumulative cost ends at BAC ' + BAC.toFixed(1));
}

console.log('AD-60..63: the AUTO-DASH forms are catalogue rows C49-C54 and draw their own marks');
{
  const H = (form, res = sampleResult(form)) => draw(form, { desc: descOf(form), res, size: boxOf({ name: 'A1' }), dataDay: 35 });
  eq(CATALOGUE.slice(48).map(c => [c.id, c.description.form, c.description.query.source]), [['C49', 'waterfall', 'bridge'], ['C50', 'waterfall', 'bridge'], ['C51', 'waterfall', 'bridge'], ['C52', 'stagebar', 'register'], ['C53', 'statusstrip', 'activities'], ['C54', 'mta', 'milestones']], 'C49-C54');
  eq(FORMS.slice(31).map(f => f.form), ['stagebar', 'statusstrip', 'mta'], 'forms F32-F34');
  const sb = H('stagebar');
  ok(/data-form="stagebar"/.test(sb) && (sb.match(/class="bar"/g) || []).length >= 3 && !/<polygon/.test(sb), 'stage bar: horizontal bars, one per stage, not a funnel');
  ok(/over \d+ d/.test(sb), 'stage bar: the age written beside the bar');
  const ss = H('statusstrip'), shares = [...ss.matchAll(/data-share="([\d.]+)"/g)].map(m => +m[1]), rows = [];
  for (let i = 0; i < shares.length; i += 3) rows.push(shares.slice(i, i + 3).reduce((t, x) => t + x, 0));
  ok(/data-form="statusstrip"/.test(ss) && rows.length >= 2, 'status strip: one stacked bar per row');
  ok(rows.every(t => Math.abs(t - 100) < 1e-6), 'status strip: each row sums to 100 % (' + rows.join(', ') + ')');
  ok(/tabindex="0"[^>]*aria-label="[^"]+"|aria-label="[^"]+"[^>]*tabindex="0"/.test(ss), 'status strip: a row is a keyboard target with a name');
  const mt = H('mta');
  ok(/data-form="mta"/.test(mt) && /class="diag"/.test(mt), 'MTA: the 45 degree done line');
  ok((mt.match(/class="ln"/g) || []).length >= 2, 'MTA: one line per milestone');
  for (const f of ['stagebar', 'statusstrip', 'mta']) ok(/tabindex="0"/.test(H(f)), f + ': marks reachable by keyboard');
}

console.log('\n' + n + ' checks passed');
